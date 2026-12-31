import type { TransportServerKeyRing } from '@h-ai/crypto'
import type { RequestEvent } from '@sveltejs/kit'
import type { Handle } from '@sveltejs/kit/hooks'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { crypto, TransportTimeError } from '@h-ai/crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { kit } from '../src/kit-main.js'

let serverKeyRing: TransportServerKeyRing

/** 仅运行 transport，不访问 cookies/platform；使用真实原生 Request，其余为最小事件夹具。 */
function dispatch(handle: Handle, request: Request, resolve: (event: RequestEvent) => Promise<Response> | Response) {
  const event = {
    request,
    url: new URL(request.url),
    locals: {},
    params: {},
    route: { id: null },
  } as RequestEvent
  return handle({ event, resolve })
}

describe('kit authenticated transport boundary', () => {
  beforeAll(async () => {
    expect((await crypto.init()).success).toBe(true)
    const key = crypto.asymmetric.generateKeyPair()
    if (!key.success)
      throw new Error(key.error.message)
    serverKeyRing = {
      activeKeyId: 'v1',
      keys: { v1: key.data },
    }
  })
  afterAll(async () => crypto.close())

  it('加密自定义契约前缀的报告，并按方法区分同一地址的 A2A 调用', async () => {
    const apiPrefix = '/console/reports'
    const rpcPath = `${apiPrefix}/pending` as const
    const keyExchangePath = '/console/exchange'
    const keyGenerator = vi.fn(() => 'orders-auditor')
    const rpc = vi.fn(async () => Response.json({ backlog: 3 }))
    const report = vi.fn(async (request: Request) => {
      expect(request.method).toBe('GET')
      return Response.json({ report: 'pending orders' })
    })
    const handle = kit.createHandle({
      contract: {
        apiPrefix,
        fetch: report,
        preflight: () => undefined,
      },
      a2a: { cardPath: '/console/.well-known/agent-card.json', rpcPath, handleRequest: rpc },
      http: {
        rateLimit: {
          maxRequests: 5,
          keyGenerator,
          store: core.access.createMemoryRateLimitStore(),
        },
      },
      transport: {
        crypto,
        keyStore: crypto.transport.createKeyStore({ cache }),
        serverKeyRing,
        basePath: '/console',
        keyExchangePath,
      },
    })
    const resolve = vi.fn(() => new Response(null, { status: 404 }))
    const path = `http://localhost${rpcPath}`
    const client = crypto.transport.createClient({
      keyExchangeUrl: `http://localhost${keyExchangePath}`,
      fetch: async (input, init) => {
        const request = new Request(input, init)
        const response = await dispatch(handle, request, resolve)
        if (request.method === 'GET')
          expect(response.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
        return response
      },
    })
    try {
      expect(await (await client.encryptedFetch(path)).json()).toEqual({ report: 'pending orders' })
      const response = await dispatch(handle, new Request(path, { method: 'POST' }), resolve)
      expect(await response.json()).toEqual({ backlog: 3 })
      expect(rpc).toHaveBeenCalledOnce()
      expect(report).toHaveBeenCalledOnce()
      expect(keyGenerator).toHaveBeenCalledOnce()
      expect(resolve).not.toHaveBeenCalled()
    }
    finally {
      client.destroy()
    }
  })

  it.each(['handshake', 'request'])('共享 %s 配额满返回 503 并阻止业务调用', async (stage) => {
    const keyStore = crypto.transport.createKeyStore({ cache, maxRegistrationsPerMinute: 1, maxRequestsPerMinute: 1 })
    const resolve = vi.fn(() => Response.json({ accepted: true }))
    const handle = kit.createHandle({
      transport: { crypto, serverKeyRing, keyStore },
    })
    const responses: Response[] = []
    const fetchFn: typeof fetch = async (input, init) => {
      const request = new Request(input, init)
      const response = await dispatch(handle, request, resolve)
      responses.push(response.clone())
      return response
    }
    if (stage === 'handshake') {
      const pair = crypto.asymmetric.generateKeyPair()
      if (!pair.success)
        throw new Error(pair.error.message)
      const options = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientPublicKey: pair.data.publicKey }),
      }
      expect((await fetchFn('http://localhost/api/v1/_hai/key-exchange', options)).status).toBe(200)
      const denied = await fetchFn('http://localhost/api/v1/_hai/key-exchange', options)
      expect(denied.status).toBe(503)
      expect(await denied.json()).toMatchObject({
        error: expect.any(String),
      })
      expect(resolve).not.toHaveBeenCalled()
      return
    }
    const client = crypto.transport.createClient({ keyExchangeUrl: 'http://localhost/api/v1/_hai/key-exchange', fetch: fetchFn })
    try {
      expect((await client.encryptedFetch('http://localhost/api/order', { method: 'POST', body: '{}' })).status).toBe(200)
      await expect(client.encryptedFetch('http://localhost/api/order', { method: 'POST', body: '{}' })).rejects.toThrow()
      expect(responses.at(-1)?.status).toBe(503)
      expect(await responses.at(-1)?.json()).toMatchObject({
        error: expect.any(String),
      })
      expect(resolve).toHaveBeenCalledOnce()
    }
    finally { client.destroy() }
  })

  it.each([
    { offset: 120_000, method: 'POST' },
    { offset: -20_000, method: 'HEAD' },
  ])('时间偏差 $offset 经 $method 返回服务器时间，不执行 resolve', async ({ offset, method }) => {
    const handle = kit.createHandle({
      transport: {
        crypto,
        keyStore: crypto.transport.createKeyStore({ cache }),
        serverKeyRing,
        maxFutureSkewSeconds: 10,
        maxRequestAgeSeconds: 90,
      },
    })
    const resolve = vi.fn(() => Response.json({ accepted: true }))
    let serverTime: number | undefined
    const client = crypto.transport.createClient({
      keyExchangeUrl: 'http://localhost/api/v1/_hai/key-exchange',
      fetch: async (input, init) => {
        const request = new Request(input, init)
        if (request.url.endsWith('/_hai/key-exchange'))
          return dispatch(handle, request, resolve)
        request.headers.set('x-request-id', 'clock-server-42')
        request.headers.set('traceparent', '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01')
        serverTime = Date.now() + offset
        const clock = vi.spyOn(Date, 'now').mockReturnValue(serverTime)
        try {
          return await dispatch(handle, request, resolve)
        }
        finally { clock.mockRestore() }
      },
    })
    try {
      const error: unknown = await client.encryptedFetch('http://localhost/api/order', {
        method,
        body: method === 'POST'
          ? '{}'
          : undefined,
      }).catch((error: unknown) => error)
      expect(error).toBeInstanceOf(TransportTimeError)
      expect(error).toMatchObject({
        serverTime,
        traceId: '0123456789abcdef0123456789abcdef',
        message: expect.stringContaining('UTC'),
      })
      expect(resolve).not.toHaveBeenCalled()
    }
    finally { client.destroy() }
  })

  it.each([
    'iv',
    'ciphertext',
    'encryptedKey',
    'tag',
    'signature',
    'client-header',
    'method',
    'path',
    'query',
    'marker',
  ])('真实 %s 篡改不进入 SvelteKit resolve', async (field) => {
    const handle = kit.createHandle({
      transport: {
        crypto,
        keyStore: crypto.transport.createKeyStore({ cache }),
        serverKeyRing,
      },
    })
    const resolve = vi.fn(() => Response.json({ amount: 10000 }))
    let status: number | undefined
    const client = crypto.transport.createClient({
      keyExchangeUrl: 'http://localhost/api/v1/_hai/key-exchange',
      fetch: async (input, init) => {
        let request = new Request(input, init)
        if (!request.url.endsWith('/_hai/key-exchange')) {
          const payload = await request.json() as Record<string, unknown>
          const headers = new Headers(request.headers)
          const url = new URL(request.url)
          if (field === 'client-header') {
            headers.set(crypto.transport.protocol.CLIENT_ID_HEADER, 'another-client')
          }
          else if (field === 'marker') {
            headers.delete(crypto.transport.protocol.ENCRYPTED_HEADER)
          }
          else if (field === 'path') {
            url.pathname = '/api/other'
          }
          else if (field === 'query') {
            url.search = '?currency=USD'
          }
          else if (field !== 'method') {
            const value = String(payload[field])
            payload[field] = `${value[0] === 'a'
              ? 'b'
              : 'a'}${value.slice(1)}`
          }
          request = new Request(url, {
            method: field === 'method'
              ? 'PUT'
              : 'POST',
            headers,
            body: JSON.stringify(payload),
          })
        }
        const response = await dispatch(handle, request, resolve)
        status = response.status
        return response
      },
    })
    await expect(client.encryptedFetch('http://localhost/api/order?currency=CNY', { method: 'POST', body: '{"amount":10000}' })).rejects.toThrow()
    expect(status).toBe(400)
    expect(resolve).not.toHaveBeenCalled()
  })

  it('两个 kit 节点共用 registry，并发重放仅一次 resolve', async () => {
    const keyStore = crypto.transport.createKeyStore({ cache })
    const nodes = [0, 1].map(() => kit.createHandle({
      transport: { crypto, keyStore, serverKeyRing },
    }))
    const resolve = vi.fn(() => Response.json({ ok: true }))
    let statuses: number[] = []
    const client = crypto.transport.createClient({
      keyExchangeUrl: 'http://localhost/api/v1/_hai/key-exchange',
      fetch: async (input, init) => {
        const request = new Request(input, init)
        if (request.url.endsWith('/_hai/key-exchange'))
          return dispatch(nodes[0]!, request, resolve)
        const body = await request.text()
        const responses = await Promise.all(Array.from({ length: 8 }, (_, i) => dispatch(nodes[i % 2]!, new Request(request.url, { method: request.method, headers: request.headers, body }), resolve)))
        statuses = responses.map(r => r.status)
        const response = responses.find(r => r.status === 200)
        if (!response)
          throw new Error('No authenticated response')
        return response
      },
    })
    expect(await (await client.encryptedFetch('http://localhost/api/order', { method: 'POST', body: '{}' })).json()).toEqual({ ok: true })
    expect(statuses.filter(s => s === 200)).toHaveLength(1)
    expect(resolve).toHaveBeenCalledOnce()
  })

  it.each(['GET', 'HEAD'])('空 %s 请求与 204 响应均认证', async (method) => {
    const handle = kit.createHandle({
      transport: {
        crypto,
        keyStore: crypto.transport.createKeyStore({ cache }),
        serverKeyRing,
      },
    })
    const resolve = vi.fn(() => new Response(null, { status: 204 }))
    const client = crypto.transport.createClient({
      keyExchangeUrl: 'http://localhost/api/v1/_hai/key-exchange',
      fetch: (input, init) => dispatch(handle, new Request(input, init), resolve),
    })
    const response = await client.encryptedFetch('http://localhost/api/empty', { method })
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(resolve).toHaveBeenCalledOnce()
  })
})

// 每个用例借用独立的 cache.memory 状态，模拟进程内测试环境。
beforeEach(async () => {
  const cacheTransportReady = await cache.init({ type: 'memory' })
  expect(cacheTransportReady.success).toBe(true)
})
afterEach(async () => {
  await cache.close()
})
