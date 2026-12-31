import type { ServContext } from '../src/index.js'
import { apiContract } from '@h-ai/api-contract'
import { audit } from '@h-ai/audit'
import { core, HaiCommonError } from '@h-ai/core'
import { describe, expect, it, vi } from 'vitest'
import { serv } from '../src/index.js'

const contract = apiContract.create({})
const procedures = serv.implement(contract).context<ServContext>().build()

describe('@h-ai/serv', () => {
  it('从根入口提供预置能力工厂', () => {
    for (const factory of [
      serv.createAiProcedures,
      serv.createAiStreamingProcedures,
      serv.createAiMemoryWriteProcedures,
      serv.createAiMediaProcedures,
      serv.createAuditProcedures,
      serv.createIamProcedures,
      serv.createIamManagementProcedures,
      serv.createPaymentCloseOrderProcedures,
      serv.createStorageProcedures,
      serv.createStorageTransferProcedures,
      serv.createFeedbackProcedures,
    ])
      expect(typeof factory).toBe('function')
  })
  it('未启用审计时 HTTP 拒绝保留正常响应且不调用采集器', async () => {
    expect(audit.isInitialized).toBe(false)
    const capture = vi.spyOn(audit, 'capture')
    try {
      const app = serv.createApp({ contract, procedures })
      expect((await app.request('/missing')).status).toBe(404)
      expect(capture).not.toHaveBeenCalled()
    }
    finally { capture.mockRestore() }
  })
  it('returns a bounded correlation ID for health, missing routes and middleware responses', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      middlewares: [
        {
          path: '/early',
          middleware: c => c.text('accepted'),
        },
      ],
    })
    for (const path of ['/health', '/missing', '/early']) {
      const response = await app.request(path, {
        headers: { 'x-request-id': 'feedback-request-1' },
      })
      expect(response.headers.get('x-request-id')).toBe('feedback-request-1')
    }
    const invalid = await app.request('/health', {
      headers: {
        'x-request-id': 'x'.repeat(129),
      },
    })
    expect(invalid.headers.get('x-request-id')).toMatch(/^[\w.:-]{1,128}$/)
  })

  it('isolates module messages across interleaved async HTTP requests', async () => {
    const gate = Promise.withResolvers<void>()
    const app = serv.createApp({
      contract,
      procedures,
      middlewares: [
        {
          path: '/locale',
          middleware: async (c) => {
            if (c.req.header('x-hai-locale') === 'en-US')
              await gate.promise
            else gate.resolve()
            await Promise.resolve()
            return c.text(core.i18n.coreM('core_errorTimeout'))
          },
        },
      ],
    })
    const responses = await Promise.all([
      app.request('/locale', {
        headers: { 'x-hai-locale': 'en-US' },
      }),
      app.request('/locale', {
        headers: { 'x-hai-locale': 'zh-CN' },
      }),
    ])
    expect(await Promise.all(responses.map(response => response.text()))).toEqual(['Request timeout', '请求超时'])
    expect(core.i18n.getGlobalLocale()).toBe('zh-CN')
  })

  it('keeps root API focused on runtime-level helpers', () => {
    expect(typeof serv.toFetch).toBe('function')
    expect(typeof serv.cors).toBe('function')
    expect(typeof serv.storageAssets).toBe('function')
    expect(typeof serv.implement).toBe('function')
    expect('createDocsPage' in serv).toBe(false)
    expect('securityHeaders' in serv).toBe(false)
    expect('requireAuth' in serv).toBe(false)
    expect('requirePermission' in serv).toBe(false)
    expect('requireRole' in serv).toBe(false)
    expect('mapHaiError' in serv).toBe(false)
  })

  it('creates default context from request headers', () => {
    const request = new Request('https://api.test.local/health', {
      headers: {
        'authorization': 'Bearer access-token',
        'x-request-id': 'req_1',
        'x-real-ip': '127.0.0.1',
        'accept-language': 'en,en;q=0.9',
        'user-agent': 'vitest',
      },
    })

    const context = serv.parseRequestContext({ request, remoteAddress: '192.0.2.10' })

    expect(context.accessToken).toBe('access-token')
    expect(context.requestId).toBe('req_1')
    expect(context.ip).toBe('192.0.2.10')
    expect(context.locale).toBe('en-US')
    expect(context.userAgent).toBe('vitest')
  })

  it('mounts health endpoints with security headers', async () => {
    const app = serv.createApp({ contract, procedures })

    const response = await app.request('/health')

    expect(response.status).toBe(200)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await response.json()).toEqual({ status: 'ok' })
    expect((await app.request('/rpc/health')).status).toBe(404)
  })

  it('mounts custom middlewares before built-in routes', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      middlewares: [
        {
          path: '/health',
          middleware: c => c.text('intercepted', 418),
        },
      ],
    })

    const response = await app.request('/health')

    expect(response.status).toBe(418)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await response.text()).toBe('intercepted')
  })

  it('returns localized JSON 404 for a missing route', async () => {
    const app = serv.createApp({ contract, procedures })
    const response = await app.request('/api/v1/unregistered', {
      headers: { 'accept-language': 'en-US' },
    })
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(await response.json()).toMatchObject({
      success: false,
      error: {
        code: HaiCommonError.NOT_FOUND.code,
        message: expect.stringContaining(core.i18n.coreM('core_errorNotFound', { locale: 'en-US' })),
      },
    })
  })

  it.each(['ja-JP', 'ja', 'ja-JP,en;q=0.9'])('returns Japanese errors for request locale %s', async (locale) => {
    const app = serv.createApp({ contract, procedures })
    const response = await app.request('/api/v1/unregistered', {
      headers: { 'accept-language': locale },
    })
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      success: false,
      error: {
        code: HaiCommonError.NOT_FOUND.code,
        message: expect.stringContaining('リソースが見つかりません'),
      },
    })
  })

  it('allows a path-scoped middleware to terminate with a binary response', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      middlewares: [
        {
          path: '/assets/*',
          middleware: c => c.body(new Uint8Array([0x89, 0x50, 0x4E, 0x47]), 200, {
            'cache-control': 'public, max-age=60',
            'content-type': 'image/png',
          }),
        },
      ],
    })

    const response = await app.request('/assets/example.png')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toBe('public, max-age=60')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect([
      ...new Uint8Array(await response.arrayBuffer()),
    ]).toEqual([0x89, 0x50, 0x4E, 0x47])
  })

  it('文档路径与 GET 契约重叠时拒绝启动', () => {
    const routes = {
      help: apiContract.route({ method: 'GET', path: '/help' }),
    }
    const handlers = serv.implement(routes).context<ServContext>().route('help').handle(() => core.ok({})).build()
    expect(() => serv.createContractHandler({
      contract: routes,
      procedures: handlers,
      http: {
        apiPrefix: '/api',
        docs: { path: '/api/help' },
      },
    })).toThrow('HTTP documentation path conflicts with a contract operation')
  })

  it('supports path-scoped custom middlewares', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      http: {
        openapi: { path: '/openapi.json' },
      },
      middlewares: [
        {
          path: '/openapi.json',
          middleware: async (c, next) => {
            await next()
            c.header('x-serv-custom-pipeline', '1')
          },
        },
      ],
    })

    const openapi = await app.request('/openapi.json')
    expect(openapi.headers.get('x-serv-custom-pipeline')).toBe('1')

    const health = await app.request('/health')
    expect(health.headers.get('x-serv-custom-pipeline')).toBeNull()
  })

  it('provides reusable CORS middleware for preflight and actual responses', async () => {
    const origin = 'http://localhost:5176'
    const app = serv.createApp({
      contract,
      procedures,
      middlewares: [
        {
          middleware: serv.cors({
            origin: currentOrigin => currentOrigin === origin,
            credentials: true,
            allowedHeaders: ['Content-Type', 'X-Encrypted'],
            exposedHeaders: ['X-Encrypted'],
          }),
        },
      ],
    })

    const preflight = await app.request('/health', {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'GET',
        'access-control-request-headers': 'content-type, x-encrypted',
      },
    })

    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(origin)
    expect(preflight.headers.get('access-control-allow-credentials')).toBe('true')
    expect(preflight.headers.get('access-control-allow-headers')).toContain('x-encrypted')

    const response = await app.request('/health', {
      headers: { origin },
    })
    expect(response.headers.get('access-control-allow-origin')).toBe(origin)
    expect(response.headers.get('access-control-expose-headers')).toContain('X-Encrypted')
  })

  it('requires verified auth for protected docs page', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      auth: {
        verifyToken: async token => token === 'valid-token'
          ? core.ok({ userId: 'user-1', roles: [], permissions: [] })
          : core.err(HaiCommonError.UNAUTHORIZED, 'invalid token'),
      },
      http: {
        docs: { path: '/docs', requireAuth: true },
        openapi: { path: '/openapi.json' },
      },
    })

    const missingToken = await app.request('/docs', {
      headers: { 'accept-language': 'zh-CN' },
    })
    expect(missingToken.status).toBe(401)
    expect(await missingToken.json()).toMatchObject({
      success: false,
      error: {
        code: 'hai:common:100',
        message: expect.stringMatching(/^未登录或登录已失效 \(traceId: [\w.:-]+\)$/),
        httpStatus: 401,
        system: 'hai',
        module: 'common',
      },
    })

    const invalidToken = await app.request('/docs', {
      headers: { authorization: 'Bearer invalid-token' },
    })
    expect(invalidToken.status).toBe(401)

    const authorized = await app.request('/docs', {
      headers: { authorization: 'Bearer valid-token' },
    })
    expect(authorized.status).toBe(200)
    expect(authorized.headers.get('content-type')).toContain('text/html')
  })

  it.each(['/somepath/reference', '/somepath/reference/'])('文档 %s 的脚本和 spec 保持在同一网关前缀，保留或剥离前缀均可访问', async (path) => {
    const app = serv.createApp({
      contract,
      procedures,
      http: {
        docs: { path: path as `/${string}` },
        openapi: { path: '/somepath/openapi.json' },
      },
    })
    const response = await app.request(path)
    const html = await response.text()
    expect(response.status).toBe(200)
    const script = /src="([^"]+)"/.exec(html)![1]!
    const spec = /data-url="([^"]+)"/.exec(html)![1]!
    const base = `https://example.test${path}`
    const scriptPath = new URL(script, base).pathname
    expect(scriptPath.startsWith('/somepath/')).toBe(true)
    expect((await app.request(scriptPath)).status).toBe(200)
    expect(new URL(spec, base).pathname).toBe('/somepath/openapi.json')
    expect((await app.request('/_hai/scalar.js')).status).toBe(404)
    const stripped = serv.createApp({
      contract,
      procedures,
      http: {
        docs: { path: '/reference' },
        openapi: { path: '/openapi.json' },
      },
    })
    const strippedHtml = await (await stripped.request('/reference')).text()
    const strippedScript = /src="([^"]+)"/.exec(strippedHtml)![1]!
    expect(new URL(strippedScript, 'https://example.test/somepath/reference').pathname).toBe('/somepath/_hai/scalar.js')
    expect((await stripped.request('/_hai/scalar.js')).status).toBe(200)
  })

  it('serves local Scalar script for docs page', async () => {
    const app = serv.createApp({
      contract,
      procedures,
      http: {
        docs: { path: '/docs' },
        openapi: { path: '/openapi.json' },
      },
    })

    const docs = await app.request('/docs')
    expect(docs.status).toBe(200)
    expect(await docs.text()).toContain('src="_hai/scalar.js"')

    const script = await app.request('/_hai/scalar.js')
    expect(script.status).toBe(200)
    expect(script.headers.get('content-type')).toContain('application/javascript')
    expect(await script.text()).toContain('createApiReference')
  })
})

it('网关号与 W3C 链路独立，预检放行白名单与别名，拒绝响应只回显规范头', async () => {
  const app = serv.createApp({
    contract,
    procedures,
    cors: {
      origin: 'https://app.test',
      allowedHeaders: ['content-type'],
    },
    tracing: {
      traceHeader: 'X-Correlation-Id',
      compatTraceHeaders: ['X-Gateway-Id'],
      propagateHeaders: [
        {
          header: 'X-Region',
          aliases: ['X-Area'],
        },
      ],
    },
  })
  const headers = {
    'origin': 'https://app.test',
    'x-request-id': 'request-1',
    'x-gateway-id': 'gateway-2',
    'x-area': 'east',
    'traceparent': '00-0123456789abcdef0123456789abcdef-0123456789abcdef-01',
  }
  const response = await app.request('/missing', { headers })
  expect(response.status).toBe(404)
  expect(response.headers.get('x-correlation-id')).toBe('gateway-2')
  expect(response.headers.get('x-trace-id')).toBe('0123456789abcdef0123456789abcdef')
  expect(response.headers.get('x-request-id')).toBe('request-1')
  expect(response.headers.get('access-control-expose-headers')).toContain('X-Correlation-Id')
  expect(response.headers.has('x-region')).toBe(false)
  const preflight = await app.request('/missing', {
    method: 'OPTIONS',
    headers: { ...headers, 'access-control-request-method': 'GET' },
  })
  for (const name of [
    'x-correlation-id',
    'x-gateway-id',
    'x-area',
    'x-region',
    'traceparent',
    'tracestate',
  ])
    expect(preflight.headers.get('access-control-allow-headers')).toContain(name)
})
