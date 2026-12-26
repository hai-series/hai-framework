/**
 * =============================================================================
 * @h-ai/iam - 会话管理测试
 * =============================================================================
 *
 * 覆盖范围：
 * - create + get：正常创建、获取、不存在令牌
 * - verifyToken：有效/无效/空令牌
 * - update：正常更新、不存在的令牌应返回 SESSION_NOT_FOUND
 * - delete：正常删除、不存在的令牌幂等删除
 * - deleteByUserId：多会话批量删除、无会话用户删除返回 0
 * - 创建会话时自定义 maxAge / source / data / 空 roles
 * - 滑动续期：get 更新 lastActiveAt
 * - 会话过期：短 maxAge 会话过期后 get 返回 null、verifyToken 返回 SESSION_INVALID
 * - 单设备登录：新登录使旧会话失效
 * - 登录后角色同步
 */

import type { IamFunctions } from '../src/iam-types.js'
import type { CreateSessionOptions } from '../src/session/iam-session-types.js'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HaiIamError } from '../src/iam-types.js'
import { createDbUserRepository } from '../src/user/iam-user-repository-user.js'
import { defineIamSuite, initIam, postgresRedisEnv, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

afterEach(() => vi.useRealTimers())

/** 使用真实持久用户创建会话，避免凭空构造不存在的账号。 */
async function createSession(target: IamFunctions, options: CreateSessionOptions) {
  const users = await createDbUserRepository()
  const existing = await users.findById(options.userId)
  if (!existing.success)
    throw new Error(existing.error.message)
  if (!existing.data) {
    const inserted = await users.create({ id: options.userId, username: options.userId, accountStatus: 'active' })
    if (!inserted.success)
      throw new Error(inserted.error.message)
  }
  return target.session.create(options)
}

describe('iam.session', () => {
  const defineCommon = (getIam: () => IamFunctions) => {
    // =========================================================================
    // 创建与获取会话
    // =========================================================================

    describe('create + get', () => {
      it('应创建会话并返回 Session 对象', async () => {
        const result = await createSession(getIam(), {
          userId: 'session-user-1',
          username: 'testuser',
          roles: ['role_a'],
          source: 'pc',
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.userId).toBe('session-user-1')
          expect(result.data.username).toBe('testuser')
          expect(result.data.roles).toContain('role_a')
          expect(result.data.accessToken).toBeTruthy()
          expect(result.data.createdAt).toBeInstanceOf(Date)
          expect(result.data.expiresAt).toBeInstanceOf(Date)
        }
      })

      it('get 应返回已创建的会话', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'session-user-2',
        })
        expect(createResult.success).toBe(true)
        if (!createResult.success)
          return

        const getResult = await getIam().session.get(createResult.data.accessToken)
        expect(getResult.success).toBe(true)
        if (getResult.success) {
          expect(getResult.data?.userId).toBe('session-user-2')
        }
      })

      it('get 不存在的令牌应返回 null', async () => {
        const result = await getIam().session.get('non-existent-token')
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data).toBeNull()
        }
      })
    })

    // =========================================================================
    // verifyToken
    // =========================================================================

    describe('verifyToken', () => {
      it('有效令牌应返回 Session', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'session-verify-user',
          roles: ['admin'],
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        const result = await getIam().session.verifyToken(createResult.data.accessToken)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.userId).toBe('session-verify-user')
        }
      })

      it('无效令牌应返回 SESSION_INVALID', async () => {
        const result = await getIam().session.verifyToken('invalid-token')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_INVALID.code)
        }
      })

      it('空字符串令牌应返回 SESSION_INVALID', async () => {
        const result = await getIam().session.verifyToken('')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_INVALID.code)
        }
      })
    })

    // =========================================================================
    // update
    // =========================================================================

    describe('update', () => {
      it('应能更新会话数据', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'session-update-user',
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        const updateResult = await getIam().session.update(
          createResult.data.accessToken,
          {
            data: { theme: 'dark' },
          },
          createResult.data.version,
        )
        expect(updateResult.success).toBe(true)

        const getResult = await getIam().session.get(createResult.data.accessToken)
        expect(getResult.success).toBe(true)
        if (getResult.success && getResult.data) {
          expect(getResult.data.data?.theme).toBe('dark')
        }
      })

      it('更新不存在的令牌应返回 SESSION_NOT_FOUND', async () => {
        const result = await getIam().session.update(
          'non-existent-token-for-update',
          {
            data: { foo: 'bar' },
          },
          'missing-version',
        )
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_NOT_FOUND.code)
        }
      })
    })

    // =========================================================================
    // delete
    // =========================================================================

    describe('delete', () => {
      it('删除会话后应无法获取', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'session-del-user',
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        const delResult = await getIam().session.delete(createResult.data.accessToken)
        expect(delResult.success).toBe(true)

        const getResult = await getIam().session.get(createResult.data.accessToken)
        expect(getResult.success).toBe(true)
        if (getResult.success) {
          expect(getResult.data).toBeNull()
        }
      })

      it('删除不存在的令牌应幂等成功', async () => {
        const result = await getIam().session.delete('not-exist-token-for-delete')
        expect(result.success).toBe(true)
      })
    })

    // =========================================================================
    // deleteByUserId
    // =========================================================================

    describe('deleteByUserId', () => {
      it('应删除指定用户的所有会话', async () => {
        const userId = 'session-del-all-user'

        const s1 = await createSession(getIam(), { userId })
        const s2 = await createSession(getIam(), { userId })
        expect(s1.success && s2.success).toBe(true)
        if (!s1.success || !s2.success)
          return

        const delResult = await getIam().session.deleteByUserId(userId)
        expect(delResult.success).toBe(true)

        const g1 = await getIam().session.get(s1.data.accessToken)
        const g2 = await getIam().session.get(s2.data.accessToken)
        expect(g1.success).toBe(true)
        expect(g2.success).toBe(true)
        if (g1.success)
          expect(g1.data).toBeNull()
        if (g2.success)
          expect(g2.data).toBeNull()
      })

      it('无会话的用户 deleteByUserId 应返回 0', async () => {
        const result = await getIam().session.deleteByUserId('user-with-no-sessions')
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data).toBe(0)
        }
      })
    })

    // =========================================================================
    // 创建会话额外选项
    // =========================================================================

    describe('create 额外选项', () => {
      it('创建会话时可传入 source 和 data', async () => {
        const result = await createSession(getIam(), {
          userId: 'session-opts-user',
          roles: ['r1'],
          source: 'android',
          data: { deviceId: 'abc123' },
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.source).toBe('android')
          expect(result.data.data?.deviceId).toBe('abc123')
        }
      })

      it('创建会话时可自定义 maxAge', async () => {
        const result = await createSession(getIam(), {
          userId: 'session-custom-maxage',
          maxAge: 60,
        })
        expect(result.success).toBe(true)
        if (result.success) {
          const ttlMs = result.data.expiresAt.getTime() - result.data.createdAt.getTime()
          expect(ttlMs).toBeLessThanOrEqual(61000)
          expect(ttlMs).toBeGreaterThanOrEqual(59000)
        }
      })

      it('创建会话时 roles 为空数组应成功', async () => {
        const result = await createSession(getIam(), {
          userId: 'session-empty-roles',
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.roles).toEqual([])
        }
      })
    })

    // =========================================================================
    // 滑动续期
    // =========================================================================

    describe('滑动续期', () => {
      let slidingIam: IamFunctions

      beforeAll(async () => {
        slidingIam = await initIam({
          session: { maxAge: 3600, sliding: true, touchMinInterval: 0 },
        })
      })

      afterAll(async () => {
        await initIam()
      })

      it('get 操作应更新 lastActiveAt', async () => {
        const createResult = await createSession(slidingIam, {
          userId: 'sliding-user',
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        const originalLastActive = createResult.data.lastActiveAt.getTime()

        vi.useFakeTimers({
          toFake: ['Date'],
        })
        vi.setSystemTime(originalLastActive + 50)

        const getResult = await slidingIam.session.get(createResult.data.accessToken)
        expect(getResult.success).toBe(true)
        if (getResult.success && getResult.data) {
          expect(getResult.data.lastActiveAt.getTime()).toBe(originalLastActive + 50)
        }
      })
    })

    // =========================================================================
    // 会话过期
    // =========================================================================

    describe('会话过期（短 maxAge）', () => {
      it('超过 maxAge 后会话应过期（get 返回 null）', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'expired-session-user',
          maxAge: 1,
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        // access 到期由持久记录判定；真实 Redis TTL 另有集成回归。
        vi.useFakeTimers({
          toFake: ['Date'],
        })
        vi.setSystemTime(createResult.data.expiresAt.getTime())

        const getResult = await getIam().session.get(createResult.data.accessToken)
        expect(getResult.success).toBe(true)
        if (getResult.success) {
          expect(getResult.data).toBeNull()
        }
      })

      it('超过 maxAge 后 verifyToken 应返回 SESSION_INVALID', async () => {
        const createResult = await createSession(getIam(), {
          userId: 'expired-verify-user',
          maxAge: 1,
        })
        if (!createResult.success)
          throw new Error(`Expected createResult to succeed, got ${createResult.error.code}`)

        vi.useFakeTimers({
          toFake: ['Date'],
        })
        vi.setSystemTime(createResult.data.expiresAt.getTime())

        const result = await getIam().session.verifyToken(createResult.data.accessToken)
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_INVALID.code)
        }
      })
    })

    // =========================================================================
    // 单设备登录
    // =========================================================================

    describe('单设备登录', () => {
      let singleIam: IamFunctions

      beforeAll(async () => {
        singleIam = await initIam({
          session: { maxAge: 3600, sliding: false, singleDevice: true },
        })
      })

      afterAll(async () => {
        await initIam()
      })

      it('新登录应使旧会话失效', async () => {
        await singleIam.user.register({
          username: 'single_device_user',
          password: TEST_PASSWORD,
        })

        const login1 = await singleIam.auth.login({
          identifier: 'single_device_user',
          password: TEST_PASSWORD,
        })
        expect(login1.success).toBe(true)
        if (!login1.success)
          return

        const login2 = await singleIam.auth.login({
          identifier: 'single_device_user',
          password: TEST_PASSWORD,
        })
        expect(login2.success).toBe(true)
        if (!login2.success)
          return

        const verify1 = await singleIam.auth.verifyToken(login1.data.tokens.accessToken)
        expect(verify1.success).toBe(false)

        const verify2 = await singleIam.auth.verifyToken(login2.data.tokens.accessToken)
        expect(verify2.success).toBe(true)
      })
    })

    // =========================================================================
    // 登录后会话包含角色
    // =========================================================================

    describe('登录后会话角色同步', () => {
      it('登录创建的会话应包含用户角色', async () => {
        const role = await getIam().authz.createRole({ code: 'session_role', name: '会话角色' })
        if (!role.success)
          throw new Error(`Expected role to succeed, got ${role.error.code}`)

        const regResult = await getIam().user.register({
          username: 'session_role_user',
          password: TEST_PASSWORD,
        })
        if (!regResult.success)
          throw new Error(`Expected regResult to succeed, got ${regResult.error.code}`)

        await getIam().authz.assignRole(regResult.data.user.id, role.data.id)

        const loginResult = await getIam().auth.login({
          identifier: 'session_role_user',
          password: TEST_PASSWORD,
        })
        expect(loginResult.success).toBe(true)
        if (!loginResult.success)
          return

        const session = await getIam().auth.verifyToken(loginResult.data.tokens.accessToken)
        expect(session.success).toBe(true)
        if (session.success) {
          expect(session.data.roles).toContain(role.data.code)
        }
      })

      it('assignRole 后已有会话应实时同步新角色', async () => {
        const regResult = await getIam().user.register({
          username: 'session_sync_user',
          password: TEST_PASSWORD,
        })
        if (!regResult.success)
          throw new Error(`Expected regResult to succeed, got ${regResult.error.code}`)

        const loginResult = await getIam().auth.login({
          identifier: 'session_sync_user',
          password: TEST_PASSWORD,
        })
        if (!loginResult.success)
          throw new Error(`Expected loginResult to succeed, got ${loginResult.error.code}`)

        const role = await getIam().authz.createRole({ code: 'sync_new_role', name: '同步角色' })
        if (!role.success)
          throw new Error(`Expected role to succeed, got ${role.error.code}`)
        await getIam().authz.assignRole(regResult.data.user.id, role.data.id)

        const session = await getIam().auth.verifyToken(loginResult.data.tokens.accessToken)
        expect(session.success).toBe(true)
        if (session.success) {
          expect(session.data.roles).toContain(role.data.code)
        }
      })
    })
  }

  defineIamSuite('sqlite+memory', sqliteMemoryEnv(), getIam => defineCommon(getIam))
  defineIamSuite('postgres+redis', postgresRedisEnv, getIam => defineCommon(getIam))
})
