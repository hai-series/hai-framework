import type { ReldbTableDef } from '@h-ai/reldb'
import { core } from '@h-ai/core'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import * as m from '#lib/paraglide/messages.js'
import { baseLocale } from '#lib/paraglide/runtime.js'

/** 初始化识图记录表和所有者查询索引。 */
export async function ensureVisionTable(): Promise<void> {
  const definition = {
    id: { type: 'TEXT', primaryKey: true, notNull: true },
    user_id: { type: 'TEXT' },
    storage_key: { type: 'TEXT', notNull: true },
    file_name: { type: 'TEXT', notNull: true },
    mime_type: { type: 'TEXT', notNull: true },
    prompt: { type: 'LONGTEXT' },
    analysis: { type: 'LONGTEXT', notNull: true },
    tags_json: { type: 'LONGTEXT', notNull: true },
    confidence: { type: 'REAL' },
    created_at: { type: 'BIGINT', notNull: true },
  } satisfies ReldbTableDef
  const ready = await reldb.prepareSchema('h5:vision_records', async ({ ddl, sql }) => {
    const created = await ddl.createTable('vision_records', definition)
    if (!created.success)
      return created
    const provider = reldb.config?.type
    const mysql = provider === 'mysql'
    const columnsQuery = provider === 'sqlite'
      ? `SELECT name, lower(type) AS kind, "notnull" AS required FROM pragma_table_info(?)`
      : `SELECT column_name AS name, lower(data_type) AS kind, CASE WHEN is_nullable='NO' THEN 1 ELSE 0 END AS required
         FROM information_schema.columns WHERE table_schema=${mysql ? 'DATABASE()' : 'current_schema()'} AND table_name=?`
    const schema = await sql.query<{ name: string, kind: string, required: number }>(columnsQuery, ['vision_records'])
    if (!schema.success)
      return schema
    const fields = new Map(schema.data.map(field => [field.name, field]))
    const confidence = fields.get('confidence')
    const createdAt = fields.get('created_at')
    const timeType = provider === 'sqlite'
      ? 'integer'
      : 'bigint'
    const scoreType = provider === 'sqlite'
      ? 'real'
      : mysql ? 'double' : 'double precision'
    if (fields.size !== Object.keys(definition).length || Object.keys(definition).some(name => !fields.has(name))
      || confidence?.required !== 0 || createdAt?.required !== 1
      || createdAt.kind !== timeType || confidence.kind !== scoreType) {
      return core.err(HaiReldbError.DDL_FAILED, m.vision_schema_mismatch({}, { locale: baseLocale }))
    }
    return ddl.createIndex('vision_records', 'idx_vision_records_user_created', {
      columns: ['user_id', 'created_at'],
    })
  })
  if (!ready.success)
    throw new Error(`Vision table initialization failed: ${ready.error.message}`, { cause: ready.error })
}

/** 只接受 BIGINT 驱动返回的整数毫秒，拒绝精度丢失及无效日期。 */
export function visionTimestamp(value: number | bigint | string): number | undefined {
  if (typeof value === 'string' && !/^\d+$/.test(value))
    return undefined
  const timestamp = Number(value)
  return Number.isSafeInteger(timestamp) && timestamp >= 0 && Number.isFinite(new Date(timestamp).getTime())
    ? timestamp
    : undefined
}
