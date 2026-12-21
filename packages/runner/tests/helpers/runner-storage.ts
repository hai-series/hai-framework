import type { HaiResult } from '@h-ai/core'
import type { RunnerFunctions } from '../../src/index.js'
import { reldb } from '@h-ai/reldb'
import { expect } from 'vitest'
import { HaiRunnerError } from '../../src/index.js'

const scope = { tenantId: 'storage', userId: 'reader' }
const other = { ...scope, userId: 'other' }

function value<T>(result: HaiResult<T>) {
  expect(result.success).toBe(true)
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

/** API 和执行节点共享数据库，覆盖自动扫描、手动删除与重建的交错顺序。 */
export async function verifyRetention(api: RunnerFunctions, worker: RunnerFunctions) {
  const kind = 'storage.retention'
  const task = {
    scope,
    kind,
    input: { key: 1 },
    idempotencyKey: 'original',
    reuseKey: 'shared',
    retentionMode: 'manual' as const,
  }
  const { id } = value(await api.submit(task))
  const alias = { ...task, idempotencyKey: 'alias' }
  const conflict = {
    success: false,
    error: { code: HaiRunnerError.CONFLICT.code },
  }
  expect(await worker.submit({ ...task, retentionMode: 'auto' })).toMatchObject(conflict)
  expect(await worker.submit({ ...alias, retentionMode: 'auto' })).toMatchObject(conflict)
  expect(value(await api.find(scope, kind, 'alias'))).toBeUndefined()
  expect(value(await worker.submit(alias)).id).toBe(id)
  expect(await api.submit({ ...alias, retentionMode: 'auto' })).toMatchObject(conflict)
  const { executionToken } = value(await api.eventsPage(scope, id))
  const target = { id, executionToken }
  expect(await api.purge(scope, kind, target)).toMatchObject(conflict)
  const unregister = value(worker.register(kind, async (_, context) => {
    value(await context.emit('ready'))
    return true
  }))
  try {
    await expect.poll(() => api.get(scope, id), { timeout: 5000 }).toMatchObject({
      success: true,
      data: { status: 'succeeded' },
    })
    const automatic = {
      scope,
      kind,
      input: null,
      idempotencyKey: 'automatic',
    }
    const autoId = value(await api.submit(automatic)).id
    expect(value(await api.submit({ ...automatic, retentionMode: 'auto' })).id).toBe(autoId)
    expect(await worker.submit({ ...automatic, retentionMode: 'manual' })).toMatchObject(conflict)
    await expect.poll(() => api.get(scope, autoId), { timeout: 5000 }).toMatchObject({
      success: true,
      data: { status: 'succeeded' },
    })
    const autoToken = value(await worker.eventsPage(scope, autoId)).executionToken
    expect(await api.purge(scope, kind, { id: autoId, executionToken: autoToken })).toMatchObject(conflict)
    value(await reldb.sql.execute('UPDATE hai_runner_executions SET updated_at = 0 WHERE id IN (?, ?)', [id, autoId]))
    await expect.poll(() => api.find(scope, kind, automatic.idempotencyKey), { timeout: 5000 }).toEqual({ success: true, data: undefined })
    expect(value(await api.stats()).oldestDueAt).toBeNull()
    expect(value(await worker.purge(other, kind, target)).removed).toBe(false)
    expect(value(await worker.purge(scope, kind.toUpperCase(), target)).removed).toBe(false)
    expect(value(await api.events(scope, id))).toMatchObject([
      { data: 'ready' },
    ])
    expect(value(await worker.find(scope, kind, 'alias'))?.id).toBe(id)

    const purged = await Promise.all([
      api.purge(scope, kind, target),
      worker.purge(scope, kind, target),
    ])
    expect(purged.map(result => value(result).removed).sort()).toEqual([false, true])
    expect(value(await api.find(scope, kind, 'alias'))).toBeUndefined()
    expect(value(await worker.find(scope, kind, 'original'))).toBeUndefined()
    expect(value(await reldb.sql.get('SELECT id FROM hai_runner_events WHERE execution_id = ?', [id]))).toBeNull()
    expect(value(await api.submit(task)).id).toBe(id)
    await expect.poll(() => api.get(scope, id), { timeout: 5000 }).toMatchObject({
      success: true,
      data: { status: 'succeeded' },
    })
    expect(await worker.purge(scope, kind, target)).toMatchObject(conflict)
    const fresh = value(await api.eventsPage(scope, id))
    expect(fresh.executionToken).not.toBe(executionToken)
    expect(fresh.items).toHaveLength(1)
    expect(value(await worker.purge(scope, kind, { id, executionToken: fresh.executionToken })).removed).toBe(true)
  }
  finally {
    unregister()
  }
}
