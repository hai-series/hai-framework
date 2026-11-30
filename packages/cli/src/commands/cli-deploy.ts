/**
 * @h-ai/cli — 部署命令
 *
 * 使用: hai deploy [appDir]
 * @module cli-deploy
 */

import type { LogLevel } from '@h-ai/core'
import type { DeploymentEnvironment } from '@h-ai/deploy'
import type { GlobalOptions } from '../cli-types.js'
import type { BuildDownloadOptions } from './cli-build-downloads.js'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseEnv } from 'node:util'
import { core, LogLevelSchema } from '@h-ai/core'
import chalk from 'chalk'
import ora from 'ora'
import prompts from 'prompts'
import { cliM } from '../cli-i18n.js'
import { writeCliError, writeCliMessage } from '../cli-utils.js'
import { preflightDownloadProxy, resolveBuildDownloads } from './cli-build-downloads.js'
import { buildCommand } from './cli-build.js'
import { configureDeployMiddleware } from './cli-deploy-middleware.js'
import { projectConfigPath, readProjectConfig } from './cli-project-config.js'

/**
 * deploy 命令选项
 * 构建与部署分离；bundleOnly 只打包，不表示服务已上线。SSH 中断后的远端状态需按部署 ID 与结果文件核对。
 * @example 模块内部上下文
 * ```ts
 * const options: DeployCommandOptions = { cwd: '/workspace/shop', appDir: 'packages/shop-serv', env: 'prod', yes: true, bundleOnly: true, output: '.hai/shop.tar' }
 * ```
 */
export interface DeployCommandOptions extends GlobalOptions, BuildDownloadOptions {
  /** 只读检查，不初始化 Provider、不写配置、不构建、不连接目标。 */
  plan?: boolean
  /** 配合 plan，只读检查目标 current 与成功发布目录。 */
  inspectRemote?: boolean
  /** 部署环境；省略时必须交互输入。 */
  env?: string
  /** 环境文件目录，默认扫描应用/workspace 根。 */
  envDir?: string
  /** 非交互模式：保留完整的目标配置，其余采用当前后端默认配置。 */
  yes?: boolean
  /** 应用目录 */
  appDir?: string
  /** 已配置完备，跳过全部中间件处理并直接部署。 */
  skipMiddleware?: boolean
  /** 已构建镜像目录。 */
  artifactDir?: string
  /** 本次更新的服务，逗号分隔。 */
  services?: string
  /** 先构建镜像。 */
  build?: boolean
  /** 同时构建的应用镜像数，默认 2。 */
  concurrency?: number
  /** 本地容器引擎。 */
  runtime?: 'auto' | 'podman' | 'docker'
  /** 构建阶段的网络与原生依赖设置。 */
  network?: string
  httpProxy?: boolean
  /** 只生成 tar，手工搬运。 */
  bundleOnly?: boolean
  /** 部署 tar 输出路径。 */
  output?: string
}

/** 配置输入中的可选对象；不让未完成的配置绕过最终 Provider Schema。 */
function configObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

/** 将部署 Schema 的问题整理成字段和约束，避免输出输入值或未知配置键。 */
function describeDeployConfigIssues(issues: readonly { path: readonly PropertyKey[], code: string, message: string }[], prefix = 'deploy'): string {
  return issues.map((issue) => {
    const field = [prefix, ...issue.path].join('.')
    const reason = issue.code === 'unrecognized_keys'
      ? cliM('cli_deploy_config_unknown_fields')
      : core.sanitize.sanitizeText(issue.message)
    return cliM('cli_deploy_middleware_field_error', {
      params: { variable: field, reason },
    })
  }).join('\n')
}

/**
 * 补齐部署目标，完整配置直接复用；SSH 参数和平台 Token 只写 `.env.<环境>.local`。
 * @example 首次输入主机和密钥或密码后，下次执行 `hai deploy --env prod` 自动复用。
 */
async function configureDeployTarget(module: typeof import('@h-ai/deploy'), config: Record<string, unknown>, environment: DeploymentEnvironment, nonInteractive?: boolean, bundleOnly?: boolean): Promise<void> {
  const original = configObject(config.provider)
  let editBundleTarget = false
  if (bundleOnly) {
    const existing = original
    if (existing.type && existing.type !== 'docker-ssh')
      throw new Error(cliM('cli_deploy_bundle_provider'))
    config.provider = {
      type: 'docker-ssh',
      remote: { runtime: 'auto' },
      expose: { hostPort: 3000 },
      ...existing,
    }
    const candidate = module.ProviderConfigSchema.safeParse(config.provider)
    // 仅打包不依赖 SSH；未填写完整的连接由交付目录中的目标文件补齐。
    if (!candidate.success && candidate.error.issues.some(issue => issue.path[0] === 'ssh')) {
      const provider = configObject(config.provider)
      delete provider.ssh
    }
    if (!nonInteractive) {
      const answer = await prompts({
        type: 'confirm',
        name: 'value',
        message: cliM('cli_deploy_bundle_configure_ssh'),
        initial: false,
      })
      if (answer.value === undefined)
        throw new Error(cliM('cli_deploy_cancelled'))
      editBundleTarget = answer.value === true
    }
  }
  const current = module.ProviderConfigSchema.safeParse(config.provider)
  if (!editBundleTarget && current.success && (bundleOnly || current.data.type !== 'docker-ssh' || current.data.ssh)) {
    config.provider = current.data
    writeCliMessage(bundleOnly
      ? cliM('cli_deploy_bundle_target')
      : cliM('cli_deploy_target_reused', {
          params: {
            target: current.data.type === 'docker-ssh' && current.data.ssh
              ? `${current.data.ssh.username}@${current.data.ssh.host}:${current.data.ssh.port}`
              : 'Vercel',
          },
        }))
    return
  }
  if (nonInteractive || (bundleOnly && !editBundleTarget)) {
    throw new Error(cliM('cli_deploy_target_missing', {
      params: {
        fields: current.success
          ? 'provider.ssh'
          : describeDeployConfigIssues(current.error.issues, 'provider'),
      },
    }))
  }

  const platform = bundleOnly
    ? { value: 'docker-ssh' }
    : await prompts({
        type: 'select',
        name: 'value',
        message: cliM('cli_deploy_target_platform'),
        choices: [
          {
            title: cliM('cli_deploy_target_ssh'),
            value: 'docker-ssh',
          },
          { title: 'Vercel', value: 'vercel' },
        ],
        initial: original.type === 'vercel'
          ? 1
          : 0,
      })
  if (!platform.value)
    throw new Error(cliM('cli_deploy_cancelled'))

  const input = async (name: string, initial: unknown, options: { optional?: boolean, secret?: boolean, keepSecret?: boolean, port?: boolean, trim?: boolean } = {}): Promise<string> => {
    const answer = await prompts({
      type: options.secret ? 'password' : 'text',
      name: 'value',
      message: options.keepSecret
        ? cliM('cli_deploy_inputPASSWORDKEEP')
        : cliM(`cli_deploy_input${name.split('_').at(-1)}` as Parameters<typeof cliM>[0]),
      initial: options.secret
        ? undefined
        : initial === undefined
          ? ''
          : String(initial),
      validate: (value: string) => options.port
        ? (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535) || cliM('cli_deploy_port_invalid')
        : options.optional || !!(options.trim === false
          ? value
          : value.trim()) || cliM('cli_deploy_invalid_value'),
    })
    if (answer.value === undefined)
      throw new Error(cliM('cli_deploy_cancelled'))
    return options.trim === false
      ? String(answer.value)
      : String(answer.value).trim()
  }
  let provider: Record<string, unknown>
  if (platform.value === 'docker-ssh') {
    writeCliMessage(cliM('cli_deploy_target_ssh_hint'))
    const ssh = configObject(original.ssh)
    const remote = configObject(original.remote)
    const expose = configObject(original.expose)
    const host = await input('HAI_DEPLOY_PROVIDER_SSH_HOST', ssh.host)
    const port = Number(await input('HAI_DEPLOY_PROVIDER_SSH_PORT', ssh.port ?? 22, { port: true }))
    const username = await input('HAI_DEPLOY_PROVIDER_SSH_USERNAME', ssh.username)
    const previousPasswordMode = ssh.auth === 'password' || (ssh.auth !== 'key' && typeof ssh.password === 'string' && ssh.password.length > 0)
    const authentication = await prompts({
      type: 'select',
      name: 'value',
      message: cliM('cli_deploy_target_auth'),
      choices: [
        {
          title: cliM('cli_deploy_target_auth_key'),
          value: 'key',
        },
        {
          title: cliM('cli_deploy_target_auth_password'),
          value: 'password',
        },
      ],
      initial: previousPasswordMode ? 1 : 0,
    })
    if (!['key', 'password'].includes(authentication.value))
      throw new Error(cliM('cli_deploy_cancelled'))
    const auth = authentication.value as 'key' | 'password'
    const previousPassword = previousPasswordMode && typeof ssh.password === 'string' && ssh.password.length > 0
      ? ssh.password
      : undefined
    const password = auth === 'password'
      ? previousPassword && !editBundleTarget
        ? previousPassword
        : await input('HAI_DEPLOY_PROVIDER_SSH_PASSWORD', undefined, {
          secret: true,
          trim: false,
          optional: !!previousPassword,
          keepSecret: !!previousPassword,
        }) || previousPassword
      : undefined
    const identityFile = auth === 'key'
      ? await input('HAI_DEPLOY_PROVIDER_SSH_IDENTITYFILE', ssh.identityFile, { optional: true })
      : undefined
    const knownHostsFile = await input('HAI_DEPLOY_PROVIDER_SSH_KNOWNHOSTSFILE', ssh.knownHostsFile, { optional: true })
    const baseDir = await input('HAI_DEPLOY_PROVIDER_REMOTE_BASEDIR', remote.baseDir || '/opt/hai/apps')
    const runtimeChoices = [
      ...['auto', 'podman', 'docker'].map(value => ({ title: value, value })),
      { title: 'Rootless Docker', value: 'docker-rootless' },
    ]
    const runtime = await prompts({
      type: 'select',
      name: 'value',
      message: cliM('cli_deploy_target_runtime'),
      choices: runtimeChoices,
      initial: Math.max(0, runtimeChoices.findIndex(choice => choice.value === (remote.dockerMode === 'rootless'
        ? 'docker-rootless'
        : remote.runtime))),
    })
    if (!runtime.value)
      throw new Error(cliM('cli_deploy_cancelled'))
    const hostPort = Number(await input('HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT', expose.hostPort || 3000, { port: true }))
    const containerPort = Number(await input('HAI_DEPLOY_PROVIDER_EXPOSE_CONTAINERPORT', expose.containerPort || 3000, { port: true }))
    provider = {
      type: 'docker-ssh',
      ssh: {
        ...ssh,
        host,
        port,
        username,
        auth,
        password,
        identityFile: identityFile || undefined,
        knownHostsFile: knownHostsFile || undefined,
      },
      remote: {
        ...remote,
        baseDir,
        runtime: runtime.value === 'docker-rootless'
          ? 'docker'
          : runtime.value,
        dockerMode: runtime.value === 'docker-rootless'
          ? 'rootless'
          : undefined,
      },
      expose: {
        ...expose,
        type: 'port',
        hostPort,
        containerPort,
      },
    }
  }
  else {
    provider = { type: 'vercel', token: await input('HAI_DEPLOY_PROVIDER_TOKEN', undefined, { secret: true }) }
  }
  const validated = module.ProviderConfigSchema.safeParse(provider)
  if (!validated.success)
    throw new Error(cliM('cli_deploy_invalid_value'))
  const saved = module.deploy.saveDeploymentEnvironment(environment, { HAI_DEPLOY_PROVIDER: validated.data }, {
    private: true,
    replace: ['HAI_DEPLOY_PROVIDER'],
  })
  if (!saved.success)
    throw new Error(saved.error.message)
  config.provider = validated.data
  writeCliMessage(cliM('cli_deploy_target_saved'))
}

/** 所有模板共用的公开入口环节；配置保存到选中环境的私有层。 */
async function configureDeployHttps(module: typeof import('@h-ai/deploy'), config: Record<string, unknown>, environment: DeploymentEnvironment, nonInteractive?: boolean, partial?: boolean): Promise<void> {
  const provider = configObject(config.provider)
  if (provider.type !== 'docker-ssh' || nonInteractive || partial)
    return
  const expose = configObject(provider.expose)
  const previous = configObject(expose.https)
  const configured = Boolean(previous.type || expose.publicUrl)
  const selection = await prompts({
    type: 'select',
    name: 'httpsMode',
    message: cliM('cli_deploy_https_mode'),
    choices: [
      {
        title: cliM(configured ? 'cli_deploy_https_keep' : 'cli_deploy_https_off'),
        value: 'keep',
      },
      {
        title: cliM('cli_deploy_https_external'),
        value: 'external',
      },
      {
        title: cliM('cli_deploy_https_files'),
        value: 'files',
      },
      { title: 'Let\'s Encrypt (Certbot)', value: 'letsencrypt' },
      ...(configured
        ? [
            {
              title: cliM('cli_deploy_https_off'),
              value: 'off',
            },
          ]
        : []),
    ],
  })
  if (selection.httpsMode === undefined)
    throw new Error(cliM('cli_deploy_cancelled'))
  if (selection.httpsMode === 'keep')
    return
  const ask = async (name: string, initial?: unknown): Promise<string> => {
    const answer = await prompts({
      type: 'text',
      name,
      message: cliM((`cli_deploy_${name}`) as Parameters<typeof cliM>[0]),
      initial: initial === undefined
        ? ''
        : String(initial),
      validate: (value: string) => !!value.trim() || cliM('cli_deploy_invalid_value'),
    })
    if (answer[name] === undefined)
      throw new Error(cliM('cli_deploy_cancelled'))
    return String(answer[name]).trim()
  }
  let https: Record<string, unknown> | undefined
  let hostAddress: string | undefined
  let hostPort = expose.hostPort
  let publicUrl: string | undefined
  if (selection.httpsMode === 'external') {
    publicUrl = await ask('publicUrl', expose.publicUrl)
    hostAddress = await ask('hostAddress', expose.hostAddress ?? '127.0.0.1')
    hostPort = Number(await ask('internalPort', hostPort))
  }
  else if (selection.httpsMode !== 'off') {
    https = {
      type: selection.httpsMode,
      domain: await ask('httpsDomain', previous.domain),
      port: Number(await ask('httpsPort', previous.port ?? 443)),
      redirectHttp: true,
    }
    if (https.type === 'files') {
      https.certificateFile = await ask('httpsCertificate', previous.certificateFile)
      https.privateKeyFile = await ask('httpsPrivateKey', previous.privateKeyFile)
    }
    else {
      hostPort = 80
      writeCliMessage(cliM('cli_deploy_https_requirements'))
      https.email = await ask('httpsEmail', previous.email)
      const consent = await prompts({
        type: 'confirm',
        name: 'acceptTerms',
        message: cliM('cli_deploy_https_terms'),
        initial: previous.acceptTerms === true,
      })
      if (consent.acceptTerms !== true)
        throw new Error(cliM('cli_deploy_cancelled'))
      https.acceptTerms = true
    }
  }
  const parsed = module.ProviderConfigSchema.safeParse({
    ...provider,
    expose: {
      ...expose,
      hostPort,
      hostAddress,
      publicUrl,
      https,
    },
  })
  if (!parsed.success)
    throw new Error(cliM('cli_deploy_invalid_value'))
  const saved = module.deploy.saveDeploymentEnvironment(environment, { HAI_DEPLOY_PROVIDER: parsed.data }, {
    private: true,
    replace: ['HAI_DEPLOY_PROVIDER'],
  })
  if (!saved.success)
    throw new Error(saved.error.message)
  config.provider = parsed.data
  writeCliMessage(cliM('cli_deploy_https_saved'))
}

/** 固定本次部署所用目录；后续步骤只消费已选批次。 */
function resolveDeployArtifactDirectory(directory: string): string {
  const latest = resolve(directory, 'latest')
  if (!existsSync(latest))
    return directory
  try {
    const batch = readFileSync(latest, 'utf8').trim()
    if (/^[a-z0-9][\w.+-]*$/i.test(batch))
      return resolve(directory, batch)
  }
  catch { /* 统一返回制品诊断。 */ }
  throw new Error(cliM('cli_deploy_artifact_invalid'))
}

/**
 * 执行部署命令
 *
 * @param options - 部署选项
 * 显式加载目标环境、配置中间件并检查 HaiResult；退出时恢复原进程环境并关闭部署模块。
 * @throws Error - 扫描、配置、构建、打包或部署失败；SSH 本地终止不等于远端部署已停止。
 * @returns 部署或仅打包流程结束；具体模式见 bundleOnly。
 * @example 模块内部上下文
 * ```ts
 * // 前提：当前工程已构建镜像产物，且有根 hai.json.deploy 与生产公共/私有环境。
 * await deployCommand({ cwd: process.cwd(), env: 'prod', yes: true, bundleOnly: true, output: '.hai/shop.tar' })
 * // 等价：hai deploy --env prod --yes --bundle-only --output .hai/shop.tar。
 * ```
 */
export async function deployCommand(options: DeployCommandOptions): Promise<void> {
  const spinner = ora()
  const cwd = options.cwd ?? process.cwd()
  let appDir = resolve(cwd, options.appDir ?? '.')
  let closeDeploy: (() => Promise<void>) | null = null
  const originalEnv = { ...process.env }
  const originalLogLevels = new Map<typeof core, LogLevel>()
  originalLogLevels.set(core, core.logger.getLevel())
  // pretty 日志由后台线程输出，问答前产生的日志也可能插入菜单。
  const quietSetup = options.plan || !options.yes
  const initialLevel = quietSetup
    ? 'fatal'
    : LogLevelSchema.safeParse(process.env.HAI_CORE_LOGGING_LEVEL).data
  if (initialLevel)
    core.logger.setLevel(initialLevel)

  try {
    if (options.inspectRemote && !options.plan)
      throw new Error(cliM('cli_deploy_plan_options'))
    if (options.runtime && !['auto', 'podman', 'docker'].includes(options.runtime))
      throw new Error(cliM('cli_build_runtime_missing'))
    if (options.artifactDir && options.build)
      throw new Error(cliM('cli_deploy_build_artifact_conflict'))
    if (!options.build && (options.concurrency !== undefined || options.network !== undefined || options.npmSource !== undefined || options.npmRegistry !== undefined))
      throw new Error(cliM('cli_deploy_build_options_required'))
    let selectedServices = options.services?.split(',').map(name => name.trim())
    if (selectedServices && (!selectedServices.length || selectedServices.some(name => !/^[a-z][a-z0-9-]*$/.test(name)) || new Set(selectedServices).size !== selectedServices.length))
      throw new Error(cliM('cli_build_selection_invalid'))
    // 环境选择是第一步；取消、无 TTY 或缺文件均不能继续认证/开通资源。
    let environmentName = options.env
    if (!environmentName) {
      if (!process.stdin.isTTY)
        throw new Error(cliM('cli_deploy_environment_hint'))
      const answer = await prompts({
        type: 'text',
        name: 'environment',
        message: cliM('cli_deploy_environment'),
        initial: 'prod',
      })
      environmentName = answer.environment
      if (!environmentName)
        throw new Error(cliM('cli_deploy_cancelled'))
    }
    if (!options.plan && !options.yes && !process.stdin.isTTY)
      throw new Error(cliM('cli_deploy_environment_hint'))
    // 动态导入 @h-ai/deploy（允许 CLI 在未安装 deploy 时仍可使用其他命令）
    let deployModule: typeof import('@h-ai/deploy')
    try {
      // 全局安装的 CLI 先使用目标工程的 deploy 版本，不依赖 CLI 的开发依赖。
      const localRequire = createRequire(resolve(appDir, 'package.json'))
      let modulePath: string
      try {
        modulePath = localRequire.resolve('@h-ai/deploy')
      }
      catch {
        // 工作区回退仍从实际部署包导入，以便按包路径加载交付脚本。
        modulePath = createRequire(import.meta.url).resolve('@h-ai/deploy')
      }
      // 从实际部署包解析 Core，兼容 CLI 与部署包使用不同版本的情况。
      try {
        const corePath = createRequire(modulePath).resolve('@h-ai/core')
        const { core: deployCore } = await import(pathToFileURL(corePath).href) as typeof import('@h-ai/core')
        if (!originalLogLevels.has(deployCore)) {
          originalLogLevels.set(deployCore, deployCore.logger.getLevel())
          if (initialLevel)
            deployCore.logger.setLevel(initialLevel)
        }
      }
      catch { /* 若缺少部署包的依赖，由 deploy 导入错误统一提示。 */ }
      deployModule = await import(pathToFileURL(modulePath).href)
    }
    catch {
      writeCliError(chalk.red(cliM('cli_deploy_module_missing')))
      writeCliMessage(chalk.cyan('  pnpm add -D @h-ai/deploy'))
      throw new Error(cliM('cli_deploy_module_missing'))
    }

    const { deploy } = deployModule

    const scanResult = await deploy.scan(appDir, {
      environment: environmentName,
      envDir: options.envDir
        ? resolve(cwd, options.envDir)
        : undefined,
    })
    if (!scanResult.success) {
      throw new Error(cliM('cli_deploy_scan_failed', {
        params: { message: scanResult.error.message },
      }))
    }
    const scan = scanResult.data
    appDir = scan.appDir ?? appDir
    const buildFile = projectConfigPath(appDir)
    const buildRoot = dirname(buildFile)
    const project = existsSync(buildFile)
      ? readProjectConfig(buildFile)
      : {}
    const buildConfig = configObject(project.build)
    const imageNames = Array.isArray(buildConfig.images)
      ? buildConfig.images.flatMap((image) => {
          const name = configObject(image).name
          return typeof name === 'string'
            ? [name]
            : []
        })
      : ['serv', 'web']
    const names = [
      ...imageNames,
      ...(scan.middlewares ?? []).filter(item => ![
        'sqlite',
        'local',
        'memory',
        'disabled',
        'console',
        'lancedb',
      ].includes(item.backend)).map(item => item.service),
    ]
    const available = [
      ...new Set(names),
    ]
    if (selectedServices?.some(name => !available.includes(name))) {
      throw new Error(cliM('cli_deploy_services_invalid', {
        params: {
          services: available.join(', '),
        },
      }))
    }
    const environment = deployModule.deploy.loadDeploymentEnvironment({ environment: environmentName, envDir: scan.envDir ?? appDir })
    if (!environment.success)
      throw new Error(environment.error.message)
    if (options.plan) {
      if (options.build || options.bundleOnly || options.output || options.imageSource !== undefined || options.imageMirrors !== undefined || options.npmSource !== undefined || options.npmRegistry !== undefined || options.proxyMode !== undefined || options.proxyUrl !== undefined || options.proxyBypass !== undefined || options.httpProxy === false)
        throw new Error(cliM('cli_deploy_plan_options'))
      const loaded = deployModule.deploy.loadDeploymentConfig('deploy', buildFile, {
        ...process.env,
        ...environment.data.values,
      })
      if (!loaded.success)
        throw new Error(loaded.error.message)
      const validated = deployModule.DeployConfigSchema.safeParse(loaded.data)
      if (!validated.success) {
        throw new Error(cliM('cli_deploy_config_invalid', {
          params: {
            path: buildFile,
            fields: describeDeployConfigIssues(validated.error.issues),
          },
        }))
      }
      const plan = await deployModule.deploy.createDeploymentPlan(appDir, validated.data, {
        inspectRemote: options.inspectRemote,
        environment: environmentName,
        envDir: environment.data.envDir,
        selectedServices,
        skipMiddleware: options.skipMiddleware,
        artifactDir: options.artifactDir
          ? resolve(cwd, options.artifactDir)
          : undefined,
        runtime: options.runtime,
      })
      if (!plan.success)
        throw new Error(plan.error.message)
      writeCliMessage(JSON.stringify(plan.data, null, 2))
      return
    }
    Object.assign(process.env, environment.data.values)
    if (!quietSetup) {
      const level = LogLevelSchema.safeParse(process.env.HAI_CORE_LOGGING_LEVEL).data
      if (level) {
        for (const instance of originalLogLevels.keys())
          instance.logger.setLevel(level)
      }
    }

    // 1. 加载凭证
    spinner.start(cliM('cli_deploy_load_credentials'))
    const credResult = deploy.credentials.load()
    if (!credResult.success) {
      throw new Error(cliM('cli_deploy_credentials_failed', {
        params: { message: credResult.error.message },
      }))
    }
    spinner.succeed(cliM('cli_deploy_credentials_loaded', {
      params: { count: credResult.data.length },
    }))

    // 2. 读取部署配置
    spinner.start(cliM('cli_deploy_load_config'))
    const configPath = buildFile
    if (!existsSync(configPath)) {
      spinner.fail(chalk.red(cliM('cli_deploy_config_missing', {
        params: { path: configPath },
      })))
      writeCliMessage(chalk.cyan(cliM('cli_deploy_config_hint')))
      throw new Error(cliM('cli_deploy_config_missing', {
        params: { path: configPath },
      }))
    }

    const loadedConfig = deployModule.deploy.loadDeploymentConfig('deploy', configPath, process.env)
    if (!loadedConfig.success)
      throw new Error(loadedConfig.error.message)
    const deployConfig = loadedConfig.data
    spinner.succeed(cliM('cli_deploy_config_loaded'))
    let artifactDirectory = options.artifactDir
      ? resolve(cwd, options.artifactDir)
      : undefined
    const defaultArtifactDirectory = resolve(buildRoot, '.hai/build/docker')
    const selectExistingArtifact = async (): Promise<void> => {
      artifactDirectory = resolveDeployArtifactDirectory(artifactDirectory ?? defaultArtifactDirectory)
      if (selectedServices || !existsSync(resolve(artifactDirectory, 'manifest.json')))
        return
      try {
        const artifact = await deploy.readDeploymentArtifact(artifactDirectory)
        if (artifact.partial)
          selectedServices = artifact.images.map(image => image.name)
      }
      catch { throw new Error(cliM('cli_deploy_artifact_invalid')) }
    }
    const existingDockerTarget = configObject(deployConfig.provider).type === 'docker-ssh'
    if (existingDockerTarget && !options.build)
      await selectExistingArtifact()
    if (options.bundleOnly) {
      const provider = configObject(deployConfig.provider)
      if (provider.type && provider.type !== 'docker-ssh')
        throw new Error(cliM('cli_deploy_bundle_provider'))
      deployConfig.provider = {
        type: 'docker-ssh',
        remote: { runtime: 'auto' },
        expose: { hostPort: 3000 },
        ...provider,
      }
    }
    else {
      await configureDeployTarget(deployModule, deployConfig, environment.data, options.yes)
    }
    const dockerSsh = configObject(deployConfig.provider).type === 'docker-ssh'
    if (!dockerSsh && (selectedServices || options.build))
      throw new Error(cliM('cli_deploy_bundle_provider'))
    if (!existingDockerTarget && dockerSsh && !options.build)
      await selectExistingArtifact()

    if (!options.yes && !selectedServices && dockerSsh) {
      if (existsSync(buildFile)) {
        if (available.length > 1) {
          const choice = await prompts({
            type: 'multiselect',
            name: 'value',
            message: cliM('cli_deploy_choose_services'),
            choices: available.map(name => ({ title: name, value: name, selected: true })),
            min: 1,
          })
          if (!Array.isArray(choice.value) || choice.value.length === 0)
            throw new Error(cliM('cli_deploy_cancelled'))
          if (choice.value.length !== available.length)
            selectedServices = choice.value
        }
      }
    }

    spinner.succeed(cliM('cli_deploy_scanned', {
      params: {
        name: scan.appName,
        sveltekit: String(scan.isSvelteKit),
        services: scan.requiredServices.join(', ') || cliM('cli_deploy_none'),
      },
    }))

    const downloads = dockerSsh
      ? await resolveBuildDownloads(buildRoot, options)
      : undefined
    let builtImages = false
    if (options.build) {
      if (!existsSync(buildFile))
        throw new Error(cliM('cli_build_images_missing'))
      const imageNames = selectedServices?.filter(name => ['serv', 'web'].includes(name))
      if (!selectedServices || imageNames?.length) {
        writeCliMessage(cliM('cli_deploy_build_started'))
        const receipt = await buildCommand({
          ...options,
          cwd: buildRoot,
          target: 'image',
          images: imageNames?.join(','),
          yes: true,
          imageSource: downloads?.imageSource.type,
          imageMirrors: downloads?.imageSource.registries
            ? Object.entries(downloads.imageSource.registries).map(([key, value]) => `${key}=${value}`).join(',')
            : undefined,
          npmSource: downloads?.npmSource.type,
          npmRegistry: downloads?.npmSource.registry,
          proxyMode: downloads?.proxy.mode,
          proxyUrl: downloads?.proxy.url,
          proxyBypass: downloads?.proxy.bypass,
        })
        if (!receipt)
          throw new Error(cliM('cli_deploy_artifact_invalid'))
        artifactDirectory = receipt.artifactDir
        builtImages = true
      }
      else {
        artifactDirectory = resolveDeployArtifactDirectory(defaultArtifactDirectory)
      }
    }
    if (selectedServices) {
      writeCliMessage(cliM('cli_deploy_services', {
        params: {
          services: selectedServices.join(', '),
        },
      }))
    }
    let skipMiddleware = options.skipMiddleware || selectedServices?.every(name => ['serv', 'web'].includes(name))
    if (!skipMiddleware && !options.yes && !selectedServices && scan.haiModules?.includes('@h-ai/reach')
      && /^\s*\[\s*\]\s*$/.test(environment.data.values.HAI_REACH_PROVIDERS ?? '')) {
      writeCliMessage(cliM('cli_deploy_reach_empty', {
        params: {
          file: resolve(environment.data.envDir, `.env.${environment.data.environment}.local`),
        },
      }))
    }
    if (!skipMiddleware && !options.yes && scan.requiredServices.length) {
      const action = await prompts({
        type: 'select',
        name: 'value',
        message: cliM('cli_deploy_middleware_plan'),
        choices: [
          {
            title: cliM('cli_deploy_middleware_configure'),
            value: 'configure',
          },
          {
            title: cliM('cli_deploy_middleware_skip'),
            value: 'skip',
          },
        ],
      })
      if (!action.value)
        throw new Error(cliM('cli_deploy_cancelled'))
      skipMiddleware = action.value === 'skip'
    }
    if (skipMiddleware)
      writeCliMessage(cliM('cli_deploy_middleware_skipped'))
    const serviceModes = skipMiddleware
      ? Object.fromEntries(scan.requiredServices.map(service => [service, 'keep' as const]))
      : await configureDeployMiddleware(deployModule, {
          ...scan,
          middlewares: scan.middlewares?.filter(item => !selectedServices || selectedServices.includes(item.service)),
        }, environment.data, deployConfig, options.yes)
    if (skipMiddleware)
      deployConfig.services = undefined
    // 离线模式在构建和中间件配置之后最后询问；生成 tar 和 target 时使用同一份目标。
    if (options.bundleOnly)
      await configureDeployTarget(deployModule, deployConfig, environment.data, options.yes, true)
    await configureDeployHttps(deployModule, deployConfig, environment.data, options.yes, selectedServices !== undefined)
    // 刚写入文件的值不能被本次命令之前注入的快照覆盖；保留用户原有进程变量优先级。
    for (const key of Object.keys(process.env)) {
      if (originalEnv[key] === undefined)
        delete process.env[key]
    }
    Object.assign(process.env, originalEnv)
    const refreshed = deployModule.deploy.loadDeploymentEnvironment({ environment: environment.data.environment, envDir: environment.data.envDir })
    if (!refreshed.success)
      throw new Error(refreshed.error.message)
    Object.assign(process.env, refreshed.data.values)
    if (quietSetup) {
      const level = LogLevelSchema.safeParse(process.env.HAI_CORE_LOGGING_LEVEL).data
      for (const [instance, originalLevel] of originalLogLevels)
        instance.logger.setLevel(level ?? originalLevel)
    }

    // 4. 初始化 deploy 模块
    spinner.start(cliM('cli_deploy_initializing'))
    const validatedConfig = deployModule.DeployConfigSchema.safeParse(deployConfig)
    if (!validatedConfig.success) {
      throw new Error(cliM('cli_deploy_config_invalid', {
        params: {
          path: configPath,
          fields: describeDeployConfigIssues(validatedConfig.error.issues),
        },
      }))
    }
    const initResult = await deploy.init(validatedConfig.data)
    if (!initResult.success) {
      throw new Error(cliM('cli_deploy_init_failed', {
        params: { message: initResult.error.message },
      }))
    }
    closeDeploy = () => deploy.close()
    spinner.succeed(cliM('cli_deploy_initialized'))

    // 5. 执行部署
    spinner.start(cliM('cli_deploy_deploying'))
    if (downloads && !builtImages && (!selectedServices || selectedServices.some(name => !['serv', 'web'].includes(name))))
      await preflightDownloadProxy(options.runtime ?? 'auto', downloads.proxy)
    const deployResult = await deploy.deployApp(appDir, {
      imageSource: downloads?.imageSource,
      proxy: downloads?.proxy,
      selectedServices,
      runtime: options.runtime,
      onProgress: stage => writeCliMessage(cliM(`cli_deploy_stage_${stage}`)),
      skipMiddleware,
      artifactDir: artifactDirectory,
      bundleOnly: options.bundleOnly,
      output: options.output
        ? resolve(cwd, options.output)
        : undefined,
      environment: environment.data.environment,
      envDir: environment.data.envDir,
      serviceModes,
    })

    if (!deployResult.success) {
      const execution = deployModule.deploy.getDeployCommandState(deployResult.error)
      if (execution) {
        const localKey = execution.localTermination === 'not-started'
          ? 'cli_deploy_local_not_started'
          : execution.localTermination === 'confirmed'
            ? 'cli_deploy_local_confirmed'
            : 'cli_deploy_local_unknown'
        writeCliMessage(cliM(localKey))
        if (execution.remoteExecution) {
          writeCliMessage(cliM(execution.remoteExecution === 'finished'
            ? 'cli_deploy_remote_finished'
            : 'cli_deploy_remote_unknown'))
        }
        if (execution.remoteRecovery) {
          const recoveryKeys = {
            'not-needed': 'cli_deploy_recovery_not_needed',
            'passed': 'cli_deploy_recovery_passed',
            'failed': 'cli_deploy_recovery_failed',
            'stopped': 'cli_deploy_recovery_stopped',
          } as const
          writeCliMessage(cliM(recoveryKeys[execution.remoteRecovery]))
        }
        if (execution.deploymentId && execution.resultFile) {
          writeCliMessage(cliM('cli_deploy_result_check', {
            params: { id: execution.deploymentId, path: execution.resultFile },
          }))
        }
      }
      if (deployResult.error.ext?.recovery) {
        writeCliMessage(deployResult.error.suggestion ?? cliM('cli_deploy_command_failed'))
      }
      const vercelDeploymentId = deployResult.error.ext?.vercelDeploymentId
      if (typeof vercelDeploymentId === 'string' && /^[\w-]{1,128}$/.test(vercelDeploymentId)) {
        writeCliMessage(cliM('cli_deploy_id', {
          params: { id: vercelDeploymentId },
        }))
      }
      throw new Error(cliM('cli_deploy_failed', {
        params: { message: deployResult.error.message },
      }))
    }

    const status = deployResult.data.status
    if (status === 'error') {
      writeCliMessage(cliM('cli_deploy_id', {
        params: { id: deployResult.data.deploymentId },
      }))
      throw new Error(cliM('cli_deploy_command_failed'))
    }
    if (status === 'building') {
      spinner.stop()
      writeCliMessage(chalk.yellow(cliM('cli_deploy_building')))
    }
    else {
      spinner.succeed(chalk.green(cliM(status === 'packaged'
        ? 'cli_deploy_bundle_ready'
        : 'cli_deploy_success')))
    }
    writeCliMessage('')
    if (deployResult.data.bundlePath && (deployResult.data.status !== 'packaged' || !deployResult.data.instructions)) {
      writeCliMessage(cliM('cli_deploy_bundle_path', {
        params: { path: deployResult.data.bundlePath },
      }))
    }
    if (deployResult.data.status === 'packaged') {
      writeCliMessage(deployResult.data.instructions ?? '')
    }
    else {
      writeCliMessage(chalk.cyan(cliM('cli_deploy_url', {
        params: { url: deployResult.data.url },
      })))
    }
    writeCliMessage(chalk.gray(cliM('cli_deploy_id', {
      params: { id: deployResult.data.deploymentId },
    })))
    if (status !== 'building' && refreshed.data.values.HAI_ADMIN_DEFAULT_PASSWORD && (!selectedServices || selectedServices.includes(imageNames.includes('serv')
      ? 'serv'
      : 'web'))) {
      const passwordKey = 'HAI_ADMIN_DEFAULT_PASSWORD'
      const source = originalEnv[passwordKey] !== undefined
        ? cliM('cli_deploy_processEnvironment')
        : [
            `.env.${refreshed.data.environment}.local`,
            '.env.local',
            `.env.${refreshed.data.environment}`,
            '.env',
          ]
            .map(file => resolve(refreshed.data.envDir, file))
            .find(file => existsSync(file) && parseEnv(readFileSync(file, 'utf8'))[passwordKey] !== undefined)
      if (source) {
        writeCliMessage(chalk.cyan(cliM('cli_deploy_adminPasswordSource', {
          params: { source },
        })))
      }
    }
    writeCliMessage('')
  }
  catch (error) {
    spinner.fail(chalk.red(cliM('cli_deploy_command_failed')))
    writeCliError(error instanceof Error
      ? error.message
      : String(error))
    throw error
  }
  finally {
    if (closeDeploy) {
      try {
        await closeDeploy()
      }
      catch (error) {
        writeCliError('Failed to close deploy module', error)
        process.exitCode = 1
      }
    }
    for (const key of Object.keys(process.env)) {
      if (originalEnv[key] === undefined)
        delete process.env[key]
    }
    Object.assign(process.env, originalEnv)
    for (const [instance, level] of originalLogLevels)
      instance.logger.setLevel(level)
  }
}
