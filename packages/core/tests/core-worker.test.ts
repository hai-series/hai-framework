import { expect, it, vi } from 'vitest'
import { core, HaiCommonError } from '../src/index.js'

interface Job {
  value: string | Uint8Array
  crash?: boolean
}

interface Reply {
  value: string | Uint8Array
  order: number
  threadId: number
  label?: string
}

const entry = new URL('./fixtures/core-worker.mjs', import.meta.url)

it('keeps FIFO order, bounds waiting work, and reuses the same thread', async () => {
  const pool = core.worker.createPool<Job, Reply>(entry, { maxWorkers: 1, maxQueuedJobs: 1 })
  try {
    const active = pool.run({ value: 'first' })
    const queued = pool.run({ value: 'second' })
    expect(await pool.run({ value: 'overflow' })).toMatchObject({
      success: false,
      error: { code: HaiCommonError.RATE_LIMIT_EXCEEDED.code },
    })
    const first = await active
    const second = await queued
    expect(first).toMatchObject({
      success: true,
      data: { value: 'first', order: 1 },
    })
    expect(second).toMatchObject({
      success: true,
      data: { value: 'second', order: 2 },
    })
    if (first.success && second.success)
      expect(first.data.threadId).toBe(second.data.threadId)
  }
  finally { await pool.close() }
})

it('replaces a failed thread and transfers an owned buffer', async () => {
  const pool = core.worker.createPool<Job, Reply>(entry, { maxWorkers: 1, maxQueuedJobs: 1 })
  try {
    const failure = pool.run({ value: 'discarded', crash: true })
    const bytes = new Uint8Array([10, 20])
    const next = pool.run({ value: bytes }, [bytes.buffer])
    expect(await failure).toMatchObject({
      success: false,
      error: { code: HaiCommonError.INTERNAL_ERROR.code },
    })
    expect(await next).toMatchObject({
      success: true,
      data: {
        value: new Uint8Array([10, 20]),
        order: 1,
      },
    })
    expect(bytes.byteLength).toBe(0)
  }
  finally { await pool.close() }
})

it('消息错误与底层终止失败同时发生时仍结算在途任务，关闭时重试', async () => {
  const terminate = vi.fn().mockImplementationOnce(() => {
    throw new Error('busy')
  })
  const worker = Object.assign(new EventTarget(), {
    onerror: null,
    onmessage: null,
    onmessageerror: null,
    postMessage() {},
    terminate,
  })
  const pool = core.worker.createPool(() => worker, { maxWorkers: 1, maxQueuedJobs: 1 })
  const observer = vi.fn()
  const stop = core.logger.observe(observer)
  try {
    const pending = pool.run(1)
    worker.dispatchEvent(new Event('messageerror'))
    const finish = vi.fn()
    void pending.then(finish)
    await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      error: expect.objectContaining({ code: HaiCommonError.INTERNAL_ERROR.code }),
    })))
    expect(observer).toHaveBeenCalledWith(expect.objectContaining({
      level: 'warn',
      context: expect.objectContaining({ stage: 'messageerror', failedCount: 1 }),
    }))
    await pool.close()
    expect(terminate).toHaveBeenCalledTimes(2)
  }
  finally {
    stop()
    await pool.close()
  }
})

it('reports termination failures once while settling every job', async () => {
  const observer = vi.fn()
  const stop = core.logger.observe(observer)
  const terminate = vi.fn().mockImplementationOnce(() => {
    throw new Error('busy')
  })
  const pool = core.worker.createPool(() => Object.assign(new EventTarget(), {
    onerror: null,
    onmessage: null,
    onmessageerror: null,
    postMessage() {},
    terminate,
  }), { maxWorkers: 2, maxQueuedJobs: 1 })
  try {
    const jobs = [
      pool.run(1),
      pool.run(2),
      pool.run(3),
    ]
    await Promise.all([
      pool.close(),
      pool.close(),
    ])
    expect(terminate).toHaveBeenCalledTimes(2)
    expect(await pool.run(4)).toMatchObject({
      success: false,
      error: { code: HaiCommonError.NOT_INITIALIZED.code },
    })
    await pool.close()
    expect(terminate).toHaveBeenCalledTimes(3)
    for (const job of await Promise.all(jobs)) {
      expect(job).toMatchObject({
        success: false,
        error: { code: HaiCommonError.NOT_INITIALIZED.code },
      })
    }
    expect(observer).toHaveBeenCalledWith(expect.objectContaining({
      level: 'warn',
      context: expect.objectContaining({ stage: 'close', failedCount: 1 }),
    }))
  }
  finally {
    stop()
    await pool.close()
  }
})

it('settles running and queued jobs when the owner closes the pool', async () => {
  const pool = core.worker.createPool<Job, Reply>(entry, { maxWorkers: 1, maxQueuedJobs: 1 })
  const pending = [
    pool.run({ value: 'running' }),
    pool.run({ value: 'waiting' }),
  ]
  const closing = pool.close()
  expect(pool.close()).toBe(closing)
  await closing
  for (const result of await Promise.all([
    ...pending,
    pool.run({ value: 'closed' }),
  ])) {
    expect(result).toMatchObject({
      success: false,
      error: { code: HaiCommonError.NOT_INITIALIZED.code },
    })
  }
})

it('starts a dedicated thread with its own initial data and waits for termination', async () => {
  const thread = core.worker.start<Job, Reply>(entry, {
    workerData: { label: 'dedicated' },
    execArgv: [],
  })
  const received = Promise.withResolvers<Reply>()
  const unsubscribe = thread.onMessage(received.resolve)
  try {
    thread.postMessage({ value: 'first' })
    expect(await received.promise).toMatchObject({ value: 'first', label: 'dedicated' })
  }
  finally {
    unsubscribe()
    await thread.terminate()
  }
  expect(await thread.exited).toMatchObject({
    code: expect.any(Number),
  })
})
