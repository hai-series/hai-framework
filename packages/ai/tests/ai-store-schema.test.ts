import type { HaiResult } from '@h-ai/core'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { reldb } from '@h-ai/reldb'
import { vecdb } from '@h-ai/vecdb'
import { expect, it, vi } from 'vitest'
import { postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { acquireQdrantContainer } from '../../vecdb/tests/helpers/qdrant-container.js'
import { ai, HaiAIError } from '../src/index.js'

function value<T>(result: HaiResult<T>) {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result.data
}
const validate = { schemaMode: 'validate' } as const

it('显式校验拒绝回退内存', async () => {
  expect(await ai.init({}, validate)).toMatchObject({
    success: false,
    error: { code: HaiAIError.CONFIGURATION_ERROR.code },
  })
})

it('postgreSQL 受限账号跨进程写入、读回、校验知识目录和缺失结构', async () => {
  const env = await postgresEnv()
  if (env.config.type !== 'postgresql')
    throw new Error('Invalid database type')
  let vector: Awaited<ReturnType<typeof acquireQdrantContainer>> | undefined
  const password = randomBytes(24).toString('hex')
  const schema = 'ai_schema_test'
  const script = fileURLToPath(new URL('./fixtures/ai-schema-node.mjs', import.meta.url))
  async function run(mode: string) {
    const { stdout } = await promisify(execFile)(process.execPath, [script, mode], {
      timeout: 20000,
      env: {
        ...process.env,
        HAI_TEST_SCHEMA_VECTOR: vector?.url,
        HAI_TEST_SCHEMA_DB: JSON.stringify({
          ...env.config,
          ...(mode === 'prepare'
            ? {}
            : { user: 'ai_reader', password }),
          schema,
        }),
      },
    })
    const line = stdout.split('\n').find(row => row.startsWith('RESULT:'))
    if (!line)
      throw new Error('No schema result')
    return JSON.parse(line.slice(7)) as { success: boolean, message?: string }
  }
  try {
    vector = await acquireQdrantContainer()
    value(await reldb.init(env.config))
    value(await reldb.sql.execute('CREATE SCHEMA ai_schema_test'))
    // PostgreSQL 的 CREATE ROLE 不支持绑定参数，交由数据库对一次性口令进行字面量转义。
    const create = value(await reldb.sql.get<{ statement: string }>('SELECT format(\'CREATE ROLE ai_reader LOGIN PASSWORD %L\', ?::text) AS statement', [password]))
    value(await reldb.sql.execute(create!.statement))
    value(await reldb.close())
    value(await reldb.init({ ...env.config, schema }))
    expect(await run('prepare')).toEqual({ success: true })
    value(await ai.prepareSchema())
    value(await ai.prepareSchema())
    expect(ai.isInitialized).toBe(false)
    value(await reldb.sql.execute('GRANT USAGE ON SCHEMA ai_schema_test TO ai_reader'))
    value(await reldb.sql.execute('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ai_schema_test TO ai_reader'))
    expect(await run('write')).toEqual({ success: true })
    expect(await run('read')).toEqual({ success: true })
    for (const [ddl, field] of [
      ['DELETE FROM hai_ai_memory_write_gate', 'hai_ai_memory_write_gate.marker'],
      ['DROP INDEX idx_hai_ai_sessions_object_id', 'idx_hai_ai_sessions_object_id'],
      ['DROP TABLE hai_ai_knowledge_documents', 'hai_ai_knowledge_documents'],
      ['ALTER TABLE hai_ai_sessions DROP COLUMN version', 'hai_ai_sessions.version'],
    ]) {
      value(await reldb.sql.execute(ddl))
      const result = await run('invalid')
      expect(result).toMatchObject({ success: false, code: HaiAIError.CONFIGURATION_ERROR.code, active: false })
      expect(result.message).toContain(field)
      if (!field.endsWith('.version')) {
        value(await ai.prepareSchema())
        value(await reldb.sql.execute('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ai_schema_test TO ai_reader'))
      }
    }
  }
  finally {
    await reldb.close()
    await vector?.release()
    await env.release?.()
  }
}, 120000)

it.each(['sqlite', 'postgresql'] as const)('%s 受管 ACP 截止和去重回执使用规范 UTC，拒绝非文本列', async (type) => {
  const env = await (type === 'sqlite'
    ? sqliteMemoryEnv()
    : postgresEnv())
  const scope = { tenantId: 'demo', userId: 'alice' }
  const deadline = Date.now() + 60000
  const read = () => reldb.sql.get<{ created_at: string | number, data: unknown }>('SELECT created_at, data FROM hai_ai_acp_managed_approvals WHERE id=?', ['approval'])
  try {
    value(await reldb.init(env.config))
    vi.spyOn(vecdb, 'isInitialized', 'get').mockReturnValue(true)
    value(await ai.prepareSchema())
    value(await reldb.sql.execute('INSERT INTO hai_ai_acp_managed_approvals (id,version,data,created_at,updated_at) VALUES (?,?,?,?,?)', [
      'approval',
      'first',
      JSON.stringify({
        scope,
        sessionId: 'session',
        deadline: new Date(deadline).toISOString(),
      }),
      new Date(0).toISOString(),
      new Date(1).toISOString(),
    ]))
    value(await ai.prepareSchema())
    value(await ai.prepareSchema())
    expect(value(await read())?.created_at).toBe('1970-01-01T00:00:00.000Z')
    value(await ai.init({}, validate))
    const scoped = ai.acp.scoped(scope)
    const receipt = value(await scoped.approvals.respond('approval', 'allow-once'))
    expect(receipt.acceptedAt).toHaveLength(24)
    const record = value(await read())!.data
    expect(typeof record === 'string'
      ? JSON.parse(record)
      : record).toMatchObject({
      deadline: new Date(deadline).toISOString(),
      receipt: { acceptedAt: receipt.acceptedAt },
    })
    await ai.close()
    value(await ai.init({}, validate))
    expect(value(await ai.acp.scoped(scope).approvals.respond('approval', 'allow-once')).acceptedAt).toBe(receipt.acceptedAt)
    await ai.close()
    value(await reldb.sql.execute('ALTER TABLE hai_ai_acp_managed_grants RENAME COLUMN created_at TO original_at'))
    value(await reldb.sql.execute('ALTER TABLE hai_ai_acp_managed_grants ADD COLUMN created_at BIGINT'))
    expect(await ai.init({}, validate)).toMatchObject({
      success: false,
      error: { code: HaiAIError.CONFIGURATION_ERROR.code },
    })
  }
  finally {
    await ai.close()
    vi.restoreAllMocks()
    await reldb.close()
    await env.release?.()
  }
}, 120000)
