import type { Buffer } from 'node:buffer'
/** 多个独立 Node 进程共享 PostgreSQL/Redis，验证跨节点限制。 */
// 独立 worker 加载本包 dist；turbo.json 要求先完成本包 build，避免其他依赖构建清理产物时读取。
import type { IamConfigInput } from '../src/iam-types.js'
import type { PostgresContainerLease } from './helpers/postgres-container.js'
import type { RedisContainerLease } from './helpers/redis-container.js'
import { spawn } from 'node:child_process'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { cache } from '@h-ai/cache'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { HaiIamError, iam } from '../src/index.js'
import { expectAccountLocked } from './helpers/iam-test-suite.js'
import { acquirePostgresContainer } from './helpers/postgres-container.js'
import { acquireRedisContainer } from './helpers/redis-container.js'

let pg: PostgresContainerLease
let redis: RedisContainerLease
let db: Parameters<typeof reldb.init>[0]
let cacheConfig: Parameters<typeof cache.init>[0]
const settings: IamConfigInput = {
  otp: {},
  security: { maxLoginAttempts: 3, lockoutDuration: 60 },
}
let code = ''
let token = ''
beforeAll(async () => {
  ;[pg, redis] = await Promise.all([
    acquirePostgresContainer(),
    acquireRedisContainer(),
  ])
  db = {
    type: 'postgresql',
    host: pg.host,
    port: pg.port,
    database: pg.database,
    user: pg.user,
    password: pg.password,
  }
  cacheConfig = { type: 'redis', host: redis.host, port: redis.port }
  expect((await reldb.init(db)).success).toBe(true)
  expect((await cache.init(cacheConfig)).success).toBe(true)
  expect((await iam.init({
    ...settings,
    onOtpSendEmail: async (_id, value) => {
      code = value
    },
    onPasswordResetRequest: async (_user, value) => {
      token = value
    },
  })).success).toBe(true)
}, 300_000)
afterAll(async () => {
  await iam.close()
  await cache.close()
  await reldb.close()
  await pg?.release()
  await redis?.release()
}, 300_000)

function worker(input: object, workerSettings: IamConfigInput = settings): Promise<{ success: boolean, code?: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      fileURLToPath(new URL('./helpers/iam-security-worker.mjs', import.meta.url)),
    ], {
      env: {
        ...process.env,
        ...('tz' in input && typeof input.tz === 'string' && { TZ: input.tz }),
        IAM_SECURITY_WORKER_INPUT: JSON.stringify({
          db,
          cache: cacheConfig,
          iam: workerSettings,
          ...input,
        }),
      },
      windowsHide: true,
    })
    let output = ''
    let diagnostics = ''
    child.stdout.on('data', (data: Buffer) => {
      output += data.toString()
    })
    child.stderr.on('data', (data: Buffer) => {
      diagnostics += data.toString()
    })
    child.on('error', reject)
    child.on('exit', (status) => {
      if (status !== 0)
        reject(new Error(`IAM security worker exited (${status}): ${diagnostics.slice(-1000)}`))
      else resolve(JSON.parse(output))
    })
  })
}

it('独立节点并发引导只建一个管理员，重复引导不改密', async () => {
  const password = `P-${crypto.randomUUID()}-9a`
  const results = await Promise.all([
    worker({ operation: 'bootstrap', password }),
    worker({ operation: 'bootstrap', password }),
  ])
  expect(results.every(result => result.success)).toBe(true)
  expect(await iam.user.bootstrapAdministrator({ password: `P-${crypto.randomUUID()}-9a` })).toEqual({ success: true, data: false })
  expect((await iam.auth.login({ identifier: 'admin', password })).success).toBe(true)
  expect(await iam.user.listUsers({ page: 1, pageSize: 10 })).toMatchObject({
    success: true,
    data: { total: 1 },
  })
})

it('并发创建和换绑按规范化邮箱只允许一个账号成功', async () => {
  const password = `P-${crypto.randomUUID()}-9a`
  const users = await Promise.all(['first', 'second'].map(username => iam.user.createUser({ username, password })))
  const email = 'shared@example.invalid'
  const updates = users.map((created, index) => {
    if (!created.success)
      throw new Error(created.error.message)
    const address = index === 0
      ? email
      : ` ${email.toUpperCase()} `
    return iam.user.updateUser(created.data.user.id, { email: address })
  })
  const results = await Promise.all([
    ...updates,
    iam.user.register({ username: 'third', password, email: 'Shared@example.invalid' }),
  ])
  expect(results.filter(result => result.success)).toHaveLength(1)
  expect(results.filter(result => !result.success).map(result => result.error.code)).toEqual([
    HaiIamError.USER_ALREADY_EXISTS.code,
    HaiIamError.USER_ALREADY_EXISTS.code,
  ])
  expect(await reldb.sql.query('SELECT id FROM hai_iam_users WHERE LOWER(TRIM(email)) = ?', [email])).toMatchObject({
    success: true,
    data: [
      {
        id: expect.any(String),
      },
    ],
  })
})

it('并发注册与换绑按去除空白和连字符的手机号互斥', async () => {
  const password = `P-${crypto.randomUUID()}-9a`
  const existing = await iam.user.createUser({ username: 'phone-edit', password })
  if (!existing.success)
    throw new Error(existing.error.message)
  const results = await Promise.all([
    iam.user.updateUser(existing.data.user.id, { phone: '+86 139-0013-9010' }),
    iam.user.register({ username: 'phone-register', phone: '+8613900139010', password }),
  ])
  expect(results.filter(result => result.success)).toHaveLength(1)
  expect(results.find(result => !result.success)?.error.code).toBe(HaiIamError.USER_ALREADY_EXISTS.code)
  const rows = await reldb.sql.query('SELECT id FROM hai_iam_users WHERE REPLACE(REPLACE(phone, \' \', \'\'), \'-\', \'\') = ?', ['+8613900139010'])
  expect(rows.success && rows.data.length).toBe(1)
})

it('异时区扫描按数据库 UTC 时钟判定闲置，不会提前休眠', async () => {
  const created = await iam.user.register({ username: 'utc-clock', password: `P-${crypto.randomUUID()}-9a` })
  if (!created.success)
    throw new Error(created.error.code)
  const id = created.data.user.id
  for (const hours of [20, 26]) {
    expect((await reldb.sql.execute('UPDATE hai_iam_users SET last_login_at = (clock_timestamp() AT TIME ZONE \'UTC\') - ? * interval \'1 hour\' WHERE id = ?', [hours, id])).success).toBe(true)
    expect(await worker({ operation: 'scan', tz: 'Asia/Shanghai' }, {
      ...settings,
      accounts: { dormantAfterDays: 1 },
    })).toMatchObject({ success: true })
    expect(await iam.user.getUser(id)).toMatchObject({
      success: true,
      data: {
        accountStatus: hours === 20
          ? 'active'
          : 'dormant',
      },
    })
  }
})

it('独立节点累计错误密码达到统一锁定阈值', async () => {
  expect((await iam.user.register({ username: 'distributed-password', password: 'Password123' })).success).toBe(true)
  const results = await Promise.all(Array.from({ length: 6 }, () => worker({
    operation: 'password',
    credentials: { identifier: 'distributed-password', password: 'wrong' },
  })))
  expect(results.every(result => !result.success)).toBe(true)
  expect(await iam.auth.login({ identifier: 'distributed-password', password: 'Password123' })).toMatchObject({
    success: false,
    error: { code: HaiIamError.INVALID_CREDENTIALS.code },
  })
  await expectAccountLocked('distributed-password')
}, 60_000)

it('独立节点仅有一次 OTP 消费和一次发送成功', async () => {
  expect((await iam.auth.sendOtp('distributed-otp@example.com')).success).toBe(true)
  const contenders = 6
  // 重放仍须失败。阈值高于并发数，避免重放先锁定账号而干扰有效验证码的会话签发。
  const otpSettings: IamConfigInput = {
    ...settings,
    security: { ...settings.security, maxLoginAttempts: contenders + 1 },
  }
  const results = await Promise.all(Array.from({ length: contenders }, () => worker({
    operation: 'otp',
    credentials: { identifier: 'distributed-otp@example.com', code },
  }, otpSettings)))
  expect(results.filter(result => result.success), JSON.stringify(results)).toHaveLength(1)
  const sent = await Promise.all(Array.from({ length: contenders }, () => worker({ operation: 'send', identifier: 'distributed-send@example.com' }, otpSettings)))
  expect(sent.filter(result => result.success)).toHaveLength(1)
}, 60_000)

it('独立节点同时重置同一令牌只允许一次成功', async () => {
  await iam.user.register({ username: 'distributed-reset', password: 'Password123' })
  await iam.user.requestPasswordReset('distributed-reset')
  const results = await Promise.all(Array.from({ length: 6 }, () => worker({ operation: 'reset', token, password: 'NewPassword456' })))
  expect(results.filter(result => result.success)).toHaveLength(1)
  expect((await iam.auth.login({ identifier: 'distributed-reset', password: 'NewPassword456' })).success).toBe(true)
}, 60_000)

it('两节点互相降级，旧代次恢复后不能提交，仍保留一个可用管理员', async () => {
  const role = await iam.authz.getRoleByCode('admin')
  const permission = await iam.authz.createPermission({ name: 'Admin test', code: 'test.admin.write' })
  if (!role.success || !role.data || !permission.success)
    throw new Error('Missing admin policies')
  expect((await iam.authz.assignPermissionToRole(role.data.id, permission.data.id)).success).toBe(true)
  const create = async (username: string) => {
    const created = await iam.user.createUser({ username, password: `P-${crypto.randomUUID()}-9a` }, {
      roleIds: [role.data!.id],
    })
    if (!created.success)
      throw new Error(created.error.code)
    return created.data.user.id
  }
  const a = await create('writer-a')
  const b = await create('writer-b')
  const action = 'test.admin.write'
  const old = await iam.user.runAdminMutation(a, action, async () => {
    expect(await worker({
      operation: 'disable',
      actor: b,
      permission: action,
      target: a,
    })).toMatchObject({ success: true })
    return iam.user.updateUserWithRoles(b, {
      profile: { accountStatus: 'dormant' },
    })
  })
  expect(old.success).toBe(false)
  expect(await iam.user.getUser(a)).toMatchObject({
    success: true,
    data: { accountStatus: 'dormant' },
  })
  expect(await iam.user.getUser(b)).toMatchObject({
    success: true,
    data: { accountStatus: 'active' },
  })
  // 第三次核验发生在提交前，模拟执行期间失租且还没有接管者。
  let checks = 0
  const lost = await iam.user.runAdminMutation(b, action, () => iam.user.updateUserWithRoles(a, {
    profile: { accountStatus: 'active' },
  }), async () => ++checks < 3)
  expect(lost.success).toBe(false)
  expect(checks).toBe(3)
  expect(await iam.user.getUser(a)).toMatchObject({
    success: true,
    data: { accountStatus: 'dormant' },
  })
  const self = await iam.user.runAdminMutation(b, action, () => iam.user.updateUserWithRoles(b, { roleIds: [] }))
  expect(self.success).toBe(false)
  expect(await iam.authz.getUserRoles(b)).toMatchObject({
    success: true,
    data: [
      { code: 'admin' },
    ],
  })
}, 30_000)
