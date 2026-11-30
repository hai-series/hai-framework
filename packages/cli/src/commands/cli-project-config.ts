/** 项目工具配置的定位；运行时 YAML 配置仍由各服务目录管理。 */
import type { ProjectInfo } from '../cli-types.js'
import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, matchesGlob, relative, resolve, sep } from 'node:path'
import fse from 'fs-extra'
import { parse } from 'yaml'
import { cliM } from '../cli-i18n.js'
import { generateConfigFile } from './cli-config-templates.js'

/**
 * 命令会读取和修改的应用依赖声明。写回时保留其它用户字段。
 * @example 模块内部上下文
 * ```ts
 * const manifest: ProjectManifest = { name: 'shop', dependencies: { '@h-ai/core': 'catalog:' } }
 * ```
 */
export interface ProjectManifest extends Record<string, unknown> {
  name?: string
  version?: string
  description?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}

/**
 * 项目、目标包、运行环境和 pnpm 工作区的位置。单包应用可以共享同一目录。
 * @example 模块内部上下文
 * ```ts
 * const layout: ProjectLayout = { root: '/work/shop', packageDir: '/work/shop/packages/shop-serv', envDir: '/work/shop', workspaceDir: '/work/shop', manifest: { name: 'shop-serv' }, rootManifest: { name: 'shop' } }
 * ```
 */
interface ProjectLayout {
  root: string
  packageDir: string
  envDir: string
  workspaceDir: string
  manifest: ProjectManifest
  rootManifest: ProjectManifest
}

function isDependencyMap(value: unknown): value is Record<string, string> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value).every(version => typeof version === 'string')
}

/** 只把命中 workspace 声明的包当作成员，避免写入无关祖先目录的 catalog。 */
async function includesWorkspacePackage(file: string, packageDir: string): Promise<boolean> {
  let document: unknown
  try {
    document = parse(await fse.readFile(file, 'utf8'))
  }
  catch {
    throw new Error(cliM('cli_project_config_invalid', {
      params: { path: file },
    }))
  }
  if (!document || typeof document !== 'object' || !('packages' in document) || !Array.isArray(document.packages))
    return false
  const packagePath = relative(dirname(file), packageDir).split(sep).join('/')
  const patterns = document.packages.filter((entry): entry is string => typeof entry === 'string')
  const matches = (pattern: string) => matchesGlob(packagePath, pattern.replace(/\/+$/, ''))
  return patterns.some(pattern => !pattern.startsWith('!') && matches(pattern))
    && !patterns.some(pattern => pattern.startsWith('!') && matches(pattern.slice(1)))
}

/**
 * 读取并验证命令使用的清单字段。无效时返回 null，不报告可能含凭据的 JSON 内容。
 * @param directory - 应用或 workspace 包目录。
 * @returns 有效的 JSON 清单，或 null。
 * @example 模块内部上下文
 * ```ts
 * const manifest = await readProjectManifest('/work/shop')
 * const name = manifest?.name
 * ```
 */
export async function readProjectManifest(directory: string): Promise<ProjectManifest | null> {
  try {
    const value: unknown = await fse.readJson(join(directory, 'package.json'))
    if (!value || typeof value !== 'object' || Array.isArray(value))
      return null
    const fields = value as Record<string, unknown>
    if (['name', 'version', 'description'].some(key => fields[key] !== undefined && typeof fields[key] !== 'string'))
      return null
    if (['dependencies', 'devDependencies'].some(key => fields[key] !== undefined && !isDependencyMap(fields[key])))
      return null
    return fields
  }
  catch {
    return null
  }
}

/**
 * 从验证后的清单读取 Hai 包信息。缺省包名使用目录名，版本允许缺省。
 * @param directory - 清单归属目录。
 * @param manifest - 已验证的应用清单。
 * @returns 项目摘要与已声明的 Hai 依赖。
 * @example 模块内部上下文
 * ```ts
 * const project = describeProject('/work/shop', { dependencies: { '@h-ai/core': 'catalog:' } })
 * const framework = project.isHaiProject
 * ```
 */
export function describeProject(directory: string, manifest: ProjectManifest): ProjectInfo {
  const haiPackages = Object.keys({
    ...manifest.dependencies,
    ...manifest.devDependencies,
  }).filter(name => name.startsWith('@h-ai/'))
  return {
    name: manifest.name || basename(resolve(directory)),
    version: manifest.version ?? '',
    description: manifest.description,
    isHaiProject: haiPackages.length > 0,
    haiPackages,
  }
}

/**
 * 找到真实项目目录及其服务包。生成的 API/fullstack 从根执行时选择服务包；
 * 从子包执行时保留显式包，fullstack 服务始终使用工作区根的运行环境文件。
 * @param directory - 命令指定的项目或包目录。
 * @returns 已验证的目标布局。
 * @throws Error - 项目清单缺失、无效或无 Hai 依赖。
 * @example 模块内部上下文
 * ```ts
 * const project = await resolveProjectLayout('/work/shop')
 * const configDir = join(project.packageDir, 'config')
 * ```
 */
export async function resolveProjectLayout(directory: string): Promise<ProjectLayout> {
  const current = await fse.realpath(directory).catch(() => resolve(directory))
  const manifest = await readProjectManifest(current)
  if (!manifest)
    throw new Error(cliM('cli_projectNotFound'))

  let workspaceDir = current
  for (let dir = current; ; dir = dirname(dir)) {
    const workspaceFile = join(dir, 'pnpm-workspace.yaml')
    if (await fse.pathExists(workspaceFile)) {
      if (dir === current || await includesWorkspacePackage(workspaceFile, current))
        workspaceDir = dir
      break
    }
    if (dirname(dir) === dir)
      break
  }

  const workspaceManifest = workspaceDir === current
    ? manifest
    : await readProjectManifest(workspaceDir)
  if (workspaceManifest?.name && /^[a-z0-9-]+$/.test(workspaceManifest.name)
    && await fse.pathExists(join(workspaceDir, 'pnpm-workspace.yaml'))) {
    for (const subdir of ['packages', 'apps']) {
      const serviceDir = join(workspaceDir, subdir, `${workspaceManifest.name}-serv`)
      const serviceManifest = await readProjectManifest(serviceDir)
      if (!serviceManifest?.dependencies?.['@h-ai/serv'])
        continue
      const realServiceDir = await fse.realpath(serviceDir)
      const servicePath = relative(workspaceDir, realServiceDir)
      if (servicePath === '..' || servicePath.startsWith(`..${sep}`) || isAbsolute(servicePath))
        throw new Error(cliM('cli_generateOutsideWorkspace'))
      const packageDir = current === workspaceDir
        ? realServiceDir
        : current
      const selectedManifest = packageDir === realServiceDir
        ? serviceManifest
        : manifest
      if (!describeProject(packageDir, selectedManifest).isHaiProject)
        break
      return {
        root: workspaceDir,
        packageDir,
        envDir: subdir === 'packages' && packageDir === realServiceDir
          ? workspaceDir
          : packageDir,
        workspaceDir,
        manifest: selectedManifest,
        rootManifest: workspaceManifest,
      }
    }
  }

  if (!describeProject(current, manifest).isHaiProject)
    throw new Error(cliM('cli_projectNotFound'))
  return {
    root: current,
    packageDir: current,
    envDir: current,
    workspaceDir,
    manifest,
    rootManifest: manifest,
  }
}

/**
 * 从服务目录向上查找最近的 hai.json；不存在时返回当前目录中的预期位置。
 * @param directory - 项目根或服务 workspace 目录。
 * @returns 工具配置文件的绝对路径。
 * @example 模块内部上下文
 * ```ts
 * const configPath = projectConfigPath('/workspace/shop/packages/shop-serv')
 * // 找到项目根 hai.json 后，CLI 仍在 shop-serv 扫描运行时配置。
 * ```
 */
export function projectConfigPath(directory: string): string {
  const start = resolve(directory)
  let current = start
  while (!existsSync(join(current, 'hai.json')) && dirname(current) !== current)
    current = dirname(current)
  return join(existsSync(join(current, 'hai.json'))
    ? current
    : start, 'hai.json')
}

/**
 * 严格读取项目工具配置，解析失败只报告路径，不输出可能包含凭据的 JSON 片段。
 * @param path - hai.json 文件的绝对路径。
 * @returns 项目根配置对象；各分区继续由消费者按实际 Schema 校验。
 * @throws Error - 文件不可读、JSON 无效或根节点不是对象。
 * @example 模块内部上下文
 * ```ts
 * const project = readProjectConfig(projectConfigPath('/workspace/shop'))
 * const deployment = project.deploy // 部署分区仍需校验并解析环境变量。
 * ```
 */
export function readProjectConfig(path: string): Record<string, unknown> {
  try {
    const config: unknown = JSON.parse(readFileSync(path, 'utf8'))
    if (config && typeof config === 'object' && !Array.isArray(config))
      return config as Record<string, unknown>
  }
  catch { /* 统一返回脱敏诊断，不能输出配置片段。 */ }
  throw new Error(cliM('cli_project_config_invalid', {
    params: { path },
  }))
}

/**
 * 在项目根补齐部署分区，保留已有部署、构建及用户配置。
 * @param directory - 项目根目录或独立包目录。
 * @returns 部署分区是否新增。
 * @example 模块内部上下文
 * ```ts
 * const updated = await ensureDeployConfig('/work/shop')
 * ```
 */
export async function ensureDeployConfig(directory: string): Promise<boolean> {
  const configPath = join(directory, 'hai.json')
  const project = await fse.pathExists(configPath)
    ? readProjectConfig(configPath)
    : {}
  if (project.deploy !== undefined)
    return false
  project.deploy = parse(generateConfigFile('deploy'))
  await fse.writeJson(configPath, project, { spaces: 2 })
  return true
}
