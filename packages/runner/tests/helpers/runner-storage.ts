import type { HaiResult } from '@h-ai/core'
import type { RunnerFunctions, RunnerJson } from '../../src/index.js'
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

/** 同一毫秒创建的任务按主键续读；删掉游标所在行不影响后续页。 */
export async function verifyStoredInputs(api: RunnerFunctions, reader: RunnerFunctions) {
  const kind = 'storage.input'
  const task = {
    scope,
    kind,
    retentionMode: 'manual' as const,
    locale: 'ja-JP',
  }
  const records = new Map<string, RunnerJson>()
  for (const input of [
    null,
    false,
    0,
    'text',
    ['list', true],
    {
      nested: { file: 'report' },
    },
  ]) {
    const { id } = value(await api.submit({ ...task, input }))
    records.set(id, input)
    const execution = value(await api.get(scope, id))
    expect(execution).not.toHaveProperty('input')
    expect(execution).not.toHaveProperty('executionToken')
    const token = value(await api.eventsPage(scope, id)).executionToken
    expect(value(await reader.getWithInput(scope, kind, id))).toEqual({ execution, input, executionToken: token })
    value(await api.cancel(scope, id, token))
    value(await reldb.sql.execute('UPDATE hai_runner_executions SET created_at = 100 WHERE id = ?', [id]))
  }
  const ids = [
    ...records.keys(),
  ].sort()
  const hidden = value(await api.submit({ ...task, scope: other, input: 'other account' }))
  const otherKind = value(await api.submit({
    ...task,
    kind: kind.toUpperCase(),
    input: 'other kind',
  }))
  const last = value(await api.submit({ scope, kind, input: 'latest' }))
  const missing = {
    success: false,
    error: { code: HaiRunnerError.NOT_FOUND.code },
  }
  for (const id of [
    hidden.id,
    otherKind.id,
    '0'.repeat(64),
  ])
    expect(await reader.getWithInput(scope, kind, id)).toMatchObject(missing)
  const first = value(await reader.listInputs(scope, kind, { limit: 2 }))
  expect(first.items.map(item => item.id)).toEqual(ids.slice(0, 2))
  const cursor = first.nextCursor
  expect(cursor).toBeTruthy()
  const invalid = {
    success: false,
    error: { code: HaiRunnerError.INVALID.code },
  }
  for (const limit of [0, 1.5, 33])
    expect(await api.listInputs(scope, kind, { limit })).toMatchObject(invalid)
  expect(await api.listInputs(other, kind, { limit: 2, cursor })).toMatchObject(invalid)
  expect(await api.listInputs(scope, kind.toUpperCase(), { limit: 2, cursor })).toMatchObject(invalid)
  for (const damaged of [
    '',
    'garbage',
    `x${cursor}`,
    cursor?.slice(1),
  ])
    expect(await api.listInputs(scope, kind, { limit: 2, cursor: damaged })).toMatchObject(invalid)
  expect(value(await api.purge(scope, kind, first.items[1])).removed).toBe(true)
  const rest = value(await api.listInputs(scope, kind, { limit: 5, cursor }))
  expect(rest.nextCursor).toBeUndefined()
  expect(rest.items.map(item => item.id)).toEqual([
    ...ids.slice(2),
    last.id,
  ])
  expect(rest.items.at(-1)).toMatchObject({ retentionMode: 'auto', status: 'queued', input: 'latest' })
  for (const item of [
    ...first.items,
    ...rest.items.slice(0, -1),
  ]) {
    expect(item).toEqual({
      id: item.id,
      kind,
      input: records.get(item.id),
      executionToken: expect.stringMatching(/^[a-f0-9]{32}$/u),
      retentionMode: 'manual',
      createdAt: 100,
      updatedAt: expect.any(Number),
      status: 'cancelled',
    })
    value(await api.purge(scope, kind, item))
  }
  for (const [subject, rowKind, id] of [
    [other, kind, hidden.id],
    [
      scope,
      kind.toUpperCase(),
      otherKind.id,
    ],
  ] as const) {
    value(await api.cancel(subject, id))
    const { executionToken } = value(await api.getWithInput(subject, rowKind, id))
    value(await api.purge(subject, rowKind, { id, executionToken }))
  }
  value(await api.cancel(scope, last.id))
}
