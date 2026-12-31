import type { IamFunctions } from '../src/iam-types.js'
import { reldb } from '@h-ai/reldb'
import { describe, expect, it, vi } from 'vitest'
import { HaiIamError } from '../src/index.js'
import { defineIamSuite, initIam, postgresRedisEnv, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

describe('iam.user current profile operations', () => {
  const defineCurrentProfileSuite = (getIam: () => IamFunctions) => {
    it('changeCurrentUserPassword should change password by access token', async () => {
      await getIam().user.register({
        username: 'current_pwd_user',
        password: TEST_PASSWORD,
      })

      const loginResult = await getIam().auth.login({
        identifier: 'current_pwd_user',
        password: TEST_PASSWORD,
      })
      expect(loginResult.success).toBe(true)
      if (!loginResult.success) {
        return
      }

      const changed = await getIam().user.changeCurrentUserPassword(
        loginResult.data.tokens.accessToken,
        TEST_PASSWORD,
        'NewPass789!',
      )
      expect(changed.success).toBe(true)

      const oldLogin = await getIam().auth.login({
        identifier: 'current_pwd_user',
        password: TEST_PASSWORD,
      })
      expect(oldLogin.success).toBe(false)

      const newLogin = await getIam().auth.login({
        identifier: 'current_pwd_user',
        password: 'NewPass789!',
      })
      expect(newLogin.success).toBe(true)
    })

    it('updateCurrentUser should update displayName', async () => {
      await getIam().user.register({
        username: 'current_update_user',
        password: TEST_PASSWORD,
      })

      const loginResult = await getIam().auth.login({
        identifier: 'current_update_user',
        password: TEST_PASSWORD,
      })
      expect(loginResult.success).toBe(true)
      if (!loginResult.success) {
        return
      }

      const updated = await getIam().user.updateCurrentUser(loginResult.data.tokens.accessToken, {
        displayName: 'New Display Name',
      })
      expect(updated.success).toBe(true)
      if (updated.success) {
        expect(updated.data.displayName).toBe('New Display Name')
      }
    })

    it('本人和管理员更新按键合并扩展属性，只有 null 删除键', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'merge-profile', password: TEST_PASSWORD })
      if (!login.success)
        throw new Error(login.error.message)
      const token = login.data.tokens.accessToken
      expect(await iam.user.updateCurrentUser(token, {
        metadata: { theme: 'light', source: 'test' },
      }))
        .toMatchObject({
          success: true,
          data: {
            metadata: { theme: 'light', source: 'test' },
          },
        })
      const writes = await Promise.all([
        iam.user.updateCurrentUser(token, {
          metadata: { theme: 'dark' },
        }),
        iam.user.updateCurrentUser(token, {
          metadata: { locale: 'en-US' },
          displayName: 'New',
        }),
      ])
      expect(writes.every(result => result.success)).toBe(true)
      expect(await iam.user.getCurrentUser(token)).toMatchObject({
        success: true,
        data: {
          displayName: 'New',
          metadata: { theme: 'dark', locale: 'en-US', source: 'test' },
        },
      })
      const unchanged = await iam.user.updateCurrentUser(token, { metadata: {} })
      expect(unchanged.success && unchanged.data.metadata).toEqual({ theme: 'dark', locale: 'en-US', source: 'test' })
      const removed = await iam.user.updateCurrentUser(token, {
        metadata: { source: null },
      })
      expect(removed.success && removed.data.metadata).toEqual({ theme: 'dark', locale: 'en-US' })
      const edited = await iam.user.updateUser(login.data.user.id, {
        metadata: { theme: 'light' },
      })
      expect(edited.success && edited.data.metadata).toEqual({ theme: 'light', locale: 'en-US' })
    })

    it('普通资料不能改头像，也不部分应用同次请求中的其他字段', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'profile-only', password: TEST_PASSWORD })
      if (!login.success)
        throw new Error(login.error.message)
      const { user, tokens } = login.data
      for (const field of ['avatar', 'avatarUrl']) {
        const profile = { [field]: '/extra.png', displayName: 'Rejected' }
        expect((await iam.user.updateCurrentUser(tokens.accessToken, profile)).success).toBe(false)
        expect((await iam.user.updateUser(user.id, profile)).success).toBe(false)
        expect((await iam.user.updateUserWithRoles(user.id, { profile })).success).toBe(false)
      }
      const current = await iam.user.getUser(user.id)
      expect(current.success && current.data?.displayName).toBe(user.displayName)
    })

    it('并发替换头像按事务顺序返回实际被替换的地址', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'avatar-replacement', password: TEST_PASSWORD })
      if (!login.success)
        throw new Error(login.error.code)
      const id = login.data.user.id
      const first = '/assets/original.png'
      expect(await iam.user.replaceAvatar(id, ' ')).toMatchObject({
        success: false,
        error: { code: HaiIamError.INVALID_ARGUMENT.code },
      })
      expect(await iam.user.replaceAvatar('missing-account', first)).toMatchObject({
        success: false,
        error: { code: HaiIamError.USER_NOT_FOUND.code },
      })
      const initial = await iam.user.replaceAvatar(id, first)
      expect(initial.success && initial.data.previousAvatarUrl).toBeUndefined()
      const unchanged = await iam.user.replaceAvatar(id, first)
      expect(unchanged.success && unchanged.data.previousAvatarUrl).toBeUndefined()
      const candidates = ['/assets/next.png', '/assets/last.png']
      const writes = await Promise.all(candidates.map(url => iam.user.replaceAvatar(id, url)))
      const current = await iam.user.getCurrentUser(login.data.tokens.accessToken)
      if (!current.success)
        throw new Error(current.error.code)
      expect(candidates).toContain(current.data.avatarUrl)
      const replaced = writes.map((result) => {
        if (!result.success)
          throw new Error(result.error.code)
        return result.data.previousAvatarUrl
      })
      expect(replaced.sort()).toEqual([
        first,
        ...candidates.filter(url => url !== current.data.avatarUrl),
      ].sort())
    })

    it('自助更换头像要求令牌仍有效且属于目标账号', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'avatar-session', password: TEST_PASSWORD })
      const other = await iam.user.register({ username: 'avatar-other', password: TEST_PASSWORD })
      if (!login.success || !other.success)
        throw new Error('Expected two distinct accounts')
      const { user, tokens } = login.data
      const options = { accessToken: tokens.accessToken }
      const url = '/assets/avatar-session.png'
      expect((await iam.user.replaceAvatar(other.data.user.id, url, options)).success).toBe(false)
      expect((await iam.user.replaceAvatar(user.id, url, options)).success).toBe(true)
      expect((await iam.auth.logout(tokens.accessToken)).success).toBe(true)
      expect((await iam.user.replaceAvatar(user.id, '/assets/late.png', options)).success).toBe(false)
      expect(await iam.user.getUser(user.id)).toMatchObject({
        success: true,
        data: { avatarUrl: url },
      })
      const target = await iam.user.getUser(other.data.user.id)
      expect(target.success && !target.data?.avatarUrl).toBe(true)
    })

    it('并发换图与删除只返回各自真正解除绑定的头像', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'remove-avatar', password: TEST_PASSWORD })
      if (!login.success)
        throw new Error(login.error.message)
      const { user, tokens } = login.data
      const first = '/assets/old.png'
      const next = '/assets/new.png'
      expect((await iam.user.replaceAvatar(user.id, first)).success).toBe(true)
      const [upload, removed] = await Promise.all([
        iam.user.replaceAvatar(user.id, next),
        iam.user.deleteUser(user.id),
      ])
      if (upload.success)
        expect(upload.data.previousAvatarUrl).toBe(first)
      else
        expect(upload.error.code).toBe(HaiIamError.USER_NOT_FOUND.code)
      expect(removed).toMatchObject({
        success: true,
        data: {
          previousAvatarUrl: upload.success ? next : first,
        },
      })
      expect(await iam.user.getUser(user.id)).toMatchObject({ success: true, data: null })
      expect((await iam.auth.verifyToken(tokens.accessToken)).success).toBe(false)
      expect(await iam.user.deleteUser(user.id)).toMatchObject({
        success: false,
        error: { code: HaiIamError.USER_NOT_FOUND.code },
      })
      const another = await iam.user.register({ username: 'plain-removal', password: TEST_PASSWORD })
      if (!another.success)
        throw new Error(another.error.message)
      expect(await iam.user.deleteUser(another.data.user.id)).toEqual({
        success: true,
        data: { previousAvatarUrl: undefined },
      })
    })

    it('删除提交前失败时保留账号、头像和会话', async () => {
      const iam = getIam()
      const login = await iam.auth.registerAndLogin({ username: 'rollback-avatar', password: TEST_PASSWORD })
      if (!login.success)
        throw new Error(login.error.message)
      const { user, tokens } = login.data
      const url = '/assets/retained.png'
      expect((await iam.user.replaceAvatar(user.id, url)).success).toBe(true)
      const wrap = reldb.tx.wrapResult.bind(reldb.tx)
      const transaction = vi.spyOn(reldb.tx, 'wrapResult')
      try {
        transaction.mockImplementationOnce(callback => wrap(async (tx) => {
          const result = await callback(tx)
          if (!result.success)
            return result
          throw new Error('Injected failure before committing user deletion')
        }))
        expect(await iam.user.deleteUser(user.id)).toMatchObject({
          success: false,
          error: { code: HaiIamError.REPOSITORY_ERROR.code },
        })
        expect(await iam.user.getCurrentUser(tokens.accessToken)).toMatchObject({
          success: true,
          data: { avatarUrl: url },
        })
      }
      finally {
        transaction.mockRestore()
      }
    })

    it('updates contact credentials and verification state in the same profile transaction', async () => {
      const iam = await initIam({
        onPasswordResetRequest: async () => {},
      })
      const login = await iam.auth.registerAndLogin({
        username: 'contact-update',
        email: 'original@example.invalid',
        phone: '13900139001',
        password: TEST_PASSWORD,
      })
      expect(login.success).toBe(true)
      if (!login.success)
        return
      const { user, tokens } = login.data
      expect(await iam.user.updateUser(user.id, { emailVerified: true, phoneVerified: true })).toMatchObject({ success: true })
      expect(await iam.user.updateCurrentUser(tokens.accessToken, { email: 'Original@EXAMPLE.INVALID' })).toMatchObject({
        success: true,
        data: { emailVerified: true, phoneVerified: true },
      })
      expect(await iam.user.requestPasswordReset(user.username)).toMatchObject({ success: true })

      expect(await iam.user.updateCurrentUser(tokens.accessToken, { email: 'current@example.invalid' })).toMatchObject({
        success: true,
        data: { email: 'current@example.invalid', emailVerified: false, phoneVerified: true },
      })
      expect(await reldb.sql.get('SELECT reset_hash, reset_expires_at FROM hai_iam_users WHERE id = ?', [user.id])).toMatchObject({
        success: true,
        data: { reset_hash: null, reset_expires_at: null },
      })
      expect((await iam.auth.verifyToken(tokens.accessToken)).success).toBe(false)
      expect((await iam.auth.login({ identifier: user.username, password: TEST_PASSWORD })).success).toBe(true)
    })
  }

  defineIamSuite('sqlite+memory', sqliteMemoryEnv(), getIam => defineCurrentProfileSuite(getIam))
  defineIamSuite('postgres+redis', postgresRedisEnv, getIam => defineCurrentProfileSuite(getIam))
})
