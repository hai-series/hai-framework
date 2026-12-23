/** 应用、环境文件与中间件依赖扫描；不依赖 deploy.init()，不修改进程环境。 */

import type { HaiResult } from '@h-ai/core'
import type { DeploymentEnvironment } from './deploy-environment.js'
import type { DeployScanOptions, MiddlewareRequirement, ScanResult, ServiceType } from './deploy-types.js'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { core } from '@h-ai/core'
import { parseAllDocuments } from 'yaml'
import { loadDeploymentConfig, loadDeploymentEnvironment } from './deploy-environment.js'
import { resolveProjectDirectory } from './deploy-functions.js'
import { deployM } from './deploy-i18n.js'
import { HaiDeployError } from './deploy-types.js'

const logger = core.logger.child({ module: 'deploy', scope: 'scanner' })

/** 安全缩窄 YAML/JSON 对象；数组与 null 不作为配置对象。 */
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

/**
 * 从当前 workspace 的 lockfile 导入项遍历运行依赖，排除 dev 和 peer 边。
 * pnpm 12 的工具链和应用分别存于多个 YAML 文档，只选择含目标 importer 的应用文档。
 * 缺少 lockfile 或目标 importer 时要求先安装，不读取 package.json 或推测应用布局。
 */
function runtimeDependencies(appDir: string): { runtime: Set<string>, build: Set<string>, root: string } {
  let root = appDir
  while (!existsSync(join(root, 'pnpm-lock.yaml'))) {
    const parent = dirname(root)
    if (parent === root)
      throw new Error('Missing pnpm lockfile; run pnpm install')
    root = parent
  }
  const importerKey = relative(root, appDir).replaceAll('\\', '/') || '.'
  const documents = parseAllDocuments(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'))
  if (documents.some(document => document.errors.length))
    throw new Error('Invalid pnpm lockfile')
  const lock = documents.map(document => record(document.toJS())).reverse().find(document => importerKey in record(document.importers))
  if (!lock)
    throw new Error('Application is missing from pnpm lockfile; run pnpm install')
  const importers = record(lock.importers)
  const packages = record(lock.packages)
  const snapshots = record(lock.snapshots)
  const names = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string, node: Record<string, unknown>, importer?: string): void => {
    if (visited.has(id))
      return
    visited.add(id)
    const metadata = importer === undefined
      ? record(packages[id.split('(')[0]])
      : {}
    const peers = record(metadata.peerDependencies)
    for (const [name, reference] of Object.entries({
      ...record(node.dependencies),
      ...record(node.optionalDependencies),
    })) {
      if (name in peers)
        continue
      const version = typeof reference === 'string'
        ? reference
        : record(reference).version
      if (typeof version !== 'string')
        throw new TypeError('Invalid pnpm dependency reference')
      if (version.startsWith('link:')) {
        if (importer === undefined)
          throw new Error('Invalid workspace dependency')
        const target = relative(root, resolve(root, importer, version.slice(5))).replaceAll('\\', '/') || '.'
        const linked = record(importers[target])
        if (!Object.keys(linked).length)
          throw new Error('Missing linked workspace importer')
        names.add(name)
        visit(`workspace:${target}`, linked, target)
        continue
      }
      // npm alias 的引用已包含真实包名，不能再拼接别名。
      const key = version in snapshots || version in packages
        ? version
        : `${name}@${version}`
      names.add(key.match(/^(@[^/]+\/[^@]+|[^@]+)@/)?.[1] ?? name)
      const snapshot = record(snapshots[key] ?? packages[key])
      if (!Object.keys(snapshot).length && !(key in snapshots) && !(key in packages))
        throw new Error('Missing pnpm dependency snapshot')
      visit(key, snapshot)
    }
  }
  visit(`workspace:${importerKey}`, record(importers[importerKey]), importerKey)
  return {
    runtime: names,
    build: new Set([
      ...names,
      ...Object.keys(record(record(importers[importerKey]).devDependencies)),
    ]),
    root,
  }
}

/**
 * 扫描依赖和实际环境下的后端，不把 memory/local/console 强制改为外部服务。
 * 沿目标 importer 的运行依赖识别模块；LDAP 等可选能力再按实际配置识别。
 * 以真实运行依赖图和显式配置识别模块；缺少或不一致锁文件不能静默降级为猜测。
 * @param inputDir - 待扫描的真实应用包目录。
 * @param options - 本次操作选项；字段含义见各子项。
 * @returns 实际应用、依赖与中间件需求，或失败 HaiResult。
 * @example 模块内部上下文
 * ```ts
 * const result = await scanApp(process.cwd(), { environment: 'prod' })
 * if (!result.success) throw new Error(result.error.message)
 * const enabled = result.data.haiModules
 * ```
 */
export async function scanApp(inputDir: string, options?: DeployScanOptions): Promise<HaiResult<ScanResult>> {
  const inspected = scanDeploymentApp(inputDir, options)
  return inspected.success
    ? core.ok(inspected.data.scan)
    : inspected
}

/**
 * 部署计划和执行同时使用扫描时解析的同一份环境快照。
 * @param inputDir - 应用包目录。
 * @param options - 目标环境和源配置路径。
 * @example 模块内部上下文
 * ```ts
 * const inspected = scanDeploymentApp('/workspace/shop', { environment: 'prod' })
 * if (!inspected.success) throw new Error(inspected.error.message)
 * const names = inspected.data.scan.requiredServices
 * ```
 */
export function scanDeploymentApp(inputDir: string, options?: DeployScanOptions): HaiResult<{ scan: ScanResult, environment: DeploymentEnvironment }> {
  try {
    const appDir = resolve(inputDir)
    const graph = runtimeDependencies(appDir)
    // 服务目录只决定依赖和配置；资源属于工程，不能把 -serv 等工作区后缀带入部署名。
    const projectDir = resolveProjectDirectory(appDir)
    const packageFile = join(projectDir, 'package.json')
    const project = existsSync(packageFile)
      ? record(JSON.parse(readFileSync(packageFile, 'utf8')))
      : {}
    if (typeof project.name !== 'string' || !project.name.trim())
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_projectNameRequired'))
    const appName = project.name.trim()
    if (!appName.replace(/^@[^/]+\//, '').replace(/[^a-z0-9]/gi, ''))
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_projectNameRequired'))
    const envDir = options?.envDir
      ? resolve(options.envDir)
      : existsSync(join(appDir, '.env'))
        ? appDir
        : graph.root
    const loaded = loadDeploymentEnvironment({ environment: options?.environment ?? 'prod', envDir, requireFile: options?.environment !== undefined })
    if (!loaded.success)
      return loaded
    const env = loaded.data.values
    const deps = graph.runtime
    const configs: Record<string, Record<string, unknown>> = {}
    const enabledConfigs = new Set<string>()
    for (const [name, owner] of Object.entries({
      db: 'reldb',
      cache: 'cache',
      storage: 'storage',
      vecdb: 'vecdb',
      iam: 'iam',
      reach: 'reach',
    })) {
      configs[name] = {}
      if (!deps.has(`@h-ai/${owner}`))
        continue
      const configFile = ['yml', 'yaml'].map(ext => join(appDir, 'config', `_${name}.${ext}`)).find(existsSync)
      const config = configFile
        ? loadDeploymentConfig(name, configFile, env)
        : undefined
      if (config && !config.success)
        return config
      configs[name] = config?.data ?? {}
      // 已交付的空白/整份注释配置代表尚未接入；有效环境覆盖仍可显式启用。
      // 无配置文件的既有工程继续沿用依赖后端默认值，不改变程序化配置工程的识别方式。
      if (!configFile || Object.keys(configs[name]).length)
        enabledConfigs.add(name)
    }
    const middlewares: MiddlewareRequirement[] = []
    const add = (service: ServiceType, backend: string, configName = service as string, configPath: string[] = [], config = configs[configName] ?? {}, source = `_${configName}.yml`) => {
      middlewares.push({
        service,
        backend,
        source,
        configName,
        configPath,
        envPrefix: ['HAI', configName, ...configPath].map(part => part.toUpperCase()).join('_'),
        config,
      })
    }
    const iam = enabledConfigs.has('iam')
    if (enabledConfigs.has('db'))
      add('db', String(configs.db.type ?? 'sqlite'), 'db', [], configs.db, '@h-ai/reldb / _db.yml')
    if (enabledConfigs.has('cache'))
      add('cache', String(configs.cache.type ?? 'memory'), 'cache', [], configs.cache, '@h-ai/cache / _cache.yml')
    if (enabledConfigs.has('storage'))
      add('storage', String(configs.storage.type ?? 'local'))
    if (enabledConfigs.has('vecdb'))
      add('vecdb', String(configs.vecdb.type ?? 'lancedb'))
    // 仅扫描文件和环境中启用的目录。数据库中的动态配置由应用在运行时读取。
    if (iam) {
      for (const [id, settings] of Object.entries(record(configs.iam.externalProviders))) {
        const provider = record(settings)
        if (provider.kind === 'ldap' && provider.enabled !== false)
          add('ldap', 'ldap', 'iam', ['externalProviders', id], provider, `@h-ai/iam (LDAP ${id})`)
      }
    }
    const providers = configs.reach.providers
    if (enabledConfigs.has('reach') && Array.isArray(providers)) {
      for (const [index, item] of providers.entries()) {
        const provider = record(item)
        const type = String(provider.type ?? '')
        // Console/API 没有渠道字段，沿用生成应用的 sms Provider 名称识别短信。
        const service = type === 'aliyun-sms' || (['console', 'api'].includes(type) && provider.name === 'sms')
          ? 'sms'
          : ['smtp', 'api', 'console'].includes(type)
              ? 'email'
              : undefined
        if (service) {
          add(service, type, 'reach', [
            'providers',
            String(index),
          ], provider, '@h-ai/reach')
        }
      }
    }
    // 显式空列表会覆盖 YAML 默认项，不能为不存在的索引生成部署配置。
    if (enabledConfigs.has('reach') && providers === undefined)
      add('email', 'console', 'reach', ['providers', '0'], { name: 'email', type: 'console' }, '@h-ai/reach')
    const isSvelteKit = graph.build.has('@sveltejs/kit')
    const scan: ScanResult = {
      appDir,
      envDir,
      middlewares,
      haiModules: [...deps].filter(name => name.startsWith('@h-ai/')).sort(),
      appName,
      isSvelteKit,
      adapterInstalled: graph.build.has('@sveltejs/adapter-vercel'),
      nodeAdapterInstalled: graph.build.has('@sveltejs/adapter-node'),
      requiredServices: [
        ...new Set(middlewares.map(item => item.service)),
      ],
      serviceBackends: Object.fromEntries(middlewares.map(item => [item.service, item.backend])),
    }
    logger.info('Application scanned', {
      appName: scan.appName,
      haiModules: scan.haiModules,
      requiredServices: scan.requiredServices,
      serviceBackends: scan.serviceBackends,
    })
    return core.ok({ scan, environment: loaded.data })
  }
  catch {
    // JSON/YAML 异常可能带有凭据行，不把原异常暴露到日志或用户错误。
    return core.err(HaiDeployError.SCAN_FAILED, deployM('deploy_scanFailed', {
      params: { error: 'Invalid or ambiguous application/configuration/lockfile; specify the application directory and run pnpm install' },
    }))
  }
}
