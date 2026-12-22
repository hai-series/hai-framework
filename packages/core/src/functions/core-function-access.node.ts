/**
 * @h-ai/core — Node 端可信地址解析与编译后的访问检查。
 * @module core-function-access.node
 */
import type { AccessCondition, AccessDecision, AccessFunctions, RequestAccessCheck, RequestAccessConfigInput, RequestAccessPolicy, RequestEncryptionMode, TrustedProxies } from '../core-types.js'
import { Buffer } from 'node:buffer'
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { parse } from 'yaml'
import { AccessConditionSchema, RequestAccessConfigSchema, RequestAccessPolicySchema } from '../core-config.js'
import { control, createControl } from '../core-control.node.js'
import { applyCorsHeaders, createCors, isCorsPreflight } from './core-function-cors.node.js'
import { createCacheRateLimitStore, createMemoryRateLimitStore, createRateLimiter } from './core-function-rate-limit.node.js'

const allowed: AccessDecision = Object.freeze({ allowed: true })

/**
 * 规范化可信宿主给出的 IP；不接受端口、主机名或带区域的地址。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const ip = core.access.normalizeClientIp('::ffff:192.0.2.10')
 * ```
 */
function normalizeClientIp(value?: string): string | undefined {
  return control<string | null>('normalizeClientIp', value) ?? undefined
}

/**
 * 启动编译可信代理；仅从可信对端接收 XFF，由右向左取首个非可信地址。
 * @param trustedProxies - 代理 IP/CIDR；auto 在受管私有 Compose 中编译本容器网段，其他宿主不信任转发头。
 * @returns 第二参数必须来自 socket/受信平台的解析函数；无效转发链返回 undefined。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const resolve = core.access.createClientIpResolver(['192.0.2.10'])
 * const ip = resolve(new Request('https://example.test', { headers: { 'x-forwarded-for': '198.51.100.2' } }), '192.0.2.10')
 * ```
 */
function createClientIpResolver(trustedProxies: TrustedProxies | readonly string[] = 'auto'): (request: Request, remoteAddress?: string) => string | undefined {
  const entries = trustedProxies === 'auto'
    ? process.env.HAI_DEPLOY_PRIVATE_PROXY === '1'
      ? Object.values(networkInterfaces()).flatMap(interfaces => interfaces?.filter(value => !value.internal && value.cidr && !value.cidr.includes('%')).map(value => value.cidr!) ?? [])
      : []
    : trustedProxies
  if (trustedProxies === 'auto' && process.env.HAI_DEPLOY_PRIVATE_PROXY === '1' && !entries.length)
    throw new Error('Private proxy mode requires an isolated container network')
  const call = createControl()
  call('proxies', entries)
  return (request, remoteAddress) => call<string | null>('resolve', remoteAddress, request.headers.get('x-forwarded-for'), request.headers.get('x-real-ip')) ?? undefined
}

/**
 * 时区转换后用于窗口比较的星期和分钟。
 * @example 模块内部上下文
 * ```ts
 * const minute: LocalMinute = { day: 1, time: '09:00' }
 * ```
 */
interface LocalMinute { day: number, time: string }

/**
 * 按 UTC 分钟缓存转换结果的读取函数。
 * @example 模块内部上下文
 * ```ts
 * const read: TimeReader = timeReader('UTC')
 * const minute = read(Date.now())
 * ```
 */
type TimeReader = (now: number) => LocalMinute

function timeReader(timezone: string): TimeReader {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const weekdays = [
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
    'Sat',
    'Sun',
  ]
  let lastMinute = Number.NaN
  let local: LocalMinute
  return (now) => {
    const minute = Math.floor(now / 60_000)
    if (minute !== lastMinute) {
      const parts = Object.fromEntries(formatter.formatToParts(now).map(part => [part.type, part.value]))
      local = { day: weekdays.indexOf(parts.weekday!) + 1, time: `${parts.hour}:${parts.minute}` }
      lastMinute = minute
    }
    return local
  }
}

/**
 * 编译单个 IP/时间条件，供登录与请求策略共用；请求期间不再解析 CIDR 或创建格式化器。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const check = core.access.createConditionCheck({
 *   allowIps: ['192.0.2.0/24'], denyIps: [], timezone: 'UTC', windows: [],
 * })
 * const decision = check('192.0.2.10')
 * ```
 */
function createConditionCheck(input: AccessCondition): (ip?: string) => AccessDecision {
  const check = createRequestCheck({
    global: AccessConditionSchema.parse(input),
  })
  return ip => check('/', 'GET', ip)
}

/**
 * 启动时读取并验证独立 YAML 策略，不在请求中访问文件；最大 1 MiB，拒绝 YAML 别名与未知字段。
 * @param input - false、内联策略或 { file }，二者不能混用。
 * @param baseDirectory - 相对文件路径的基准目录，默认服务进程工作目录。
 * @returns 已验证策略或 false；读取/解析失败抛出不含策略正文的配置错误，宿主必须停止启动。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const policy = core.access.loadPolicy({ rules: [] })
 * ```
 */
function loadPolicy(input: RequestAccessConfigInput = false, baseDirectory = process.cwd()): RequestAccessPolicy | false {
  const config = RequestAccessConfigSchema.parse(input)
  if (config === false || !('file' in config))
    return config
  let descriptor: number | undefined
  let content: string
  try {
    // 非阻塞打开保证 FIFO 等特殊文件能先被 fstat 拒绝，不在启动时等候写入者。
    descriptor = openSync(path.resolve(baseDirectory, config.file), constants.O_RDONLY | constants.O_NONBLOCK)
    const stat = fstatSync(descriptor)
    const maximumPolicyBytes = control<number>('policyLimit')
    if (!stat.isFile() || stat.size > maximumPolicyBytes)
      throw new Error('Invalid policy file size or type')
    const bytes = Buffer.alloc(Math.min(stat.size + 1, maximumPolicyBytes + 1))
    let length = 0
    while (length < bytes.length) {
      const read = readSync(descriptor, bytes, length, bytes.length - length, null)
      if (!read)
        break
      length += read
    }
    if (length > maximumPolicyBytes || length !== stat.size)
      throw new Error('Policy file changed while reading')
    content = bytes.subarray(0, length).toString('utf8')
  }
  catch {
    throw new Error('Request access policy file could not be read; use a regular YAML file no larger than 1 MiB')
  }
  finally {
    if (descriptor !== undefined)
      closeSync(descriptor)
  }
  let parsed: unknown
  try {
    parsed = parse(content, { maxAliasCount: 0, uniqueKeys: true })
  }
  catch { throw new Error('Request access policy YAML is invalid; aliases and duplicate keys are not allowed') }
  const validated = RequestAccessPolicySchema.safeParse(parsed)
  if (!validated.success)
    throw new Error(`Request access policy is invalid at ${validated.error.issues.map(issue => issue.path.join('.') || 'root').join(', ')}`)
  return validated.data
}

/**
 * 编译按路径索引的请求检查器；全局与所有匹配规则取交集，不进行全规则扫描。
 * @param input - 启动时已装配的访问策略；独立文件也只在此时读取一次。
 * @returns 输入为实际 URL pathname、HTTP 方法和可信 IP 的纯请求检查函数。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const check = core.access.createRequestCheck({ rules: [{ id: 'external', paths: ['/api/v1/external/**'], allowIps: ['192.0.2.0/24'] }] })
 * const decision = check('/api/v1/external/sync', 'POST', '192.0.2.10')
 * ```
 */
function createRequestCheck(input: RequestAccessConfigInput = false): RequestAccessCheck {
  const policy = loadPolicy(input)
  if (policy === false) {
    return Object.assign(() => allowed, {
      encryption: () => undefined,
      requiresEncryption: false,
    })
  }
  const call = createControl()
  const meta = call<{ zones: string[], requiresEncryption: boolean }>('policy', policy)
  const clocks = meta.zones.map(timeReader)
  const check = (pathname: string, method: string, ip?: string): AccessDecision => {
    const now = Date.now()
    const decision = call<AccessDecision>('check', pathname, method, ip, clocks.map(read => read(now)))
    if (decision.allowed)
      return allowed
    return decision.reason === 'path'
      ? decision
      : Object.freeze({ ruleId: undefined, ...decision })
  }
  return Object.assign(check, {
    encryption: (pathname: string, method: string) => call<RequestEncryptionMode | null>('encryption', pathname, method) ?? undefined,
    requiresEncryption: meta.requiresEncryption,
  })
}

/**
 * Node 访问工具统一由 core-main 注册，不作为包级函数导出。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const decision = core.access.createRequestCheck(false)('/api/v1/example', 'GET')
 * ```
 */
export const access: AccessFunctions = {
  normalizeClientIp,
  createClientIpResolver,
  createConditionCheck,
  createRequestCheck,
  loadPolicy,
  applyCorsHeaders,
  createCors,
  isCorsPreflight,
  createCacheRateLimitStore,
  createMemoryRateLimitStore,
  createRateLimiter,
}
