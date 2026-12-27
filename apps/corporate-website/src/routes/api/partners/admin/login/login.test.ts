import { cache } from '@h-ai/cache'
import { core, HaiCommonError } from '@h-ai/core'
import { kit } from '@h-ai/kit'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as m from '#lib/paraglide/messages.js'
import { getPartnerAdminSessionByToken } from '#lib/server/partner-service.js'
import { POST } from './+server.js'

beforeEach(async () => {
  await cache.init({ type: 'memory' })
  vi.spyOn(core.config, 'validate').mockReturnValue(core.ok(undefined))
  vi.spyOn(core.config, 'getOrThrow').mockReturnValue({ username: 'partner-admin', password: 'ValidPassword1!', sessionTtlSeconds: 3600 })
})

afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await cache.close()
})

function loginEvent(): { event: Parameters<typeof POST>[0], setCookie: ReturnType<typeof vi.fn> } {
  const setCookie = vi.fn()
  return {
    event: {
      request: new Request('http://localhost/api/partners/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'partner-admin', password: 'ValidPassword1!' }),
      }),
      locals: { locale: 'en-US', requestId: 'session-persistence-test' },
      // handler 只使用 set；保持标准函数类型，spy 留在外部用于断言。
      cookies: {
        set: (...args: Parameters<Parameters<typeof POST>[0]['cookies']['set']>) => setCookie(...args),
      },
    } as Parameters<typeof POST>[0],
    setCookie,
  }
}

describe('partner admin session persistence', () => {
  it.each([
    [
      'ja-JP',
      core.ok(false),
    ],
    [
      'en-US',
      core.err(HaiCommonError.INTERNAL_ERROR, 'Cache unavailable'),
    ],
  ] as const)('%s 写入未生效或失败时返回本地化的 503 且不设置 cookie', async (locale, failure) => {
    vi.spyOn(cache.kv, 'set').mockResolvedValueOnce(failure)
    const { event, setCookie } = loginEvent()
    event.locals.locale = locale
    const observe = vi.fn()
    const stop = core.logger.observe(observe)
    const response = await kit.i18n.runWithLocale(locale, async () => POST(event)).finally(stop)
    expect(response.status).toBe(503)
    const traceId = response.headers.get('X-Trace-Id')
    expect(traceId).toBeTruthy()
    const code = 'SESSION_UNAVAILABLE'
    const message = m.admin_login_failed({}, { locale })
    const safe = core.error.toPublic({ code, message, httpStatus: 503 }, traceId!, locale)
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code, message: safe.message, traceId },
    })
    expect(observe).toHaveBeenCalledWith(expect.objectContaining({
      level: 'error',
      context: expect.objectContaining({
        traceId,
        error: { code, message, httpStatus: 503 },
      }),
    }))
    expect(JSON.stringify(observe.mock.calls)).not.toContain('ValidPassword1!')
    expect(setCookie).not.toHaveBeenCalled()
    expect(await cache.kv.keys('*')).toMatchObject({ success: true, data: [] })
  })

  it.each([
    ['test', 'development', false],
    ['production', 'development', true],
    ['test', 'production', true],
  ] as const)('登录时 NODE_ENV=%s 和 HAI_CORE_ENV=%s 时按环境写入可用的会话 Cookie', async (nodeEnv, coreEnv, secure) => {
    vi.stubEnv('NODE_ENV', nodeEnv)
    vi.stubEnv('HAI_CORE_ENV', coreEnv)
    vi.stubEnv('HAI_E2E_MOCK', '1')
    const { event, setCookie } = loginEvent()
    const response = await POST(event)
    expect(response.status).toBe(200)
    expect(setCookie).toHaveBeenCalledOnce()
    const token = setCookie.mock.calls[0]![1] as string
    expect(setCookie).toHaveBeenCalledWith('corp_partner_access_token', token, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure,
      maxAge: 3600,
    })
    expect(await getPartnerAdminSessionByToken(token)).toMatchObject({ username: 'partner-admin', role: 'partner-admin' })
    const ttl = await cache.kv.ttl(`corp:partner:session:${token}`)
    expect(ttl.success && ttl.data > 0 && ttl.data <= 3600).toBe(true)
  })
})
