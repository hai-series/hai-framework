import type { ReldbConfigInput } from '../src/reldb-config.js'
/** 真实 PostgreSQL 锁等待复现首次 DDL 目录竞争；非幂等、权限及业务约束错误不能重试。 */
import { createRequire } from 'node:module'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HaiReldbError, reldb } from '../src/index.js'
import { acquirePostgresContainer } from './helpers/postgres-container.js'

const require = createRequire(import.meta.url)
const pg = require('pg') as typeof import('pg')

let release: (() => Promise<void>) | undefined
let config: ReldbConfigInput

beforeAll(async () => {
  const lease = await acquirePostgresContainer()
  release = lease.release
  config = {
    type: 'postgresql',
    host: lease.host,
    port: lease.port,
    database: lease.database,
    user: lease.user,
    password: lease.password,
    pool: { max: 5 },
  }
  const result = await reldb.init(config)
  expect(result.success).toBe(true)
}, 120_000)
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  try {
    await reldb.close()
  }
  finally { await release?.() }
}, 30_000)

it('提交已中止的事务返回事务失败且保留可用连接', async () => {
  expect((await reldb.ddl.createTable('tx_rejected_commit', {
    id: { type: 'TEXT', primaryKey: true },
  })).success).toBe(true)
  const begun = await reldb.tx.begin()
  if (!begun.success)
    throw new Error(begun.error.message)

  const tx = begun.data
  try {
    const insert = 'INSERT INTO tx_rejected_commit (id) VALUES (?)'
    expect((await tx.execute(insert, ['original'])).success).toBe(true)
    const duplicate = await tx.execute(insert, ['original'])
    expect(duplicate.success).toBe(false)
    if (!duplicate.success)
      expect(duplicate.error.code).toBe(HaiReldbError.DUPLICATE_ENTRY.code)

    const commit = await tx.commit()
    expect(commit.success).toBe(false)
    if (!commit.success)
      expect(commit.error.code).toBe(HaiReldbError.TRANSACTION_FAILED.code)
    const rows = await reldb.sql.query('SELECT id FROM tx_rejected_commit')
    expect(rows.success && rows.data).toEqual([])
    expect((await reldb.sql.execute(insert, ['recovered'])).success).toBe(true)
  }
  finally {
    await tx.rollback()
  }
})

it('只复用谓词等同的 PostgreSQL 部分索引', async () => {
  const table = 'review_partial_index'
  const index = 'review_partial_index_name'
  expect((await reldb.ddl.createTable(table, {
    name: { type: 'TEXT' },
  })).success).toBe(true)

  const prepare = (where: string) => reldb.prepareSchema('review:partial-index', ({ ddl }) =>
    ddl.createIndex(table, index, {
      columns: ['name'],
      where,
    }))
  expect((await prepare('name = \'original\'')).success).toBe(true)
  expect((await prepare(' (name = \'original\') ')).success).toBe(true)

  const conflict = await prepare('name = \'current\'')
  expect(conflict.success).toBe(false)
  if (!conflict.success)
    expect(conflict.error.code).toBe(HaiReldbError.DDL_FAILED.code)
  const current = await reldb.sql.get<{ predicate: string }>(
    'SELECT pg_get_expr(indpred, indrelid) AS predicate FROM pg_index WHERE indexrelid = to_regclass(?)',
    [index],
  )
  expect(current.success && current.data?.predicate).toContain('\'original\'')
})

describe.each(['table', 'index'] as const)('concurrent PostgreSQL %s creation', (kind) => {
  it.each(['ddl', 'sql'] as const)('%s 等待另一个事务提交后仍返回成功', async (entry) => {
    const table = `ddl_race_${kind}_${entry}`
    const index = `${table}_idx`
    if (kind === 'index') {
      expect((await reldb.ddl.createTable(table, {
        id: { type: 'TEXT' },
      })).success).toBe(true)
    }
    const statement = kind === 'table'
      ? `CREATE TABLE IF NOT EXISTS "${table}" ("id" TEXT)`
      : `CREATE INDEX IF NOT EXISTS "${index}" ON "${table}"("id")`
    const begun = await reldb.tx.begin()
    if (!begun.success)
      throw new Error(begun.error.message)
    let pending: Promise<{ success: boolean }> | undefined
    try {
      expect((await begun.data.execute(statement)).success).toBe(true)
      pending = entry === 'sql'
        ? reldb.sql.execute(statement)
        : kind === 'table'
          ? reldb.ddl.createTable(table, {
              id: { type: 'TEXT' },
            })
          : reldb.ddl.createIndex(table, index, {
              columns: ['id'],
            })
      // 必须观察到真实目录锁等待，再释放胜者事务；不靠随机延时碰运气。
      await vi.waitFor(async () => {
        const waiting = await reldb.sql.get<{ count: string }>('SELECT COUNT(*) AS count FROM pg_stat_activity WHERE wait_event_type = \'Lock\' AND query LIKE ?', [`%${kind === 'table'
          ? table
          : index}%`])
        expect(waiting.success && Number(waiting.data?.count)).toBe(1)
      }, { timeout: 5000 })
      expect((await begun.data.commit()).success).toBe(true)
      expect((await pending).success).toBe(true)
    }
    finally {
      await begun.data.rollback()
      await pending
    }
  }, 15_000)
})

it.each([
  { code: '42710', routine: 'heap_create_with_catalog' },
  { code: '42710', routine: 'TypeCreate' },
  { code: '42P07', routine: 'heap_create_with_catalog' },
])('建表目录竞争 $code/$routine 仅重执行一次并实际创建可用表', async ({ code, routine }) => {
  const table = `table_race_${code.toLowerCase()}_${routine.toLowerCase()}`
  const error = Object.assign(new Error('Injected table catalog race'), { code, routine })
  const query = vi.spyOn(pg.Pool.prototype, 'query').mockRejectedValueOnce(error)
  const result = await reldb.sql.execute(`CREATE TABLE IF NOT EXISTS "${table}" ("id" TEXT)`)
  expect(result.success).toBe(true)
  expect(query).toHaveBeenCalledTimes(2)
  query.mockRestore()
  expect((await reldb.sql.execute(`INSERT INTO "${table}" (id) VALUES (?)`, ['ready'])).success).toBe(true)
  const read = await reldb.sql.get<{ id: string }>(`SELECT id FROM "${table}"`)
  expect(read.success && read.data?.id).toBe('ready')
})

it.each([
  {
    statement: 'INSERT INTO events VALUES (1)',
    code: '23505',
    constraint: 'pg_class_relname_nsp_index',
    calls: 1,
  },
  {
    statement: 'CREATE INDEX duplicate ON events(id)',
    code: '23505',
    constraint: 'pg_class_relname_nsp_index',
    calls: 1,
  },
  {
    statement: 'CREATE INDEX IF NOT EXISTS denied ON events(id)',
    code: '42501',
    constraint: 'pg_class_relname_nsp_index',
    calls: 1,
  },
  {
    statement: 'CREATE UNIQUE INDEX IF NOT EXISTS business ON events(id)',
    code: '23505',
    constraint: 'business_unique',
    calls: 1,
  },
  {
    statement: 'CREATE INDEX IF NOT EXISTS still_failing ON events(id)',
    code: '23505',
    constraint: 'pg_class_relname_nsp_index',
    calls: 2,
  },
  {
    statement: 'INSERT INTO events VALUES (1)',
    code: 'EAI_AGAIN',
    constraint: '',
    calls: 1,
  },
  {
    statement: 'CREATE INDEX IF NOT EXISTS duplicate ON events(id)',
    code: '42710',
    constraint: '',
    routine: 'TypeCreate',
    calls: 1,
  },
  {
    statement: 'CREATE TABLE duplicate (id TEXT)',
    code: '42710',
    constraint: '',
    routine: 'TypeCreate',
    calls: 1,
  },
  {
    statement: 'CREATE TABLE IF NOT EXISTS duplicate (id TEXT); SELECT 1',
    code: '42710',
    constraint: '',
    routine: 'TypeCreate',
    calls: 1,
  },
  {
    statement: 'CREATE TABLE IF NOT EXISTS duplicate (id TEXT)',
    code: '42710',
    constraint: '',
    routine: 'DefineRelation',
    calls: 1,
  },
  {
    statement: 'CREATE TABLE IF NOT EXISTS duplicate (id TEXT)',
    code: '42P07',
    constraint: '',
    routine: 'DefineRelation',
    calls: 1,
  },
  {
    statement: 'CREATE TABLE IF NOT EXISTS still_failing (id TEXT)',
    code: '42P07',
    constraint: '',
    routine: 'heap_create_with_catalog',
    calls: 2,
  },
  {
    statement: 'CREATE TABLE IF NOT EXISTS still_failing (id TEXT)',
    code: '42710',
    constraint: '',
    routine: 'TypeCreate',
    calls: 2,
  },
])('保留失败且有界执行：$statement', async ({ statement, code, constraint, routine, calls }) => {
  const error = Object.assign(new Error('Injected driver failure'), {
    code,
    constraint,
    routine,
    schema: 'pg_catalog',
  })
  const query = vi.spyOn(pg.Pool.prototype, 'query').mockImplementation(async () => {
    throw error
  })
  const result = await reldb.sql.execute(statement)
  expect(result).toMatchObject({
    success: false,
    error: {
      cause: { code },
    },
  })
  expect(query).toHaveBeenCalledTimes(calls)
})

it('业务唯一索引即使与系统目录同名也不重复构建', async () => {
  expect((await reldb.ddl.createTable('business_collision', {
    id: { type: 'TEXT' },
  })).success).toBe(true)
  expect((await reldb.sql.execute('INSERT INTO business_collision (id) VALUES (?), (?)', ['same', 'same'])).success).toBe(true)
  const query = vi.spyOn(pg.Pool.prototype, 'query')
  const result = await reldb.ddl.createIndex('business_collision', 'pg_class_relname_nsp_index', {
    columns: ['id'],
    unique: true,
  })
  expect(result.success).toBe(false)
  if (!result.success)
    expect(result.error.cause).toMatchObject({ code: '23505', schema: 'public', constraint: 'pg_class_relname_nsp_index' })
  expect(query).toHaveBeenCalledTimes(1)
})

it.each(['ddl', 'sql', 'transaction'] as const)('真实同名类型冲突不会被 %s 入口当作成功', async (entry) => {
  const table = `existing_type_${entry}`
  expect((await reldb.ddl.raw(`CREATE TYPE "${table}" AS ENUM ('reserved')`)).success).toBe(true)
  const query = vi.spyOn(pg.Pool.prototype, 'query')
  const begun = entry === 'transaction'
    ? await reldb.tx.begin()
    : undefined
  if (begun && !begun.success)
    throw new Error(begun.error.message)
  try {
    const statement = `CREATE TABLE IF NOT EXISTS "${table}" (id TEXT)`
    const result = begun?.success
      ? await begun.data.execute(statement)
      : entry === 'ddl'
        ? await reldb.ddl.createTable(table, {
            id: { type: 'TEXT' },
          })
        : await reldb.sql.execute(statement)
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.cause).toMatchObject({ code: '42710', routine: 'heap_create_with_catalog' })
    // 自动提交只重试一次；事务内错误保留给调用方回滚。
    expect(query).toHaveBeenCalledTimes(entry === 'transaction'
      ? 0
      : 2)
  }
  finally {
    if (begun?.success)
      await begun.data.rollback()
    query.mockRestore()
  }
})

it.each([
  {
    code: 'EAI_AGAIN',
    failures: 2,
    success: true,
    calls: 3,
  },
  {
    code: 'EAI_AGAIN',
    failures: 3,
    success: false,
    calls: 3,
  },
  {
    code: '28P01',
    failures: 1,
    success: false,
    calls: 1,
  },
])('连接探测仅对临时 DNS 错误有界重试：$code/$failures', async ({ code, failures, success, calls }) => {
  expect((await reldb.close()).success).toBe(true)
  const original = pg.Pool.prototype.query
  let remaining = failures
  const query = vi.spyOn(pg.Pool.prototype, 'query').mockImplementation(async function (this: import('pg').Pool) {
    if (remaining-- > 0)
      throw Object.assign(new Error('Injected connection failure'), { code })
    return original.call(this, 'SELECT 1')
  })
  const result = await reldb.init(config)
  expect(result.success).toBe(success)
  expect(query).toHaveBeenCalledTimes(calls)
  query.mockRestore()
  if (!success)
    expect((await reldb.init(config)).success).toBe(true)
})

it('按事务绑定预建 schema，连接复用、普通查询、批处理和建表均不能回退到 public', async () => {
  if (config.type !== 'postgresql')
    throw new Error('PostgreSQL required')
  const shared = config
  expect((await reldb.sql.execute('CREATE SCHEMA "OrderArea"')).success).toBe(true)
  expect((await reldb.sql.execute('CREATE TABLE public.review_items (unrelated integer)')).success).toBe(true)
  try {
    for (const schema of [
      'a.b',
      'pg_temp',
      'a'.repeat(64),
      'bad,public',
      '',
    ]) {
      expect(await reldb.init({ ...shared, schema })).toMatchObject({
        success: false,
        error: { code: HaiReldbError.CONFIG_ERROR.code },
      })
    }
    expect(await reldb.init({ ...shared, schema: 'missing_area' })).toMatchObject({
      success: false,
      error: { code: HaiReldbError.CONFIG_ERROR.code },
    })
    expect((await reldb.init({ ...shared, schema: 'OrderArea' })).success).toBe(true)
    expect((await reldb.prepareSchema('test:review', async ({ ddl }) => {
      const table = await ddl.createTable('review_items', {
        id: { type: 'INTEGER', primaryKey: true },
      })
      if (!table.success)
        return table
      return ddl.createIndex('review_items', 'review_idx', {
        columns: ['id'],
        where: 'id > 0',
      })
    })).success).toBe(true)
    expect(await reldb.schemaColumns('review_items')).toEqual({
      success: true,
      data: ['id'],
    })
    expect((await reldb.sql.batch([
      {
        sql: 'INSERT INTO review_items VALUES (?)',
        params: [7],
      },
    ])).success).toBe(true)
    const rows = await Promise.all(Array.from({ length: 12 }, () => reldb.sql.get('SELECT id FROM review_items')))
    for (const row of rows) {
      expect(row).toEqual({
        success: true,
        data: { id: 7 },
      })
    }
    expect(await reldb.tx.wrapResult(tx => tx.get('SELECT current_schema() AS name'))).toMatchObject({
      success: true,
      data: { name: 'OrderArea' },
    })
    expect((await reldb.sql.execute('DROP SCHEMA "OrderArea" CASCADE')).success).toBe(true)
    expect((await reldb.sql.query('SELECT * FROM review_items')).success).toBe(false)
  }
  finally {
    await reldb.close()
    expect((await reldb.init(shared)).success).toBe(true)
    await reldb.sql.execute('DROP SCHEMA IF EXISTS "OrderArea" CASCADE')
    await reldb.sql.execute('DROP TABLE public.review_items')
  }
})

it('池满时限制队列与获取时间，锁和语句独立超时后可以继续借用', async () => {
  await reldb.close()
  try {
    expect((await reldb.init({
      ...config,
      type: 'postgresql',
      pool: {
        max: 2,
        queueLimit: 1,
        acquireTimeout: 400,
        statementTimeout: 500,
        lockTimeout: 100,
      },
    })).success).toBe(true)
    expect((await reldb.sql.execute('CREATE TABLE tx_timeout (id INTEGER PRIMARY KEY)')).success).toBe(true)
    expect((await reldb.sql.execute('INSERT INTO tx_timeout VALUES (1)')).success).toBe(true)
    const tx = await reldb.tx.begin()
    if (!tx.success)
      throw new Error('PostgreSQL transaction unavailable')
    try {
      expect((await tx.data.execute('UPDATE tx_timeout SET id = 2 WHERE id = 1')).success).toBe(true)
      expect(await reldb.sql.execute('DELETE FROM tx_timeout WHERE id = 1')).toMatchObject({
        success: false,
        error: {
          cause: { code: '55P03' },
        },
      })
      const other = await reldb.tx.begin()
      if (!other.success)
        throw new Error(other.error.message)
      try {
        const queued = reldb.sql.get('SELECT 1')
        const immediate = await reldb.tx.begin()
        if (immediate.success)
          await immediate.data.rollback()
        expect(immediate.success).toBe(false)
        expect((await queued).success).toBe(false)
      }
      finally {
        await other.data.rollback()
      }
      expect(await tx.data.query('SELECT pg_sleep(2)')).toMatchObject({
        success: false,
        error: {
          cause: { code: '57014' },
        },
      })
      expect(await tx.data.commit()).toMatchObject({
        success: false,
        error: { code: HaiReldbError.TRANSACTION_FAILED.code },
      })
    }
    finally {
      await tx.data.rollback()
    }
    expect(await reldb.sql.query('SELECT id FROM tx_timeout')).toEqual({
      success: true,
      data: [
        { id: 1 },
      ],
    })
  }
  finally {
    await reldb.close()
    expect((await reldb.init(config)).success).toBe(true)
  }
})
