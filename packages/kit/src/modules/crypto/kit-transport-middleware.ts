/**
 * @h-ai/kit — 传输加密中间件
 *
 * SvelteKit 中间件，自动对请求/响应进行传输加密解密。
 * @module kit-transport-middleware
 */

import type { RequestAccessCheck } from '@h-ai/core'
import type { KeyExchangeResponse, TransportEncryptionManager, TransportMessageContext } from '@h-ai/crypto'
import type { Middleware } from '../../kit-types.js'
import type { TransportEncryptionConfig } from './kit-crypto-types.js'
import { core, HaiCommonError } from '@h-ai/core'
import { crypto, HaiCryptoError, TransportBodyTooLargeError, TransportTimeError } from '@h-ai/crypto'
import { isRedirect } from '@sveltejs/kit'
import { kitM } from '../../kit-i18n.js'
import { normalizeTransportBasePath, resolveKeyExchangePath, resolveTransportContractApiPrefix, shouldExcludeTransportPath, shouldHandleTransportPath } from './kit-transport-paths.js'

const ENCRYPTABLE_RESPONSE_CONTENT_TYPES = ['application/json', 'text/sveltekit-data']

/**
 * 创建传输加密中间件
 *
 * @param config - 传输加密配置
 * @param encryption - 已编译的路径/方法选择器；省略时沿用宿主默认范围。
 * @returns SvelteKit 中间件
 * @throws 显式启用但管理器初始化失败时抛出配置错误，调用方须停止宿主装配。
 * @example
 * ```ts
 * import { type TransportEncryptionConfig, kit } from '@h-ai/kit'
 * function install(config: TransportEncryptionConfig) {
 *   return kit.crypto.transportEncryptionMiddleware(config) // 受管密钥环、共享 keyStore 与 crypto 生命周期由应用管理。
 * }
 * ```
 */
export function transportEncryptionMiddleware(config: TransportEncryptionConfig, encryption?: RequestAccessCheck['encryption']): Middleware {
  // 未启用时直接透传
  if (!config.enabled) {
    return async (_context, next) => next()
  }

  const keyExchangePath = resolveKeyExchangePath(config.keyExchangePath)
  const basePath = normalizeTransportBasePath(config.basePath)
  const contractApiPrefix = resolveTransportContractApiPrefix(config.contractApiPrefix)
  const excludePaths = config.excludePaths ?? []

  const policy = crypto.transport.createBodyPolicy(config.maxPlaintextBytes, config.routePlaintextBytes)

  // 初始化传输加密管理器
  const result = config.crypto.transport.createServer({
    serverKeyRing: config.serverKeyRing,
    keyStore: config.keyStore,
    maxPlaintextBytes: policy.maximum.plaintextBytes,
    maxFutureSkewSeconds: config.maxFutureSkewSeconds,
    maxRequestAgeSeconds: config.maxRequestAgeSeconds,
  })
  if (!result.success) {
    // 与 Serv 一致：静态配置或必需依赖失败即拒绝装配，不能让健康页面掩盖不可用的业务加密。
    throw core.error.buildHaiErrorInst(HaiCommonError.INTERNAL_ERROR, kitM('kit_transportKeyGenerationFailed'), result.error)
  }
  const manager = result.data

  return async (context, next) => {
    const { event } = context
    const pathname = getRequestPathname(event.request)

    // 密钥交换端点：委托给 keyExchangeHandler
    if (pathname === keyExchangePath && event.request.method === 'POST') {
      return handleKeyExchange(manager, event.request)
    }

    const mode = encryption?.(pathname, event.request.method)
    if (mode === 'disabled') {
      if (event.request.headers.has(crypto.transport.protocol.ENCRYPTED_HEADER) || event.request.headers.has(crypto.transport.protocol.ENVELOPE_HEADER)) {
        return Response.json(core.err({
          ...HaiCommonError.VALIDATION_ERROR,
          message: kitM('kit_transportPlaintextRequired'),
          traceId: core.context.get().traceId,
        }), { status: 400 })
      }
      return next()
    }
    // 保护已挂载的契约 API、同源 /api 与 SvelteKit 页面数据请求。
    // 显式 required 也可保护自定义 JSON 端点；不能拿它包裹 HTML 页面。
    if (mode !== 'required' && !shouldHandleTransportPath(pathname, keyExchangePath, basePath, contractApiPrefix)) {
      return next()
    }

    // 排除路径不做加解密
    if (mode !== 'required' && shouldExcludeTransportPath(pathname, excludePaths, keyExchangePath)) {
      return next()
    }

    // 请求头中无 X-Client-Id 时的处理
    const clientId = event.request.headers.get(crypto.transport.protocol.CLIENT_ID_HEADER)
    if (!clientId)
      return jsonError(kitM('kit_transportClientIdRequired'), 400)

    const lease = policy.acquire(pathname)
    if (!lease)
      return jsonError(kitM('kit_transportBusy'), 503)
    try {
    // ── 解密请求 ──
    // 不依赖可伪造/省略的 Content-Length/Type 判空，非 null 流必须进入实际内容检查。
      let requestContext: TransportMessageContext
      try {
        const verified = await crypto.transport.authenticateRequest(manager, event.request, lease.limits)
        if (!verified.success) {
          if (verified.error.code === HaiCryptoError.TRANSPORT_BUSY.code)
            return jsonError(kitM('kit_transportBusy'), 503)
          if (verified.error.cause instanceof TransportTimeError && verified.error.cause.context)
            return crypto.transport.createErrorResponse(verified.error.cause, { manager, context: verified.error.cause.context })
          return jsonError(kitM('kit_transportDecryptFailed'), 400)
        }
        requestContext = verified.data.context
        if (event.request.method !== 'GET' && event.request.method !== 'HEAD')
          replaceRequestBody(event, verified.data.plaintext)
      }
      catch (error) {
        if (error instanceof TransportBodyTooLargeError)
          return crypto.transport.createErrorResponse(error)
        return jsonError(kitM('kit_transportInvalidPayload'), error instanceof RangeError
          ? 413
          : 400)
      }

      // ── 执行后续中间件/端点 ──
      let response: Response
      try {
        response = await next()
      }
      catch (error) {
        if (!event.isDataRequest || !isRedirect(error))
          throw error
        response = new Response(null, {
          status: error.status,
          headers: { Location: error.location },
        })
      }

      // SvelteKit 会在 Hook 返回后重写数据请求的重定向。先生成它的页面数据响应，再封装传输。
      const location = event.isDataRequest && response.status >= 300 && response.status <= 308
        ? response.headers.get('Location')
        : null
      if (location) {
        void response.body?.cancel().catch(() => {})
        const headers = new Headers(response.headers)
        headers.delete('Location')
        headers.set('Content-Type', 'application/json')
        headers.set('Cache-Control', 'private, no-store')
        response = Response.json({ type: 'redirect', status: response.status, location }, { headers })
      }

      // ── 加密响应 ──

      // 只允许可安全加密的响应体离开受保护路由；无法加密时 fail-closed，禁止明文泄露。
      const bodyless = event.request.method === 'HEAD' || isEmptyResponse(response)
      if (bodyless)
        void response.body?.cancel().catch(() => {})

      const contentType = response.headers.get('Content-Type') ?? ''
      if (!bodyless && !canEncryptResponseContentType(contentType)) {
        void response.body?.cancel().catch(() => {})
        return jsonError(kitM('kit_transportEncryptFailed'), 500)
      }
      try {
        const responseBody = bodyless
          ? ''
          : await crypto.transport.readBody(response.body, {
              maxBytes: lease.limits.plaintextBytes,
              direction: 'response',
              signal: event.request.signal,
            })
        const headers = new Headers(response.headers)
        headers.delete(crypto.transport.protocol.ENCRYPTED_HEADER)
        headers.delete(crypto.transport.protocol.ENVELOPE_HEADER)
        headers.delete('Content-Length')
        headers.delete('Content-Encoding')

        const encryptedPayload = await manager.encryptResponse(requestContext, responseBody, response.status)
        if (!encryptedPayload.success) {
          if (encryptedPayload.error.code === HaiCryptoError.TRANSPORT_BUSY.code)
            return jsonError(kitM('kit_transportBusy'), 503)
          return jsonError(kitM('kit_transportEncryptFailed'), 500)
        }
        headers.set(crypto.transport.protocol.ENCRYPTED_HEADER, crypto.transport.protocol.ENCRYPTED_HEADER_VALUE)
        if (bodyless)
          headers.set(crypto.transport.protocol.ENVELOPE_HEADER, JSON.stringify(encryptedPayload.data))
        return new Response(bodyless
          ? null
          : JSON.stringify(encryptedPayload.data), {
          status: response.status,
          statusText: response.statusText,
          headers,
        })
      }
      catch (error) {
        if (error instanceof TransportBodyTooLargeError)
          return crypto.transport.createErrorResponse(error, { manager, context: requestContext })
        return jsonError(kitM('kit_transportEncryptFailed'), 500)
      }
    }
    finally { lease.release() }
  }
}

function canEncryptResponseContentType(contentType: string): boolean {
  return ENCRYPTABLE_RESPONSE_CONTENT_TYPES.some(type => contentType.includes(type))
}

function isEmptyResponse(response: Response): boolean {
  if ([204, 304].includes(response.status))
    return true
  // Content-Length 不能证明响应流为空，避免明文伪装零长度后绕过加密。
  return response.body === null
}

function getRequestPathname(request: Request): string {
  return new URL(request.url).pathname
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * 处理密钥交换 POST 请求
 *
 * 接收客户端公钥，注册并返回服务端公钥与 clientId。
 *
 * @param manager - 传输加密管理器
 * @param request - 原始 Request
 * @returns JSON Response
 */
async function handleKeyExchange(
  manager: TransportEncryptionManager,
  request: Request,
): Promise<Response> {
  let body: unknown
  try {
    body = JSON.parse(await crypto.transport.readBody(request.body, {
      maxBytes: crypto.transport.bodyLimits.keyExchangeBytes,
      signal: request.signal,
    }))
  }
  catch (error) {
    return jsonError(kitM('kit_transportInvalidPayload'), error instanceof RangeError
      ? 413
      : 400)
  }
  if (!body || typeof body !== 'object' || !('clientPublicKey' in body)
    || !crypto.asymmetric.isValidPublicKey(body.clientPublicKey)
    || new TextEncoder().encode(body.clientPublicKey).byteLength > crypto.transport.bodyLimits.publicKeyBytes) {
    return jsonError(kitM('kit_transportInvalidPayload'), 400)
  }

  try {
    const serverPublicKey = manager.getServerPublicKey()
    if (new TextEncoder().encode(serverPublicKey).byteLength > crypto.transport.bodyLimits.publicKeyBytes)
      return jsonError(kitM('kit_transportKeyExchangeFailed'), 500)
    const clientId = await manager.registerClientKey(body.clientPublicKey)

    return new Response(
      JSON.stringify({
        serverKeyId: manager.getServerKeyId(),
        serverPublicKey,
        clientId,
        maxPlaintextBytes: manager.bodyLimits.plaintextBytes,
        clientKeyTtlSeconds: manager.clientKeyTtlSeconds,
      } satisfies KeyExchangeResponse),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    )
  }
  catch (error) {
    if (error instanceof Error && 'code' in error && error.code === HaiCryptoError.TRANSPORT_BUSY.code)
      return jsonError(kitM('kit_transportBusy'), 503)
    return jsonError(kitM('kit_transportKeyExchangeFailed'), 500)
  }
}

/**
 * 用于替换已验证请求正文的最小可写容器。
 * @example 模块内部上下文
 * ```ts
 * const holder: RequestHolder = { request: new Request('https://app.example.com/api/articles', { method: 'POST', body: '{}' }) }
 * replaceRequestBody(holder, JSON.stringify({ title: 'Example' }))
 *```
 */
interface RequestHolder {
  request: Request
}

/**
 * 重建 SvelteKit 事件中的 Request。
 *
 * 有界认证会消费密文 body；只将成功认证的明文恢复给后续端点。
 *
 * @param event SvelteKit 请求事件
 * @param body 新请求体
 */
function replaceRequestBody(event: RequestHolder, body: string): void {
  const headers = new Headers(event.request.headers)
  headers.delete(crypto.transport.protocol.ENCRYPTED_HEADER)
  headers.delete('Content-Length')
  headers.delete('Content-Encoding')
  headers.set('Content-Type', 'application/json; charset=utf-8')
  const newRequest = new Request(event.request.url, {
    method: event.request.method,
    headers,
    body,
    signal: event.request.signal,
  })
  Object.defineProperty(event, 'request', {
    value: newRequest,
    writable: true,
    configurable: true,
  })
}
