import type { TransportMessageContext } from '@h-ai/crypto'
import { apiContract } from '@h-ai/api-contract'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { crypto, HaiCryptoError, TransportTimeError } from '@h-ai/crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { apiClient, HaiApiClientError } from '../src/index.js'

const testContract = {
  echo: apiContract
    .route({ method: 'POST', path: '/echo' })
    .input(z.object({
      msg: z.string(),
    }))
    .output(apiContract.haiResultSchema(z.object({
      echoed: z.unknown(),
    }))),
}

const protectedContract = {
  protected: apiContract
    .route({ method: 'GET', path: '/protected' })
    .output(apiContract.haiResultSchema(z.object({
      ok: z.boolean(),
    }))),
}

/**
 * 模拟一个对端 serv：处理 key-exchange + 解密 echo 请求 + 加密响应。
 * 直接用 crypto.transport.createServer 复用真实加解密路径。
 */
function makeServerFetch(
  clockOffset = 0,
  keyExchangePath: `/${string}` = crypto.transport.protocol.DEFAULT_KEY_EXCHANGE_PATH,
): typeof fetch {
  const key = crypto.asymmetric.generateKeyPair()
  if (!key.success)
    throw new Error(key.error.message)
  const mgrResult = crypto.transport.createServer({
    keyStore: crypto.transport.createKeyStore({ cache }),
    serverKeyRing: {
      activeKeyId: 'test-v1',
      keys: { 'test-v1': key.data },
    },
  })
  if (!mgrResult.success)
    throw new Error('createServer failed')
  const mgr = mgrResult.data

  return (async (input, init) => {
    const req = input instanceof Request
      ? input
      : new Request(typeof input === 'string'
          ? input
          : input.toString(), init)
    const url = new URL(req.url)

    if (url.pathname === keyExchangePath) {
      const body = await req.json() as { clientPublicKey: string }
      const clientId = await mgr.registerClientKey(body.clientPublicKey)
      return new Response(JSON.stringify({
        serverPublicKey: mgr.getServerPublicKey(),
        serverKeyId: mgr.getServerKeyId(),
        maxPlaintextBytes: mgr.bodyLimits.plaintextBytes,
        clientId,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // 解密 → 业务回显 → 加密
    const clientId = req.headers.get('X-Client-Id')
    expect(clientId).toBeTruthy()
    const clock = clockOffset
      ? vi.spyOn(Date, 'now').mockReturnValue(Date.now() + clockOffset)
      : undefined
    const verified = await crypto.transport.authenticateRequest(mgr, req).finally(() => clock?.mockRestore())
    if (!verified.success) {
      const time = verified.error.cause
      if (time instanceof TransportTimeError && time.context) {
        return core.context.run({ requestId: 'clock-api' }, () => crypto.transport.createErrorResponse(time, { manager: mgr, context: time.context! }))
      }
      throw new Error(verified.error.message)
    }
    const input2 = JSON.parse(verified.data.plaintext) as { msg: string }
    const respPlain = JSON.stringify({
      success: true,
      data: { echoed: input2 },
    })
    const enc = await mgr.encryptResponse(verified.data.context, respPlain, 200)
    if (!enc.success)
      throw new Error(enc.error.message)
    return new Response(JSON.stringify(enc.data), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'X-Encrypted': 'true' },
    })
  }) as typeof fetch
}

function makeRefreshServerFetch(domainUnauthorized = false): { fetch: typeof fetch, calls: string[] } {
  const key = crypto.asymmetric.generateKeyPair()
  if (!key.success)
    throw new Error(key.error.message)
  const mgrResult = crypto.transport.createServer({
    keyStore: {
      ...crypto.transport.createKeyStore({ cache }),
      clientKeyTtlSeconds: 60,
    },
    serverKeyRing: {
      activeKeyId: 'test-v1',
      keys: { 'test-v1': key.data },
    },
  })
  if (!mgrResult.success)
    throw new Error('createServer failed')
  const mgr = mgrResult.data
  const calls: string[] = []

  async function encryptedJson(context: TransportMessageContext, body: unknown, status = 200): Promise<Response> {
    const enc = await mgr.encryptResponse(context, JSON.stringify(body), status)
    if (!enc.success)
      throw new Error(enc.error.message)
    return new Response(JSON.stringify(enc.data), {
      status,
      headers: {
        'Content-Type': 'application/json',
        [crypto.transport.protocol.ENCRYPTED_HEADER]: crypto.transport.protocol.ENCRYPTED_HEADER_VALUE,
      },
    })
  }

  const fetchImpl = (async (input, init) => {
    const req = input instanceof Request
      ? input
      : new Request(typeof input === 'string'
          ? input
          : input.toString(), init)
    const url = new URL(req.url)
    calls.push(`${req.method} ${url.pathname} auth=${req.headers.get('authorization') ?? ''} client=${req.headers.get(crypto.transport.protocol.CLIENT_ID_HEADER) ?? ''} credentials=${req.credentials}`)

    if (url.pathname === '/api/v1/_hai/key-exchange') {
      const body = await req.json() as { clientPublicKey: string }
      const clientId = await mgr.registerClientKey(body.clientPublicKey)
      return new Response(JSON.stringify({
        serverPublicKey: mgr.getServerPublicKey(),
        serverKeyId: mgr.getServerKeyId(),
        maxPlaintextBytes: mgr.bodyLimits.plaintextBytes,
        clientId,
        clientKeyTtlSeconds: mgr.clientKeyTtlSeconds,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    const clientId = req.headers.get(crypto.transport.protocol.CLIENT_ID_HEADER)
    if (!clientId)
      return new Response(JSON.stringify({ error: 'missing transport client' }), { status: 400 })

    const verified = await crypto.transport.authenticateRequest(mgr, req)
    if (!verified.success)
      throw new Error(verified.error.message)
    if (url.pathname === '/api/v1/auth/refresh') {
      expect(verified.data.plaintext).toBe('')
      expect(req.credentials).toBe('include')
      return encryptedJson(verified.data.context, {
        success: true,
        data: {
          tokens: {
            accessToken: 'new-access',
            expiresIn: 3600,
            tokenType: 'Bearer',
          },
        },
      })
    }

    if (url.pathname === '/api/v1/protected') {
      const authorization = req.headers.get('authorization')
      if (authorization === 'Bearer old-access') {
        if (domainUnauthorized) {
          return encryptedJson(verified.data.context, {
            success: false,
            error: { code: 'hai:serv:401', message: 'Expired', httpStatus: 401 },
          })
        }
        return encryptedJson(verified.data.context, {
          success: false,
          error: { message: 'expired' },
        }, 401)
      }
      expect(authorization).toBe('Bearer new-access')
      return encryptedJson(verified.data.context, {
        success: true,
        data: { ok: true },
      })
    }

    return new Response(null, { status: 404 })
  }) as typeof fetch
  return { fetch: fetchImpl, calls }
}

describe('api-client transport', () => {
  it.each([600_000, -600_000])('服务端时钟偏差 %s 经真实加密链路映射为校时提示，业务不执行', async (offset) => {
    const client = apiClient.create(testContract)
    const fetch = vi.fn(makeServerFetch(offset))
    expect((await client.init({
      baseUrl: 'https://test.local/api/v1',
      fetch,
      transport: { crypto },
    })).success).toBe(true)
    try {
      const result = await client.echo({ msg: 'pending business request' })
      expect(result).toMatchObject({
        success: false,
        error: {
          code: HaiApiClientError.VALIDATION_FAILED.code,
          traceId: expect.stringMatching(/^[0-9a-f]{32}$/),
          cause: {
            transportCode: HaiCryptoError.TRANSPORT_TIME_INVALID.code,
            serverTime: expect.any(Number),
          },
        },
      })
      if (!result.success) {
        const { cause } = result.error
        if (!cause || typeof cause !== 'object' || !('serverTime' in cause) || typeof cause.serverTime !== 'number')
          throw new Error('Expected server time in the transport error')
        const timestamp = new Date(cause.serverTime).toISOString()
        expect(result.error.message).toContain(`${timestamp.slice(0, 10)} ${timestamp.slice(11, 19)} UTC`)
      }
      expect(fetch.mock.calls.filter(([request]) => new URL(request instanceof Request
        ? request.url
        : String(request)).pathname.endsWith('/echo'))).toHaveLength(1)
    }
    finally { await client.close() }
  })

  it('客户端容量超限映射为稳定 HaiResult 错误，保留字节诊断', async () => {
    const client = apiClient.create(testContract)
    expect((await client.init({
      baseUrl: 'https://test.local/api/v1',
      fetch: makeServerFetch(),
      transport: { crypto, maxPlaintextBytes: 1024 },
    })).success).toBe(true)
    try {
      const result = await client.echo({
        msg: 'a'.repeat(1024),
      })
      expect(result).toMatchObject({
        success: false,
        error: {
          code: HaiApiClientError.PAYLOAD_TOO_LARGE.code,
          httpStatus: 413,
          cause: { direction: 'request', limitBytes: 1024 },
        },
      })
    }
    finally { await client.close() }
  })
  beforeAll(async () => {
    await crypto.init()
  })
  afterAll(async () => {
    await crypto.close()
  })

  it('encrypts request and decrypts response transparently with a same-origin API path', async () => {
    const client = apiClient.create(testContract)
    vi.stubGlobal('location', new URL('http://api.test/workspace'))
    try {
      const init = await client.init({
        baseUrl: '/api/v1',
        fetch: makeServerFetch(),
        transport: { crypto },
      })
      expect(init.success).toBe(true)
      const result = await client.echo({ msg: 'hi' })
      expect(result.success).toBe(true)
      if (result.success)
        expect((result.data.echoed as { msg: string }).msg).toBe('hi')
    }
    finally {
      await client.close()
      vi.unstubAllGlobals()
    }
  })

  it.each([undefined, '/gateway/key-exchange'] as const)('uses the exact exchange path independently of the business prefix: %s', async (keyExchangePath) => {
    const client = apiClient.create(testContract)
    const expectedExchangePath = keyExchangePath ?? crypto.transport.protocol.DEFAULT_KEY_EXCHANGE_PATH
    const fetch = vi.fn(makeServerFetch(0, expectedExchangePath))
    try {
      const initialized = await client.init({
        baseUrl: 'https://api.test/business/v2/',
        fetch,
        transport: { crypto, keyExchangePath },
      })
      expect(initialized.success).toBe(true)
      expect(await client.echo({ msg: 'hello' })).toEqual({
        success: true,
        data: {
          echoed: { msg: 'hello' },
        },
      })
      const paths = fetch.mock.calls.map(([input]) => new URL(input instanceof Request
        ? input.url
        : String(input)).pathname)
      expect(paths).toEqual([expectedExchangePath, '/business/v2/echo'])
    }
    finally { await client.close() }
  })

  it('rejects a noncanonical key exchange path before sending a request', async () => {
    const client = apiClient.create(testContract)
    const fetch = vi.fn(async () => new Response())
    try {
      const result = await client.init({
        baseUrl: 'https://api.test/business/v2',
        fetch,
        transport: { crypto, keyExchangePath: '/gateway/key-exchange?version=2' },
      })
      expect(result).toMatchObject({
        success: false,
        error: { code: HaiApiClientError.CONFIG_ERROR.code },
      })
      expect(client.isInitialized).toBe(false)
      expect(fetch).not.toHaveBeenCalled()
    }
    finally { await client.close() }
  })

  it.each([false, true])('renews transport before refreshing a session after idle, domain unauthorized=%s', async (domainUnauthorized) => {
    const client = apiClient.create(protectedContract)
    const server = makeRefreshServerFetch(domainUnauthorized)
    let refreshed = false
    let refreshFailed = false
    const init = await client.init({
      baseUrl: 'http://api.test/api/v1',
      fetch: server.fetch,
      auth: {
        onTokenRefreshed: () => { refreshed = true },
        onRefreshFailed: () => { refreshFailed = true },
      },
      transport: { crypto },
    })
    expect(init.success).toBe(true)

    const clock = vi.spyOn(Date, 'now')
    try {
      await client.auth.setTokens({
        accessToken: 'new-access',
        refreshToken: 'server-managed-by-cookie',
        expiresIn: 3600,
        tokenType: 'Bearer',
      })
      expect(await client.protected()).toMatchObject({
        success: true,
        data: { ok: true },
      })
      clock.mockReturnValue(Date.now() + 61_000)
      await client.auth.setTokens({
        accessToken: 'old-access',
        refreshToken: 'server-managed-by-cookie',
        expiresIn: 1,
        tokenType: 'Bearer',
      })

      const result = await client.protected()

      expect(result).toMatchObject({
        success: true,
        data: { ok: true },
      })
      expect(refreshed).toBe(true)
      expect(refreshFailed).toBe(false)
      expect(server.calls.filter(call => call.includes('POST /api/v1/_hai/key-exchange'))).toHaveLength(2)
      expect(server.calls.some(call => call.includes('POST /api/v1/auth/refresh') && call.includes('client=c_') && call.includes('credentials=include'))).toBe(true)
      expect(server.calls.at(-1)).toContain('GET /api/v1/protected auth=Bearer new-access')
    }
    finally {
      clock.mockRestore()
      await client.close()
    }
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
