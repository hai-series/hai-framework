/** OTP 使用发码时已确定的联系方式与账号，首登写入用户和默认角色。 */
import { cache } from '@h-ai/cache'
import { reldb } from '@h-ai/reldb'
import { expect, it, vi } from 'vitest'
import { HaiIamError } from '../src/index.js'
import { defineIamSuite, initIam, postgresRedisEnv, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

function tests() {
  it.each([
    ['email', 'otp-reuse@example.invalid'],
    ['phone', '+8613900139041'],
  ] as const)('验证码首登使用独立用户名，解绑后可用同一 %s 注册新账号', async (channel, identifier) => {
    let code = ''
    const receive = async (_to: string, value: string) => {
      code = value
    }
    const iam = await initIam({
      otp: { resendInterval: 30 },
      onOtpSendEmail: receive,
      onOtpSendSms: receive,
    })
    async function firstLogin() {
      code = ''
      expect((await iam.auth.sendOtp(identifier)).success).toBe(true)
      expect(code).not.toBe('')
      const login = await iam.auth.loginWithOtp({ identifier, code })
      if (!login.success)
        throw new Error(login.error.message)
      const user = login.data.user
      expect(user[channel]).toBe(identifier)
      expect(user.username).toMatch(/^\w{3,20}$/)
      expect(user.username).not.toContain(identifier)
      return user
    }
    const first = await firstLogin()
    expect((await iam.user.updateUser(first.id, { [channel]: '' })).success).toBe(true)
    // 仅推进发送冷却时钟，保留上次挑战的真实消费状态。
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 31_000)
    try {
      const second = await firstLogin()
      expect(second.id).not.toBe(first.id)
      expect(second.username).not.toBe(first.username)
      const original = await iam.user.getUser(first.id)
      expect(original.success && original.data?.username).toBe(first.username)
      expect(original.success && original.data?.[channel]).toBeUndefined()
    }
    finally {
      clock.mockRestore()
    }
  })

  it('注册、创建和换绑按规范化手机号查重，允许原账号改格式和解绑', async () => {
    const send = vi.fn(async () => {})
    const iam = await initIam({ otp: {}, onOtpSendSms: send })
    const phone = '+86 139-0013-9002'
    const compact = '+8613900139002'
    const first = await iam.auth.registerAndLogin({ username: 'phone-owner', phone, password: TEST_PASSWORD })
    const second = await iam.user.createUser({ username: 'phone-other', password: TEST_PASSWORD })
    if (!first.success || !second.success)
      throw new Error('Expected two distinct users')
    const taken = {
      success: false,
      error: {
        code: HaiIamError.USER_ALREADY_EXISTS.code,
        publicExt: { field: 'phone' },
      },
    }
    expect(await iam.user.register({ username: 'phone-repeat', phone: compact, password: TEST_PASSWORD })).toMatchObject(taken)
    expect(await iam.user.createUser({ username: 'phone-create', phone, password: TEST_PASSWORD })).toMatchObject(taken)
    expect(await iam.user.updateUserWithRoles(second.data.user.id, {
      profile: { phone: compact, displayName: 'Not committed' },
    })).toMatchObject(taken)
    const other = await iam.user.getUser(second.data.user.id)
    expect(other.success && !other.data?.phone && !other.data?.displayName).toBe(true)
    const token = first.data.tokens.accessToken
    expect((await iam.user.updateCurrentUser(token, { phone: compact })).success).toBe(true)
    expect((await iam.auth.sendOtp(phone)).success).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    expect((await iam.user.updateCurrentUser(token, { phone: '' })).success).toBe(true)
    expect((await iam.user.updateUser(second.data.user.id, { phone })).success).toBe(true)
  })

  it('密码登录和找回密码按规范化手机号定位账号，精确用户名优先且空值不匹配', async () => {
    const reset = vi.fn(async () => {})
    const iam = await initIam({ onPasswordResetRequest: reset })
    const phone = '+86 139-0013-9006'
    const compact = '+8613900139006'
    const registered = await iam.user.register({ username: 'phone-password', phone, password: TEST_PASSWORD })
    if (!registered.success)
      throw new Error(registered.error.message)
    const owner = registered.data.user
    expect(await iam.auth.login({ identifier: compact, password: TEST_PASSWORD })).toMatchObject({
      success: true,
      data: {
        user: { id: owner.id, phone: compact },
      },
    })
    expect((await iam.user.requestPasswordReset(' +86 139 0013-9006 ')).success).toBe(true)
    expect(reset).toHaveBeenCalledWith(expect.objectContaining({ id: owner.id }), expect.any(String), expect.any(Object))
    const exact = await iam.user.register({ username: compact, password: TEST_PASSWORD })
    if (!exact.success)
      throw new Error(exact.error.message)
    expect(await iam.auth.login({ identifier: compact, password: TEST_PASSWORD })).toMatchObject({
      success: true,
      data: {
        user: { id: exact.data.user.id },
      },
    })
    expect((await iam.user.requestPasswordReset(compact)).success).toBe(true)
    expect(reset).toHaveBeenLastCalledWith(expect.objectContaining({ id: exact.data.user.id }), expect.any(String), expect.any(Object))
    expect((await iam.user.updateUser(owner.id, { phone: '' })).success).toBe(true)
    expect((await iam.user.requestPasswordReset('')).success).toBe(true)
    expect(reset).toHaveBeenCalledTimes(2)
  })

  it('密码登录与重置匹配大小写和空白不同的邮箱，用户名仍按原值匹配', async () => {
    const reset = vi.fn(async () => {})
    const iam = await initIam({ onPasswordResetRequest: reset })
    const email = 'Member_1@Example.invalid'
    const created = await iam.user.register({ username: 'contact-login', email, password: TEST_PASSWORD })
    if (!created.success)
      throw new Error(created.error.message)
    const identifier = ` ${email.toLowerCase()} `
    expect(await iam.auth.login({ identifier, password: TEST_PASSWORD })).toMatchObject({
      success: true,
      data: {
        user: {
          id: created.data.user.id,
          email: email.toLowerCase(),
        },
      },
    })
    expect((await iam.user.requestPasswordReset(email.toLowerCase())).success).toBe(true)
    expect(reset).toHaveBeenCalledTimes(1)
    expect(reset).toHaveBeenCalledWith(expect.objectContaining({ id: created.data.user.id }), expect.any(String), expect.any(Object))
    expect((await iam.user.requestPasswordReset('MemberX1@example.invalid')).success).toBe(true)
    expect(reset).toHaveBeenCalledTimes(1)
    const username = 'NameOnly@example.invalid'
    expect((await iam.user.register({ username, password: TEST_PASSWORD })).success).toBe(true)
    expect((await iam.auth.login({ identifier: username, password: TEST_PASSWORD })).success).toBe(true)
    expect((await iam.auth.login({
      identifier: username.toLowerCase(),
      password: TEST_PASSWORD,
    })).success).toBe(false)
  })

  it('注册和换绑按 OTP 规则匹配邮箱，存储小写值并允许本人调整大小写', async () => {
    const send = vi.fn(async () => {})
    const iam = await initIam({ otp: {}, onOtpSendEmail: send })
    const email = 'Editor_1@Example.invalid'
    const original = await iam.user.register({ username: 'editor', email, password: TEST_PASSWORD })
    if (!original.success)
      throw new Error(original.error.code)
    const conflict = {
      success: false,
      error: {
        code: HaiIamError.USER_ALREADY_EXISTS.code,
        publicExt: { field: 'email' },
      },
    }
    expect(await iam.user.register({
      username: 'another',
      email: email.toLowerCase(),
      password: TEST_PASSWORD,
    })).toMatchObject(conflict)
    const other = await iam.user.createUser({ username: 'other', email: 'editorx1@example.invalid', password: TEST_PASSWORD })
    if (!other.success)
      throw new Error(other.error.code)
    expect(await iam.user.updateUser(other.data.user.id, { email: ` ${email.toUpperCase()} ` })).toMatchObject(conflict)
    expect(await iam.user.getUser(original.data.user.id)).toMatchObject({
      success: true,
      data: {
        email: email.toLowerCase(),
      },
    })
    expect(await iam.user.updateUser(original.data.user.id, {
      email: email.toUpperCase(),
    })).toMatchObject({ success: true })
    expect((await iam.auth.sendOtp(email.toLowerCase())).success).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('数据库拒绝重复联系方式，解绑存为 NULL 后允许多个未绑定账号和重新分配', async () => {
    const iam = await initIam({})
    const email = 'owner@example.invalid'
    const phone = '+8613800138000'
    const first = await iam.user.register({
      username: 'first-owner',
      email,
      phone,
      password: TEST_PASSWORD,
    })
    const second = await iam.user.register({ username: 'second-owner', password: TEST_PASSWORD })
    if (!first.success || !second.success)
      throw new Error('Expected two distinct users')
    const id = second.data.user.id
    expect((await reldb.sql.execute('UPDATE hai_iam_users SET email = ? WHERE id = ?', [email, id])).success).toBe(false)
    expect((await reldb.sql.execute('UPDATE hai_iam_users SET phone = ? WHERE id = ?', [phone, id])).success).toBe(false)
    expect((await iam.user.updateUser(first.data.user.id, { email: '', phone: '' })).success).toBe(true)
    for (const userId of [first.data.user.id, id]) {
      expect(await reldb.sql.get('SELECT email, phone FROM hai_iam_users WHERE id = ?', [userId])).toMatchObject({
        success: true,
        data: { email: null, phone: null },
      })
    }
    expect((await iam.user.updateUser(id, { email, phone })).success).toBe(true)
  })

  it('登录与发码共用规范化联系方式，返回数据库中的规范化值', async () => {
    let emailCode = ''
    let phoneCode = ''
    const iam = await initIam({
      otp: {},
      onOtpSendEmail: async (_identifier, code) => { emailCode = code },
      onOtpSendSms: async (_identifier, code) => { phoneCode = code },
    })
    const registered = await iam.user.register({
      username: 'otp-contact-owner',
      email: 'Alice@Example.invalid',
      phone: '+86 139-0013-9001',
      password: TEST_PASSWORD,
    })
    if (!registered.success)
      throw new Error(registered.error.message)
    const user = registered.data.user
    expect(user).toMatchObject({ email: 'alice@example.invalid', phone: '+8613900139001' })

    expect((await iam.auth.sendOtp('ALICE@example.invalid')).success).toBe(true)
    const challenge = await cache.kv.get<{ subject: { userId: string } }>('hai:iam:otp:alice@example.invalid')
    expect(challenge).toMatchObject({
      success: true,
      data: {
        subject: {
          userId: user.id,
          credentialVersion: expect.any(String),
        },
      },
    })
    expect(await iam.auth.loginWithOtp({ identifier: 'alice@example.invalid', code: emailCode })).toMatchObject({
      success: true,
      data: {
        user: { id: user.id, email: user.email },
      },
    })

    expect((await iam.auth.sendOtp('+8613900139001')).success).toBe(true)
    expect(await iam.auth.loginWithOtp({ identifier: '+86 13900139001', code: phoneCode })).toMatchObject({
      success: true,
      data: {
        user: { id: user.id, phone: user.phone },
      },
    })
  })

  it('注册挑战明确标记首次注册，默认角色不可用时不保留用户', async () => {
    let code = ''
    const iam = await initIam({
      otp: {},
      rbac: { enabled: true, defaultRole: 'unavailable-default-otp-role' },
      onOtpSendEmail: async (_identifier, value) => { code = value },
    })
    const identifier = 'otp-unavailable-role@example.invalid'
    expect((await iam.auth.sendOtp(identifier)).success).toBe(true)
    expect(await cache.kv.get(`hai:iam:otp:${identifier}`)).toMatchObject({
      success: true,
      data: { subject: null },
    })
    expect(await iam.auth.loginWithOtp({ identifier, code })).toMatchObject({
      success: false,
      error: { code: HaiIamError.ROLE_NOT_FOUND.code },
    })
    expect(await iam.user.listUsers({ search: identifier })).toMatchObject({
      success: true,
      data: { items: [] },
    })
  })
}

defineIamSuite('OTP 主体绑定 sqlite+memory', sqliteMemoryEnv(), tests)
defineIamSuite('OTP 主体绑定 postgres+redis', postgresRedisEnv, tests)
