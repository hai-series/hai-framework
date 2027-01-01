/**
 * @h-ai/kit — 统一客户端
 *
 * 将 CSRF Token 附加与可选传输加密封装为统一 `apiFetch`。
 * 应用层只需调用一次 `createKitClient()`，后续 API 调用即可复用同一套安全能力。
 * @module kit-client
 */

import type { CryptoFunctions, TransportClient } from '@h-ai/crypto'
import type { BrowserTokenStore } from '../kit-auth.js'
import type { KitPublicConfig } from '../kit-types.js'
import { IamSessionErrorCodeSchema } from '@h-ai/api-contract'
import { core } from '@h-ai/core'
import { crypto } from '@h-ai/crypto'
import { getDefaultBrowserTokenStore } from '../kit-auth.js'
import { DEFAULT_TRANSPORT_KEY_EXCHANGE_PATH, normalizeTransportBasePath, resolveKeyExchangePath, resolveTransportContractApiPrefix, shouldUseTransportForUrl } from '../modules/crypto/kit-transport-paths.js'

// ─── 类型 ───

/**
 * 传输加密客户端配置
 * @example
 * ```ts
 * import type { ClientTransportConfig } from '@h-ai/kit'
 * import { crypto } from '@h-ai/crypto'
 *
 * function configAfterInit(): ClientTransportConfig { return { crypto, excludePaths: ['/api/health'] } }
 *```
 */
export interface ClientTransportConfig {
  /** 宿主构建挂载目录，默认空字符串；SvelteKit 使用 paths.relative=false 时的 resolve('/').replace(/\/$/, '')。 */
  basePath?: string
  /** 契约 API 的完整站点前缀，包含宿主子目录，使用与服务端契约相同的 apiPrefix。 */
  contractApiPrefix?: `/${string}`
  /** 可选本地明文上限；缺省跟随服务端握手。 */
  maxPlaintextBytes?: number
  /** @h-ai/crypto 服务实例 */
  crypto: CryptoFunctions
  /** 当前服务来源下的实际绝对请求路径，默认 `/api/v1/_hai/key-exchange`。 */
  keyExchangePath?: `/${string}`
  /** 排除路径（命中后强制走明文），需与服务端 transport.excludePaths 保持一致 */
  excludePaths?: readonly string[]
}

/**
 * Kit 客户端配置
 * @example
 * ```ts
 * import type { KitClientConfig } from '@h-ai/kit'
 *
 * const value: KitClientConfig = { auth: true }
 * void value
 *```
 */
export interface KitClientConfig {
  /** 覆盖本客户端或服务的关联头白名单。默认继承 core.tracing 配置。 */
  readonly tracing?: import('@h-ai/core').HttpTracingConfig
  /** 标准鉴别明确失效时原地登录原用户；成功才对被拒绝的请求重试一次。 */
  recoverSession?: () => Promise<boolean>
  /** 会话终端分组，默认web；服务端按终端与全局配额共同限制。 */
  terminalType?: 'web' | 'app' | 'desktop' | 'api'
  /**
   * 传输加密配置。
   * - 不提供 / undefined：不启用传输加密，仅 CSRF
   * - 提供对象：启用传输加密
   */
  transport?: ClientTransportConfig
  /** CSRF Cookie 名称（默认 `'hai_csrf'`） */
  csrfCookieName?: string
  /** CSRF Header 名称（默认 `'X-CSRF-Token'`） */
  csrfHeaderName?: string
  /**
   * 认证配置：自动从浏览器存储读取 Access Token 并注入同源请求头。
   * - `true`：使用默认页面内存存储（由 `kit.auth.setBrowserToken()` 写入，不读写 localStorage）
   * - `BrowserTokenStore`：使用自定义存储
   * - 不提供 / `false`：不自动注入
   */
  auth?: boolean | BrowserTokenStore
}

/**
 * Kit 客户端实例
 * @example
 * ```ts
 * import type { KitClient } from '@h-ai/kit'
 *
 * async function read(client: KitClient) {
 *   const response = await client.apiFetch('/api/health')
 *   if (!response.ok) throw new Error('Request failed')
 *   return response.json()
 * }
 *```
 */
export interface KitClient {
  /** 统一 API fetch（写请求自动附加 CSRF，启用 transport 时自动加解密） */
  apiFetch: (input: RequestInfo | URL, init?: RequestInit, options?: { recoverSession?: boolean, reauthorize?: () => Promise<string | null | undefined> }) => Promise<Response>
  /** 传输加密是否就绪（未启用传输加密时始终为 true） */
  readonly ready: boolean
  /**
   * 手动触发密钥交换（transport 启用时）。
   *
   * 注意：本方法是 Client 形态的合规例外，密钥协商失败时 `throw`（与 `@h-ai/api-client` 一致），
   * 调用方需自行 `try/catch`，不返回 `HaiResult`。
   */
  init: () => Promise<void>
  /** 销毁密钥状态 */
  destroy: () => void
}

// ─── 工具函数 ───

/**
 * 从 document.cookie 中读取指定名称的 Cookie 值
 *
 * @param name - Cookie 名称
 * @returns Cookie 值；不存在或运行在服务端时返回 undefined
 */
function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined')
    return undefined
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`))
  return match?.[1]
}

/**
 * 判断当前请求体是否可以作为文本载荷进行传输加密。
 *
 * 传输加密中间件会把解密后的明文重新注入 `Request`，当前仅能可靠保留
 * JSON 字符串请求体。`FormData` / `Blob` / `ArrayBuffer` 等二进制或浏览器
 * 自动生成边界的请求体必须保持原样发送，否则文件上传会被序列化成 `{}`。
 *
 * @param body fetch 请求体
 * @returns 是否支持客户端传输加密
 */
function canEncryptRequestBody(body: BodyInit | null | undefined): boolean {
  return body === undefined || body === null || typeof body === 'string'
}

/**
 * 判断某个 `Request` 的有效方法、请求头与原始正文是否可走传输加密。
 *
 * `Request.body` 已转换为流，必须结合 Content-Type 识别可重注入的 JSON，
 * 避免把 multipart 等二进制正文当文本加密。纯 BodyInit 则仍按原始类型判定。
 */
function canUseTransportForRequest(request: Pick<Request, 'method' | 'headers' | 'body'>): boolean {
  const method = request.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD') {
    return true
  }

  const headers = new Headers(request.headers)
  const contentType = headers.get('Content-Type') ?? ''
  if (contentType.includes('application/json')) {
    return true
  }

  return request.body === null
}

function getCurrentOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }

  return 'http://localhost'
}

function resolveRequestUrl(input: RequestInfo | URL): URL {
  if (input instanceof Request)
    return new URL(input.url)

  const documentBase = typeof document === 'undefined'
    ? undefined
    : document.baseURI
  const pageUrl = typeof window === 'undefined'
    ? undefined
    : window.location?.href
  return new URL(input, documentBase ?? pageUrl ?? getCurrentOrigin())
}

function toRequest(input: RequestInfo | URL, init?: RequestInit): Request {
  if (input instanceof Request) {
    return init
      ? new Request(input, init)
      : input
  }

  return new Request(resolveRequestUrl(input), init)
}

/**
 * 浏览器全局 fetch 包装的幂等安装状态；属于当前浏览器页面。
 * @example 模块内部上下文
 * ```ts
 * const state: BrowserTransportFetchState = globalThis
 * const installed = state.__haiKitTransportFetchInstalled ?? false
 * void installed
 *```
 */
type BrowserTransportFetchState = typeof globalThis & {
  __haiKitOriginalFetch?: typeof fetch
  __haiKitTransportFetchInstalled?: boolean
}

/**
 * 在浏览器启动时安装同源 transport fetch 包装。
 *
 * 该包装作用于同源 `/api/*` 与 SvelteKit `__data.json` 请求，页面文档、
 * 静态资源以及 multipart/form-data 等上传请求保持原样。应用只需安装一次，
 * 后续 `fetch` / SvelteKit 内部 data fetch / `kit.client.create()` 明文发送路径
 * 都会共用这层传输加密能力。
 * @param transportConfig - 已初始化 crypto、同源密钥交换路径及排除路径；省略时不安装包装。
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * // 不传配置时不安装全局包装；启用时应传已初始化 crypto 与同源端点。
 * kit.client.installBrowserTransportFetch()
 *```
 */
export const installBrowserTransportFetch: (transportConfig?: ClientTransportConfig) => void = (transportConfig) => {
  if (typeof window === 'undefined' || !transportConfig)
    return

  if ('keyExchangeUrl' in transportConfig)
    throw new TypeError('Use transport.keyExchangePath instead of transport.keyExchangeUrl')
  const keyExchangePath = resolveKeyExchangePath(transportConfig.keyExchangePath)
  const basePath = normalizeTransportBasePath(transportConfig.basePath)
  const contractApiPrefix = resolveTransportContractApiPrefix(transportConfig.contractApiPrefix)
  const fetchState = globalThis as BrowserTransportFetchState
  if (fetchState.__haiKitTransportFetchInstalled)
    return

  const originalFetch = fetchState.__haiKitOriginalFetch ?? globalThis.fetch.bind(globalThis)
  fetchState.__haiKitOriginalFetch = originalFetch

  const origin = getCurrentOrigin()
  const keyExchangeUrl = new URL(keyExchangePath, origin).toString()
  const transportClient = transportConfig.crypto.transport.createClient({
    keyExchangeUrl,
    fetch: originalFetch,
    maxPlaintextBytes: transportConfig.maxPlaintextBytes,
  })

  const wrappedFetch: typeof fetch = async (input, init) => {
    const request = toRequest(input, init)
    const requestUrl = new URL(request.url, origin)
    const headers = new Headers(request.headers)

    // 合并 init 时正文已经移交给 request，透传也必须使用合并后的请求。
    if (!shouldUseTransportForUrl(requestUrl, {
      origin,
      keyExchangePath,
      excludePaths: transportConfig.excludePaths,
      basePath,
      contractApiPrefix,
    }) || headers.has(crypto.transport.protocol.CLIENT_ID_HEADER) || !canUseTransportForRequest(request)) {
      return originalFetch(request)
    }

    return transportClient.encryptedFetch(request)
  }

  globalThis.fetch = wrappedFetch
  window.fetch = wrappedFetch
  fetchState.__haiKitTransportFetchInstalled = true
}

/**
 * 用 `config/_kit.yml` 解析后的 {@link KitPublicConfig} 公共投影 一次性安装浏览器端传输加密。
 *
 * 行为：
 * - `config.transport === false` 时直接返回（不启用传输加密）；
 * - 否则启动 {@link installBrowserTransportFetch}，并在 Crypto 尚未就绪时预热。
 *
 * 应用层（SvelteKit `+layout.svelte` 或浏览器入口）只需调用此函数一次，
 * 已挂载的契约 API，以及宿主 basePath 下的同源 `/api/*` 与 `__data.json` 请求会自动走传输加密。
 *
 * @param config 已解析的 kit 公共传输配置
 * @param deps  外部依赖
 * @param deps.crypto `@h-ai/crypto` 模块实例
 * @param deps.basePath 宿主构建挂载目录，默认空字符串；SvelteKit 使用 paths.relative=false 时的 resolve('/').replace(/\/$/, '')。
 * @param deps.contractApiPrefix 契约 API 的完整站点前缀，与服务端 contract.apiPrefix 一致。
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * import { crypto } from '@h-ai/crypto'
 *
 * function installAfterCryptoInit() {
 *   kit.client.installBrowserTransport({ transport: { keyExchangePath: '/api/v1/_hai/key-exchange', excludePaths: ['/api/health'] } }, { crypto })
 * }
 *```
 */
export const installBrowserTransport: (
  config: KitPublicConfig,
  deps: { crypto: CryptoFunctions, basePath?: string, contractApiPrefix?: `/${string}` },
) => void = (config, deps) => {
  if (typeof window === 'undefined' || config.transport === false)
    return

  // 重新初始化会先关闭现有操作及线程池，复用已就绪实例以保护正在处理的请求。
  if (!deps.crypto.isInitialized)
    void deps.crypto.init()

  installBrowserTransportFetch({
    crypto: deps.crypto,
    basePath: deps.basePath,
    contractApiPrefix: deps.contractApiPrefix,
    keyExchangePath: config.transport.keyExchangePath,
    excludePaths: [...config.transport.excludePaths],
  })
}

// ─── 主函数 ───

/**
 * 创建 Kit 客户端
 *
 * 返回统一的 `apiFetch`，内部自动完成：
 * 1. CSRF Token 附加（写方法自动读取 Cookie + 设置 Header）
 * 2. 密钥交换（首次写请求时 lazy init，transport 启用时）
 * 3. 请求体加密（transport 启用时）
 * 4. 响应体解密（transport 启用时）
 *
 * @param config - 客户端配置
 * @returns KitClient 实例
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const client = kit.client.create({ auth: true })
 * try {
 *   await client.init() // Client API 使用 Promise 拒绝；不是 HaiResult。
 *   const response = await client.apiFetch('/api/health')
 *   if (!response.ok) throw new Error('Request failed')
 * } finally {
 *   client.destroy()
 * }
 *```
 */
export const createKitClient: (config?: KitClientConfig) => KitClient = (config = {}) => {
  const {
    transport: transportConfig,
    csrfCookieName = 'hai_csrf',
    csrfHeaderName = 'X-CSRF-Token',
    auth: authConfig,
  } = config

  // ── Auth token store ──
  // 安全默认：auth:true 只读取页面内存 token，避免隐式 localStorage 持久化敏感凭证。
  const authStore: BrowserTokenStore | null = authConfig
    ? (authConfig === true
        ? getDefaultBrowserTokenStore()
        : authConfig)
    : null

  // ── 传输加密状态 ──
  const transportOrigin = getCurrentOrigin()
  const transportBasePath = normalizeTransportBasePath(transportConfig?.basePath)
  const contractApiPrefix = resolveTransportContractApiPrefix(transportConfig?.contractApiPrefix)
  if (transportConfig && 'keyExchangeUrl' in transportConfig)
    throw new TypeError('Use transport.keyExchangePath instead of transport.keyExchangeUrl')
  const transportKeyExchangePath = transportConfig
    ? resolveKeyExchangePath(transportConfig.keyExchangePath)
    : DEFAULT_TRANSPORT_KEY_EXCHANGE_PATH
  const transportClient: TransportClient | null = transportConfig
    ? transportConfig.crypto.transport.createClient({
        keyExchangeUrl: transportKeyExchangePath,
        fetch,
        maxPlaintextBytes: transportConfig.maxPlaintextBytes,
      })
    : null

  /**
   * 统一 API fetch
   */
  async function performFetch(input: RequestInfo | URL, requestUrl: URL, init: RequestInit = {}): Promise<Response> {
    const request = input instanceof Request
      ? input
      : undefined
    const method = (init.method ?? request?.method ?? 'GET').toUpperCase()
    const isWriteMethod = !['GET', 'HEAD', 'OPTIONS'].includes(method)
    const headers = new Headers(init.headers ?? request?.headers)
    headers.set('x-hai-terminal', config.terminalType ?? 'web')
    const suppliedId = headers.get('x-request-id')
    const requestId = suppliedId && /^[\w.:-]{1,128}$/.test(suppliedId)
      ? suppliedId
      : core.id.uuid()
    headers.set('x-request-id', requestId)
    // 仅检查元数据，不构建/读取 Request，确保透传上传的流与浏览器边界保持可用。
    const canUseTransport = request && init.body === undefined
      ? canUseTransportForRequest({ method, headers, body: request.body })
      : canEncryptRequestBody(init.body)

    const fetchInit = { ...init, headers }
    if (transportOrigin !== 'null' && requestUrl.origin === transportOrigin && (init.mode ?? request?.mode) !== 'no-cors') {
      const accessToken = authStore?.get()
      const csrfToken = isWriteMethod
        ? getCookie(csrfCookieName)
        : undefined
      if (accessToken)
        headers.set('Authorization', `Bearer ${accessToken}`)
      if (csrfToken)
        headers.set(csrfHeaderName, csrfToken)
      // Fetch 仍可跟随同源重定向，跨源重定向不能携带 Kit 注入的头。
      if (accessToken || csrfToken)
        fetchInit.mode = 'same-origin'
    }

    // ── 传输加密 ──
    if (
      transportClient
      && canUseTransport
      && shouldUseTransportForUrl(requestUrl, {
        origin: transportOrigin,
        keyExchangePath: transportKeyExchangePath,
        excludePaths: transportConfig?.excludePaths,
        basePath: transportBasePath,
        contractApiPrefix,
      })
    ) {
      return send(() => transportClient.encryptedFetch(request ?? requestUrl, fetchInit))
    }

    // ── 发送（FormData/Blob/Stream 等保持原样，不破坏浏览器边界） ──
    return send(() => fetch(fetchInit.mode === 'same-origin'
      ? request ?? requestUrl
      : input, fetchInit))

    async function send(operation: () => Promise<Response>): Promise<Response> {
      const trusted = transportOrigin !== 'null' && requestUrl.origin === transportOrigin && (init.mode ?? request?.mode) !== 'no-cors'
      const invoke = async (traceId?: string) => {
        try {
          const response = await operation()
          if (!response.ok) {
            const remote = response.headers.get('x-trace-id')
            core.logger.error('HTTP request failed', {
              requestId,
              traceId: core.tracing.isTraceId(remote)
                ? remote
                : traceId,
              method,
              status: response.status,
            })
          }
          return response
        }
        catch (error) {
          core.logger.error('HTTP transport failed', { requestId, traceId, method, error })
          throw error
        }
      }
      if (!trusted)
        return invoke()
      fetchInit.mode = 'same-origin'
      return core.tracing.client(method, headers, config.tracing, invoke)
    }
  }

  return {
    async apiFetch(input, init = {}, options) {
      const enabled = config.recoverSession && options?.recoverSession !== false
      const requestUrl = resolveRequestUrl(input)
      const original = enabled || options?.reauthorize
        ? new Request(input instanceof Request
            ? input
            : requestUrl, init)
        : undefined
      const retry = original?.clone()
      const response = await performFetch(original ?? input, requestUrl, original
        ? {}
        : init)
      if (!retry || retry.signal.aborted || transportOrigin === 'null' || requestUrl.origin !== transportOrigin)
        return response
      if (response.status !== 401 && !options?.reauthorize)
        return response
      if (response.status !== 401 && !response.headers.get('content-type')?.includes('application/json'))
        return response
      const failure: unknown = await response.clone().json().catch(() => undefined)
      const code = failure && typeof failure === 'object' && 'success' in failure && failure.success === false && 'error' in failure && failure.error && typeof failure.error === 'object' && 'code' in failure.error
        ? failure.error.code
        : undefined
      const proofRejected = code === 'hai:iam:027' && options?.reauthorize
      if (!proofRejected && (!enabled || response.status !== 401 || (typeof code === 'string' && code.startsWith('hai:iam:') && !IamSessionErrorCodeSchema.safeParse(code).success)))
        return response
      if (!proofRejected && !await config.recoverSession!())
        return response
      // 新会话不能复用旧用途证明；只在明确拒绝且宿主重新确认后重试一次。
      if (retry.headers.has('x-hai-reauthentication') || options?.reauthorize) {
        if (!options?.reauthorize)
          return response
        const ticket = await options.reauthorize()
        if (ticket === null || retry.signal.aborted)
          return response
        retry.headers.delete('x-hai-reauthentication')
        if (ticket)
          retry.headers.set('x-hai-reauthentication', ticket)
      }
      // 认证动作本身必须传 recoverSession:false，避免错误密码再次等待自己。
      retry.headers.delete('x-request-id')
      return performFetch(retry, requestUrl)
    },
    get ready() { return !transportClient || transportClient.ready() },
    async init() {
      if (!transportClient)
        return
      const result = await transportClient.init()
      if (!result.success)
        throw new Error(result.error.message)
    },
    destroy() {
      transportClient?.destroy()
    },
  }
}
