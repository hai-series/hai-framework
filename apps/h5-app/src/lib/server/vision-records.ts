import type { ReldbTableDef } from '@h-ai/reldb'
import { reldb } from '@h-ai/reldb'

// 旧表的 REAL 列不允许 NULL，使用分数有效区间外的值表示未提供，保留旧记录的原始分数。
export const missingVisionConfidence = -1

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
    confidence: { type: 'REAL', notNull: true },
    created_at: { type: 'BIGINT', notNull: true },
  } satisfies ReldbTableDef
  const created = await reldb.ddl.createTable('vision_records', definition)
  if (!created.success)
    throw new Error(`Vision table initialization failed: ${created.error.message}`)
  const schema = await reldb.schemaColumns('vision_records')
  if (!schema.success)
    throw new Error(`Vision table schema inspection failed: ${schema.error.message}`)
  if (schema.data.length !== Object.keys(definition).length || schema.data.some(column => !Object.hasOwn(definition, column)))
    throw new Error('Vision table does not match its current schema')
  const indexName = 'idx_vision_records_user_created'
  const columns = ['user_id', 'created_at']
  const mysql = reldb.config?.type === 'mysql'
  async function hasMysqlIndex(): Promise<boolean> {
    const index = await reldb.sql.get('SELECT index_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name=? AND index_name=? GROUP BY index_name HAVING GROUP_CONCAT(column_name ORDER BY seq_in_index)=?', [
      'vision_records',
      indexName,
      columns.join(','),
    ])
    if (!index.success)
      throw new Error(`Vision ownership index inspection failed: ${index.error.message}`)
    return index.data !== null
  }
  if (mysql && await hasMysqlIndex())
    return
  const indexed = await reldb.ddl.createIndex('vision_records', indexName, { columns })
  // MySQL 没有 CREATE INDEX IF NOT EXISTS。并发初始化时复核其他进程刚创建的索引。
  if (!indexed.success && !(mysql && await hasMysqlIndex()))
    throw new Error(`Vision ownership index initialization failed: ${indexed.error.message}`)
}

/** 兼容驱动返回的 BIGINT 和旧 SQLite 文本列的整数毫秒（可能带 .0），拒绝精度丢失及无效日期。 */
export function visionTimestamp(value: number | bigint | string): number | undefined {
  if (typeof value === 'string' && !/^\d+(?:\.0+)?$/.test(value))
    return undefined
  const timestamp = Number(value)
  return Number.isSafeInteger(timestamp) && timestamp >= 0 && Number.isFinite(new Date(timestamp).getTime())
    ? timestamp
    : undefined
}
