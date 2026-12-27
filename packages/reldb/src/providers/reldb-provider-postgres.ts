/**
 * @h-ai/reldb — PostgreSQL Provider
 *
 * 基于 pg 的 PostgreSQL 数据库实现。
 * 按 Context + wrapOp → Factory 模式实现。
 * @module reldb-provider-postgres
 */

import type { HaiResult, PaginatedResult } from '@h-ai/core'
import type { ReldbConfig } from '../reldb-config.js'
import type {
  DdlOperations,
  DmlOperations,
  DmlWithTxOperations,
  ExecuteResult,
  PaginationQueryOptions,
  ReldbColumnDef,
  ReldbFunctions,
} from '../reldb-types.js'
import type { ReldbOpsContext } from './reldb-provider-base.js'

import type { ReldbProvider } from './reldb-provider-types.js'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { reldbM } from '../reldb-i18n.js'
import { quoteIdentifier } from '../reldb-security.js'
import { HaiReldbError } from '../reldb-types.js'
import {
  buildColumnSqlBase,
  buildDefaultCreateIndexSql,
  buildDefaultCreateTableSql,
  buildDefaultDropIndexSql,
  buildDefaultRenameTableSql,
} from './reldb-ddl-builder.js'
import { createBaseCrudManager, createBaseDdlOps, createBaseDmlOps, createBaseTxManager, queryPageAsync } from './reldb-provider-base.js'
import { createTxHandle, runPooledTransaction } from './reldb-tx-assembler.js'

const logger = core.logger.child({ module: 'reldb', scope: 'postgres' })

/** PostgreSQL 美元引号起始标记匹配（提至模块作用域避免每次调用重建） */
const PG_DOLLAR_TAG_REGEX = /^\$([A-Z_]\w*)?\$/i

// ─── pg 类型定义（避免强依赖） ───

/**
 * PostgreSQL 连接池接口
 * @example 模块内部上下文
 * ```ts
 * async function ready(pool: PgPool) {
 *   const client = await pool.connect()
 *   try { return await client.query('SELECT 1') } finally { client.release() }
 * }
 * ```
 */
interface PgPool {
  readonly waitingCount: number
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[], rowCount: number }>
  connect: () => Promise<PgClient & {
    on: (event: 'error', listener: () => void) => void
    off: (event: 'error', listener: () => void) => void
  }>
  end: () => Promise<void>
  on: (event: 'error', listener: (error: unknown) => void) => void
}

/**
 * PostgreSQL 客户端接口
 * @example 模块内部上下文
 * ```ts
 * async function ready(client: PgClient) {
 *   try { return await client.query('SELECT 1') } finally { client.release() }
 * }
 * ```
 */
interface PgClient {
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[], rowCount: number, command?: string }>
  release: (destroy?: boolean) => void
}

// ─── PostgreSQL Provider 实现 ───

/**
 * 创建 PostgreSQL Provider 实例
 *
 * @returns PostgreSQL Provider
 * @example 模块内部上下文
 * ```ts
 * const provider = createPostgresProvider()
 * const closed = await provider.close()
 * if (!closed.success) throw new Error(closed.error.message)
 * ```
 */
export function createPostgresProvider(): ReldbProvider {
  /** 连接池实例 */
  let pool: PgPool | null = null
  let queueLimit = 1000

  // pg 的 query 和事务入口均同步进入借用队列，入队前统一限制待处理数量。
  function availablePool(): PgPool {
    if (!pool || pool.waitingCount >= queueLimit)
      throw new Error('PostgreSQL connection queue unavailable')
    return pool
  }

  // pg-pool 在借出期间移除空闲监听。事务两条语句之间也可能失去主库，
  // 此时不能让客户端的 error 事件退出进程，后续命令也不能换连接重放。
  async function borrowClient(): Promise<PgClient> {
    const client = await availablePool().connect()
    let disconnected = false
    const onDisconnect = () => {
      if (disconnected)
        return
      disconnected = true
      logger.warn('PostgreSQL borrowed connection lost', {
        errorCode: HaiReldbError.TRANSACTION_FAILED.code,
        traceId: core.context.get().traceId ?? core.context.get().requestId ?? core.id.uuid(),
      })
    }
    client.on('error', onDisconnect)
    return {
      query(text, values) {
        if (disconnected)
          return Promise.reject(new Error('PostgreSQL connection lost'))
        return client.query(text, values)
      },
      release(destroy) {
        client.off('error', onDisconnect)
        client.release(disconnected || destroy)
      },
    }
  }

  /** 只有健康检查完成的连接才可供业务使用；清理失败仍保留底层资源。 */
  let ready = false
  // 关闭等待已借出的连接时，仍须使用原有路径。
  let schema: string | undefined
  const unavailableSchema = new Error(reldbM('reldb_postgresSchemaUnavailable'))
  let closing: Promise<HaiResult<void>> | null = null
  let activeTransactions = 0
  let transactionsDrained: Promise<void> = Promise.resolve()
  let resolveTransactions: (() => void) | null = null

  /** 在获取连接前登记事务，关闭时等待其提交/回滚并归还连接。 */
  function retainTransaction(): () => void {
    if (activeTransactions++ === 0)
      transactionsDrained = new Promise<void>((resolve) => { resolveTransactions = resolve })
    return () => {
      if (--activeTransactions === 0) {
        resolveTransactions?.()
        resolveTransactions = null
      }
    }
  }
  let currentConfig: ReldbConfig | null = null

  /** 保留所有权直到释放成功；合并并发关闭且立即阻止新操作。 */
  function closeResource(): Promise<HaiResult<void>> {
    ready = false
    currentConfig = null
    if (closing)
      return closing
    const owned = pool
    if (!owned)
      return Promise.resolve(core.ok(undefined))
    closing = (async (): Promise<HaiResult<void>> => {
      try {
        await transactionsDrained
        await owned.end()
        pool = null
        return core.ok(undefined)
      }
      catch (error) {
        return core.err(HaiReldbError.CONNECTION_FAILED, reldbM('reldb_postgresConnectionFailed', {
          params: {
            error: String(error),
          },
        }), error)
      }
    })().finally(() => { closing = null })
    return closing
  }

  // ─── 操作上下文 ───

  const ctx: ReldbOpsContext = {
    isConnected: () => ready && pool !== null,
    logger,
    operationLog: () => currentConfig?.operationLog,
  }

  // ─── 辅助函数 ───

  /**
   * 将 ? 占位符转换为 PostgreSQL 的 $1, $2, ... 格式
   *
   * 需要跳过字符串字面量（单/双引号）、美元引号块（$tag$...$tag$）以及行/块注释中的 `?`，
   * 避免 `SELECT 'a?b' WHERE x=?` 被错误重写为 `SELECT 'a$1' WHERE x=$2`。
   */
  function convertPlaceholders(sql: string): string {
    let out = ''
    let index = 0
    let i = 0
    const len = sql.length

    while (i < len) {
      const ch = sql[i]

      // 单引号字符串（含 SQL 标准 '' 转义）
      if (ch === '\'') {
        out += ch
        i++
        while (i < len) {
          const c = sql[i]
          out += c
          i++
          if (c === '\'') {
            if (sql[i] === '\'') {
              out += sql[i]
              i++
              continue
            }
            break
          }
        }
        continue
      }

      // 双引号标识符（含 "" 转义）
      if (ch === '"') {
        out += ch
        i++
        while (i < len) {
          const c = sql[i]
          out += c
          i++
          if (c === '"') {
            if (sql[i] === '"') {
              out += sql[i]
              i++
              continue
            }
            break
          }
        }
        continue
      }

      // PostgreSQL 美元引号：$tag$ ... $tag$ 或 $$ ... $$
      if (ch === '$') {
        const tagMatch = sql.slice(i).match(PG_DOLLAR_TAG_REGEX)
        if (tagMatch) {
          const tag = tagMatch[0]
          const end = sql.indexOf(tag, i + tag.length)
          if (end === -1) {
            out += sql.slice(i)
            i = len
          }
          else {
            out += sql.slice(i, end + tag.length)
            i = end + tag.length
          }
          continue
        }
      }

      // 单行注释 -- ... \n
      if (ch === '-' && sql[i + 1] === '-') {
        const nl = sql.indexOf('\n', i)
        if (nl === -1) {
          out += sql.slice(i)
          i = len
        }
        else {
          out += sql.slice(i, nl + 1)
          i = nl + 1
        }
        continue
      }

      // 块注释 /* ... */（支持简单嵌套处理：按首个结束标记终止）
      if (ch === '/' && sql[i + 1] === '*') {
        const endIdx = sql.indexOf('*/', i + 2)
        if (endIdx === -1) {
          out += sql.slice(i)
          i = len
        }
        else {
          out += sql.slice(i, endIdx + 2)
          i = endIdx + 2
        }
        continue
      }

      // 占位符替换
      if (ch === '?') {
        out += `$${++index}`
        i++
        continue
      }

      out += ch
      i++
    }

    return out
  }

  /** 事务错误消息生成 */
  function pgTxErrorMessage(detail: string): string {
    return reldbM('reldb_postgresTxFailed', {
      params: { error: detail },
    })
  }

  // ─── PostgreSQL 方言辅助 ───

  /** PostgreSQL 列类型映射 */
  function mapPgType(def: ReldbColumnDef): string {
    switch (def.type) {
      case 'TEXT':
      case 'LONGTEXT':
        return 'TEXT'
      case 'INTEGER':
        return def.autoIncrement ? 'BIGSERIAL' : 'INTEGER'
      case 'BIGINT':
        return 'BIGINT'
      case 'REAL':
        return 'DOUBLE PRECISION'
      case 'BLOB':
        return 'BYTEA'
      case 'BOOLEAN':
        return 'BOOLEAN'
      case 'TIMESTAMP':
        return 'TIMESTAMP'
      case 'JSON':
        return 'JSONB'
      default:
        return 'TEXT'
    }
  }

  /** PostgreSQL buildColumnSql */
  function pgBuildColumnSql(name: string, def: ReldbColumnDef): string {
    return buildColumnSqlBase(name, def, {
      quoteId: quoteIdentifier,
      mapType: mapPgType,
      inlinePrimaryKey: true,
      formatDefault: (d) => {
        if (d.defaultValue === undefined)
          return undefined
        if (typeof d.defaultValue === 'string'
          && (d.defaultValue === 'NOW()' || d.defaultValue === 'CURRENT_TIMESTAMP')) {
          return `DEFAULT ${d.defaultValue}`
        }
        return undefined // 走通用逻辑
      },
    })
  }

  /** 事务池可能每次分配不同后端。在同一事务中绑定路径，且不回退到 public。 */
  async function beginScoped(client: PgClient, begin: string) {
    await client.query(begin)
    if (!schema)
      return
    // pg_catalog 隐式优先。显式把 pg_temp 放在最后，避免它覆盖业务表。
    await client.query('SELECT pg_catalog.set_config(\'search_path\', $1, true)', [`"${schema}", pg_temp`])
    const check = await client.query('SELECT pg_catalog.current_schema() AS name')
    if ((check.rows[0] as { name?: string } | undefined)?.name !== schema)
      throw unavailableSchema
  }

  /** 独立语句也需借用同一个连接执行路径设置和业务查询，保留驱动错误供上层分类。 */
  async function query(sql: string, params?: unknown[]) {
    if (!schema)
      return availablePool().query(sql, params)
    let original: unknown
    const result = await withPgTransaction(
      'BEGIN',
      async client => core.ok(await client.query(sql, params)),
      (error) => {
        original = error
        return core.err(HaiReldbError.QUERY_FAILED, reldbM('reldb_postgresTxFailed'), error)
      },
    )
    if (!result.success)
      throw original ?? new Error(result.error.message)
    return result.data
  }

  /** 通用 pg queryFn → rows 适配 */
  async function pgQueryRows(
    queryFn: (text: string, values?: unknown[]) => Promise<{ rows: unknown[], rowCount: number }>,
    sql: string,
    params?: unknown[],
  ): Promise<unknown[]> {
    const result = await queryFn(convertPlaceholders(sql), params)
    return result.rows
  }

  /** 仅重试自动提交、单条幂等建表/索引的 PostgreSQL 系统目录竞争。事务失败须由调用方回滚。 */
  async function executeStatement(sql: string, params?: unknown[]) {
    try {
      return await query(sql, params)
    }
    catch (error) {
      const kind = /^\s*CREATE\s+(TABLE|(?:UNIQUE\s+)?INDEX)\s+IF\s+NOT\s+EXISTS\s+/i.exec(sql)?.[1]?.toUpperCase()
      const single = !sql.trim().replace(/;$/, '').includes(';')
      const catalogConflict = typeof error === 'object' && error !== null && 'code' in error && (
        (error.code === '23505' && 'schema' in error && error.schema === 'pg_catalog'
          && 'constraint' in error && (error.constraint === 'pg_class_relname_nsp_index' || (kind === 'TABLE' && error.constraint === 'pg_type_typname_nsp_index')))
        // 并发提交可能在系统目录检查之间触发重复关系或类型错误，此路径没有 schema/constraint。
        || (kind === 'TABLE' && 'routine' in error && (
          (error.routine === 'heap_create_with_catalog' && (error.code === '42P07' || error.code === '42710'))
          || (error.routine === 'TypeCreate' && error.code === '42710')
        ))
      )
      if (!kind || !single || !catalogConflict)
        throw error
      // 胜者已提交后原语句会命中 IF NOT EXISTS；第二次失败照常交由公共操作包装器返回。
      return query(sql, params)
    }
  }

  // ─── DDL 操作 ───

  /** 使用空临时表让 PostgreSQL 归一化新谓词，避免扫描或锁住业务表执行建索引。 */
  async function normalizeIndexPredicate(execute: PgClient['query'], table: string, where: string): Promise<string | undefined> {
    const name = quoteIdentifier(`hai_reldb_index_${core.id.uuid().replaceAll('-', '')}`)
    const tempTable = `pg_temp.${name}`
    await execute(`CREATE TEMP TABLE ${tempTable} (LIKE ${table}) ON COMMIT DROP`)
    await execute(`CREATE INDEX ON ${tempTable} ((1)) WHERE ${where}`)
    const normalized = await execute(
      'SELECT pg_catalog.pg_get_expr(indpred, indrelid) AS predicate FROM pg_catalog.pg_index WHERE indrelid = pg_catalog.to_regclass($1) AND indpred IS NOT NULL',
      [tempTable],
    )
    await execute(`DROP TABLE ${tempTable}`)
    return (normalized.rows[0] as { predicate?: string } | undefined)?.predicate
  }

  function createRawDdl(execute: PgClient['query'], scoped = false): DdlOperations {
    return {
      async createTable(name, columns, ifNotExists = true) {
        const quotedTable = quoteIdentifier(name)
        if (scoped && ifNotExists) {
          const found = await execute('SELECT 1 FROM pg_catalog.pg_class WHERE oid = pg_catalog.to_regclass($1) AND relkind IN (\'r\', \'p\')', [quotedTable])
          if (found.rows.length)
            return core.ok(undefined)
        }
        await execute(buildDefaultCreateTableSql(pgBuildColumnSql, quotedTable, columns, ifNotExists && !scoped))
        return core.ok(undefined)
      },
      async dropTable(name, ifExists) {
        const ifExistsClause = ifExists ? 'IF EXISTS ' : ''
        await execute(`DROP TABLE ${ifExistsClause}${quoteIdentifier(name)}`)
        return core.ok(undefined)
      },
      async addColumn(table, column, def) {
        const colSql = pgBuildColumnSql(column, def)
        await execute(`ALTER TABLE ${quoteIdentifier(table)} ADD COLUMN ${colSql}`)
        return core.ok(undefined)
      },
      async dropColumn(table, column) {
        await execute(`ALTER TABLE ${quoteIdentifier(table)} DROP COLUMN ${quoteIdentifier(column)}`)
        return core.ok(undefined)
      },
      async renameTable(oldName, newName) {
        await execute(buildDefaultRenameTableSql(quoteIdentifier(oldName), quoteIdentifier(newName)))
        return core.ok(undefined)
      },
      async createIndex(table, index, def) {
        const quotedTable = quoteIdentifier(table)
        const statement = buildDefaultCreateIndexSql(quoteIdentifier, quotedTable, quoteIdentifier(index), def)
        if (!scoped) {
          await execute(statement)
          return core.ok(undefined)
        }
        // 已有可用索引避免重复加表锁。同名其它对象由实际 CREATE INDEX 报错。
        const existing = await execute(`
          SELECT i.indisvalid AND i.indisunique = $3 AND i.indnatts = $4
            AND (i.indpred IS NOT NULL) = $5 AND i.indexprs IS NULL
            AND ARRAY(SELECT a.attname::text FROM unnest(i.indkey) WITH ORDINALITY AS k(num, pos)
              JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = k.num
              ORDER BY k.pos) = $6::text[] AS usable,
            pg_catalog.pg_get_expr(i.indpred, i.indrelid) AS predicate
          FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
          WHERE i.indrelid = pg_catalog.to_regclass($1) AND c.relname = $2
        `, [
          quotedTable,
          index,
          !!def.unique,
          def.columns.length,
          !!def.where,
          def.columns,
        ])
        const candidate = existing.rows[0] as { usable: boolean, predicate: string | null } | undefined
        if (candidate?.usable) {
          if (!def.where || (candidate.predicate !== null && candidate.predicate === await normalizeIndexPredicate(execute, quotedTable, def.where)))
            return core.ok(undefined)
          return core.err(HaiReldbError.DDL_FAILED, reldbM('reldb_schemaMismatch', {
            params: { table },
          }))
        }
        await execute(statement.replace('INDEX IF NOT EXISTS ', 'INDEX '))
        return core.ok(undefined)
      },
      async dropIndex(index, ifExists = true) {
        const sql = buildDefaultDropIndexSql(quoteIdentifier, index, ifExists)
        await execute(sql)
        return core.ok(undefined)
      },
      async raw(sql) {
        await execute(sql)
        return core.ok(undefined)
      },
    }
  }

  // ─── DML 操作 ───

  const rawDml: DmlOperations = {
    async query<T>(sql: string, params?: unknown[]): Promise<HaiResult<T[]>> {
      const rows = await pgQueryRows(query, sql, params)
      return core.ok(rows as T[])
    },
    async get<T>(sql: string, params?: unknown[]): Promise<HaiResult<T | null>> {
      const rows = await pgQueryRows(query, sql, params)
      return core.ok((rows[0] as T) ?? null)
    },
    async execute(sql: string, params?: unknown[]): Promise<HaiResult<ExecuteResult>> {
      const result = await executeStatement(convertPlaceholders(sql), params)
      return core.ok({ changes: result.rowCount ?? 0 })
    },
    async batch(statements) {
      return withPgTransaction(
        'BEGIN',
        client => createPgTxDmlOps(client).batch(statements),
        error => core.err(HaiReldbError.QUERY_FAILED, reldbM('reldb_batchFailed'), error),
      )
    },
    async queryPage<T>(options: PaginationQueryOptions): Promise<HaiResult<PaginatedResult<T>>> {
      const result = await queryPageAsync<T>(
        async (sql, params) => {
          const r = await query(convertPlaceholders(sql), params)
          return r.rows
        },
        options,
      )
      return core.ok(result)
    },
  }

  // ─── 事务 ───

  /** 创建事务连接上的 DML 操作 */
  function createPgTxDmlOps(client: PgClient): DmlOperations {
    const queryFn = (text: string, values?: unknown[]) => client.query(text, values)
    return {
      async query<T>(sql: string, params?: unknown[]): Promise<HaiResult<T[]>> {
        const rows = await pgQueryRows(queryFn, sql, params)
        return core.ok(rows as T[])
      },
      async get<T>(sql: string, params?: unknown[]): Promise<HaiResult<T | null>> {
        const rows = await pgQueryRows(queryFn, sql, params)
        return core.ok((rows[0] as T) ?? null)
      },
      async execute(sql: string, params?: unknown[]): Promise<HaiResult<ExecuteResult>> {
        const result = await queryFn(convertPlaceholders(sql), params)
        return core.ok({ changes: result.rowCount ?? 0 })
      },
      async batch(statements) {
        for (const { sql: s, params } of statements) {
          await queryFn(convertPlaceholders(s), params)
        }
        return core.ok(undefined)
      },
      async queryPage<T>(options: PaginationQueryOptions): Promise<HaiResult<PaginatedResult<T>>> {
        const result = await queryPageAsync<T>(
          async (sql, params) => {
            const r = await queryFn(convertPlaceholders(sql), params)
            return r.rows
          },
          options,
        )
        return core.ok(result)
      },
    }
  }

  async function beginTx(): Promise<HaiResult<DmlWithTxOperations>> {
    let client: PgClient | null = null

    const releaseOwnership = retainTransaction()
    try {
      client = await borrowClient()
      await beginScoped(client, 'BEGIN')
    }
    catch (error) {
      try {
        client?.release(true)
      }
      finally { releaseOwnership() }
      return core.err(HaiReldbError.TRANSACTION_FAILED, pgTxErrorMessage(String(error)), error)
    }

    const txDmlOps = createPgTxDmlOps(client)
    const guardedTxDmlOps = createBaseDmlOps({
      ...ctx,
      isConnected: () => client !== null,
    }, txDmlOps)
    let discardConnection = false
    const finish = async (command: 'COMMIT' | 'ROLLBACK') => {
      let result: Awaited<ReturnType<PgClient['query']>>
      try {
        result = await client!.query(command)
      }
      catch (error) {
        discardConnection = true
        throw error
      }
      if (command === 'COMMIT' && result.command !== 'COMMIT')
        throw new Error('PostgreSQL did not commit the transaction')
    }
    return core.ok(createTxHandle(guardedTxDmlOps, {
      commit: () => finish('COMMIT'),
      rollback: () => finish('ROLLBACK'),
      release: () => {
        try {
          client!.release(discardConnection)
        }
        finally {
          client = null
          releaseOwnership()
        }
      },
      errorMessage: pgTxErrorMessage,
    }))
  }

  /** 批量写入和建表在整个借用期间持有连接池，关闭操作等待事务结算。 */
  async function withPgTransaction<T>(
    begin: string,
    work: (client: PgClient, isConnected: () => boolean) => Promise<HaiResult<T>>,
    failure: (error: unknown) => HaiResult<never>,
  ): Promise<HaiResult<T>> {
    const releaseOwnership = retainTransaction()
    let client: PgClient | undefined
    let discard = false
    try {
      client = await borrowClient()
      const connection = client
      return await runPooledTransaction({
        begin: () => beginScoped(connection, begin),
        work: () => work(connection, () => client !== undefined),
        commit: async () => {
          const result = await connection.query('COMMIT')
          if (result.command !== 'COMMIT')
            throw new Error('PostgreSQL did not commit the transaction')
        },
        rollback: () => connection.query('ROLLBACK'),
        discard: () => { discard = true },
        failure,
      })
    }
    catch (error) {
      discard = true
      return failure(error)
    }
    finally {
      try {
        client?.release(discard)
      }
      finally {
        client = undefined
        releaseOwnership()
      }
    }
  }

  const prepareSchema: ReldbFunctions['prepareSchema'] = (key, prepare) => withPgTransaction(
    'BEGIN ISOLATION LEVEL READ COMMITTED',
    async (connection, isConnected) => {
      await connection.query('SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1, 0))', [key])
      const transactionContext = { ...ctx, isConnected }
      return prepare({
        sql: createBaseDmlOps(transactionContext, createPgTxDmlOps(connection)),
        ddl: createBaseDdlOps(transactionContext, createRawDdl((text, values) => connection.query(text, values), true)),
      })
    },
    error => core.err(HaiReldbError.DDL_FAILED, reldbM('reldb_ddlFailed'), error),
  )

  // ─── 组装 Provider ───

  const dmlOps = createBaseDmlOps(ctx, rawDml)

  return {
    async connect(config: ReldbConfig): Promise<HaiResult<void>> {
      if (config.type !== 'postgresql') {
        return core.err(HaiReldbError.UNSUPPORTED_TYPE, reldbM('reldb_postgresOnlyPostgresql'))
      }
      const previousCleanup = await closeResource()
      if (!previousCleanup.success)
        return previousCleanup
      try {
        // Node ESM 按需加载驱动，避免构建器生成无法执行的动态 require。
        const { Pool } = createRequire(import.meta.url)('pg')

        schema = config.schema
        queueLimit = config.pool.queueLimit
        pool = new Pool({
          connectionString: config.url,
          host: config.host,
          port: config.port,
          database: config.database,
          user: config.user,
          password: config.password,
          ssl: config.ssl,
          min: config.pool.min,
          max: config.pool.max,
          idleTimeoutMillis: config.pool.idleTimeout,
          connectionTimeoutMillis: config.pool.acquireTimeout,
          statement_timeout: config.pool.statementTimeout,
          lock_timeout: config.pool.lockTimeout,
        }) as PgPool

        // pg-pool 会移除损坏的空闲连接；必须监听 error，避免 EventEmitter 使进程退出。
        // 不记录 error/message/client，驱动错误可能携带 SQL、连接串或服务端敏感细节。
        pool.on('error', (error) => {
          const code = error && typeof error === 'object' && 'code' in error
            && typeof error.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(error.code)
            ? error.code
            : undefined
          logger.warn('PostgreSQL idle connection error; pool will replace connection', {
            code,
            name: error instanceof Error
              ? 'Error'
              : 'UnknownError',
          })
        })

        // 新容器网络的 DNS 可能短暂未就绪；仅启动探测的 EAI_AGAIN 有界重试，不重放业务 SQL。
        for (let attempt = 0; ; attempt++) {
          try {
            await query('SELECT 1')
            break
          }
          catch (error) {
            if (attempt >= 2 || typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'EAI_AGAIN')
              throw error
            await delay(250 * (attempt + 1))
          }
        }

        ready = true
        currentConfig = config
        logger.info('Connected to PostgreSQL', { host: config.host, port: config.port, database: config.database })
        return core.ok(undefined)
      }
      catch (error) {
        const cleanup = await closeResource()
        const result = error === unavailableSchema
          ? core.err(HaiReldbError.CONFIG_ERROR, reldbM('reldb_postgresSchemaUnavailable'))
          : core.err(HaiReldbError.CONNECTION_FAILED, reldbM('reldb_postgresConnectionFailed', {
              params: {
                error: String(error),
              },
            }), error)
        return cleanup.success || result.success
          ? result
          : core.err({
              ...result.error,
              ext: { cleanupPending: true, cleanupError: cleanup.error },
            })
      }
    },

    close: closeResource,

    isConnected: () => ctx.isConnected(),
    ddl: createBaseDdlOps(ctx, createRawDdl(executeStatement)),
    prepareSchema,
    sql: dmlOps,
    crud: createBaseCrudManager(dmlOps),
    tx: createBaseTxManager(ctx, beginTx),
  }
}
