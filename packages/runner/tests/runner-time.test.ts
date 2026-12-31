import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { expect, it } from 'vitest'
import { postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { HaiRunnerError, runner } from '../src/index.js'

function value<T>(result: HaiResult<T>) {
  if (!result.success)
    throw new Error(result.error.message, { cause: result.error })
  return result.data
}

it.each(['sqlite', 'postgresql'] as const)('%s 执行和交付时间支持空库、重启、拒绝旧表', async (type) => {
  const env = await (type === 'sqlite'
    ? sqliteMemoryEnv()
    : postgresEnv())
  const scope = { tenantId: 'demo', userId: 'alice' }
  const api = { nodeId: 'api', executor: false }
  const read = () => reldb.sql.get<{ created_at: string, leased_until: string | null, queue_until: string, run_until: string | null }>(
    'SELECT created_at, leased_until, queue_until, run_until FROM hai_runner_executions WHERE kind = ?',
    ['test.time'],
  )
  try {
    value(await reldb.init(env.config))
    value(await runner.init(api))
    const job = value(await runner.submit({
      scope,
      kind: 'test.time',
      input: {},
      queueTimeoutMs: 60000,
    }))
    value(await runner.close())
    const due = value(await read())!.queue_until
    value(await reldb.sql.execute('UPDATE hai_runner_executions SET created_at=? WHERE id=?', [
      new Date(0).toISOString(),
      job.id,
    ]))
    value(await reldb.sql.execute(`INSERT INTO hai_runner_event_delivery (id,execution_token,sink_id,pending_json,pending_at,retry_at)
      VALUES ('first','token','archive','{}','1970-01-01T00:00:00.000Z','1970-01-01T00:00:00.001Z'),('empty','token2','archive',NULL,NULL,NULL)`))
    expect(value(await read())).toEqual({
      created_at: '1970-01-01T00:00:00.000Z',
      queue_until: due,
      leased_until: null,
      run_until: null,
    })
    expect(value(await reldb.sql.query('SELECT pending_at, retry_at FROM hai_runner_event_delivery ORDER BY id'))).toEqual([
      { pending_at: null, retry_at: null },
      { pending_at: '1970-01-01T00:00:00.000Z', retry_at: '1970-01-01T00:00:00.001Z' },
    ])
    value(await runner.init({ ...api }))
    expect(value(await runner.get(scope, job.id))).toMatchObject({ createdAt: '1970-01-01T00:00:00.000Z', revision: job.revision })
    expect(value(await runner.stats())).toMatchObject({ oldestQueuedAt: '1970-01-01T00:00:00.000Z' })
    const next = value(await runner.submit({ scope, kind: 'test.time', input: 1 }))
    const page = value(await runner.listInputs(scope, 'test.time', { limit: 1 }))
    expect(value(await runner.listInputs(scope, 'test.time', { limit: 1, cursor: page.nextCursor })).items[0].id).toBe(next.id)
    value(await runner.close())
    value(await runner.init({ nodeId: 'worker', pollMs: 20 }))
    let runs = 0
    value(runner.register('test.time', async (input, context) => {
      runs++
      value(await context.emit({ type: 'done' }))
      return input
    }))
    await expect.poll(async () => value(await runner.get(scope, next.id)).status, { timeout: 5000 }).toBe('succeeded')
    await expect.poll(async () => value(await runner.get(scope, job.id)).status, { timeout: 5000 }).toBe('succeeded')
    expect(runs).toBe(2)
    const events = value(await runner.eventsPage(scope, job.id))
    expect(events.items[0].createdAt).toMatch(/\.\d{3}Z$/u)
    expect(value(await runner.nodes())[0].expiresAt).toHaveLength(24)
    value(await runner.close())
    value(await runner.init(api))
    expect(value(await runner.eventsPage(scope, job.id))).toMatchObject({ executionToken: events.executionToken, latestSequence: 1 })
    value(await runner.close())
    value(await reldb.sql.execute('ALTER TABLE hai_runner_event_delivery RENAME COLUMN retry_at TO old_retry_at'))
    value(await reldb.sql.execute('ALTER TABLE hai_runner_event_delivery ADD COLUMN retry_at BIGINT'))
    expect(await runner.init(api)).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.UNAVAILABLE.code },
    })
  }
  finally {
    await runner.close()
    await reldb.close()
    await env.release?.()
  }
}, 120000)
