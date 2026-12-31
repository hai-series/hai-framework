import { core } from '@h-ai/core'
import { apiClientM } from './api-client-i18n.js'
import { waitForRequest } from './api-client-request.js'

/**
 * 独立 SSE 连接。认证头由调用方提供，不读取默认客户端的登录状态。
 * @example
 * ```ts
 * import type { SseOptions } from '@h-ai/api-client'
 * const options: SseOptions = { cursor: '42', maxRetries: 2, heartbeatTimeoutMs: 45000 }
 * ```
 */
export interface SseOptions {
  /** 每次连接重新创建请求编号和客户端 Span。 */
  tracing?: import('@h-ai/core').HttpTracingConfig
  headers?: HeadersInit
  signal?: AbortSignal
  cursor?: string
  /** 默认发送 Last-Event-ID。指定名称后用查询参数替代。 */
  cursorParam?: string
  heartbeatTimeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
  maxFrameBytes?: number
  fetch?: typeof globalThis.fetch
}

/**
 * 服务端完整事件，data 保留多行文本，未指定事件名时为 message。
 * @example
 * ```ts
 * import type { SseEvent } from '@h-ai/api-client'
 * function checkpoint(event: SseEvent) { return event.id }
 * ```
 */
export interface SseEvent {
  id: string
  event: string
  data: string
}

class StreamFailure extends Error {
  constructor(readonly code: 'http' | 'timeout' | 'invalid' | 'limit' | 'disconnected', readonly status?: number) {
    super(status
      ? apiClientM('apiClient_serverError', {
          params: { status },
        })
      : code === 'timeout'
        ? apiClientM('apiClient_timeout')
        : code === 'limit'
          ? apiClientM('apiClient_sseLimit')
          : code === 'invalid'
            ? apiClientM('apiClient_responseValidationFailed')
            : apiClientM('apiClient_networkError'))
  }
}

function bounded(value: number, min: number, max: number) {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new StreamFailure('invalid')
  return value
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

// 先按字节找行边界。UTF-8 多字节字符可以跨块，CR、LF 和 CRLF 均视为行尾。
function parser(maxBytes: number, initial: string) {
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
  const line = new Uint8Array(maxBytes)
  let length = 0
  let size = 0
  let first = true
  let cr = false
  let id = initial
  let event = ''
  let data: string[] = []
  let retry: number | undefined
  return function* parse(chunk: Uint8Array) {
    for (const byte of chunk) {
      const skip = cr && byte === 10
      cr = byte === 13
      if (skip)
        continue
      if (++size > maxBytes)
        throw new StreamFailure('limit')
      if (!cr && byte !== 10) {
        line[length++] = byte
        continue
      }
      let text = decoder.decode(line.subarray(0, length))
      if (first && text.startsWith('\uFEFF'))
        text = text.slice(1)
      first = false
      const bytes = length + 1
      length = 0
      if (text === '') {
        yield {
          id,
          retry,
          message: data.length
            ? {
                id,
                event: event || 'message',
                data: data.join('\n'),
              }
            : undefined,
        }
        size = 0
        data = []
        event = ''
        retry = undefined
        continue
      }
      if (text.startsWith(':')) {
        // 心跳注释不累计到后续空闲帧，不能让未完成的数据绕开缓冲上限。
        size -= bytes
        yield undefined
        continue
      }
      const index = text.indexOf(':')
      const field = index < 0
        ? text
        : text.slice(0, index)
      const value = index < 0
        ? ''
        : text.slice(index + 1).replace(/^ /u, '')
      if (field === 'data')
        data.push(value)
      else if (field === 'event')
        event = value
      else if (field === 'id' && !value.includes('\0'))
        id = value
      else if (field === 'retry' && /^\d+$/u.test(value))
        retry = Math.min(30000, Number(value))
    }
  }
}

async function* stream(input: string | URL, options: SseOptions, stopped: AbortSignal): AsyncGenerator<SseEvent> {
  const max = bounded(options.maxFrameBytes ?? 262144, 1, 16777216)
  const timeout = bounded(options.heartbeatTimeoutMs ?? 45000, 1, 2147483647)
  const retries = bounded(options.maxRetries ?? 3, 0, 100)
  let backoff = bounded(options.retryDelayMs ?? 500, 0, 30000)
  const headers = new Headers(options.headers)
  const url = new URL(input, globalThis.location?.href)
  let cursor = options.cursor ?? (options.cursorParam
    ? url.searchParams.get(options.cursorParam)
    : headers.get('Last-Event-ID')) ?? ''
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || options.cursorParam === '')
    throw new StreamFailure('invalid')
  headers.set('Accept', 'text/event-stream')
  for (let attempt = 0; !stopped.aborted; attempt++) {
    headers.delete('Last-Event-ID')
    if (cursor.length > 4096)
      throw new StreamFailure('limit')
    if (options.cursorParam) {
      if (cursor)
        url.searchParams.set(options.cursorParam, cursor)
      else
        url.searchParams.delete(options.cursorParam)
    }
    else if (cursor) {
      if (/[\r\n\0]/u.test(cursor))
        throw new StreamFailure('invalid')
      // fetch 的 Header 接受 ByteString，按标准把事件 ID 转成 UTF-8 字节。
      headers.set('Last-Event-ID', Array.from(new TextEncoder().encode(cursor), byte => String.fromCharCode(byte)).join(''))
    }
    const connection = new AbortController()
    const signal = AbortSignal.any([stopped, connection.signal])
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    function heartbeat() {
      clearTimeout(timer)
      timer = setTimeout(() => connection.abort(), timeout)
    }
    function cancel() {
      clearTimeout(timer)
      const active = reader
      if (active) {
        void active.cancel().catch(() => {})
        active.releaseLock()
        reader = undefined
      }
    }
    signal.addEventListener('abort', cancel, { once: true })
    let failure = new StreamFailure('disconnected')
    try {
      heartbeat()
      const response = await waitForRequest(signal, async () => {
        const outgoing = new Headers(headers)
        outgoing.set('x-request-id', core.id.request())
        const incoming = await core.tracing.client('GET', outgoing, options.tracing, () => (options.fetch ?? globalThis.fetch)(url.href, {
          headers: outgoing,
          signal,
          cache: 'no-store',
          redirect: 'error',
        }))
        // 非标准适配器可能在超时或退出后才交回响应。
        if (signal.aborted) {
          void incoming.body?.cancel(signal.reason).catch(() => {})
          signal.throwIfAborted()
        }
        return incoming
      })
      reader = response.body?.getReader()
      if (response.status === 204)
        return
      if (!response.ok)
        throw new StreamFailure('http', response.status)
      if (!reader || response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'text/event-stream')
        throw new StreamFailure('invalid')
      const parse = parser(max, cursor)
      const source = reader
      while (!signal.aborted) {
        const chunk = await source.read()
        if (chunk.done)
          break
        for (const frame of parse(chunk.value)) {
          if (signal.aborted)
            break
          heartbeat()
          if (!frame)
            continue
          // 仅在收到完整帧后提交游标，半帧断线应从上一帧重放。
          cursor = frame.id
          backoff = frame.retry ?? backoff
          if (frame.message) {
            clearTimeout(timer)
            yield frame.message
            if (!signal.aborted)
              heartbeat()
          }
        }
      }
    }
    catch (error) {
      if (error instanceof StreamFailure) {
        if (error.code !== 'http' || (error.status ?? 0) < 500)
          throw error
        failure = error
      }
    }
    finally {
      if (connection.signal.aborted)
        failure = new StreamFailure('timeout')
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      connection.abort()
      cancel()
    }
    if (stopped.aborted)
      return
    if (attempt >= retries)
      throw failure
    const ms = Math.min(30000, backoff * 2 ** attempt)
    await pause(Math.round(ms * (0.75 + Math.random() / 4)), stopped)
  }
}

/**
 * 创建可取消的 GET 事件流，按完整帧续读。耗尽重试或服务端拒绝时迭代抛错，取消和 HTTP 204 正常结束。
 * @example
 * ```ts
 * import { apiClient } from '@h-ai/api-client'
 * async function listen(signal: AbortSignal) {
 *   for await (const event of apiClient.sse('https://api.example.com/events', { signal })) {
 *     if (event.event === 'done') break
 *   }
 * }
 * ```
 */
export function createSseStream(url: string | URL, options: SseOptions = {}): AsyncIterableIterator<SseEvent> {
  const controller = new AbortController()
  const signal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal
  const iterator = stream(url, options, signal)
  return {
    [Symbol.asyncIterator]() { return this },
    next: () => iterator.next(),
    return() {
      controller.abort()
      return iterator.return(undefined)
    },
  }
}
