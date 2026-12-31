/**
 * @h-ai/ai — 默认 DB 存储 Provider（reldb + vecdb）
 *
 * 基于 @h-ai/reldb 和 @h-ai/vecdb 的 AIStoreProvider 默认实现。
 * AI 默认初始化路径直接使用该实现，因此 @h-ai/reldb 与 @h-ai/vecdb 是运行时依赖。
 * @module ai-store-provider-db
 */

import type { HaiResult } from '@h-ai/core'

import type { DbType, DmlOperations, ReldbJsonOps, TxManager } from '@h-ai/reldb'
import type { VecdbFunctions } from '@h-ai/vecdb'
import type { AIRelStore, AIRelStoreCompareAndSwap, AIRelStoreOptions, AIStoreProvider, AIVectorBackend, AIVectorStore, AIVersionedRecord, KnowledgeStore, StoreFilter, StorePage, StoreScope, WhereClause, WhereOperator } from '../ai-store-types.js'
import type { KnowledgeCollectionManifest, KnowledgeDocumentManifest } from './ai-store-knowledge-db.js'
import { Buffer } from 'node:buffer'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { HaiVecdbError, vecdb } from '@h-ai/vecdb'
import { aiM } from '../../ai-i18n.js'
import { createDbKnowledgeStore } from './ai-store-knowledge-db.js'
import { ensureTable, managedRecord, managedTime, schemaMismatch } from './ai-store-schema.js'

const logger = core.logger.child({ module: 'ai', scope: 'store-provider-db' })

/** 内部 Store 以异常通知上层失败，不能把 SQL HaiResult 错误当空数据或写入成功。 */
function requireSqlSuccess<T>(result: HaiResult<T>): Extract<HaiResult<T>, { success: true }> {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result
}

/** 单条批量 SQL 的参数上限，保守低于 SQLite 默认 999 变量限制。 */
const MAX_BATCH_SQL_PARAMS = 900
const POSTGRES_SCHEMA_LOCK = 'hai:ai:store-schema'

/** 从业务数据读取可用于索引的 Unix 毫秒时间；没有时间字段时回退到写入时间。 */
function dataTimestamp<T>(data: T, field: 'createdAt' | 'updatedAt', fallback: number): number {
  if (typeof data !== 'object' || data === null)
    return fallback

  const value = (data as Record<string, unknown>)[field]
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback
}

/**
 * MySQL 单个索引列的真实结构；完整列、顺序、可见性和非唯一 BTREE 都必须匹配。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const column: MysqlIndexColumn = { column_name: 'object_id', seq_in_index: 1, non_unique: 1, sub_part: null, index_type: 'BTREE', collation: 'A', is_visible: 'YES', expression: null }
 * const usable = column.index_type === 'BTREE' && column.sub_part === null && column.is_visible === 'YES'
 * ```
 */
interface MysqlIndexColumn {
  column_name: string | null
  seq_in_index: number | string
  non_unique: number | string
  sub_part: number | null
  index_type: string
  collation: string | null
  is_visible: string
  expression: string | null
}

/**
 * 沿 HaiResult/Error cause 查找明确的 MySQL 错误码。
 */
function isMysqlError(error: unknown, code: string, errno: number): boolean {
  const seen = new Set<object>()
  let current = error
  while (current !== null && typeof current === 'object' && !seen.has(current)) {
    seen.add(current)
    const details = current as Record<string, unknown>
    if (details.code === code && details.errno === errno)
      return true
    current = details.cause
  }
  return false
}

/** 与查询使用同一固定表达式。只有拥有向量的记录会保护对应的点。 */
function memoryVectorKey(type: DbType): string {
  if (type === 'postgresql')
    return `(CASE WHEN jsonb_typeof(data->'vector') = 'array' THEN COALESCE(data->>'vectorId', id) END)`
  if (type === 'mysql')
    return 'memory_vector_key'
  return `(CASE WHEN json_type(data, '$.vector') = 'array' THEN COALESCE(json_extract(data, '$.vectorId'), id) END)`
}

// ─── ReldbAIRelStore 实现 ───

/**
 * 供后台维护任务尝试领取工作。协调行正忙时不执行回调，返回 undefined。
 * @example
 * ```ts
 * // 模块内部上下文
 * async function tryClock(store: MaintenanceStore<string>) {
 *   return store.tryWithWriteLock?.(locked => locked.currentTime())
 * }
 * ```
 */
export interface MaintenanceStore<T> extends AIRelStore<T> {
  tryWithWriteLock?: <R>(write: (store: AIRelStore<T>) => Promise<R>) => Promise<R | undefined>
}

/**
 * 基于 reldb 的持久化 AIRelStore 实现
 *
 * 将记录以 JSON 格式存储在 reldb 表中，支持 SQLite / PostgreSQL / MySQL。
 * 表结构：id PK, object_id?, session_id?, status?, ref_id?, data JSON, created_at, updated_at
 */
class ReldbAIRelStore<T> implements MaintenanceStore<T> {
  private readonly options?: AIRelStoreOptions & { utc?: boolean }
  private readonly sql: DmlOperations
  private readonly connection: DmlOperations
  private readonly table: string
  private readonly jsonOps: ReldbJsonOps
  private readonly dbType: DbType
  private readonly hasObjectId: boolean
  private readonly hasSessionId: boolean
  private readonly hasStatus: boolean
  private readonly hasRefId: boolean
  private readonly hasScopeIndex: boolean
  private readonly hasUpdatedAtIndex: boolean
  private readonly gate: string | undefined
  private readonly memoryVectorKey: string | undefined
  readonly withRelatedTransaction?: AIRelStore<T>['withRelatedTransaction']
  readonly updateExisting?: AIRelStore<T>['updateExisting']
  readonly extractionGenerations?: ReldbAIRelStore<{ generation: string }>
  readonly rankMemory?: AIRelStore<T>['rankMemory']
  readonly withWriteLock?: AIRelStore<T>['withWriteLock']
  readonly tryWithWriteLock?: MaintenanceStore<T>['tryWithWriteLock']
  readonly withRelatedWriteLock?: AIRelStore<T>['withRelatedWriteLock']
  readonly getMemoryVectorIds?: AIRelStore<T>['getMemoryVectorIds']

  constructor(sql: DmlOperations, table: string, jsonOps: ReldbJsonOps, dbType: DbType, options?: AIRelStoreOptions & { utc?: boolean }, tx?: TxManager) {
    this.options = options
    this.connection = sql
    this.sql = {
      ...sql,
      execute: (query, params) => sql.execute(query, params).then(requireSqlSuccess),
      query: <R>(query: string, params?: unknown[]) => sql.query<R>(query, params).then(requireSqlSuccess),
      get: <R>(query: string, params?: unknown[]) => sql.get<R>(query, params).then(requireSqlSuccess),
    }
    this.table = table
    this.jsonOps = jsonOps
    this.dbType = dbType
    this.hasObjectId = options?.hasObjectId ?? false
    this.hasSessionId = options?.hasSessionId ?? false
    this.hasStatus = options?.hasStatus ?? false
    this.hasRefId = options?.hasRefId ?? false
    this.hasScopeIndex = options?.hasScopeIndex ?? false
    this.hasUpdatedAtIndex = options?.hasUpdatedAtIndex ?? false
    if (tx) {
      this.withRelatedTransaction = (related, write) => {
        if (!(related instanceof ReldbAIRelStore) || related.connection !== sql || related.dbType !== dbType || related.jsonOps !== jsonOps)
          throw new TypeError('Related AI stores must share a database')
        return tx.wrap(connection => write(
          new ReldbAIRelStore<T>(connection, table, jsonOps, dbType, options),
          new ReldbAIRelStore(connection, related.table, jsonOps, dbType, related.options),
        )).then(result => requireSqlSuccess(result).data)
      }
    }
    if (options?.hasMemoryVectorIndex) {
      if (options.serializeWrites)
        this.extractionGenerations = new ReldbAIRelStore(sql, `${table}_extractions`, jsonOps, dbType)
      if (dbType === 'postgresql') {
        this.rankMemory = async (filter, rank) => {
          const params: unknown[] = []
          const conditions = this.buildAllConditions(filter, params)
          // JSONB 包含查询可以命中数组成员，再按标量等值检查，避免跨作用域挤占名额。
          if (filter.scope) {
            conditions.push('jsonb_typeof(data->\'scope\') = \'object\'')
            for (const [field, value] of Object.entries(filter.scope)) {
              conditions.push('(data->\'scope\'->(?::text)) = ?::jsonb')
              params.push(field, JSON.stringify(value))
            }
          }
          const where = conditions.length
            ? `WHERE ${conditions.join(' AND ')}`
            : ''
          // 与原生记忆共用权重和毫秒时钟，浮点运算及同分时的创建时间顺序保持一致。
          const result = requireSqlSuccess(await this.sql.query<{ data: unknown }>(`
            SELECT data FROM ${table} ${where}
            ORDER BY (
              (CASE WHEN strpos(lower(data->>'content'), ?::text) > 0 THEN 0.8::float8 ELSE 0 END * 0.8
                + (data->>'importance')::float8 * 0.2) * ?::float8
              + greatest(0, 1 - (?::float8 - (data->>'createdAt')::float8) / ?::float8) * ?::float8
            ) DESC, created_at DESC, id ASC LIMIT ?`, [
            ...params,
            rank.query.toLowerCase(),
            1 - rank.recencyWeight,
            rank.now,
            rank.maxAge,
            rank.recencyWeight,
            filter.limit,
          ]))
          return result.data.map(row => this.decodeData(row.data))
        }
      }
      if (tx && dbType !== 'sqlite') {
        this.updateExisting = async (ids, update) => {
          if (!ids.length)
            return []
          return requireSqlSuccess(await tx.wrap(async (connection) => {
            const rows = requireSqlSuccess(await connection.query<{ id: string, data: unknown }>(
              `SELECT id, data FROM ${table} WHERE id IN (${ids.map(() => '?').join(', ')}) ORDER BY id FOR UPDATE`,
              ids,
            ))
            // 行锁有效期内重读、重新授权并换版本，不能用打分时的旧值覆盖更新或复活删除。
            const changes = rows.data.flatMap(({ id, data }) => {
              const updated = update(this.decodeData(data))
              return updated
                ? [
                    { id, ...updated },
                  ]
                : []
            })
            const active = new ReldbAIRelStore<T>(connection, table, jsonOps, dbType, options)
            await active.saveMany(changes)
            const result = new Map(changes.map(item => [item.id, item.data]))
            return ids.flatMap(id => result.has(id)
              ? [
                  result.get(id)!,
                ]
              : [])
          })).data
        }
      }
      const key = memoryVectorKey(dbType)
      this.memoryVectorKey = key
      this.getMemoryVectorIds = async (ids) => {
        if (!ids.length)
          return []
        if (ids.length > 128)
          throw new RangeError('Too many memory vector keys')
        const readIds = async (connection: DmlOperations) => requireSqlSuccess(await connection.query<{ vector_id: string }>(
          `SELECT ${key} AS vector_id FROM ${table} WHERE ${key} IN (${ids.map(() => '?').join(', ')})`,
          ids,
        )).data.map(row => row.vector_id)
        // SQLite 共用连接，读取前等待同进程的其他事务结算。
        if (dbType === 'sqlite' && tx)
          return requireSqlSuccess(await tx.wrap(readIds)).data
        return readIds(this.sql)
      }
    }
    if (options?.serializeWrites && tx) {
      const gate = `${table}_write_gate`
      this.gate = gate
      const lockedWrite = async <R>(write: (connection: DmlOperations) => Promise<R>) => requireSqlSuccess(await tx.wrap(async (connection) => {
        // 首条语句即加锁，MySQL 的后续一致读不会使用等待前的快照。
        const locked = requireSqlSuccess(await connection.execute(`UPDATE ${gate} SET marker = 1 - marker WHERE id = 1`))
        if (locked.data.changes !== 1)
          throw new Error('Missing AI store write gate')
        return write(connection)
      })).data
      const inTransaction = (connection: DmlOperations) => new ReldbAIRelStore<T>(connection, table, jsonOps, dbType, options)
      this.withWriteLock = write => lockedWrite(connection => write(inTransaction(connection)))
      if (dbType === 'postgresql') {
        this.tryWithWriteLock = async write => requireSqlSuccess(await tx.wrap(async (connection) => {
          const gateRow = `SELECT id FROM ${gate} WHERE id = 1`
          const locked = requireSqlSuccess(await connection.get(`${gateRow} FOR UPDATE SKIP LOCKED`))
          if (locked.data)
            return write(inTransaction(connection))
          // 跳过正在领取的节点，协调行缺失则必须暴露故障。
          if (!requireSqlSuccess(await connection.get(gateRow)).data)
            throw new Error('Missing AI store write gate')
          return undefined
        })).data
      }
      this.withRelatedWriteLock = (related, write) => {
        if (!(related instanceof ReldbAIRelStore) || related.connection !== sql || related.dbType !== dbType || related.jsonOps !== jsonOps)
          throw new TypeError('Related AI stores must share a database')
        return lockedWrite(connection => write(
          inTransaction(connection),
          new ReldbAIRelStore(connection, related.table, jsonOps, dbType, related.options),
        ))
      }
    }
  }

  /** 创建表及索引（幂等） */
  async createTable(connection = this.connection, mode: 'auto' | 'prepare' | 'validate' = 'auto'): Promise<void> {
    const t = this.table
    const db = this.dbType
    const execute = async (statement: string) => requireSqlSuccess(await connection.execute(statement))
    const idType = db === 'mysql'
      ? 'VARCHAR(512)'
      : 'TEXT'
    const scopeType = db === 'mysql'
      ? 'VARCHAR(255)'
      : 'TEXT'
    const dataType = db === 'postgresql'
      ? 'JSONB'
      : db === 'mysql'
        ? 'JSON'
        : 'TEXT'

    const cols: string[] = [`id ${idType} PRIMARY KEY`]
    if (this.hasObjectId)
      cols.push(`object_id ${scopeType}`)
    if (this.hasSessionId)
      cols.push(`session_id ${scopeType}`)
    if (this.hasStatus)
      cols.push(`status ${scopeType}`)
    if (this.hasRefId)
      cols.push(`ref_id ${scopeType}`)
    const timeType = this.options?.utc
      ? db === 'postgresql'
        ? 'TEXT COLLATE "C"'
        : 'TEXT'
      : 'BIGINT'
    cols.push('version VARCHAR(36) NOT NULL', `data ${dataType} NOT NULL`, `created_at ${timeType} NOT NULL`, `updated_at ${timeType} NOT NULL`)

    if (db === 'mysql' && this.memoryVectorKey)
      cols.push(this.mysqlMemoryVectorColumn(this.memoryVectorKey))

    const managed = t.startsWith('hai_ai_acp_managed_')
    const inspect = db === 'postgresql' || (db === 'sqlite' && (mode !== 'auto' || managed))
    if (inspect)
      await ensureTable(connection, t, cols, db === 'postgresql', mode)
    else
      await execute(`CREATE TABLE IF NOT EXISTS ${t} (${cols.join(', ')})`)
    await this.extractionGenerations?.createTable(connection, mode)
    if (this.gate) {
      if (inspect)
        await ensureTable(connection, this.gate, ['id INTEGER PRIMARY KEY', 'marker INTEGER NOT NULL'], db === 'postgresql', mode)
      else
        await execute(`CREATE TABLE IF NOT EXISTS ${this.gate} (id INTEGER PRIMARY KEY, marker INTEGER NOT NULL)`)
      const present = inspect && requireSqlSuccess(await connection.get(`SELECT 1 FROM ${this.gate} WHERE id=1 AND marker IN (0,1)`)).data
      if (!present) {
        if (mode === 'validate')
          throw schemaMismatch(`${this.gate}.marker`)
        const conflict = db === 'mysql'
          ? 'ON DUPLICATE KEY UPDATE id = id'
          : 'ON CONFLICT(id) DO NOTHING'
        await execute(`INSERT INTO ${this.gate} (id, marker) VALUES (1, 0) ${conflict}`)
      }
    }

    const indexes: Array<[suffix: string, columns: string, method?: 'GIN']> = []
    if (this.hasObjectId)
      indexes.push(['object_id', 'object_id'])
    if (this.hasSessionId)
      indexes.push(['session_id', 'session_id'])
    if (this.hasObjectId && this.hasSessionId)
      indexes.push(['object_session', 'object_id, session_id'])
    if (this.hasStatus)
      indexes.push(['status', 'status'])
    if (this.hasRefId)
      indexes.push(['ref_id', 'ref_id'])
    if (this.hasUpdatedAtIndex)
      indexes.push(['updated_at', 'updated_at, id'])
    if (this.memoryVectorKey && db !== 'mysql')
      indexes.push(['vector_key', `(${this.memoryVectorKey})`])
    // 业务作用域索引：仅 PostgreSQL 支持 JSONB GIN，用于加速 data @> '{"scope":...}' 包含查询。
    if (this.hasScopeIndex && db === 'postgresql')
      indexes.push(['data_gin', 'data jsonb_path_ops', 'GIN'])

    // PostgreSQL 的 CREATE INDEX IF NOT EXISTS 即使跳过也会持有表的写入冲突锁。
    // 已存在的可用索引从目录确认，避免每个启动节点在已就绪的表上重复加锁。
    const existing = db === 'postgresql' && indexes.length > 0
      ? requireSqlSuccess(await connection.query<{ name: string, valid: boolean, method: string, keys: string }>(`
          SELECT c.relname AS name, (i.indisvalid AND i.indisready AND NOT i.indisunique AND i.indpred IS NULL) AS valid,
            am.amname AS method, pg_catalog.pg_get_indexdef(i.indexrelid) AS keys
          FROM pg_catalog.pg_index AS i JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
          JOIN pg_catalog.pg_am AS am ON am.oid = c.relam
          WHERE i.indrelid = pg_catalog.to_regclass(?)
        `, [t])).data
      : []
    const normalize = (value: string) => value.replace(/::text|[()\s"]/gu, '').replace('ELSENULLEND', 'END')
    for (const [suffix, columns, method] of indexes) {
      const name = `idx_${t}_${suffix}`
      if (db === 'mysql') {
        await this.createMysqlIndex(name, columns)
        continue
      }
      const index = existing.find(row => row.name === name)
      if (index) {
        const keys = index.keys.slice(index.keys.indexOf(' ('))
        if (!index.valid || index.method !== (method ?? 'btree').toLowerCase() || normalize(keys) !== normalize(columns))
          throw schemaMismatch(name)
        continue
      }
      if (mode === 'validate') {
        if (db === 'postgresql')
          throw schemaMismatch(name)
        const found = requireSqlSuccess(await connection.get<{ sql: string }>('SELECT sql FROM sqlite_master WHERE type=\'index\' AND tbl_name=? AND name=?', [t, name])).data
        if (!found || normalize(found.sql.slice(found.sql.indexOf('('))) !== normalize(columns))
          throw schemaMismatch(name)
        continue
      }
      const ifMissing = db === 'sqlite'
        ? 'IF NOT EXISTS '
        : ''
      const using = method
        ? ` USING ${method}`
        : ''
      await execute(`CREATE INDEX ${ifMissing}${name} ON ${t}${using} (${columns})`)
    }
    if (db === 'mysql' && this.memoryVectorKey)
      await this.createMysqlMemoryVectorIndex(this.memoryVectorKey)
  }

  /** MySQL 在建表时声明生成列，供向量键索引查询使用。 */
  private mysqlMemoryVectorColumn(key: string): string {
    return `${key} VARCHAR(512) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin GENERATED ALWAYS AS (
      CASE WHEN JSON_TYPE(JSON_EXTRACT(data, '$.vector')) = 'ARRAY'
        THEN COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(data, '$.vectorId')), 'null'), id) END
    ) VIRTUAL`
  }

  /** 核验生成列后创建索引。MySQL 查询使用命名生成列以命中索引。 */
  private async createMysqlMemoryVectorIndex(key: string): Promise<void> {
    const name = `idx_${this.table}_vector_key`
    const column = requireSqlSuccess(await this.sql.get<{ extra: string }>(
      'SELECT EXTRA AS extra FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [this.table, key],
    )).data
    if (column?.extra !== 'VIRTUAL GENERATED')
      throw new Error(aiM('ai_storeIndexMismatch'))
    await this.createMysqlIndex(name, key)
  }

  /**
   * MySQL 并发首次创建只接受明确的重复名称错误，并重读结构，权限/DDL/不匹配仍失败。
   */
  private async createMysqlIndex(name: string, columns: string): Promise<void> {
    const read = async () => requireSqlSuccess(await this.sql.query<MysqlIndexColumn>(
      'SELECT COLUMN_NAME AS column_name, SEQ_IN_INDEX AS seq_in_index, NON_UNIQUE AS non_unique, SUB_PART AS sub_part, INDEX_TYPE AS index_type, COLLATION AS collation, IS_VISIBLE AS is_visible, EXPRESSION AS expression FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? ORDER BY SEQ_IN_INDEX',
      [this.table, name],
    )).data
    const expected = columns.split(',').map(column => column.trim())
    const matches = (definition: MysqlIndexColumn[]) => definition.length === expected.length
      && definition.every((column, index) => column.column_name === expected[index]
        && Number(column.seq_in_index) === index + 1 && Number(column.non_unique) === 1
        && column.sub_part === null && column.index_type === 'BTREE' && column.collation === 'A'
        && column.is_visible === 'YES' && column.expression === null)
    const existing = await read()
    if (existing.length > 0) {
      if (!matches(existing))
        throw new Error(aiM('ai_storeIndexMismatch'))
      return
    }
    try {
      await this.sql.execute(`CREATE INDEX ${name} ON ${this.table}(${columns})`)
    }
    catch (error) {
      if (!isMysqlError(error, 'ER_DUP_KEYNAME', 1061))
        throw error
        // 两个节点都读到缺失时，败者只能在实际结构与预期一致后继续；不能吞掉其它失败。
      if (!matches(await read()))
        throw new Error(aiM('ai_storeIndexMismatch'), { cause: error })
    }
  }

  /** 普通写入也更换版本，使并发条件写入识别所有较新修改。 */
  async save(id: string, data: T, scope?: StoreScope): Promise<void> {
    await this.saveManyBatch([
      { id, data, scope },
    ], this.buildSaveColumnNames())
  }

  /** SQLite TEXT 需要解码；PostgreSQL JSONB/MySQL JSON 已由驱动解码，包含标量字符串。 */
  private decodeData(value: unknown): T {
    if (this.dbType === 'sqlite' && typeof value !== 'string')
      throw new TypeError('Invalid SQLite JSON record')
    const record: unknown = this.dbType === 'sqlite'
      ? JSON.parse(String(value))
      : structuredClone(value)
    return (this.options?.utc
      ? managedRecord(this.table, record, false)
      : record) as T
  }

  /** 数据和版本由同一次 SELECT 返回，禁止拆成两次不一致的读取。 */
  async readVersioned(id: string): Promise<AIVersionedRecord<T> | undefined> {
    const found = requireSqlSuccess(await this.sql.get<{ version: string, data: unknown }>(`SELECT version, data FROM ${this.table} WHERE id = ?`, [id]))
    if (!found.data)
      return undefined
    return {
      version: found.data.version,
      data: this.decodeData(found.data.data),
    }
  }

  /** 所有节点从持久化端读取租约时钟；不使用进程 Date.now() 判断共享 owner 是否过期。 */
  async currentTime(): Promise<number> {
    const found = requireSqlSuccess(await this.sql.get<{ now: number | string }>(`SELECT ${this.databaseClock()} AS now`))
    if (!found.data || !Number.isFinite(Number(found.data.now)))
      throw new Error('Store clock unavailable')
    return Math.floor(Number(found.data.now))
  }

  /** 仅由当前已验证的数据库类型选择时钟表达式。 */
  private databaseClock(): string {
    if (this.dbType === 'postgresql')
      return '(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)'
    if (this.dbType === 'mysql')
      // NOW/CURRENT_TIMESTAMP 固定在语句开始时；SYSDATE 在行锁等待结束后仍取实际时钟。
      return '(UNIX_TIMESTAMP(SYSDATE(3)) * 1000)'
    return 'CAST((julianday(\'now\') - 2440587.5) * 86400000 AS INTEGER)'
  }

  /** 原子检查版本和可选存储端期限；lease 续租或本地布尔值不能替代最终条件。 */
  async compareAndSwap(id: string, input: AIRelStoreCompareAndSwap<T>): Promise<string | undefined> {
    if (input.notAfter !== undefined && !Number.isSafeInteger(input.notAfter))
      throw new RangeError('Invalid Store write deadline')
    const version = crypto.randomUUID()
    const now = Date.now()
    const columns = this.buildSaveColumnNames()
    const values = this.buildSaveValues(id, input.data, input.scope, now)
    values[columns.indexOf('version')] = version
    const deadline = input.notAfter === undefined
      ? '1 = 1'
      : `${this.databaseClock()} < ?`
    const deadlineParams = input.notAfter === undefined
      ? []
      : [input.notAfter]
    if (input.expectedVersion !== undefined) {
      const updated = columns.filter(column => column !== 'id' && column !== 'created_at'
        && (input.scope !== undefined || ['version', 'data', 'updated_at'].includes(column)))
      const result = requireSqlSuccess(await this.sql.execute(
        `UPDATE ${this.table} SET ${updated.map(column => `${column} = ?`).join(', ')} WHERE id = ? AND version = ? AND ${deadline}`,
        [
          ...updated.map(column => values[columns.indexOf(column)]),
          id,
          input.expectedVersion,
          ...deadlineParams,
        ],
      ))
      return result.data.changes === 1
        ? version
        : undefined
    }
    try {
      // MySQL 不用 INSERT IGNORE：除唯一主键冲突外，任何故障都必须向上抛出。
      const conflict = this.dbType === 'mysql'
        ? ''
        : ' ON CONFLICT(id) DO NOTHING'
      const result = requireSqlSuccess(await this.sql.execute(
        `INSERT INTO ${this.table} (${columns.join(', ')}) SELECT ${values.map(() => '?').join(', ')} WHERE ${deadline}${conflict}`,
        [
          ...values,
          ...deadlineParams,
        ],
      ))
      return result.data.changes === 1
        ? version
        : undefined
    }
    catch (error) {
      if (this.dbType === 'mysql') {
        let cause: unknown = error
        for (let depth = 0; depth < 8 && cause && typeof cause === 'object'; depth++) {
          if (('code' in cause && cause.code === 'ER_DUP_ENTRY') || ('errno' in cause && cause.errno === 1062))
            return undefined
          cause = 'cause' in cause
            ? cause.cause
            : undefined
        }
      }
      throw error
    }
  }

  async saveMany(items: Array<{ id: string, data: T, scope?: StoreScope }>): Promise<void> {
    if (items.length === 0)
      return

    const colNames = this.buildSaveColumnNames()
    const rowsPerBatch = Math.max(1, Math.floor(MAX_BATCH_SQL_PARAMS / colNames.length))

    // 大批量入库时使用多行 INSERT，减少 SQL 往返；按参数数分批避免 SQLite / MySQL 参数上限。
    for (let start = 0; start < items.length; start += rowsPerBatch) {
      // 每批都是参数化批量 SQL；顺序执行避免同一连接上并发写入争抢。
      await this.saveManyBatch(items.slice(start, start + rowsPerBatch), colNames)
    }
  }

  async get(id: string): Promise<T | undefined> {
    const result = await this.sql.get<{ data: unknown }>(`SELECT data FROM ${this.table} WHERE id = ?`, [id])
    if (!result.success || !result.data)
      return undefined
    return this.decodeData(result.data.data)
  }

  async query(filter: StoreFilter<T>): Promise<T[]> {
    const { sql, params } = this.buildQuery(filter)
    const result = requireSqlSuccess(await this.sql.query<{ data: unknown }>(sql, params))
    return result.data.map(row => this.decodeData(row.data))
  }

  async queryPage(filter: StoreFilter<T>, page: { offset: number, limit: number }): Promise<StorePage<T>> {
    const countParams: unknown[] = []
    const countConditions = this.buildAllConditions(filter, countParams)
    let countSql = `SELECT COUNT(*) as cnt FROM ${this.table}`
    if (countConditions.length > 0)
      countSql += ` WHERE ${countConditions.join(' AND ')}`
    const count = requireSqlSuccess(await this.sql.get<{ cnt: number | string }>(countSql, countParams)).data

    const { sql, params } = this.buildQuery({ ...filter, limit: undefined })
    const pagedSql = `${sql} LIMIT ? OFFSET ?`
    const rows = requireSqlSuccess(await this.sql.query<{ data: unknown }>(pagedSql, [...params, page.limit, page.offset])).data

    return {
      items: rows.map(row => this.decodeData(row.data)),
      total: Number(count?.cnt ?? 0),
    }
  }

  async remove(id: string): Promise<boolean> {
    const deleted = requireSqlSuccess(await this.sql.execute(`DELETE FROM ${this.table} WHERE id = ?`, [id]))
    return deleted.data.changes > 0
  }

  async queryKeys(filter: StoreFilter<T>, cursor?: { updatedAt: number, id: string }) {
    const params: unknown[] = []
    const conditions = this.buildAllConditions(filter, params)
    if (cursor) {
      conditions.push('(updated_at > ? OR (updated_at = ? AND id > ?))')
      const time = this.storeTime(cursor.updatedAt)
      params.push(time, time, cursor.id)
    }
    const where = conditions.length
      ? ` WHERE ${conditions.join(' AND ')}`
      : ''
    const result = await this.sql.query<{ id: string, updated_at: number | string, version: string }>(
      `SELECT id, updated_at, version FROM ${this.table}${where} ORDER BY updated_at, id LIMIT ?`,
      [...params, filter.limit ?? 64],
    )
    return requireSqlSuccess(result).data.map(row => ({
      id: row.id,
      updatedAt: this.options?.utc
        ? Number(managedTime(row.updated_at, false))
        : Number(row.updated_at),
      version: row.version,
    }))
  }

  async removeIfUnchanged(id: string, version: string) {
    const deleted = await this.sql.execute(`DELETE FROM ${this.table} WHERE id = ? AND version = ?`, [id, version])
    return requireSqlSuccess(deleted).data.changes === 1
  }

  async removeBy(filter: StoreFilter<T>): Promise<number> {
    const params: unknown[] = []
    const conditions = this.buildAllConditions(filter, params)
    const where = conditions.length > 0
      ? ` WHERE ${conditions.join(' AND ')}`
      : ''
    const result = requireSqlSuccess(await this.sql.execute(`DELETE FROM ${this.table}${where}`, params))
    return result.data.changes
  }

  async count(filter: StoreFilter<T> = {}): Promise<number> {
    const params: unknown[] = []
    const conditions = this.buildAllConditions(filter, params)
    let sql = `SELECT COUNT(*) as cnt FROM ${this.table}`
    if (conditions.length > 0)
      sql += ` WHERE ${conditions.join(' AND ')}`
    const result = requireSqlSuccess(await this.sql.get<{ cnt: number | string }>(sql, params))
    return Number(result.data?.cnt ?? 0)
  }

  async clear(filter: StoreFilter<T> = {}): Promise<void> {
    await this.removeBy(filter)
  }

  /** 构造 save/saveMany 共用的列名，确保批量写入与单条写入索引列一致。 */
  private buildSaveColumnNames(): string[] {
    const colNames = ['id']
    if (this.hasObjectId)
      colNames.push('object_id')
    if (this.hasSessionId)
      colNames.push('session_id')
    if (this.hasStatus)
      colNames.push('status')
    if (this.hasRefId)
      colNames.push('ref_id')
    colNames.push('version', 'data', 'created_at', 'updated_at')
    return colNames
  }

  /** 构造单行 upsert 参数；动态值全部通过 params 传入，SQL 中不拼接用户输入。 */
  private buildSaveValues(id: string, data: T, scope: StoreScope | undefined, now: number): unknown[] {
    const values: unknown[] = [id]
    if (this.hasObjectId)
      values.push(scope?.objectId ?? null)
    if (this.hasSessionId)
      values.push(scope?.sessionId ?? null)
    if (this.hasStatus)
      values.push(scope?.status ?? null)
    if (this.hasRefId)
      values.push(scope?.refId ?? null)
    values.push(
      crypto.randomUUID(),
      JSON.stringify(this.options?.utc
        ? managedRecord(this.table, data, true)
        : data),
      this.storeTime(dataTimestamp(data, 'createdAt', now)),
      this.storeTime(dataTimestamp(data, 'updatedAt', now)),
    )
    return values
  }

  /** 构造跨数据库 upsert 更新片段；列名来自内部白名单，不接受外部输入。 */
  private buildSaveUpdateParts(): string[] {
    const valueRef = (column: string) => this.dbType === 'mysql'
      ? `VALUES(${column})`
      : `excluded.${column}`
    const updateParts: string[] = [`version = ${valueRef('version')}`, `data = ${valueRef('data')}`, `updated_at = ${valueRef('updated_at')}`]
    if (this.hasObjectId)
      updateParts.push(`object_id = ${valueRef('object_id')}`)
    if (this.hasSessionId)
      updateParts.push(`session_id = ${valueRef('session_id')}`)
    if (this.hasStatus)
      updateParts.push(`status = ${valueRef('status')}`)
    if (this.hasRefId)
      updateParts.push(`ref_id = ${valueRef('ref_id')}`)
    return updateParts
  }

  /** 执行一批参数化 upsert；调用方已按数据库参数上限切好 batch。 */
  private async saveManyBatch(items: Array<{ id: string, data: T, scope?: StoreScope }>, colNames: string[]): Promise<void> {
    const now = Date.now()
    const values: unknown[] = []
    const placeholders = items.map(({ id, data, scope }) => {
      const rowValues = this.buildSaveValues(id, data, scope, now)
      values.push(...rowValues)
      return `(${rowValues.map(() => '?').join(', ')})`
    })

    const updateParts = this.buildSaveUpdateParts()
    const conflictSql = this.dbType === 'mysql'
      ? `ON DUPLICATE KEY UPDATE ${updateParts.join(', ')}`
      : `ON CONFLICT(id) DO UPDATE SET ${updateParts.join(', ')}`

    await this.sql.execute(
      `INSERT INTO ${this.table} (${colNames.join(', ')}) VALUES ${placeholders.join(', ')} ${conflictSql}`,
      values,
    )
  }

  private buildQuery(filter: StoreFilter<T>): { sql: string, params: unknown[] } {
    let sql = `SELECT data FROM ${this.table}`
    const params: unknown[] = []
    const conditions = this.buildAllConditions(filter, params)
    if (conditions.length > 0)
      sql += ` WHERE ${conditions.join(' AND ')}`

    if (filter.afterId !== undefined) {
      sql += ' ORDER BY id ASC'
    }
    else if (filter.orderBy) {
      const dir = filter.orderBy.direction === 'asc'
        ? 'ASC'
        : 'DESC'
      const field = String(filter.orderBy.field)
      if (field === 'createdAt') {
        sql += ` ORDER BY created_at ${dir}`
      }
      else if (field === 'updatedAt') {
        sql += ` ORDER BY updated_at ${dir}`
      }
      else {
        const { sql: jsonSql, params: jsonParams } = this.jsonOps.extract('data', `$.${field}`)
        params.push(...jsonParams)
        sql += ` ORDER BY ${jsonSql} ${dir}`
      }
    }
    else {
      sql += ` ORDER BY created_at DESC`
    }

    if (filter.limit !== undefined) {
      sql += ` LIMIT ?`
      params.push(Math.max(0, filter.limit))
    }
    return { sql, params }
  }

  private storeTime(value: number) {
    return this.options?.utc
      ? managedTime(value, true)
      : value
  }

  private buildAllConditions(filter: StoreFilter<T>, params: unknown[]): string[] {
    const conditions: string[] = []
    if (filter.afterId !== undefined) {
      conditions.push('id > ?')
      params.push(filter.afterId)
    }
    if (filter.updatedBefore !== undefined) {
      conditions.push('updated_at < ?')
      params.push(this.storeTime(filter.updatedBefore))
    }
    if (filter.objectId !== undefined && this.hasObjectId) {
      conditions.push('object_id = ?')
      params.push(filter.objectId)
    }
    if (filter.sessionId !== undefined && this.hasSessionId) {
      conditions.push('session_id = ?')
      params.push(filter.sessionId)
    }
    if (filter.status && this.hasStatus) {
      if (Array.isArray(filter.status)) {
        conditions.push(`status IN (${filter.status.map(() => '?').join(', ')})`)
        params.push(...filter.status)
      }
      else {
        conditions.push('status = ?')
        params.push(filter.status)
      }
    }
    if (filter.refId && this.hasRefId) {
      conditions.push('ref_id = ?')
      params.push(filter.refId)
    }
    // 业务作用域下推：仅 PostgreSQL 用 JSONB 包含查询（可命中 GIN 索引）。
    // 其它后端为 no-op —— 结果不受影响，由调用方在内存中完成 scope 匹配。
    if (filter.scope && Object.keys(filter.scope).length > 0 && this.dbType === 'postgresql') {
      conditions.push('data @> ?::jsonb')
      params.push(JSON.stringify({ scope: filter.scope }))
    }
    if (filter.where)
      conditions.push(...this.buildWhereConditions(filter.where, params))
    return conditions
  }

  private buildWhereConditions(where: WhereClause<T>, params: unknown[]): string[] {
    const conditions: string[] = []
    for (const key of Object.keys(where)) {
      const value = (where as Record<string, unknown>)[key]
      const compare = (item: unknown) => this.jsonComparisonValue(this.options?.utc && (key === 'deadline' || key === 'expires')
        ? managedTime(item, true)
        : item)
      const path = `$.${key}`
      if (this.isWhereOperator(value)) {
        const op = value as WhereOperator<unknown>
        if (op.$in !== undefined && Array.isArray(op.$in)) {
          const { sql: jsonSql, params: jsonParams } = this.jsonOps.extract('data', path)
          params.push(...jsonParams)
          conditions.push(`${jsonSql} IN (${op.$in.map(() => this.jsonComparisonParameter()).join(', ')})`)
          params.push(...op.$in.map(value => compare(value)))
        }
        if (op.$ne !== undefined) {
          const { sql: expression, params: pathParams } = this.jsonOps.extract('data', path)
          // 缺失字段由 SQL NULL 表示，仍然符合不等于指定值的条件。
          conditions.push(`COALESCE(${expression} <> ${this.jsonComparisonParameter()}, TRUE)`)
          params.push(...pathParams, compare(op.$ne))
        }
        if (op.$gte !== undefined) {
          const { sql: j, params: p } = this.jsonOps.extract('data', path)
          params.push(...p)
          conditions.push(`${j} >= ${this.jsonComparisonParameter()}`)
          params.push(compare(op.$gte))
        }
        if (op.$gt !== undefined) {
          const { sql: j, params: p } = this.jsonOps.extract('data', path)
          params.push(...p)
          conditions.push(`${j} > ${this.jsonComparisonParameter()}`)
          params.push(compare(op.$gt))
        }
        if (op.$lte !== undefined) {
          const { sql: j, params: p } = this.jsonOps.extract('data', path)
          params.push(...p)
          conditions.push(`${j} <= ${this.jsonComparisonParameter()}`)
          params.push(compare(op.$lte))
        }
        if (op.$lt !== undefined) {
          const { sql: j, params: p } = this.jsonOps.extract('data', path)
          params.push(...p)
          conditions.push(`${j} < ${this.jsonComparisonParameter()}`)
          params.push(compare(op.$lt))
        }
      }
      else {
        const { sql: jsonSql, params: jsonParams } = this.jsonOps.extract('data', path)
        params.push(...jsonParams)
        conditions.push(`${jsonSql} = ${this.jsonComparisonParameter()}`)
        params.push(compare(value))
      }
    }
    return conditions
  }

  private jsonComparisonParameter(): string {
    if (this.dbType === 'postgresql')
      return '?::jsonb'
    return this.dbType === 'mysql'
      ? 'CAST(? AS JSON)'
      : '?'
  }

  private jsonComparisonValue(value: unknown): unknown {
    if (this.dbType !== 'sqlite')
      return JSON.stringify(value)
    return typeof value === 'boolean'
      ? Number(value)
      : value
  }

  private isWhereOperator<V>(value: unknown): value is WhereOperator<V> {
    if (typeof value !== 'object' || value === null || Array.isArray(value))
      return false
    const keys = Object.keys(value)
    return keys.length > 0 && keys.every(k => [
      '$in',
      '$ne',
      '$gte',
      '$gt',
      '$lte',
      '$lt',
    ].includes(k))
  }
}

// ─── VecdbAIVectorStore 实现 ───

/** 内部 Store 使用显式异常通知调用方，向量写入失败不能继续登记为成功。 */
function requireVecdbSuccess<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result.data
}

/** 以共享后端为准懒建集合；并发创建的 already-exists 可继续，其它错误必须传播。 */
async function ensureVecdbCollection(database: VecdbFunctions, name: string, dimension: number): Promise<void> {
  const exists = requireVecdbSuccess(await database.collection.exists(name))
  if (exists)
    return
  const created = await database.collection.create(name, { dimension })
  if (!created.success && created.error.code !== HaiVecdbError.COLLECTION_ALREADY_EXISTS.code)
    requireVecdbSuccess(created)
}

/**
 * 基于 vecdb 的持久化向量存储实现
 *
 * 使用 vecdb.vector / vecdb.collection 子对象操作向量数据。
 * 集合在首次 upsert 时按需创建（lazy），clear 时 drop 集合。
 */
class VecdbAIVectorStore implements AIVectorStore {
  private readonly vecdb: VecdbFunctions
  private readonly collection: string
  readonly scan?: AIVectorStore['scan']

  constructor(vecdb: VecdbFunctions, collection: string) {
    const config = vecdb.config
    if (config?.type === 'pgvector' && Buffer.byteLength(`${config.tablePrefix}${collection}`) > 63)
      throw new Error(aiM('ai_storeVectorCollectionNameTooLong'))
    this.vecdb = vecdb
    this.collection = collection
    const scan = vecdb.vector.scan?.bind(vecdb.vector)
    if (scan) {
      this.scan = async (options) => {
        const result = await scan(collection, options)
        if (!result.success && result.error.code === HaiVecdbError.COLLECTION_NOT_FOUND.code)
          return { items: [] }
        return requireVecdbSuccess(result)
      }
    }
  }

  async upsert(id: string, vector: number[], metadata?: Record<string, unknown>): Promise<void> {
    await this.upsertMany([
      { id, vector, metadata },
    ])
  }

  async upsertMany(entries: Array<{ id: string, vector: number[], metadata?: Record<string, unknown> }>): Promise<void> {
    if (!entries.length)
      return
    await ensureVecdbCollection(this.vecdb, this.collection, entries[0]!.vector.length)
    requireVecdbSuccess(await this.vecdb.vector.upsert(this.collection, entries))
  }

  async search(vector: number[], options?: { topK?: number, minScore?: number, filter?: Record<string, unknown> }): Promise<Array<{ id: string, score: number, content?: string, metadata?: Record<string, unknown> }>> {
    // 过滤校验/执行失败必须向上层传播，不能伪装成空的合法检索结果。
    return requireVecdbSuccess(await this.vecdb.vector.search(this.collection, vector, options))
  }

  async remove(id: string): Promise<void> {
    // 从未写入向量或集合已删除时，删除是已完成的幂等操作；查询故障仍须传播。
    if (!requireVecdbSuccess(await this.vecdb.collection.exists(this.collection)))
      return
    requireVecdbSuccess(await this.vecdb.vector.delete(this.collection, [id]))
  }

  async removeMany(ids: string[]): Promise<void> {
    const result = await this.vecdb.vector.delete(this.collection, ids)
    if (!result.success && result.error.code !== HaiVecdbError.COLLECTION_NOT_FOUND.code)
      requireVecdbSuccess(result)
  }

  async clear(_filter?: Record<string, unknown>): Promise<void> {
    const exists = requireVecdbSuccess(await this.vecdb.collection.exists(this.collection))
    if (exists)
      requireVecdbSuccess(await this.vecdb.collection.drop(this.collection))
  }
}

// ─── Provider 工厂 ───

/**
 * DB Provider 依赖
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function bind(sql: DmlOperations, tx: TxManager, jsonOps: ReldbJsonOps, vector: VecdbFunctions): DbStoreProviderDeps {
 *   return { sql, tx, jsonOps, dbType: 'postgresql', vecdb: vector }
 * }
 * ```
 */
export interface DbStoreProviderDeps {
  schemaMode?: 'auto' | 'prepare' | 'validate'
  sql: DmlOperations
  /** PostgreSQL 必须提供同一数据库的事务管理器。 */
  tx?: TxManager
  jsonOps: ReldbJsonOps
  dbType?: DbType
  vecdb: VecdbFunctions
}

/**
 * 创建默认 DB 存储 Provider
 *
 * 基于 reldb + vecdb 的 AIStoreProvider 实现。
 * reldb 用于关系数据存储，vecdb 用于向量存储。
 * PostgreSQL 用同一事务锁定并准备表、索引及写入门闩；失败时回滚，不发布 Store。
 * MySQL 首次建索引只在明确的 1061 重复名称后重查并接受匹配结构；其它 DDL 失败向上传播。
 * initialize 等待全部已启动 DDL 结束，失败不回滚 MySQL 已创建结构，也不关闭调用方的依赖。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function prepare(deps: DbStoreProviderDeps) {
 *   const provider = createDbStoreProvider(deps)
 *   const store = provider.createRelStore<{ title: string }>('hai_ai_example', { hasObjectId: true })
 *   await provider.initialize()
 *   await store.save('doc-1', { title: '指南' }, { objectId: 'user-1' })
 *   await provider.close?.() // 只释放本 Provider 状态；借用的 reldb/vecdb 由调用方关闭。
 * }
 * ```
 */
export function createDbStoreProvider(deps: DbStoreProviderDeps): AIStoreProvider {
  const { sql, tx, jsonOps, vecdb: vecdbDep } = deps
  const dbType = deps.dbType ?? 'sqlite'
  const mode = deps.schemaMode ?? 'auto'
  const documents = new ReldbAIRelStore<KnowledgeDocumentManifest>(sql, 'hai_ai_knowledge_documents', jsonOps, dbType, { hasObjectId: true, hasSessionId: true })
  const collections = new ReldbAIRelStore<KnowledgeCollectionManifest>(sql, 'hai_ai_knowledge_collections', jsonOps, dbType)

  /** 同一张表的 Store 按登记顺序补齐各自的索引。 */
  const relStores = new Map<string, ReldbAIRelStore<unknown>[]>()

  async function prepareTables(groups: Iterable<Array<Pick<ReldbAIRelStore<unknown>, 'createTable'>>>): Promise<void> {
    if (dbType === 'postgresql' || mode !== 'auto') {
      if (!tx)
        throw new TypeError(aiM('ai_storeTransactionRequired'))
      const prepared = await tx.wrap(async (connection) => {
        // 同一事务持有结构锁，校验路径不发出 DDL 或补写协调行。
        if (dbType === 'postgresql') {
          requireSqlSuccess(await connection.execute('SET TRANSACTION ISOLATION LEVEL READ COMMITTED'))
          requireSqlSuccess(await connection.execute('SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(?, 0))', [POSTGRES_SCHEMA_LOCK]))
        }
        for (const stores of groups) {
          for (const store of stores)
            await store.createTable(connection, mode)
        }
      })
      if (!prepared.success && prepared.error.cause instanceof Error)
        throw prepared.error.cause
      requireSqlSuccess(prepared)
      return
    }

    // 同表串行、独立表并行；失败后仍等待所有在途 DDL，避免关闭连接时操作尚未结束。
    const results = await Promise.allSettled(Array.from(groups, async (stores) => {
      for (const store of stores)
        await store.createTable()
    }))
    for (const result of results) {
      if (result.status === 'rejected')
        throw result.reason
    }
  }

  return {
    name: 'db',
    get stateScope(): 'local' | 'shared' {
      const vector = vecdbDep.config
      const sharedVector = vector?.type === 'qdrant' || vector?.type === 'pgvector' || (vector?.type === 'chroma' && (!vector.path || Boolean(vector.url)))
      return dbType !== 'sqlite' && sharedVector
        ? 'shared'
        : 'local'
    },

    createRelStore<T>(name: string, options?: AIRelStoreOptions): AIRelStore<T> {
      const utc = dbType !== 'mysql' && name.startsWith('hai_ai_acp_managed_')
      const store = new ReldbAIRelStore<T>(sql, name, jsonOps, dbType, utc
        ? { ...options, utc }
        : options, tx)
      const stores = relStores.get(name) ?? []
      stores.push(store as ReldbAIRelStore<unknown>)
      relStores.set(name, stores)
      return store
    },

    createVectorStore(name: string): AIVectorStore {
      return new VecdbAIVectorStore(vecdbDep, name)
    },

    getVectorBackend(): AIVectorBackend | undefined {
      const connection = vecdbDep.rawConnection
      return connection
        ? { ...connection }
        : undefined
    },

    createKnowledgeStore(): KnowledgeStore {
      return createDbKnowledgeStore({
        documents,
        collections,
        vecdb: vecdbDep,
        prepare: () => mode === 'auto'
          ? prepareTables([
              [documents, collections],
            ])
          : Promise.resolve(),
      })
    },

    async initialize(): Promise<void> {
      if (relStores.size > 0) {
        const groups: Array<Array<Pick<ReldbAIRelStore<unknown>, 'createTable'>>> = [
          ...relStores.values(),
        ]
        if (mode !== 'auto')
          groups.push([documents, collections])
        await prepareTables(groups)
        logger.debug('DB store provider initialized', { tableCount: relStores.size })
      }
    },

    async close(): Promise<void> {
      relStores.clear()
    },
  }
}

// ─── Singleton 便捷工厂 ───

/**
 * 检查 reldb + vecdb 是否已初始化
 *
 * 由 ai-main.ts 在创建默认 DB Provider 前调用。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * if (!isDbStoreAvailable()) {
 *   const missing = getUnavailableDbDeps()
 *   throw new Error('Missing AI dependencies: ' + missing.join(', '))
 * }
 * ```
 */
export function isDbStoreAvailable(): boolean {
  return reldb.isInitialized && vecdb.isInitialized
}

/**
 * 获取未初始化的依赖名称列表
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const missing = getUnavailableDbDeps()
 * if (missing.length > 0) throw new Error('Initialize first: ' + missing.join(', '))
 * ```
 */
export function getUnavailableDbDeps(): string[] {
  const missing: string[] = []
  if (!reldb.isInitialized)
    missing.push('reldb')
  if (!vecdb.isInitialized)
    missing.push('vecdb')
  return missing
}

/**
 * 从已初始化的 reldb/vecdb 单例创建默认 DB Provider。
 *
 * 调用方先检查依赖就绪；生产共享能力由实际数据库和向量后端决定，不由配置标签推断。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * if (!isDbStoreAvailable()) throw new Error('Initialize reldb and vecdb first')
 * const provider = createDbStoreProviderFromModules()
 * provider.createRelStore<{ content: string }>('hai_ai_notes')
 * await provider.initialize()
 * await provider.close?.()
 * ```
 */
export function createDbStoreProviderFromModules(schemaMode?: DbStoreProviderDeps['schemaMode']): AIStoreProvider {
  return createDbStoreProvider({
    schemaMode,
    sql: reldb.sql,
    tx: reldb.tx,
    jsonOps: reldb.json,
    dbType: reldb.config?.type,
    vecdb,
  })
}
