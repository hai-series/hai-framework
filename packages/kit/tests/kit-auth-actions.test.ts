import { TransportTimeError } from '@h-ai/crypto'
import { kit } from '@h-ai/kit'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

describe('standard Cookie login actions', () => {
  it('表单操作保留已认证的校时错误，普通网络错误仍拒绝', async () => {
    const serverTime = Date.UTC(2026, 10, 6, 7, 30)
    const error = new TransportTimeError(undefined, serverTime, '0123456789abcdef0123456789abcdef')
    const apiFetch = vi.fn().mockRejectedValueOnce(error).mockRejectedValueOnce(new TypeError('Network failed'))
    const actions = kit.client.createAuthActions({ apiFetch })
    const input = { identifier: 'alice', password: 'ExamplePassword123' }
    expect(await actions.login(input)).toMatchObject({
      success: false,
      error: {
        code: error.code,
        traceId: '0123456789abcdef0123456789abcdef',
        httpStatus: 400,
        message: error.message,
        cause: { transportCode: error.code, serverTime },
      },
    })
    await expect(actions.login(input)).rejects.toThrow('Network failed')
  })

  it.each([
    {
      method: 'password',
      path: '/login',
      body: { identifier: 'alice', password: 'ExamplePassword123' },
    },
    {
      method: 'ldap',
      path: '/login/ldap',
      body: { username: 'alice', password: 'ExamplePassword123' },
    },
    {
      method: 'email',
      path: '/login/otp',
      body: { identifier: 'alice', code: '123456' },
    },
    {
      method: 'sms',
      path: '/login/otp',
      body: { identifier: 'alice', code: '123456' },
    },
  ] as const)('$method 仅发送该认证方式的有效字段', async ({ method, path, body }) => {
    const requests: Request[] = []
    const actions = kit.client.createAuthActions({
      apiFetch: async (input, init) => {
        requests.push(new Request(new URL(String(input), 'https://app.test'), init))
        return Response.json({ success: true })
      },
    })
    const result = await actions.login({
      identifier: 'alice',
      password: 'ExamplePassword123',
      method,
      code: '123456',
    })
    expect(result.success).toBe(true)
    expect(requests).toHaveLength(1)
    expect(new URL(requests[0]!.url).pathname).toBe(`/api/auth${path}`)
    expect(await requests[0]!.json()).toEqual(body)
    expect((await actions.login({
      identifier: 'alice',
      password: 'ExamplePassword123',
      method,
      code: '123456',
      captcha: 'opaque-single-use-proof',
    })).success).toBe(true)
    expect(requests).toHaveLength(2)
    expect(await requests[1]!.json()).toEqual({ ...body, captcha: 'opaque-single-use-proof' })
  })
})

it.each([
  {
    enabled: false,
    sessionFingerprint: 'a'.repeat(64),
    expectedRequests: 0,
  },
  { enabled: true, sessionFingerprint: undefined, expectedRequests: 0 },
  {
    enabled: true,
    sessionFingerprint: 'a'.repeat(64),
    expectedRequests: 1,
  },
])('cookie 页面离开开关=$enabled，发出 $expectedRequests 个绑定请求', async ({ enabled, sessionFingerprint, expectedRequests }) => {
  const target = new EventTarget()
  vi.stubGlobal('window', target)
  const requests: { url: string, init?: RequestInit }[] = []
  const actions = kit.client.createAuthActions({
    apiFetch: async (url, init) => {
      requests.push({
        url: String(url),
        init,
      })
      return Response.json({ success: true })
    },
  })
  const stop = actions.bindPageExit({ enabled, sessionFingerprint })
  try {
    const restored = new Event('pagehide')
    Object.defineProperty(restored, 'persisted', { value: true })
    target.dispatchEvent(restored)
    expect(requests).toHaveLength(0)
    target.dispatchEvent(new Event('pagehide'))
    target.dispatchEvent(new Event('pagehide'))
    expect(requests).toHaveLength(expectedRequests)
    if (expectedRequests) {
      expect(requests[0]).toMatchObject({
        url: '/api/auth/session/close',
        init: {
          keepalive: true,
          method: 'POST',
          body: JSON.stringify({ sessionFingerprint }),
        },
      })
    }
    stop()
    target.dispatchEvent(new Event('pagehide'))
    expect(requests).toHaveLength(expectedRequests)
  }
  finally { stop() }
})
