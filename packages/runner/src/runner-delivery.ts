import type { HaiResult } from '@h-ai/core'
import type { DmlOperations, ReldbTableDef } from '@h-ai/reldb'
import type { RunnerConfig } from './runner-config.js'
import type { RunnerClaim, RunnerLease } from './runner-store.js'
import type { runnerClock } from './runner-time.js'
import type { RunnerDelivery, RunnerEventPage, RunnerEventSink, RunnerExecution, RunnerJson, RunnerOwner, RunnerScope } from './runner-types.js'
import { Buffer } from 'node:buffer'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { json } from './runner-config.js'
import { runnerM } from './runner-i18n.js'
import { isoTime } from './runner-time.js'
import { HaiRunnerError } from './runner-types.js'

/**
 * 每个外置执行只有一个待确认槽，确认后只保留路由和连续确认位置。
 * @example 模块内部上下文
 * ```ts
 * const table = DELIVERY
 * ```
 */
export const DELIVERY = 'hai_runner_event_delivery'
const integer = { type: 'BIGINT', notNull: true, defaultValue: 0 } as const
/**
 * pending_json 使用文本保持重投的 JSON 字节顺序，不在 JSON 列做二次序列化。
 * @example 模块内部上下文
 * ```ts
 * const columns = Object.keys(deliveryColumns)
 * ```
 */
export const deliveryColumns: ReldbTableDef = {
  id: { type: 'TEXT', primaryKey: true, notNull: true },
  execution_token: { type: 'TEXT', notNull: true },
  sink_id: { type: 'TEXT', notNull: true },
  replay: integer,
  acknowledged: integer,
  pending_json: { type: 'LONGTEXT' },
  pending_at: integer,
  pending_bytes: integer,
  retry_at: integer,
  attempts: integer,
  blocked: integer,
}

/**
 * 正在等待持久化确认的记录，时间由数据库时钟写入。
 * @example 模块内部上下文
 * ```ts
 * function cursor(row: PendingRow) { return Number(row.acknowledged) }
 * ```
 */
interface PendingRow {
  acknowledged: number | string
  pending_json: string | null
  pending_at: number | string
  attempts: number | string
  blocked: number | string
}

const logger = core.logger.child({ module: 'runner', scope: 'delivery' })
const timeoutMs = 5000
const maxAttempts = 64

function failed() {
  return core.err(HaiRunnerError.EVENT_DELIVERY_FAILED, runnerM('runner_eventDeliveryFailed'))
}

/** 即使宿主没有响应 AbortSignal，Runner 也只等待有限时间。 */
async function bounded<T>(operation: (signal: AbortSignal) => Promise<T>, stop: AbortSignal) {
  const signal = AbortSignal.any([
    stop,
    AbortSignal.timeout(timeoutMs),
  ])
  signal.throwIfAborted()
  let cancel: () => void = () => {}
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(new Error('Delivery interrupted'))
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([
      operation(signal),
      interrupted,
    ])
  }
  finally {
    signal.removeEventListener('abort', cancel)
  }
}

/**
 * 受理时固定目标，执行事务只写待发槽。所有宿主调用都在事务提交后进行。
 * @example 模块内部上下文
 * ```ts
 * const create = createEventDelivery
 * ```
 */
export function createEventDelivery(config: RunnerConfig, owner: RunnerOwner, clock: ReturnType<typeof runnerClock>, port?: RunnerEventSink) {
  const { now, extend, empty } = clock
  const sink = port && {
    id: port.id,
    kinds: port.kinds,
    publish: port.publish.bind(port),
    read: port.read?.bind(port),
  }
  const destination = sink && { id: sink.id, replay: !!sink.read }
  const kinds = new Set(sink?.kinds)
  const routes = new Map<string, 'internal' | 'external'>()
  const stop = new AbortController()
  let recovery: Promise<void> | undefined
  let scanAt = 0
  const selected = (kind: string) => routes.get(kind) === 'external' || (!routes.has(kind) && kinds.has(kind))
  const target = (kind: string) => config.eventStorage.mode === 'external' && selected(kind)
    ? destination
    : undefined

  /** 只在持有原执行行锁的事务中调用。最后一次条件写入复验租约和父任务。 */
  async function stage(sql: DmlOperations, claim: RunnerClaim, value: RunnerJson, bytes: number) {
    const type = value && typeof value === 'object' && !Array.isArray(value) && typeof value.type === 'string'
      ? value.type.slice(0, 100)
      : 'event'
    const payload = JSON.stringify({
      scope: claim.request.scope,
      executionId: claim.id,
      executionToken: claim.executionToken,
      generation: owner.generation,
      kind: claim.kind,
      type,
      data: value,
    })
    const stored = await sql.execute(`UPDATE ${DELIVERY}
      SET pending_json = ?, pending_at = ${now}, pending_bytes = ?, retry_at = ${now}
      WHERE id = ? AND execution_token = ? AND pending_json IS NULL AND blocked = 0
      AND EXISTS (SELECT 1 FROM hai_runner_executions q LEFT JOIN hai_runner_executions p ON p.id = q.parent_id
        WHERE q.id = ? AND q.execution_token = ? AND q.owner_generation = ? AND q.state = 'running'
        AND q.leased_until > ${now} AND q.run_until > ${now}
        AND (q.parent_id IS NULL OR (p.state = 'running' AND p.owner_generation = q.owner_generation
          AND p.leased_until > ${now} AND p.run_until > ${now})))`, [
      payload,
      bytes,
      claim.id,
      claim.executionToken,
      claim.id,
      claim.executionToken,
      owner.generation,
    ])
    if (!stored.success || stored.data.changes !== 1) {
      throw new Error('Event could not be staged', {
        cause: stored.success ? undefined : stored.error,
      })
    }
    const saved = await sql.get<{ acknowledged: number | string }>(`SELECT acknowledged FROM ${DELIVERY} WHERE id = ?`, [claim.id])
    if (!saved.success || !saved.data) {
      throw new Error('Missing delivery state', {
        cause: saved.success ? undefined : saved.error,
      })
    }
    return Number(saved.data.acknowledged) + 1
  }

  /** 原子领取同一源序号。迟到的回调不能覆盖新一轮领取或同键重建的执行。 */
  async function dispatch(lease: RunnerLease, sequence: number) {
    if (!sink || stop.signal.aborted)
      return 'failed'
    const key = [lease.id, lease.executionToken, sequence - 1]
    const match = 'id = ? AND execution_token = ? AND acknowledged = ?'
    const claim = await reldb.sql.execute(`UPDATE ${DELIVERY} SET attempts = attempts + 1, retry_at = ${extend}
      WHERE ${match} AND sink_id = ? AND replay = ? AND blocked = 0 AND pending_json IS NOT NULL AND retry_at <= ${now}`, [
      timeoutMs + 1000,
      ...key,
      sink.id,
      Number(!!sink.read),
    ])
    if (!claim.success)
      return 'retry'
    const payload = claim.data.changes ? 'pending_json' : 'NULL AS pending_json'
    const snapshot = await reldb.sql.get<PendingRow & { sink_id: string }>(`SELECT acknowledged, ${payload}, pending_at, attempts, blocked, sink_id
      FROM ${DELIVERY} WHERE id = ? AND execution_token = ?`, [lease.id, lease.executionToken])
    if (!snapshot.success)
      return 'retry'
    const row = snapshot.data
    if (!row || row.sink_id !== sink.id || Number(row.blocked))
      return 'failed'
    if (Number(row.acknowledged) >= sequence)
      return 'committed'
    if (!claim.data.changes || !row.pending_json || Number(row.acknowledged) !== sequence - 1)
      return 'retry'
    const attempt = Number(row.attempts)
    let outcome: Awaited<ReturnType<RunnerEventSink['publish']>> = 'retry'
    try {
      const event: RunnerDelivery = {
        ...JSON.parse(row.pending_json),
        sequence,
        createdAt: isoTime(row.pending_at),
      }
      outcome = await bounded(signal => sink.publish(event, signal), stop.signal)
    }
    catch {
      // 远端可能已经持久化。使用相同执行实例、序号和原始内容查证或重投。
    }
    const guard = `WHERE ${match} AND attempts = ? AND pending_json IS NOT NULL`
    if (outcome === 'committed') {
      const ack = await reldb.sql.execute(`UPDATE ${DELIVERY} SET acknowledged = acknowledged + 1,
        pending_json = NULL, pending_bytes = 0, pending_at = ${empty}, attempts = 0, retry_at = ${empty} ${guard}`, [...key, attempt])
      return ack.success && ack.data.changes === 1
        ? 'committed'
        : 'retry'
    }
    const blocked = outcome === 'conflict' || attempt >= maxAttempts
    const backoff = Math.min(5000, 100 * 2 ** Math.min(attempt - 1, 6))
    const saved = await reldb.sql.execute(`UPDATE ${DELIVERY} SET blocked = ?, retry_at = ${extend} ${guard}`, [
      Number(blocked),
      backoff,
      ...key,
      attempt,
    ])
    if (blocked && saved.success && saved.data.changes === 1) {
      const result = failed()
      if (!result.success) {
        logger.warn('Event delivery suspended', {
          executionId: lease.id,
          sequence,
          attempt,
          code: result.error.code,
          traceId: result.error.traceId,
        })
      }
      return 'failed'
    }
    return 'retry'
  }

  /** emit 等待持久确认。取消或超出等待上限只中止本次等待，已受理的记录仍可恢复。 */
  async function confirm(lease: RunnerLease, sequence: number, signal: AbortSignal): Promise<HaiResult<void>> {
    const deadline = performance.now() + 60_000
    while (!signal.aborted && !stop.signal.aborted && performance.now() < deadline) {
      const outcome = await dispatch(lease, sequence)
      if (outcome === 'committed')
        return core.ok(undefined)
      if (outcome === 'failed')
        break
      await delay(100, undefined, { signal }).catch(() => {})
    }
    return failed()
  }

  /** 工作进程重启后只补投已受理的固定内容，不调用作业处理器。 */
  function recover() {
    if (!sink || recovery || stop.signal.aborted || performance.now() < scanAt)
      return
    scanAt = performance.now() + 500
    recovery = (async () => {
      const due = await reldb.sql.query<{ id: string, execution_token: string, acknowledged: number | string }>(
        `SELECT id, execution_token, acknowledged FROM ${DELIVERY}
        WHERE sink_id = ? AND replay = ? AND blocked = 0 AND pending_json IS NOT NULL AND retry_at <= ${now}
        ORDER BY retry_at, id LIMIT 8`,
        [
          sink.id,
          Number(!!sink.read),
        ],
      )
      if (!due.success)
        throw new Error('Delivery scan failed')
      const attempts = await Promise.allSettled(due.data.map(row => dispatch({ id: row.id, executionToken: row.execution_token }, Number(row.acknowledged) + 1)))
      if (attempts.some(attempt => attempt.status === 'rejected'))
        throw new Error('Delivery recovery failed')
    })().catch(() => {
      logger.warn('Pending event recovery failed')
    }).finally(() => { recovery = undefined })
  }

  /** 在源序号空间验证宿主回读，错误归属、缺页、跳号或超过确认位置一律拒绝。 */
  async function page(input: {
    scope: RunnerScope
    id: string
    kind: string
    token: string
    generation: string | null
    state: RunnerExecution['status']
    sinkId: string
    replay: boolean
    latest: number
    after: number
    limit: number
    expected?: string
  }): Promise<HaiResult<RunnerEventPage>> {
    const { scope, id, token, state, kind, latest, after, limit } = input
    if (!input.replay)
      return core.err(HaiRunnerError.EVENT_REPLAY_UNSUPPORTED, runnerM('runner_eventReplayUnsupported'))
    if (!sink?.read || sink.id !== input.sinkId)
      return failed()
    const { read } = sink
    const base = {
      state,
      executionToken: token,
      latestSequence: latest,
      minRetainedSequence: 1,
      items: [],
    }
    if (input.expected !== undefined && input.expected !== token)
      return core.ok({ ...base, cursorExpired: true })
    if (!latest)
      return core.ok({ ...base, cursorExpired: after > latest })
    try {
      const result = await bounded(signal => read({
        scope: { ...scope },
        kind,
        executionId: id,
        executionToken: token,
        after,
        limit,
        through: latest,
      }, signal), stop.signal)
      const min = result.minRetainedSequence
      const first = Math.max(min, after + 1)
      if (!Number.isSafeInteger(min) || min < 1 || min > latest + 1 || !Array.isArray(result.items)
        || result.items.length !== Math.min(limit, Math.max(0, latest - first + 1))) {
        return failed()
      }
      const items = []
      for (const event of result.items) {
        if (event.sequence !== first + items.length || event.executionId !== id || event.executionToken !== token
          || event.scope.tenantId !== scope.tenantId || event.scope.userId !== scope.userId || event.kind !== kind
          || event.generation !== input.generation || typeof event.createdAt !== 'string' || isoTime(event.createdAt) !== event.createdAt
          || Buffer.byteLength(JSON.stringify(event.data)) > 524_288 || !json.safeParse(event.data).success) {
          return failed()
        }
        items.push({ sequence: event.sequence, data: event.data, createdAt: event.createdAt })
      }
      return core.ok({
        ...base,
        minRetainedSequence: min,
        cursorExpired: after > latest || after < min - 1,
        items,
      })
    }
    catch {
      return failed()
    }
  }

  return {
    target,
    routes,
    stage,
    confirm,
    recover,
    page,
    compatible: (kind: string, route: NonNullable<RunnerClaim['request']['eventTarget']>) =>
      selected(kind) && route.id === destination?.id && route.replay === destination.replay,
    async close() {
      stop.abort()
      await recovery
    },
  }
}
