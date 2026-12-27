import { cache } from '@h-ai/cache'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { mysqlEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { iam } from '../src/index.js'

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
