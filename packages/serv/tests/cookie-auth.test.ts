import { core, HaiCommonError } from '@h-ai/core'
import { Hono } from 'hono'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountRefreshCookieRoutes } from '../src/serv-cookie-auth.js'
import { serv } from '../src/serv-main.js'

const API_PREFIX = '/api/v1'
const COOKIE_NAME = 'hai_refresh_token'
const REFRESH_PATH = `${API_PREFIX}/auth/refresh`
// OTP 登录的实际路径（与 apiContract.iam 对齐）
const LOGIN_WITH_OTP_PATH = `${API_PREFIX}/auth/login/otp`

const MOCK_TOKENS = {
  accessToken: 'new-access-token',
  refreshToken: 'new-refresh-token',
  expiresIn: 3600,
  tokenType: 'Bearer',
}

describe('refresh HTTP error boundary', () => {
  it('后端暂时失败后允许使用原 Cookie 重试并轮换', async () => {
    const refresh = vi.fn()
      .mockResolvedValueOnce({
        success: false,
        error: { code: 'test:temporary', message: 'Temporary failure', httpStatus: 503 },
      })
      .mockResolvedValueOnce({ success: true, data: MOCK_TOKENS })
    const app = serv.createApp({
      contract: {},
      procedures: {},
      http: { access: false },
      refreshCookie: { onRefresh: refresh },
    })
    const request = () => app.request(REFRESH_PATH, {
      method: 'POST',
      headers: { cookie: `${COOKIE_NAME}=original-refresh` },
    })
    const failed = await request()
    expect(failed.status).toBe(503)
    expect(failed.headers.get('set-cookie')).toBeNull()
    const retried = await request()
    expect(retried.status).toBe(200)
    expect(retried.headers.get('set-cookie')).toContain(MOCK_TOKENS.refreshToken)
    expect(await retried.json()).toMatchObject({
      success: true,
      data: {
        tokens: { accessToken: MOCK_TOKENS.accessToken },
      },
    })
    expect(refresh).toHaveBeenNthCalledWith(1, 'original-refresh')
    expect(refresh).toHaveBeenNthCalledWith(2, 'original-refresh')
  })

  it('原生刷新失败同样隐藏内部异常详情', async () => {
    const app = serv.createApp({
      contract: {},
      procedures: {},
      http: { access: false },
      refreshCookie: {
        nativeTokenTransport: {
          isRequest: request => request.headers.get('origin') === 'capacitor://localhost',
        },
        onRefresh: async () => ({
          success: false,
          error: {
            code: 'test:backend',
            message: 'Private database failed',
            httpStatus: 503,
            cause: { password: 'fake-secret' },
          },
        }),
      },
    })
    const response = await app.request(REFRESH_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'origin': 'capacitor://localhost' },
      body: JSON.stringify({ refreshToken: 'native-refresh' }),
    })
    expect(response.status).toBe(503)
    expect(response.headers.get('set-cookie')).toBeNull()
    expect(await response.text()).not.toMatch(/Private database|fake-secret/)
  })

  it('原生刷新正文超出字节上限时取消读取，未调用认证回调', async () => {
    const refresh = vi.fn()
    const cancel = vi.fn()
    const app = serv.createApp({
      contract: {},
      procedures: {},
      refreshCookie: {
        nativeTokenTransport: {
          isRequest: () => true,
        },
        onRefresh: refresh,
      },
    })
    const chunk = new TextEncoder().encode(' '.repeat(8193))
    const body = new ReadableStream<Uint8Array>({
      pull: controller => controller.enqueue(chunk),
      cancel,
    })
    const request: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { 'traceparent': '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01', 'x-request-id': 'native-refresh-size', 'x-hai-locale': 'en-US' },
      body,
      duplex: 'half',
    }
    const response = await app.request(REFRESH_PATH, request)
    expect(response.status).toBe(413)
    expect(response.headers.get('x-trace-id')).toBe('0123456789abcdef0123456789abcdef')
    expect(await response.json()).toMatchObject({
      success: false,
      error: {
        code: HaiCommonError.VALIDATION_ERROR.code,
        httpStatus: 413,
        traceId: '0123456789abcdef0123456789abcdef',
        message: 'Refresh request body exceeds 16 KiB (traceId: 0123456789abcdef0123456789abcdef)',
      },
    })
    expect(cancel).toHaveBeenCalledOnce()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('原生刷新请求取消时停止等待正文，不调用认证回调', async () => {
    const refresh = vi.fn()
    const cancel = vi.fn()
    const app = serv.createApp({
      contract: {},
      procedures: {},
      refreshCookie: {
        nativeTokenTransport: {
          isRequest: () => true,
        },
        onRefresh: refresh,
      },
    })
    const reading = Promise.withResolvers<void>()
    const controller = new AbortController()
    const request: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        pull: () => reading.resolve(),
        cancel,
      }),
      signal: controller.signal,
      duplex: 'half',
    }
    const pending = app.request(REFRESH_PATH, request)
    await reading.promise
    controller.abort()
    const response = await pending
    expect(response.status).toBe(408)
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: HaiCommonError.TIMEOUT.code, httpStatus: 408 },
    })
    expect(cancel).toHaveBeenCalledOnce()
    expect(refresh).not.toHaveBeenCalled()
  })

  it.each([
    undefined,
    200,
    600,
    Number.NaN,
    500,
    503,
  ])('归一化失败 %s 并保留可重试 Cookie，不公开内部详情', async (httpStatus) => {
    const internal = {
      code: 'test:backend',
      message: 'Private database failed',
      httpStatus,
      cause: { password: 'fake-secret', sql: 'SELECT private' },
      ext: { connection: 'fake-credential' },
    }
    const app = serv.createApp({
      contract: {},
      procedures: {},
      http: { access: false },
      refreshCookie: {
        onRefresh: async () => ({ success: false, error: internal }),
      },
    })
    const response = await app.request(REFRESH_PATH, {
      method: 'POST',
      headers: { 'cookie': `${COOKIE_NAME}=valid-refresh`, 'traceparent': '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01', 'x-request-id': 'refresh-probe' },
    })
    expect(response.status).toBe(httpStatus === 503
      ? 503
      : 500)
    expect(response.headers.get('set-cookie')).toBeNull()
    const body = await response.json()
    expect(body).toMatchObject({
      success: false,
      error: { traceId: '0123456789abcdef0123456789abcdef', httpStatus: response.status },
    })
    expect(JSON.stringify(body)).not.toMatch(/Private database|fake-secret|SELECT private|fake-credential/)
  })

  it('上游抛错时返回安全 JSON 和关联日志，保留刷新凭据', async () => {
    const logged = vi.spyOn(core.logger, 'error').mockImplementation(() => {})
    try {
      const app = serv.createApp({
        contract: {},
        procedures: {},
        http: { access: false },
        refreshCookie: {
          onRefresh: async () => { throw new Error('Private backend exception') },
        },
      })
      const response = await app.request(REFRESH_PATH, {
        method: 'POST',
        headers: { 'cookie': `${COOKIE_NAME}=valid-refresh`, 'traceparent': '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01', 'x-request-id': 'refresh-throw' },
      })
      expect(response.status).toBe(500)
      expect(response.headers.get('set-cookie')).toBeNull()
      const body = await response.json()
      expect(body).toMatchObject({
        success: false,
        error: { traceId: '0123456789abcdef0123456789abcdef', httpStatus: 500 },
      })
      expect(JSON.stringify(body)).not.toContain('Private backend exception')
      expect(logged).toHaveBeenCalledWith('Refresh token request failed', expect.objectContaining({ traceId: '0123456789abcdef0123456789abcdef' }))
    }
    finally { logged.mockRestore() }
  })
})

afterEach(() => vi.unstubAllEnvs())

const MOCK_AUTH_RESULT = {
  tokens: MOCK_TOKENS,
  user: { id: 'user-1', identifier: 'alice' },
  roles: [],
  permissions: [],
}

/** 创建携带 cookie 认证路由的测试 app。使用 `iam` 风格配置（推荐用法）。 */
function createTestApp(
  refreshFn = vi.fn().mockResolvedValue({ success: true, data: MOCK_TOKENS }),
): { app: Hono, refreshFn: ReturnType<typeof vi.fn> } {
  const app = new Hono()

  const iam = {
    session: {
      verifyToken: vi.fn(),
      refresh: refreshFn,
    },
  }
  mountRefreshCookieRoutes(app, API_PREFIX, { secure: false }, iam)

  // 模拟 oRPC 处理器（在 cookie 路由之后注册，由 next() 触发）
  app.post(`${API_PREFIX}/auth/login`, c =>
    c.json({ success: true, data: MOCK_AUTH_RESULT }))
  app.post(LOGIN_WITH_OTP_PATH, c =>
    c.json({ success: true, data: MOCK_AUTH_RESULT }))
  app.post(`${API_PREFIX}/auth/register`, c =>
    c.json({ success: true, data: MOCK_AUTH_RESULT }))
  app.post(`${API_PREFIX}/auth/logout`, c =>
    c.json({ success: true, data: null }))

  return { app, refreshFn }
}

/** 创建同时支持受信原生 body 传输的测试 app。 */
function createNativeTestApp(
  refreshFn = vi.fn().mockResolvedValue({ success: true, data: MOCK_TOKENS }),
): { app: Hono, refreshFn: ReturnType<typeof vi.fn> } {
  const app = new Hono()
  const iam = {
    session: {
      verifyToken: vi.fn(),
      refresh: refreshFn,
    },
  }
  mountRefreshCookieRoutes(app, API_PREFIX, {
    secure: false,
    nativeTokenTransport: {
      isRequest: request =>
        request.headers.get('x-client-platform') === 'capacitor'
        && request.headers.get('origin') === 'capacitor://localhost',
    },
  }, iam)
  app.post(`${API_PREFIX}/auth/login`, c =>
    c.json({ success: true, data: MOCK_AUTH_RESULT }))
  app.post(`${API_PREFIX}/auth/logout`, c =>
    c.json({ success: true, data: null }))
  return { app, refreshFn }
}

describe('mountRefreshCookieRoutes', () => {
  describe('login', () => {
    it('成功登录后，响应中包含 httpOnly refresh token cookie', async () => {
      const { app } = createTestApp()
      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie()
      const refreshCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(refreshCookie).toBeDefined()
      expect(refreshCookie).toContain(encodeURIComponent(MOCK_TOKENS.refreshToken))
      expect(refreshCookie).toContain(`Path=${REFRESH_PATH}`)
      expect(refreshCookie).toContain('HttpOnly')
      expect(refreshCookie).toContain('SameSite=Strict')
    })

    it('登录失败时（oRPC 返回 success:false），不设置 cookie', async () => {
      const app = new Hono()
      const iam = {
        session: {
          verifyToken: vi.fn(),
          refresh: vi.fn(),
        },
      }
      mountRefreshCookieRoutes(app, API_PREFIX, { secure: false }, iam)
      app.post(`${API_PREFIX}/auth/login`, c =>
        c.json({
          success: false,
          error: { code: 'INVALID_CREDENTIALS', message: 'Bad credentials' },
        }))

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'wrong' }),
      })

      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie()
      expect(cookies.filter(c => c.startsWith(COOKIE_NAME))).toHaveLength(0)
    })

    it('登录成功后，响应体擦除 refreshToken 并保留 accessToken', async () => {
      const { app } = createTestApp()
      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      const body = await res.json()
      expect(body.success).toBe(true)
      expect(body.data.tokens.accessToken).toBe(MOCK_TOKENS.accessToken)
      expect(body.data.tokens.refreshToken).toBeUndefined()
      expect(body.data.user.id).toBe('user-1')
    })
  })

  describe('register', () => {
    it('注册成功后，响应中包含 httpOnly refresh token cookie', async () => {
      const { app } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'bob', password: 'secret' }),
      })

      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie()
      expect(cookies.find(c => c.startsWith(COOKIE_NAME))).toBeDefined()
    })
  })

  describe('loginWithOtp', () => {
    it('oTP 登录成功后设置 cookie', async () => {
      const { app } = createTestApp()

      const res = await app.request(LOGIN_WITH_OTP_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', otp: '123456' }),
      })

      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie()
      expect(cookies.find(c => c.startsWith(COOKIE_NAME))).toBeDefined()
    })
  })

  describe('logout', () => {
    it('登出成功后，响应中包含清除 cookie 的指令（Max-Age=0）', async () => {
      const { app } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Cookie': `${COOKIE_NAME}=old-refresh-token` },
        body: JSON.stringify({ refreshToken: 'old-refresh-token' }),
      })

      expect(res.status).toBe(200)
      const cookies = res.headers.getSetCookie()
      const clearCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(clearCookie).toBeDefined()
      expect(clearCookie).toContain('Max-Age=0')
    })
  })

  describe('refresh', () => {
    it('携带有效 cookie 时，刷新成功并更新 cookie', async () => {
      const { app, refreshFn } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        headers: { Cookie: `${COOKIE_NAME}=old-refresh-token` },
      })

      expect(res.status).toBe(200)
      expect(refreshFn).toHaveBeenCalledWith('old-refresh-token')

      const body = await res.json()
      expect(body.success).toBe(true)
      expect(body.data.tokens.accessToken).toBe(MOCK_TOKENS.accessToken)
      expect(body.data.tokens.refreshToken).toBeUndefined()

      const cookies = res.headers.getSetCookie()
      const refreshCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(refreshCookie).toBeDefined()
      expect(refreshCookie).toContain(encodeURIComponent(MOCK_TOKENS.refreshToken))
    })

    it('未携带 cookie 时，返回 401', async () => {
      const { app } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        headers: { 'accept-language': 'zh-CN' },
      })

      expect(res.status).toBe(401)
      const body = await res.json()
      expect(body.success).toBe(false)
      expect(body.error.message).toBe('未登录或登录已失效')
    })

    it('迟到的认证拒绝保留先成功轮换的新 Cookie', async () => {
      const waiting = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const onRefresh = vi.fn()
        .mockImplementationOnce(async () => {
          waiting.resolve()
          await release.promise
          return core.err(HaiCommonError.UNAUTHORIZED, 'Refresh credential is invalid')
        })
        .mockResolvedValueOnce(core.ok(MOCK_TOKENS))
      const app = serv.createApp({
        contract: {},
        procedures: {},
        refreshCookie: { onRefresh },
      })
      const refresh = () => app.request(REFRESH_PATH, {
        method: 'POST',
        headers: { Cookie: `${COOKIE_NAME}=previous-refresh` },
      })
      const pending = refresh()
      try {
        await waiting.promise
        const rotated = await refresh()
        expect(rotated.status).toBe(200)
        expect(rotated.headers.get('set-cookie')).toContain(`${COOKIE_NAME}=${MOCK_TOKENS.refreshToken}`)
      }
      finally {
        release.resolve()
        await pending
      }
      const stale = await pending
      expect(stale.status).toBe(401)
      expect(await stale.json()).toMatchObject({
        success: false,
        error: { code: HaiCommonError.UNAUTHORIZED.code },
      })
      expect(stale.headers.getSetCookie()).toHaveLength(0)
    })
  })

  describe('原生 token body 传输', () => {
    const nativeHeaders = {
      'content-type': 'application/json',
      'origin': 'capacitor://localhost',
      'x-client-platform': 'capacitor',
    }

    it('受信原生登录在响应体保留 refresh token 且不设置 cookie', async () => {
      const { app } = createNativeTestApp()

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: nativeHeaders,
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      expect(res.status).toBe(200)
      expect(res.headers.getSetCookie()).toHaveLength(0)
      expect((await res.json()).data.tokens.refreshToken).toBe(MOCK_TOKENS.refreshToken)
    })

    it('受信原生刷新从 body 读取并返回轮换后的 refresh token', async () => {
      const { app, refreshFn } = createNativeTestApp()

      const res = await app.request(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        headers: nativeHeaders,
        body: JSON.stringify({ refreshToken: 'old-native-refresh-token' }),
      })

      expect(res.status).toBe(200)
      expect(refreshFn).toHaveBeenCalledWith('old-native-refresh-token')
      expect(res.headers.getSetCookie()).toHaveLength(0)
      expect((await res.json()).data.tokens.refreshToken).toBe(MOCK_TOKENS.refreshToken)
    })

    it('不受信请求不能使用 body 中的 refresh token', async () => {
      const { app, refreshFn } = createNativeTestApp()

      const res = await app.request(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-client-platform': 'capacitor' },
        body: JSON.stringify({ refreshToken: 'untrusted-refresh-token' }),
      })

      expect(res.status).toBe(401)
      expect(refreshFn).not.toHaveBeenCalled()
    })

    it('原生刷新失败不写浏览器 cookie', async () => {
      const { app } = createNativeTestApp(vi.fn().mockResolvedValue({
        success: false,
        error: { code: 'SESSION_EXPIRED', message: 'Session expired', httpStatus: 401 },
      }))

      const res = await app.request(`${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        headers: nativeHeaders,
        body: JSON.stringify({ refreshToken: 'expired-native-token' }),
      })

      expect(res.status).toBe(401)
      expect(res.headers.getSetCookie()).toHaveLength(0)
    })

    it('受信原生登出不发送清理浏览器 cookie 的响应头', async () => {
      const { app } = createNativeTestApp()

      const res = await app.request(`${API_PREFIX}/auth/logout`, {
        method: 'POST',
        headers: nativeHeaders,
        body: JSON.stringify({ refreshToken: 'native-refresh-token' }),
      })

      expect(res.status).toBe(200)
      expect(res.headers.getSetCookie()).toHaveLength(0)
    })
  })

  describe('cookie 属性', () => {
    it.each(['NODE_ENV', 'HAI_CORE_ENV'])('%s 为 production 时默认 Secure，测试开关不降低 Cookie 安全', async (productionFlag) => {
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubEnv('HAI_CORE_ENV', 'development')
      vi.stubEnv(productionFlag, 'production')
      vi.stubEnv('HAI_E2E', '1')
      vi.stubEnv('HAI_SERV_REFRESH_COOKIE_SECURE', undefined)
      const app = new Hono()
      mountRefreshCookieRoutes(app, API_PREFIX, {}, {
        session: {
          refresh: vi.fn(),
        },
      })
      app.post(`${API_PREFIX}/auth/login`, c => c.json({ success: true, data: MOCK_AUTH_RESULT }))
      const response = await app.request(`${API_PREFIX}/auth/login`, { method: 'POST' })
      const refreshCookie = response.headers.getSetCookie().find(cookie => cookie.startsWith(COOKIE_NAME))
      expect(refreshCookie).toContain('; Secure')
    })

    it('显式允许生产 HTTP 时，登录和轮换的 Cookie 都可用于恢复会话', async () => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('HAI_SERV_REFRESH_COOKIE_SECURE', 'false')
      const app = new Hono()
      const rotatedTokens = { ...MOCK_TOKENS, refreshToken: 'rotated-refresh-token' }
      const refresh = vi.fn().mockResolvedValue({ success: true, data: rotatedTokens })
      mountRefreshCookieRoutes(app, API_PREFIX, {}, {
        session: { refresh },
      })
      app.post(`${API_PREFIX}/auth/login`, c => c.json({ success: true, data: MOCK_AUTH_RESULT }))

      const login = await app.request(`${API_PREFIX}/auth/login`, { method: 'POST' })
      expect(login.status).toBe(200)
      const [loginCookie] = login.headers.getSetCookie()
      expect(loginCookie).toContain(`${COOKIE_NAME}=${MOCK_TOKENS.refreshToken};`)
      expect(loginCookie).toContain('HttpOnly; SameSite=Strict')
      expect(loginCookie).not.toContain('; Secure')

      const result = await app.request(REFRESH_PATH, {
        method: 'POST',
        headers: { Cookie: loginCookie.split(';')[0] },
      })
      expect(result.status).toBe(200)
      expect(refresh).toHaveBeenCalledWith(MOCK_TOKENS.refreshToken)
      const [rotatedCookie] = result.headers.getSetCookie()
      expect(rotatedCookie).toContain(`${COOKIE_NAME}=${rotatedTokens.refreshToken};`)
      expect(rotatedCookie).toContain('HttpOnly; SameSite=Strict')
      expect(rotatedCookie).not.toContain('; Secure')
    })

    it('secure: false 时，cookie 不含 Secure 属性', async () => {
      const { app } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      const cookies = res.headers.getSetCookie()
      const refreshCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(refreshCookie).not.toContain('Secure')
    })

    it('secure: true 时，cookie 包含 Secure 属性', async () => {
      vi.stubEnv('HAI_SERV_REFRESH_COOKIE_SECURE', 'false')
      const app = new Hono()
      const iam = {
        session: {
          verifyToken: vi.fn(),
          refresh: vi.fn().mockResolvedValue({ success: true, data: MOCK_TOKENS }),
        },
      }
      mountRefreshCookieRoutes(app, API_PREFIX, { secure: true }, iam)
      app.post(`${API_PREFIX}/auth/login`, c => c.json({ success: true, data: MOCK_AUTH_RESULT }))

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      const cookies = res.headers.getSetCookie()
      const refreshCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(refreshCookie).toContain('Secure')
    })

    it('cookie path 限制为 refresh 端点路径', async () => {
      const { app } = createTestApp()

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      const cookies = res.headers.getSetCookie()
      const refreshCookie = cookies.find(c => c.startsWith(COOKIE_NAME))
      expect(refreshCookie).toContain(`Path=${API_PREFIX}/auth/refresh`)
    })

    it('自定义 cookieName 时使用指定名称', async () => {
      const customName = 'my_refresh_token'
      const app = new Hono()
      const iam = {
        session: {
          verifyToken: vi.fn(),
          refresh: vi.fn().mockResolvedValue({ success: true, data: MOCK_TOKENS }),
        },
      }
      mountRefreshCookieRoutes(app, API_PREFIX, { cookieName: customName, secure: false }, iam)
      app.post(`${API_PREFIX}/auth/login`, c => c.json({ success: true, data: MOCK_AUTH_RESULT }))

      const res = await app.request(`${API_PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'alice', password: 'secret' }),
      })

      const cookies = res.headers.getSetCookie()
      expect(cookies.find(c => c.startsWith(customName))).toBeDefined()
      expect(cookies.find(c => c.startsWith(COOKIE_NAME))).toBeUndefined()
    })
  })
})
