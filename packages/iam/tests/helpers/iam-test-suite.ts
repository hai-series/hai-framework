/**
 * @h-ai/iam — 测试套件辅助
 *
 * 参照 @h-ai/storage 测试风格，提供多环境 IAM 测试支撑：
 * - sqlite + memory：轻量快速（默认，无需 Docker）
 * - postgresql + redis：真实外部服务（需 Docker）
 *
 * 每个 defineIamSuite 会在 beforeAll 初始化 db + cache + iam，
 * afterAll 全部清理。测试体通过闭包拿到 iam 实例。
 */

import type { IamConfigInput, IamFunctions } from '../../src/iam-types.js'
import type { LdapContainerLease } from './ldap-container.js'
import type { PostgresContainerLease } from './postgres-container.js'
import type { RedisContainerLease } from './redis-container.js'
import { randomBytes } from 'node:crypto'
import { cache } from '@h-ai/cache'
import { credential } from '@h-ai/credential'
import { reldb } from '@h-ai/reldb'
import { afterAll, beforeAll, describe, expect } from 'vitest'
import { iam } from '../../src/index.js'
import { acquireLdapContainer } from './ldap-container.js'
import { acquirePostgresContainer } from './postgres-container.js'
import { acquireRedisContainer } from './redis-container.js'

/** 默认测试密码（满足默认策略） */
export const TEST_PASSWORD = 'TestPass123'

/** 弱密码（不满足策略） */
export const WEAK_PASSWORD = 'abc'

interface LoginFailureState {
  revision: string
  count: number
  firstFailedAt: number
  lastFailedAt: number
  lockedUntil: number | null
}

export async function readLoginLockoutVersion(userId: string): Promise<string> {
  const result = await reldb.sql.get<{ login_lockout_version: string }>('SELECT login_lockout_version FROM hai_iam_users WHERE id = ?', [userId])
  if (!result.success || !result.data)
    throw new Error('Expected an existing account to read its lockout version')
  return result.data.login_lockout_version
}

export function loginFailureKey(userId: string, version: string): string {
  return `hai:iam:login_failures:${userId}:${version}`
}

export async function readLoginFailures(userId: string, version?: string): Promise<LoginFailureState | null> {
  const key = loginFailureKey(userId, version ?? await readLoginLockoutVersion(userId))
  const result = await cache.kv.get<LoginFailureState>(key)
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

/** 直接检查共享锁定状态，保留公开错误统一后的独有覆盖。 */
export async function expectAccountLocked(username: string): Promise<void> {
  const result = await reldb.sql.get<{ id: string }>('SELECT id FROM hai_iam_users WHERE username = ?', [username])
  if (!result.success || !result.data)
    throw new Error('Expected an existing account for the lock assertion')
  const state = await readLoginFailures(result.data.id)
  expect(state?.lockedUntil).toBeGreaterThan(Date.now())
}

// =============================================================================
// 测试环境定义
// =============================================================================

export interface IamTestEnv {
  /** 标签（用于 describe 输出） */
  label: string
  /** 初始化 db + cache */
  setup: () => Promise<void>
  /** 清理 db + cache 及容器 */
  cleanup: () => Promise<void>
}

/** 逐项记录测试租约；清理后才完成的启动也必须释放，不让部分失败遗漏容器。 */
function createLeaseCleanup() {
  const leases = new Set<{ release: () => Promise<void> }>()
  let closed = false
  let cleanupPromise: Promise<void> | undefined
  return {
    async track<T extends { release: () => Promise<void> }>(pending: Promise<T>): Promise<T> {
      const lease = await pending
      if (closed) {
        await lease.release()
        throw new Error('Test environment was cleaned up during startup')
      }
      leases.add(lease)
      return lease
    },
    cleanup(closeModules: () => Promise<void>): Promise<void> {
      // 先禁止晚到的租约继续初始化，再按依赖顺序关闭模块、释放已有租约。
      closed = true
      cleanupPromise ??= (async () => {
        try {
          await closeModules()
        }
        finally {
          const acquired = [...leases]
          leases.clear()
          await Promise.all(acquired.map(lease => lease.release()))
        }
      })()
      return cleanupPromise
    },
  }
}

/**
 * SQLite 内存 + 内存缓存（快速，无 Docker 依赖）
 */
export function sqliteMemoryEnv(): IamTestEnv {
  return {
    label: 'sqlite+memory',
    async setup() {
      if (!reldb.isInitialized) {
        await reldb.init({ type: 'sqlite', database: ':memory:' })
      }
      if (!cache.isInitialized) {
        await cache.init({ type: 'memory' })
      }
    },
    async cleanup() {
      await cache.close()
      await reldb.close()
    },
  }
}

/** 等待数据库连接就绪（PostgreSQL 连接池可能需要时间建立） */
async function waitForDbReady(maxAttempts = 10, intervalMs = 1000): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const ping = await reldb.sql.query('SELECT 1')
    if (ping.success)
      return
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  throw new Error(`db ping failed after ${maxAttempts} attempts`)
}

/**
 * PostgreSQL + Redis（真实外部服务，需 Docker）
 */
export async function postgresRedisEnv(): Promise<IamTestEnv> {
  const leases = createLeaseCleanup()
  let pgLease: PostgresContainerLease | null = null
  let redisLease: RedisContainerLease | null = null

  return {
    label: 'postgres+redis',
    async setup() {
      ;[pgLease, redisLease] = await Promise.all([
        leases.track(acquirePostgresContainer()),
        leases.track(acquireRedisContainer()),
      ])

      if (!reldb.isInitialized) {
        await reldb.init({
          type: 'postgresql',
          host: pgLease!.host,
          port: pgLease!.port,
          database: pgLease!.database,
          user: pgLease!.user,
          password: pgLease!.password,
          pool: { max: 5 },
        })
      }
      await waitForDbReady()
      if (!cache.isInitialized) {
        await cache.init({
          type: 'redis',
          host: redisLease!.host,
          port: redisLease!.port,
        })
      }
    },
    cleanup() {
      return leases.cleanup(async () => {
        await cache.close()
        await reldb.close()
      })
    },
  }
}

/**
 * PostgreSQL + Redis + OpenLDAP（完整集成环境）
 */
export async function fullIntegrationEnv(): Promise<IamTestEnv & { ldapLease: LdapContainerLease }> {
  const leases = createLeaseCleanup()
  let pgLease: PostgresContainerLease | null = null
  let redisLease: RedisContainerLease | null = null
  let ldapLease: LdapContainerLease | null = null

  const env: IamTestEnv & { ldapLease: LdapContainerLease } = {
    label: 'postgres+redis+ldap',
    get ldapLease(): LdapContainerLease {
      if (!ldapLease)
        throw new Error('LDAP container not yet started')
      return ldapLease
    },
    async setup() {
      // 并行启动所有容器
      ;[pgLease, redisLease, ldapLease] = await Promise.all([
        leases.track(acquirePostgresContainer()),
        leases.track(acquireRedisContainer()),
        leases.track(acquireLdapContainer()),
      ])

      if (!reldb.isInitialized) {
        await reldb.init({
          type: 'postgresql',
          host: pgLease!.host,
          port: pgLease!.port,
          database: pgLease!.database,
          user: pgLease!.user,
          password: pgLease!.password,
          pool: { max: 5 },
        })
      }
      await waitForDbReady()
      if (!cache.isInitialized) {
        await cache.init({
          type: 'redis',
          host: redisLease!.host,
          port: redisLease!.port,
        })
      }
    },
    cleanup() {
      return leases.cleanup(async () => {
        await cache.close()
        await reldb.close()
      })
    },
  }

  return env
}

// =============================================================================
// 测试套件定义
// =============================================================================

/** 测试用的 IAM 设置类型 */
type IamTestSettings = IamConfigInput & { directory?: { url: string, bindDn: string, bindPassword: string, searchBase: string, directoryId: string } }
async function prepareSettings({ directory, ...config }: IamTestSettings): Promise<IamConfigInput> {
  if (!directory)
    return config
  if (!credential.isInitialized) {
    const initialized = await credential.init({
      activeKeyId: 'test',
      keys: {
        test: randomBytes(32).toString('base64'),
      },
    })
    if (!initialized.success)
      throw new Error(initialized.error.message)
  }
  const { bindDn, bindPassword, directoryId, ...fields } = directory
  const id = directoryId
  const list = await credential.list({ id })
  if (!list.success)
    throw new Error(list.error.message)
  if (list.data.total === 0) {
    const created = await credential.create({
      id,
      name: 'Directory',
      service: 'ldap',
      target: directory.url,
      purpose: 'login',
      value: { type: 'password', username: bindDn, password: bindPassword },
    })
    if (!created.success)
      throw new Error(created.error.message)
    const allowed = await credential.authorize(id, true)
    if (!allowed.success)
      throw new Error(allowed.error.message)
  }
  return {
    ...config,
    externalProviders: {
      [id]: {
        ...fields,
        kind: 'ldap',
        label: 'LDAP',
        credentialRef: id,
      },
    },
  }
}

/**
 * 定义 IAM 测试套件
 *
 * 参照 storage 的 defineStorageSuite 模式：
 * - beforeAll：初始化环境 + 初始化 IAM
 * - afterAll：关闭 IAM + 清理环境
 * - defineTests 接收 iam 实例引用
 */
export function defineIamSuite(
  label: string,
  envOrFactory: IamTestEnv | (() => Promise<IamTestEnv>),
  defineTests: (getIam: () => IamFunctions) => void,
  iamSettings?: IamTestSettings | (() => IamTestSettings),
): void {
  const envRef: { env: IamTestEnv | null } = { env: null }

  describe(`iam (${label})`, { concurrent: false }, () => {
    beforeAll(async () => {
      const env = typeof envOrFactory === 'function'
        ? await envOrFactory()
        : envOrFactory
      envRef.env = env
      await env.setup()

      const resolvedSettings = typeof iamSettings === 'function'
        ? iamSettings()
        : (iamSettings ?? {})

      const result = await iam.init(await prepareSettings(resolvedSettings))
      if (!result.success) {
        throw new Error(`IAM init failed in "${label}": ${JSON.stringify(result.error)}`)
      }
    }, 300_000)

    afterAll(async () => {
      await iam.close()
      await credential.close()
      await envRef.env?.cleanup()
      envRef.env = null
    }, 300_000)

    defineTests(() => iam)
  })
}

/**
 * 定义仅环境级别的测试套件（不自动创建 IAM 实例）
 *
 * 用于 init 生命周期测试等需要手动管理 IAM 实例的场景。
 * beforeAll 仅初始化 db + cache，afterAll 仅清理环境。
 *
 * @param label - 环境标签
 * @param envOrFactory - 环境对象或异步工厂
 * @param defineTests - 测试定义函数
 */
export function defineIamEnvSuite(
  label: string,
  envOrFactory: IamTestEnv | (() => Promise<IamTestEnv>),
  defineTests: () => void,
): void {
  const envRef: { env: IamTestEnv | null } = { env: null }

  describe(`iam (${label})`, { concurrent: false }, () => {
    beforeAll(async () => {
      const env = typeof envOrFactory === 'function'
        ? await envOrFactory()
        : envOrFactory
      envRef.env = env
      await env.setup()
    }, 300_000)

    afterAll(async () => {
      await envRef.env?.cleanup()
      envRef.env = null
    }, 300_000)

    defineTests()
  })
}

/**
 * 初始化 IAM 单例（不同配置）
 *
 * db / cache 需已初始化。用于需要不同配置的子场景。
 * 注意：会重置当前 IAM 状态。
 */
export async function initIam(settings?: IamTestSettings): Promise<IamFunctions> {
  await iam.close()
  const result = await iam.init(await prepareSettings(settings ?? {}))
  if (!result.success) {
    throw new Error(`IAM init failed: ${JSON.stringify(result.error)}`)
  }
  return iam
}
