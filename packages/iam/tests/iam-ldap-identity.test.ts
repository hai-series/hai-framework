import type { HaiResult } from '@h-ai/core'
import type { LdapClientFactory, ListUsersOptions } from '../src/index.js'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { credential } from '@h-ai/credential'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mysqlEnv, postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import * as identityStore from '../src/authn/iam-authn-external-repository.js'
import { HaiIamError, iam } from '../src/index.js'
import { createDbUserRepository } from '../src/user/iam-user-repository-user.js'
import { initIam, readLoginFailures, TEST_PASSWORD } from './helpers/iam-test-suite.js'

const ldap = {
  url: 'ldap://fixture.invalid',
  bindDn: 'cn=directory-reader',
  bindPassword: 'fixture-only',
  searchBase: 'dc=fixture',
  directoryId: 'staff',
}
const first = '45437b37-4fb8-4408-abc5-42c42cd26562'
const second = '2c9cbe6c-5f7b-42a6-b430-bd972ef08d09'
const table = 'hai_iam_external_identities'

function data<T>(result: HaiResult<T>): T {
  expect(result.success, result.success ? undefined : result.error.message).toBe(true)
  if (!result.success)
    throw new Error(String(result.error.code))
  return result.data
}

function directory(username: string, entryId: string, beforeUserBind?: () => Promise<void>) {
  const factory: LdapClientFactory = async () => core.ok({
    bind: async (dn) => {
      if (dn !== ldap.bindDn)
        await beforeUserBind?.()
      return core.ok(undefined)
    },
    search: async () => core.ok([
      {
        dn: `uid=${username},dc=fixture`,
        attributes: { uid: username, entryUUID: entryId },
      },
    ]),
    unbind: async () => core.ok(undefined),
  })
  return factory
}

for (const [backend, environment] of [
  ['sqlite', sqliteMemoryEnv],
  ['postgresql', postgresEnv],
  ['mysql', mysqlEnv],
] as const) {
  describe(`LDAP identity bindings (${backend})`, () => {
    let release: (() => Promise<void>) | undefined

    beforeAll(async () => {
      const env = await environment()
      release = env.release
      data(await reldb.init(env.config))
      data(await cache.init({ type: 'memory' }))
    }, 150_000)

    beforeEach(async () => {
      await iam.close()
      data(await reldb.ddl.dropTable(table, true))
    })

    afterAll(async () => {
      await iam.close()
      await credential.close()
      await cache.close()
      await reldb.close()
      await release?.()
    })

    it('提供方公共列支持禁用、继承和恢复，公开登录列表不包含管理审计信息', async () => {
      const username = `disabled-${backend}`
      const factory = vi.fn(directory(username, first))
      await initIam({ directory: ldap, ldapClientFactory: factory })
      const login = () => iam.auth.loginWithLdap({ username, password: 'directory-only' })
      const readStaff = async () => data(await iam.providers.list()).find(item => item.id === 'staff')!
      const file = await readStaff()
      expect(file).toMatchObject({
        fromFile: true,
        createdAt: null,
        updatedAt: null,
        createdBy: null,
        updatedBy: null,
      })
      const local = data(await iam.user.createUser({ username, password: TEST_PASSWORD })).user
      const challenge = data(await login())
      if (!('ticket' in challenge))
        throw new Error('Expected challenge')
      data(await core.context.run({ userId: 'creator' }, () => iam.providers.save('staff', { enabled: false })))
      const disabled = await readStaff()
      expect(disabled).toMatchObject({
        override: { enabled: false },
        createdAt: expect.any(Number),
        updatedAt: disabled.createdAt,
        createdBy: 'creator',
        updatedBy: 'creator',
      })
      const columns = () => reldb.sql.get('SELECT kind,label,enabled,credential_ref,settings FROM hai_iam_auth_providers WHERE id=?', ['staff'])
      expect(data(await columns())).toEqual({
        kind: null,
        label: null,
        enabled: 0,
        credential_ref: null,
        settings: '{}',
      })
      expect(data(await iam.getPublicConfig()).externalProviders).toEqual([])
      expect(await login()).toMatchObject({
        success: false,
        error: { code: HaiIamError.LOGIN_DISABLED.code },
      })
      expect(factory).toHaveBeenCalledTimes(1)
      expect(await iam.auth.bindExternal({ ticket: challenge.ticket, password: TEST_PASSWORD })).toMatchObject({
        success: false,
        error: { code: HaiIamError.INVALID_CREDENTIALS.code },
      })
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table} WHERE user_id=?`, [local.id]))).toEqual([])

      data(await core.context.run({ userId: 'editor' }, () => iam.providers.save('staff', { label: 'New' })))
      expect(data(await columns())).toEqual({
        kind: null,
        label: 'New',
        enabled: null,
        credential_ref: null,
        settings: '{}',
      })
      expect(await readStaff()).toMatchObject({
        createdAt: disabled.createdAt,
        createdBy: 'creator',
        updatedBy: 'editor',
        provider: { enabled: true, label: 'New' },
      })
      expect(data(await iam.getPublicConfig()).externalProviders).toEqual([
        { id: 'staff', kind: 'ldap', label: 'New' },
      ])
      data(await iam.providers.remove('staff'))
      expect(await readStaff()).toEqual(file)
      data(await iam.providers.save('other', {
        kind: 'ldap',
        label: 'Database',
        credentialRef: 'staff',
        url: ldap.url,
        searchBase: ldap.searchBase,
      }))
      const other = data(await reldb.sql.get<{ enabled: number, credential_ref: string, settings: string }>(
        'SELECT enabled,credential_ref,settings FROM hai_iam_auth_providers WHERE id=?',
        ['other'],
      ))
      expect(other).toMatchObject({ enabled: 1, credential_ref: 'staff' })
      expect(JSON.parse(other!.settings)).toEqual({ url: ldap.url, searchBase: ldap.searchBase })
      data(await iam.providers.remove('other'))
    }, 30_000)

    it('同名账号验证本地口令后一次绑定，重放失败，级联删除', async () => {
      const username = `verified-${backend}`
      await initIam({
        directory: ldap,
        ldapClientFactory: directory(username, first),
      })
      const local = data(await iam.user.createUser({ username, password: TEST_PASSWORD })).user
      const login = () => iam.auth.loginWithLdap({ username, password: 'directory-only' })
      const challenge = data(await login())
      if (!('bindingRequired' in challenge))
        throw new Error('Expected challenge')
      expect(challenge).not.toHaveProperty('tokens')
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([])
      const verify = () => iam.auth.bindExternal({ ticket: challenge.ticket, password: TEST_PASSWORD })
      expect(data(await verify()).user.id).toBe(local.id)
      expect(data(await reldb.sql.get(`SELECT created_by,updated_by FROM ${table}`))).toEqual({
        created_by: local.id,
        updated_by: local.id,
      })
      expect((await verify()).success).toBe(false)
      expect(data(await login())).toMatchObject({
        user: { id: local.id },
      })
      data(await (await createDbUserRepository()).deleteById(local.id))
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([])
    }, 30_000)

    it('多个请求同时建号时只提交一个账号和一条绑定', async () => {
      const username = `concurrent-${backend}`
      await initIam({
        directory: ldap,
        ldapClientFactory: directory(username, first),
      })
      const results = await Promise.all(Array.from({ length: 4 }, () =>
        iam.auth.loginWithLdap({ username, password: 'directory-only' })))
      const accounts = data(await iam.user.listUsers({ search: username, authSource: 'ldap' }))
      expect(accounts.total).toBe(1)
      const id = accounts.items[0].id
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([
        { user_id: id },
      ])
      for (const result of results) {
        expect(data(result)).toMatchObject({
          user: { id },
        })
      }
    }, 30_000)

    it.each([first, second])('并发首登只复用相同主体的绑定，先到请求的主体为 %s', async (subject) => {
      const username = `race-${backend}-${subject.slice(0, 4)}`
      const login = () => iam.auth.loginWithLdap({ username, password: 'directory-only' })
      // 第一次查绑定时账号尚不存在，目录校验返回前，另一个请求已完整提交建号事务。
      // 用两个独立目录连接控制执行顺序，避免依赖网络时延或固定等待时间。
      let winnerId = ''
      const delayed = directory(username, subject, async () => {
        const winner = data(await login())
        if ('bindingRequired' in winner)
          throw new Error('Unexpected challenge')
        winnerId = winner.user.id
      })
      await initIam({
        directory: ldap,
        ldapClientFactory: vi.fn(directory(username, first)).mockImplementationOnce(delayed),
      })
      const result = await login()
      expect(winnerId).toBeTruthy()
      if (subject === first) {
        expect(data(result)).toMatchObject({
          user: { id: winnerId },
        })
      }
      else {
        expect(result).toMatchObject({
          success: false,
          error: { code: HaiIamError.INVALID_CREDENTIALS.code },
        })
      }
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([
        { user_id: winnerId },
      ])
      expect(data(await iam.user.listUsers({ search: username })).total).toBe(1)
    }, 30_000)

    it('新号只允许近期外部会话首次设置密码', async () => {
      const username = `new-${backend}`
      await initIam({
        directory: ldap,
        ldapClientFactory: directory(username, first),
      })
      const login = data(await iam.auth.loginWithLdap({ username, password: 'directory-only' }))
      if ('bindingRequired' in login)
        throw new Error('Unexpected challenge')
      expect(login.user.localPasswordPending).toBe(true)
      expect(data(await reldb.sql.get(`SELECT created_by,updated_by FROM ${table}`))).toEqual({
        created_by: login.user.id,
        updated_by: login.user.id,
      })
      const stored = data(await (await createDbUserRepository()).findById(login.user.id))
      expect(stored?.passwordHash).toBeTruthy()
      expect((await iam.auth.login({ identifier: username, password: 'directory-only' })).success).toBe(false)
      expect((await iam.user.changePassword(login.user.id, '', TEST_PASSWORD)).success).toBe(false)
      data(await iam.user.changeCurrentUserPassword(login.tokens.accessToken, '', TEST_PASSWORD))
      const local = data(await iam.auth.login({ identifier: username, password: TEST_PASSWORD }))
      expect(local.user.localPasswordPending).toBe(false)
      expect((await iam.user.changeCurrentUserPassword(local.tokens.accessToken, '', TEST_PASSWORD)).success).toBe(false)
    }, 30000)

    it('刷新不能延长首次设密窗口，重置只改变本地密码并保留绑定', async () => {
      const username = `reset-${backend}`
      const factory = vi.fn(directory(username, second))
      await initIam({ directory: ldap, ldapClientFactory: factory })
      const login = data(await iam.auth.loginWithLdap({ username, password: 'directory-only' }))
      if ('bindingRequired' in login)
        throw new Error('Unexpected challenge')
      expect(factory.mock.calls[0]?.[0]).not.toHaveProperty('bindPassword')
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301_000)
      try {
        const renewed = data(await iam.session.refresh(login.tokens.refreshToken))
        expect((await iam.user.changeCurrentUserPassword(renewed.accessToken, '', TEST_PASSWORD)).success).toBe(false)
      }
      finally { clock.mockRestore() }
      data(await iam.user.adminResetPassword(login.user.id, TEST_PASSWORD))
      expect(factory).toHaveBeenCalledTimes(1)
      expect(data(await iam.auth.login({ identifier: username, password: TEST_PASSWORD })).user.localPasswordPending).toBe(false)
      expect(data(await iam.auth.loginWithLdap({ username, password: 'directory-only' }))).toMatchObject({
        user: { id: login.user.id },
      })
    }, 30_000)

    it('认证来源只看绑定，跨目录去重并在分页前与其他条件一起筛选', async () => {
      await initIam()
      const search = 'source-user-'
      const create = async (suffix: string, metadata?: Record<string, unknown>) => data(await iam.user.createUser({
        username: search + suffix,
        password: TEST_PASSWORD,
        metadata,
      })).user
      const local = await create('a', { authSource: 'ldap' })
      const query: ListUsersOptions = {
        search,
        sortBy: 'username',
        sortDirection: 'asc',
        include: ['authSource'],
      }
      expect(data(await iam.user.listUsers(query)).items).toMatchObject([
        {
          id: local.id,
          authSources: ['local'],
        },
      ])
      expect(data(await iam.user.listUsers({ ...query, authSource: 'ldap' })).total).toBe(0)

      const one = await create('b')
      const two = await create('c')
      for (const [provider, kind, subject, user] of [
        ['staff', 'ldap', first, one.id],
        ['staff', 'ldap', second, two.id],
        ['other', 'oauth2', 'CaseID', one.id],
      ]) {
        data(await reldb.sql.execute(`INSERT INTO ${table} (provider_id,kind,issuer,subject,user_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`, [
          provider,
          kind,
          provider,
          subject,
          user,
          Date.now(),
          Date.now(),
        ]))
      }
      expect(data(await iam.user.listUsers({ ...query, authSource: 'oauth2' }))).toMatchObject({
        total: 1,
        items: [
          {
            id: one.id,
            authSources: ['ldap', 'oauth2'],
          },
        ],
      })
      // 未启用 LDAP 登录的节点也能看到导入的绑定。
      expect(data(await iam.user.listUsers(query)).items).toMatchObject([
        {
          id: local.id,
          authSources: ['local'],
        },
        {
          id: one.id,
          authSources: ['ldap', 'oauth2'],
        },
        {
          id: two.id,
          authSources: ['ldap'],
        },
      ])
      const page = data(await iam.user.listUsers({
        ...query,
        authSource: 'ldap',
        page: 2,
        pageSize: 1,
      }))
      expect(page).toMatchObject({
        total: 2,
        items: [
          {
            id: two.id,
            authSources: ['ldap'],
          },
        ],
      })
      expect(data(await iam.user.listUsers({ ...query, authSource: 'local' }))).toMatchObject({
        total: 1,
        items: [
          {
            id: local.id,
            authSources: ['local'],
          },
        ],
      })

      const role = data(await iam.authz.createRole({ code: 'source-reader', name: 'Reader' }))
      data(await iam.authz.assignRole(one.id, role.id))
      data(await iam.authz.assignRole(local.id, role.id))
      const combined = data(await iam.user.listUsers({
        ...query,
        authSource: 'ldap',
        roleCode: role.code,
        accountStatus: 'active',
        include: ['roles', 'authSource'],
      }))
      expect(combined.total).toBe(1)
      expect(combined.items[0]).toMatchObject({
        id: one.id,
        authSources: ['ldap', 'oauth2'],
      })
      expect(combined.items[0]?.roles?.map(item => item.code)).toContain(role.code)
    }, 30_000)

    it('认证来源无效或读取绑定失败时返回错误', async () => {
      await initIam()
      // @ts-expect-error 验证非 TypeScript 调用方传入的非法来源。
      expect(await iam.user.listUsers({ authSource: 'invalid' })).toMatchObject({
        success: false,
        error: { code: HaiIamError.INVALID_ARGUMENT.code },
      })
      const original = reldb.sql.query
      const unavailable = vi.spyOn(reldb.sql, 'query').mockImplementation((sql, params) => sql.includes(table)
        ? Promise.resolve(core.err(HaiReldbError.QUERY_FAILED, 'Database unavailable'))
        : original(sql, params))
      try {
        expect(await iam.user.listUsers({
          include: ['authSource'],
        })).toMatchObject({
          success: false,
          error: { code: HaiIamError.REPOSITORY_ERROR.code },
        })
      }
      finally {
        unavailable.mockRestore()
      }
    })

    it('同名本地账号的资料和失败计数保持原值', async () => {
      const username = `local-${backend}`
      await initIam({
        directory: ldap,
        ldapClientFactory: directory(username, first),
      })
      const local = data(await iam.user.register({
        username,
        password: TEST_PASSWORD,
        displayName: 'Local account',
      })).user
      expect(await iam.auth.loginWithLdap({ username, password: TEST_PASSWORD })).toMatchObject({
        success: true,
        data: { bindingRequired: true },
      })
      expect(data(await iam.user.getUser(local.id))).toMatchObject({ displayName: 'Local account' })
      expect(await readLoginFailures(local.id)).toBeNull()
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([])
      expect(data(await iam.auth.login({ identifier: username, password: TEST_PASSWORD })).user.id).toBe(local.id)
    }, 30_000)

    it('绑定写入失败时回滚新用户，可重新完成首登', async () => {
      const username = `rollback-${backend}`
      await initIam({
        directory: ldap,
        ldapClientFactory: directory(username, first),
      })
      const unavailable = vi.spyOn(identityStore, 'insertIdentity').mockResolvedValueOnce(core.err(HaiReldbError.QUERY_FAILED, 'Fixture write unavailable'))
      try {
        expect(await iam.auth.loginWithLdap({ username, password: TEST_PASSWORD })).toMatchObject({
          success: false,
          error: { code: HaiIamError.REPOSITORY_ERROR.code },
        })
      }
      finally {
        unavailable.mockRestore()
      }
      expect(data(await reldb.sql.query('SELECT id FROM hai_iam_users WHERE username = ?', [username]))).toEqual([])
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([])
      const created = data(await iam.auth.loginWithLdap({ username, password: TEST_PASSWORD }))
      if ('bindingRequired' in created)
        throw new Error('Unexpected challenge')
      expect((await iam.auth.loginWithLdap({ username, password: TEST_PASSWORD })).success).toBe(true)
      expect(data(await reldb.sql.query(`SELECT user_id FROM ${table}`))).toEqual([
        { user_id: created.user.id },
      ])
    }, 30_000)
  })
}
