import { cache } from '@h-ai/cache'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mysqlEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { HaiIamError, iam } from '../src/index.js'

let releaseDatabase: (() => Promise<void>) | undefined

beforeAll(async () => {
  const environment = await mysqlEnv()
  releaseDatabase = environment.release
  expect(await reldb.init(environment.config)).toMatchObject({ success: true })
  expect(await cache.init({ type: 'memory' })).toMatchObject({ success: true })
}, 150_000)

afterAll(async () => {
  try {
    await iam.close()
    await cache.close()
    await reldb.close()
  }
  finally {
    await releaseDatabase?.()
  }
})

it('initializes MySQL defaults and writes idempotent role permissions', async () => {
  expect(await iam.init({})).toMatchObject({ success: true })
  const admin = await iam.authz.getRoleByCode('admin')
  expect(admin.success && admin.data !== null).toBe(true)
  if (!admin.success || !admin.data)
    return
  expect(await iam.authz.getRolePermissions(admin.data.id)).toMatchObject({
    success: true,
    data: expect.arrayContaining([
      expect.objectContaining({ code: 'dashboard:view' }),
    ]),
  })

  const role = await iam.authz.createRole({ code: 'mysql-test-role', name: 'MySQL role' })
  const permission = await iam.authz.createPermission({ code: 'mysql-test:read', name: 'MySQL read' })
  expect(role.success && permission.success).toBe(true)
  if (!role.success || !permission.success)
    return
  expect(await iam.authz.assignPermissionToRole(role.data.id, permission.data.id)).toMatchObject({ success: true })
  expect(await iam.authz.assignPermissionToRole(role.data.id, permission.data.id)).toMatchObject({ success: true })
  expect(await iam.authz.getRolePermissions(role.data.id)).toMatchObject({
    success: true,
    data: [
      { id: permission.data.id },
    ],
  })
  expect(await iam.authz.updateRole(role.data.id, { permissionIds: [] })).toMatchObject({ success: true })
  expect(await iam.authz.getRolePermissions(role.data.id)).toMatchObject({ success: true, data: [] })
  expect(await iam.authz.updateRole(role.data.id, {
    permissionIds: [permission.data.id],
  })).toMatchObject({ success: true })
  expect(await iam.authz.getRolePermissions(role.data.id)).toMatchObject({
    success: true,
    data: [
      { id: permission.data.id },
    ],
  })
}, 30_000)

it('在 MySQL 唯一约束下并发分配邮箱并原子合并偏好', async () => {
  await iam.close()
  expect((await iam.init({})).success).toBe(true)
  const password = `P-${crypto.randomUUID()}-9a`
  const email = 'mysql-concurrent@example.invalid'
  const attempts = await Promise.all(['mysql-first', 'mysql-second'].map(username =>
    iam.user.register({ username, password, email })))
  expect(attempts.filter(result => result.success)).toHaveLength(1)
  const login = await iam.auth.login({ identifier: email, password })
  if (!login.success)
    throw new Error(login.error.code)
  const token = login.data.tokens.accessToken
  expect(await iam.user.updateCurrentUser(token, {
    email: email.toUpperCase(),
  })).toMatchObject({
    success: true,
    data: {
      email,
    },
  })
  expect(await iam.user.register({ username: 'mysql-third', password, email: ` ${email} ` })).toMatchObject({
    success: false,
    error: { code: HaiIamError.USER_ALREADY_EXISTS.code },
  })
  const writes = await Promise.all([
    iam.user.updateCurrentUser(token, {
      metadata: { theme: 'dark' },
    }),
    iam.user.updateCurrentUser(token, {
      metadata: { locale: 'ja-JP' },
    }),
  ])
  expect(writes.every(result => result.success)).toBe(true)
  expect(await iam.user.getCurrentUser(token)).toMatchObject({
    success: true,
    data: {
      metadata: { theme: 'dark', locale: 'ja-JP' },
    },
  })
}, 30_000)

it('在 MySQL 并发分配手机号时忽略分隔符，密码登录与重置按规范化邮箱匹配', async () => {
  await iam.close()
  let sent = 0
  expect((await iam.init({
    onPasswordResetRequest: async () => { sent++ },
  })).success).toBe(true)
  const password = `P-${crypto.randomUUID()}-9a`
  const attempts = await Promise.all(['+86 139-0013-9003', '+8613900139003'].map((phone, index) =>
    iam.user.register({ username: `mysql-phone-${index}`, phone, password })))
  expect(attempts.filter(result => result.success)).toHaveLength(1)
  expect(attempts.find(result => !result.success)?.error.code).toBe(HaiIamError.USER_ALREADY_EXISTS.code)
  const formatted = '+86-139 0013 9003'
  expect((await iam.auth.login({ identifier: formatted, password })).success).toBe(true)
  expect((await iam.user.requestPasswordReset(formatted)).success).toBe(true)
  expect(sent).toBe(1)
  const email = ' Caller@Example.invalid '
  const identifier = email.trim().toLowerCase()
  expect((await iam.user.register({ username: 'mysql-mail', email, password })).success).toBe(true)
  expect((await iam.auth.login({ identifier, password })).success).toBe(true)
  expect((await iam.user.requestPasswordReset(identifier)).success).toBe(true)
  expect(sent).toBe(2)
}, 30_000)

it('在 MySQL 删除账号时清理关联的 API Key', async () => {
  await iam.close()
  expect((await iam.init({
    login: { apikey: true },
  })).success).toBe(true)
  const account = await iam.user.register({ username: 'mysql-key-owner', password: `P-${crypto.randomUUID()}-9a` })
  if (!account.success)
    throw new Error(account.error.message)
  const id = account.data.user.id
  expect((await iam.apiKey.createApiKey(id, { name: 'existing' })).success).toBe(true)
  expect((await iam.user.deleteUser(id)).success).toBe(true)
  expect(await iam.apiKey.listApiKeys(id)).toMatchObject({
    success: true,
    data: { total: 0 },
  })
}, 30_000)

it('在 MySQL 跳过正在提交成功登录的账号，按数据库 UTC 时间复核休眠阈值', async () => {
  await iam.close()
  expect((await iam.init({
    accounts: { dormantAfterDays: 1 },
  })).success).toBe(true)
  const password = `P-${crypto.randomUUID()}-9a`
  const account = await iam.user.register({ username: 'mysql-active', password })
  if (!account.success)
    throw new Error(account.error.code)
  const id = account.data.user.id
  const expire = () => reldb.sql.execute('UPDATE hai_iam_users SET last_login_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 26 HOUR) WHERE id = ?', [id])
  expect((await expire()).success).toBe(true)
  const login = await reldb.tx.begin()
  if (!login.success)
    throw new Error(login.error.code)
  try {
    expect((await login.data.execute('UPDATE hai_iam_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [id])).success).toBe(true)
    expect(await iam.user.scanInactiveAccounts()).toEqual({ success: true, data: 0 })
    expect((await login.data.commit()).success).toBe(true)
  }
  catch (error) {
    await login.data.rollback()
    throw error
  }
  expect(await iam.user.scanInactiveAccounts()).toEqual({ success: true, data: 0 })
  expect((await iam.auth.login({ identifier: 'mysql-active', password })).success).toBe(true)
  expect((await expire()).success).toBe(true)
  expect(await iam.user.scanInactiveAccounts()).toEqual({ success: true, data: 1 })
  expect(await iam.user.getUser(id)).toMatchObject({
    success: true,
    data: { accountStatus: 'dormant' },
  })
}, 30_000)
