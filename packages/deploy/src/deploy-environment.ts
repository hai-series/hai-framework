/** 部署环境的加载和持久化；公开环境文件不保存真实凭据。 */

import type { HaiResult } from '@h-ai/core'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import process from 'node:process'
import { core } from '@h-ai/core'
import { LineCounter, parseDocument } from 'yaml'
import configurationShapes from './deploy-config-shapes.json' with { type: 'json' }
import { deployM } from './deploy-i18n.js'
import { readLocalFile, writeLocalFiles } from './deploy-local-file.js'
import { HaiDeployError } from './deploy-types.js'

/**
 * 部署环境快照；例如 prod 的 targetValues 只来自 `.env.prod`，不包含基础/私有覆盖。
 * @example
 * ```ts
 * import type { DeploymentEnvironment } from '@h-ai/deploy'
 * const environment: DeploymentEnvironment = { environment: 'prod', envDir: '/workspace/shop', values: { HAI_DB_TYPE: 'postgresql' }, targetValues: { HAI_DB_TYPE: 'postgresql' } }
 * // values 可能还含私有凭据，不能整体写入日志。
 * ```
 */
export interface DeploymentEnvironment {
  /** 文件模式（dev/test/prod 或其他合法模式名）。 */
  environment: string
  /** 环境文件的绝对目录。 */
  envDir: string
  /** 合并后的部署变量，可能含私有值，不得直接记录日志。 */
  values: Record<string, string>
  /** 仅目标环境文件显式声明的变量，用于判断能否“保持不变”。 */
  targetValues: Record<string, string>
}

/** 结构由模块公开 Schema 自动生成；SDK 不维护模块字段解析规则。 */
const shapes: Record<string, Record<string, unknown>> = configurationShapes

const environmentName = /^(?!(?:local|example)$)[a-z0-9][\w-]*$/i
const environmentVariable = /^[A-Z][A-Z0-9_]*$/

function readEnvironmentContent(path: string): string | undefined {
  try {
    return readLocalFile(path).toString('utf8')
  }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return undefined
    throw error
  }
}

/** 读取单层 dotenv；所有错误由调用边界转换为脱敏 HaiResult。 */
function environmentFile(path: string): Record<string, string> {
  return core.config.parseEnv(readEnvironmentContent(path) ?? '')
}

/**
 * 按来源归并环境变量；HAI 高层父配置清除旧叶，同层按父→叶处理。
 * @param layers - 从低到高优先级的环境来源。
 * @param prefix - 可选变量前缀，仅归并该模块。
 * @returns 归并后的字面量环境变量，可能包含秘密。
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const env = deploy.mergeEnvironmentLayers([{ HAI_CACHE_TYPE: 'memory' }, { HAI_CACHE: '{"type":"redis"}' }])
 * ```
 */
export function mergeEnvironmentLayers(layers: Array<Record<string, string | undefined>>, prefix?: string): Record<string, string> {
  return core.config.mergeEnv(layers.map(layer => Object.fromEntries(Object.entries(layer).filter(([name]) => !prefix || name === prefix || name.startsWith(`${prefix}_`)))))
}

/**
 * 只描述变量名与来源，不把初始密码等变量值带入交付说明。
 * @param directory - 打包源工程的环境文件目录。
 * @param environment - 本次交付选择的环境名。
 * @param values - 已解析的有效环境变量，可能包含私密值。
 * @param names - 需要在交付说明中解释的变量名。
 * @returns 已配置变量的名称及来源，不含变量值。
 * @example 模块内部上下文
 * ```ts
 * const environment = loadDeploymentEnvironment({ environment: 'prod', envDir: process.cwd() })
 * if (environment.success) {
 *   const sources = describeDeploymentVariableSources(environment.data.envDir, 'prod', environment.data.values, ['HAI_CONFIG_ADMIN_PASSWORD'])
 *   // sources 仅包含变量名和来源，可以写入交付说明。
 * }
 * ```
 */
export function describeDeploymentVariableSources(directory: string, environment: string, values: Record<string, string>, names: readonly string[]): string {
  const files = [
    `.env.${environment}.local`,
    '.env.local',
    `.env.${environment}`,
    '.env',
  ]
    .map(name => ({
      path: join(directory, name),
      values: environmentFile(join(directory, name)),
    }))
  return names.filter(name => values[name]).map((name) => {
    const source = process.env[name] !== undefined
      ? 'process.env'
      : files.find(file => Object.hasOwn(file.values, name))?.path
    return `${name}: ${source ?? '.env.runtime'}`
  }).join('\n')
}

/**
 * 按部署环境解析配置；未选择的可选 Provisioner 缺少凭据时保留空值，选择完成后由 Schema 校验。
 * hai.json 只读取对应的根分区；运行时模块继续读取 YAML。不修改 core 缓存或进程变量。
 * @param name - 模块配置名，例如 deploy/db/iam
 * @param path - hai.json 或运行时 YAML 文件的绝对路径
 * @param values - 已加载的目标环境变量
 * @returns 配置对象；解析错误已脱敏
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const environment = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir: process.cwd() })
 * if (!environment.success) throw new Error(environment.error.message)
 * const config = deploy.loadDeploymentConfig('deploy', `${process.cwd()}/hai.json`, environment.data.values)
 * if (!config.success) throw new Error(config.error.message)
 * // 返回对象仍需经 DeployConfigSchema 或 deploy.init 验证。
 * ```
 */
export function loadDeploymentConfig(name: string, path: string, values: Record<string, string | undefined>): HaiResult<Record<string, unknown>> {
  try {
    const content = readFileSync(path, 'utf8')
    let input: unknown
    if (extname(path).toLowerCase() === '.json') {
      try {
        const project: unknown = JSON.parse(content)
        input = project && typeof project === 'object' && !Array.isArray(project)
          ? (project as Record<string, unknown>)[name]
          : undefined
      }
      catch {
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
          params: { path, line: '1' },
        }))
      }
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
          params: { path, line: '1' },
        }))
      }
    }
    else {
      const lineCounter = new LineCounter()
      const document = parseDocument(content, { lineCounter, prettyErrors: false })
      if (document.errors.length) {
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
          params: {
            path,
            line: String(lineCounter.linePos(document.errors[0]!.pos[0]).line),
          },
        }))
      }
      input = document.toJS()
    }
    const resolved = core.config.resolve({
      name,
      value: input,
      environment: values,
      shape: shapes[name],
      missing: 'empty',
    })
    if (!resolved.success) {
      const cause = resolved.error.cause
      const fields = cause && typeof cause === 'object' && 'fields' in cause
        ? cause.fields
        : undefined
      const safeFields = Array.isArray(fields)
        ? fields.filter((field: unknown) => typeof field === 'string' && /^HAI_[A-Z0-9_]+$/.test(field)).join(', ')
        : ''
      if (name === 'reach' && /^HAI_REACH_PROVIDERS_\d+(?:_|$)/.test(safeFields) && /^\s*\[\s*\]\s*$/.test(values.HAI_REACH_PROVIDERS ?? '')) {
        return core.err({
          ...resolved.error,
          message: deployM('deploy_reachEmptyProviderOverride', {
            params: { path, field: safeFields },
          }),
        })
      }
      return core.err({
        ...resolved.error,
        message: deployM('deploy_configResolutionFailed', {
          params: { path, fields: safeFields || name },
        }),
      })
    }
    const config = resolved.data
    if (config !== null && (typeof config !== 'object' || Array.isArray(config))) {
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
        params: { path, line: '1' },
      }))
    }
    return core.ok(config && typeof config === 'object' && !Array.isArray(config)
      ? config as Record<string, unknown>
      : {})
  }
  catch {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileUnreadable', {
      params: { path },
    }))
  }
}

/**
 * 加载部署环境；指定环境文件缺失时返回错误并要求用户创建。
 * 统一按进程 > 模式私有 > 全局私有 > 模式公共 > 基础归并；targetValues 仅记录模式公共项。
 * @param options - 模式、环境目录与是否强制存在目标文件
 * @param options.environment - dev/test/prod 或自定义模式
 * @param options.envDir - 环境文件所在目录
 * @param options.requireFile - 默认 true；扫描无显式环境时可只读取已有基础文件
 * @returns 环境快照，可能包含私有值，不得直接输出
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const loaded = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir: process.cwd() })
 * if (!loaded.success) throw new Error(loaded.error.message)
 * const explicitlyConfigured = loaded.data.targetValues.HAI_DB_TYPE
 * ```
 */
export function loadDeploymentEnvironment(options: { environment: string, envDir: string, requireFile?: boolean }): HaiResult<DeploymentEnvironment> {
  const environment = options.environment === 'production'
    ? 'prod'
    : options.environment === 'development'
      ? 'dev'
      : options.environment
  if (!environmentName.test(environment))
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_invalidEnvironment'))
  const envDir = resolve(options.envDir)
  const target = join(envDir, `.env.${environment}`)
  if (options.requireFile !== false && !existsSync(target)) {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_environmentMissing', {
      params: { path: target },
    }))
  }
  const loaded = core.config.loadEnvFiles({ mode: environment, envDir })
  if (!loaded.success)
    return loaded
  try {
    const selected = environmentFile(target)
    const values = { ...loaded.data }
    // Core 负责所有 HAI 配置的统一来源归并；公开构建入口仅携带显式进程注入。
    for (const [name, value] of Object.entries(process.env)) {
      if (/^(?:PUBLIC_|VITE_)/.test(name) && value !== undefined)
        values[name] = value
    }
    values.HAI_DEPLOY_ENVIRONMENT = environment
    if (values.HAI_CORE_ENV === undefined) {
      const fallback = environment === 'prod'
        ? 'production'
        : environment === 'dev'
          ? 'development'
          : environment === 'test'
            ? 'test'
            : 'staging'
      const configured = core.config.resolve({
        name: 'core',
        value: { env: fallback },
        environment: values,
        shape: shapes.core,
      })
      const settings = configured.success && configured.data && typeof configured.data === 'object'
        ? configured.data as Record<string, unknown>
        : undefined
      values.HAI_CORE_ENV = typeof settings?.env === 'string'
        ? settings.env
        : fallback
    }
    return core.ok({
      environment,
      envDir,
      values,
      targetValues: selected,
    })
  }
  catch {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_environmentReadFailed'))
  }
}

const reachGatewayEnvironment = /^HAI_REACH_PROVIDERS_\d+_GATEWAY$/i

/** 判断值是否包含凭据；连接 URL 和 JSON 配置需要递归检查。 */
function isSecret(name: string, value: string): boolean {
  // 通用 API 的认证头可使用任意字段名，与网关一样整体保密。
  if (name === 'headers' || /^HAI_REACH_PROVIDERS_\d+_HEADERS(?:_|$)/i.test(name))
    return true
  // 任意网关头或正文都可能包含凭据，不能只靠字段名猜测。
  if (/^HAI_REACH_PROVIDERS_\d+_GATEWAY_(?:HEADERS|BODY)(?:_|$)/i.test(name))
    return true
  if (/PASSWORD|SECRET|TOKEN|APIKEY|PRIVATEKEY|ACCESSKEY|AUTHORIZATION/i.test(name.replace(/[^a-z0-9]/gi, '')) || /(?:^|_)PASS$/i.test(name) || value.includes('PRIVATE KEY'))
    return true
  try {
    const url = new URL(value)
    if (url.username || url.password || [
      ...url.searchParams.keys(),
    ].some(key => /password|secret|token|key|authorization/i.test(key))) {
      return true
    }
  }
  catch { /* 非 URL 配置继续按结构检查。 */ }
  try {
    const parsed: unknown = JSON.parse(value)
    if (parsed && typeof parsed === 'object') {
      if ((name === 'gateway' || reachGatewayEnvironment.test(name)) && (Object.hasOwn(parsed, 'headers') || Object.hasOwn(parsed, 'body')))
        return true
      return Object.entries(parsed).some(([key, nested]) => isSecret(key, typeof nested === 'string'
        ? nested
        : JSON.stringify(nested)))
    }
  }
  catch { /* 普通字符串无需 JSON 处理。 */ }
  return false
}

/**
 * 生成端优先细项；字符串字段的含义仍由模块结构决定。
 * @example 模块内部上下文
 * ```ts
 * const values = generatedVariables({ HAI_STORAGE: { type: 's3', bucket: 'files' } })
 * ```
 */
export function generatedVariables(values: Record<string, unknown>): Record<string, string> {
  const generated: Record<string, string> = {}
  const groups = new Map<string, Record<string, string>>()
  const structures = new Set<string>()
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined)
      continue
    const text = typeof value === 'string'
      ? value
      : value === null || typeof value === 'object'
        ? JSON.stringify(value)
        : String(value)
    generated[name] = text
    // 独立进程开关不参与 Serv Schema 展开，也不能被空父对象移除。
    if (name === 'HAI_SERV_REFRESH_COOKIE_SECURE')
      continue
    const module = /^HAI_([A-Z0-9]+)(?:_|$)/.exec(name)?.[1]?.toLowerCase()
    if (!module || !shapes[module])
      continue
    const group = groups.get(module) ?? {}
    group[name] = text
    groups.set(module, group)
    try {
      const parsed: unknown = JSON.parse(text)
      if (parsed !== null && typeof parsed === 'object')
        structures.add(name)
    }
    catch { /* 标量保持原样，不猜测字符串业务含义。 */ }
  }
  for (const [module, group] of groups) {
    const structuredNames = Object.keys(group).filter(name => structures.has(name))
    if (!structuredNames.length)
      continue
    const resolved = core.config.resolve({
      name: module,
      value: {},
      environment: group,
      shape: shapes[module],
      missing: 'empty',
    })
    if (resolved.success) {
      const flattened = core.config.toEnv({ prefix: `HAI_${module.toUpperCase()}`, value: resolved.data, shape: shapes[module] })
      const represented = structuredNames.every(name => Object.entries(flattened).some(([key, value]) => key === name || key.startsWith(`${name}_`) || (name.startsWith(`${key}_`) && value.startsWith('['))))
      if (represented) {
        for (const name of Object.keys(group)) {
          if (structures.has(name) || Object.keys(flattened).some(key => name === key || key.startsWith(`${name}_`)))
            delete generated[name]
        }
        Object.assign(generated, flattened)
        // 展开父对象仍保留最小空节点，明确替换 YAML，防止旧可选字段重新出现。
        const replacements = structuredNames.filter((name) => {
          const parsed: unknown = JSON.parse(group[name]!)
          return parsed !== null && !Array.isArray(parsed) && typeof parsed === 'object' && Object.keys(flattened).some(key => key.startsWith(`${name}_`))
        }).sort((left, right) => left.length - right.length)
        const ancestors: string[] = []
        for (const name of replacements) {
          if (!ancestors.some(parent => name.startsWith(`${parent}_`))) {
            generated[name] = '{}'
            ancestors.push(name)
          }
        }
        continue
      }
    }
    // 未声明完整列表时，只展开已有数组项；不猜测或创建列表长度。
    for (const name of structuredNames.filter(name => /_\d+$/.test(name))) {
      const value: unknown = JSON.parse(group[name]!)
      // 缺少完整列表时无法按网关 Schema 展开。保留 Provider JSON，避免把正文内部键变成环境字段。
      if (module === 'reach' && /^HAI_REACH_PROVIDERS_\d+$/.test(name) && value && typeof value === 'object' && 'gateway' in value)
        continue
      delete generated[name]
      const flattened = core.config.toEnv({ prefix: name, value })
      Object.assign(generated, flattened)
      if (Object.keys(flattened).some(key => key.startsWith(`${name}_`)))
        generated[name] = '{}'
    }
  }
  return generated
}

/** 在内存中更新原有行，保留注释与其他配置。 */
function applyEnvironmentValues(content: string, values: Record<string, string>): string {
  for (const [name, value] of Object.entries(values)) {
    if (!environmentVariable.test(name))
      throw new Error('Invalid environment variable name')
    const line = core.config.stringifyEnv({ [name]: value }).trimEnd()
    // parseEnv 支持多行引号；替换时一起消费原值，避免遗留秘密片段。
    const pattern = new RegExp(`^[\\t ]*(?:export[\\t ]+)?${name}[\\t ]*=[\\t ]*(?:'[^']*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`|[^\\r\\n]*)[^\\r\\n]*`, 'gm')
    if (pattern.test(content))
      content = content.replace(pattern, () => line)
    else
      content = `${content.trimEnd()}\n${line}\n`
  }
  // 手工内容和注释保留；结构基础移动到其细项前，文件阅读顺序与合并顺序一致。
  for (const [name, value] of Object.entries(core.config.parseEnv(content)).sort(([left], [right]) => left.length - right.length)) {
    if (!name.startsWith('HAI_') || !/^\s*[[{]/.test(value))
      continue
    const parent = new RegExp(`^[\\t ]*(?:export[\\t ]+)?${name}[\\t ]*=[\\t ]*(?:'[^']*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`|[^\\r\\n]*)[^\\r\\n]*(?:\\r?\\n|$)`, 'm').exec(content)
    const child = new RegExp(`^[\\t ]*(?:export[\\t ]+)?${name}_[A-Z0-9_]+[\\t ]*=`, 'm').exec(content)
    if (parent && child && parent.index > child.index) {
      const withoutParent = content.slice(0, parent.index) + content.slice(parent.index + parent[0].length)
      content = withoutParent.slice(0, child.index) + parent[0].replace(/\r?\n?$/, '\n') + withoutParent.slice(child.index)
    }
  }
  return content
}

/** 明确修改的公共项必须清掉同名旧私有覆盖，避免重新加载后仍用旧后端。 */
function removeOverrides(content: string, names: string[]): string {
  for (const name of names)
    content = content.replace(new RegExp(`^[\\t ]*(?:export[\\t ]+)?${name}[\\t ]*=[\\t ]*(?:'[^']*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`|[^\\r\\n]*)[^\\r\\n]*(?:\\r?\\n|$)`, 'gm'), '')
  return content
}

/**
 * 保存部署变量：公共值写目标环境文件，凭据写 `.env.<environment>.local`；旧共享私有文件不删除。
 * 后续文件保存失败时恢复本次已替换的文件。恢复受阻时返回脱敏错误。
 * @param environment - 已加载的目标环境快照
 * @param values - 需要更新的变量；未提供的项保持原状
 * @param options - private 为 true 时所有值只保存在本机；适用于 SSH 地址、端口及密钥路径
 * @param options.private - 是否将全部值保存到选中模式的私有文件
 * @param options.replace - 本次完整替换的配置前缀，只清理该模式中对应项。
 * @returns 已保存的变量名或脱敏错误
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const loaded = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir: process.cwd() })
 * if (!loaded.success) throw new Error(loaded.error.message)
 * const saved = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB_HOST: 'db' })
 * if (!saved.success) throw new Error(saved.error.message)
 * // 密钥应以 { private: true } 写入被忽略的 .env.prod.local，不能放公共环境文件。
 * ```
 */
export function saveDeploymentEnvironment(environment: DeploymentEnvironment, values: Record<string, unknown>, options: { private?: boolean, replace?: readonly string[] } = {}): HaiResult<string[]> {
  try {
    const names = Object.keys(values)
    const replace = options.replace ?? []
    if (!environmentName.test(environment.environment) || [
      ...names,
      ...replace,
    ].some(name => !environmentVariable.test(name))) {
      return core.err(HaiDeployError.ENV_VAR_FAILED, deployM('deploy_environmentWriteFailed'))
    }

    const shared: Record<string, string> = {}
    const privateValues: Record<string, string> = {}
    // 数组保留一个公共结构，秘密仅以索引细项写私有文件，不复制完整数组。
    function splitArrayValue(name: string, value: unknown): unknown {
      const literal = typeof value === 'string'
        ? value
        : JSON.stringify(value)
      if (!isSecret(name, literal))
        return value
      if (Array.isArray(value))
        return value.map((item, index) => splitArrayValue(`${name}_${index}`, item) ?? null)
      // 网关整体写入私有文件，以保留请求体的 JSON 类型及原始字符串内容。
      if (value && typeof value === 'object' && !reachGatewayEnvironment.test(name) && !isSecret(name, '') && Object.keys(value).every(key => /^[a-z][a-zA-Z0-9]*$/.test(key))) {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [
          key,
          splitArrayValue(`${name}_${key.toUpperCase()}`, item),
        ]).filter(([, item]) => item !== undefined))
      }
      privateValues[name] = literal
      return undefined
    }
    const generated = generatedVariables(values)
    for (const [name, value] of Object.entries(generated)) {
      if (options.private) {
        privateValues[name] = value
        continue
      }
      if (!isSecret(name, value)) {
        shared[name] = value
        continue
      }
      let array: unknown
      try {
        array = JSON.parse(value)
      }
      catch { /* 标量秘密只保存到私有文件。 */ }
      if (Array.isArray(array))
        shared[name] = JSON.stringify(splitArrayValue(name, array))
      else privateValues[name] = value
    }
    const publicPath = join(environment.envDir, `.env.${environment.environment}`)
    const privatePath = join(environment.envDir, `.env.${environment.environment}.local`)
    const publicOriginal = readEnvironmentContent(publicPath)
    const privateOriginal = readEnvironmentContent(privatePath)
    // 替换段与展开的父配置都在内存中清理；两份最终内容在任何文件写入前准备。
    const expanded = names.filter(name => !Object.hasOwn(generated, name))
    const removeReplaced = (content: string) => removeOverrides(content, [
      ...expanded,
      ...Object.keys(core.config.parseEnv(content)).filter(name => replace.some(prefix => name === prefix || name.startsWith(`${prefix}_`))),
    ])
    let publicContent = removeReplaced(publicOriginal ?? '')
    let privateContent = removeReplaced(privateOriginal ?? '')
    const privateNames = Object.keys(core.config.parseEnv(privateContent))
    const globalPrivate = environmentFile(join(environment.envDir, '.env.local'))
    const globalNames = Object.keys(globalPrivate)
    const privateReplacements = replace.filter(prefix => Object.hasOwn(generated, prefix)
      && globalNames.some(name => name === prefix || name.startsWith(`${prefix}_`) || prefix.startsWith(`${name}_`)))
    // 保留私有父项时，新细项必须写入同一层；整体替换还须遮盖共享私有来源的旧子项。
    for (const [name, value] of Object.entries(shared)) {
      if (!(name in privateValues) && (globalNames.some(parent => name === parent || name.startsWith(`${parent}_`))
        || privateNames.some(parent => name.startsWith(`${parent}_`))
        || privateReplacements.some(prefix => name === prefix || name.startsWith(`${prefix}_`)))) {
        privateValues[name] = value
        delete shared[name]
      }
    }
    const sharedNames = Object.keys(shared)
    const newPrivateNames = Object.keys(privateValues)
    if (sharedNames.length) {
      publicContent = applyEnvironmentValues(publicOriginal === undefined
        ? '# Deployment configuration.\n'
        : publicContent, shared)
    }
    if (newPrivateNames.length) {
      privateContent = applyEnvironmentValues(privateOriginal === undefined
        ? '# Local private deployment configuration; do not commit.\n'
        : privateContent, privateValues)
    }
    publicContent = removeOverrides(publicContent, newPrivateNames.filter(name => !(name in shared)))
    privateContent = removeOverrides(privateContent, sharedNames.filter(name => !(name in privateValues)))
    const writePrivate = newPrivateNames.length > 0 || privateContent !== (privateOriginal ?? '')
    const files = []
    let protection: { path: string, content: string } | undefined
    if (writePrivate) {
      const ignorePath = join(environment.envDir, '.gitignore')
      const ignore = readEnvironmentContent(ignorePath) ?? ''
      const lines = ignore.split(/\r?\n/)
      const exceptions = lines.reduce((latest, line, index) => line.startsWith('!')
        ? index
        : latest, -1)
      const missing = ['.env.local', '.env.*.local', '.hai/deploy/'].filter(line => lines.lastIndexOf(line) <= exceptions)
      if (missing.length) {
        const previous = ignore.trimEnd()
        const rules = `${missing.join('\n')}\n`
        protection = {
          path: ignorePath,
          content: previous
            ? `${previous}\n${rules}`
            : rules,
        }
      }
      files.push({ path: privatePath, content: privateContent, privateFile: true })
    }
    if (publicContent !== (publicOriginal ?? ''))
      files.push({ path: publicPath, content: publicContent })
    // 先发布忽略规则以保护私有临时文件。两层都准备后再按私有、公开顺序替换。
    writeLocalFiles(files, protection)
    return core.ok(names)
  }
  catch (error) {
    if (error instanceof AggregateError) {
      return core.err({
        ...HaiDeployError.ENV_VAR_FAILED,
        message: deployM('deploy_environmentRollbackIncomplete'),
        ext: { rollbackIncomplete: true },
      })
    }
    return core.err(HaiDeployError.ENV_VAR_FAILED, deployM('deploy_environmentWriteFailed'))
  }
}
