/**
 * 单条队列投递：发送前持久化门闩、在途续租及未知结果隔离。
 * @module reach-delivery
 */

import type { HaiResult } from '@h-ai/core'
import type { ReachProvider } from './providers/reach-provider-types.js'
import type { ReachMessage, SendResult } from './reach-types.js'
import type { SendLogRepository, StoredSendLog } from './repositories/reach-repository-send-log.js'
import { core } from '@h-ai/core'
import { reachM } from './reach-i18n.js'
import { HaiReachError } from './reach-types.js'

const logger = core.logger.child({ module: 'reach', scope: 'delivery' })
const DEFAULT_LEASE_MS = 10 * 60 * 1000

/**
 * 内部投递已领取记录；外部调用前原子持久化sending，有效owner条件提交、在途续租。
 * 续租不能撤销副作用：非幂等请求开始后失败/失租约进入unknown；API仅在真实持久去重时以同queueId有限重试。
 * @param row - 当前owner已领取的记录。
 * @param owner - 本次唯一领取凭据。
 * @param provider - 对应已连接Provider。
 * @param repo - 共享数据库仓库。
 * @param leaseMs - 领取期限毫秒数。
 * @param mayStart - 生命周期和免打扰检查；进入外部调用前可以安全退回领取。
 * @returns 已提交或明确失败/unknown；旧owner迟到不能覆盖新状态。
 *
 * @example 模块内部上下文
 * ```ts
 * async function deliverNext(provider: ReachProvider, repository: SendLogRepository) {
 *   const owner = 'worker:' + crypto.randomUUID()
 *   const claimed = await repository.claimPendingBatch(owner, { limit: 1 })
 *   if (!claimed.success) throw new Error(claimed.error.message)
 *   const row = claimed.data[0]
 *   if (!row) return
 *   // 调用方已按row.provider选择匹配的provider；否则应failClaim退避，不能发送到其它通道。
 *   const result = await deliverClaimedMessage(row, owner, provider, repository)
 *   if (!result.success) throw new Error(result.error.message)
 * }
 * ```
 */
export async function deliverClaimedMessage(
  row: StoredSendLog,
  owner: string,
  provider: ReachProvider,
  repo: SendLogRepository,
  leaseMs = DEFAULT_LEASE_MS,
  mayStart = () => true,
): Promise<HaiResult<void>> {
  // 状态写回失败不能覆盖原始投递错误，也不能触发非幂等重发。
  async function recordFailure(operation: 'markUnknown' | 'failClaim', write: () => Promise<HaiResult<void>>) {
    const context = { queueId: row.queueId, id: row.id, operation }
    try {
      const result = await write()
      if (!result.success)
        logger.warn('Delivery state write failed', { ...context, errorCode: result.error.code, traceId: result.error.traceId })
    }
    catch {
      logger.warn('Delivery state write threw', context)
    }
  }

  const returnToQueue = async () => {
    const released = await repo.cancelUnsentClaim(row, owner)
    return released.success
      ? core.err(HaiReachError.DND_BLOCKED, reachM('reach_dndBlocked'))
      : released
  }
  if (!mayStart())
    return returnToQueue()

  const retrySafe = provider.supportsIdempotency
  if (!row.queueId || (row.retrySafe && !retrySafe)) {
    await recordFailure('markUnknown', () => repo.markUnknown(row.id, owner))
    return core.err(HaiReachError.SEND_FAILED, reachM('reach_deliveryUnknown'))
  }
  if (!provider.isConnected()) {
    await recordFailure('failClaim', () => repo.failClaim(row, owner, 'provider_unavailable'))
    return core.err(HaiReachError.NOT_INITIALIZED, reachM('reach_notInitialized'))
  }

  let message: ReachMessage
  try {
    message = {
      provider: row.provider,
      to: row.toAddr,
      subject: row.subject ?? undefined,
      body: row.body ?? undefined,
      template: row.template ?? undefined,
      vars: row.varsJson
        ? JSON.parse(row.varsJson) as Record<string, string>
        : undefined,
      extra: row.extraJson
        ? JSON.parse(row.extraJson) as Record<string, unknown>
        : undefined,
    }
  }
  catch (cause) {
    // 坏持久化载荷不会随重试改善；尚未调用外部服务，直接进入死信。
    await recordFailure('failClaim', () => repo.failClaim(row, owner, 'invalid_message', true))
    return core.err(HaiReachError.SEND_FAILED, reachM('reach_sendRecordSaveFailed'), cause)
  }

  const started = await repo.beginDelivery(row.id, owner, retrySafe, leaseMs)
  if (!started.success)
    return started
  if (!mayStart())
    return returnToQueue()

  let stopped = false
  let lost = false
  let renewing: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const renew = async () => {
    try {
      const result = await repo.renewClaim(row.id, owner, leaseMs)
      lost = !result.success
      if (!result.success) {
        logger.warn('Delivery claim renewal failed', {
          queueId: row.queueId,
          id: row.id,
          errorCode: result.error.code,
          traceId: result.error.traceId,
        })
      }
    }
    catch {
      logger.warn('Delivery claim renewal threw', { queueId: row.queueId, id: row.id })
      lost = true
    }
    if (!stopped && !lost) {
      timer = setTimeout(() => {
        renewing = renew()
      }, Math.max(1, Math.floor(leaseMs / 3)))
    }
  }
  timer = setTimeout(() => {
    renewing = renew()
  }, Math.max(1, Math.floor(leaseMs / 3)))

  let outcome: HaiResult<SendResult>
  try {
    outcome = await provider.send(message, { mayDispatch: mayStart, requestId: row.queueId })
  }
  catch (cause) {
    outcome = core.err(HaiReachError.SEND_FAILED, reachM('reach_deliveryUnknown'), cause)
  }
  finally {
    stopped = true
    clearTimeout(timer)
    await renewing
  }

  if (!outcome.success && outcome.error.code === HaiReachError.DND_BLOCKED.code)
    return returnToQueue()

  if (lost) {
    if (!retrySafe)
      await recordFailure('markUnknown', () => repo.markUnknown(row.id, owner))
    return core.err(HaiReachError.SEND_FAILED, reachM('reach_claimLost'))
  }
  if (outcome.success && outcome.data.success) {
    const marked = await repo.markSent(row.id, owner, outcome.data.messageId)
    if (!marked.success && !retrySafe)
      await recordFailure('markUnknown', () => repo.markUnknown(row.id, owner))
    return marked
  }
  if (!retrySafe) {
    await recordFailure('markUnknown', () => repo.markUnknown(row.id, owner))
    logger.warn('Delivery outcome is unknown; automatic redelivery stopped', { queueId: row.queueId, provider: row.provider })
    return core.err(HaiReachError.SEND_FAILED, reachM('reach_deliveryUnknown'), outcome.success ? undefined : outcome.error)
  }
  // 接收端持久去重时，响应丢失也可以在之后使用同一个 queueId 重试。
  const permanent = !outcome.success && [HaiReachError.DELIVERY_REJECTED.code, HaiReachError.INVALID_RECIPIENT.code].includes(outcome.error.code)
  await recordFailure('failClaim', () => repo.failClaim(row, owner, permanent ? 'permanent_rejection' : 'transient_failure', permanent))
  return core.err(HaiReachError.SEND_FAILED, reachM('reach_deliveryUnknown'), outcome.success ? undefined : outcome.error)
}
