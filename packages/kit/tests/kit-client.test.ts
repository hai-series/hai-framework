import type { TransportEncryptionManager } from '@h-ai/crypto'
import { cache } from '@h-ai/cache'
import { crypto } from '@h-ai/crypto'
import { kit } from '@h-ai/kit'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const KEY_EXCHANGE_URL = crypto.transport.protocol.DEFAULT_KEY_EXCHANGE_PATH

let fetchSpy: ReturnType<typeof vi.fn>

beforeAll(async () => {
  await crypto.init()
})

beforeEach(() => {
  fetchSpy = vi.fn().mockResolvedValue(new Response('OK', { status: 200 }))
  vi.stubGlobal('fetch', fetchSpy)
})

afterEach(() => {
  kit.auth.clearBrowserToken()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  clearDocumentCookie()
  clearBrowserTransportFetchState()
})

afterAll(async () => {
  await crypto.close()
})

function setDocumentCookie(cookie: string) {
  Object.defineProperty(globalThis, 'document', {
    value: { cookie },
    writable: true,
    configurable: true,
  })
}

function clearDocumentCookie() {
  // @ts-expect-error 清理测试用 document mock
  delete globalThis.document
}

function clearBrowserTransportFetchState() {
  const fetchState = globalThis as typeof globalThis & {
    __haiKitOriginalFetch?: typeof fetch
    __haiKitTransportFetchInstalled?: boolean
  }

  delete fetchState.__haiKitOriginalFetch
  delete fetchState.__haiKitTransportFetchInstalled
}

function expectManager(result: ReturnType<typeof crypto.transport.createServer>): TransportEncryptionManager {
  expect(result.success).toBe(true)
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

function toRequest(input: RequestInfo | URL, init?: RequestInit): Request {
  if (input instanceof Request)
    return input
  return new Request(new URL(input.toString(), 'http://localhost'), init)
}

function createTransportFetch(options: { encryptedResponseBody?: string, maxPlaintextBytes?: number } = {}) {
  const key = crypto.asymmetric.generateKeyPair()
  if (!key.success)
    throw new Error(key.error.message)
  const manager = expectManager(crypto.transport.createServer({
    keyStore: crypto.transport.createKeyStore({ cache }),
    serverKeyRing: {
      activeKeyId: 'test-v1',
      keys: { 'test-v1': key.data },
    },
    maxPlaintextBytes: options.maxPlaintextBytes,
  }))
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = toRequest(input, init)
    const url = new URL(request.url)

    if (url.pathname === KEY_EXCHANGE_URL || url.pathname === '/my/exchange') {
      const body = await request.json() as { clientPublicKey: string }
      const clientId = await manager.registerClientKey(body.clientPublicKey)
      return new Response(JSON.stringify({
        serverPublicKey: manager.getServerPublicKey(),
        serverKeyId: manager.getServerKeyId(),
        clientId,
        maxPlaintextBytes: manager.bodyLimits.plaintextBytes,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (!request.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER))
      return new Response('OK')
    const verified = await crypto.transport.authenticateRequest(manager, request)
    if (!verified.success)
      throw new Error(verified.error.message)
    const clientId = request.headers.get(crypto.transport.protocol.CLIENT_ID_HEADER)
    expect(clientId).toBeTruthy()
    const enc = await manager.encryptResponse(verified.data.context, options.encryptedResponseBody ?? 'OK', 200)
    expect(enc.success).toBe(true)
    if (!enc.success)
      throw new Error(enc.error.message)
    return new Response(JSON.stringify(enc.data), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        [crypto.transport.protocol.ENCRYPTED_HEADER]: crypto.transport.protocol.ENCRYPTED_HEADER_VALUE,
      },
    })
  })
}

function stubBrowserFetch(fetchImpl: typeof fetch) {
  vi.stubGlobal('fetch', fetchImpl)
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost' },
    fetch: fetchImpl,
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
  })
}

describe('createKitClient - 仅 CSRF', () => {
  it('get 请求不附加 CSRF Token', async () => {
    const { apiFetch } = kit.client.create()

    await apiFetch('/api/users')

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.has('X-CSRF-Token')).toBe(false)
  })

  it('post 请求自动附加 CSRF Token', async () => {
    setDocumentCookie('hai_csrf=abc123')

    const { apiFetch } = kit.client.create()

    await apiFetch('/api/users', { method: 'POST', body: '{}' })

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.get('X-CSRF-Token')).toBe('abc123')
  })

  it('request POST 保留正文与请求头，并继承写方法附加 CSRF', async () => {
    setDocumentCookie('hai_csrf=request-token')
    const request = new Request('http://localhost/api/feedback/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-ID': 'logical-request-1' },
      body: '{"description":"request input"}',
    })
    const { apiFetch } = kit.client.create()
    await apiFetch(request)

    const [input, init] = fetchSpy.mock.calls[0]!
    expect(input).toBe(request)
    expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('request-token')
    expect(new Headers(init.headers).get('X-Request-ID')).toBe('logical-request-1')
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json')
    expect(request.bodyUsed).toBe(false)
    expect(await new Request(input, init).text()).toBe('{"description":"request input"}')
  })

  it('delete 请求自动附加 CSRF Token', async () => {
    setDocumentCookie('hai_csrf=token456')

    const { apiFetch } = kit.client.create()

    await apiFetch('/api/users/1', { method: 'DELETE' })

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.get('X-CSRF-Token')).toBe('token456')
  })

  it('无 CSRF Cookie 时不设置 Header', async () => {
    const { apiFetch } = kit.client.create()

    await apiFetch('/api/users', { method: 'POST', body: '{}' })

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.has('X-CSRF-Token')).toBe(false)
  })

  it('自定义 CSRF Cookie/Header 名称', async () => {
    setDocumentCookie('my_csrf=custom_token')

    const { apiFetch } = kit.client.create({
      csrfCookieName: 'my_csrf',
      csrfHeaderName: 'X-My-CSRF',
    })

    await apiFetch('/api/data', { method: 'PUT', body: '{}' })

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.get('X-My-CSRF')).toBe('custom_token')
  })

  it('ready 在无 transport 时始终为 true', () => {
    const client = kit.client.create()
    expect(client.ready).toBe(true)
  })
})

describe('createKitClient - 传输加密', () => {
  it('init 触发统一密钥交换', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    expect(client.ready).toBe(false)

    await client.init()

    expect(client.ready).toBe(true)
    expect(fetchSpy).toHaveBeenCalledWith(KEY_EXCHANGE_URL, expect.objectContaining({ method: 'POST' }))
  })

  it('拒绝旧的交换 URL 字段及非 pathname 值', () => {
    const oldClient = {
      transport: { crypto, keyExchangeUrl: '/legacy/key-exchange' },
    }
    expect(() => kit.client.create(oldClient)).toThrow('Use transport.keyExchangePath')
    expect(() => kit.client.create({
      transport: { crypto, keyExchangePath: '/handshake?mode=demo' },
    })).toThrow('canonical absolute request path')
  })

  it('自定义密钥交换端点', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto, keyExchangePath: '/my/exchange' },
    })

    await client.init()

    expect(fetchSpy).toHaveBeenCalledWith('/my/exchange', expect.anything())
  })

  it('写请求自动加密 body 并附加协议头', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    await client.apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alice' }),
    })

    const [url, init] = fetchSpy.mock.calls[1]!
    expect(new URL(String(url), 'http://localhost').pathname).toBe('/api/data')
    const headers = new Headers(init.headers)
    expect(headers.get(crypto.transport.protocol.CLIENT_ID_HEADER)).toBeTruthy()
    expect(headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe(crypto.transport.protocol.ENCRYPTED_HEADER_VALUE)

    const payload = JSON.parse(init.body as string) as Record<string, unknown>
    expect(payload.encryptedKey).toBeTruthy()
    expect(payload.ciphertext).toBeTruthy()
    expect(payload.iv).toBeTruthy()
  })

  it('挂载目录的 transport 客户端保护前缀 API，不依赖协商端点所在目录', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto, basePath: '/yyy', keyExchangePath: '/my/exchange' },
    })
    try {
      expect(await (await client.apiFetch('/yyy/api/private')).text()).toBe('OK')
      const request = fetchSpy.mock.calls.map(call => toRequest(call[0], call[1])).find(request => new URL(request.url).pathname === '/yyy/api/private')
      expect(request?.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
      expect(request?.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(true)
    }
    finally { client.destroy() }
  })

  it('formData 写请求跳过传输加密并保留原始请求体', async () => {
    const formData = new FormData()
    formData.append('file', new Blob(['avatar'], { type: 'image/png' }), 'avatar.png')

    const client = kit.client.create({
      transport: { crypto },
    })

    await client.apiFetch('/api/upload', {
      method: 'POST',
      body: formData,
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]!
    expect(String(url)).toBe('http://localhost/api/upload')
    expect(init.mode).toBe('same-origin')
    expect(init.body).toBe(formData)

    const headers = new Headers(init.headers)
    expect(headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
    expect(headers.has('Content-Type')).toBe(false)
  })

  it('request JSON 正文加密，保留继承的写方法与 CSRF', async () => {
    setDocumentCookie('hai_csrf=request-token')
    const request = new Request('http://localhost/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Alice"}',
    })
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })
    expect((await client.apiFetch(request)).ok).toBe(true)

    const encrypted = toRequest(fetchSpy.mock.calls[1]![0], fetchSpy.mock.calls[1]![1])
    expect(encrypted.method).toBe('POST')
    expect(encrypted.headers.get('X-CSRF-Token')).toBe('request-token')
    expect(encrypted.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
  })

  it('request multipart 正文透传且保留 CSRF，不触发密钥交换', async () => {
    setDocumentCookie('hai_csrf=upload-token')
    const formData = new FormData()
    formData.append('file', new Blob(['avatar'], { type: 'image/png' }), 'avatar.png')
    const request = new Request('http://localhost/api/upload', { method: 'POST', body: formData })
    const client = kit.client.create({
      transport: { crypto },
    })
    await client.apiFetch(request)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [input, init] = fetchSpy.mock.calls[0]!
    expect(input).toBe(request)
    expect(request.bodyUsed).toBe(false)
    const actual = new Request(input, init)
    expect(actual.headers.get('X-CSRF-Token')).toBe('upload-token')
    expect(actual.headers.get('Content-Type')).toContain('multipart/form-data; boundary=')
    expect((await actual.formData()).get('file')).toBeInstanceOf(File)
  })

  it('excludePaths 命中时跳过 transport', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: {
        crypto,
        excludePaths: ['/api/public'],
      },
    })

    await client.apiFetch('/api/public/health')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0]!
    expect(String(url)).toBe('http://localhost/api/public/health')
    expect(init.mode).toBe('same-origin')

    const headers = new Headers(init.headers)
    expect(headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
    expect(headers.has(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe(false)
  })

  it('加密响应自动解密', async () => {
    const originalData = JSON.stringify({
      users: ['Alice', 'Bob'],
    })
    fetchSpy = createTransportFetch({ encryptedResponseBody: originalData })
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    const response = await client.apiFetch('/api/users')

    expect(response.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBeNull()
    expect(await response.text()).toBe(originalData)
  })

  it('destroy 重置所有状态', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    await client.init()
    expect(client.ready).toBe(true)

    client.destroy()
    expect(client.ready).toBe(false)
  })

  it('lazy init：首次写请求自动触发密钥交换', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    await client.apiFetch('/api/users', { method: 'POST', body: '{"name":"test"}' })

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0]![0]).toBe(KEY_EXCHANGE_URL)
    expect(new URL(String(fetchSpy.mock.calls[1]![0]), 'http://localhost').pathname).toBe('/api/users')
  })

  it('并发请求共用同一次密钥交换', async () => {
    fetchSpy = createTransportFetch()
    vi.stubGlobal('fetch', fetchSpy)
    const client = kit.client.create({
      transport: { crypto },
    })

    await Promise.all([
      client.apiFetch('/api/a', { method: 'POST', body: '{}' }),
      client.apiFetch('/api/b', { method: 'POST', body: '{}' }),
    ])

    const keyExchangeCount = fetchSpy.mock.calls.filter(
      (c: unknown[]) => c[0] === KEY_EXCHANGE_URL,
    ).length
    expect(keyExchangeCount).toBe(1)
  })
})

describe('createKitClient - auth', () => {
  it('auth: true 只读取默认内存 Token，不读取 localStorage', async () => {
    const getItem = vi.fn(() => 'local_token_should_not_be_used')
    vi.stubGlobal('window', {
      localStorage: {
        getItem,
        setItem: () => {},
        removeItem: () => {},
      },
    })
    kit.auth.setBrowserToken('memory_token_123')

    const { apiFetch } = kit.client.create({ auth: true })
    await apiFetch('/api/users')

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBe('Bearer memory_token_123')
    // 浏览器认证不得触碰 localStorage；自定义 store 也必须使用内存或平台安全存储。
    expect(getItem).not.toHaveBeenCalled()
  })

  it('auth: true 但默认内存中无 token 时不注入', async () => {
    const { apiFetch } = kit.client.create({ auth: true })
    await apiFetch('/api/users')

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.has('Authorization')).toBe(false)
  })

  it('auth: false / 未配置时不注入', async () => {
    const { apiFetch } = kit.client.create()
    await apiFetch('/api/users')

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.has('Authorization')).toBe(false)
  })

  it('自定义 BrowserTokenStore', async () => {
    const customStore = {
      get: () => 'custom_token',
      set: vi.fn(),
      clear: vi.fn(),
    }

    const { apiFetch } = kit.client.create({ auth: customStore })
    await apiFetch('/api/users')

    const [, init] = fetchSpy.mock.calls[0]!
    const headers = new Headers(init.headers)
    expect(headers.get('Authorization')).toBe('Bearer custom_token')
  })

  it('只为同源请求添加 Kit 凭据并限制重定向范围', async () => {
    vi.stubGlobal('window', {
      location: new URL('https://app.example.test/workspace/'),
    })
    setDocumentCookie('hai_csrf=local-csrf')
    kit.auth.setBrowserToken('local-access-token')
    const client = kit.client.create({ auth: true })

    await client.apiFetch('settings', { method: 'POST' })
    await client.apiFetch(new URL('https://service.example.test/settings'), { method: 'POST' })
    await client.apiFetch(new Request('https://service.example.test/settings', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer service-token', 'X-CSRF-Token': 'service-csrf' },
    }))

    const [sameOriginUrl, sameOrigin] = fetchSpy.mock.calls[0]! as [URL, RequestInit]
    expect(sameOriginUrl.href).toBe('https://app.example.test/workspace/settings')
    expect(new Headers(sameOrigin.headers).get('Authorization')).toBe('Bearer local-access-token')
    expect(new Headers(sameOrigin.headers).get('X-CSRF-Token')).toBe('local-csrf')
    expect(sameOrigin.mode).toBe('same-origin')

    const crossOrigin = fetchSpy.mock.calls[1]![1] as RequestInit
    expect(new Headers(crossOrigin.headers).has('Authorization')).toBe(false)
    expect(new Headers(crossOrigin.headers).has('X-CSRF-Token')).toBe(false)
    expect(crossOrigin.mode).toBeUndefined()

    const explicit = new Headers(fetchSpy.mock.calls[2]![1].headers)
    expect(explicit.get('Authorization')).toBe('Bearer service-token')
    expect(explicit.get('X-CSRF-Token')).toBe('service-csrf')
  })

  it('文档基址解析到其他来源时不自动填充凭据', async () => {
    vi.stubGlobal('window', {
      location: new URL('https://app.example.test/workspace/'),
    })
    vi.stubGlobal('document', { baseURI: 'https://service.example.test/default/', cookie: 'hai_csrf=local-csrf' })
    const auth = {
      get: vi.fn(() => 'local-access-token'),
      set: vi.fn(),
      clear: vi.fn(),
    }
    const client = kit.client.create({ auth })

    await client.apiFetch('settings', { method: 'POST' })

    const [input, init] = fetchSpy.mock.calls[0]!
    expect(input).toBe('settings')
    expect(new Headers(init.headers).has('Authorization')).toBe(false)
    expect(new Headers(init.headers).has('X-CSRF-Token')).toBe(false)
    expect(auth.get).not.toHaveBeenCalled()
  })
})

describe('installBrowserTransportFetch', () => {
  it('公开浏览器安装器跟随运行时握手容量，不被构建时的旧容量限制', async () => {
    const payload = JSON.stringify({
      text: '合法内容'.repeat(90_000),
    })
    fetchSpy = createTransportFetch({ encryptedResponseBody: payload, maxPlaintextBytes: 2 * 1024 * 1024 })
    stubBrowserFetch(fetchSpy)
    kit.client.installBrowserTransport({
      transport: { keyExchangePath: KEY_EXCHANGE_URL, excludePaths: [], maxPlaintextBytes: 1024 },
    }, { crypto })
    const response = await fetch('http://localhost/api/data')
    expect(await response.text()).toBe(payload)
  })

  it('自动保护 SvelteKit __data.json 请求', async () => {
    const originalPayload = JSON.stringify({ type: 'data', nodes: [] })
    fetchSpy = createTransportFetch({ encryptedResponseBody: originalPayload })
    stubBrowserFetch(fetchSpy)

    kit.client.installBrowserTransportFetch({ crypto, keyExchangePath: KEY_EXCHANGE_URL })

    const response = await fetch('http://localhost/admin/iam/roles/__data.json?x-sveltekit-invalidated=011')

    expect(fetchSpy).toHaveBeenCalledTimes(2)
    const dataRequest = toRequest(fetchSpy.mock.calls[1]![0], fetchSpy.mock.calls[1]![1])
    expect(dataRequest.headers.get(crypto.transport.protocol.CLIENT_ID_HEADER)).toBeTruthy()
    expect(dataRequest.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
    expect(dataRequest.headers.has(crypto.transport.protocol.ENVELOPE_HEADER)).toBe(true)
    expect(response.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBeNull()
    expect(await response.text()).toBe(originalPayload)
  })

  it('挂载目录的 transport 全局 fetch 真实加密 API，保留排除路径和相邻目录', async () => {
    fetchSpy = createTransportFetch()
    stubBrowserFetch(fetchSpy)
    kit.client.installBrowserTransport({
      transport: {
        keyExchangePath: '/my/exchange',
        excludePaths: ['/yyy/api/public'],
      },
    }, { crypto, basePath: '/yyy' })
    for (const pathname of ['/yyy/api/private', '/yyy/api/public/ping', '/yyy-other/api/private'])
      expect(await (await fetch(`http://localhost${pathname}`)).text()).toBe('OK')
    const requests = fetchSpy.mock.calls.map(call => toRequest(call[0], call[1]))
    expect(requests.find(request => new URL(request.url).pathname === '/yyy/api/private')?.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
    for (const pathname of ['/yyy/api/public/ping', '/yyy-other/api/private'])
      expect(requests.find(request => new URL(request.url).pathname === pathname)?.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
  })

  it.each(['全局 fetch', '独立客户端'])('%s 使用挂载后的完整契约前缀加密报告', async (clientKind) => {
    fetchSpy = createTransportFetch()
    stubBrowserFetch(fetchSpy)
    vi.stubGlobal('document', { baseURI: 'http://localhost/console/' })
    const publicConfig = { keyExchangePath: '/my/exchange', excludePaths: [] } as const
    const host = { crypto, basePath: '/console', contractApiPrefix: '/console/reports' } as const
    const makeFetch = () => {
      if (clientKind === '独立客户端') {
        return kit.client.create({
          transport: {
            ...publicConfig,
            ...host,
          },
        }).apiFetch
      }
      kit.client.installBrowserTransport({ transport: publicConfig }, host)
      return fetch
    }
    const get = makeFetch()
    for (const path of ['reports', 'reports/daily', 'reports-history'])
      expect(await (await get(path)).text()).toBe('OK')

    const requests = fetchSpy.mock.calls.map(call => toRequest(call[0], call[1]))
    for (const pathname of ['/console/reports', '/console/reports/daily'])
      expect(requests.find(request => new URL(request.url).pathname === pathname)?.headers.get(crypto.transport.protocol.ENCRYPTED_HEADER)).toBe('true')
    expect(requests.at(-1)?.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
  })

  it('普通页面文档请求保持明文透传', async () => {
    fetchSpy = vi.fn().mockResolvedValue(new Response('<html>ok</html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }))
    stubBrowserFetch(fetchSpy)

    kit.client.installBrowserTransportFetch({ crypto, keyExchangePath: KEY_EXCHANGE_URL })

    const response = await fetch('http://localhost/admin/iam/roles')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const request = toRequest(fetchSpy.mock.calls[0]![0], fetchSpy.mock.calls[0]![1])
    expect(request.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
    expect(await response.text()).toBe('<html>ok</html>')
  })

  it.each([
    { excludePaths: [] },
    {
      excludePaths: ['/api/auth/profile/avatar'],
    },
  ])('可重试上传经过浏览器全局包装后正文仍可读取 %j', async ({ excludePaths }) => {
    const url = 'http://localhost/api/auth/profile/avatar'
    const body = new FormData()
    body.set('file', new Blob(['avatar'], { type: 'image/png' }), 'avatar.png')
    setDocumentCookie('hai_csrf=upload-csrf')
    const send = vi.fn<typeof fetch>(async (input, init) => {
      const request = new Request(input, init)
      expect(request.headers.get('X-CSRF-Token')).toBe('upload-csrf')
      const file = (await request.formData()).get('file')
      expect(file).toBeInstanceOf(Blob)
      expect(file instanceof Blob && await file.text()).toBe('avatar')
      return new Response('ok')
    })
    stubBrowserFetch(send)
    kit.client.installBrowserTransportFetch({ crypto, excludePaths })
    const client = kit.client.create({
      recoverSession: async () => false,
    })
    expect((await client.apiFetch(url, { method: 'POST', body })).ok).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('multipart 上传请求保持原样透传', async () => {
    const formData = new FormData()
    formData.append('file', new Blob(['avatar'], { type: 'image/png' }), 'avatar.png')
    stubBrowserFetch(fetchSpy)

    kit.client.installBrowserTransportFetch({ crypto, keyExchangePath: KEY_EXCHANGE_URL })

    await fetch('http://localhost/api/auth/profile/avatar', {
      method: 'POST',
      body: formData,
    })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const request = toRequest(fetchSpy.mock.calls[0]![0], fetchSpy.mock.calls[0]![1])
    expect(request.headers.has(crypto.transport.protocol.CLIENT_ID_HEADER)).toBe(false)
    expect(request.headers.get('Content-Type')).toContain('multipart/form-data')
  })

  it('重复安装不会叠加多层 fetch 包装', async () => {
    fetchSpy = createTransportFetch()
    stubBrowserFetch(fetchSpy)

    kit.client.installBrowserTransportFetch({ crypto, keyExchangePath: KEY_EXCHANGE_URL })
    kit.client.installBrowserTransportFetch({ crypto, keyExchangePath: KEY_EXCHANGE_URL })

    await fetch('http://localhost/api/users')

    const keyExchangeCount = fetchSpy.mock.calls.filter(
      call => toRequest(call[0], call[1]).url.endsWith(KEY_EXCHANGE_URL),
    ).length
    expect(keyExchangeCount).toBe(1)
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
