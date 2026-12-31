import type { TransportClient } from '@h-ai/crypto'
import type { TokenManager } from './api-client-auth.js'
import type { MutableRequestRecord } from './api-client-procedure.js'
import type { ApiClientConfig } from './api-client-types.js'
import { apiContract, HaiErrorSchema, IamSessionErrorCodeSchema } from '@h-ai/api-contract'
import { core } from '@h-ai/core'
import { ORPCError } from '@orpc/client'
import { apiClientM } from './api-client-i18n.js'

const DEFAULT_TIMEOUT = 30_000
/**
 * 从共享 IAM 契约取得刷新子路径，客户端构造和自动重试共用。
 * @example 模块内部上下文
 * ```ts
 * const fallbackPath = DEFAULT_REFRESH_PATH
 * ```
 */
export const DEFAULT_REFRESH_PATH = apiContract.pathOf(apiContract.iam.auth.refresh)
const AUTH_ENTRY_PATHS = [
  apiContract.pathOf(apiContract.iam.auth.login),
  apiContract.pathOf(apiContract.iam.auth.loginWithOtp),
  apiContract.pathOf(apiContract.iam.auth.startOAuth2),
  apiContract.pathOf(apiContract.iam.auth.loginWithOAuth2),
  apiContract.pathOf(apiContract.iam.auth.bindExternal),
  apiContract.pathOf(apiContract.iam.auth.loginWithLdap),
  apiContract.pathOf(apiContract.iam.auth.requestPasswordReset),
  apiContract.pathOf(apiContract.iam.auth.confirmPasswordReset),
  apiContract.pathOf(apiContract.iam.auth.register),
]
/**
 * 去除 API 基址末尾的斜线，再拼接服务端子路径。
 * @example 模块内部上下文
 * ```ts
 * const baseUrl = 'https://api.example.com/api/v1/'.replace(TRAILING_SLASHES_REGEX, '')
 * ```
 */
export const TRAILING_SLASHES_REGEX = /\/+$/

/**
 * 将浏览器根路径固定到当前来源，供请求、刷新和握手共用。
 * @example 模块内部上下文
 * ```ts
 * const baseUrl = normalizeBaseUrl('https://api.example.com/api/v1/')
 * ```
 */
export function normalizeBaseUrl(value: string): string | undefined {
  if (typeof value !== 'string' || value.includes('?') || value.includes('#'))
    return undefined
  const relative = value.startsWith('/')
  const origin = relative ? globalThis.location?.origin : undefined
  try {
    const url = new URL(value, origin)
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password
      || (relative && (value.startsWith('//') || url.origin !== origin))) {
      return undefined
    }
    return url.href.replace(TRAILING_SLASHES_REGEX, '')
  }
  catch {
    return undefined
  }
}

/**
 * 取消只结束本次等待，凭据刷新等共享任务可继续服务其它调用。
 * @example 模块内部上下文
 * ```ts
 * const controller = new AbortController()
 * const value = await waitForRequest(controller.signal, async () => 1)
 * ```
 */
export async function waitForRequest<T>(signal: AbortSignal | undefined, operation: () => Promise<T>): Promise<T> {
  if (!signal)
    return operation()
  signal.throwIfAborted()
  let abort = () => {}
  const cancelled = new Promise<never>((_resolve, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    const pending = Promise.resolve().then(() => {
      signal.throwIfAborted()
      return operation()
    })
    return await Promise.race([pending, cancelled])
  }
  finally {
    signal.removeEventListener('abort', abort)
  }
}

/**
 * 发送前克隆一次性请求体；HTTP 401 或有效失败包络的 401 才尝试刷新并最多重试一次。
 * 登录/注册/找回密码与 refresh 入口保留原始失败，不递归刷新；重试保留 body 并替换 Bearer 头。
 * @param request - 尚未消费的 Request。
 * @param init - oRPC 提供的重定向选项。
 * @param init.redirect - 可选的 fetch 重定向策略，原样传给首次请求及重试。
 * @param init.keepalive - 页面离开请求保持存活的浏览器提示，原样传递。
 * @param config - 请求与刷新配置。
 * @param authentication - 本请求出发时的凭据代际与刷新开关。
 * @param transport - 刷新与重试共用的可选加密会话。
 * @param observation - 本次逻辑调用的可选摘要。
 * @param retry - 运行期校验与敏感操作的再鉴别回调。
 * @param retry.isActive - 核对原客户端运行期是否仍有效。
 * @param retry.reauthorize - 为同一操作取得新凭据。
 * @param retry.responseSignal - 关闭客户端时释放已建立的流式响应。
 * @returns 最终 HTTP Response；不保证远端非幂等副作用没有发生。
 *
 * @example 模块内部上下文
 * ```ts
 * const config: ApiClientConfig = { baseUrl: 'https://api.example.com/api/v1', fetch: async () => Response.json({ success: true, data: {} }) }
 * const response = await fetchWithRefresh(new Request('https://api.example.com/api/v1/auth/me'), {}, config, undefined, undefined)
 * const status = response.status
 * ```
 */
export async function fetchWithRefresh(
  request: Request,
  init: { redirect?: Request['redirect'], keepalive?: boolean },
  config: ApiClientConfig,
  authentication: { tokenManager: TokenManager, generation: number, autoRefresh: boolean } | undefined,
  transport: TransportClient | undefined,
  observation?: MutableRequestRecord,
  retry: { isActive?: () => boolean, reauthorize?: () => Promise<string | null | undefined>, responseSignal?: AbortSignal } = {},
): Promise<Response> {
  const tokenManager = authentication?.tokenManager
  const generation = authentication?.generation
  const { reauthorize, isActive = () => true, responseSignal } = retry
  const isCurrent = (expectedGeneration: number | undefined) => isActive() && tokenManager?.generation === expectedGeneration
  request.signal.throwIfAborted()
  if (!isCurrent(generation)) {
    throw new ORPCError('UNAUTHORIZED', {
      message: apiClientM('apiClient_authChanged'),
    })
  }
  // Fetch Request 的 body 是一次性可读流；为了支持 401 后重发 POST/PUT 等带 body 的请求，
  // 必须在首次发送前 `clone()` 一份。即使没有 401，clone 后的副本也只会被 GC 回收，无副作用。
  const retryRequest = authentication?.autoRefresh || reauthorize
    ? request.clone()
    : undefined
  if (observation)
    observation.attempts++
  const response = await fetchWithTimeout(request, init, config, transport, responseSignal)
  request.signal.throwIfAborted()
  if (!retryRequest || !isCurrent(generation))
    return response

  async function retryAuthorized(expectedGeneration: number | undefined, requireAccessToken = false): Promise<Response> {
    request.signal.throwIfAborted()
    if (!retryRequest || !isCurrent(expectedGeneration))
      return response
    const headers = new Headers(retryRequest.headers)
    if (headers.has('x-hai-reauthentication') || reauthorize) {
      if (!reauthorize)
        return response
      const ticket = await waitForRequest(request.signal, async () => isCurrent(expectedGeneration)
        ? reauthorize()
        : null)
      if (ticket === null || !isCurrent(expectedGeneration))
        return response
      headers.delete('x-hai-reauthentication')
      if (ticket)
        headers.set('x-hai-reauthentication', ticket)
    }
    const currentToken = tokenManager && await waitForRequest(request.signal, () => tokenManager.readAccessToken(expectedGeneration))
    request.signal.throwIfAborted()
    if (!isCurrent(expectedGeneration) || (requireAccessToken && !currentToken))
      return response
    if (currentToken)
      headers.set('authorization', `Bearer ${currentToken}`)
    // 一次逻辑调用可以产生多个 HTTP 请求。观察记录指向最后一次发送。
    const requestId = core.id.request()
    headers.set('x-request-id', requestId)
    if (observation) {
      observation.requestId = requestId
      observation.attempts++
    }
    return core.tracing.client(request.method, headers, config.tracing, () =>
      fetchWithTimeout(new Request(retryRequest, { headers }), init, config, transport, responseSignal))
  }

  // 登录失败必须保留原始错误；refresh 本身也不能再次触发自动刷新。
  const baseUrl = config.baseUrl.replace(TRAILING_SLASHES_REGEX, '')
  const refreshPath = config.auth?.refreshPath ?? DEFAULT_REFRESH_PATH
  const excludedPaths = [...AUTH_ENTRY_PATHS, refreshPath]
  if (excludedPaths.some(path => new URL(`${baseUrl}${path.startsWith('/')
    ? path
    : `/${path}`}`).pathname === new URL(request.url).pathname)) {
    return response
  }
  const failure: unknown = response.headers.get('content-type')?.includes('application/json')
    ? await response.clone().json().catch(() => undefined)
    : undefined
  const failureError = failure && typeof failure === 'object' && 'error' in failure && failure.error && typeof failure.error === 'object'
    ? failure.error
    : null
  const code = failureError && 'code' in failureError
    ? failureError.code
    : undefined
  const failed = failure && typeof failure === 'object' && 'success' in failure && failure.success === false
  const parsed = failed
    ? HaiErrorSchema.safeParse(failureError)
    : undefined
  const failureStatus = parsed?.success ? parsed.data.httpStatus : undefined
  const unauthorized = response.status === 401
    || (response.status === 200 && typeof code === 'string' && failureStatus === 401)
  request.signal.throwIfAborted()
  if (!unauthorized || !isCurrent(generation))
    return response
  if (code === 'hai:iam:027') {
    return reauthorize && parsed?.success && (failureStatus === undefined || failureStatus === 401)
      ? retryAuthorized(generation)
      : response
  }
  if (!tokenManager || !authentication?.autoRefresh)
    return response
  if (typeof code === 'string' && code.startsWith('hai:iam:') && !IamSessionErrorCodeSchema.safeParse(code).success) {
    return response
  }
  const tokens = await waitForRequest(request.signal, async () => isCurrent(generation)
    ? tokenManager.refresh()
    : null)
  if (!isCurrent(generation))
    return response
  if (tokens?.accessToken)
    return retryAuthorized(generation, true)
  // refresh网络/上游故障会保留凭据，不能误判为会话失效弹窗，更不能重放结果不明的写入。
  const recover = config.auth?.recoverSession
  if (!recover || !tokenManager.sessionInvalid)
    return response
  const recovered = await waitForRequest(request.signal, async () => isCurrent(generation) && tokenManager.sessionInvalid && await recover())
  if (!recovered)
    return response
  const restoredGeneration = authentication.generation + 1
  if (tokenManager.committedGeneration !== restoredGeneration)
    return response
  return retryAuthorized(restoredGeneration, true)
}

/**
 * 把请求超时和调用方 signal 连接到本次 fetch；finally 清除本次超时计时器。
 * @param request - 含调用方取消信号的 Request。
 * @param init - oRPC 重定向设置。
 * @param init.redirect - 可选的 fetch 重定向策略，原样交给本次实际 fetch。
 * @param init.keepalive - 页面离开请求保持存活的浏览器提示，原样传递。
 * @param config - 超时与 fetch 配置。
 * @param transport - 可选加密 fetch，优先于原始 fetch。
 * @param responseSignal - 客户端关闭时结束成功响应的流式正文。
 * @returns HTTP 响应；超时/取消异常由外层 procedure 映射，不能视为远端回滚。
 *
 * @example 模块内部上下文
 * ```ts
 * const request = new Request('https://api.example.com/api/v1/auth/me')
 * const response = await fetchWithTimeout(request, {}, { baseUrl: 'https://api.example.com/api/v1', timeout: 1000, fetch: async () => new Response(null, { status: 204 }) }, undefined)
 * const status = response.status
 * ```
 */
async function fetchWithTimeout(
  request: Request,
  init: { redirect?: Request['redirect'], keepalive?: boolean },
  config: ApiClientConfig,
  transport: TransportClient | undefined,
  responseSignal?: AbortSignal,
): Promise<Response> {
  // 启用传输加密时，用 encryptedFetch 作为实际 fetch；
  // 它会首次请求前自动完成密钥协商，后续请求复用会话。
  const fetchFn = transport?.encryptedFetch ?? config.fetch ?? globalThis.fetch.bind(globalThis)
  const timeout = config.timeout ?? DEFAULT_TIMEOUT
  const controller = new AbortController()
  // fetch 和正文读取都可能只抛 AbortError，以控制器第一次收到的原因区分超时和调用方中止。
  const timeoutReason = new DOMException('Request timed out', 'TimeoutError')
  const timeoutId = setTimeout(() => controller.abort(timeoutReason), timeout)
  const userSignal = request.signal
  const abort = () => controller.abort(userSignal.reason)
  if (userSignal.aborted)
    abort()
  else
    userSignal.addEventListener('abort', abort, { once: true })
  try {
    // 自定义 fetch 可能忽略 signal。独立停止等待，并在响应迟到时释放未消费的正文。
    return await waitForRequest(controller.signal, async () => {
      const response = await fetchFn(new Request(request, { signal: controller.signal }), init)
      if (controller.signal.aborted) {
        void response.body?.cancel(controller.signal.reason).catch(() => {})
        controller.signal.throwIfAborted()
      }
      if (response.body === null)
        return response
      const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() ?? ''
      const buffered = !response.ok || contentType.endsWith('/json') || contentType.endsWith('+json')
      // JSON 和错误正文沿用响应头的期限。成功的自定义流交付后只跟随调用方及客户端关闭。
      const signal = buffered
        ? controller.signal
        : responseSignal
          ? AbortSignal.any([userSignal, responseSignal])
          : userSignal
      const stream = relayResponseBody(response.body, controller, signal)
      const body = buffered
        ? await new Response(stream).arrayBuffer()
        : stream
      return new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    })
  }
  catch (error) {
    if (controller.signal.reason === timeoutReason)
      throw timeoutReason
    if (userSignal.aborted)
      throw new DOMException('Request cancelled', 'AbortError')
    throw error
  }
  finally {
    clearTimeout(timeoutId)
    userSignal.removeEventListener('abort', abort)
  }
}

function relayResponseBody(
  body: ReadableStream<Uint8Array>,
  request: AbortController,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  const reader = body.getReader()
  let detach = () => {}
  async function cancel(reason: unknown): Promise<void> {
    detach()
    // 先取消正文，再终止真实请求。上游可能正在等待请求信号，不能等待 reader.cancel() 后才通知它。
    const ending = reader.cancel(reason)
    reader.releaseLock()
    request.abort(reason)
    await ending
  }
  return new ReadableStream({
    start(output) {
      const abort = () => {
        output.error(signal.reason)
        void cancel(signal.reason).catch(() => {})
      }
      if (signal.aborted) {
        abort()
      }
      else {
        signal.addEventListener('abort', abort, { once: true })
        detach = () => signal.removeEventListener('abort', abort)
      }
    },
    async pull(output) {
      try {
        const step = await reader.read()
        if (step.done) {
          output.close()
          detach()
          reader.releaseLock()
        }
        else {
          output.enqueue(step.value)
        }
      }
      catch (error) {
        output.error(error)
        detach()
        reader.releaseLock()
      }
    },
    cancel,
  }, { highWaterMark: 0 })
}
