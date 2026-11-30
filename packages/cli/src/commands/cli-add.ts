/**
 * @h-ai/cli — 模块增量添加命令
 *
 * 向现有 hai 项目增量启用模块。
 * @module cli-add
 */

import type { FeatureId, GlobalOptions } from '../cli-types.js'
import path from 'node:path'
import { core } from '@h-ai/core'
import chalk from 'chalk'
import fse from 'fs-extra'
import ora from 'ora'
import prompts from 'prompts'
import { parseDocument } from 'yaml'
import { cliM } from '../cli-i18n.js'
import { detectPackageManager, fileExists, getCliVersion, writeCliError, writeCliMessage, writeFile } from '../cli-utils.js'
import { generateConfigFile, generateProductionEnvironment } from './cli-config-templates.js'
import { resolveFeatureDependencies } from './cli-create.js'
import { describeProject, ensureDeployConfig, resolveProjectLayout } from './cli-project-config.js'

/**
 * add 命令选项
 * 省略 module 时交互选择；install=false 只写项目依赖/配置与支持文件，不安装依赖。
 * @example 模块内部上下文
 * ```ts
 * const options: AddModuleOptions = { cwd: '/workspace/shop', module: 'ai', install: false }
 * ```
 */
export interface AddModuleOptions extends GlobalOptions {
  /** 要添加的模块 */
  module?: string
  /** 是否安装依赖 */
  install?: boolean
}

// 可添加的模块与对应包
const MODULE_MAP: Record<string, { packages: string[], configKey?: string, description: string }> = {
  // iam 依赖 crypto（password hash）/ db（user 存储）/ cache（session 缓存）
  'iam': {
    packages: ['@h-ai/iam'],
    configKey: 'iam',
    get description() {
      return cliM('cli_featureIamName')
    },
  },
  // 'db' 和 'reldb' 都映射到 @h-ai/reldb，兼容用户习惯（hai add db 和 hai add reldb 均可）
  'db': {
    packages: ['@h-ai/reldb'],
    configKey: 'db',
    get description() {
      return cliM('cli_featureDbName')
    },
  },
  'reldb': {
    packages: ['@h-ai/reldb'],
    configKey: 'db',
    get description() {
      return cliM('cli_featureDbName')
    },
  },
  'cache': {
    packages: ['@h-ai/cache'],
    configKey: 'cache',
    get description() {
      return cliM('cli_featureCacheName')
    },
  },
  'ai': {
    packages: ['@h-ai/ai'],
    configKey: 'ai',
    get description() {
      return cliM('cli_featureAiName')
    },
  },
  'storage': {
    packages: ['@h-ai/storage'],
    configKey: 'storage',
    get description() {
      return cliM('cli_featureStorageName')
    },
  },
  'crypto': {
    packages: ['@h-ai/crypto'],
    get description() {
      return cliM('cli_featureCryptoName')
    },
  },
  'kit': {
    packages: ['@h-ai/kit'],
    configKey: 'kit',
    get description() {
      return cliM('cli_featureKitName')
    },
  },
  'ui': {
    packages: ['@h-ai/ui'],
    get description() {
      return cliM('cli_featureUiName')
    },
  },
  'deploy': {
    packages: ['@h-ai/deploy'],
    configKey: 'deploy',
    get description() {
      return cliM('cli_featureDeployName')
    },
  },
  'vecdb': {
    packages: ['@h-ai/vecdb'],
    configKey: 'vecdb',
    get description() {
      return cliM('cli_featureVecdbName')
    },
  },
  'datapipe': {
    packages: ['@h-ai/datapipe'],
    get description() {
      return cliM('cli_featureDatapipeName')
    },
  },
  'tools': {
    packages: ['@h-ai/tools'],
    get description() {
      return cliM('cli_featureToolsName')
    },
  },
  'reach': {
    packages: ['@h-ai/reach'],
    configKey: 'reach',
    get description() {
      return cliM('cli_featureReachName')
    },
  },
  'feedback': {
    packages: ['@h-ai/feedback'],
    configKey: 'feedback',
    get description() {
      return cliM('cli_featureFeedbackName')
    },
  },
  'scheduler': {
    packages: ['@h-ai/scheduler'],
    configKey: 'scheduler',
    get description() {
      return cliM('cli_featureSchedulerName')
    },
  },
  'audit': {
    packages: ['@h-ai/audit'],
    configKey: 'audit',
    get description() {
      return cliM('cli_featureAuditName')
    },
  },
  'payment': {
    packages: ['@h-ai/payment'],
    configKey: 'payment',
    get description() {
      return cliM('cli_featurePaymentName')
    },
  },
  'capacitor': {
    packages: ['@h-ai/capacitor'],
    get description() {
      return cliM('cli_featureCapacitorName')
    },
  },
  'api-client': {
    packages: ['@h-ai/api-client'],
    get description() {
      return cliM('cli_featureApiClientName')
    },
  },
}

/** 根据实际 catalog 说明符补齐工作区条目，保留已有 YAML 注释和固定版本。 */
async function updateWorkspaceCatalog(workspaceDir: string, dependencies: Record<string, string>): Promise<boolean> {
  const names = Object.keys(dependencies).filter(name => name.startsWith('@h-ai/') && dependencies[name] === 'catalog:')
  if (names.length === 0)
    return false
  const workspacePath = path.join(workspaceDir, 'pnpm-workspace.yaml')
  const document = parseDocument(await fileExists(workspacePath)
    ? await fse.readFile(workspacePath, 'utf8')
    : 'packages: []\n')
  if (document.errors.length > 0) {
    throw new Error(cliM('cli_project_config_invalid', {
      params: { path: workspacePath },
    }))
  }
  const currentVersion = document.getIn(['catalog', '@h-ai/core'])
  const version = typeof currentVersion === 'string' && /^[~^]?\d+\.\d+\.\d+/.test(currentVersion)
    ? currentVersion
    : getCliVersion()
  const missing = names.filter(name => !document.hasIn(['catalog', name]))
  if (missing.length === 0)
    return false
  for (const name of missing)
    document.setIn(['catalog', name], version)
  await writeFile(workspacePath, document.toString())
  return true
}

/** 补加入生产环境的新字段和说明，已有变量值及文件正文原样保留。 */
async function updateProductionEnvironment(directory: string, features: FeatureId[]): Promise<boolean> {
  const file = path.join(directory, '.env.prod')
  const previous = await fileExists(file)
    ? await fse.readFile(file, 'utf8')
    : ''
  const values = core.config.parseEnv(previous)
  const existingLines = new Set(previous.split(/\r?\n/))
  const generated = generateProductionEnvironment(features, values.HAI_DB_TYPE === 'mysql'
    ? {
        db: { type: 'mysql' },
      }
    : undefined)
  const content = generated.trimEnd().split('\n\n').map(block => block.split('\n').filter((line) => {
    const name = /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1]
    return name
      ? !Object.hasOwn(values, name)
      : !existingLines.has(line)
  }).join('\n')).filter(Boolean).join('\n\n')
  if (!content)
    return false
  const separator = previous
    ? (previous.endsWith('\n')
        ? '\n'
        : '\n\n')
    : ''
  await writeFile(file, `${previous}${separator}${content}\n`)
  return true
}

/**
 * 增量添加模块到现有应用。补齐声明、配置、环境和支持文件，默认重新执行包管理器安装以支持失败重试。
 * @param options - 命令参数；对应命令的工作目录、非交互与安装选项。
 * @returns 依赖声明、配置和支持文件完成；取消选择时不写入。
 * @throws Error - 项目无效、模块未知、写入或安装失败。
 * @example 模块内部上下文
 * ```ts
 * // 前提：当前目录是要修改的现有 hai 项目。
 * await addModule({ cwd: process.cwd(), module: 'ai', install: false })
 * // 然后自行安装依赖，并在应用启动链路初始化新增模块；此命令不修改业务启动代码。
 * ```
 */
export async function addModule(options: AddModuleOptions): Promise<void> {
  const spinner = ora()

  try {
    const project = await resolveProjectLayout(options.cwd ?? '.')
    const installed = new Set(describeProject(project.packageDir, project.manifest).haiPackages)
    const rootInstalled = new Set(describeProject(project.root, project.rootManifest).haiPackages)
    let moduleName = options.module
    if (!moduleName) {
      const choices = Object.entries(MODULE_MAP)
        .filter(([key, def]) => !def.packages.every(p => (key === 'deploy'
          ? rootInstalled
          : installed).has(p)))
        .map(([key, def]) => ({
          title: `${chalk.bold(key.padEnd(10))} ${chalk.gray(def.description)}`,
          value: key,
        }))

      if (choices.length === 0) {
        writeCliMessage(chalk.green(cliM('cli_addAllInstalled')))
        return
      }

      const { selected } = await prompts({
        type: 'select',
        hint: cliM('cli_selectHint'),
        name: 'selected',
        message: cliM('cli_addModulePrompt'),
        choices,
      })

      if (!selected)
        return
      moduleName = String(selected)
    }

    if (!moduleName || !Object.hasOwn(MODULE_MAP, moduleName)) {
      throw new Error(`${cliM('cli_addUnknownModule', {
        params: { module: moduleName },
      })}\n${cliM('cli_addAvailableModules', {
        params: {
          modules: Object.keys(MODULE_MAP).join(', '),
        },
      })}`)
    }
    const definition = MODULE_MAP[moduleName]!
    const isDeploy = moduleName === 'deploy'
    const packageDir = isDeploy ? project.root : project.packageDir
    const manifest = isDeploy ? project.rootManifest : project.manifest
    const selected = definition.configKey === 'db'
      ? 'db'
      : moduleName as FeatureId
    const features = resolveFeatureDependencies([selected])
    const packages = new Set(features.flatMap(feature => MODULE_MAP[feature]?.packages ?? []))
    const declared = {
      ...manifest.devDependencies,
      ...manifest.dependencies,
    }
    const missing = [...packages].filter(name => !Object.hasOwn(declared, name))
    const depVersion = Object.entries(declared).some(([name, version]) => name.startsWith('@h-ai/') && version === 'catalog:')
      ? 'catalog:'
      : getCliVersion()

    for (const name of missing) {
      declared[name] = depVersion
      if (isDeploy) {
        manifest.devDependencies ??= {}
        manifest.devDependencies[name] = depVersion
      }
      else {
        manifest.dependencies ??= {}
        manifest.dependencies[name] = depVersion
      }
    }
    const catalogUpdated = await updateWorkspaceCatalog(project.workspaceDir, declared)
    if (missing.length) {
      spinner.start(cliM('cli_addUpdateManifest'))
      await fse.writeJson(path.join(packageDir, 'package.json'), manifest, { spaces: 2 })
      spinner.succeed()
    }

    let configUpdated = false
    if (isDeploy) {
      configUpdated = await ensureDeployConfig(project.root)
    }
    else {
      for (const feature of features) {
        const key = MODULE_MAP[feature]?.configKey
        if (!key)
          continue
        const file = path.join(packageDir, 'config', `_${key}.yml`)
        if (await fileExists(file))
          continue
        await writeFile(file, generateConfigFile(key))
        writeCliMessage(chalk.gray(cliM(feature === selected
          ? 'cli_addConfig'
          : 'cli_addDependencyConfig', {
          params: { config: key },
        })))
        configUpdated = true
      }
    }

    const { generateProjectAiSupport, resolveSkillNamesForPackages } = await import('./cli-skill-templates.js')
    const generatedFiles = await generateProjectAiSupport(
      project.root,
      resolveSkillNamesForPackages([
        ...rootInstalled,
        ...installed,
        ...packages,
      ]),
      { overwriteSkills: false, overwriteBridgeFiles: false },
    )

    const envUpdated = !isDeploy && await updateProductionEnvironment(project.envDir, features)
    if (options.install !== false) {
      spinner.start(cliM('cli_addInstall'))
      const { execSync } = await import('node:child_process')
      const pm = await fileExists(path.join(project.workspaceDir, 'pnpm-workspace.yaml'))
        ? 'pnpm'
        : await detectPackageManager(project.workspaceDir)
      try {
        execSync(`${pm} install`, { cwd: project.workspaceDir, stdio: 'pipe', encoding: 'utf8' })
      }
      catch (error) {
        const detail = core.sanitize.sanitizeText(error instanceof Error
          ? error.message
          : String(error))
        throw new Error(`${cliM('cli_installFailed', {
          params: { pm },
        })}\n${detail}`)
      }
      spinner.succeed()
    }

    if (missing.length || catalogUpdated || configUpdated || envUpdated) {
      writeCliMessage(chalk.green(cliM('cli_addSuccess', {
        params: { module: moduleName },
      })))
      if (missing.length) {
        writeCliMessage(cliM('cli_addPackages'))
        for (const pkg of missing)
          writeCliMessage(chalk.cyan(`  ${pkg}`))
      }
    }
    else {
      writeCliMessage(chalk.yellow(cliM(generatedFiles.length ? 'cli_addSupportCompleted' : 'cli_addAlreadyInstalled', {
        params: { module: moduleName },
      })))
    }
    for (const file of generatedFiles) {
      writeCliMessage(chalk.gray(cliM('cli_addSupportFile', {
        params: { file },
      })))
    }
  }
  catch (error) {
    if (spinner.isSpinning)
      spinner.fail()
    writeCliError(chalk.red(cliM('cli_addFailed')), error)
    throw error
  }
}
