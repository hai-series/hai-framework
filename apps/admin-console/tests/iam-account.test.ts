/** 使用真实账号及会话，单独注入资料读取失败，区分提交结果和展示数据。 */
import { randomUUID } from 'node:crypto'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { HaiIamError, iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { reldb } from '@h-ai/reldb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET as profile, PUT as saveProfile } from '../src/routes/api/auth/profile/+server.js'
import { POST as avatar } from '../src/routes/api/auth/profile/avatar/+server.js'
import { POST as register } from '../src/routes/api/auth/register/+server.js'
import { POST as create, GET as list } from '../src/routes/api/iam/users/+server.js'
import { DELETE, GET, PUT } from '../src/routes/api/iam/users/[id]/+server.js'
import { createRequestEvent } from './fixtures/request-event.js'

const unavailable = () => core.err({ code: 'test.offline', httpStatus: 503, message: 'Private account lookup failure' })

beforeEach(async () => {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  expect((await cache.init({ type: 'memory' })).success).toBe(true)
  expect((await iam.init({
    register: { enabled: true },
  })).success).toBe(true)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await iam.close()
  await cache.close()
  await reldb.close()
})

it('邮箱已提交且旧会话失效时直接返回规范化资料和本次会话角色', async () => {
  const login = await iam.auth.registerAndLogin({ username: 'member', password: `Aa1!${randomUUID()}` })
  if (!login.success)
    throw new Error(login.error.message)
  const { user, tokens, roles } = login.data
  const read = vi.spyOn(iam.user, 'getUser').mockResolvedValue(unavailable())
  const response = await saveProfile(createRequestEvent({
    request: new Request('https://app.test/api/auth/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'New@Example.org' }),
    }),
    locals: {
      accessToken: tokens.accessToken,
      session: { userId: user.id, roles, permissions: [] },
    },
  }))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    success: true,
    data: {
      user: { id: user.id, email: 'new@example.org', roles },
    },
  })
  expect(read).not.toHaveBeenCalled()
  read.mockRestore()
  expect(await iam.user.getUser(user.id)).toMatchObject({
    success: true,
    data: { email: 'new@example.org' },
  })
  expect((await iam.session.verifyToken(tokens.accessToken)).success).toBe(false)
})

it('管理端创建、编辑和清空角色均返回已保存的数据，不依赖提交后补查', async () => {
  const locals = {
    session: {
      userId: 'actor',
      roles: [],
      permissions: ['user:api:create', 'user:api:update'],
    },
  }
  const read = vi.spyOn(iam.user, 'getUser').mockResolvedValue(unavailable())
  const created = await create(createRequestEvent({
    locals,
    request: new Request('https://app.test/api/iam/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'managed', email: 'Managed@Example.org', password: `Aa1!${randomUUID()}` }),
    }),
  }))
  const body = await created.json()
  expect(body.data).toMatchObject({
    email: 'managed@example.org',
    roles: ['user'],
  })
  expect(read).not.toHaveBeenCalled()
  const id: string = body.data.id
  read.mockRestore()

  for (const roles of [undefined, []]) {
    const current = await iam.user.getUser(id)
    const lookup = vi.spyOn(iam.user, 'getUser').mockResolvedValueOnce(current).mockResolvedValue(unavailable())
    const response = await PUT(createRequestEvent({
      locals,
      params: { id },
      request: new Request(`https://app.test/api/iam/users/${id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ display_name: 'Updated', roles }),
      }),
    }))
    expect((await response.json()).data).toMatchObject({
      display_name: 'Updated',
      roles: roles ?? ['user'],
    })
    expect(lookup).toHaveBeenCalledTimes(1)
    lookup.mockRestore()
  }
})

it.each([
  ['GET', 'iam/users', list],
  ['GET', 'iam/users/member', GET],
  ['PUT', 'iam/users/member', PUT],
  ['DELETE', 'iam/users/member', DELETE],
  ['GET', 'auth/profile', profile],
  ['POST', 'auth/profile/avatar', avatar],
] as const)('%s /api/%s 保留读取故障状态与追踪编号', async (method, path, handler) => {
  vi.spyOn(iam.user, 'getUser').mockResolvedValue(unavailable())
  vi.spyOn(iam.user, 'getCurrentUser').mockResolvedValue(unavailable())
  vi.spyOn(iam.user, 'listUsers').mockResolvedValue(unavailable())
  const response = await handler(createRequestEvent({
    params: { id: 'member' },
    request: new Request(`https://app.test/api/${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: method === 'PUT'
        ? JSON.stringify({ display_name: 'New' })
        : undefined,
    }),
    locals: {
      accessToken: randomUUID(),
      session: {
        userId: 'actor',
        roles: [],
        permissions: ['user:list', 'user:api:update', 'user:api:delete'],
      },
    },
  }))
  expect(response.status).toBe(503)
  const body = await response.json()
  expect(body).toMatchObject({
    success: false,
    error: {
      code: 'test.offline',
      traceId: expect.any(String),
    },
  })
  expect(body.error.message).not.toContain('Private account lookup failure')
})

it.each(['username', 'email', 'phone'] as const)('注册冲突保留 IAM 错误码和 %s 字段', async (field) => {
  const password = `Aa1!${randomUUID()}`
  const first = { username: 'firstuser', email: 'first@example.org', phone: '+12025550160' }
  expect((await iam.user.register({ ...first, password })).success).toBe(true)
  const event = createRequestEvent({
    request: new Request('https://app.test/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'nextuser',
        [field]: field === 'phone'
          ? '+1 202-555-0160'
          : first[field],
        password,
        confirmPassword: password,
      }),
    }),
  })
  const handle = kit.createHandle({
    logging: false,
    auth: {
      iam,
      publicPaths: ['/api/auth/register'],
    },
  })
  const response = await handle({
    event,
    resolve: async request => register(request),
  })
  expect(response.status).toBe(409)
  const body = await response.json()
  expect(body).toMatchObject({
    success: false,
    error: {
      code: HaiIamError.USER_ALREADY_EXISTS.code,
      ext: { field },
      traceId: expect.any(String),
    },
  })
  expect(body.error.message).not.toContain('UNIQUE')
})
