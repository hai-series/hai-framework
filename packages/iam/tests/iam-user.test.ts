/**
 * =============================================================================
 * @h-ai/iam - 用户管理测试
 * =============================================================================
 *
 * 覆盖范围：
 * - register：正常注册、重复用户名/邮箱、弱密码、空密码、可选字段、注册禁用
 * - validatePassword：强密码、弱密码、空密码、边界长度、超最大长度
 * - getUser / getCurrentUser / listUsers（含分页边界）
 * - updateUser：正常更新、空更新、多字段更新、用户不存在
 * - changePassword：正确/错误旧密码、弱新密码、用户不存在
 * - requestPasswordReset / confirmPasswordReset：桩实现行为
 * - 自定义密码策略配置：requireSpecialChar、自定义 minLength
 */

import type { IamFunctions } from '../src/iam-types.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HaiIamError } from '../src/iam-types.js'
import { defineIamSuite, initIam, sqliteMemoryEnv, TEST_PASSWORD, WEAK_PASSWORD } from './helpers/iam-test-suite.js'

describe('iam.user', () => {
  const defineCommon = (getIam: () => IamFunctions) => {
    // =========================================================================
    // 注册
    // =========================================================================

    describe('register', () => {
      it('正常注册应返回用户信息', async () => {
        const result = await getIam().user.register({
          username: 'user_reg_ok',
          email: 'user_reg_ok@test.com',
          password: TEST_PASSWORD,
          displayName: '注册测试',
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.user.username).toBe('user_reg_ok')
          expect(result.data.user.email).toBe('user_reg_ok@test.com')
          expect(result.data.user.displayName).toBe('注册测试')
          expect(result.data.user.accountStatus).toBe('active')
          expect(result.data.user.id).toBeTruthy()
          expect(result.data.user.createdAt).toBeInstanceOf(Date)
          expect(result.data.user.updatedAt).toBeInstanceOf(Date)
        }
      })

      it('注册时可传入 phone 和 metadata', async () => {
        const result = await getIam().user.register({
          username: 'user_with_phone',
          password: TEST_PASSWORD,
          phone: '13800138000',
          metadata: { source: 'test' },
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.user.username).toBe('user_with_phone')
        }
      })

      it('重复用户名应返回 USER_ALREADY_EXISTS', async () => {
        await getIam().user.register({ username: 'user_dup', password: TEST_PASSWORD })
        const result = await getIam().user.register({ username: 'user_dup', password: TEST_PASSWORD })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.USER_ALREADY_EXISTS.code)
        }
      })

      it('重复邮箱应返回 USER_ALREADY_EXISTS', async () => {
        await getIam().user.register({
          username: 'user_dup_email_1',
          email: 'dup@test.com',
          password: TEST_PASSWORD,
        })
        const result = await getIam().user.register({
          username: 'user_dup_email_2',
          email: 'dup@test.com',
          password: TEST_PASSWORD,
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.USER_ALREADY_EXISTS.code)
        }
      })

      it('并发注册相同邮箱时只有一个账号落库', async () => {
        const iam = getIam()
        const email = 'concurrent@example.invalid'
        const results = await Promise.all(['first', 'second'].map(name =>
          iam.user.register({ username: `concurrent_${name}`, email, password: TEST_PASSWORD })))
        expect(results.filter(result => result.success)).toHaveLength(1)
        expect(results.find(result => !result.success)).toMatchObject({
          error: { code: HaiIamError.USER_ALREADY_EXISTS.code },
        })
        expect(await iam.user.listUsers({ search: email })).toMatchObject({
          success: true,
          data: { total: 1 },
        })
      })

      it('弱密码应返回 PASSWORD_POLICY_VIOLATION', async () => {
        const result = await getIam().user.register({
          username: 'user_weak_pwd',
          password: WEAK_PASSWORD,
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('纯小写密码应返回 PASSWORD_POLICY_VIOLATION', async () => {
        const result = await getIam().user.register({
          username: 'user_lowercase_pwd',
          password: 'alllowercase1',
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('无数字密码应返回 PASSWORD_POLICY_VIOLATION', async () => {
        const result = await getIam().user.register({
          username: 'user_nodigit_pwd',
          password: 'NoDigitPassword',
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('不传 email 也应能注册成功', async () => {
        const result = await getIam().user.register({
          username: 'user_no_email',
          password: TEST_PASSWORD,
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.user.email).toBeUndefined()
        }
      })

      it('空密码注册应返回 PASSWORD_POLICY_VIOLATION', async () => {
        const result = await getIam().user.register({
          username: 'user_empty_pwd',
          password: '',
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })
    })

    // =========================================================================
    // 注册禁用
    // =========================================================================

    describe('register（禁用注册）', () => {
      let noRegIam: IamFunctions

      beforeAll(async () => {
        noRegIam = await initIam({
          register: { enabled: false, defaultAccountStatus: 'active' },
        })
      })

      afterAll(async () => {
        await initIam()
      })

      it('注册关闭时应返回 REGISTER_DISABLED', async () => {
        const result = await noRegIam.user.register({
          username: 'noreg',
          password: TEST_PASSWORD,
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.REGISTER_DISABLED.code)
        }
      })
    })

    // =========================================================================
    // 注册默认禁用用户
    // =========================================================================

    describe('register（新用户默认禁用）', () => {
      let disabledByDefaultIam: IamFunctions

      beforeAll(async () => {
        disabledByDefaultIam = await initIam({
          register: { enabled: true, defaultAccountStatus: 'dormant' },
        })
      })

      afterAll(async () => {
        await initIam()
      })

      it('新注册用户默认休眠，等待管理员激活', async () => {
        const result = await disabledByDefaultIam.user.register({
          username: 'disabled_by_default',
          password: TEST_PASSWORD,
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.user.accountStatus).toBe('dormant')
        }
      })
    })

    // =========================================================================
    // validatePassword
    // =========================================================================

    describe('validatePassword', () => {
      it('强密码应通过', () => {
        const result = getIam().user.validatePassword(TEST_PASSWORD)
        expect(result.success).toBe(true)
      })

      it('弱密码应返回 PASSWORD_POLICY_VIOLATION', () => {
        const result = getIam().user.validatePassword(WEAK_PASSWORD)
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('空密码应不通过', () => {
        const result = getIam().user.validatePassword('')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('缺少大写字母应不通过', () => {
        const result = getIam().user.validatePassword('lowercase123')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('缺少小写字母应不通过', () => {
        const result = getIam().user.validatePassword('UPPERCASE123')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('缺少数字应不通过', () => {
        const result = getIam().user.validatePassword('NoDigitsHere')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('恰好满足最低长度(8)的密码应通过', () => {
        const result = getIam().user.validatePassword('Abcdef1x')
        expect(result.success).toBe(true)
      })

      it('长度不足应不通过', () => {
        const result = getIam().user.validatePassword('Ab1defg')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('超过最大长度(128)应不通过', () => {
        const longPwd = `Aa1${'x'.repeat(126)}`
        const result = getIam().user.validatePassword(longPwd)
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })
    })

    // =========================================================================
    // 自定义密码策略
    // =========================================================================

    describe('validatePassword（自定义密码策略）', () => {
      let specialCharIam: IamFunctions

      beforeAll(async () => {
        specialCharIam = await initIam({
          password: {
            minLength: 10,
            requireSpecialChar: true,
          },
        })
      })

      afterAll(async () => {
        await initIam()
      })

      it('无特殊字符时应返回 PASSWORD_POLICY_VIOLATION', () => {
        const result = specialCharIam.user.validatePassword('TestPass123')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('包含特殊字符且满足长度应通过', () => {
        const result = specialCharIam.user.validatePassword('TestPass!23')
        expect(result.success).toBe(true)
      })

      it('长度不足 10 应不通过', () => {
        const result = specialCharIam.user.validatePassword('Test!2abc')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })
    })

    // =========================================================================
    // getUser
    // =========================================================================

    describe('getUser', () => {
      it('通过 ID 获取正确的用户且不返回 passwordHash', async () => {
        const regResult = await getIam().user.register({
          username: 'user_get_by_id',
          password: TEST_PASSWORD,
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const result = await getIam().user.getUser(regResult.data.user.id)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data?.username).toBe('user_get_by_id')
          expect(result.data).not.toHaveProperty('passwordHash')
        }
      })

      it('不存在的 ID 应返回 null', async () => {
        const result = await getIam().user.getUser('nonexistent-id')
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data).toBeNull()
        }
      })
    })

    // =========================================================================
    // getCurrentUser
    // =========================================================================

    describe('getCurrentUser', () => {
      it('通过有效令牌应返回当前用户', async () => {
        await getIam().user.register({
          username: 'user_current',
          password: TEST_PASSWORD,
        })
        const loginResult = await getIam().auth.login({
          identifier: 'user_current',
          password: TEST_PASSWORD,
        })
        expect(loginResult.success).toBe(true)
        if (!loginResult.success)
          return

        const result = await getIam().user.getCurrentUser(loginResult.data.tokens.accessToken)
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.username).toBe('user_current')
          expect(result.data.id).toBeTruthy()
        }
      })

      it('无效令牌应返回错误', async () => {
        const result = await getIam().user.getCurrentUser('bad-token')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_INVALID.code)
        }
      })

      it('空令牌应返回错误', async () => {
        const result = await getIam().user.getCurrentUser('')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.SESSION_INVALID.code)
        }
      })
    })

    // =========================================================================
    // listUsers
    // =========================================================================

    describe('listUsers', () => {
      it('分页列表有实际数据且每项均不返回 passwordHash', async () => {
        const created = await getIam().user.createUser({ username: 'pagination_local', password: TEST_PASSWORD })
        expect(created.success).toBe(true)
        const result = await getIam().user.listUsers({ page: 1, pageSize: 10 })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items).toBeInstanceOf(Array)
          expect(typeof result.data.total).toBe('number')
          expect(result.data.total).toBeGreaterThan(0)
          expect(result.data.items.length).toBeGreaterThan(0)
          for (const user of result.data.items)
            expect(user).not.toHaveProperty('passwordHash')
          expect(result.data.items[0]).not.toHaveProperty('authSource')
          expect(result.data.page).toBe(1)
          expect(result.data.pageSize).toBe(10)
        }
      })

      it('不传参数应使用默认分页', async () => {
        const result = await getIam().user.listUsers()
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items).toBeInstanceOf(Array)
        }
      })

      it('pageSize=1 应只返回一条记录', async () => {
        const result = await getIam().user.listUsers({ page: 1, pageSize: 1 })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items.length).toBeLessThanOrEqual(1)
          expect(result.data.pageSize).toBe(1)
        }
      })

      it('超出范围的页码应返回空列表', async () => {
        const result = await getIam().user.listUsers({ page: 9999, pageSize: 10 })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items).toHaveLength(0)
        }
      })

      it('search 应支持包含下划线的用户名精确过滤', async () => {
        const username = 'search_user_exact'
        const registerResult = await getIam().user.register({
          username,
          email: 'search_user_exact@test.com',
          password: TEST_PASSWORD,
        })
        expect(registerResult.success).toBe(true)
        if (!registerResult.success)
          return

        const result = await getIam().user.listUsers({ page: 1, pageSize: 20, search: username })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.items.some(user => user.username === username)).toBe(true)
        }
      })

      it('应按指定字段和方向执行服务端排序', async () => {
        const result = await getIam().user.listUsers({
          page: 1,
          pageSize: 100,
          sortBy: 'username',
          sortDirection: 'desc',
        })
        expect(result.success).toBe(true)
        if (result.success) {
          const usernames = result.data.items.map(user => user.username)
          expect(usernames).toEqual([...usernames].sort((left, right) => right.localeCompare(left)))
        }
      })
    })

    // =========================================================================
    // updateUser
    // =========================================================================

    describe('updateUser', () => {
      it('应能更新用户 displayName', async () => {
        const regResult = await getIam().user.register({
          username: 'user_update',
          password: TEST_PASSWORD,
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const result = await getIam().user.updateUser(regResult.data.user.id, {
          displayName: '新名称',
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.displayName).toBe('新名称')
          expect(result.data.username).toBe('user_update')
        }
      })

      it('不存在的用户应返回 USER_NOT_FOUND', async () => {
        const result = await getIam().user.updateUser('nonexistent-user-id', {
          displayName: 'xxx',
        })
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.USER_NOT_FOUND.code)
        }
      })

      it('空更新应返回当前用户（无修改）', async () => {
        const regResult = await getIam().user.register({
          username: 'user_empty_update',
          password: TEST_PASSWORD,
        })
        if (!regResult.success)
          throw new Error(`Expected regResult to succeed, got ${regResult.error.code}`)

        const result = await getIam().user.updateUser(regResult.data.user.id, {})
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.username).toBe('user_empty_update')
        }
      })

      it('应能同时更新 displayName 和 metadata', async () => {
        const regResult = await getIam().user.register({
          username: 'user_update_multi',
          password: TEST_PASSWORD,
        })
        if (!regResult.success)
          throw new Error(`Expected regResult to succeed, got ${regResult.error.code}`)

        const result = await getIam().user.updateUser(regResult.data.user.id, {
          displayName: '多字段更新',
          metadata: { key: 'value' },
        })
        expect(result.success).toBe(true)
        if (result.success) {
          expect(result.data.displayName).toBe('多字段更新')
        }
      })
    })

    // =========================================================================
    // changePassword
    // =========================================================================

    describe('changePassword', () => {
      it('正确旧密码应成功修改', async () => {
        const newPass = 'NewPassword456'
        const regResult = await getIam().user.register({
          username: 'user_chpwd',
          password: TEST_PASSWORD,
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const changeResult = await getIam().user.changePassword(
          regResult.data.user.id,
          TEST_PASSWORD,
          newPass,
        )
        expect(changeResult.success).toBe(true)

        const loginResult = await getIam().auth.login({
          identifier: 'user_chpwd',
          password: newPass,
        })
        expect(loginResult.success).toBe(true)
      })

      it('使用旧密码登录应失败', async () => {
        const regResult = await getIam().user.register({
          username: 'user_chpwd_old_fail',
          password: TEST_PASSWORD,
        })
        if (!regResult.success)
          throw new Error(`Expected regResult to succeed, got ${regResult.error.code}`)

        await getIam().user.changePassword(
          regResult.data.user.id,
          TEST_PASSWORD,
          'NewStrongPwd789',
        )

        const loginResult = await getIam().auth.login({
          identifier: 'user_chpwd_old_fail',
          password: TEST_PASSWORD,
        })
        expect(loginResult.success).toBe(false)
      })

      it('旧密码错误应返回 INVALID_CREDENTIALS', async () => {
        const regResult = await getIam().user.register({
          username: 'user_chpwd_wrong',
          password: TEST_PASSWORD,
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const result = await getIam().user.changePassword(
          regResult.data.user.id,
          'WrongOldPass123',
          'NewPassword789',
        )
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.INVALID_CREDENTIALS.code)
        }
      })

      it('新密码不满足策略应返回 PASSWORD_POLICY_VIOLATION', async () => {
        const regResult = await getIam().user.register({
          username: 'user_chpwd_weak',
          password: TEST_PASSWORD,
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const result = await getIam().user.changePassword(
          regResult.data.user.id,
          TEST_PASSWORD,
          WEAK_PASSWORD,
        )
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.PASSWORD_POLICY_VIOLATION.code)
        }
      })

      it('用户不存在应返回 USER_NOT_FOUND', async () => {
        const result = await getIam().user.changePassword(
          'nonexistent-user-id',
          TEST_PASSWORD,
          'NewPassword789',
        )
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.USER_NOT_FOUND.code)
        }
      })
    })

    // =========================================================================
    // requestPasswordReset / confirmPasswordReset
    // =========================================================================

    describe('requestPasswordReset / confirmPasswordReset', () => {
      it('未配置重置通知时统一返回 PASSWORD_RESET_DISABLED', async () => {
        const result = await getIam().user.requestPasswordReset('any@test.com')
        expect(result).toMatchObject({
          success: false,
          error: { code: HaiIamError.PASSWORD_RESET_DISABLED.code },
        })
      })

      it('confirmPasswordReset 使用无效令牌应返回 RESET_TOKEN_INVALID', async () => {
        const result = await getIam().user.confirmPasswordReset('fake-token', 'NewPass123')
        expect(result.success).toBe(false)
        if (!result.success) {
          expect(result.error.code).toBe(HaiIamError.RESET_TOKEN_INVALID.code)
        }
      })

      it('完整密码重置流程（通过回调捕获令牌）', async () => {
        // 通过回调捕获明文令牌（DB 中存储的是哈希值）
        let capturedToken = ''
        const resetIam = await initIam({
          onPasswordResetRequest: async (_user, token) => {
            capturedToken = token
          },
        })

        // 注册用户
        const regResult = await resetIam.user.register({
          username: 'reset_test_user',
          email: 'reset@test.com',
          password: 'OldPass123',
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        // 用旧密码登录以确认可用
        const loginResult = await resetIam.auth.login({
          identifier: 'reset_test_user',
          password: 'OldPass123',
        })
        expect(loginResult.success).toBe(true)

        // 请求重置
        const requestResult = await resetIam.user.requestPasswordReset('reset@test.com')
        expect(requestResult.success).toBe(true)
        expect(capturedToken).toBeTruthy()

        // 用捕获的明文令牌确认重置
        const confirmResult = await resetIam.user.confirmPasswordReset(capturedToken, 'NewPass456!')
        expect(confirmResult.success).toBe(true)

        // 旧密码登录应失败
        const oldLoginResult = await resetIam.auth.login({
          identifier: 'reset_test_user',
          password: 'OldPass123',
        })
        expect(oldLoginResult.success).toBe(false)

        // 新密码应可登录
        const newLoginResult = await resetIam.auth.login({
          identifier: 'reset_test_user',
          password: 'NewPass456!',
        })
        expect(newLoginResult.success).toBe(true)

        // 还原默认配置
        await initIam()
      })

      it('已使用令牌不可重复使用', async () => {
        let capturedToken = ''
        const resetIam = await initIam({
          onPasswordResetRequest: async (_user, token) => {
            capturedToken = token
          },
        })

        // 注册用户
        const regResult = await resetIam.user.register({
          username: 'reset_reuse_user',
          email: 'resetreuse@test.com',
          password: 'OldPass123',
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        // 请求重置
        await resetIam.user.requestPasswordReset('resetreuse@test.com')
        expect(capturedToken).toBeTruthy()

        // 第一次确认应成功
        const firstConfirm = await resetIam.user.confirmPasswordReset(capturedToken, 'NewPass456!')
        expect(firstConfirm.success).toBe(true)

        // 第二次确认应失败（令牌已使用/删除）
        const secondConfirm = await resetIam.user.confirmPasswordReset(capturedToken, 'AnotherPass789!')
        expect(secondConfirm.success).toBe(false)
        if (!secondConfirm.success) {
          expect(secondConfirm.error.code).toBe(HaiIamError.RESET_TOKEN_INVALID.code)
        }

        // 还原默认配置
        await initIam()
      })

      it('再次请求密码重置应使旧令牌失效', async () => {
        const capturedTokens: string[] = []
        const resetIam = await initIam({
          onPasswordResetRequest: async (_user, token) => {
            capturedTokens.push(token)
          },
        })

        const regResult = await resetIam.user.register({
          username: 'reset_latest_only_user',
          email: 'resetlatest@test.com',
          password: 'OldPass123',
        })
        expect(regResult.success).toBe(true)
        if (!regResult.success)
          return

        const firstRequest = await resetIam.user.requestPasswordReset('resetlatest@test.com')
        const secondRequest = await resetIam.user.requestPasswordReset('resetlatest@test.com')
        expect(firstRequest.success).toBe(true)
        expect(secondRequest.success).toBe(true)
        expect(capturedTokens).toHaveLength(2)

        const oldTokenResult = await resetIam.user.confirmPasswordReset(capturedTokens[0], 'NewestPass456!')
        expect(oldTokenResult.success).toBe(false)
        if (!oldTokenResult.success) {
          expect(oldTokenResult.error.code).toBe(HaiIamError.RESET_TOKEN_INVALID.code)
        }

        const latestTokenResult = await resetIam.user.confirmPasswordReset(capturedTokens[1], 'NewestPass456!')
        expect(latestTokenResult.success).toBe(true)

        await initIam()
      })
    })
  }

  defineIamSuite('sqlite+memory', sqliteMemoryEnv(), getIam => defineCommon(getIam))
})
