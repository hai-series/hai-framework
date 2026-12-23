import type { TaskDefinition } from '../src/index.js'
import { core } from '@h-ai/core'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import { afterEach, expect, it, vi } from 'vitest'
import { HaiSchedulerError, scheduler } from '../src/index.js'
import { executionId, SchedulerExecutionRepository } from '../src/repositories/index.js'
import { runTask } from '../src/scheduler-runner.js'
import './helpers/sqlite-lifecycle.js'

const task: TaskDefinition = { id: 'trigger-conflict', name: 'Trigger conflict', cron: '* * * * *' }
const manual = { type: 'manual', source: null } as const

afterEach(() => {
  vi.restoreAllMocks()
})

it('第二次写入被拒后首次任务立即完成，仍报告重复手动触发', async () => {
  const started = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  const run = vi.fn(async () => {
    started.resolve()
    await finish.promise
  })
  expect((await scheduler.init({
    hooks: { onTaskExecute: run },
  })).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const first = scheduler.trigger(task.id)
  try {
    await started.promise
    const execute = reldb.sql.execute.bind(reldb.sql)
    vi.spyOn(reldb.sql, 'execute').mockImplementation(async (sql, params) => {
      const result = await execute(sql, params)
      if (!result.success && result.error.code === HaiReldbError.DUPLICATE_ENTRY.code) {
        finish.resolve()
        expect(await first).toMatchObject({
          success: true,
          data: { status: 'success' },
        })
      }
      return result
    })
    expect(await scheduler.trigger(task.id)).toMatchObject({
      success: false,
      error: { code: HaiSchedulerError.TASK_ALREADY_RUNNING.code },
    })
    expect(run).toHaveBeenCalledOnce()
  }
  finally {
    finish.resolve()
    await first
  }
})

it.each([undefined, 'different-key', 'held-key'])('领取拒绝后持有者完成仍保留原因，已有同键回执优先（%s）', async (key) => {
  let entered!: () => void
  let release!: () => void
  const started = new Promise<void>((resolve) => {
    entered = resolve
  })
  const blocked = new Promise<void>((resolve) => {
    release = resolve
  })
  const execute = vi.fn(async () => {
    entered()
    await blocked
    return 'done'
  })
  expect((await scheduler.init({
    hooks: { onTaskExecute: execute },
  })).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const first = scheduler.trigger(task.id, { idempotencyKey: 'held-key' })
  try {
    await started
    const claim = SchedulerExecutionRepository.prototype.claim
    vi.spyOn(SchedulerExecutionRepository.prototype, 'claim').mockImplementationOnce(async function (this: SchedulerExecutionRepository, ...args) {
      const rejected = await claim.apply(this, args)
      expect(rejected).toMatchObject({
        success: false,
        error: { code: HaiSchedulerError.TASK_ALREADY_RUNNING.code },
      })
      release()
      await first
      return rejected
    })
    const duplicate = await scheduler.trigger(task.id, key
      ? { idempotencyKey: key }
      : undefined)
    if (key === 'held-key') {
      expect(duplicate).toEqual(await first)
    }
    else {
      expect(duplicate).toMatchObject({
        success: false,
        error: { code: HaiSchedulerError.TASK_ALREADY_RUNNING.code },
      })
    }
    expect(execute).toHaveBeenCalledOnce()
  }
  finally {
    release()
    await first
  }
})

it.each(['held-key', 'different-key'])('有效 claimed 槽拒绝同键和不同 occurrence（%s）', async (key) => {
  expect((await scheduler.init()).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  expect((await repository.claim(task, executionId(task.id, 'manual', 'held-key'), manual, 'holder', 60_000)).success).toBe(true)
  expect(await scheduler.trigger(task.id, { idempotencyKey: key })).toMatchObject({
    success: false,
    error: { code: HaiSchedulerError.TASK_ALREADY_RUNNING.code },
  })
})

it.each(['unknown', 'expired'])('未定或过期槽不归类为正在运行（%s）', async (state) => {
  expect((await scheduler.init()).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  const receipt = executionId(task.id, 'manual', 'held-key')
  expect((await repository.claim(task, receipt, manual, 'holder', 60_000)).success).toBe(true)
  expect((await reldb.sql.execute(
    'UPDATE hai_scheduler_executions SET status = ?, leased_until = CASE WHEN ? = \'unknown\' THEN leased_until ELSE 0 END WHERE occurrence_id = ?',
    [
      state === 'unknown'
        ? 'unknown'
        : 'claimed',
      state,
      receipt,
    ],
  )).success).toBe(true)
  expect(await scheduler.trigger(task.id, { idempotencyKey: 'different-key' })).toMatchObject({
    success: true,
    data: { status: 'interrupted' },
  })
  if (state === 'unknown') {
    expect(await scheduler.trigger(task.id, { idempotencyKey: 'held-key' })).toMatchObject({
      success: true,
      data: { status: 'unknown' },
    })
  }
})

it('同任务新执行占槽时仍优先返回旧键完成回执', async () => {
  expect((await scheduler.init({
    hooks: {
      onTaskExecute: () => 'done',
    },
  })).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const first = await scheduler.trigger(task.id, { idempotencyKey: 'completed' })
  expect(first.success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  expect((await repository.claim(task, executionId(task.id, 'manual', 'new-run'), manual, 'holder', 60_000)).success).toBe(true)
  expect(await scheduler.trigger(task.id, { idempotencyKey: 'completed' })).toEqual(first)
})

it('定时竞争仍记录 interrupted 观测且不执行任务', async () => {
  const execute = vi.fn(() => 'done')
  expect((await scheduler.init({
    hooks: { onTaskExecute: execute },
  })).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  expect((await repository.claim(task, executionId(task.id, 'manual', 'holder'), manual, 'holder', 60_000)).success).toBe(true)
  expect(await runTask(task, 123, { type: 'scheduled', source: null })).toMatchObject({
    status: 'interrupted',
    persistence: { status: 'persisted' },
  })
  expect(execute).not.toHaveBeenCalled()
  expect(await scheduler.getLogs({ taskId: task.id })).toMatchObject({
    success: true,
    data: {
      total: 1,
      items: [
        expect.objectContaining({ status: 'interrupted' }),
      ],
    },
  })
})

it('非唯一约束的 SQLite 写入失败不被已有运行占槽掩盖', async () => {
  expect((await scheduler.init()).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  expect((await repository.claim(task, executionId(task.id, 'manual', 'holder'), manual, 'holder', 60_000)).success).toBe(true)
  const execute = reldb.sql.execute.bind(reldb.sql)
  vi.spyOn(reldb.sql, 'execute').mockImplementation((sql, params) => sql.startsWith('INSERT INTO hai_scheduler_executions')
    ? Promise.resolve(core.err(HaiReldbError.QUERY_FAILED, 'Injected non-unique write failure'))
    : execute(sql, params))
  expect(await scheduler.trigger(task.id)).toMatchObject({
    success: false,
    error: { code: HaiSchedulerError.DB_SAVE_FAILED.code },
  })
})

it('冲突后的同键回执读取失败不能被 409 覆盖', async () => {
  expect((await scheduler.init()).success).toBe(true)
  expect((await scheduler.register(task)).success).toBe(true)
  const repository = new SchedulerExecutionRepository(reldb)
  const receipt = executionId(task.id, 'manual', 'held-key')
  expect((await repository.claim(task, receipt, manual, 'holder', 60_000)).success).toBe(true)
  const read = SchedulerExecutionRepository.prototype.byOccurrence
  let reads = 0
  vi.spyOn(SchedulerExecutionRepository.prototype, 'byOccurrence').mockImplementation(function (this: SchedulerExecutionRepository, id) {
    reads += 1
    return reads === 3
      ? Promise.resolve(core.err(HaiSchedulerError.DB_SAVE_FAILED, 'Injected receipt read failure'))
      : read.call(this, id)
  })
  expect(await scheduler.trigger(task.id, { idempotencyKey: 'held-key' })).toMatchObject({
    success: false,
    error: { code: HaiSchedulerError.DB_SAVE_FAILED.code },
  })
})
