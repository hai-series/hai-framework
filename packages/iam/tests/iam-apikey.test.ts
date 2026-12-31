/**
 * @h-ai/iam — API Key 认证测试
 *
 * 覆盖范围：
 * - 未启用 apikey 时 iam.apiKey 应返回 NOT_INITIALIZED
 * - loginWithApiKey 未启用时应返回 LOGIN_DISABLED
 * - 启用后 API Key CRUD：create / list / get / revoke
 * - API Key 认证：loginWithApiKey 成功、错误 key、已吊销 key
 * - API Key 数量限制：超出 maxKeysPerUser 应返回 INVALID_ARGUMENT
 * - API Key 过期：过期 key 认证应返回 APIKEY_EXPIRED
 * - verifyApiKey 独立验证
 */

import type { IamFunctions } from '../src/iam-types.js'
import { reldb } from '@h-ai/reldb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HaiIamError, iam } from '../src/index.js'
import { defineIamEnvSuite, defineIamSuite, postgresRedisEnv, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

// =============================================================================
// 未启用 apikey 时的行为
// =============================================================================

describe('iam.apiKey（未启用）', () => {
  defineIamEnvSuite('sqlite+memory', sqliteMemoryEnv(), () => {
    afterEach(async () => {
      await iam.close()
    })

    it('默认配置下 apikey 未启用，iam.apiKey 调用应返回 NOT_INITIALIZED', async () => {
      // 默认 login.apikey = false
      const initResult = await iam.init({})
      expect(initResult.success).toBe(true)

      const result = await iam.apiKey.createApiKey('any-user', { name: 'test' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiIamError.NOT_INITIALIZED.code)
      }
    })

    it('未启用 apikey 时 loginWithApiKey 应返回 LOGIN_DISABLED', async () => {
      expect((await iam.init({})).success).toBe(true)

      const result = await iam.auth.loginWithApiKey({ key: 'hai_fakekey123' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiIamError.LOGIN_DISABLED.code)
      }
    })

    it('未启用时删账号不建表，停用后仍清理已签发的 API Key', async () => {
      expect((await iam.init({})).success).toBe(true)
      const plain = await iam.user.register({ username: 'plain-delete', password: TEST_PASSWORD })
      if (!plain.success)
        throw new Error(plain.error.message)
      expect((await iam.user.deleteUser(plain.data.user.id)).success).toBe(true)
      expect(await reldb.schemaColumns('hai_iam_api_keys')).toEqual({ success: true, data: [] })
      await iam.close()
      expect((await iam.init({
        login: { apikey: true },
      })).success).toBe(true)
      const owner = await iam.user.register({ username: 'disabled-keys', password: TEST_PASSWORD })
      if (!owner.success)
        throw new Error(owner.error.message)
      const id = owner.data.user.id
      expect((await iam.apiKey.createApiKey(id, { name: 'existing' })).success).toBe(true)
      await iam.close()
      expect((await iam.init({})).success).toBe(true)
      expect((await iam.user.deleteUser(id)).success).toBe(true)
      expect(await reldb.sql.get('SELECT id FROM hai_iam_api_keys WHERE user_id = ?', [id])).toMatchObject({ success: true, data: null })
    })
  })
})

// =============================================================================
// 启用 apikey 后的功能测试
// =============================================================================

describe('iam.apiKey（启用）', () => {
  const defineCommon = (getIam: () => IamFunctions) => {
    // 辅助：注册用户
    async function registerUser(username: string) {
      const result = await getIam().user.register({
        username,
        email: `${username}@test.com`,
        password: TEST_PASSWORD,
      })
      expect(result.success).toBe(true)
      return result.success ? result.data.user : null!
    }

    // =========================================================================
    // CRUD 操作
    // =========================================================================

    describe('createApiKey', () => {
      it('应成功创建 API Key 并返回明文密钥', async () => {
        const user = await registerUser('apikey_create_user')
        const result = await getIam().apiKey.createApiKey(user.id, { name: 'test-key' })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.rawKey).toBeTruthy()
          expect(result.data.rawKey.startsWith('hai_')).toBe(true)
          expect(result.data.apiKey.name).toBe('test-key')
          expect(result.data.apiKey.userId).toBe(user.id)
          expect(result.data.apiKey.enabled).toBe(true)
          expect(result.data.apiKey.scopes).toEqual([])
        }
      })

      it('应支持自定义 scopes', async () => {
        const user = await registerUser('apikey_scope_user')
        const result = await getIam().apiKey.createApiKey(user.id, {
          name: 'scoped-key',
          scopes: ['read', 'write'],
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.apiKey.scopes).toEqual(['read', 'write'])
        }
      })

      it('超出 maxKeysPerUser 应返回 INVALID_ARGUMENT', async () => {
        const user = await registerUser('apikey_limit_user')
        // maxKeysPerUser 设为 2
        for (let i = 0; i < 2; i++) {
          const r = await getIam().apiKey.createApiKey(user.id, { name: `key-${i}` })
          expect(r.success).toBe(true)
        }
        const result = await getIam().apiKey.createApiKey(user.id, { name: 'key-overflow' })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.INVALID_ARGUMENT.code)
        }
      })

      it('并发签发只能占用一个剩余名额', async () => {
        const user = await registerUser('apikey_parallel_limit_user')
        expect((await getIam().apiKey.createApiKey(user.id, { name: 'existing' })).success).toBe(true)

        const issuing = await Promise.all([
          getIam().apiKey.createApiKey(user.id, { name: 'parallel-first' }),
          getIam().apiKey.createApiKey(user.id, { name: 'parallel-second' }),
        ])
        expect(issuing.filter(result => result.success)).toHaveLength(1)
        expect(issuing.find(result => !result.success)).toMatchObject({
          success: false,
          error: { code: HaiIamError.INVALID_ARGUMENT.code },
        })
        expect(await getIam().apiKey.listApiKeys(user.id)).toMatchObject({
          success: true,
          data: { total: 2 },
        })
      })

      it('账号不存在时拒绝签发', async () => {
        expect(await getIam().apiKey.createApiKey('missing-owner', { name: 'unissued' })).toMatchObject({
          success: false,
          error: { code: HaiIamError.USER_NOT_FOUND.code },
        })
        expect(await getIam().apiKey.listApiKeys('missing-owner')).toMatchObject({
          success: true,
          data: { total: 0 },
        })
      })
    })

    describe('listApiKeys', () => {
      it('应分页列出用户的 API Key', async () => {
        const user = await registerUser('apikey_list_user')
        await getIam().apiKey.createApiKey(user.id, { name: 'key-1' })
        await getIam().apiKey.createApiKey(user.id, { name: 'key-2' })

        const result = await getIam().apiKey.listApiKeys(user.id)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.total).toBe(2)
          expect(result.data.items.length).toBe(2)
          const names = result.data.items.map(k => k.name).sort()
          expect(names).toEqual(['key-1', 'key-2'])
          // 不应含 keyHash
          for (const key of result.data.items) {
            expect('keyHash' in key).toBe(false)
          }
        }
      })

      it('应支持服务端分页与搜索', async () => {
        const user = await registerUser('apikey_page_user')
        await getIam().apiKey.createApiKey(user.id, { name: 'paged-alpha' })
        await getIam().apiKey.createApiKey(user.id, { name: 'paged-beta' })

        // 每页 1 条：总数应为 2，当前页只返回 1 条。
        const firstPage = await getIam().apiKey.listApiKeys(user.id, { page: 1, pageSize: 1 })
        expect(firstPage.success).toBe(true)
        if (firstPage.success) {
          expect(firstPage.data.total).toBe(2)
          expect(firstPage.data.items.length).toBe(1)
          expect(firstPage.data.page).toBe(1)
          expect(firstPage.data.pageSize).toBe(1)
        }

        // 按名称搜索：仅命中一条。
        const search = await getIam().apiKey.listApiKeys(user.id, { search: 'paged-beta' })
        expect(search.success).toBe(true)
        if (search.success) {
          expect(search.data.total).toBe(1)
          expect(search.data.items[0]?.name).toBe('paged-beta')
        }
      })

      it('无 API Key 的用户应返回空分页结果', async () => {
        const user = await registerUser('apikey_empty_user')
        const result = await getIam().apiKey.listApiKeys(user.id)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items).toEqual([])
          expect(result.data.total).toBe(0)
        }
      })
    })

    describe('getApiKey', () => {
      it('应返回 API Key 详情', async () => {
        const user = await registerUser('apikey_get_user')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'get-key' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        const result = await getIam().apiKey.getApiKey(createResult.data.apiKey.id)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data).not.toBeNull()
          expect(result.data!.name).toBe('get-key')
          expect(result.data!.id).toBe(createResult.data.apiKey.id)
        }
      })

      it('不存在的 ID 应返回 null', async () => {
        const result = await getIam().apiKey.getApiKey('non-existent-id')
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data).toBeNull()
        }
      })
    })

    it('删除本账号全部 API Key，保留其他用户的 Key', async () => {
      const iam = getIam()
      const owner = await registerUser('owner-delete')
      const other = await registerUser('other-delete')
      const first = await iam.apiKey.createApiKey(owner.id, { name: 'first' })
      const second = await iam.apiKey.createApiKey(owner.id, { name: 'second' })
      const retained = await iam.apiKey.createApiKey(other.id, { name: 'retained' })
      if (!first.success || !second.success || !retained.success)
        throw new Error('Expected issued API keys')
      expect((await iam.apiKey.verifyApiKey(first.data.rawKey)).success).toBe(true)
      expect((await iam.user.deleteUser(owner.id)).success).toBe(true)
      expect(await iam.apiKey.listApiKeys(owner.id)).toMatchObject({
        success: true,
        data: { total: 0 },
      })
      expect(await iam.apiKey.getApiKey(first.data.apiKey.id)).toMatchObject({ success: true, data: null })
      expect((await iam.apiKey.verifyApiKey(first.data.rawKey)).success).toBe(false)
      expect((await iam.apiKey.verifyApiKey(retained.data.rawKey)).success).toBe(true)
    })

    it('清理 API Key 失败时回滚账号、头像和角色', async () => {
      const iam = getIam()
      const owner = await registerUser('rollback-keys')
      const admin = await iam.authz.getRoleByCode('admin')
      if (!admin.success || !admin.data)
        throw new Error('Expected administrator role')
      const id = owner.id
      expect((await iam.user.replaceAvatar(id, '/original.png')).success).toBe(true)
      expect((await iam.user.updateUserWithRoles(id, {
        roleIds: [admin.data.id],
      })).success).toBe(true)
      const key = await iam.apiKey.createApiKey(id, { name: 'rollback' })
      if (!key.success)
        throw new Error(key.error.message)
      expect((await reldb.ddl.raw(`CREATE TRIGGER prevent_key_delete BEFORE DELETE ON hai_iam_api_keys
        BEGIN SELECT RAISE(ABORT, 'Injected key cleanup failure'); END`)).success).toBe(true)
      try {
        expect(await iam.user.deleteUser(id)).toMatchObject({
          success: false,
          error: { code: HaiIamError.REPOSITORY_ERROR.code },
        })
        expect(await iam.user.getUser(id, {
          include: ['roles'],
        })).toMatchObject({
          success: true,
          data: {
            avatarUrl: '/original.png',
            roles: [
              { id: admin.data.id },
            ],
          },
        })
        expect((await iam.apiKey.verifyApiKey(key.data.rawKey)).success).toBe(true)
      }
      finally {
        expect((await reldb.ddl.raw('DROP TRIGGER prevent_key_delete')).success).toBe(true)
      }
    })

    describe('revokeApiKey', () => {
      it('应成功吊销 API Key', async () => {
        const user = await registerUser('apikey_revoke_user')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'revoke-key' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        const revokeResult = await getIam().apiKey.revokeApiKey(createResult.data.apiKey.id)
        expect(revokeResult.success).toBe(true)

        // 吊销后应不再存在
        const getResult = await getIam().apiKey.getApiKey(createResult.data.apiKey.id)
        expect(getResult.success).toBe(true)
        if (getResult.success) {
          expect(getResult.data).toBeNull()
        }
      })
    })

    // =========================================================================
    // verifyApiKey
    // =========================================================================

    describe('verifyApiKey', () => {
      it('验证当前账户和有效权限，且不为程序调用创建会话', async () => {
        const owner = await registerUser('apikey_partner_reports')
        const permission = await getIam().authz.createPermission({ code: 'reports:read', name: 'Read reports', type: 'api' })
        if (!permission.success)
          throw new Error(permission.error.message)
        const role = await getIam().authz.createRole({
          code: 'partner-report-reader',
          name: 'Partner report reader',
          permissionIds: [permission.data.id],
        })
        if (!role.success)
          throw new Error(role.error.message)
        expect(await getIam().authz.assignRole(owner.id, role.data.id)).toMatchObject({ success: true })
        const scopes = ['reports:read', 'reports:write']
        const key = await getIam().apiKey.createApiKey(owner.id, { name: 'partner-reports', scopes })
        if (!key.success)
          throw new Error(key.error.message)
        expect(await getIam().apiKey.verifyApiKey(key.data.rawKey)).toMatchObject({
          success: true,
          data: {
            id: key.data.apiKey.id,
            userId: owner.id,
            scopes,
            permissions: ['reports:read'],
          },
        })
        expect(await getIam().session.deleteByUserId(owner.id)).toEqual({ success: true, data: 0 })

        expect(await getIam().authz.removeRole(owner.id, role.data.id)).toMatchObject({ success: true })
        expect(await getIam().apiKey.verifyApiKey(key.data.rawKey)).toMatchObject({
          success: true,
          data: { scopes, permissions: [] },
        })

        expect(await getIam().user.updateUser(owner.id, { accountStatus: 'dormant' })).toMatchObject({ success: true })
        expect(await getIam().apiKey.verifyApiKey(key.data.rawKey)).toMatchObject({
          success: false,
          error: { code: HaiIamError.ACCOUNT_UNAVAILABLE.code },
        })
      })

      it('有效 key 应返回 ApiKey 实体', async () => {
        const user = await registerUser('apikey_verify_user')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'verify-key' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        const result = await getIam().apiKey.verifyApiKey(createResult.data.rawKey)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.userId).toBe(user.id)
          expect(result.data.name).toBe('verify-key')
        }
      })

      it('无效 key 应返回 APIKEY_INVALID', async () => {
        const result = await getIam().apiKey.verifyApiKey('hai_invalidkey1234567890')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.APIKEY_INVALID.code)
        }
      })

      it('吊销后的 key 应返回 APIKEY_INVALID', async () => {
        const user = await registerUser('apikey_verify_revoked')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'r-key' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        await getIam().apiKey.revokeApiKey(createResult.data.apiKey.id)

        const result = await getIam().apiKey.verifyApiKey(createResult.data.rawKey)
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.APIKEY_INVALID.code)
        }
      })
    })

    // =========================================================================
    // loginWithApiKey
    // =========================================================================

    describe('loginWithApiKey', () => {
      it('受限 key 按用户权限交集授权，空 scopes 无操作权限，角色与刷新不能绕过', async () => {
        const subject = await registerUser('apikey_scoped_user')
        const read = await getIam().authz.createPermission({ code: 'sample:read', name: 'Read', type: 'api' })
        const write = await getIam().authz.createPermission({ code: 'sample:write', name: 'Write', type: 'api' })
        expect(read.success && write.success).toBe(true)
        if (!read.success || !write.success)
          return
        const role = await getIam().authz.createRole({
          code: 'scoped-role',
          name: 'Scoped',
          permissionIds: [read.data.id, write.data.id],
        })
        expect(role.success).toBe(true)
        if (!role.success)
          return
        expect((await getIam().authz.assignRole(subject.id, role.data.id)).success).toBe(true)
        const key = await getIam().apiKey.createApiKey(subject.id, {
          name: 'read-only',
          scopes: ['sample:read', 'other:write'],
        })
        expect(key.success).toBe(true)
        if (!key.success)
          return
        const login = await getIam().auth.loginWithApiKey({ key: key.data.rawKey })
        expect(login.success).toBe(true)
        if (!login.success)
          return
        expect(login.data.permissions).toEqual(['sample:read'])
        expect(login.data.roles).toEqual([])
        // 模拟角色同步把完整授权写回缓存，读取时仍须受 key 约束。
        expect((await getIam().session.patchUserSessions(subject.id, {
          roles: ['*'],
          permissions: ['sample:read', 'sample:write'],
        })).success).toBe(true)
        const verified = await getIam().session.verifyToken(login.data.tokens.accessToken)
        expect(verified.success).toBe(true)
        if (verified.success) {
          expect(verified.data.apiKeyId).toBe(key.data.apiKey.id)
          expect(verified.data.roles).toEqual([])
          expect(verified.data.permissions).toEqual(['sample:read'])
        }
        const refreshed = await getIam().session.refresh(login.data.tokens.refreshToken)
        expect(refreshed.success).toBe(true)
        if (refreshed.success) {
          const after = await getIam().auth.verifyToken(refreshed.data.accessToken)
          expect(after.success).toBe(true)
          if (after.success) {
            expect(after.data.roles).toEqual([])
            expect(after.data.permissions).not.toContain('*')
          }
        }
        const empty = await getIam().apiKey.createApiKey(subject.id, { name: 'identity-only' })
        expect(empty.success).toBe(true)
        if (empty.success) {
          const result = await getIam().auth.loginWithApiKey({ key: empty.data.rawKey })
          expect(result.success).toBe(true)
          if (result.success)
            expect(result.data.permissions).toEqual([])
        }
      })

      it('显式 * key 仍不超出主体权限，撤销使已签发 access 和 refresh 失效', async () => {
        const subject = await registerUser('apikey_bound_user')
        const key = await getIam().apiKey.createApiKey(subject.id, {
          name: 'bound',
          scopes: ['*'],
        })
        expect(key.success).toBe(true)
        if (!key.success)
          return
        const passwordLogin = await getIam().auth.login({ identifier: subject.username, password: TEST_PASSWORD })
        const login = await getIam().auth.loginWithApiKey({ key: key.data.rawKey })
        expect(passwordLogin.success && login.success).toBe(true)
        if (!passwordLogin.success || !login.success)
          return
        expect(login.data.permissions).toEqual(passwordLogin.data.permissions)
        expect(login.data.roles).toEqual(passwordLogin.data.roles)
        expect((await getIam().apiKey.revokeApiKey(key.data.apiKey.id)).success).toBe(true)
        const access = await getIam().session.verifyToken(login.data.tokens.accessToken)
        const refresh = await getIam().session.refresh(login.data.tokens.refreshToken)
        expect(access.success).toBe(false)
        expect(refresh.success).toBe(false)
        if (!access.success)
          expect(access.error.code).toBe(HaiIamError.APIKEY_INVALID.code)
        expect((await getIam().session.verifyToken(passwordLogin.data.tokens.accessToken)).success).toBe(true)
      })

      it('有效 API Key 应返回 user + accessToken', async () => {
        const user = await registerUser('apikey_login_user')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'login-key' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        const result = await getIam().auth.loginWithApiKey({ key: createResult.data.rawKey })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.user.id).toBe(user.id)
          expect(result.data.user.username).toBe('apikey_login_user')
          expect(result.data.tokens.accessToken).toBeTruthy()
        }
      })

      it('无效 API Key 应返回 APIKEY_INVALID', async () => {
        const result = await getIam().auth.loginWithApiKey({ key: 'hai_badkey99999999999999' })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.APIKEY_INVALID.code)
        }
      })

      it('吊销后 API Key 登录应返回 APIKEY_INVALID', async () => {
        const user = await registerUser('apikey_login_revoked')
        const createResult = await getIam().apiKey.createApiKey(user.id, { name: 'rk' })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        await getIam().apiKey.revokeApiKey(createResult.data.apiKey.id)

        const result = await getIam().auth.loginWithApiKey({ key: createResult.data.rawKey })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.APIKEY_INVALID.code)
        }
      })
    })

    // =========================================================================
    // API Key 过期
    // =========================================================================

    describe('apiKey 过期', () => {
      it('到达过期时刻即拒绝 key、派生 access 和 refresh', async () => {
        const user = await registerUser('apikey_expiry_boundary')
        const created = await getIam().apiKey.createApiKey(user.id, { name: 'expiry-boundary', expirationDays: 1 })
        expect(created.success).toBe(true)
        if (!created.success || !created.data.apiKey.expiresAt)
          throw new Error('Missing expiring API key')
        vi.useFakeTimers({
          toFake: ['Date'],
        })
        try {
          vi.setSystemTime(created.data.apiKey.expiresAt.getTime() - 1000)
          const login = await getIam().auth.loginWithApiKey({ key: created.data.rawKey })
          expect(login.success).toBe(true)
          if (!login.success)
            throw new Error(login.error.message)
          vi.setSystemTime(created.data.apiKey.expiresAt)
          for (const result of await Promise.all([
            getIam().apiKey.verifyApiKey(created.data.rawKey),
            getIam().auth.loginWithApiKey({ key: created.data.rawKey }),
            getIam().session.verifyToken(login.data.tokens.accessToken),
            getIam().session.refresh(login.data.tokens.refreshToken),
          ])) {
            expect(result).toMatchObject({
              success: false,
              error: { code: HaiIamError.APIKEY_EXPIRED.code },
            })
          }
        }
        finally {
          vi.useRealTimers()
        }
      })

      it('带 expirationDays 创建的 key 应有 expiresAt', async () => {
        const user = await registerUser('apikey_expiration_user')
        const result = await getIam().apiKey.createApiKey(user.id, {
          name: 'exp-key',
          expirationDays: 30,
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.apiKey.expiresAt).not.toBeNull()
          // 过期时间应在 29-31 天后（容差）
          const diffMs = result.data.apiKey.expiresAt!.getTime() - Date.now()
          const diffDays = diffMs / 86400000
          expect(diffDays).toBeGreaterThan(29)
          expect(diffDays).toBeLessThan(31)
        }
      })

      it('永不过期的 key expiresAt 应为 null', async () => {
        const user = await registerUser('apikey_no_exp_user')
        const result = await getIam().apiKey.createApiKey(user.id, { name: 'no-exp' })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.apiKey.expiresAt).toBeNull()
        }
      })
    })
  }

  defineIamSuite('sqlite+memory', sqliteMemoryEnv(), defineCommon, () => ({
    login: {
      password: true,
      otp: false,
      ldap: false,
      apikey: true,
    },
    apikey: { maxKeysPerUser: 2, defaultExpirationDays: 0, prefix: 'hai_' },
  }))

  defineIamSuite('PostgreSQL 并发删除', postgresRedisEnv, (getIam) => {
    it('并发签发 API Key 和删除账号不会留下孤立记录', async () => {
      const iam = getIam()
      const owner = await iam.user.register({ username: 'parallel-delete', password: TEST_PASSWORD })
      if (!owner.success)
        throw new Error(owner.error.message)
      const id = owner.data.user.id
      expect((await iam.apiKey.createApiKey(id, { name: 'first' })).success).toBe(true)
      const [issued, removed] = await Promise.all([
        iam.apiKey.createApiKey(id, { name: 'second' }),
        iam.user.deleteUser(id),
      ])
      expect(removed.success).toBe(true)
      if (!issued.success)
        expect(issued.error.code).toBe(HaiIamError.USER_NOT_FOUND.code)
      expect(await iam.apiKey.listApiKeys(id)).toMatchObject({
        success: true,
        data: { total: 0 },
      })
    })
  }, {
    login: { apikey: true },
  })
})
