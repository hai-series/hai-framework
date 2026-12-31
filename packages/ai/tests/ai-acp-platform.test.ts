import type { RunnerFunctions } from '@h-ai/runner'
import type { ACPPlatformPolicy } from '../src/index.js'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { elicitationFormSchema } from '../src/acp/ai-acp-interactions.js'
import { ai, HaiAIError } from '../src/index.js'
import { createMemoryStoreProvider } from '../src/store/providers/ai-store-provider-memory.js'

const scope = { tenantId: 'engineering', userId: 'alice' }
const environment = {
  id: 'isolated',
  image: `sha256:${'a'.repeat(64)}`,
  backend: 'container',
  networkPolicy: 'offline',
  capabilities: ['reports'],
  resources: {
    cpu: 1,
    memoryMiB: 256,
    pids: 32,
    scratchMiB: 64,
  },
} as const

async function initialize(acpPolicy?: ACPPlatformPolicy, storeProvider?: ReturnType<typeof createMemoryStoreProvider>) {
  const unavailable = async () => core.err('fixture:unavailable', 'fixture')
  const runner: RunnerFunctions = {
    isExecutor: true,
    isDraining: false,
    drain: unavailable,
    nodes: unavailable,
    init: async () => core.ok(undefined),
    close: vi.fn(async () => core.ok(undefined)),
    environment: id => id === 'isolated' || id === 'container-tests'
      ? core.ok({
          ...environment,
          id,
          ...(id === 'container-tests' && { runtimeProfile: 'nested-rootless-podman' as const }),
          capabilities: [...environment.capabilities],
        })
      : core.err('fixture:not-found', 'fixture'),
    eventMode: () => 'internal',
    register: () => core.ok(() => {}),
    registerWarmPool: () => core.ok(() => {}),
    getWithInput: unavailable,
    listInputs: unavailable,
    purge: unavailable,
    find: async () => core.ok(undefined),
    submit: vi.fn(unavailable),
    get: unavailable,
    events: unavailable,
    stats: unavailable,
    eventStatus: unavailable,
    eventsPage: unavailable,
    retryDelivery: unavailable,
    cancel: unavailable,
    reconcileUnknown: unavailable,
  }
  expect(await ai.init({
    acp: {
      agents: [
        {
          id: 'assistant',
          name: 'Assistant',
          mode: 'embedded',
          adapter: 'codex',
          environmentIds: ['container-tests', 'isolated'],
          allowedCapabilities: ['reports'],
        },
      ],
    },
  }, { runner, acpPolicy, storeProvider })).toMatchObject({ success: true })
  return runner
}

afterEach(async () => ai.close())

describe('managed ACP planning', () => {
  it('定时清理保留普通回执，过期回复只留摘要且 24 小时后删除', async () => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'Date'],
    })
    try {
      const store = createMemoryStoreProvider()
      await initialize(undefined, store)
      const tasks = store.createRelStore('hai_ai_acp_managed_receipts')
      const interactions = store.createRelStore('hai_ai_acp_managed_approvals')
      await tasks.save('task', { scope, workerScope: scope })
      await interactions.save('approval', { scope, sessionId: 'session', deadline: Date.now() + 5000 })
      const approvals = ai.acp.scoped(scope).approvals
      const accepted = await approvals.respond('approval', 'allow-once')
      expect(accepted).toMatchObject({
        success: true,
        data: {
          acceptedAt: new Date().toISOString(),
        },
      })
      await vi.advanceTimersByTimeAsync(31000)
      expect(await tasks.get('task')).toBeDefined()
      expect(await interactions.get('approval')).not.toHaveProperty('decision')
      expect(await approvals.respond('approval', 'allow-once')).toEqual(accepted)
      vi.setSystemTime(Date.now() + 86400000)
      expect((await approvals.respond('approval', 'allow-once')).success).toBe(false)
      await vi.advanceTimersByTimeAsync(31000)
      expect(await interactions.get('approval')).toBeUndefined()
      expect(await tasks.get('task')).toBeDefined()
    }
    finally {
      await ai.close()
      vi.useRealTimers()
    }
  })

  it('保留遮罩标记并在持久化和发送前删除默认值', () => {
    const form = elicitationFormSchema.parse({
      properties: {
        code: { type: 'string', writeOnly: true, default: 'ignored' },
      },
    })
    expect(form.properties.code).toMatchObject({ writeOnly: true })
    expect(JSON.stringify(form)).not.toContain('ignored')
  })
  it('重启后、其他节点和旧版的敏感表单没有本地等待方时均拒绝提交', async () => {
    const store = createMemoryStoreProvider()
    await initialize(undefined, store)
    const interactions = store.createRelStore('hai_ai_acp_managed_approvals')
    const record = { scope, sessionId: 'session', deadline: Date.now() + 60000 }
    await interactions.save('legacy', {
      ...record,
      elicitation: {
        mode: 'form',
        form: {
          properties: {
            code: { type: 'string', writeOnly: true },
          },
        },
      },
    })
    await interactions.save('private', {
      ...record,
      delivery: { taskId: 'task', generation: 'old' },
    })
    for (const id of ['legacy', 'private']) {
      const original = await interactions.readVersioned(id)
      expect(await ai.acp.scoped(scope).elicitations.respond(id, {
        action: 'accept',
        content: { code: 'synthetic-input' },
      })).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_DELIVERY_UNAVAILABLE.code },
      })
      expect(await interactions.readVersioned(id)).toEqual(original)
    }
  })
  it('默认禁止指定 Worker，只有策略批准的节点才会透传给顶层任务', async () => {
    const runner = await initialize({
      allowNode: (subject, agentId, node) => subject.userId === 'alice' && agentId === 'assistant' && node === 'east',
    })
    const scoped = ai.acp.scoped(scope)
    const request = {
      agentId: 'assistant',
      execution: { mode: 'task' as const, nodeId: 'east' },
    }
    expect((await scoped.plan({
      ...request,
      execution: { nodeId: 'west' },
    })).success).toBe(false)
    expect((await scoped.plan(request)).success).toBe(true)
    await scoped.sessions.create(request)
    expect(runner.submit).toHaveBeenCalledWith(expect.objectContaining({ nodeId: 'east' }))
  })

  it.each(['count', 'page'] as const)('surfaces a database failure in the approval %s query', async (stage) => {
    await initialize()
    const approvals = ai.acp.scoped(scope).approvals
    expect(await approvals.rules()).toEqual({ success: true, data: [] })
    const failure = core.err({ code: 'fixture:approval-query', message: 'private database diagnostics' })
    const originalGet = reldb.sql.get
    const fault = stage === 'count'
      ? vi.spyOn(reldb.sql, 'get').mockImplementation((sql, params) => sql.includes('COUNT(*)')
          ? Promise.resolve(failure)
          : originalGet(sql, params))
      : vi.spyOn(reldb.sql, 'query').mockResolvedValueOnce(failure)
    try {
      const result = await approvals.rules()
      expect(result).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_OPERATION_FAILED.code },
      })
      expect(JSON.stringify(result)).not.toContain('private database diagnostics')
    }
    finally {
      fault.mockRestore()
    }
  })

  it('chooses personal reuse only under the trusted application policy', async () => {
    await initialize({
      preferUserWorker: subject => subject.userId === 'alice',
    })
    expect(await ai.acp.scoped(scope).plan({ agentId: 'assistant' })).toMatchObject({
      success: true,
      data: { resolvedMode: 'user' },
    })
    expect(await ai.acp.scoped({ ...scope, userId: 'bob' }).plan({ agentId: 'assistant' })).toMatchObject({
      success: true,
      data: { resolvedMode: 'task' },
    })
  })
  it('requires an explicit task, environment and subject authorization for nested Podman', async () => {
    const runner = await initialize({
      allowNestedPodman: (subject, target) => subject.userId === 'alice'
        && target.agentId === 'assistant' && target.environmentId === 'container-tests',
    })
    const scoped = ai.acp.scoped(scope)
    const request = {
      agentId: 'assistant',
      execution: { mode: 'task', environmentId: 'container-tests' },
    } as const
    expect(await scoped.plan({ agentId: 'assistant' })).toMatchObject({
      success: true,
      data: { environmentId: 'isolated' },
    })
    expect(await scoped.plan({
      ...request,
      execution: { ...request.execution, mode: 'auto' },
    })).toMatchObject({
      success: false,
      error: { code: HaiAIError.ACP_UNSUPPORTED.code },
    })
    expect(await ai.acp.scoped({ ...scope, userId: 'bob' }).plan(request))
      .toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_UNSUPPORTED.code },
      })
    expect(await scoped.plan(request)).toMatchObject({
      success: true,
      data: { environmentId: 'container-tests', runtimeProfile: 'nested-rootless-podman' },
    })
    expect(await scoped.sessions.create(request))
      .toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_UNSUPPORTED.code },
      })
    expect(runner.submit).not.toHaveBeenCalled()
  })

  it('resolves auto to an isolated task and makes no execution reservation', async () => {
    const runner = await initialize()
    const scoped = ai.acp.scoped(scope)
    const plan = await scoped.plan({
      agentId: 'assistant',
      capabilities: ['reports'],
    })
    expect(plan).toMatchObject({
      success: true,
      data: {
        resolvedMode: 'task',
        environmentId: 'isolated',
        permissions: { profile: 'workspace', approval: 'on-request' },
      },
    })
    expect(runner.submit).not.toHaveBeenCalled()
    await ai.close()
    expect(runner.close).not.toHaveBeenCalled()
  })

  it('rejects unverified sharing, excessive resources and unauthorized context', async () => {
    const runner = await initialize()
    const scoped = ai.acp.scoped(scope)
    expect(await scoped.plan({
      agentId: 'assistant',
      execution: { mode: 'shared' },
    })).toMatchObject({
      success: false,
      error: { code: HaiAIError.ACP_UNSUPPORTED.code },
    })
    expect(await scoped.plan({
      agentId: 'assistant',
      execution: {
        resources: { memoryMiB: 1024 },
      },
    })).toMatchObject({
      success: false,
      error: { code: HaiAIError.ACP_INVALID_REQUEST.code },
    })
    expect(await scoped.plan({
      agentId: 'assistant',
      context: {
        fileIds: ['private-file'],
      },
    })).toMatchObject({ success: false })
    expect(runner.submit).not.toHaveBeenCalled()
  })
})
