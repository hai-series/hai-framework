/** 对真实 PostgreSQL/MySQL 连接池注入健康检查/关闭故障，核验服务端连接数量。 */
import type { PoolConnection as MysqlConnection, Pool as MysqlPool } from 'mysql2/promise'
import type { Client as PgClient, Pool as PgPool } from 'pg'
import type { ReldbConfigInput } from '../src/reldb-config.js'
import { createRequire } from 'node:module'
import { core } from '@h-ai/core'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HaiReldbError, reldb } from '../src/index.js'
import { acquireMysqlContainer } from './helpers/mysql-container.js'
import { acquirePostgresContainer } from './helpers/postgres-container.js'

const require = createRequire(import.meta.url)
const pg = require('pg') as typeof import('pg')
const mysql = require('mysql2/promise') as typeof import('mysql2/promise')

describe.each(['postgresql', 'mysql'] as const)('%s pool lifecycle', (backend) => {
  let config: ReldbConfigInput
  let release: (() => Promise<void>) | undefined
  let observer: PgPool | MysqlPool | undefined
  let mysqlPrototype: MysqlPool
  let mysqlConnection: MysqlConnection

  beforeAll(async () => {
    const lease = await (backend === 'postgresql'
      ? acquirePostgresContainer()
      : acquireMysqlContainer())
    release = lease.release
    config = {
      type: backend,
      host: lease.host,
      port: lease.port,
      database: lease.database,
      user: lease.user,
      password: lease.password,
      ...('ssl' in lease
        ? { ssl: lease.ssl }
        : {}),
    }
    const connection = {
      host: lease.host,
      port: lease.port,
      database: lease.database,
      user: lease.user,
      password: lease.password,
      ...('ssl' in lease
        ? { ssl: lease.ssl }
        : {}),
    }
    observer = backend === 'postgresql'
      ? new pg.Pool(connection)
      : mysql.createPool(connection)
    if (backend === 'mysql') {
      mysqlPrototype = Object.getPrototypeOf(observer) as MysqlPool
      const connection = await (observer as MysqlPool).getConnection()
      mysqlConnection = Object.getPrototypeOf(connection) as MysqlConnection
      connection.release()
    }
    else {
      await (observer as PgPool).query('SELECT 1')
    }
  }, 180_000)
  afterEach(async () => {
    vi.restoreAllMocks()
    expect((await reldb.close()).success).toBe(true)
  })
  afterAll(async () => {
    await observer?.end()
    await release?.()
  }, 30_000)

  /** 独立观察连接不受故障注入影响；其余框架连接释放后服务端只应剩下观察者。 */
  async function expectOnlyObserver(): Promise<void> {
    await vi.waitFor(async () => {
      if (backend === 'postgresql') {
        const rows = await (observer as PgPool).query<{ count: string }>('SELECT COUNT(*) AS count FROM pg_stat_activity WHERE datname = current_database()')
        expect(Number(rows.rows[0].count)).toBe(1)
      }
      else {
        const [rows] = await (observer as MysqlPool).query('SELECT COUNT(*) AS count FROM information_schema.PROCESSLIST WHERE DB = DATABASE()')
        expect(Number((rows as Array<{ count: number }>)[0].count)).toBe(1)
      }
    }, { timeout: 10_000 })
  }

  async function connectionId() {
    const result = await reldb.sql.get<{ id: number }>(backend === 'mysql'
      ? 'SELECT CONNECTION_ID() AS id'
      : 'SELECT pg_backend_pid() AS id')
    if (!result.success || !result.data)
      throw new Error('Expected a usable connection')
    return result.data.id
  }

  function failTransactionCommand(command: 'beginTransaction' | 'commit' | 'rollback') {
    const failure = new Error('injected transaction command failure')
    if (backend === 'mysql') {
      vi.spyOn(mysqlConnection, command).mockRejectedValueOnce(failure)
      return
    }
    const query = pg.Client.prototype.query
    const sql = command === 'beginTransaction'
      ? 'BEGIN'
      : command.toUpperCase()
    vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (this: PgClient, ...args: unknown[]) {
      if (typeof args[0] === 'string' && args[0].startsWith(sql))
        return Promise.reject(failure)
      return Reflect.apply(query, this, args)
    })
  }

  for (const operation of ['batch', 'transaction', 'schema'] as const) {
    if (operation === 'schema' && backend !== 'postgresql')
      continue
    it.each(['beginTransaction', 'commit', 'rollback'] as const)(`${operation} 在 %s 失败后淘汰连接并释放唯一槽位`, async (command) => {
      if (config.type === 'sqlite')
        throw new Error('Expected a connection pool')
      expect((await reldb.init({
        ...config,
        pool: { max: 1 },
      })).success).toBe(true)
      const before = await connectionId()
      expect((await reldb.sql.execute('CREATE TABLE IF NOT EXISTS tx_probe (id INT PRIMARY KEY)')).success).toBe(true)
      failTransactionCommand(command)
      const insert = 'INSERT INTO tx_probe (id) VALUES (1)'
      const invalid = 'INSERT INTO absent_tx_table (id) VALUES (1)'
      const rollback = command === 'rollback'
      if (operation === 'transaction') {
        const tx = await reldb.tx.begin()
        expect(tx.success).toBe(command !== 'beginTransaction')
        if (tx.success) {
          expect((await tx.data.execute(insert)).success).toBe(true)
          expect((await (rollback
            ? tx.data.rollback()
            : tx.data.commit())).success).toBe(false)
        }
      }
      else {
        const records: unknown[] = []
        const stop = core.logger.observe(record => records.push(record))
        const result = await core.context.run({ requestId: 'pool-tx-probe', traceId: '0123456789abcdef0123456789abcdef' }, async () => {
          try {
            return operation === 'batch'
              ? await reldb.sql.batch(rollback
                  ? [
                      { sql: insert },
                      { sql: invalid },
                    ]
                  : [
                      { sql: insert },
                    ])
              : await reldb.prepareSchema('test:tx-probe', ({ sql }) => sql.execute(rollback ? invalid : insert))
          }
          finally { stop() }
        })
        expect(result.success).toBe(false)
        if (rollback) {
          expect(result).toMatchObject({
            error: {
              code: HaiReldbError.QUERY_FAILED.code,
              traceId: '0123456789abcdef0123456789abcdef',
              ext: {
                cleanupError: { code: HaiReldbError.TRANSACTION_FAILED.code, traceId: '0123456789abcdef0123456789abcdef' },
              },
            },
          })
          expect(records).toContainEqual(expect.objectContaining({
            level: 'error',
            context: expect.objectContaining({ traceId: '0123456789abcdef0123456789abcdef', errorCode: HaiReldbError.TRANSACTION_FAILED.code }),
          }))
          expect(JSON.stringify([records, result])).not.toContain('injected transaction command failure')
        }
      }
      expect(await connectionId()).not.toBe(before)
      expect(await reldb.sql.get('SELECT id FROM tx_probe')).toEqual({ success: true, data: null })
    }, 15_000)
  }

  it('health failure after a real query closes every allocated connection before retry', async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (backend === 'postgresql') {
        const query: (sql: string) => Promise<unknown> = pg.Pool.prototype.query
        vi.spyOn(pg.Pool.prototype, 'query').mockImplementationOnce(async function (this: PgPool) {
          await query.call(this, 'SELECT 1')
          throw new Error('injected health failure after real SELECT')
        })
      }
      else {
        const query: (sql: string) => Promise<unknown> = mysqlPrototype.query
        vi.spyOn(mysqlPrototype, 'query').mockImplementationOnce(async function (this: MysqlPool) {
          await query.call(this, 'SELECT 1')
          throw new Error('injected health failure after real SELECT')
        })
      }
      expect((await reldb.init(config)).success).toBe(false)
      expect(reldb.isInitialized).toBe(false)
      await expectOnlyObserver()
      vi.restoreAllMocks()
    }
    expect((await reldb.init(config)).success).toBe(true)
    expect((await reldb.sql.query('SELECT 1')).success).toBe(true)
  }, 60_000)

  it('cleanup failure blocks replacement and retries the same actual pool', async () => {
    expect((await reldb.init(config)).success).toBe(true)
    const owners = new Set<PgPool | MysqlPool>()
    let failures = 2
    if (backend === 'postgresql') {
      const end: () => Promise<void> = pg.Pool.prototype.end
      vi.spyOn(pg.Pool.prototype, 'end').mockImplementation(function (this: PgPool) {
        owners.add(this)
        if (failures-- > 0)
          return Promise.reject(new Error('injected pool cleanup failure'))
        return end.call(this)
      })
    }
    else {
      const end = mysqlPrototype.end
      vi.spyOn(mysqlPrototype, 'end').mockImplementation(function (this: MysqlPool) {
        owners.add(this)
        if (failures-- > 0)
          return Promise.reject(new Error('injected pool cleanup failure'))
        return end.call(this)
      })
    }
    expect((await reldb.close()).success).toBe(false)
    expect((await reldb.sql.query('SELECT 1')).success).toBe(false)
    expect(reldb.isInitialized).toBe(false)
    expect((await reldb.init(config)).success).toBe(false)
    expect(owners.size).toBe(1)
    expect((await reldb.close()).success).toBe(true)
    expect(owners.size).toBe(1)
    await expectOnlyObserver()
    expect((await reldb.init(config)).success).toBe(true)
  }, 60_000)

  it('close rejects new operations while allowing an existing transaction to drain', async () => {
    expect((await reldb.init(config)).success).toBe(true)
    const tx = await reldb.tx.begin()
    expect(tx.success).toBe(true)
    if (!tx.success)
      return
    try {
      const closing = reldb.close()
      expect(reldb.isInitialized).toBe(false)
      expect((await reldb.sql.query('SELECT 1')).success).toBe(false)
      expect((await tx.data.get('SELECT 1 AS value')).success).toBe(true)
      expect((await tx.data.commit()).success).toBe(true)
      expect((await closing).success).toBe(true)
      await expectOnlyObserver()
    }
    finally { await tx.data.rollback() }
  }, 30_000)
})
