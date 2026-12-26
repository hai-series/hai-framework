import { once } from 'node:events'
import { createServer } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../src/index.js'

const url = 'https://example.invalid/stream'
const headers = { 'Content-Type': 'text/event-stream; charset=utf-8' }
const encoder = new TextEncoder()

function response(text: string) {
  return new Response(new ReadableStream({
    start(controller) {
      for (const byte of encoder.encode(text))
        controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  }), { headers })
}

afterEach(() => vi.useRealTimers())

describe('apiClient.sse', () => {
  it('真实 HTTP 断线重连携带认证和最后完整帧的编号，204 正常结束', async () => {
    const seen: (string | undefined)[] = []
    const server = createServer((request, reply) => {
      if (request.headers['x-session'] !== 'fixture') {
        reply.writeHead(403).end()
        return
      }
      seen.push(request.headers['last-event-id']?.toString())
      if (seen.length === 1)
        reply.writeHead(200, headers).end('id: 7\ndata: hello\n\nid: 8\ndata: incomplete')
      else
        reply.writeHead(204).end()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string')
        throw new Error('HTTP server unavailable')
      const stream = apiClient.sse(`http://127.0.0.1:${address.port}/events`, {
        headers: { 'X-Session': 'fixture' },
        cursor: '6',
        retryDelayMs: 0,
      })
      expect(await stream.next()).toMatchObject({
        value: { id: '7', event: 'message', data: 'hello' },
      })
      expect((await stream.next()).done).toBe(true)
      expect(seen).toEqual(['6', '7'])
    }
    finally {
      server.close()
      server.closeAllConnections()
    }
  })

  it('逐字节解析 UTF-8、BOM、混合换行、注释、多行、空数据和自定义游标', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(response('\uFEFF: hello\r\n\r\nid: a+b\revent: item\ndata: 你\r\ndata: 好\r\n\r\nid: a\0b\ndata:\n\n'))
      .mockResolvedValueOnce(response('id:\n\ndata: next\n\n'))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const stream = apiClient.sse(`${url}?n=2&cursor=old`, { fetch, cursorParam: 'cursor', retryDelayMs: 0 })
    const events = []
    for await (const event of stream)
      events.push(event)
    expect(events).toEqual([
      { id: 'a+b', event: 'item', data: '你\n好' },
      { id: 'a+b', event: 'message', data: '' },
      { id: '', event: 'message', data: 'next' },
    ])
    expect(fetch.mock.calls.map(([request]) => String(request))).toEqual([`${url}?n=2&cursor=old`, `${url}?n=2&cursor=a%2Bb`, `${url}?n=2`])
    expect(new Headers(fetch.mock.calls[1]?.[1]?.headers).has('last-event-id')).toBe(false)
  })

  it.each([400, 401, 403, 410, 429])('hTTP %i 不重试且释放响应体', async (status) => {
    const cancel = vi.fn()
    const fetch = vi.fn(async () => new Response(new ReadableStream({ cancel }), { status }))
    await expect(apiClient.sse(url, { fetch }).next()).rejects.toMatchObject({ code: 'http', status })
    expect(fetch).toHaveBeenCalledOnce()
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('断流和服务端故障按总次数退避，格式错误与超额不重试', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(response(''))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
    await expect(apiClient.sse(url, { fetch, maxRetries: 2, retryDelayMs: 1 }).next()).rejects.toMatchObject({ status: 503 })
    expect(fetch).toHaveBeenCalledTimes(3)
    await expect(apiClient.sse(url, {
      fetch: async () => new Response('html'),
    }).next()).rejects.toMatchObject({ code: 'invalid' })
    await expect(apiClient.sse(url, {
      maxFrameBytes: 8,
      fetch: async () => response('data: 中文\n\n'),
    }).next()).rejects.toMatchObject({ code: 'limit' })
  })

  it('默认 45 秒失活，心跳延长期限，超时取消旧流后重连', async () => {
    vi.useFakeTimers()
    const cancel = vi.fn()
    let pulse = () => {}
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response(new ReadableStream({
        start(controller) { pulse = () => controller.enqueue(encoder.encode(': pulse\n\n')) },
        cancel,
      }), { headers }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    const read = apiClient.sse(url, { fetch, retryDelayMs: 1 }).next()
    await vi.advanceTimersByTimeAsync(44000)
    pulse()
    await vi.advanceTimersByTimeAsync(44000)
    expect(fetch).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(1100)
    expect((await read).done).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(cancel).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('等待响应头超时也能关闭请求，退避中取消不会再发请求', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
    }))
    const failed = expect(apiClient.sse(url, { fetch, maxRetries: 0, heartbeatTimeoutMs: 100 }).next()).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(101)
    await failed
    const read = apiClient.sse(url, {
      fetch,
      heartbeatTimeoutMs: 100,
      signal: controller.signal,
      retryDelayMs: 5000,
    }).next()
    await vi.advanceTimersByTimeAsync(110)
    controller.abort()
    expect((await read).done).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['abort', 'return', 'break'])('%s 终止读取并释放连接', async (mode) => {
    const controller = new AbortController()
    const cancel = vi.fn()
    const fetch = vi.fn(async () => new Response(new ReadableStream({
      start(output) {
        if (mode === 'break')
          output.enqueue(encoder.encode('data: finish\n\n'))
      },
      cancel,
    }), { headers }))
    const stream = apiClient.sse(url, { fetch, signal: controller.signal })
    if (mode === 'break') {
      for await (const item of stream) {
        if (item.data === 'finish')
          break
      }
    }
    else {
      const read = stream.next()
      await Promise.resolve()
      if (mode === 'abort')
        controller.abort()
      else await stream.return?.()
      expect((await read).done).toBe(true)
    }
    expect(cancel).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledOnce()
  })
})

it.each(['timeout', 'return'])('忽略信号的请求也应及时完成 %s 并释放迟到的响应', async (mode) => {
  vi.useFakeTimers()
  const pending = Promise.withResolvers<Response>()
  const cancel = vi.fn()
  const stream = apiClient.sse(url, {
    fetch: () => pending.promise,
    maxRetries: 0,
    heartbeatTimeoutMs: 15,
  })
  const result = vi.fn()
  const reading = stream.next().then(item => result(item.done), (error: Error) => result(error))
  await vi.advanceTimersByTimeAsync(1)
  const stopped = mode === 'return'
    ? stream.return?.()
    : undefined
  await vi.advanceTimersByTimeAsync(30)
  const calls = result.mock.calls.slice()
  pending.resolve(new Response(new ReadableStream({ cancel })))
  await Promise.allSettled([reading, stopped])
  await vi.advanceTimersByTimeAsync(0)
  expect(calls).toEqual([
    [
      mode === 'return'
        ? true
        : expect.objectContaining({ code: 'timeout' }),
    ],
  ])
  expect(cancel).toHaveBeenCalledOnce()
})
