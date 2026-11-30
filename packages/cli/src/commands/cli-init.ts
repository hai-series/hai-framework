/**
 * @h-ai/cli — 项目初始化/校验命令
 *
 * 校验现有项目配置完整性，补全缺失的配置文件。
 * @module cli-init
 */

import type { GlobalOptions } from '../cli-types.js'
import path from 'node:path'
import chalk from 'chalk'
import ora from 'ora'
import { cliM } from '../cli-i18n.js'
import { fileExists, writeCliError, writeCliMessage, writeFile } from '../cli-utils.js'
import { generateConfigFile } from './cli-config-templates.js'
import { describeProject, ensureDeployConfig, readProjectConfig, resolveProjectLayout } from './cli-project-config.js'

/**
 * init 命令选项
 * @example 模块内部上下文
 * ```ts
 * const options: InitOptions = { cwd: '/workspace/shop', force: false } // force=true 会覆盖已有模块 YAML。
 * ```
 */
export interface InitOptions extends GlobalOptions {
  /** 强制重新生成配置 */
  force?: boolean
}

/**
 * 模块到配置文件的映射
 */
const MODULE_CONFIG_MAP: Record<string, { configKey: string, label: string }> = {
  '@h-ai/core': {
    configKey: 'core',
    get label() { return cliM('cli_coreLabel') },
  },
  '@h-ai/serv': {
    configKey: 'serv',
    get label() { return cliM('cli_serviceLabel') },
  },
  '@h-ai/kit': {
    configKey: 'kit',
    get label() { return cliM('cli_featureKitName') },
  },
  '@h-ai/reldb': {
    configKey: 'db',
    get label() { return cliM('cli_featureDbName') },
  },
  '@h-ai/cache': {
    configKey: 'cache',
    get label() { return cliM('cli_featureCacheName') },
  },
  '@h-ai/iam': {
    configKey: 'iam',
    get label() { return cliM('cli_featureIamName') },
  },
  '@h-ai/storage': {
    configKey: 'storage',
    get label() { return cliM('cli_featureStorageName') },
  },
  '@h-ai/ai': {
    configKey: 'ai',
    get label() { return cliM('cli_featureAiName') },
  },
  '@h-ai/vecdb': {
    configKey: 'vecdb',
    get label() { return cliM('cli_featureVecdbName') },
  },
  '@h-ai/reach': {
    configKey: 'reach',
    get label() { return cliM('cli_featureReachName') },
  },
  '@h-ai/feedback': {
    configKey: 'feedback',
    get label() { return cliM('cli_featureFeedbackName') },
  },
  '@h-ai/scheduler': {
    configKey: 'scheduler',
    get label() { return cliM('cli_featureSchedulerName') },
  },
  '@h-ai/audit': {
    configKey: 'audit',
    get label() { return cliM('cli_featureAuditName') },
  },
  '@h-ai/payment': {
    configKey: 'payment',
    get label() { return cliM('cli_featurePaymentName') },
  },
}

/**
 * 补齐现有应用的运行时 YAML、根部署分区及 AI 支持。强制模式只重建已声明模块的 YAML。
 * @param options - 工作目录及是否覆盖现有运行时 YAML。
 * @returns 配置与支持文件处理完成。
 * @throws Error - 工程缺失、无效或无法写入。
 * @example 模块内部上下文
 * ```ts
 * // 前提：当前目录已有 hai 项目的 package.json。
 * await initProject({ cwd: process.cwd(), force: false }) // 等价 hai init；只补缺失配置。
 * ```
 */
export async function initProject(options: InitOptions): Promise<void> {
  const spinner = ora()

  try {
    spinner.start(cliM('cli_initDetecting'))
    const layout = await resolveProjectLayout(options.cwd ?? '.')
    const project = describeProject(layout.packageDir, layout.manifest)
    const rootPackages = describeProject(layout.root, layout.rootManifest).haiPackages
    const hasDeploy = [
      ...rootPackages,
      ...project.haiPackages,
    ].includes('@h-ai/deploy')
    const deployFile = path.join(layout.root, 'hai.json')
    const hasDeployConfig = hasDeploy && await fileExists(deployFile) && readProjectConfig(deployFile).deploy !== undefined
    const configs = []
    for (const pkg of project.haiPackages) {
      const def = MODULE_CONFIG_MAP[pkg]
      if (!def)
        continue
      const file = path.join(layout.packageDir, 'config', `_${def.configKey}.yml`)
      configs.push({ ...def, file, exists: await fileExists(file) })
    }

    spinner.succeed(cliM('cli_initDetected', {
      params: {
        name: chalk.cyan(project.name),
      },
    }))

    const { generateProjectAiSupport, resolveSkillNamesForPackages } = await import('./cli-skill-templates.js')
    const generatedFiles = await generateProjectAiSupport(layout.root, resolveSkillNamesForPackages([
      ...rootPackages,
      ...project.haiPackages,
    ]), {
      overwriteSkills: false,
      overwriteBridgeFiles: false,
    })
    for (const file of generatedFiles)
      writeCliMessage(chalk.gray(`  + ${file}`))

    writeCliMessage('')
    writeCliMessage(chalk.bold(cliM('cli_initStatus')))
    writeCliMessage(cliM('cli_initName', {
      params: { name: project.name },
    }))
    writeCliMessage(cliM('cli_initVersion', {
      params: { version: project.version },
    }))
    writeCliMessage(cliM('cli_initModules', {
      params: {
        modules: [
          ...new Set([
            ...project.haiPackages,
            ...rootPackages,
          ]),
        ].join(', '),
      },
    }))
    writeCliMessage('')

    const existing = configs.filter(config => config.exists)
    const missing = configs.filter(config => !config.exists)
    if (existing.length || hasDeployConfig) {
      writeCliMessage(chalk.bold(cliM('cli_initExisting')))
      for (const config of existing)
        writeCliMessage(chalk.green(`  ✔ ${path.relative(layout.root, config.file)}`))
      if (hasDeployConfig)
        writeCliMessage(chalk.green('  ✔ hai.json (deploy)'))
    }

    if (missing.length || (hasDeploy && !hasDeployConfig)) {
      writeCliMessage(chalk.bold(cliM('cli_initMissing')))
      for (const config of missing)
        writeCliMessage(chalk.yellow(`  ✘ ${path.relative(layout.root, config.file)} (${config.label})`))
      if (hasDeploy && !hasDeployConfig)
        writeCliMessage(chalk.yellow('  ✘ hai.json (deploy)'))

      spinner.start(cliM('cli_initGenerating'))
      for (const config of missing)
        await writeFile(config.file, generateConfigFile(config.configKey))
      const deployGenerated = hasDeploy && !hasDeployConfig && await ensureDeployConfig(layout.root)
      spinner.succeed(cliM('cli_initGenerated', {
        params: { count: missing.length + Number(deployGenerated) },
      }))
    }

    if (options.force && existing.length) {
      spinner.start(cliM('cli_initRegenerating'))
      for (const config of existing)
        await writeFile(config.file, generateConfigFile(config.configKey))
      spinner.succeed(cliM('cli_initRegenerated', {
        params: { count: existing.length },
      }))
    }

    const changed = missing.length > 0 || (hasDeploy && !hasDeployConfig) || (options.force && existing.length > 0)
    writeCliMessage('')
    writeCliMessage(chalk.green(cliM(changed ? 'cli_initSuccess' : 'cli_initReady')))
    if (changed) {
      writeCliMessage('')
      writeCliMessage(chalk.gray(cliM('cli_nextSteps')))
      writeCliMessage(chalk.gray(cliM('cli_initEditConfig')))
      writeCliMessage(chalk.gray(cliM('cli_initStartDev')))
    }
    writeCliMessage('')
  }
  catch (error) {
    if (spinner.isSpinning)
      spinner.fail()
    writeCliError(chalk.red(cliM('cli_initFailed')), error)
    throw error
  }
}
