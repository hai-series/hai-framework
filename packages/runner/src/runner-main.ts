import type { HaiResult } from '@h-ai/core'
import type { RunnerConfig, RunnerConfigInput } from './runner-config.js'
import type { PodmanAdmission } from './runner-podman.js'
import type { RunnerStore } from './runner-store.js'
import type { RunnerEventSink, RunnerFunctions, RunnerOwner } from './runner-types.js'
import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { RunnerConfigSchema, runnerKind } from './runner-config.js'
import { createRunnerExecution, invalidRunnerInput } from './runner-execution.js'
import { runnerM } from './runner-i18n.js'
import { admitNestedPodman } from './runner-podman.js'
import { readRunnerProcess } from './runner-process.js'
import { makeStore, readyStore } from './runner-store.js'
import { HaiRunnerError } from './runner-types.js'

/**
 * 创建独立 runner，可在同一进程分别承接不同节点角色或用于隔离测试。
 * @example
 * ```ts
 * import { reldb } from '@h-ai/reldb'
 * import { runner as frameworkRunner } from '@h-ai/runner'
 * const database = await reldb.init({ type: 'sqlite', database: ':memory:' })
 * if (!database.success) throw new Error(database.error.message)
 * const runner = frameworkRunner.create()
 * const initialized = await runner.init({ nodeId: 'tools' })
 * if (!initialized.success) throw new Error(initialized.error.message)
 * await runner.close()
 * await reldb.close()
 * ```
 */
export function createRunner(): RunnerFunctions {
  let config: RunnerConfig | undefined
  let store: RunnerStore | undefined
  let podmanAdmission: PodmanAdmission = new Map()
  let owner: RunnerOwner | undefined
  let initializing = false
  let closing: Promise<HaiResult<void>> | undefined
  let closingRequested = false
  const execution = createRunnerExecution({
    get config() { return config },
    get store() { return store },
    get podmanAdmission() { return podmanAdmission },
    get owner() { return owner },
    get closingRequested() { return closingRequested },
  })

  /**
   * 初始化持久表并启动本实例。
   * 并发初始化、重复初始化或关闭进行中一律返回 ALREADY_INITIALIZED；
   * 配置校验失败返回 INVALID；数据库不可用由 readyStore 返回 UNAVAILABLE。
   * 每次成功初始化生成新的 owner 代次，用于区分同一 nodeId 的多次进程启动。
   */
  async function init(input: RunnerConfigInput, options?: { eventSink?: RunnerEventSink }): Promise<HaiResult<void>> {
    if (initializing || config || closing)
      return core.err(HaiRunnerError.ALREADY_INITIALIZED, runnerM('runner_alreadyInitialized'))
    const parsed = RunnerConfigSchema.safeParse(input)
    const sink = options?.eventSink
    if (!parsed.success || (parsed.data.eventStorage.mode === 'external' && !sink)
      || (sink !== undefined && (!sink || !runnerKind.safeParse(sink.id).success || typeof sink.publish !== 'function'
        || (sink.read !== undefined && typeof sink.read !== 'function') || (sink.kinds !== undefined
          && (!Array.isArray(sink.kinds) || !sink.kinds.every(kind => runnerKind.safeParse(kind).success)))))) {
      return invalidRunnerInput()
    }
    initializing = true
    try {
      const ready = await readyStore()
      if (!ready.success)
        return ready
      podmanAdmission = await admitNestedPodman(parsed.data)
      owner = {
        nodeId: parsed.data.nodeId,
        generation: randomUUID(),
      }
      config = parsed.data
      store = makeStore(config, owner, podmanAdmission, config.executor
        ? await readRunnerProcess()
        : undefined, sink)
      if (config.executor) {
        const published = await store.publishNode(false)
        if (!published.success) {
          config = undefined
          owner = undefined
          store = undefined
          return published
        }
      }
      execution.start(config)
      return core.ok(undefined)
    }
    finally {
      initializing = false
    }
  }

  /**
   * 关闭当前实例：可重复调用，进行中的关闭共享同一个 Promise；
   * 未初始化时直接成功，初始化过程中调用返回 ALREADY_INITIALIZED。
   * 只有排空和清理确认后才清空配置、owner 和 store，失败时保留现场供调用方重试或核验。
   */
  function close(): Promise<HaiResult<void>> {
    if (closing)
      return closing
    if (initializing)
      return Promise.resolve(core.err(HaiRunnerError.ALREADY_INITIALIZED, runnerM('runner_alreadyInitialized')))
    if (!config)
      return Promise.resolve(core.ok(undefined))
    closingRequested = true
    closing = execution.close(() => {
      config = undefined
      owner = undefined
      store = undefined
      podmanAdmission = new Map()
      closingRequested = false
    }).finally(() => { closing = undefined })
    return closing
  }

  return {
    init,
    close,
    get isDraining() { return !!config && execution.isDraining() },
    get isExecutor() {
      return config?.executor === true && !closingRequested
    },
    ...execution.operations,
  }
}

/**
 * 共享执行入口；应用负责初始化数据库、启动并在关闭前等待结果。
 * 同一进程可以用 `runner.create()` 再建独立实例，二者共用已初始化的 RelDB 连接。
 * @example
 * ```ts
 * import { runner } from '@h-ai/runner'
 * const status = await runner.get({ tenantId: 'team', userId: 'alice' }, '0'.repeat(64))
 * if (!status.success) throw new Error(status.error.message)
 * ```
 */
export const runner: RunnerFunctions & { create: typeof createRunner } = Object.assign(createRunner(), { create: createRunner })
