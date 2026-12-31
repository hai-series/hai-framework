import type { HaiResult } from '@h-ai/core'
import type { DmlOperations } from '@h-ai/reldb'
import { aiM } from '../../ai-i18n.js'

/**
 * 只将组件定义中的表、列、索引名传给调用方，保留底层错误供诊断。
 * @example 模块内部上下文
 * ```ts
 * const error = schemaMismatch('hai_ai_sessions.version')
 * ```
 */
export function schemaMismatch(field: string) {
  return new Error(aiM('ai_storeSchemaMismatch', {
    params: { field },
  }))
}

function data<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result.data
}

/**
 * 同一份列定义用于准备和只读核验，列名、类型、非空约束、主键都必须匹配。
 * @example 模块内部上下文
 * ```ts
 * async function inspect(sql: DmlOperations) { return tableColumns(sql, 'hai_ai_sessions', true) }
 * ```
 */
export async function tableColumns(sql: DmlOperations, table: string, pg: boolean) {
  return data(await sql.query<{ name: string, kind: string, required: boolean | number, pk: boolean | number, collation?: string }>(pg
    ? `SELECT a.attname AS name, upper(pg_catalog.format_type(a.atttypid,a.atttypmod)) AS kind,
         a.attnotnull AS required, co.collname AS collation,
         EXISTS (SELECT FROM pg_catalog.pg_index i WHERE i.indrelid=c.oid AND i.indisprimary AND i.indnkeyatts=1 AND i.indkey[0]=a.attnum) AS pk
       FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid
       LEFT JOIN pg_catalog.pg_collation co ON co.oid=a.attcollation
       WHERE c.relname=? AND c.relnamespace=current_schema()::regnamespace AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped`
    : 'SELECT name, upper(type) AS kind, "notnull" AS required, pk FROM pragma_table_info(?)', [table]))
}

/**
 * PostgreSQL 和 SQLite 共用的结构检查。已有表仅校验，不改写。
 * @example 模块内部上下文
 * ```ts
 * async function verify(sql: DmlOperations) { await ensureTable(sql, 'hai_ai_sessions', ['id TEXT PRIMARY KEY'], true, 'validate') }
 * ```
 */
export async function ensureTable(sql: DmlOperations, table: string, definitions: string[], pg: boolean, mode: 'auto' | 'validate' | 'prepare') {
  const rows = await tableColumns(sql, table, pg)
  if (!rows.length) {
    if (mode === 'validate')
      throw schemaMismatch(table)
    data(await sql.execute(`CREATE TABLE IF NOT EXISTS ${table} (${definitions.join(', ')})`))
    return
  }
  for (const definition of definitions) {
    const [field, type] = definition.split(' ')
    const row = rows.find(item => item.name === field)
    const primary = definition.includes('PRIMARY KEY')
    const required = definition.includes('NOT NULL') || (pg && primary)
    if (!row || row.kind.replace('CHARACTER VARYING', 'VARCHAR') !== type || Boolean(row.pk) !== primary
      || Boolean(row.required) !== required || (pg && definition.includes('COLLATE') && row.collation !== 'C')) {
      throw schemaMismatch(`${table}.${field}`)
    }
  }
}

/**
 * 模式转换仅应用于受管记录。业务 JSON 中同名字段及任意用户输入不递归处理。
 * @example 模块内部上下文
 * ```ts
 * const utc = managedTime(0, true)
 * ```
 */
export function managedTime(input: unknown, utc: boolean) {
  if (utc) {
    const ms = Number(input)
    if ((typeof input === 'number' || typeof input === 'string') && Number.isSafeInteger(ms)
      && String(ms) === String(input) && ms >= -62135596800000 && ms <= 253402300799999) {
      return new Date(ms).toISOString()
    }
  }
  else if (typeof input === 'string' && input.length === 24) {
    const ms = Date.parse(input)
    if (Number.isFinite(ms) && new Date(ms).toISOString() === input)
      return ms
  }
  throw schemaMismatch('ACP')
}

/**
 * 交互记录内的期限影响审批和回执去重，使用与索引列相同的时间格式。
 * @example 模块内部上下文
 * ```ts
 * const stored = managedRecord('hai_ai_acp_managed_approvals', { deadline: 1000 }, true)
 * ```
 */
export function managedRecord(table: string, value: unknown, utc: boolean): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw schemaMismatch(table)
  const record = value as Record<string, unknown>
  if (table === 'hai_ai_acp_managed_grants') {
    return {
      ...record,
      expires: managedTime(record.expires, utc),
    }
  }
  if (table !== 'hai_ai_acp_managed_approvals')
    return value
  const result: Record<string, unknown> = {
    ...record,
    deadline: managedTime(record.deadline, utc),
  }
  if (record.receipt !== undefined) {
    const receipt = record.receipt as Record<string, unknown>
    result.receipt = {
      ...receipt,
      acceptedAt: managedTime(receipt.acceptedAt, utc),
    }
  }
  return result
}
