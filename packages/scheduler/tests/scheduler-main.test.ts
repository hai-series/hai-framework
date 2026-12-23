import type { SchedulerTaskExecuteEvent } from '../src/scheduler-types.js'
/**
 * =============================================================================
 * @h-ai/scheduler - 调度器主模块测试
 * =============================================================================
 */

import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SchedulerExecutionRepository } from '../src/repositories/scheduler-repository-execution.js'
import { scheduler } from '../src/scheduler-main.js'
import { HaiSchedulerError } from '../src/scheduler-types.js'
import './helpers/sqlite-lifecycle.js'

describe('scheduler', () => {
  afterEach(async () => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    await scheduler.close()
    await reldb.close()
  })

  describe('init', () => {
    it('应成功初始化并挂载全局 hooks', async () => {
      const onTaskStart = vi.fn()
      const result = await scheduler.init({
        enableDb: true,
        hooks: { onTaskStart },
      })

      expect(result.success).toBe(true)
      expect(scheduler.isInitialized).toBe(true)
      expect(scheduler.hooks.onTaskStart).toBe(onTaskStart)
    })

    it('无效配置与无效任务均保留旧调度器，公开快照不能篡改任务和回调', async () => {
      const onTaskStart = vi.fn()
      const task = {
        id: 'daily',
        name: 'Daily',
        cron: '0 1 * * *',
        params: {
          key: { value: 1 },
        },
      }
      expect((await scheduler.init({
        tasks: [task],
        hooks: { onTaskStart },
      })).success).toBe(true)
      expect(await scheduler.init({ tickInterval: -1 })).toMatchObject({
        success: false,
        error: { code: HaiSchedulerError.CONFIG_ERROR.code },
      })
      expect((await scheduler.init({
        tasks: [
          { ...task, cron: 'broken' },
        ],
      })).success).toBe(false)
      const tasks = scheduler.tasks
      const snapshot = tasks.get(task.id)
      if (!snapshot)
        throw new Error('Expected the original task')
      snapshot.name = 'Edited'
      Object.assign(snapshot.params?.key ?? {}, { value: 2 })
      if (tasks instanceof Map)
        tasks.clear()
      Object.assign(scheduler.hooks, { onTaskStart: undefined })
      Object.assign(scheduler.config ?? {}, { tickInterval: -1 })
      expect(scheduler.tasks.get(task.id)).toMatchObject(task)
      expect(scheduler.hooks.onTaskStart).toBe(onTaskStart)
      expect(scheduler.config?.tickInterval).toBeGreaterThan(0)
    })

    it('接收可持久化的代理参数，配置、注册和更新均隔离调用方持有的对象', async () => {
      const task = { id: 'imported', name: 'Imported', cron: '0 1 * * *' }
      const options = { value: 1 }
      const params = new Proxy({ options }, {})
      expect((await scheduler.init({
        tasks: [
          { ...task, params },
        ],
      })).success).toBe(true)
      options.value = 2
      expect(scheduler.tasks.get(task.id)?.params?.options).toEqual({ value: 1 })
      expect((await scheduler.register({ ...task, id: 'saved', params })).success).toBe(true)
      options.value = 3
      expect(scheduler.tasks.get('saved')?.params?.options).toEqual({ value: 2 })
      expect((await scheduler.updateTask('saved', { params })).success).toBe(true)
      options.value = 4
      expect(scheduler.tasks.get('saved')?.params?.options).toEqual({ value: 3 })
    })

    it('不能持久化的配置不替换旧任务，执行回调也不能改写注册表', async () => {
      const task = {
        id: 'mutable',
        name: 'Original',
        cron: '0 1 * * *',
        params: { value: 1 },
      }
      expect((await scheduler.init({
        tasks: [task],
        hooks: {
          onTaskExecute({ context }) {
            context.params.value = 2
            context.task.name = 'Changed'
          },
        },
      })).success).toBe(true)
      const circular: Record<string, unknown> = {}
      circular.self = circular
      expect((await scheduler.init({
        tasks: [
          { ...task, params: circular },
        ],
      })).success).toBe(false)
      expect((await scheduler.trigger(task.id)).success).toBe(true)
      expect(scheduler.tasks.get(task.id)).toMatchObject(task)
    })

    it('并发调用 init 应拒绝后续调用', async () => {
      const [r1, r2] = await Promise.all([
        scheduler.init({ enableDb: true }),
        scheduler.init({ enableDb: true }),
      ])

      const results = [r1, r2]
      expect(results.filter(r => r.success).length).toBe(1)
      expect(results.filter(r => !r.success).length).toBe(1)

      const failed = results.find(r => !r.success)
      expect(failed?.success).toBe(false)
      if (failed && !failed.success)
        expect(failed.error.code).toBe(HaiSchedulerError.INIT_FAILED.code)
    })
  })

  describe('register / trigger', () => {
    it('重复手动触发正在执行的任务时返回稳定错误码', async () => {
      let entered!: () => void
      let release!: () => void
      const started = new Promise<void>((resolve) => {
        entered = resolve
      })
      const blocked = new Promise<void>((resolve) => {
        release = resolve
      })
      await scheduler.init({
        enableDb: true,
        hooks: {
          onTaskExecute: async () => {
            entered()
            await blocked
            return 'done'
          },
        },
      })
      await scheduler.register({ id: 'running-task', name: '运行中任务', cron: '* * * * *' })

      const first = scheduler.trigger('running-task')
      try {
        await started
        const duplicate = await scheduler.trigger('running-task')
        expect(duplicate).toMatchObject({
          success: false,
          error: { code: HaiSchedulerError.TASK_ALREADY_RUNNING.code },
        })
      }
      finally {
        release()
      }
      expect(await first).toMatchObject({
        success: true,
        data: { status: 'success' },
      })
    })

    it('真实执行失败仍作为成功 HaiResult 返回 failed 日志', async () => {
      await scheduler.init({
        enableDb: true,
        hooks: {
          onTaskExecute: () => {
            throw new Error('expected failure')
          },
        },
      })
      await scheduler.register({
        id: 'failed-task',
        name: '失败任务',
        cron: '* * * * *',
        idempotent: true,
      })

      expect(await scheduler.trigger('failed-task')).toMatchObject({
        success: true,
        data: {
          status: 'failed',
          error: expect.stringContaining('expected failure'),
        },
      })
    })

    it('共享时间读取失败时不回退本机分钟，恢复后仍能在同一分钟调度', async () => {
      vi.useFakeTimers()
      const clock = vi.spyOn(SchedulerExecutionRepository.prototype, 'currentTime')
        .mockResolvedValue(core.err(HaiSchedulerError.DB_SAVE_FAILED, 'Clock unavailable'))
      const onTaskExecute = vi.fn(() => 'done')
      expect((await scheduler.init({
        tickInterval: 100,
        hooks: { onTaskExecute },
      })).success).toBe(true)
      expect((await scheduler.register({ id: 'clock-read-failure', name: '共享时间恢复', cron: '* * * * *' })).success).toBe(true)
      expect(scheduler.start().success).toBe(true)
      expect(scheduler.start()).toMatchObject({
        success: false,
        error: { code: HaiSchedulerError.ALREADY_RUNNING.code },
      })
      await vi.advanceTimersByTimeAsync(200)
      expect(onTaskExecute).not.toHaveBeenCalled()
      clock.mockResolvedValue({
        success: true,
        data: Date.UTC(2026, 4, 25, 4, 5, 39),
      })
      await vi.advanceTimersByTimeAsync(200)
      expect(onTaskExecute).toHaveBeenCalledTimes(1)
      scheduler.stop()
    })

    it.each([0, 39])('应按任务 timezone 匹配定时触发，启动秒数为 %i', async (second) => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date(Date.UTC(2026, 4, 25, 4, 5, second)))
      // 此单测只验证任务时区匹配；租约与 DB 时钟由真实双进程用例验证。
      vi.spyOn(SchedulerExecutionRepository.prototype, 'currentTime').mockResolvedValue({
        success: true,
        data: Date.UTC(2026, 4, 25, 4, 5, second),
      })
      const onTaskExecute = vi.fn((event: SchedulerTaskExecuteEvent) => ({ taskId: event.task.id }))

      await scheduler.init({
        enableDb: true,
        tickInterval: 100,
        hooks: { onTaskExecute },
      })

      const registerResult = await scheduler.register({
        id: 'timezone-task',
        name: '时区任务',
        cron: '5 12 * * *',
        timezone: 'Asia/Shanghai',
      })
      const utcRegisterResult = await scheduler.register({
        id: 'utc-timezone-task',
        name: 'UTC 时区任务',
        cron: '5 12 * * *',
        timezone: 'UTC',
      })
      expect(registerResult.success).toBe(true)
      expect(utcRegisterResult.success).toBe(true)

      const startResult = scheduler.start()
      expect(startResult.success).toBe(true)
      await vi.advanceTimersByTimeAsync(100)

      expect(onTaskExecute).toHaveBeenCalledTimes(1)
      const [firstCall] = onTaskExecute.mock.calls
      expect(firstCall).toBeDefined()
      if (!firstCall) {
        return
      }
      expect(firstCall[0].task.timezone).toBe('Asia/Shanghai')
      expect(firstCall[0].task.id).toBe('timezone-task')
      await vi.advanceTimersByTimeAsync(1000)
      expect(onTaskExecute).toHaveBeenCalledTimes(1)
      scheduler.stop()
      vi.useRealTimers()
    })

    it('应成功注册并手动触发 JS 字符串任务，记录触发来源', async () => {
      await scheduler.init({ enableDb: true })

      const registerResult = await scheduler.register({
        id: 'manual-js',
        name: '手动 JS',
        cron: '0 0 1 1 *',
        params: { channel: 'admin-console' },
        handler: {
          kind: 'js',
          code: '(context) => ({ taskId: context.taskId, source: context.trigger.source, params: context.params })',
        },
      })

      expect(registerResult.success).toBe(true)

      const triggerResult = await scheduler.trigger('manual-js', { source: 'admin-console' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success) {
        expect(triggerResult.data.taskId).toBe('manual-js')
        expect(triggerResult.data.taskType).toBe('js')
        expect(triggerResult.data.triggerType).toBe('manual')
        expect(triggerResult.data.triggerSource).toBe('admin-console')
        expect(triggerResult.data.status).toBe('success')
        expect(triggerResult.data.result).toContain('admin-console')
      }
    })

    it('应成功触发 API 任务', async () => {
      const mockFetch = vi.fn().mockResolvedValue(new Response('{"status":"ok"}'))
      vi.stubGlobal('fetch', mockFetch)

      await scheduler.init({ enableDb: true })
      const registerResult = await scheduler.register({
        id: 'api-task',
        name: 'API 任务',
        cron: '0 * * * *',
        handler: {
          kind: 'api',
          url: 'https://example.com/api',
          method: 'GET',
        },
      })

      expect(registerResult.success).toBe(true)

      const triggerResult = await scheduler.trigger('api-task', { source: 'api' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success) {
        expect(triggerResult.data.taskType).toBe('api')
        expect(triggerResult.data.status).toBe('success')
        expect(triggerResult.data.result).toBe('{"status":"ok"}')
      }
    })

    it('handler 为空时可通过全局 execute hook 统一执行', async () => {
      const onTaskExecute = vi.fn(event => ({
        via: 'hook',
        source: event.context.trigger.source,
      }))

      await scheduler.init({
        enableDb: true,
        hooks: { onTaskExecute },
      })

      const registerResult = await scheduler.register({
        id: 'hook-task',
        name: 'Hook 任务',
        cron: '* * * * *',
      })
      expect(registerResult.success).toBe(true)

      const triggerResult = await scheduler.trigger('hook-task', { source: 'openapi' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success) {
        expect(triggerResult.data.taskType).toBe('hook')
        expect(triggerResult.data.status).toBe('success')
        expect(triggerResult.data.result).toContain('openapi')
      }
      expect(onTaskExecute).toHaveBeenCalledTimes(1)
    })

    it('handler 为空且无 execute hook 时应记录为 interrupted', async () => {
      const onTaskInterrupted = vi.fn()
      await scheduler.init({
        enableDb: true,
        hooks: { onTaskInterrupted },
      })

      await scheduler.register({
        id: 'no-handler',
        name: '空处理器任务',
        cron: '* * * * *',
      })

      const triggerResult = await scheduler.trigger('no-handler', { source: 'cli' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success) {
        expect(triggerResult.data.status).toBe('interrupted')
        expect(triggerResult.data.error).toContain('no-handler')
      }
      expect(onTaskInterrupted).toHaveBeenCalledTimes(1)
    })

    it('deleteAfterRun=true 时任务执行后应自动删除', async () => {
      await scheduler.init({ enableDb: true })

      const registerResult = await scheduler.register({
        id: 'one-time-task',
        name: '一次性任务',
        description: '执行一次后自动删除',
        cron: '* * * * *',
        deleteAfterRun: true,
        handler: {
          kind: 'js',
          code: '() => ({ ok: true })',
        },
      })
      expect(registerResult.success).toBe(true)
      expect(scheduler.tasks.has('one-time-task')).toBe(true)

      const triggerResult = await scheduler.trigger('one-time-task', { source: 'admin-console' })
      expect(triggerResult.success).toBe(true)
      expect(scheduler.tasks.has('one-time-task')).toBe(false)
    })

    it('失败时应按 retry.maxAttempts 重试并最终成功', async () => {
      const mockFetch = vi
        .fn()
        .mockResolvedValueOnce(new Response('server error', { status: 500 }))
        .mockResolvedValueOnce(new Response('bad gateway', { status: 502 }))
        .mockResolvedValueOnce(new Response('{"ok":true}'))
      vi.stubGlobal('fetch', mockFetch)

      await scheduler.init({ enableDb: true })

      const registerResult = await scheduler.register({
        id: 'retry-task',
        name: '重试任务',
        cron: '* * * * *',
        idempotent: true,
        retry: {
          maxAttempts: 3,
          backoffMs: [1, 1],
        },
        handler: {
          kind: 'api',
          url: 'https://example.com/retry',
          method: 'GET',
        },
      })
      expect(registerResult.success).toBe(true)

      const triggerResult = await scheduler.trigger('retry-task', { source: 'api' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success)
        expect(triggerResult.data.status).toBe('success')

      expect(mockFetch).toHaveBeenCalledTimes(3)
    })
  })

  describe('database integration', () => {
    it('应持久化 JS 字符串任务并在重新初始化后自动加载', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true })

      const registerResult = await scheduler.register({
        id: 'persisted-js',
        name: '持久化 JS 任务',
        cron: '*/10 * * * *',
        timezone: 'Asia/Shanghai',
        params: { channel: 'nightly' },
        handler: {
          kind: 'js',
          code: '(context) => ({ id: context.task.id, channel: context.params.channel })',
        },
      })
      expect(registerResult.success).toBe(true)
      expect(scheduler.tasks.has('persisted-js')).toBe(true)

      await scheduler.close()
      const reinitResult = await scheduler.init({ enableDb: true })
      expect(reinitResult.success).toBe(true)
      expect(scheduler.tasks.has('persisted-js')).toBe(true)

      const reloadedTask = scheduler.tasks.get('persisted-js')
      expect(reloadedTask?.handler?.kind).toBe('js')
      expect(reloadedTask?.timezone).toBe('Asia/Shanghai')
      expect(reloadedTask?.params?.channel).toBe('nightly')
    })

    it('应按 triggerType 与 triggerSource 查询执行日志', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true })

      await scheduler.register({
        id: 'log-task',
        name: '日志任务',
        cron: '* * * * *',
        handler: {
          kind: 'js',
          code: '() => ({ ok: true })',
        },
      })

      await scheduler.trigger('log-task', { source: 'admin-console' })
      await scheduler.trigger('log-task', { source: 'cli' })

      const adminLogs = await scheduler.getLogs({ triggerType: 'manual', triggerSource: 'admin-console' })
      expect(adminLogs.success).toBe(true)
      if (adminLogs.success) {
        expect(adminLogs.data.items).toHaveLength(1)
        expect(adminLogs.data.items[0].triggerSource).toBe('admin-console')
        expect(typeof adminLogs.data.items[0].startedAt).toBe('number')
        expect(typeof adminLogs.data.items[0].finishedAt).toBe('number')
        expect(adminLogs.data.items[0].startedAt).toBeGreaterThan(2_147_483_647)
        expect(adminLogs.data.items[0].finishedAt).toBeGreaterThan(2_147_483_647)
      }

      const cliLogs = await scheduler.getLogs({ triggerType: 'manual', triggerSource: 'cli' })
      expect(cliLogs.success).toBe(true)
      if (cliLogs.success) {
        expect(cliLogs.data.items).toHaveLength(1)
        expect(cliLogs.data.items[0].triggerSource).toBe('cli')
      }
    })

    it('应支持 startedAfter / startedBefore 时间范围过滤', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true })

      await scheduler.register({
        id: 'time-range-task',
        name: '时间范围日志任务',
        cron: '* * * * *',
        handler: {
          kind: 'js',
          code: '() => ({ ok: true })',
        },
      })

      const firstRun = await scheduler.trigger('time-range-task', { source: 'admin-console' })
      expect(firstRun.success).toBe(true)
      if (!firstRun.success)
        return

      await new Promise(resolve => setTimeout(resolve, 5))

      const secondRun = await scheduler.trigger('time-range-task', { source: 'cli' })
      expect(secondRun.success).toBe(true)
      if (!secondRun.success)
        return

      const logsAfterFirst = await scheduler.getLogs({ startedAfter: firstRun.data.startedAt + 1 })
      expect(logsAfterFirst.success).toBe(true)
      if (logsAfterFirst.success) {
        expect(logsAfterFirst.data.items.length).toBe(1)
        expect(logsAfterFirst.data.items[0].triggerSource).toBe('cli')
      }

      const logsBeforeSecond = await scheduler.getLogs({ startedBefore: secondRun.data.startedAt - 1 })
      expect(logsBeforeSecond.success).toBe(true)
      if (logsBeforeSecond.success) {
        expect(logsBeforeSecond.data.items.length).toBe(1)
        expect(logsBeforeSecond.data.items[0].triggerSource).toBe('admin-console')
      }
    })

    it('配置 maxLogs 后应自动清理旧日志', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true, maxLogs: 1 })

      await scheduler.register({
        id: 'cleanup-logs-task',
        name: '日志清理任务',
        cron: '* * * * *',
        handler: {
          kind: 'js',
          code: '() => ({ ok: true })',
        },
      })

      await scheduler.trigger('cleanup-logs-task', { source: 'admin-console' })
      await scheduler.trigger('cleanup-logs-task', { source: 'cli' })

      const logs = await scheduler.getLogs({ taskId: 'cleanup-logs-task' })
      expect(logs.success).toBe(true)
      if (logs.success)
        expect(logs.data.items.length).toBeLessThanOrEqual(1)
    })
  })

  describe('update / hooks / close', () => {
    it('updateTask 应支持更新 params 与 handler', async () => {
      await scheduler.init({ enableDb: true })
      await scheduler.register({
        id: 'update-task',
        name: '更新任务',
        cron: '* * * * *',
        handler: {
          kind: 'js',
          code: '() => ({ phase: 1 })',
        },
      })

      const updateResult = await scheduler.updateTask('update-task', {
        params: { version: 'v2' },
        handler: {
          kind: 'js',
          code: '(context) => ({ phase: 2, version: context.params.version })',
        },
      })
      expect(updateResult.success).toBe(true)

      const triggerResult = await scheduler.trigger('update-task', { source: 'api' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success)
        expect(triggerResult.data.result).toContain('v2')
    })

    it('setHooks / clearHooks 应生效', async () => {
      await scheduler.init({ enableDb: true })

      const onTaskExecute = vi.fn(() => 'from-set-hooks')
      const setResult = scheduler.setHooks({ onTaskExecute })
      expect(setResult.success).toBe(true)
      expect(scheduler.hooks.onTaskExecute).toBe(onTaskExecute)

      await scheduler.register({ id: 'set-hooks-task', name: '设置 hooks', cron: '* * * * *' })
      const triggerResult = await scheduler.trigger('set-hooks-task', { source: 'api' })
      expect(triggerResult.success).toBe(true)
      if (triggerResult.success)
        expect(triggerResult.data.result).toBe('"from-set-hooks"')

      const clearResult = scheduler.clearHooks()
      expect(clearResult.success).toBe(true)
      expect(scheduler.hooks.onTaskExecute).toBeUndefined()
    })

    it('close 后应恢复到未初始化状态', async () => {
      await scheduler.init({ enableDb: true })
      await scheduler.register({
        id: 'temp-task',
        name: '临时任务',
        cron: '* * * * *',
        handler: {
          kind: 'js',
          code: '() => "ok"',
        },
      })
      scheduler.start()

      await scheduler.close()

      expect(scheduler.isInitialized).toBe(false)
      expect(scheduler.isRunning).toBe(false)
      expect(scheduler.tasks.size).toBe(0)
      expect(scheduler.config).toBeNull()
    })
  })

  describe('db fallback / rollback behavior', () => {
    it('enableDb=true 但 reldb 未初始化时 init 应失败（不静默降级）', async () => {
      await reldb.close()
      // reldb 未初始化（afterEach 已关闭），直接 init
      const result = await scheduler.init({ enableDb: true })
      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiSchedulerError.INIT_FAILED.code)
      expect(scheduler.isInitialized).toBe(false)
    })

    it('register DB 写入失败时应回滚内存注册并返回失败', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true })

      // reldb.close() 使后续 DB 操作失败，模拟持久化异常
      await reldb.close()

      const result = await scheduler.register({
        id: 'db-fail-task',
        name: 'DB 失败任务',
        cron: '* * * * *',
        handler: { kind: 'js', code: '() => "ok"' },
      })

      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiSchedulerError.DB_SAVE_FAILED.code)
      // 回滚：内存中不应残留该任务
      expect(scheduler.tasks.has('db-fail-task')).toBe(false)
    })

    it('updateTask DB 写入失败时应回滚内存更新并返回失败', async () => {
      await reldb.init({ type: 'sqlite', database: ':memory:' })
      await scheduler.init({ enableDb: true })

      // 先注册任务（DB 可用时持久化成功）
      const registerResult = await scheduler.register({
        id: 'rollback-task',
        name: '回滚测试',
        cron: '*/5 * * * *',
        handler: { kind: 'js', code: '() => "v1"' },
      })
      expect(registerResult.success).toBe(true)

      // 注册成功后关闭 reldb，模拟后续 update 时 DB 不可用
      await reldb.close()

      const updateResult = await scheduler.updateTask('rollback-task', {
        cron: '*/10 * * * *',
        handler: { kind: 'js', code: '() => "v2"' },
      })

      expect(updateResult.success).toBe(false)
      if (!updateResult.success)
        expect(updateResult.error.code).toBe(HaiSchedulerError.DB_SAVE_FAILED.code)
      // 回滚：内存中应保持原始状态
      const task = scheduler.tasks.get('rollback-task')
      expect(task?.cron).toBe('*/5 * * * *')
    })
  })
})
