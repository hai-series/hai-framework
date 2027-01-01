/** 执行领取/进入业务的截止条件，以及事件持久化失败后的队列边界。 */
import type { AgentExecutor, ExecutionEventBus, RequestContext } from '@a2a-js/sdk/server'
import { Buffer } from 'node:buffer'
import { Message, Task, TaskState, TaskStatusUpdateEvent } from '@a2a-js/sdk'
import { AgentEvent } from '@a2a-js/sdk/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createA2AOperations, createA2AStores } from '../src/a2a/ai-a2a-functions.js'
import { createMemoryStoreProvider } from '../src/store/providers/ai-store-provider-memory.js'

afterEach(() => vi.restoreAllMocks())

function latch() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

const input = {
  jsonrpc: '2.0' as const,
  id: 'boundary',
  method: 'SendMessage',
  params: {
    message: {
      role: 'ROLE_USER',
      messageId: 'first',
      parts: [
        { text: 'hello' },
      ],
    },
    configuration: { returnImmediately: true },
  },
}

function instance(stores: ReturnType<typeof createA2AStores>, executor: AgentExecutor) {
  return createA2AOperations({
    agentCard: { name: 'boundary', url: 'https://boundary.example' },
    executor,
    runtime: { leaseMs: 1000, pollIntervalMs: 10, maxExecutionMs: 1000 },
  }, stores)
}

it('initial claim delayed beyond its deadline is rejected and only a fresh candidate can execute', async () => {
  const stores = createA2AStores(createMemoryStoreProvider())
  let now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const compare = stores.journalStore.compareAndSwap.bind(stores.journalStore)
  const claims: Array<{ notAfter?: number, accepted: boolean }> = []
  let first = true
  vi.spyOn(stores.journalStore, 'compareAndSwap').mockImplementation(async (id, value) => {
    if (value.expectedVersion !== undefined)
      return compare(id, value)
    if (first) {
      first = false
      now += 1001
    }
    const version = await compare(id, value)
    claims.push({ notAfter: value.notAfter, accepted: version !== undefined })
    return version
  })
  const execute = vi.fn(async (context: RequestContext, bus: ExecutionEventBus) => {
    const current = await stores.journalStore.get(context.taskId)
    expect(current!.deadline).toBeGreaterThan(now)
    expect(current!.leasedUntil).toBeGreaterThan(now)
    bus.publish(AgentEvent.message(Message.fromJSON({
      role: 'ROLE_AGENT',
      messageId: 'answer',
      parts: [
        { text: 'done' },
      ],
    })))
    bus.finished()
  })
  const api = instance(stores, {
    execute,
    cancelTask: async () => {},
  })
  try {
    const result = await api.handleRequest(input, { agentId: 'alice' })
    expect(result.body).not.toHaveProperty('error')
    await vi.waitFor(() => expect(execute).toHaveBeenCalledOnce())
    expect(claims).toEqual([
      { notAfter: now - 1, accepted: false },
      { notAfter: now + 1000, accepted: true },
    ])
    const records = await stores.journalStore.query({})
    expect(records).toHaveLength(1)
    expect(records[0].receipts).toHaveLength(1)
  }
  finally { await api.close() }
})

it.each(['deadline', 'close'] as const)('a committed claim delayed before execution cannot start business after %s', async (reason) => {
  const stores = createA2AStores(createMemoryStoreProvider())
  let now = Date.now()
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  const committed = latch()
  const respond = latch()
  const compare = stores.journalStore.compareAndSwap.bind(stores.journalStore)
  vi.spyOn(stores.journalStore, 'compareAndSwap').mockImplementation(async (id, value) => {
    const version = await compare(id, value)
    if (value.expectedVersion === undefined && version) {
      committed.release()
      await respond.promise
    }
    return version
  })
  const execute = vi.fn(async () => {})
  const api = instance(stores, {
    execute,
    cancelTask: async () => {},
  })
  try {
    const pending = api.handleRequest(input, { agentId: 'alice' })
    await committed.promise
    if (reason === 'deadline')
      now += 1001
    else await api.close()
    respond.release()
    await pending
    expect(execute).not.toHaveBeenCalled()
  }
  finally {
    respond.release()
    await api.close()
  }
})

it('an event CAS failure stops all later queued events and local completion notifications', async () => {
  const stores = createA2AStores(createMemoryStoreProvider())
  const compare = stores.journalStore.compareAndSwap.bind(stores.journalStore)
  const attempted: Array<TaskState | undefined> = []
  let failed = false
  vi.spyOn(stores.journalStore, 'compareAndSwap').mockImplementation(async (id, value) => {
    const event = value.data.events.at(-1)
    if (event?.kind === 'task' || event?.kind === 'statusUpdate') {
      attempted.push(event.data.status?.state)
      if (!failed) {
        failed = true
        throw new Error('injected first event persistence failure')
      }
    }
    return compare(id, value)
  })
  const notification = vi.fn()
  const api = instance(stores, {
    async execute(context, bus) {
      bus.on('event', notification)
      bus.publish(AgentEvent.task(Task.fromJSON({
        id: context.taskId,
        contextId: context.contextId,
        status: { state: 'TASK_STATE_WORKING' },
      })))
      bus.publish(AgentEvent.statusUpdate(TaskStatusUpdateEvent.fromJSON({
        taskId: context.taskId,
        contextId: context.contextId,
        status: { state: 'TASK_STATE_COMPLETED' },
      })))
      bus.finished()
    },
    cancelTask: async () => {},
  })
  try {
    const response = await api.handleRequest({
      ...input,
      params: {
        ...input.params,
        configuration: { returnImmediately: false },
      },
    }, { agentId: 'alice' })
    expect(response.body).toHaveProperty('result.task.status.state', 'TASK_STATE_FAILED')
    const records = await stores.journalStore.query({})
    expect(records[0].interrupted).toBe(true)
    expect(records[0].events).toEqual([])
    expect(attempted).toEqual([TaskState.TASK_STATE_WORKING])
    expect(notification).not.toHaveBeenCalled()
  }
  finally { await api.close() }
})

it.each(['retry', 'cancel'] as const)('a paused %s cannot cross into another generation', async (operation) => {
  const stores = createA2AStores(createMemoryStoreProvider())
  const reading = latch()
  const resumeRead = latch()
  const caller = { agentId: 'alice' }
  const api = instance(stores, {
    async execute(context, bus) {
      bus.publish(AgentEvent.statusUpdate(TaskStatusUpdateEvent.fromJSON({
        taskId: context.taskId,
        contextId: context.contextId,
        status: { state: 'TASK_STATE_INPUT_REQUIRED' },
      })))
      bus.finished()
    },
    cancelTask: async () => {},
  })
  try {
    await api.handleRequest(input, caller)
    const [record] = await stores.journalStore.query({})
    const taskId = record!.task.id
    await vi.waitFor(async () => expect((await stores.journalStore.get(taskId))?.finished).toBe(true))

    const read = stores.journalStore.readVersioned.bind(stores.journalStore)
    let reads = 0
    vi.spyOn(stores.journalStore, 'readVersioned').mockImplementation(async (id) => {
      if (++reads === 2) {
        reading.release()
        await resumeRead.promise
      }
      return read(id)
    })
    const paused = api.handleRequest(operation === 'retry'
      ? input
      : {
          jsonrpc: '2.0',
          id: 'cancel',
          method: 'CancelTask',
          params: { id: taskId },
        }, caller)
    await reading.promise
    const next = await api.handleRequest({
      ...input,
      params: {
        ...input.params,
        message: { ...input.params.message, taskId, messageId: 'second' },
      },
    }, caller)
    expect(next.body).not.toHaveProperty('error')
    resumeRead.release()
    expect((await paused).body).toHaveProperty('error.code')
    expect((await stores.journalStore.get(taskId))?.cancelRequested).toBe(false)
  }
  finally {
    resumeRead.release()
    await api.close()
  }
})

it.each(['events', 'active bytes'] as const)('an expired execution with a journal at the %s limit still becomes failed', async (limit) => {
  const stores = createA2AStores(createMemoryStoreProvider())
  const held = latch()
  const caller = { agentId: 'alice' }
  const api = instance(stores, {
    execute: async () => held.promise,
    cancelTask: async () => {},
  })
  try {
    await api.handleRequest(input, caller)
    const [record] = await stores.journalStore.query({})
    const { id, contextId } = record!.task
    const current = await stores.journalStore.readVersioned(id)
    const event = TaskStatusUpdateEvent.fromJSON({
      taskId: id,
      contextId,
      status: { state: 'TASK_STATE_WORKING' },
    })
    const data = { ...current!.data, leasedUntil: 0 }
    if (limit === 'events') {
      data.events = Array.from({ length: 2048 }, () => AgentEvent.statusUpdate(event))
    }
    else {
      const metadata = { padding: '' }
      data.events = [
        AgentEvent.statusUpdate({ ...event, metadata }),
      ]
      const capacity = 8 * 1024 * 1024 - 512
      metadata.padding = 'x'.repeat(capacity - Buffer.byteLength(JSON.stringify(data)))
      expect(Buffer.byteLength(JSON.stringify(data))).toBe(capacity)
    }
    expect(await stores.journalStore.compareAndSwap(id, {
      expectedVersion: current!.version,
      data,
    })).toBeDefined()

    const result = await api.handleRequest({
      jsonrpc: '2.0',
      id: 'get',
      method: 'GetTask',
      params: { id },
    }, caller)
    expect(result.body).toHaveProperty('result.status.state', 'TASK_STATE_FAILED')
    const finished = await stores.journalStore.get(id)
    expect(finished).toMatchObject({ finished: true, interrupted: true })
    expect(finished?.task.metadata).toHaveProperty('haiExecution.requiresEffectReconciliation', true)
    expect(Buffer.byteLength(JSON.stringify(finished))).toBeLessThanOrEqual(8 * 1024 * 1024)
    expect(finished?.events.slice(0, data.events.length)).toEqual(data.events)
    if (limit === 'events')
      expect(finished?.events).toHaveLength(data.events.length)
  }
  finally {
    held.release()
    await api.close()
  }
})
