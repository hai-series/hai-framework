/** 中间件表单值与模块配置之间的部署适配；CLI 仅收集输入，不解释模块字段。 */

import type { HaiResult } from '@h-ai/core'
import type { DeploymentEnvironment } from './deploy-environment.js'
import type { MiddlewareBackend, MiddlewareField } from './deploy-middleware.js'
import type { DeployAppOptions, MiddlewareRequirement, ProvisionResult, ScanResult } from './deploy-types.js'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { core } from '@h-ai/core'
import { MysqlSslConfigSchema, ReldbConfigSchema, SslConfigSchema } from '@h-ai/reldb/schemas'
import { LineCounter, parseDocument } from 'yaml'
import configurationShapes from './deploy-config-shapes.json' with { type: 'json' }
import { saveDeploymentEnvironment } from './deploy-environment.js'
import { deployM } from './deploy-i18n.js'
import { readLocalFile, writeLocalFile } from './deploy-local-file.js'
import { mergeManagedMiddlewareConfig } from './deploy-middleware-config.js'
import { HaiDeployError } from './deploy-types.js'

/**
 * 判断目标模式是否显式配置了所选连接，凭据可来自更高优先级的私有来源。
 * @param requirement - 扫描得到的连接需求。
 * @param backend - 选择的后端及连接字段目录。
 * @param environment - 合并值与目标文件的原始值。
 * @returns 目标环境的公开或私有文件声明后端和必要连接字段时为 true。
 * @example
 * ```ts
 * import { DEPLOY_MIDDLEWARE, deploy } from '@h-ai/deploy'
 * const keep = deploy.canKeepMiddleware({ service: 'cache', backend: 'memory', source: 'cache', configName: 'cache', configPath: [], envPrefix: 'HAI_CACHE', config: {} }, DEPLOY_MIDDLEWARE.cache[0]!, { environment: 'test', envDir: '.', values: {}, targetValues: { HAI_CACHE_TYPE: 'memory' } })
 * ```
 */
export function canKeepMiddleware(requirement: MiddlewareRequirement, backend: MiddlewareBackend, environment: DeploymentEnvironment): boolean {
  const privatePath = join(environment.envDir, `.env.${environment.environment}.local`)
  let targetValues = environment.targetValues
  try {
    if (existsSync(privatePath)) {
      targetValues = core.config.mergeEnv([
        targetValues,
        core.config.parseEnv(readLocalFile(privatePath).toString('utf8')),
      ])
    }
  }
  catch {
    return false
  }
  if (requirement.service === 'ldap' && backend.backend === 'disabled')
    return targetValues.HAI_IAM_LOGIN_LDAP === 'false'
  const structures: Record<string, Record<string, unknown>> = configurationShapes
  function empty(value: unknown): unknown {
    if (Array.isArray(value))
      return value.map(empty)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([name, child]) => [
        name,
        empty(child),
      ]))
    }
    return undefined
  }
  let seed = empty(requirement.config)
  for (const part of [...requirement.configPath].reverse()) {
    seed = /^\d+$/.test(part)
      ? Array.from({ length: Number(part) + 1 }, (_, index) => index === Number(part)
          ? seed
          : null)
      : { [part]: seed }
  }
  const resolved = core.config.resolve({
    name: requirement.configName,
    value: seed,
    environment: targetValues,
    shape: structures[requirement.configName],
    missing: 'empty',
  })
  if (!resolved.success)
    return false
  let value = resolved.data
  for (const part of requirement.configPath) {
    value = value && typeof value === 'object'
      ? (value as Record<string, unknown>)[part]
      : undefined
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return false
  const target = value as Record<string, unknown>
  if (requirement.service !== 'ldap' && target.type !== backend.backend)
    return false
  const url = typeof target.url === 'string' && target.url
    ? target.url
    : undefined
  const urlField = backend.fields.find(field => field.name === 'url')
  if (url && urlField && !validateMiddlewareField({ value: url, field: urlField, backend: backend.backend }))
    return false
  return backend.fields.filter(field => field.required).every((field) => {
    if (field.secret)
      return Boolean(requirement.config[field.name] ?? environment.values[`${requirement.envPrefix}_${field.name.toUpperCase()}`] ?? target[field.name])
    if (url && (['host', 'port'].includes(field.name) || (backend.backend === 'mysql' && field.name === 'database')))
      return true
    return target[field.name] !== undefined && target[field.name] !== null && target[field.name] !== ''
  })
}

/**
 * 校验部署连接字段，TLS 复用数据库模块的公开 Schema。
 * @param options - 原始值、字段定义及实际后端。
 * @param options.value - 字面输入值。
 * @param options.field - 已声明的连接字段。
 * @param options.backend - 实际后端名称。
 * @returns 输入有效时为 true，不包含输入值或凭据。
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const valid = deploy.validateMiddlewareField({ value: '5432', field: { name: 'port', kind: 'port' }, backend: 'postgresql' })
 * ```
 */
export function validateMiddlewareField(options: { value: string, field: MiddlewareField, backend: string }): boolean {
  return middlewareFieldProblem(options) === undefined
}

/** 返回可操作的字段校验提示，只使用约束和字段元数据。 */
function middlewareFieldProblem(options: Parameters<typeof validateMiddlewareField>[0]): string | undefined {
  const { value, field, backend } = options
  if (value === '') {
    return field.required
      ? deployM('deploy_middlewareRequired')
      : undefined
  }
  if (field.kind === 'port') {
    return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 65535
      ? undefined
      : deployM('deploy_middlewareInteger', {
          params: { min: 1, max: 65535 },
        })
  }
  if (field.kind === 'number') {
    const min = field.minimum ?? 0
    const max = field.maximum ?? Number.MAX_SAFE_INTEGER
    return /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
      ? undefined
      : deployM('deploy_middlewareInteger', {
          params: { min, max },
        })
  }
  if (field.kind === 'boolean') {
    return ['true', 'false'].includes(value)
      ? undefined
      : deployM('deploy_middlewareBoolean')
  }
  if (backend === 's3' && field.name === 'endpoint') {
    const endpoint = URL.parse(value)
    return endpoint?.hostname && ['http:', 'https:'].includes(endpoint.protocol)
      ? undefined
      : deployM('deploy_middlewareS3Endpoint')
  }
  if (field.kind === 'url') {
    return URL.canParse(value)
      ? undefined
      : deployM('deploy_middlewareUrl')
  }
  if (field.name === 'ssl') {
    try {
      const document = parseDocument(value)
      if (document.errors.length)
        return deployM('deploy_middlewareTlsSyntax')
      if (!(backend === 'mysql'
        ? MysqlSslConfigSchema
        : SslConfigSchema).safeParse(document.toJS()).success) {
        return deployM(backend === 'mysql'
          ? 'deploy_middlewareMysqlTls'
          : 'deploy_middlewarePostgresTls')
      }
    }
    catch {
      return deployM('deploy_middlewareTlsSyntax')
    }
  }
  if (field.name === 'headers') {
    try {
      const headers: unknown = JSON.parse(value)
      if (headers !== null && typeof headers === 'object' && !Array.isArray(headers) && Object.values(headers).every(item => typeof item === 'string'))
        return undefined
    }
    catch { /* 不显示可能含认证头的原始解析错误。 */ }
    return deployM('deploy_middlewareHeaders')
  }
  if (field.name === 'method' && !['POST', 'PUT'].includes(value))
    return deployM('deploy_middlewareMethod')
  return undefined
}

/**
 * 将已校验表单值还原为连接字段类型，不进行 dotenv 序列化。
 * @param options - 输入值、字段和后端。
 * @param options.value - 字面输入值。
 * @param options.field - 已声明的连接字段。
 * @param options.backend - 实际后端名称。
 * @param options.managed - 默认开通时允许托管秘密尚未生成。
 * @returns 类型化值或配置错误；空值表示移除该可选字段。
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const parsed = deploy.parseMiddlewareField({ value: 'false', field: { name: 'secure', kind: 'boolean' }, backend: 'smtp' })
 * if (!parsed.success) throw new Error(parsed.error.message)
 * ```
 */
export function parseMiddlewareField(options: { value: string, field: MiddlewareField, backend: string, managed?: boolean }): HaiResult<unknown> {
  if (options.managed && (options.field.secret || options.field.managed) && options.value === '')
    return core.ok(undefined)
  const problem = middlewareFieldProblem(options)
  if (problem) {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_middlewareFieldError', {
      params: { field: options.field.name, reason: problem },
    }))
  }
  const { value, field } = options
  if (value === '')
    return core.ok(undefined)
  if (field.kind === 'port' || field.kind === 'number')
    return core.ok(Number(value))
  if (field.kind === 'boolean')
    return core.ok(value === 'true')
  return core.ok(field.name === 'ssl' || field.name === 'headers'
    ? parseDocument(value).toJS()
    : value)
}

/**
 * 保存选择后的完整连接，声明配置节点并清理该模式中被替换的旧连接字段。
 * @param environment - 目标环境快照，不修改进程环境。
 * @param options - 应用目录、扫描需求、后端、可选连接和其他生成项。
 * @param options.appDir - 应用配置文件所在根目录。
 * @param options.requirement - 扫描的中间件配置路径。
 * @param options.backend - 选定的后端。
 * @param options.configuration - 本次完整连接；云开通前可不提供。
 * @param options.updates - 同次选择需要保存的其他配置。
 * @returns 实际写入的变量名；错误不包含配置值。
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: process.cwd() })
 * if (!loaded.success) throw new Error(loaded.error.message)
 * const saved = deploy.saveMiddlewareEnvironment(loaded.data, { appDir: process.cwd(), requirement: { service: 'cache', backend: 'memory', source: 'cache', configName: 'cache', configPath: [], envPrefix: 'HAI_CACHE', config: {} }, backend: 'memory', configuration: { type: 'memory' } })
 * ```
 */
export function saveMiddlewareEnvironment(environment: DeploymentEnvironment, options: { appDir: string, requirement: MiddlewareRequirement, backend: string, configuration?: Record<string, unknown>, updates?: Record<string, unknown> }): HaiResult<string[]> {
  try {
    const { requirement, backend } = options
    const updates = { ...options.updates }
    if (options.configuration) {
      const configuration = requirement.service === 'ldap'
        ? options.configuration
        : { ...options.configuration, type: backend }
      if (requirement.service === 'db') {
        const validated = ReldbConfigSchema.safeParse(configuration)
        if (!validated.success) {
          return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_middlewareFieldInvalid', {
            params: {
              fields: validated.error.issues.map(issue => `db.${issue.path.join('.')}`).join(', '),
            },
          }))
        }
      }
      if (requirement.service === 'ldap') {
        updates.HAI_IAM_LOGIN_LDAP = backend !== 'disabled'
        if (backend !== 'disabled')
          updates[requirement.envPrefix] = configuration
      }
      else {
        updates[requirement.envPrefix] = configuration
      }
    }
    const directory = join(options.appDir, 'config')
    mkdirSync(directory, { recursive: true })
    const path = join(directory, `_${requirement.configName}.yml`)
    const lineCounter = new LineCounter()
    const document = parseDocument(existsSync(path)
      ? readLocalFile(path).toString('utf8')
      : '{}\n', { lineCounter, prettyErrors: false })
    if (document.errors.length) {
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
        params: {
          path,
          line: String(lineCounter.linePos(document.errors[0]!.pos[0]).line),
        },
      }))
    }
    // 禁用可选后端时保持节点缺省，避免下次构建把空连接当作已配置连接校验。
    if (backend !== 'disabled' && requirement.configPath.length && !document.hasIn(requirement.configPath)) {
      document.setIn(requirement.configPath, document.createNode(requirement.config.name
        ? { name: requirement.config.name, type: backend }
        : {}))
    }
    if (requirement.service === 'ldap' && !document.hasIn(['login', 'ldap']))
      document.setIn(['login', 'ldap'], false)
    const content = document.toString()
    if (!existsSync(path) || readLocalFile(path).toString('utf8') !== content)
      writeLocalFile(path, content)
    // 禁用只切换功能开关；保留已有连接与凭据，确保 YAML 节点仍可解析并允许重新启用。
    return saveDeploymentEnvironment(environment, updates, {
      replace: options.configuration && backend !== 'disabled'
        ? [requirement.envPrefix]
        : [],
    })
  }
  catch {
    return core.err(HaiDeployError.ENV_VAR_FAILED, deployM('deploy_environmentWriteFailed'))
  }
}

/**
 * 合并 Provisioner 输出环境变量，并聚合 HAI_REACH_PROVIDERS 数组。
 * @example 模块内部上下文
 * ```ts
 * const env = mergeProvisionEnv([{
 *   serviceType: 'email',
 *   provisionerName: 'resend',
 *   resourceInfo: 'shop-mail',
 *   resourceStatus: 'reused',
 *   envVars: { HAI_REACH_PROVIDERS: '[]' },
 * }])
 * ```
 */
export function mergeProvisionEnv(results: ProvisionResult[], scan?: ScanResult, options?: DeployAppOptions): Record<string, string> {
  const env: Record<string, string> = {}
  const reachRequirements = scan?.middlewares?.filter(item => item.configName === 'reach') ?? []
  const reachProviders: unknown[] = reachRequirements.map(item => item.config)
  let hasReachOutput = false
  for (const prov of results) {
    if (prov.envVars.HAI_REACH_PROVIDERS) {
      hasReachOutput = true
      const supplied = JSON.parse(prov.envVars.HAI_REACH_PROVIDERS) as Record<string, unknown>[]
      for (const provider of supplied) {
        const targets = reachRequirements.filter((item) => {
          const mode = options?.serviceModes?.[item.envPrefix] ?? options?.serviceModes?.[item.service]
          return item.service === prov.serviceType && (!mode || mode === 'default')
        })
        if (targets.length) {
          for (const target of targets) {
            reachProviders[reachRequirements.indexOf(target)] = {
              ...mergeManagedMiddlewareConfig(target, provider),
              name: target.config.name ?? provider.name,
            }
          }
        }
        else {
          reachProviders.push(provider)
        }
      }
    }
    for (const [name, value] of Object.entries(prov.envVars)) {
      const requirement = scan?.middlewares?.find(item => item.envPrefix === name)
      env[name] = requirement
        ? JSON.stringify(mergeManagedMiddlewareConfig(requirement, JSON.parse(value)))
        : value
    }
  }
  if (hasReachOutput)
    env.HAI_REACH_PROVIDERS = JSON.stringify(reachProviders)
  return env
}
