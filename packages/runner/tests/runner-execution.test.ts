import type { RunnerContext, RunnerExecution } from '../src/index.js'
import { Buffer } from 'node:buffer'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HaiRunnerError, runner } from '../src/index.js'
import { verifyRetention, verifyStoredInputs } from './helpers/runner-storage.js'

const scope = { tenantId: 'studio', userId: 'alice' }
const other = { ...scope, userId: 'bob' }
const capacity = {
  cpu: 2,
  memoryMiB: 512,
  pids: 100,
  scratchMiB: 128,
}

async function status(id: string, expected: RunnerExecution['status']) {
  await expect.poll(() => runner.get(scope, id), { timeout: 5000 })
    .toMatchObject({
      success: true,
      data: { status: expected },
    })
}

beforeEach(async () => {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
})

afterEach(async () => {
  expect((await runner.close()).success).toBe(true)
  expect((await reldb.close()).success).toBe(true)
})

describe('managed execution', () => {
  it.each([false, true])('注销心跳失败保留可关联的告警，不阻塞已排空的执行器关闭（抛错 %s）', async (throws) => {
    expect((await runner.init({ nodeId: 'retiring' })).success).toBe(true)
    const execute = reldb.sql.execute.bind(reldb.sql)
    const spy = vi.spyOn(reldb.sql, 'execute').mockImplementation((sql, params) => {
      if (sql.includes('DELETE FROM hai_runner_nodes WHERE generation =')) {
        if (throws)
          return Promise.reject(new Error('offline'))
        return Promise.resolve(core.err({ code: 'test:retire', message: 'offline', traceId: 'retire-01' }))
      }
      return execute(sql, params)
    })
    const observer = vi.fn()
    const stop = core.logger.observe(observer)
    try {
      expect((await runner.close()).success).toBe(true)
      expect(observer).toHaveBeenCalledWith(expect.objectContaining({
        level: 'warn',
        context: expect.objectContaining(throws
          ? { nodeId: 'retiring' }
          : { nodeId: 'retiring', errorCode: 'test:retire', traceId: 'retire-01' }),
      }))
    }
    finally {
      spy.mockRestore()
      stop()
    }
  })

  it('isolates a replacement from a lost settlement acknowledgement on the same executor', async () => {
    expect((await runner.init({ nodeId: 'alpha', leaseMs: 1000, pollMs: 20 })).success).toBe(true)
    const request = {
      scope,
      kind: 'replacement',
      input: null,
      idempotencyKey: 'same-key',
    }
    const release = Promise.withResolvers<void>()
    const acknowledge = Promise.withResolvers<void>()
    const contexts: RunnerContext[] = []
    expect(runner.register(request.kind, async (_, context) => {
      contexts.push(context)
      if (contexts.length === 1)
        return 'old'
      await release.promise
      return 'new'
    }).success).toBe(true)

    // 首次提交已持久化，仅阻塞数据库返回的确认。旧执行的重试发生在新处理器启动后。
    const wrap = reldb.tx.wrap
    let delayed = false
    const fault = vi.spyOn(reldb.tx, 'wrap').mockImplementation(async (action) => {
      let settling = false
      const result = await wrap(async (tx) => {
        const execute = tx.execute
        tx.execute = (statement, params) => {
          if (statement.includes('SET result_json = CASE'))
            settling = true
          return execute(statement, params)
        }
        return action(tx)
      })
      if (settling && result.success && !delayed) {
        delayed = true
        await acknowledge.promise
        return core.err('test:runner:commit', 'Lost commit acknowledgement')
      }
      return result
    })
    try {
      const task = await runner.submit(request)
      if (!task.success)
        throw new Error(task.error.message)
      const { id } = task.data
      await status(id, 'succeeded')
      expect(delayed).toBe(true)
      expect((await reldb.sql.execute('UPDATE hai_runner_executions SET updated_at = ? WHERE id = ?', [
        reldb.config?.type === 'mysql'
          ? 0
          : new Date(0).toISOString(),
        id,
      ])).success).toBe(true)
      await expect.poll(() => runner.find(scope, request.kind, request.idempotencyKey), { timeout: 5000 })
        .toEqual({ success: true, data: undefined })
      expect(await runner.submit(request)).toMatchObject({
        success: true,
        data: { id },
      })
      await vi.waitFor(() => expect(contexts).toHaveLength(2))
      acknowledge.resolve()
      // 等待超过一轮租约，旧回调也不得从本地续租表移除新执行。
      await delay(1250)
      expect(await runner.get(scope, id)).toMatchObject({
        success: true,
        data: { status: 'running', output: undefined },
      })
      expect(contexts[0].executionToken).not.toBe(contexts[1].executionToken)
      expect(await runner.cancel(scope, id, contexts[0].executionToken)).toMatchObject({
        success: false,
        error: { code: HaiRunnerError.CONFLICT.code },
      })
      expect((await contexts[1].emit('current')).success).toBe(true)
      expect(await runner.eventsPage(scope, id)).toMatchObject({
        success: true,
        data: {
          executionToken: contexts[1].executionToken,
          items: [
            { sequence: 1, data: 'current' },
          ],
        },
      })
      release.resolve()
      await status(id, 'succeeded')
      expect(await runner.get(scope, id)).toMatchObject({
        success: true,
        data: { output: 'new' },
      })
    }
    finally {
      fault.mockRestore()
      acknowledge.resolve()
      release.resolve()
    }
  }, 10_000)

  it('reads scoped stored inputs across page boundaries', async () => {
    expect((await runner.init({ nodeId: 'api', executor: false })).success).toBe(true)
    await verifyStoredInputs(runner, runner)
  })

  it('reads result and input in one query and excludes result and events from pages', async () => {
    expect((await runner.init({ nodeId: 'api', executor: false })).success).toBe(true)
    const kind = 'single'
    const submitted = await runner.submit({
      scope,
      kind,
      input: { origin: 'storage' },
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    const { id } = submitted.data
    expect((await reldb.sql.execute('UPDATE hai_runner_executions SET state = ?, result_json = ? WHERE id = ?', [
      'succeeded',
      JSON.stringify({
        value: [42],
      }),
      id,
    ])).success).toBe(true)
    const get = vi.spyOn(reldb.sql, 'get')
    const query = vi.spyOn(reldb.sql, 'query')
    try {
      expect(await runner.getWithInput(scope, kind, id)).toMatchObject({
        success: true,
        data: {
          execution: {
            id,
            output: [42],
          },
          input: { origin: 'storage' },
        },
      })
      expect(get).toHaveBeenCalledOnce()
      expect(query).not.toHaveBeenCalled()
      expect(await runner.listInputs(scope, kind, { limit: 1 })).toMatchObject({
        success: true,
        data: {
          items: [
            { id, status: 'succeeded' },
          ],
        },
      })
      expect(query).toHaveBeenCalledOnce()
      expect(query.mock.calls[0][0]).not.toMatch(/result_json|hai_runner_events|\*/iu)
    }
    finally {
      get.mockRestore()
      query.mockRestore()
    }
    const corrupt = {
      success: false,
      error: { code: HaiRunnerError.STORED_REQUEST_INVALID.code },
    }
    for (const stored of [
      '{}',
      '{',
      JSON.stringify({ scope: other, input: 'private', runTimeoutMs: 3000 }),
      JSON.stringify({ scope, runTimeoutMs: 3000 }),
    ]) {
      expect((await reldb.sql.execute('UPDATE hai_runner_executions SET request_json = ? WHERE id = ?', [stored, id])).success).toBe(true)
      expect(await runner.getWithInput(scope, kind, id)).toMatchObject(corrupt)
      expect(await runner.listInputs(scope, kind, { limit: 1 })).toMatchObject(corrupt)
    }
  })

  it('keeps manually retained jobs until a matching purge', async () => {
    const api = runner.create()
    try {
      expect((await api.init({ nodeId: 'api', executor: false })).success).toBe(true)
      expect((await runner.init({ nodeId: 'worker' })).success).toBe(true)
      await verifyRetention(api, runner)
    }
    finally {
      expect((await api.close()).success).toBe(true)
    }
  }, 15_000)

  it('expires a manual queue deadline and requires a valid token for removal', async () => {
    expect((await runner.init({ nodeId: 'alpha', pollMs: 20 })).success).toBe(true)
    const kind = 'timeout'
    const submitted = await runner.submit({
      kind,
      scope,
      input: null,
      retentionMode: 'manual',
      queueTimeoutMs: 1,
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    const { id } = submitted.data
    await status(id, 'failed')
    expect(await runner.get(scope, id)).toMatchObject({
      success: true,
      data: { failure: 'queue-timeout' },
    })
    const page = await runner.eventsPage(scope, id)
    if (!page.success)
      throw new Error(page.error.message)
    expect(await runner.purge(scope, kind, { id, executionToken: '' })).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.INVALID.code },
    })
    expect(await runner.purge(scope, kind, { id, executionToken: page.data.executionToken })).toEqual({
      success: true,
      data: { removed: true },
    })
  })

  it('rolls back event removal if the final purge affects no execution', async () => {
    expect((await runner.init({ nodeId: 'alpha' })).success).toBe(true)
    const kind = 'rollback'
    const task = {
      kind,
      scope,
      input: null,
      retentionMode: 'manual' as const,
      reuseKey: 'running',
    }
    const submitted = await runner.submit(task)
    if (!submitted.success)
      throw new Error(submitted.error.message)
    const { id } = submitted.data
    expect((await runner.submit({ ...task, idempotencyKey: 'retry' })).success).toBe(true)
    expect(runner.register(kind, async (_, context) => {
      await context.emit(1)
      return true
    }).success).toBe(true)
    await status(id, 'succeeded')
    const page = await runner.eventsPage(scope, id)
    if (!page.success)
      throw new Error(page.error.message)
    const target = { id, executionToken: page.data.executionToken }
    expect((await reldb.sql.execute('CREATE TRIGGER refuse_delete BEFORE DELETE ON hai_runner_executions BEGIN SELECT RAISE(IGNORE); END')).success).toBe(true)
    expect(await runner.purge(scope, kind, target)).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.UNAVAILABLE.code },
    })
    expect(await runner.events(scope, id)).toMatchObject({
      success: true,
      data: [
        { data: 1 },
      ],
    })
    expect(await runner.find(scope, kind, 'retry')).toMatchObject({
      success: true,
      data: { id },
    })
  })

  it('protects retained parents, unsettled children and unreconciled unknowns', async () => {
    expect((await runner.init({ nodeId: 'alpha' })).success).toBe(true)
    const kind = 'protected'
    const task = {
      scope,
      kind,
      input: null,
      retentionMode: 'manual' as const,
    }
    const parent = await runner.submit(task)
    if (!parent.success)
      throw new Error(parent.error.message)
    const { id } = parent.data
    const hold = Promise.withResolvers<void>()
    expect(runner.register(kind, async () => {
      await hold.promise
      return true
    }).success).toBe(true)
    try {
      await status(id, 'running')
      const page = await runner.eventsPage(scope, id)
      if (!page.success)
        throw new Error(page.error.message)
      const target = { id, executionToken: page.data.executionToken }
      const conflict = {
        success: false,
        error: { code: HaiRunnerError.CONFLICT.code },
      }
      expect(await runner.purge(scope, kind, target)).toMatchObject(conflict)
      expect(await runner.listInputs(scope, kind, { limit: 1 })).toMatchObject({
        success: true,
        data: {
          items: [
            { id, status: 'running' },
          ],
        },
      })
      const child = await runner.submit({ ...task, parentId: id, kind: 'control' })
      if (!child.success)
        throw new Error(child.error.message)
      expect((await runner.cancel(scope, id, target.executionToken)).success).toBe(true)
      expect(await runner.purge(scope, kind, target)).toMatchObject(conflict)
      expect(await runner.listInputs(scope, kind, { limit: 1 })).toMatchObject({
        success: true,
        data: {
          items: [
            { id, status: 'cancelling' },
          ],
        },
      })
      hold.resolve()
      await status(id, 'cancelled')
      await status(child.data.id, 'cancelled')
      expect(await runner.purge(scope, kind, target)).toMatchObject(conflict)
      const childPage = await runner.eventsPage(scope, child.data.id)
      if (!childPage.success)
        throw new Error(childPage.error.message)
      const control = { id: child.data.id, executionToken: childPage.data.executionToken }
      expect((await reldb.sql.execute('UPDATE hai_runner_executions SET state = \'unknown\' WHERE id = ?', [control.id])).success).toBe(true)
      expect(await runner.listInputs(scope, 'control', { limit: 1 })).toMatchObject({
        success: true,
        data: {
          items: [
            { id: control.id, status: 'unknown' },
          ],
        },
      })
      expect(await runner.purge(scope, 'control', control)).toMatchObject(conflict)
      expect((await reldb.sql.execute('UPDATE hai_runner_executions SET reconciled_at = ? WHERE id = ?', [
        reldb.config?.type === 'mysql'
          ? 1
          : new Date(1).toISOString(),
        control.id,
      ])).success).toBe(true)
      expect(await runner.listInputs(scope, 'control', { limit: 1 })).toMatchObject({
        success: true,
        data: {
          items: [
            {
              id: control.id,
              status: 'unknown',
              reconciledAt: new Date(1).toISOString(),
            },
          ],
        },
      })
      expect(await runner.purge(scope, 'control', control)).toEqual({
        success: true,
        data: { removed: true },
      })
      expect(await runner.purge(scope, kind, target)).toEqual({
        success: true,
        data: { removed: true },
      })
    }
    finally {
      hold.resolve()
    }
  })

  it('accepts the nested Podman definition on API nodes and rejects tools and reused workers', async () => {
    expect(await runner.init({
      nodeId: 'alpha',
      executor: false,
      environments: [
        {
          id: 'container-tests',
          image: `sha256:${'a'.repeat(64)}`,
          runtimeProfile: 'nested-rootless-podman',
          resources: { ...capacity, scratchMiB: 256 },
        },
      ],
    })).toMatchObject({ success: true })
    const task = {
      scope,
      kind: 'verify',
      input: null,
      environmentId: 'container-tests',
    }
    expect(await runner.submit({ ...task, capacityClass: 'tool' }))
      .toMatchObject({
        success: false,
        error: { code: HaiRunnerError.INVALID.code },
      })
    expect(await runner.submit({ ...task, reuseKey: 'shared' }))
      .toMatchObject({
        success: false,
        error: { code: HaiRunnerError.INVALID.code },
      })
    expect(await runner.submit(task)).toMatchObject({
      success: true,
      data: { status: 'queued' },
    })
  })

  it('does not claim nested Podman jobs when the executor has no admitted disk', async () => {
    const handle = vi.fn(async () => 'started')
    expect(await runner.init({
      nodeId: 'alpha',
      pollMs: 10,
      environments: [
        {
          id: 'container-tests',
          image: `sha256:${'a'.repeat(64)}`,
          runtimeProfile: 'nested-rootless-podman',
          resources: { ...capacity, scratchMiB: 256 },
        },
      ],
    })).toMatchObject({ success: true })
    expect(runner.register('verify', handle).success).toBe(true)
    const request = await runner.submit({
      scope,
      kind: 'verify',
      input: null,
      environmentId: 'container-tests',
      queueTimeoutMs: 60,
    })
    if (!request.success)
      throw new Error(request.error.message)
    await status(request.data.id, 'failed')
    expect(handle).not.toHaveBeenCalled()
  })

  it('does not start a removed handler when an in-flight claim completes after deregistration', async () => {
    expect((await runner.init({ nodeId: 'alpha', pollMs: 20 })).success).toBe(true)
    const entered = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const handler = vi.fn(async () => 'completed')
    const registered = runner.register('deregister', handler)
    if (!registered.success)
      throw new Error(registered.error.message)
    const sql = reldb.sql
    const get = sql.get.bind(sql)
    const paused = vi.spyOn(sql, 'get').mockImplementation(async (statement, params) => {
      if (statement.includes('SELECT q.id FROM hai_runner_executions q')) {
        entered.resolve()
        await resume.promise
      }
      return get(statement, params)
    })
    try {
      const task = await runner.submit({ scope, kind: 'deregister', input: null })
      if (!task.success)
        throw new Error(task.error.message)
      await entered.promise
      registered.data()
      resume.resolve()
      await status(task.data.id, 'failed')
      expect(handler).not.toHaveBeenCalled()
    }
    finally {
      resume.resolve()
      paused.mockRestore()
    }
  })

  it('signals local handlers and returns within the close budget while cancellation storage waits', async () => {
    expect((await runner.init({ nodeId: 'alpha', closeTimeoutMs: 100 })).success).toBe(true)
    const started = Promise.withResolvers<void>()
    const observed = Promise.withResolvers<void>()
    const unblock = Promise.withResolvers<void>()
    let aborted = false
    expect(runner.register('shutdown', async (_input, context) => {
      await new Promise<void>((resolve) => {
        context.signal.addEventListener('abort', () => {
          aborted = true
          resolve()
        }, { once: true })
        started.resolve()
      })
      return 'completed'
    }).success).toBe(true)
    const task = await runner.submit({ scope, kind: 'shutdown', input: null })
    expect(task.success).toBe(true)
    if (!task.success)
      throw new Error(task.error.message)
    await started.promise
    const sql = reldb.sql
    const execute = sql.execute.bind(sql)
    const patched = vi.spyOn(sql, 'execute').mockImplementation(async (statement, params) => {
      if (statement.includes('SET state = \'cancelling\'') && statement.includes('owner_generation = ?')) {
        observed.resolve()
        await unblock.promise
      }
      return execute(statement, params)
    })
    try {
      const closing = runner.close()
      await observed.promise
      expect(aborted).toBe(true)
      await expect(closing).resolves.toMatchObject({
        success: false,
        error: { code: HaiRunnerError.CLEANUP_UNCONFIRMED.code },
      })
      unblock.resolve()
      await status(task.data.id, 'cancelled')
      expect((await runner.close()).success).toBe(true)
    }
    finally {
      unblock.resolve()
      patched.mockRestore()
    }
  })

  it('retains close state until the outstanding cancellation succeeds', async () => {
    expect((await runner.init({ nodeId: 'alpha', closeTimeoutMs: 500 })).success).toBe(true)
    const started = Promise.withResolvers<void>()
    expect(runner.register('shutdown', async (_input, context) => {
      await new Promise<void>((resolve) => {
        context.signal.addEventListener('abort', () => resolve(), { once: true })
        started.resolve()
      })
      return 'completed'
    }).success).toBe(true)
    const task = await runner.submit({ scope, kind: 'shutdown', input: null })
    expect(task.success).toBe(true)
    if (!task.success)
      throw new Error(task.error.message)
    await started.promise
    const sql = reldb.sql
    const execute = sql.execute.bind(sql)
    const patched = vi.spyOn(sql, 'execute').mockImplementation(async (statement, params) => {
      if (statement.includes('SET state = \'cancelling\'') && statement.includes('owner_generation = ?'))
        return core.err('test:runner:unavailable', 'Cancellation storage is temporarily unavailable')
      return execute(statement, params)
    })
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        expect(await runner.close()).toMatchObject({
          success: false,
          error: { code: HaiRunnerError.CLEANUP_UNCONFIRMED.code },
        })
      }
      expect(await runner.get(scope, task.data.id)).toMatchObject({
        success: true,
        data: { status: 'running' },
      })
    }
    finally {
      patched.mockRestore()
    }
    expect((await runner.close()).success).toBe(true)
    expect((await runner.init({ nodeId: 'api', executor: false })).success).toBe(true)
    await status(task.data.id, 'cancelled')
  })

  it('retries a failed terminal write without invoking the handler again', async () => {
    expect((await runner.init({ nodeId: 'recovery' })).success).toBe(true)
    const release = Promise.withResolvers<void>()
    const handler = vi.fn(async () => {
      await release.promise
      return 'published'
    })
    expect(runner.register('settlement.v1', handler).success).toBe(true)
    const submitted = await runner.submit({
      scope,
      kind: 'settlement.v1',
      input: null,
      reuseKey: 'settlement',
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    const { id } = submitted.data
    await status(id, 'running')
    const sql = reldb.sql
    expect((await sql.execute(`CREATE TRIGGER fail_runner_settlement BEFORE UPDATE OF result_json ON hai_runner_executions
      BEGIN SELECT RAISE(ABORT, 'temporarily unavailable'); END`)).success).toBe(true)
    const wrap = vi.spyOn(reldb.tx, 'wrap')
    try {
      release.resolve()
      await vi.waitFor(() => expect(wrap).toHaveBeenCalled())
      expect(await runner.get(scope, id)).toMatchObject({
        success: true,
        data: { status: 'running' },
      })
    }
    finally {
      release.resolve()
      wrap.mockRestore()
      expect((await sql.execute('DROP TRIGGER fail_runner_settlement')).success).toBe(true)
    }
    await status(id, 'succeeded')
    expect(await runner.get(scope, id)).toMatchObject({
      success: true,
      data: { output: 'published' },
    })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('rejects an earlier execution cursor even when the job ID, owner and sequence match', async () => {
    expect((await runner.init({ nodeId: 'cursor', pollMs: 20 })).success).toBe(true)
    const request = {
      scope,
      kind: 'cursor',
      input: null,
      idempotencyKey: 'twice',
    }
    const oldHandler = Promise.withResolvers<RunnerContext>()
    const staleEvent = Promise.withResolvers<Awaited<ReturnType<RunnerContext['emit']>>>()
    expect(runner.register('cursor', async (_, context) => {
      oldHandler.resolve(context)
      const original = await oldHandler.promise
      if (original !== context)
        staleEvent.resolve(await original.emit('stale'))
      await context.emit('one')
      await context.emit('two')
      return true
    }).success).toBe(true)
    const submitted = await runner.submit(request)
    if (!submitted.success)
      throw new Error(submitted.error.message)
    const { id } = submitted.data
    await status(id, 'succeeded')
    const first = await runner.eventsPage(scope, id, 0, 1)
    if (!first.success)
      throw new Error(first.error.message)
    expect(first.data).toMatchObject({
      minRetainedSequence: 1,
      latestSequence: 2,
      state: 'succeeded',
      cursorExpired: false,
      items: [
        { sequence: 1, data: 'one' },
      ],
    })
    expect(await runner.eventsPage(other, id)).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.NOT_FOUND.code },
    })
    const read = () => runner.eventsPage(scope, id, 2, 10, first.data.executionToken)
    expect(await read()).toMatchObject({
      success: true,
      data: { items: [], cursorExpired: false },
    })
    expect((await reldb.sql.execute('DELETE FROM hai_runner_events WHERE execution_id = ? AND sequence_number = 1', [id])).success).toBe(true)
    expect(await runner.eventsPage(scope, id)).toMatchObject({
      success: true,
      data: { cursorExpired: true, minRetainedSequence: 2 },
    })
    expect((await reldb.sql.execute('UPDATE hai_runner_executions SET updated_at = ? WHERE id = ?', [
      reldb.config?.type === 'mysql'
        ? 0
        : new Date(0).toISOString(),
      id,
    ])).success).toBe(true)
    await expect.poll(read, { timeout: 4000 }).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.NOT_FOUND.code },
    })
    expect(await runner.submit(request)).toMatchObject({
      success: true,
      data: { id },
    })
    await status(id, 'succeeded')
    expect(await staleEvent.promise).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.LEASE_LOST.code },
    })
    expect(await read()).toMatchObject({
      success: true,
      data: { items: [], cursorExpired: true },
    })
  })

  it('limits individual events by UTF-8 bytes without reserving a sequence number', async () => {
    expect(await runner.init({ nodeId: 'alpha', maxEventBytes: 524289 })).toMatchObject({ success: false })
    expect((await runner.init({ nodeId: 'alpha', maxEventBytes: 5 })).success).toBe(true)
    expect(runner.register('bytes', async (_, context) => {
      const large = await context.emit('汉字')
      expect(large).toMatchObject({
        success: false,
        error: { code: HaiRunnerError.EVENT_LIMIT.code },
      })
      expect((await context.emit('汉')).success).toBe(true)
      return 'large-output'
    }).success).toBe(true)
    const task = await runner.submit({ scope, kind: 'bytes', input: 'large-input' })
    if (!task.success)
      throw new Error(task.error.message)
    await status(task.data.id, 'succeeded')
    expect(await runner.events(scope, task.data.id)).toMatchObject({
      success: true,
      data: [
        { sequence: 1, data: '汉' },
      ],
    })
  })

  it('bounds the aggregate event payload of a single execution', async () => {
    expect((await runner.init({ nodeId: 'alpha' })).success).toBe(true)
    const event = Buffer.alloc(500 * 1024, 'x').toString()
    expect(runner.register('events.v1', async (_input, context) => {
      for (let index = 0; index < 32; index++)
        expect((await context.emit(event)).success).toBe(true)
      const overflow = await context.emit(event)
      return {
        overflowCode: overflow.success ? 'accepted' : overflow.error.code,
      }
    }).success).toBe(true)
    const submitted = await runner.submit({ scope, kind: 'events.v1', input: null })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    await status(submitted.data.id, 'succeeded')
    expect(await runner.get(scope, submitted.data.id)).toMatchObject({
      success: true,
      data: {
        output: { overflowCode: HaiRunnerError.EVENT_LIMIT.code },
      },
    })
    expect(await reldb.sql.get('SELECT COUNT(*) AS total FROM hai_runner_events WHERE execution_id = ?', [submitted.data.id]))
      .toEqual({
        success: true,
        data: { total: 32 },
      })
    expect(await reldb.sql.get('SELECT event_sequence, event_bytes FROM hai_runner_executions WHERE id = ?', [submitted.data.id]))
      .toEqual({
        success: true,
        data: {
          event_sequence: 32,
          event_bytes: 32 * Buffer.byteLength(JSON.stringify({ value: event })),
        },
      })
  })

  it('identifies the event count limit separately from a lost lease', async () => {
    expect((await runner.init({ nodeId: 'alpha', maxEvents: 1 })).success).toBe(true)
    expect(runner.register('event-count.v1', async (_input, context) => {
      expect((await context.emit('first')).success).toBe(true)
      const overflow = await context.emit('second')
      return {
        overflowCode: overflow.success ? 'accepted' : overflow.error.code,
      }
    }).success).toBe(true)
    const submitted = await runner.submit({ scope, kind: 'event-count.v1', input: null })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    await status(submitted.data.id, 'succeeded')
    expect(await runner.get(scope, submitted.data.id)).toMatchObject({
      success: true,
      data: {
        output: { overflowCode: HaiRunnerError.EVENT_LIMIT.code },
      },
    })
    expect(await runner.events(scope, submitted.data.id)).toMatchObject({
      success: true,
      data: [
        { sequence: 1, data: 'first' },
      ],
    })
    expect(await reldb.sql.get('SELECT event_sequence, event_bytes FROM hai_runner_executions WHERE id = ?', [submitted.data.id]))
      .toEqual({
        success: true,
        data: {
          event_sequence: 1,
          event_bytes: Buffer.byteLength(JSON.stringify({ value: 'first' })),
        },
      })
  })

  it('does not take the write gate when registered handlers have no eligible work', async () => {
    const second = runner.create()
    try {
      expect((await runner.init({ nodeId: 'first', pollMs: 20 })).success).toBe(true)
      expect((await second.init({ nodeId: 'second', pollMs: 20 })).success).toBe(true)
      for (const instance of [runner, second])
        expect(instance.register('idle.v1', async () => null).success).toBe(true)
      const revision = () => reldb.sql.get<{ revision: number }>('SELECT revision FROM hai_runner_gate WHERE id = 1')
      const before = await revision()
      const get = vi.spyOn(reldb.sql, 'get')
      const query = vi.spyOn(reldb.sql, 'query')
      try {
        await expect.poll(() => get.mock.calls.filter(([sql]) => sql.includes('AS category_0')).length).toBeGreaterThan(1)
        expect(get.mock.calls.filter(([sql]) => sql.includes('AS category_0')).every(([sql]) => sql.includes('AS category_3'))).toBe(true)
        expect(query.mock.calls.filter(([sql]) => sql.includes('UNION ALL')).length).toBeGreaterThan(0)
        expect(await revision()).toEqual(before)
      }
      finally {
        get.mockRestore()
        query.mockRestore()
      }
      expect(before).toEqual({
        success: true,
        data: { revision: 0 },
      })
    }
    finally {
      await second.close()
    }
  })

  it('reserves separate tool resources and applies the smallest active service cap across nodes', async () => {
    const otherNode = runner.create()
    const unblock = Promise.withResolvers<void>()
    try {
      expect((await runner.init({
        nodeId: 'alpha',
        capacity,
        toolCapacity: capacity,
        maxRunningPerScope: 1,
      })).success).toBe(true)
      expect((await otherNode.init({ nodeId: 'beta', capacity, toolCapacity: capacity })).success).toBe(true)
      for (const node of [runner, otherNode]) {
        expect((await node.register('holding', async () => {
          await unblock.promise
          return null
        })).success).toBe(true)
      }
      const ordinary = await runner.submit({
        scope,
        kind: 'holding',
        input: null,
        resources: capacity,
        nodeId: 'alpha',
      })
      const tool = await runner.submit({
        scope,
        kind: 'holding',
        input: null,
        resources: capacity,
        nodeId: 'alpha',
        capacityClass: 'tool',
        concurrency: { key: 'office', limit: 1 },
      })
      if (!ordinary.success || !tool.success)
        throw new Error('submission failed')
      await status(ordinary.data.id, 'running')
      await status(tool.data.id, 'running')
      const waiting = await runner.submit({
        scope,
        kind: 'holding',
        input: null,
        resources: capacity,
        nodeId: 'beta',
        capacityClass: 'tool',
        concurrency: { key: 'office', limit: 2 },
      })
      if (!waiting.success)
        throw new Error('submission failed')
      await status(waiting.data.id, 'queued')
      unblock.resolve()
      await status(waiting.data.id, 'succeeded')
    }
    finally {
      unblock.resolve()
      expect((await otherNode.close()).success).toBe(true)
    }
  })

  it('uses independent host-tool caps per node and scope', async () => {
    const peer = runner.create()
    const release = Promise.withResolvers<void>()
    try {
      for (const [node, nodeId] of [
        [runner, 'host-a'],
        [peer, 'host-b'],
      ] as const) {
        expect((await node.init({
          nodeId,
          hostToolMaxRunning: 1,
          maxRunning: 1,
          maxRunningPerScope: 1,
        })).success).toBe(true)
        expect(node.register('hold.v1', async () => {
          await release.promise
          return null
        }).success).toBe(true)
      }
      const request = {
        scope,
        kind: 'hold.v1',
        input: null,
        nodeId: 'host-a',
      }
      const host = { ...request, capacityClass: 'host-tool' } as const
      const ordinary = await runner.submit(request)
      const worker = await runner.submit(host)
      const containerTool = await runner.submit({ ...request, capacityClass: 'tool' })
      if (!ordinary.success || !worker.success || !containerTool.success)
        throw new Error('Could not submit independent tasks')
      await status(ordinary.data.id, 'running')
      await status(worker.data.id, 'running')
      await status(containerTool.data.id, 'running')

      const scopeLimited = await runner.submit({ ...host, nodeId: 'host-b' })
      const nodeLimited = await runner.submit({ ...host, scope: other })
      if (!scopeLimited.success || !nodeLimited.success)
        throw new Error('Could not submit limited tasks')
      const sentinel = await peer.submit({
        ...host,
        nodeId: 'host-b',
        scope: { ...other, userId: 'peer' },
      })
      if (!sentinel.success)
        throw new Error(sentinel.error.message)
      await expect.poll(() => peer.get({ ...other, userId: 'peer' }, sentinel.data.id)).toMatchObject({
        success: true,
        data: { status: 'running' },
      })
      await status(scopeLimited.data.id, 'queued')
      expect(await runner.get(other, nodeLimited.data.id)).toMatchObject({
        success: true,
        data: { status: 'queued' },
      })
      for (const invalid of [
        { environmentId: 'tools' },
        { resources: capacity },
        { parentId: ordinary.data.id },
      ]) {
        expect(await runner.submit({
          ...host,
          ...invalid,
        })).toMatchObject({
          success: false,
          error: { code: HaiRunnerError.INVALID.code },
        })
      }
      release.resolve()
      await status(scopeLimited.data.id, 'succeeded')
      await expect.poll(() => runner.get(other, nodeLimited.data.id)).toMatchObject({
        success: true,
        data: { status: 'succeeded' },
      })
    }
    finally {
      release.resolve()
      expect((await peer.close()).success).toBe(true)
    }
  })

  it('expires a bounded queue even if no compatible executor handler is registered', async () => {
    expect((await runner.init({ nodeId: 'alpha', pollMs: 20 })).success).toBe(true)
    const receipt = await runner.submit({
      scope,
      kind: 'unavailable.v1',
      input: null,
      queueTimeoutMs: 50,
    })
    if (!receipt.success)
      throw new Error('submission failed')
    await expect.poll(() => runner.get(scope, receipt.data.id), { timeout: 1000 })
      .toMatchObject({
        success: true,
        data: { status: 'failed', failure: 'queue-timeout' },
      })
  })

  it('does not start a handler after the stored execution deadline', async () => {
    const kind = 'expired-start.v1'
    const handler = vi.fn(async () => 'executed')
    expect((await runner.init({ nodeId: 'alpha' })).success).toBe(true)
    expect(runner.register(kind, handler).success).toBe(true)

    const execute = reldb.sql.execute
    const renewal = vi.spyOn(reldb.sql, 'execute').mockImplementation(async (sql, params) => {
      if (sql.startsWith('UPDATE hai_runner_executions SET leased_until =')) {
        expect(await execute('UPDATE hai_runner_executions SET run_until = ? WHERE kind = ?', [
          reldb.config?.type === 'mysql'
            ? 0
            : new Date(0).toISOString(),
          kind,
        ]))
          .toMatchObject({
            success: true,
            data: { changes: 1 },
          })
      }
      return execute(sql, params)
    })
    try {
      const receipt = await runner.submit({ scope, kind, input: null })
      if (!receipt.success)
        throw new Error(receipt.error.message)
      await expect.poll(() => runner.get(scope, receipt.data.id)).toMatchObject({
        success: true,
        data: { status: 'failed', failure: 'run-timeout', output: undefined },
      })
      expect(handler).not.toHaveBeenCalled()
    }
    finally {
      renewal.mockRestore()
    }
  })

  it('scopes idempotency and preserves events and output after executor shutdown', async () => {
    expect((await runner.init({ nodeId: 'alpha' })).success).toBe(true)
    const first = await runner.submit({
      scope,
      kind: 'math',
      input: { a: 1, b: 2 },
      idempotencyKey: 'stable',
    })
    const duplicate = await runner.submit({
      scope,
      kind: 'math',
      input: { b: 2, a: 1 },
      idempotencyKey: 'stable',
    })
    expect(first.success).toBe(true)
    expect(duplicate).toEqual(first)
    if (!first.success)
      throw new Error('submission failed')
    expect((await runner.submit({
      scope,
      kind: 'math',
      input: 5,
      idempotencyKey: 'stable',
    })).success).toBe(false)
    expect((await runner.get(other, first.data.id)).success).toBe(false)
    expect((await runner.cancel(other, first.data.id)).success).toBe(false)
    expect((await runner.register('math', async (input, context) => {
      expect((await context.emit({ accepted: input })).success).toBe(true)
      return 3
    })).success).toBe(true)
    await status(first.data.id, 'succeeded')
    expect((await runner.close()).success).toBe(true)
    expect((await runner.init({ nodeId: 'api', executor: false })).success).toBe(true)
    expect(await runner.get(scope, first.data.id)).toMatchObject({
      success: true,
      data: { output: 3 },
    })
    const history = await runner.events(scope, first.data.id)
    expect(history).toMatchObject({
      success: true,
      data: [
        {
          sequence: 1,
          data: {
            accepted: { a: 1, b: 2 },
          },
        },
      ],
    })
    expect(await runner.events(scope, first.data.id, 1)).toEqual({ success: true, data: [] })
  })

  it('retains every acknowledged idempotency key for a reused execution until retention removes it', async () => {
    expect((await runner.init({ nodeId: 'primary' })).success).toBe(true)
    const kind = 'reuse.v1'
    const request = {
      scope,
      kind,
      input: { count: 1 },
      reuseKey: 'worker',
    }
    const first = await runner.submit({ ...request, idempotencyKey: 'original' })
    if (!first.success)
      throw new Error(first.error.message)
    const { id } = first.data
    const aliases = ['retry-one', 'retry-two']
    const accepted = await Promise.all(aliases.map(idempotencyKey => runner.submit({ ...request, idempotencyKey })))
    for (const receipt of accepted) {
      expect(receipt).toMatchObject({
        success: true,
        data: { id },
      })
    }

    expect(await runner.cancel(scope, id)).toMatchObject({
      success: true,
      data: { status: 'cancelled' },
    })
    for (const idempotencyKey of aliases) {
      expect(await runner.find(scope, kind, idempotencyKey)).toMatchObject({
        success: true,
        data: { id, status: 'cancelled' },
      })
      expect(await runner.submit({ ...request, idempotencyKey })).toMatchObject({
        success: true,
        data: { id, status: 'cancelled' },
      })
    }
    expect(await runner.find(other, kind, aliases[0])).toEqual({ success: true, data: undefined })
    expect(await runner.submit({
      ...request,
      idempotencyKey: aliases[0],
      input: { count: 2 },
    })).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.CONFLICT.code },
    })

    expect((await reldb.sql.execute('UPDATE hai_runner_executions SET updated_at = ? WHERE id = ?', [
      reldb.config?.type === 'mysql'
        ? 0
        : new Date(0).toISOString(),
      id,
    ])).success).toBe(true)
    await expect.poll(() => runner.find(scope, kind, 'original'), { timeout: 5000 }).toEqual({ success: true, data: undefined })
    expect(await runner.submit({ ...request, idempotencyKey: 'original' })).toMatchObject({
      success: true,
      data: { id, status: 'queued' },
    })
    expect(await runner.find(scope, kind, aliases[0])).toEqual({ success: true, data: undefined })
  })

  it('replays and claims a warm-pool request when API and executor differ only in minReady', async () => {
    const api = runner.create()
    const environment = { id: 'tools', image: `sha256:${'a'.repeat(64)}`, resources: capacity }
    const pool = {
      kind: 'prewarm-policy.v1',
      key: 'tools',
      environmentId: environment.id,
      minReady: 1,
      maxRunning: 1,
      maxTotal: 1,
    }
    const request = {
      scope,
      kind: pool.kind,
      input: { task: 'check' },
      idempotencyKey: 'prewarm-policy',
      capacityClass: 'tool',
      environmentId: environment.id,
      warmPool: true,
      concurrency: { key: pool.key, limit: pool.maxRunning },
    } as const
    try {
      expect((await api.init({
        nodeId: 'api',
        executor: false,
        environments: [environment],
      })).success).toBe(true)
      const originalPool = api.registerWarmPool(pool)
      if (!originalPool.success)
        throw new Error(originalPool.error.message)
      const first = await api.submit(request)
      if (!first.success)
        throw new Error(first.error.message)
      originalPool.data()
      const changedPool = { ...pool, minReady: 0 }
      expect(api.registerWarmPool(changedPool).success).toBe(true)
      expect(await api.submit(request)).toEqual(first)
      expect(await api.submit({
        ...request,
        input: { task: 'changed' },
      })).toMatchObject({
        success: false,
        error: { code: HaiRunnerError.CONFLICT.code },
      })

      expect((await runner.init({
        nodeId: 'tools',
        toolCapacity: capacity,
        environments: [environment],
      })).success).toBe(true)
      expect(runner.register(pool.kind, async input => input).success).toBe(true)
      expect(runner.registerWarmPool(changedPool).success).toBe(true)
      await expect.poll(() => api.get(scope, first.data.id)).toMatchObject({
        success: true,
        data: { status: 'succeeded', output: request.input },
      })
    }
    finally {
      await api.close()
    }
  })

  it('counts resources through cleanup, routes pinned work, and waits for cancellation', async () => {
    const follower = runner.create()
    const jobResources = { ...capacity }
    const started = Promise.withResolvers<void>()
    const cleanupStarted = Promise.withResolvers<void>()
    const hold = Promise.withResolvers<void>()
    try {
      expect((await runner.init({ nodeId: 'alpha', capacity, maxRunning: 2 })).success).toBe(true)
      expect((await follower.init({ nodeId: 'beta', capacity, maxRunning: 2 })).success).toBe(true)
      for (const candidate of [runner, follower]) {
        expect((await candidate.register('hold', async (_input, context) => {
          const cancelled = new Promise<void>((resolve) => {
            if (context.signal.aborted)
              resolve()
            else
              context.signal.addEventListener('abort', () => resolve(), { once: true })
          })
          started.resolve()
          await cancelled
          cleanupStarted.resolve()
          await hold.promise
          return null
        })).success).toBe(true)
        expect((await candidate.register('command', async (_input, context) => context.owner.nodeId)).success).toBe(true)
      }
      const active = await runner.submit({
        scope,
        kind: 'hold',
        input: null,
        resources: jobResources,
        nodeId: 'alpha',
      })
      if (!active.success)
        throw new Error(active.error.message)
      await started.promise
      await status(active.data.id, 'running')
      const second = await runner.submit({
        scope,
        kind: 'hold',
        input: null,
        resources: jobResources,
        nodeId: 'alpha',
      })
      if (!second.success)
        throw new Error(second.error.message)
      await status(second.data.id, 'queued')
      const command = await follower.submit({
        scope,
        kind: 'command',
        input: null,
        parentId: active.data.id,
      })
      if (!command.success)
        throw new Error('submission failed')
      await status(command.data.id, 'succeeded')
      expect(await runner.get(scope, command.data.id)).toMatchObject({
        success: true,
        data: { output: 'alpha' },
      })
      expect(await follower.cancel(scope, active.data.id)).toMatchObject({
        success: true,
        data: { status: 'cancelling' },
      })
      await cleanupStarted.promise
      await status(second.data.id, 'queued')
      hold.resolve()
      await status(active.data.id, 'cancelled')
      await status(second.data.id, 'running')
    }
    finally {
      hold.resolve()
      await follower.close()
    }
  })

  it('rejects an expired owner and retains unknown effects without re-execution', async () => {
    expect((await runner.init({ nodeId: 'alpha', leaseMs: 1000 })).success).toBe(true)
    const done = Promise.withResolvers<void>()
    const calls: string[] = []
    expect((await runner.register('write', async (_input, context) => {
      calls.push(context.id)
      await done.promise
      expect(await context.emit({ late: true })).toMatchObject({
        success: false,
        error: { code: HaiRunnerError.LEASE_LOST.code },
      })
      return 'written'
    })).success).toBe(true)
    try {
      const first = await runner.submit({
        scope,
        kind: 'write',
        input: null,
        reuseKey: 'exclusive',
      })
      if (!first.success)
        throw new Error('submission failed')
      await status(first.data.id, 'running')
      expect((await reldb.sql.execute('UPDATE hai_runner_executions SET leased_until = ? WHERE id = ?', [
        reldb.config?.type === 'mysql'
          ? 0
          : new Date(0).toISOString(),
        first.data.id,
      ])).success).toBe(true)
      done.resolve()
      await status(first.data.id, 'unknown')
      expect(await runner.reconcileUnknown(scope, first.data.id, { operatorId: 'ops', reason: 'Container evidence required' }))
        .toMatchObject({ success: false })
      expect(await runner.submit({
        scope,
        kind: 'write',
        input: null,
        reuseKey: 'exclusive',
      }))
        .toMatchObject({
          success: true,
          data: { id: first.data.id, status: 'unknown' },
        })
      expect(calls).toEqual([first.data.id])
      expect(await runner.events(scope, first.data.id)).toEqual({ success: true, data: [] })
    }
    finally {
      done.resolve()
    }
  })
})
