import type { HaiResult } from '@h-ai/core'
import type { RunnerDelivery, RunnerEventSink } from '../src/index.js'
import { reldb } from '@h-ai/reldb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HaiRunnerError, runner } from '../src/index.js'
import { observeEventFailure, value as take } from './helpers/runner-storage.js'

const scope = { tenantId: 'studio', userId: 'alice' }
const other = { ...scope, userId: 'bob' }
const kind = 'progress'
const request = {
  scope,
  kind,
  input: null,
  idempotencyKey: 'order',
}
const config = {
  nodeId: 'worker',
  pollMs: 15,
  eventStorage: { mode: 'external' },
} as const
const api = runner.create()

beforeEach(async () => {
  take(await reldb.init({ type: 'sqlite', database: ':memory:' }))
})

afterEach(async () => {
  try {
    take(await runner.close())
    take(await api.close())
  }
  finally {
    await reldb.close()
  }
})

it.each([undefined, 'internal'] as const)('保留内置事件路径 %s', async (mode) => {
  const publish = vi.fn<RunnerEventSink['publish']>()
  take(await runner.init({ ...config, eventStorage: mode && { mode } }, {
    eventSink: {
      id: 'host',
      kinds: [kind],
      publish,
    },
  }))
  take(runner.register(kind, async (_input, context) => {
    take(await context.emit({ step: 1 }))
    return 'ok'
  }))
  const { id } = take(await runner.submit(request))
  await expect.poll(() => runner.eventsPage(scope, id)).toMatchObject({
    success: true,
    data: {
      state: 'succeeded',
      latestSequence: 1,
      items: [
        {
          sequence: 1,
          data: { step: 1 },
        },
      ],
    },
  })
  expect(publish).not.toHaveBeenCalled()
  expect(take(await runner.eventStatus(scope, id)).mode).toBe('internal')
})

it.each([
  ['reserve', 'UPDATE OF event_sequence ON hai_runner_executions WHEN NEW.event_sequence > OLD.event_sequence'],
  ['append', 'INSERT ON hai_runner_events'],
  ['stage', 'UPDATE OF pending_json ON hai_runner_event_delivery WHEN NEW.pending_json IS NOT NULL'],
] as const)('事件持久化失败回滚并关联数据库日志，载荷和异常正文不进入 %s 告警', async (phase, trigger) => {
  const publish = vi.fn<RunnerEventSink['publish']>()
  const mode = phase === 'stage'
    ? 'external'
    : 'internal'
  take(await runner.init({
    ...config,
    eventStorage: { mode },
  }, {
    eventSink: {
      id: 'host',
      kinds: [kind],
      publish,
    },
  }))
  take(await reldb.sql.execute(`CREATE TRIGGER fail_event BEFORE ${trigger}
    BEGIN SELECT RAISE(ABORT, 'private-storage-details'); END`))
  const failure = observeEventFailure()
  try {
    take(runner.register(kind, async (_input, ctx) => {
      const emitted = await ctx.emit({ text: 'private-body' })
      if (!emitted.success)
        throw new Error('Report event failed')
      return 'ok'
    }))
    const { id } = take(await runner.submit(request))
    await expect.poll(() => runner.get(scope, id)).toMatchObject({
      success: true,
      data: { status: 'failed', failure: 'handler-failed' },
    })
    expect(publish).not.toHaveBeenCalled()
    expect(take(await runner.eventStatus(scope, id))).toMatchObject({ pending: false, latestSequence: 0 })
    failure.verify(id, phase)
  }
  finally {
    failure.stop()
  }
})

it('拒绝缺少端口、错误模式和不匹配的目标，不启动业务处理器', async () => {
  const invalid = {
    success: false,
    error: { code: HaiRunnerError.INVALID.code },
  }
  expect(await runner.init(config)).toMatchObject(invalid)
  expect(await runner.init({
    ...config,
    eventStorage: JSON.parse('{"mode":"mirror"}'),
  })).toMatchObject(invalid)
  const sink = {
    id: 'host',
    kinds: [kind],
    publish: vi.fn<RunnerEventSink['publish']>(),
  }
  take(await api.init({ ...config, executor: false }, { eventSink: sink }))
  take(await runner.init(config, {
    eventSink: { ...sink, id: 'other' },
  }))
  const run = vi.fn(async () => null)
  take(runner.register(kind, run))
  const { id } = take(await api.submit(request))
  await expect.poll(() => api.get(scope, id)).toMatchObject({
    success: true,
    data: { status: 'failed', failure: 'event-storage' },
  })
  expect(run).not.toHaveBeenCalled()
})

it('丢失确认后原样重投，未确认时不发布水位，禁止跨主体访问、读到缺口或另一代次', async () => {
  const history: RunnerDelivery[] = []
  let broken = false
  const receipt = Promise.withResolvers<void>()
  const publish = vi.fn<RunnerEventSink['publish']>(async (event) => {
    const previous = history[event.sequence - 1]
    if (previous)
      expect(previous).toEqual(event)
    else
      history.push(event)
    if (!previous && event.sequence === 1) {
      await receipt.promise
      throw new Error('ACK lost')
    }
    return 'committed'
  })
  const eventSink: RunnerEventSink = {
    id: 'archive',
    kinds: [kind],
    publish,
    read: async ({ after, limit, through }) => ({
      minRetainedSequence: 1,
      items: broken
        ? history.slice(1)
        : history.slice(after, Math.min(through, after + limit)),
    }),
  }
  take(await runner.init(config, { eventSink }))
  take(await api.init({ ...config, executor: false }, { eventSink }))
  const run = vi.fn()
  take(runner.register(kind, async (_input, context) => {
    run()
    take(await context.emit('keep', { internal: true }))
    const results = await Promise.all([
      context.emit({ type: 'ready', step: 1 }),
      context.emit({ step: 2 }),
    ])
    results.forEach(take)
    return 'ok'
  }))
  const { id } = take(await api.submit(request))
  try {
    await expect.poll(() => history.length).toBe(1)
    expect(take(await api.eventsPage(scope, id))).toMatchObject({ latestSequence: 0, items: [] })
    expect(take(await api.eventStatus(scope, id))).toMatchObject({ pending: true, blocked: false })
    expect(take(await api.stats()).delivery.pending).toBe(1)
    expect(await api.events(other, id)).toMatchObject({
      success: false,
      error: { code: HaiRunnerError.NOT_FOUND.code },
    })
  }
  finally {
    receipt.resolve()
  }
  await expect.poll(() => api.get(scope, id)).toMatchObject({
    success: true,
    data: { status: 'succeeded', output: 'ok' },
  })
  const page = take(await api.eventsPage(scope, id, 1, 1))
  expect(page).toMatchObject({
    latestSequence: 2,
    cursorExpired: false,
    items: [
      {
        data: { step: 2 },
        sequence: 2,
      },
    ],
  })
  expect(history.map(event => event.sequence)).toEqual([1, 2])
  expect(publish.mock.calls[0]![0]).toEqual(publish.mock.calls[1]![0])
  expect(take(await api.eventsPage(scope, id, 0, 5, '0'.repeat(32)))).toMatchObject({ cursorExpired: true, items: [] })
  expect(take(await api.stats()).delivery).toEqual({ pending: 0, bytes: 0, blocked: 0 })
  expect(take(await reldb.sql.query('SELECT event_json FROM hai_runner_events'))).toEqual([
    { event_json: '{"value":"keep"}' },
  ])
  expect(take(await reldb.sql.get('SELECT pending_json FROM hai_runner_event_delivery'))).toEqual({ pending_json: null })
  const second = history[1]!
  history[1] = { ...second, generation: 'retired' }
  expect(await api.events(scope, id)).toMatchObject({
    success: false,
    error: { code: HaiRunnerError.EVENT_DELIVERY_FAILED.code },
  })
  history[1] = second
  broken = true
  expect(await api.events(scope, id)).toMatchObject({
    success: false,
    error: { code: HaiRunnerError.EVENT_DELIVERY_FAILED.code },
  })
  expect(take(await api.submit(request)).id).toBe(id)
  expect(run).toHaveBeenCalledTimes(1)
})

it('只存产品投影时可获取执行身份，冲突暂停、保留待发，核验后切回内置仍可恢复', async () => {
  const publish = vi.fn<RunnerEventSink['publish']>().mockResolvedValueOnce('conflict').mockResolvedValue('committed')
  const eventSink = {
    id: 'host',
    kinds: [kind],
    publish,
  }
  take(await runner.init(config, { eventSink }))
  take(runner.register(kind, async (_input, context) => {
    take(await context.emit('outgoing'))
    return 'ok'
  }))
  const { id } = take(await runner.submit({ ...request, retentionMode: 'manual' }))
  await expect.poll(() => runner.get(scope, id)).toMatchObject({
    success: true,
    data: { status: 'failed' },
  })
  const status = take(await runner.eventStatus(scope, id))
  expect(status).toMatchObject({
    mode: 'projection',
    pending: true,
    blocked: true,
    latestSequence: 0,
  })
  expect(await runner.purge(scope, kind, { id, executionToken: status.executionToken })).toMatchObject({
    success: false,
    error: { code: HaiRunnerError.CONFLICT.code },
  })
  expect(await runner.eventsPage(scope, id)).toMatchObject({
    success: false,
    error: { code: HaiRunnerError.EVENT_REPLAY_UNSUPPORTED.code },
  })
  take(await runner.close())
  take(await runner.init({
    ...config,
    eventStorage: { mode: 'internal' },
  }, { eventSink }))
  expect(runner.eventMode(kind)).toBe('internal')
  expect((await runner.retryDelivery(other, id, status.executionToken)).success).toBe(false)
  expect((await runner.retryDelivery(scope, id, '0'.repeat(32))).success).toBe(false)
  take(await runner.retryDelivery(scope, id, status.executionToken))
  await expect.poll(() => runner.eventStatus(scope, id), { timeout: 3000 }).toMatchObject({
    success: true,
    data: {
      mode: 'projection',
      latestSequence: 1,
      pending: false,
      blocked: false,
    },
  })
  expect(publish.mock.calls[0]![0]).toEqual(publish.mock.calls[1]![0])
  expect(take(await runner.purge(scope, kind, { id, executionToken: status.executionToken }))).toEqual({ removed: true })
  expect(take(await reldb.sql.query('SELECT id FROM hai_runner_event_delivery'))).toEqual([])
})

it('保留事件限额和取消约束，不转发未选作业或伪造的内部类型', async () => {
  const publish = vi.fn<RunnerEventSink['publish']>().mockResolvedValue('committed')
  take(await runner.init({ ...config, maxEvents: 1, maxEventBytes: 40 }, {
    eventSink: {
      id: 'host',
      kinds: [kind],
      publish,
    },
  }))
  take(runner.register('private', async (_input, context) => {
    take(await context.emit({ type: 'approval' }))
    return null
  }))
  const hidden = take(await runner.submit({ ...request, kind: 'private' }))
  await expect.poll(() => runner.get(scope, hidden.id)).toMatchObject({
    data: { status: 'succeeded' },
  })
  const late = Promise.withResolvers<HaiResult<void>>()
  take(runner.register(kind, async (_input, context) => {
    const error = {
      success: false,
      error: { code: HaiRunnerError.EVENT_LIMIT.code },
    }
    expect(await context.emit('x'.repeat(50))).toMatchObject(error)
    take(await context.emit('ok'))
    expect(await context.emit('over')).toMatchObject(error)
    await new Promise<void>(resolve => context.signal.addEventListener('abort', () => resolve(), { once: true }))
    late.resolve(await context.emit('late'))
    return null
  }))
  const { id } = take(await runner.submit(request))
  await expect.poll(() => runner.eventStatus(scope, id)).toMatchObject({
    data: { latestSequence: 1 },
  })
  take(await runner.cancel(scope, id))
  expect((await late.promise).success).toBe(false)
  expect(publish).toHaveBeenCalledTimes(1)
})

it('宿主提交前中断，替换执行进程后只重投待发事件', async () => {
  const attempts: RunnerDelivery[] = []
  const eventSink: RunnerEventSink = {
    id: 'archive',
    kinds: [kind],
    async publish(event) {
      attempts.push(event)
      return 'retry'
    },
  }
  const started = vi.fn()
  take(await runner.init(config, { eventSink }))
  take(runner.register(kind, async (_, context) => {
    started()
    await context.emit({ type: 'progress', step: 1 })
    return null
  }))
  const { id } = take(await runner.submit(request))
  await expect.poll(() => attempts.length).toBeGreaterThan(0)
  take(await runner.close())
  take(await runner.init({ ...config, nodeId: 'replacement' }, {
    eventSink: {
      ...eventSink,
      async publish(event) {
        attempts.push(event)
        return 'committed'
      },
    },
  }))
  await expect.poll(() => runner.eventStatus(scope, id), { timeout: 4000 })
    .toMatchObject({
      data: { latestSequence: 1, pending: false },
    })
  expect(started).toHaveBeenCalledTimes(1)
  expect(attempts.length).toBeGreaterThanOrEqual(2)
  expect(attempts.at(-1)).toEqual(attempts[0])
})
