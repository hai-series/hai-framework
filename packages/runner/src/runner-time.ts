import type { DbType, DmlOperations } from '@h-ai/reldb'
import { core } from '@h-ai/core'
import { runnerM } from './runner-i18n.js'
import { HaiRunnerError } from './runner-types.js'

/**
 * 调度计算使用毫秒。MySQL 的 BIGINT 可能由驱动返回为字符串。
 * @example 模块内部上下文
 * ```ts
 * const epoch = readTime('1970-01-01T00:00:00.000Z')
 * ```
 */
export function readTime(value: string | number): number {
  if (typeof value === 'string' && value.length === 24) {
    const time = Date.parse(value)
    if (Number.isFinite(time) && new Date(time).toISOString() === value)
      return time
  }
  const ms = Number(value)
  if (!Number.isSafeInteger(ms) || String(ms) !== String(value))
    throw new RangeError('Invalid Runner timestamp')
  return ms
}

/** PostgreSQL 采用 UTC 和 C 排序，SQLite 采用固定 3 位小数和二进制排序。 */
function utcSql(ms: string, pg: boolean) {
  return pg
    ? `(to_char(timestamp 'epoch' + (${ms}) * interval '1 millisecond', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') COLLATE "C")`
    : `strftime('%Y-%m-%dT%H:%M:%fZ', (${ms}) / 1000.0, 'unixepoch')`
}

/**
 * 条件写入在最终语句读取存储时钟；扫描和清理使用索引可比较的同格式边界。
 * @example 模块内部上下文
 * ```ts
 * const sql = runnerClock('postgresql').extend
 * ```
 */
export function runnerClock(type: DbType | undefined) {
  const pg = type === 'postgresql'
  const utc = type !== 'mysql'
  const clock = pg
    ? 'CAST(FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000) AS BIGINT)'
    : type === 'mysql'
      ? 'CAST(UNIX_TIMESTAMP(SYSDATE(3)) * 1000 AS UNSIGNED)'
      : 'CAST((julianday(\'now\') - 2440587.5) * 86400000 AS INTEGER)'
  const statement = pg
    ? 'CAST(FLOOR(EXTRACT(EPOCH FROM statement_timestamp()) * 1000) AS BIGINT)'
    : type === 'mysql'
      ? 'CAST(UNIX_TIMESTAMP(CURRENT_TIMESTAMP(3)) * 1000 AS SIGNED)'
      : clock
  const encode = (sql: string) => utc
    ? utcSql(sql, pg)
    : sql
  return {
    now: encode(clock),
    statementTime: encode(statement),
    extend: encode(`${clock} + ?`),
    cutoff: encode(`${statement} - ?`),
    empty: utc ? 'NULL' : '0',
    bind: (time: number) => utc
      ? new Date(time).toISOString()
      : time,
  }
}

/**
 * 执行中的租约、队列和交付时间在相应状态进入前为空。
 * @example 模块内部上下文
 * ```ts
 * const fields = timeColumns.hai_runner_nodes
 * ```
 */
export const timeColumns: Record<string, Record<string, boolean>> = {
  hai_runner_executions: {
    created_at: true,
    updated_at: true,
    leased_until: false,
    queue_until: false,
    run_until: false,
    reconciled_at: false,
  },
  hai_runner_nodes: { seen_at: true, expires_at: true },
  hai_runner_events: { created_at: true },
  hai_runner_event_delivery: { pending_at: false, retry_at: false },
}

/**
 * 对外统一使用固定宽度 UTC。数字输入仅来自 MySQL 或内部时钟。
 * @example 模块内部上下文
 * ```ts
 * const epoch = isoTime(0)
 * ```
 */
export function isoTime(value: string | number): string {
  const iso = new Date(readTime(value)).toISOString()
  if (iso.length !== 24)
    throw new RangeError('Invalid UTC year')
  return iso
}

function mismatch(field: string) {
  return core.err(HaiRunnerError.UNAVAILABLE, runnerM('runner_timeSchema', {
    params: { field },
  }))
}

/**
 * 核验既有表的物理列。缺列、非 UTC 类型或不兼容的空值约束都拒绝。
 * @example 模块内部上下文
 * ```ts
 * async function inspect(sql: DmlOperations) { return checkTimeSchema(sql, true) }
 * ```
 */
export async function checkTimeSchema(sql: DmlOperations, pg: boolean) {
  const query = pg
    ? `SELECT c.relname AS tbl, a.attname AS name, t.typname AS kind, a.attnotnull AS required, co.collname AS collation
       FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute a ON c.oid=a.attrelid
       JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
       LEFT JOIN pg_catalog.pg_collation co ON co.oid=a.attcollation
       WHERE c.relnamespace=current_schema()::regnamespace AND c.relkind IN ('r','p')
       AND c.relname IN (?, ?, ?, ?) AND a.attnum > 0 AND NOT a.attisdropped`
    : `SELECT m.name AS tbl, p.name, lower(p.type) AS kind, p."notnull" AS required
       FROM sqlite_master m JOIN pragma_table_info(m.name) p
       WHERE m.type='table' AND m.name IN (?, ?, ?, ?)`
  const found = await sql.query<{ tbl: string, name: string, kind: string, required: boolean | number, collation?: string }>(query, Object.keys(timeColumns))
  if (!found.success)
    return found
  if (!found.data.length)
    return core.ok(undefined)
  for (const [table, fields] of Object.entries(timeColumns)) {
    for (const [name, required] of Object.entries(fields)) {
      const row = found.data.find(item => item.tbl === table && item.name === name)
      if (row?.kind !== 'text' || Boolean(row.required) !== required || (pg && row.collation !== 'C'))
        return mismatch(`${table}.${name}`)
    }
  }
  return core.ok(true)
}
