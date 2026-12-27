import type { HaiResult } from '@h-ai/core'
import type { RunnerConfig } from './runner-config.js'
import type { WarmContainer } from './runner-container.js'
import type { PodmanAdmission } from './runner-podman.js'
import type { RunnerCategory, RunnerClaim, RunnerLease, RunnerStore } from './runner-store.js'
import type { RunnerContext, RunnerFunctions, RunnerHandler, RunnerJson, RunnerLaunch, RunnerOwner, RunnerProcess, RunnerScope, RunnerSubmit, RunnerWarmPool } from './runner-types.js'
import { Buffer } from 'node:buffer'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { json, runnerKind, submitSchema, warmPoolSchema } from './runner-config.js'
import { confirmContainerReleased, prepareWarmContainer, startContainer } from './runner-container.js'
import { runnerM } from './runner-i18n.js'
import { confirmRunnerProcessReleased } from './runner-process.js'
import { HaiRunnerError } from './runner-types.js'

const logger = core.logger.child({ module: 'runner' })
/** 未初始化或正在关闭时所有公开操作统一返回该错误，不暴露内部状态。 */
const inactive = core.module.createNotInitializedKit(HaiRunnerError.NOT_INITIALIZED, () => runnerM('runner_notInitialized')).result

/**
 * 本地任务控制不作为持久归属凭据；只用于停止当前节点实际持有的资源。
 * @example 模块内部上下文
 * ```ts
 * function abort(execution: LocalExecution) { execution.abort.abort() }
 * ```
 */
interface LocalExecution extends RunnerLease {
  abort: AbortController
  done: Promise<void>
  renewAt: number
  renewal?: Promise<void>
  leaseDeadline: number
  cancellation?: Promise<HaiResult<void>>
}

/**
 * 同代任务待提交的终态，只重试持久动作，不重新执行处理器。
 * @example 模块内部上下文
 * ```ts
 * function due(finalization: PendingFinalization) { return performance.now() >= finalization.nextAt }
 * ```
 */
interface PendingFinalization {
  id: string
  commit: () => Promise<HaiResult<void | 'busy'>>
  retryMs: number
  nextAt: number
  renewUntil: number
  reportedBusy?: boolean
  reportedFailure?: boolean
  operation?: Promise<void>
}

/** 持久化提交、输出和单条事件共用的 JSON 字节上限。 */
const MAX_PAYLOAD_BYTES = 512 * 1024
/** 写入失败时依次复用同一次结算，避免持续故障下以轮询频率提交。 */
const FINALIZATION_RETRY_MS = 250

/**
 * 为非法配置、任务或操作参数生成同一 Runner 错误。
 * @example 模块内部上下文
 * ```ts
 * const result = invalidRunnerInput()
 * if (!result.success) void result.error.code
 * ```
 */
export function invalidRunnerInput() {
  return core.err(HaiRunnerError.INVALID, runnerM('runner_invalid'))
}

/** 资源释放无法确认时统一返回该错误，让调用方保留原任务占用等待核验。 */
function cleanupUnconfirmed() {
  return core.err(HaiRunnerError.CLEANUP_UNCONFIRMED, runnerM('runner_cleanupUnconfirmed'))
}

/** 主体不匹配或记录不存在时使用同一个错误，避免泄漏其他主体的执行是否存在。 */
function notFound() {
  return core.err(HaiRunnerError.NOT_FOUND, runnerM('runner_notFound'))
}

/** 校验可信主体，非法输入统一返回 INVALID。 */
function validScope(scope: RunnerScope) {
  return !!scope && typeof scope.tenantId === 'string' && typeof scope.userId === 'string'
    && scope.tenantId.length > 0 && scope.tenantId.length <= 200
    && scope.userId.length > 0 && scope.userId.length <= 200
}

function validAddress(scope: RunnerScope, id: string) {
  return validScope(scope) && typeof id === 'string' && /^[a-f\d]{64}$/u.test(id)
}

/** 取消与事件续读可携带上次读取的执行代次。 */
function validToken(token: string | undefined) {
  return token === undefined || (typeof token === 'string' && /^[a-f0-9]{32}$/u.test(token))
}

/** JSON 序列化后检查字节上限；循环引用或不可序列化的值按超限处理，避免抛异常。 */
function bounded(input: unknown) {
  try {
    return Buffer.byteLength(JSON.stringify(input)) <= MAX_PAYLOAD_BYTES
  }
  catch {
    return false
  }
}

/**
 * 执行代码按当前实例的运行期读状态，关闭时继续处理仍在清理的资源。
 * @example 模块内部上下文
 * ```ts
 * const initial: RunnerRuntime = {
 *   config: undefined,
 *   store: undefined,
 *   podmanAdmission: new Map(),
 *   owner: undefined,
 *   closingRequested: false,
 * }
 * const execution = createRunnerExecution(initial)
 * ```
 */
interface RunnerRuntime {
  readonly config: RunnerConfig | undefined
  readonly store: RunnerStore | undefined
  readonly podmanAdmission: PodmanAdmission
  readonly owner: RunnerOwner | undefined
  readonly closingRequested: boolean
}

/**
 * 创建本实例的执行、续租与任务操作，运行期由入口发布。
 * @example 模块内部上下文
 * ```ts
 * function startExecution(runtime: RunnerRuntime, config: RunnerConfig) {
 *   const execution = createRunnerExecution(runtime)
 *   execution.start(config)
 *   return execution
 * }
 * ```
 */
export function createRunnerExecution(runtime: RunnerRuntime) {
  let timer: NodeJS.Timeout | undefined
  let tick: Promise<void> | undefined
  let toolClaim: Promise<void> | undefined
  let warmReclaim: Promise<unknown> | undefined
  let stoppingClaims = false
  let publishAt = 0
  let pruneNodesAt = 0
  let sweepAt = 0
  let pruneAt = 0
  let draining: Promise<boolean> | undefined
  // 同一 ID 的旧结算可晚于新领取返回，本地运行与待办必须按执行代次独立跟踪。
  const running = new Map<string, LocalExecution>()
  const pendingCleanup = new Map<string, () => Promise<boolean>>()
  const pendingFinalizations = new Map<string, PendingFinalization>()
  const handlers = new Map<string, { handler: RunnerHandler }>()
  const pools = new Map<string, RunnerWarmPool>()
  const warmReservations = new Map<string, { pool: RunnerWarmPool, executionToken: string }>()
  const standby = new Map<string, { executionToken: string, handle: WarmContainer, pool: RunnerWarmPool, available: boolean, transferred: () => void }>()
  // 只给连续空领的类别退避，续租、其他队列和清理仍按原周期执行。
  const contention = new Map<RunnerCategory, { delay: number, until: number }>()
  let retryToolClaim = false
  let warmAt = 0
  const poolKey = (kind: string, key: string) => `${kind}:${key}`
  const stillUnconfirmed = async () => false

  /** 已提交或已失租的代次不再写入。正常的短暂锁竞争只触发退避，存储故障首次就报告。 */
  async function commitFinalState(token: string, pending: PendingFinalization) {
    const result = await pending.commit().catch(() => core.err(HaiRunnerError.UNAVAILABLE, runnerM('runner_unavailable')))
    if (pendingFinalizations.get(token) !== pending)
      return
    const finished = result.success
      ? result.data !== 'busy'
      : result.error.code === HaiRunnerError.LEASE_LOST.code
    if (finished) {
      pendingFinalizations.delete(token)
      running.delete(token)
      return
    }
    if (!result.success && !pending.reportedFailure) {
      pending.reportedFailure = true
      logger.warn('Managed execution final state could not be committed', {
        executionId: pending.id,
        errorCode: result.error.code,
        traceId: result.error.traceId,
      })
    }
    if (result.success && pending.retryMs === FINALIZATION_RETRY_MS && !pending.reportedBusy) {
      pending.reportedBusy = true
      logger.warn('Managed execution finalization still waiting for a lock', { executionId: pending.id })
    }
    pending.nextAt = performance.now() + Math.random() * pending.retryMs
    pending.retryMs = Math.min(FINALIZATION_RETRY_MS, pending.retryMs * 2)
  }

  /** 心跳与关闭流程共用在途结算，保证同一代次只有一次写入正在执行。 */
  function finalize(token: string, pending: PendingFinalization) {
    pending.operation ??= commitFinalState(token, pending).finally(() => {
      pending.operation = undefined
    })
    return pending.operation
  }

  /** 先释放实际资源。持久结算暂时失败时继续处理同一次任务的结果。 */
  async function settle({ id, executionToken }: RunnerLease, current: RunnerStore, output: RunnerJson | undefined, release: () => Promise<boolean>, requested?: Promise<HaiResult<void>>) {
    let stopped = await release().catch(() => false)
    if (!stopped) {
      pendingCleanup.set(executionToken, async () => {
        stopped = await release()
        return stopped
      })
    }
    const cancellation = await (requested ?? running.get(executionToken)?.cancellation)
    let needsCancellation = cancellation !== undefined && !cancellation.success
    const pending: PendingFinalization = {
      id,
      retryMs: 50,
      nextAt: 0,
      renewUntil: performance.now() + runtime.config!.leaseMs,
      commit: async () => {
        if (needsCancellation) {
          const recorded = await current.cancelOwned({ id, executionToken }, true)
          if (!recorded.success)
            return recorded
          needsCancellation = false
        }
        return current.finish({ id, executionToken }, output, stopped)
      },
    }
    pendingFinalizations.set(executionToken, pending)
    await finalize(executionToken, pending)
  }

  /**
   * 启动一个待命容器并登记到 standby。
   * 容器就绪后等待“被任务转交”或“容器自行退出”；提前取消、池注销和节点关闭都走 release，
   * 未转交的预热记录按取消结算，已转交的容器由新任务持有。
   */
  function prewarm(claim: RunnerClaim, pool: RunnerWarmPool, current: RunnerStore, settings: RunnerConfig) {
    const abort = new AbortController()
    const environment = claim.request.environment!
    let release = stillUnconfirmed
    warmReservations.set(claim.id, { pool, executionToken: claim.executionToken })
    const done = (async () => {
      const launched = await prepareWarmContainer(settings.engine, environment, abort.signal, (identity, previous) =>
        current.recordContainer(claim, identity, previous))
      if (!launched.success) {
        const stopped = launched.error.code !== HaiRunnerError.CLEANUP_UNCONFIRMED.code
        release = async () => stopped
        await settle(claim, current, undefined, release)
        return
      }
      const handle = launched.data
      release = async () => (await handle.close()).success
      handle.stderr.resume()
      let transferred = false
      let releaseOnAbort!: () => void
      const released = new Promise<void>((resolve) => {
        releaseOnAbort = resolve
      })
      const candidate = {
        executionToken: claim.executionToken,
        handle,
        pool,
        available: true,
        transferred: () => {
          transferred = true
          releaseOnAbort()
        },
      }
      standby.set(claim.id, candidate)
      abort.signal.addEventListener('abort', releaseOnAbort, { once: true })
      if (abort.signal.aborted)
        releaseOnAbort()
      try {
        const ready = await current.markWarmReady(claim)
        if (ready.success && !abort.signal.aborted) {
          await Promise.race([
            released,
            handle.wait(),
          ])
        }
      }
      finally {
        candidate.available = false
        abort.signal.removeEventListener('abort', releaseOnAbort)
        // 等待已经携带这个容器 ID 的领取请求结算，后续领取将跳过该容器。
        await toolClaim?.catch(() => {})
        standby.delete(claim.id)
      }
      if (!transferred)
        await settle(claim, current, undefined, release)
    })().catch(() => {
      if (!pendingCleanup.has(claim.executionToken))
        pendingCleanup.set(claim.executionToken, release)
      logger.warn('Warm container cleanup could not be confirmed', { executionId: claim.id })
    }).finally(() => {
      if (!pendingFinalizations.has(claim.executionToken))
        running.delete(claim.executionToken)
      warmReservations.delete(claim.id)
    })
    running.set(claim.executionToken, {
      id: claim.id,
      executionToken: claim.executionToken,
      abort,
      done,
      renewAt: performance.now() + settings.pollMs,
      leaseDeadline: performance.now() + settings.leaseMs,
    })
  }

  /**
   * 为一次领取创建执行上下文并运行处理器。
   * 启动容器前再次续租，确保只有仍持有租约的代次能启动；取消或失租时 abort 会关闭进程。
   * 处理器抛错只记录日志，输出缺失使任务结算为 failed（handler-failed）。
   */
  function launch(claim: RunnerClaim, handler: RunnerHandler, current: RunnerStore, settings: RunnerConfig, holder: RunnerOwner, warmed?: WarmContainer) {
    const abort = new AbortController()
    let process: Promise<HaiResult<RunnerProcess>> | undefined
    let uncertain = false

    const closeProcess = async () => {
      const started = await process
      if (started?.success)
        return (await started.data.close()).success
      return warmed
        ? (await warmed.close()).success
        : !uncertain
    }

    async function start(options: RunnerLaunch): Promise<HaiResult<RunnerProcess>> {
      const { environment, resources } = claim.request
      if (abort.signal.aborted || process || !environment || !resources)
        return invalidRunnerInput()
      process = (async () => {
        const renewed = await current.renew(claim)
        if (!renewed.success)
          return renewed
        if (renewed.data !== 'running' || abort.signal.aborted)
          return core.err(HaiRunnerError.LEASE_LOST, runnerM('runner_leaseLost'))
        const started = warmed
          ? await warmed.activate(options, abort.signal, async () => {
              const lease = await current.renew(claim)
              return lease.success && lease.data === 'running'
            })
          : await startContainer(settings.engine, environment, resources, options, abort.signal, (identity, previous) =>
              current.recordContainer(claim, identity, previous), false, runtime.podmanAdmission.get(environment.id))
        if (!started.success && started.error.code === HaiRunnerError.CLEANUP_UNCONFIRMED.code)
          uncertain = true
        return started
      })()
      return process
    }

    async function execute(): Promise<void> {
      let sending: Promise<HaiResult<void>> = Promise.resolve(core.ok(undefined))
      let queuedEvents = 0
      const context: RunnerContext = {
        id: claim.id,
        executionToken: claim.executionToken,
        parentId: claim.parentId,
        scope: { ...claim.request.scope },
        ...(claim.request.locale !== undefined && { locale: claim.request.locale }),
        maxResultBytes: MAX_PAYLOAD_BYTES,
        owner: { ...holder },
        signal: abort.signal,
        start,
        externalEvents: !!claim.request.eventTarget,
        emit: async (value, options) => {
          if (abort.signal.aborted)
            return invalidRunnerInput()
          try {
            if (Buffer.byteLength(JSON.stringify(value)) > settings.maxEventBytes)
              return core.err(HaiRunnerError.EVENT_LIMIT, runnerM('runner_eventLimit'))
            const parsed = json.safeParse(value)
            if (!parsed.success)
              return invalidRunnerInput()
            if (!claim.request.eventTarget || options?.internal)
              return await current.emit(claim, parsed.data, abort.signal, options?.internal)
            // 限制并发发布者占用的内存。每个执行只允许一条未确认的外置事件进入持久层。
            if (queuedEvents >= 32)
              return core.err(HaiRunnerError.CAPACITY, runnerM('runner_capacity'))
            queuedEvents++
            sending = sending.then(previous => previous.success && !abort.signal.aborted
              ? current.emit(claim, parsed.data, abort.signal)
              : previous.success
                ? invalidRunnerInput()
                : previous)
              .finally(() => { queuedEvents-- })
            return await sending
          }
          catch {
            return invalidRunnerInput()
          }
        },
      }
      const stop = () => {
        void closeProcess().catch(() => {})
      }
      abort.signal.addEventListener('abort', stop, { once: true })
      let output: RunnerJson | undefined
      try {
        const lease = await current.renew(claim)
        if (lease.success && lease.data === 'running' && !abort.signal.aborted) {
          const value = await handler(claim.request.input, context)
          if (!(await sending).success)
            throw new Error('Unconfirmed event delivery')
          if (!bounded(value))
            throw new Error('Runner handler output exceeded its bound')
          const parsed = json.safeParse(value)
          if (parsed.success)
            output = parsed.data
        }
      }
      catch {
        logger.warn('Managed execution handler failed', { executionId: claim.id, kind: claim.kind })
      }
      finally {
        abort.signal.removeEventListener('abort', stop)
      }
      await settle(claim, current, output, closeProcess)
    }

    const done = Promise.resolve().then(execute).catch(() => {
      if (!pendingCleanup.has(claim.executionToken))
        pendingCleanup.set(claim.executionToken, closeProcess)
      logger.warn('Managed execution failed to finish', { executionId: claim.id })
    }).finally(() => {
      if (!pendingFinalizations.has(claim.executionToken))
        running.delete(claim.executionToken)
    })
    running.set(claim.executionToken, {
      id: claim.id,
      executionToken: claim.executionToken,
      abort,
      done,
      renewAt: performance.now() + settings.pollMs,
      leaseDeadline: performance.now() + settings.leaseMs,
    })
  }

  /**
   * 领取并启动一条任务；命中预热记录时把容器转交给处理器，否则冷启动。
   * 领取后再次检查登记是否仍有效、节点是否正在关闭；条件变化时取消本次领取，避免用错处理器。
   */
  async function claimWork(current: RunnerStore, settings: RunnerConfig, holder: RunnerOwner, category: RunnerCategory) {
    const registrations = new Map(handlers)
    const currentPools = [
      ...pools.values(),
    ].filter(pool => registrations.has(pool.kind))
    const available = [...standby].flatMap(([id, candidate]) =>
      candidate.available && pools.get(poolKey(candidate.pool.kind, candidate.pool.key)) === candidate.pool
      && registrations.has(candidate.pool.kind) && !running.get(candidate.executionToken)?.abort.signal.aborted
        ? [id]
        : [])
    const claimed = await current.claim([
      ...registrations.keys(),
    ], category, currentPools, available, !warmReclaim)
    if (!claimed.success) {
      logger.warn('Managed execution claim failed', { code: claimed.error.code })
      return
    }
    if (!claimed.data) {
      const backoff = Math.min(500, (contention.get(category)?.delay ?? settings.pollMs) * 2)
      contention.set(category, { delay: backoff, until: performance.now() + backoff * (0.5 + Math.random() / 2) })
      return
    }
    contention.delete(category)
    const claim = claimed.data
    if ('reclaimId' in claim) {
      const reservation = warmReservations.get(claim.reclaimId)
      const execution = reservation && running.get(reservation.executionToken)
      if (execution) {
        execution.cancellation ??= Promise.resolve(core.ok(undefined))
        warmReclaim = stopLocalExecution(current, execution).finally(() => {
          warmReclaim = undefined
          retryToolClaim = true
        })
      }
      return
    }
    const registration = registrations.get(claim.kind)
    const warmed = claim.warmId
      ? standby.get(claim.warmId)
      : undefined
    if (warmed && claim.warmId) {
      warmReservations.delete(claim.warmId)
      warmed.transferred()
    }
    if (registration && handlers.get(claim.kind) === registration
      && !runtime.closingRequested && (!claim.warmId || warmed)) {
      launch(claim, registration.handler, current, settings, holder, warmed?.handle)
    }
    else {
      const cancellation = runtime.closingRequested
        ? current.cancelOwned(claim).catch(cleanupUnconfirmed)
        : undefined
      const release = warmed
        ? async () => (await warmed.handle.close()).success
        : async () => !claim.warmId
      await settle(claim, current, undefined, release, cancellation)
    }
  }

  /** 每条运行任务独立续租；领取、清理或其他任务的行锁都不阻止本条续租。 */
  function heartbeat(current: RunnerStore, settings: RunnerConfig) {
    const now = performance.now()
    const interval = Math.min(250, settings.leaseMs / 4)
    for (const [token, execution] of running) {
      if (now >= execution.leaseDeadline)
        execution.abort.abort()
      const finalization = pendingFinalizations.get(token)
      if (execution.renewal || execution.renewAt > now
        || (finalization && (finalization.operation || finalization.renewUntil <= now))) {
        continue
      }
      execution.renewal = current.renew(execution, true).then((result) => {
        execution.renewAt = performance.now() + interval
        if (result.success && result.data === 'busy')
          return
        if (result.success)
          execution.leaseDeadline = now + settings.leaseMs
        else if (result.error.code === HaiRunnerError.LEASE_LOST.code)
          execution.renewAt = Infinity
        if (!result.success || result.data !== 'running')
          execution.abort.abort()
      }).catch(() => {
        execution.renewAt = performance.now() + interval
        execution.abort.abort()
      }).finally(() => { execution.renewal = undefined })
    }
    for (const [token, pending] of pendingFinalizations) {
      if (pending.nextAt <= now && !running.get(token)?.renewal)
        void finalize(token, pending)
    }
  }

  /** 单轮扫尾、领取和补热串行进行；在途轮询只抑制下一轮调度。 */
  function poll() {
    const { store: current, config: settings, owner: holder } = runtime
    if (tick || !current || !settings || !holder)
      return
    tick = (async () => {
      if (!runtime.closingRequested && performance.now() >= publishAt) {
        const result = await current.publishNode(stoppingClaims)
        if (!result.success)
          logger.warn('Runner heartbeat failed', { code: result.error.code })
        publishAt = performance.now() + settings.leaseMs / 3
      }
      if (!runtime.closingRequested && performance.now() >= pruneNodesAt) {
        const result = await current.pruneNodes()
        if (!result.success)
          logger.warn('Runner heartbeat cleanup failed', { code: result.error.code })
        pruneNodesAt = performance.now() + 60_000
      }
      if (!runtime.closingRequested && sweepAt <= performance.now()) {
        const maintenance = await current.sweep()
        if (!maintenance.success)
          logger.warn('Managed execution maintenance failed', { code: maintenance.error.code })
        sweepAt = performance.now() + Math.min(250, settings.leaseMs / 4)
      }
      if (runtime.closingRequested)
        return
      if (pruneAt <= performance.now()) {
        const pruned = await current.prune()
        if (!pruned.success)
          logger.warn('Managed execution retention failed', { code: pruned.error.code })
        pruneAt = performance.now() + (pruned.success && pruned.data
          ? 250
          : 1000)
      }
      if (!handlers.size)
        return
      const queued = await current.queuedCategories([
        ...handlers.keys(),
      ])
      if (!queued.success) {
        logger.warn('Managed execution queue probe failed', { code: queued.error.code })
        return
      }
      // 回收期间的空领不能让排队任务继续退避。即使回收在本轮领取途中完成，也先等下一轮重试再补热。
      if (retryToolClaim) {
        contention.delete('tool')
        retryToolClaim = false
      }
      for (const category of queued.data) {
        if (runtime.closingRequested)
          return
        if (stoppingClaims && category !== 'control')
          continue
        if ((contention.get(category)?.until ?? 0) > performance.now())
          continue
        const operation = claimWork(current, settings, holder, category)
        if (category === 'tool')
          toolClaim = operation
        try {
          await operation
        }
        finally {
          toolClaim = undefined
        }
      }
      if (!runtime.closingRequested && !stoppingClaims && !warmReclaim && !retryToolClaim && performance.now() >= warmAt) {
        warmAt = performance.now() + Math.max(250, settings.pollMs)
        for (const pool of [
          ...pools.values(),
        ]) {
          if (runtime.closingRequested || stoppingClaims)
            return
          const key = poolKey(pool.kind, pool.key)
          const registration = handlers.get(pool.kind)
          if (!registration || pools.get(key) !== pool)
            continue
          const reserved = await current.reserveWarm(pool)
          if (!reserved.success || !reserved.data)
            continue
          if (runtime.closingRequested || handlers.get(pool.kind) !== registration || pools.get(key) !== pool) {
            await settle(reserved.data, current, undefined, async () => true, current.cancelOwned(reserved.data).catch(cleanupUnconfirmed))
            continue
          }
          prewarm(reserved.data, pool, current, settings)
        }
      }
    })().catch(() => {
      logger.warn('Managed execution polling failed')
    }).finally(() => { tick = undefined })
  }

  /** 执行节点的轮询定时器不阻止进程退出，由宿主自己的生命周期维持常驻。 */
  function start(config: RunnerConfig) {
    stoppingClaims = false
    publishAt = performance.now() + config.leaseMs / 3
    pruneNodesAt = 0
    contention.clear()
    retryToolClaim = false
    sweepAt = 0
    pruneAt = 0
    warmAt = 0
    if (config.executor) {
      timer = setInterval(() => {
        const current = runtime.store
        if (current) {
          heartbeat(current, config)
          if (!runtime.closingRequested)
            current.delivery.recover()
        }
        poll()
      }, config.pollMs)
      timer.unref()
    }
  }

  /** 停止一条本地执行：先登记取消请求再 abort，让清理和结算都发生在同一次调用里。 */
  function stopLocalExecution(current: RunnerStore, execution: LocalExecution) {
    if (pendingFinalizations.has(execution.executionToken))
      return execution.done
    execution.cancellation ??= current.cancelOwned(execution).catch(cleanupUnconfirmed)
    execution.abort.abort()
    return Promise.all([execution.cancellation, execution.done])
  }

  /**
   * 注销处理器或池时回收尚未转交的预热资源。
   * 先等待在途领取结束，避免刚被任务接管的容器被当成待回收对象关闭。
   */
  function stopWarmReservations(current: RunnerStore, matches: (pool: RunnerWarmPool) => boolean) {
    const retiring = [...warmReservations].filter(([, reservation]) => matches(reservation.pool))
    const stop = () => {
      for (const [id, reservation] of retiring) {
        const execution = running.get(reservation.executionToken)
        if (execution && warmReservations.get(id) === reservation)
          void stopLocalExecution(current, execution)
      }
    }
    // 先结算在途领取实际接管的容器，再回收尚未转给执行任务的预热资源。
    if (toolClaim)
      void toolClaim.then(stop, stop)
    else
      stop()
  }

  /** 取当前所有本地执行的取消请求；调用两次是可重入的，第二次会带上已登记的结果。 */
  function stopLocal() {
    const current = runtime.store!
    return [
      ...running.values(),
    ].map(execution => stopLocalExecution(current, execution))
  }

  /**
   * 关闭前排空本地执行：停止领取、等待在途轮询、收集所有取消和清理结果。
   * 返回 false 表示仍有资源释放未确认，调用方应保留数据库连接继续核验。
   */
  async function drain(deadline: number): Promise<boolean> {
    const stopping = stopLocal()
    await tick
    await Promise.all([
      ...stopping,
      ...stopLocal(),
    ])
    await Promise.all([...pendingCleanup].map(async ([token, release]) => {
      if (await release().catch(() => false) && pendingCleanup.get(token) === release)
        pendingCleanup.delete(token)
    }))
    while (pendingFinalizations.size > 0 && performance.now() < deadline) {
      const due = [...pendingFinalizations].filter(([token, pending]) => pending.nextAt <= performance.now() && !running.get(token)?.renewal)
      await Promise.all(due.map(([token, pending]) => finalize(token, pending)))
      if (pendingFinalizations.size === 0)
        break
      const remaining = deadline - performance.now()
      if (remaining > 0)
        await delay(Math.min(FINALIZATION_RETRY_MS, remaining))
    }
    if (pendingCleanup.size || pendingFinalizations.size)
      return false
    await runtime.store?.delivery.close()
    // 心跳注销也受关闭期限约束。数据库异常时旧心跳仍会自然过期。
    if (runtime.config?.executor && runtime.store) {
      const nodeId = runtime.config.nodeId
      try {
        const retired = await runtime.store.retireNode()
        if (!retired.success) {
          logger.warn('Node retirement failed, heartbeat will expire', {
            nodeId,
            errorCode: retired.error.code,
            traceId: retired.error.traceId,
          })
        }
      }
      catch {
        logger.warn('Node retirement threw, heartbeat will expire', { nodeId })
      }
    }
    return true
  }

  /**
   * 有期限地排空本地执行。期限用完仍返回 CLEANUP_UNCONFIRMED；
   * 成功时才清理定时器和登记表，避免关闭期间新任务被领取。
   */
  async function close(onDrained: () => void): Promise<HaiResult<void>> {
    let deadline: NodeJS.Timeout | undefined
    const timeoutMs = runtime.config!.closeTimeoutMs
    const deadlineAt = performance.now() + timeoutMs
    try {
      const timeout = new Promise<false>((resolve) => {
        deadline = setTimeout(resolve, timeoutMs, false)
      })
      draining ??= drain(deadlineAt).catch(() => false).finally(() => {
        draining = undefined
      })
      const drained = await Promise.race([
        draining,
        timeout,
      ])
      if (!drained)
        return cleanupUnconfirmed()
      clearInterval(timer)
      handlers.clear()
      pools.clear()
      onDrained()
      return core.ok(undefined)
    }
    finally {
      clearTimeout(deadline)
    }
  }

  const operations: Omit<RunnerFunctions, 'init' | 'close' | 'isExecutor' | 'isDraining'> = {
    async nodes() {
      return runtime.store
        ? runtime.store.nodes()
        : inactive()
    },
    async drain() {
      const { store, config } = runtime
      if (!store || !config || runtime.closingRequested)
        return inactive()
      if (!config.executor)
        return invalidRunnerInput()
      stoppingClaims = true
      await tick
      if (runtime.closingRequested || runtime.store !== store)
        return inactive()
      stopWarmReservations(store, () => true)
      return store.publishNode(true)
    },
    async stats() {
      return runtime.store
        ? runtime.store.stats()
        : inactive()
    },
    environment(id) {
      const { config } = runtime
      if (!config || runtime.closingRequested)
        return inactive()
      const found = config.environments.find(item => item.id === id)
      return found
        ? core.ok(structuredClone(found))
        : notFound()
    },
    eventMode(kind) {
      const target = runtime.store?.delivery.target(kind)
      return !target
        ? 'internal'
        : target.replay ? 'external' : 'projection'
    },
    register(kind, handler, options) {
      const { config, store } = runtime
      if (!config || !store || runtime.closingRequested)
        return inactive()
      if (!runnerKind.safeParse(kind).success || typeof handler !== 'function' || (options && !['internal', 'external'].includes(options.events)))
        return invalidRunnerInput()
      if (!config.executor && !options)
        return core.ok(() => {})
      if (handlers.has(kind) || handlers.size >= 100)
        return core.err(HaiRunnerError.CONFLICT, runnerM('runner_conflict'))
      const registration = { handler }
      handlers.set(kind, registration)
      if (options)
        store.delivery.routes.set(kind, options.events)
      return core.ok(() => {
        if (handlers.get(kind) !== registration)
          return
        handlers.delete(kind)
        store.delivery.routes.delete(kind)
        stopWarmReservations(store, pool => pool.kind === kind)
      })
    },
    registerWarmPool(input) {
      const { config, store } = runtime
      if (!config || !store || runtime.closingRequested)
        return inactive()
      const parsed = warmPoolSchema.safeParse(input)
      if (!parsed.success)
        return invalidRunnerInput()
      const pool = parsed.data
      const environment = config.environments.find(item => item.id === pool.environmentId)
      if (!environment || environment.runtimeProfile || environment.networkPolicy !== 'offline' || environment.resources.scratchMiB < 4
        || (config.executor && !handlers.has(pool.kind))) {
        return invalidRunnerInput()
      }
      const key = poolKey(pool.kind, pool.key)
      if (pools.has(key) || pools.size >= 100)
        return core.err(HaiRunnerError.CONFLICT, runnerM('runner_conflict'))
      pools.set(key, pool)
      return core.ok(() => {
        if (pools.get(key) !== pool)
          return
        pools.delete(key)
        stopWarmReservations(store, candidate => candidate === pool)
      })
    },
    async submit(input: RunnerSubmit) {
      const { store } = runtime
      if (!store || runtime.closingRequested)
        return inactive()
      if (!bounded(input))
        return invalidRunnerInput()
      try {
        const parsed = submitSchema.safeParse(input)
        if (!parsed.success)
          return invalidRunnerInput()
        const request = parsed.data
        const pool = request.concurrency && pools.get(poolKey(request.kind, request.concurrency.key))
        if (request.warmPool && (!pool || pool.environmentId !== request.environmentId
          || pool.maxRunning !== request.concurrency?.limit)) {
          return invalidRunnerInput()
        }
        if (pool && !request.warmPool)
          return invalidRunnerInput()
        return await store.submit(request, pool)
      }
      catch {
        return invalidRunnerInput()
      }
    },
    async find(scope, kind, key) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validScope(scope) && runnerKind.safeParse(kind).success && typeof key === 'string' && key.length > 0 && key.length <= 200
        ? store.find(scope, kind, key)
        : invalidRunnerInput()
    },
    async get(scope, id) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validAddress(scope, id)
        ? store.get(scope, id)
        : invalidRunnerInput()
    },
    async getWithInput(scope, kind, id) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validAddress(scope, id) && runnerKind.safeParse(kind).success
        ? store.getWithInput(scope, kind, id)
        : invalidRunnerInput()
    },
    async listInputs(scope, kind, page) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validScope(scope) && runnerKind.safeParse(kind).success
        && Number.isSafeInteger(page?.limit) && page.limit >= 1 && page.limit <= 32
        && (page.cursor === undefined || typeof page.cursor === 'string')
        ? store.listInputs(scope, kind, page)
        : invalidRunnerInput()
    },
    async purge(scope, kind, target) {
      const { store } = runtime
      if (!store || runtime.closingRequested)
        return inactive()
      return validAddress(scope, target?.id) && runnerKind.safeParse(kind).success
        && target.executionToken !== undefined && validToken(target.executionToken)
        ? store.purge(scope, kind, target)
        : invalidRunnerInput()
    },
    async cancel(scope, id, executionToken) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validAddress(scope, id) && validToken(executionToken)
        ? store.cancel(scope, id, executionToken)
        : invalidRunnerInput()
    },
    async reconcileUnknown(scope, id, review) {
      const current = runtime.store
      if (!current || !runtime.config?.executor)
        return inactive()
      if (!validAddress(scope, id) || !review || typeof review.operatorId !== 'string'
        || !runnerKind.safeParse(review.operatorId).success || typeof review.reason !== 'string'
        || (review.hostResourcesStopped !== undefined && review.hostResourcesStopped !== true)
        || !review.reason.trim() || review.reason.length > 300 || /[\r\n\0]/u.test(review.reason)) {
        return invalidRunnerInput()
      }
      const evidence = await current.reconciliation(scope, id)
      if (!evidence.success)
        return evidence
      if (running.has(evidence.data.executionToken))
        return cleanupUnconfirmed()
      if (evidence.data.container) {
        const verified = await confirmContainerReleased(evidence.data.container, review.hostResourcesStopped)
        if (!verified.success)
          return verified
      }
      else if (review.hostResourcesStopped !== true || !await confirmRunnerProcessReleased(evidence.data.process)) {
        return cleanupUnconfirmed()
      }
      if (current !== runtime.store)
        return inactive()
      const reconciled = await current.reconcile(scope, { id, executionToken: evidence.data.executionToken }, evidence.data.generation, {
        operatorId: review.operatorId,
        reason: review.reason.trim(),
        ...(!evidence.data.container?.id && review.hostResourcesStopped && { hostResourcesStopped: true }),
      }, evidence.data.container)
      if (reconciled.success) {
        pendingCleanup.delete(evidence.data.executionToken)
        logger.info('Unknown execution resources reconciled', { executionId: id, operatorId: review.operatorId })
      }
      return reconciled
    },
    async eventStatus(scope, id) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validAddress(scope, id)
        ? store.eventStatus(scope, id)
        : invalidRunnerInput()
    },
    async retryDelivery(scope, id, executionToken) {
      const { store } = runtime
      if (!store || runtime.closingRequested)
        return inactive()
      return validAddress(scope, id) && executionToken && validToken(executionToken)
        ? store.retryDelivery(scope, id, executionToken)
        : invalidRunnerInput()
    },
    async events(scope, id, after, limit) {
      const result = await operations.eventsPage(scope, id, after, limit)
      return result.success
        ? core.ok(result.data.items)
        : result
    },
    async eventsPage(scope, id, after = 0, limit = 100, executionToken) {
      const { store } = runtime
      if (!store)
        return inactive()
      return validAddress(scope, id) && Number.isSafeInteger(after) && after >= 0 && Number.isSafeInteger(limit) && limit >= 1 && limit <= 100
        && validToken(executionToken)
        ? store.eventsPage(scope, id, after, limit, executionToken)
        : invalidRunnerInput()
    },
  }

  return {
    start,
    close,
    operations,
    isDraining: () => stoppingClaims,
  }
}
