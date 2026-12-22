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
import { sqlCommand } from '../reldb-wasm.js'
import { createBaseCrudManager, createBaseDdlOps, createBaseDmlOps, createBaseTxManager, queryPageAsync } from './reldb-provider-base.js'
import { createTxHandle, runPooledTransaction } from './reldb-tx-assembler.js'

const logger = core.logger.child({ module: 'reldb', scope: 'postgres' })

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
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[], rowCount: number }>
  connect: () => Promise<PgClient>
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
  /** 只有健康检查完成的连接才可供业务使用；清理失败仍保留底层资源。 */
  let ready = false
  // 关闭等待已借出的连接时，仍须使用原有路径。
  let schema: string | undefined
  let searchPath: [string, string, string] | undefined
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

  function convertPlaceholders(sql: string): string {
    return sqlCommand('pg', sql)
  }

  /** 事务错误消息生成 */
  function pgTxErrorMessage(detail: string): string {
    return reldbM('reldb_postgresTxFailed', {
      params: { error: detail },
    })
  }

  /** 事务池可能每次分配不同后端。在同一事务中绑定路径，且不回退到 public。 */
  async function beginScoped(client: PgClient, begin: string) {
    await client.query(begin)
    if (!searchPath)
      return
    const [bind, path, verify] = searchPath
    await client.query(bind, [path])
    const check = await client.query(verify)
    if ((check.rows[0] as { name?: string } | undefined)?.name !== schema)
      throw unavailableSchema
  }

  /** 独立语句也需借用同一个连接执行路径设置和业务查询，保留驱动错误供上层分类。 */
  async function query(sql: string, params?: unknown[]) {
    if (!schema)
      return pool!.query(sql, params)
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
      if (!error || typeof error !== 'object')
        throw error
      // 只把驱动白名单中的字符串传给 Rust，原始异常和绑定参数不离开宿主。
      const fields = error as Record<string, unknown>
      const field = (key: string) => typeof fields[key] === 'string'
        ? fields[key]
        : ''
      if (!sqlCommand<boolean>('pgRetry', sql, field('code'), field('schema'), field('constraint'), field('routine')))
        throw error
      // 胜者已提交后原语句会命中 IF NOT EXISTS；第二次失败照常交由公共操作包装器返回。
      return query(sql, params)
    }
  }

  // ─── DDL 操作 ───

  /** 使用空临时表让 PostgreSQL 归一化新谓词，避免扫描或锁住业务表执行建索引。 */
  async function normalizeIndexPredicate(execute: PgClient['query'], table: string, where: string): Promise<string | undefined> {
    const [createTable, createIndex, readPredicate, tempTable, dropTable] = sqlCommand<string[]>('pgPredicate', table, where, core.id.uuid())
    await execute(createTable)
    await execute(createIndex)
    const normalized = await execute(readPredicate, [tempTable])
    await execute(dropTable)
    return (normalized.rows[0] as { predicate?: string } | undefined)?.predicate
  }

  function createRawDdl(execute: PgClient['query'], scoped = false): DdlOperations {
    return {
      async createTable(name, columns, ifNotExists = true) {
        const quotedTable = quoteIdentifier(name)
        if (scoped && ifNotExists) {
          const found = await execute(sqlCommand('catalog', 'pgTable'), [quotedTable])
          if (found.rows.length)
            return core.ok(undefined)
        }
        await execute(sqlCommand('createTable', 'postgresql', name, columns, ifNotExists && !scoped))
        return core.ok(undefined)
      },
      async dropTable(name, ifExists) {
        await execute(sqlCommand('dropTable', 'postgresql', name, ifExists))
        return core.ok(undefined)
      },
      async addColumn(table, column, def) {
        await execute(sqlCommand('addColumn', 'postgresql', table, column, def))
        return core.ok(undefined)
      },
      async dropColumn(table, column) {
        await execute(sqlCommand('dropColumn', 'postgresql', table, column))
        return core.ok(undefined)
      },
      async renameTable(oldName, newName) {
        await execute(sqlCommand('renameTable', 'postgresql', oldName, newName))
        return core.ok(undefined)
      },
      async createIndex(table, index, def) {
        const quotedTable = quoteIdentifier(table)
        const statement = sqlCommand('createIndex', 'postgresql', table, index, def, !scoped)
        if (!scoped) {
          await execute(statement)
          return core.ok(undefined)
        }
        // 已有可用索引避免重复加表锁。同名其它对象由实际 CREATE INDEX 报错。
        const existing = await execute(sqlCommand('catalog', 'pgIndex'), [
          quotedTable,
          index,
          !!def.unique,
          def.columns.length,
          !!def.where,
          def.columns,
        ])
        const candidate = existing.rows[0] as { usable: boolean, predicate: string | null } | undefined
        if (candidate?.usable) {
          if (!def.where || (candidate.predicate !== null && candidate.predicate === await normalizeIndexPredicate(execute, table, def.where)))
            return core.ok(undefined)
          return core.err(HaiReldbError.DDL_FAILED, reldbM('reldb_schemaMismatch', {
            params: { table },
          }))
        }
        await execute(statement)
        return core.ok(undefined)
      },
      async dropIndex(index, ifExists = true) {
        const sql = sqlCommand('dropIndex', 'postgresql', index, ifExists)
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
      client = await pool!.connect()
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
      client = await pool!.connect()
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
      await connection.query(sqlCommand('catalog', 'pgLock'), [key])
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
        searchPath = schema
          ? sqlCommand('pgSearchPath', schema)
          : undefined
        pool = new Pool({
          connectionString: config.url,
          host: config.host,
          port: config.port,
          database: config.database,
          user: config.user,
          password: config.password,
          ssl: config.ssl,
          min: config.pool?.min,
          max: config.pool?.max ?? 10,
          idleTimeoutMillis: config.pool?.idleTimeout,
          connectionTimeoutMillis: config.pool?.acquireTimeout,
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
            const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
              ? error.code
              : ''
            const wait = sqlCommand<number | null>('probe', code, attempt)
            if (wait === null)
              throw error
            await delay(wait)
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
