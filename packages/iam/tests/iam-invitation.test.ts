/** 管理端初始设密邀请短期单用，IAM 用户表保存凭据散列。 */
import type { User } from '../src/index.js'
import { reldb } from '@h-ai/reldb'
import { expect, it } from 'vitest'
import { HaiIamError } from '../src/index.js'
import { createDbUserRepository } from '../src/user/iam-user-repository-user.js'
import { defineIamSuite, initIam, postgresRedisEnv, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

function tests() {
  it.each([
    [
      'phone',
      ' - -- ',
      '+86 139-0013-9042',
      '+8613900139042',
    ],
    [
      'email',
      '   ',
      ' Invitee@Example.org ',
      'invitee@example.org',
    ],
  ] as const)('邀请目标 %s 规范化后为空时不创建账号，修正后可直接重试', async (mode, empty, valid, expected) => {
    const deliveries: Array<string | undefined> = []
    const iam = await initIam({
      initialCredentials: { enabled: true },
      passwordReset: { mode },
      onPasswordResetRequest: async (user) => { deliveries.push(user[mode]) },
    })
    const username = `invite-retry-${mode}`
    for (const value of [undefined, empty, 'invalid']) {
      expect(await iam.user.inviteUser({ username, [mode]: value })).toMatchObject({
        success: false,
        error: { code: HaiIamError.INVALID_ARGUMENT.code },
      })
    }
    expect(deliveries).toEqual([])
    expect(await iam.user.listUsers({ search: username })).toMatchObject({
      success: true,
      data: { total: 0 },
    })
    expect((await iam.user.inviteUser({ username, [mode]: valid })).success).toBe(true)
    expect(deliveries).toEqual([expected])
  })

  it('角色写失败不创建账户或发送邀请，发送时可读取已提交的角色', async () => {
    const deliveredFor: string[] = []
    const iam = await initIam({
      initialCredentials: { enabled: true },
      onPasswordResetRequest: async (user) => {
        const roles = await iam.authz.getUserRoles(user.id)
        expect(roles).toMatchObject({
          success: true,
          data: [
            { code: 'invited-assigned-role' },
          ],
        })
        deliveredFor.push(user.id)
      },
    })
    const username = `role-invite-${crypto.randomUUID()}`
    const input = { username, email: `${username}@example.com` }
    expect(await iam.user.inviteUser(input, {
      roleIds: ['missing-role'],
    })).toMatchObject({
      success: false,
      error: { code: HaiIamError.ROLE_NOT_FOUND.code },
    })
    expect(deliveredFor).toEqual([])
    expect(await iam.user.listUsers({ search: username })).toMatchObject({
      success: true,
      data: { total: 0 },
    })

    const role = await iam.authz.createRole({ code: 'invited-assigned-role', name: 'Invited' })
    expect(role.success).toBe(true)
    if (!role.success)
      return
    const invited = await iam.user.inviteUser(input, {
      roleIds: [role.data.id],
    })
    expect(invited.success).toBe(true)
    if (invited.success)
      expect(deliveredFor).toEqual([invited.data.user.id])
  })

  it('关闭或缺少发送能力时不创建半成品账号', async () => {
    const iam = await initIam()
    const username = `off-${crypto.randomUUID()}`
    expect((await iam.user.inviteUser({ username, email: 'alice@example.com' })).success).toBe(false)
    await initIam({
      initialCredentials: { enabled: true },
    })
    expect((await iam.user.inviteUser({ username, email: 'alice@example.com' })).success).toBe(false)
    expect(await (await createDbUserRepository()).findByUsername(username)).toMatchObject({ success: true, data: null })
  })

  it('每个邀请独立且短期单用，接收人选好密码后才能登录', async () => {
    const delivered: { user: User, token: string }[] = []
    const iam = await initIam({
      initialCredentials: { enabled: true },
      passwordReset: { tokenExpiresIn: 300 },
      onPasswordResetRequest: async (user, token) => {
        delivered.push({ user, token })
      },
    })
    for (let index = 0; index < 2; index++) {
      const created = await iam.user.inviteUser({ username: `invite-${crypto.randomUUID()}`, email: `alice-${index}@example.com` })
      expect(created.success).toBe(true)
      if (created.success)
        expect(created.data.user).not.toHaveProperty('password')
    }
    expect(delivered).toHaveLength(2)
    expect(delivered[0]!.token).not.toBe(delivered[1]!.token)
    const first = delivered[0]!
    expect((await iam.auth.login({ identifier: first.user.username, password: TEST_PASSWORD })).success).toBe(false)
    const row = await reldb.sql.get<{ reset_hash: string, password_hash: string }>('SELECT reset_hash, password_hash FROM hai_iam_users WHERE id = ?', [first.user.id])
    expect(row.success).toBe(true)
    if (row.success) {
      expect(row.data?.reset_hash).not.toBe(first.token)
      expect(row.data?.password_hash).not.toContain(first.token)
    }
    expect((await iam.user.confirmPasswordReset(first.token, 'SelectedPassword123!')).success).toBe(true)
    expect((await iam.user.confirmPasswordReset(first.token, 'OtherPassword123!')).success).toBe(false)
    expect((await iam.auth.login({ identifier: first.user.username, password: 'SelectedPassword123!' })).success).toBe(true)
    // 最终提交使用数据库时钟；把第二条测试邀请设为已过期，不能用进程假时间冒充数据库时间。
    expect((await reldb.sql.execute('UPDATE hai_iam_users SET reset_expires_at = ? WHERE id = ?', [Date.now() - 1000, delivered[1]!.user.id])).success).toBe(true)
    expect((await iam.user.confirmPasswordReset(delivered[1]!.token, 'SelectedPassword123!')).success).toBe(false)
  })

  it('投递未知明确返回失败并保留已创建账号，不能回滚可能已送达的凭据', async () => {
    const iam = await initIam({
      initialCredentials: { enabled: true },
      onPasswordResetRequest: async () => {
        throw new Error('Provider timeout')
      },
    })
    const username = `unknown-${crypto.randomUUID()}`
    expect((await iam.user.inviteUser({ username, email: 'unknown@example.com' })).success).toBe(false)
    const existing = await (await createDbUserRepository()).findByUsername(username)
    expect(existing.success && existing.data?.username).toBe(username)
    expect((await iam.auth.login({ identifier: username, password: TEST_PASSWORD })).success).toBe(false)
  })
}

defineIamSuite('invitation sqlite+memory', sqliteMemoryEnv(), tests)
defineIamSuite('invitation postgres+redis', postgresRedisEnv, tests)
