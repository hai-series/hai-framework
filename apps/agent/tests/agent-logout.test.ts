import { core } from '@h-ai/core'
import { HaiIamError } from '@h-ai/iam'
import { afterEach, expect, it, vi } from 'vitest'
import { actions } from '../src/routes/+page.server.js'

vi.mock('$app/paths', () => ({
  resolve: () => '/agent/',
}))
const { login, revoke } = vi.hoisted(() => ({
  login: vi.fn(),
  revoke: vi.fn(),
}))
vi.mock('@h-ai/iam', async load => ({
  ...await load<typeof import('@h-ai/iam')>(),
  iam: {
    auth: { login, logout: revoke },
  },
}))

function event(token?: string) {
  const cookies = {
    get: vi.fn(() => token),
    delete: vi.fn(),
  }
  // 此 action 只读取 Cookie，经由 SvelteKit 的真实 fail/redirect 返回结果。
  return { cookies } as Parameters<NonNullable<typeof actions.logout>>[0] & { cookies: typeof cookies }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

it.each([
  ['test', 'development', false],
  ['production', 'development', true],
  ['test', 'production', true],
] as const)('登录 Cookie 在 NODE_ENV=%s 和 HAI_CORE_ENV=%s 时遵循生产要求', async (nodeEnv, coreEnv, secure) => {
  vi.stubEnv('NODE_ENV', nodeEnv)
  vi.stubEnv('HAI_CORE_ENV', coreEnv)
  vi.stubEnv('HAI_E2E', '1')
  login.mockResolvedValueOnce(core.ok({
    tokens: { accessToken: 'session', expiresIn: 3600 },
  }))
  const set = vi.fn()
  // 登录只读取表单、来源地址并写入 Cookie，跳转由 SvelteKit 处理。
  const input = {
    request: new Request('http://localhost/agent/?/login', {
      method: 'POST',
      body: new URLSearchParams({ username: 'tester', password: 'example' }),
    }),
    getClientAddress: () => '127.0.0.1',
    cookies: {
      set: (...args: Parameters<Parameters<typeof actions.login>[0]['cookies']['set']>) => set(...args),
    },
  } as Parameters<typeof actions.login>[0]
  await expect(actions.login(input)).rejects.toMatchObject({ status: 303, location: '/agent/' })
  expect(set).toHaveBeenCalledWith('agent_session', 'session', {
    path: '/agent/',
    httpOnly: true,
    secure,
    sameSite: 'strict',
    maxAge: 3600,
  })
})

it('撤销未确认时保留当前 Cookie，恢复后可以按同一凭据重试', async () => {
  revoke
    .mockResolvedValueOnce(core.err(HaiIamError.REPOSITORY_ERROR, 'Storage unavailable'))
    .mockResolvedValueOnce(core.ok(undefined))
  const request = event('held-session')

  const traceId = core.tracing.createTraceId()
  expect(await core.context.run({ traceId }, () => actions.logout(request))).toMatchObject({
    status: 503,
    data: {
      error: 'logout-unconfirmed',
      traceId,
    },
  })
  expect(request.cookies.delete).not.toHaveBeenCalled()

  await expect(actions.logout(request)).rejects.toMatchObject({ status: 303, location: '/agent/' })
  expect(revoke.mock.calls).toEqual([
    ['held-session'],
    ['held-session'],
  ])
  expect(request.cookies.delete).toHaveBeenCalledWith('agent_session', { path: '/agent/' })
})

it('没有 Cookie 时幂等登出', async () => {
  await expect(actions.logout(event())).rejects.toMatchObject({ status: 303, location: '/agent/' })
  expect(revoke).not.toHaveBeenCalled()
})
