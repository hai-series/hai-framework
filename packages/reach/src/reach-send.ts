/**
 * @h-ai/reach — 发送逻辑
 *
 * 本文件封装触达模块的发送逻辑，包括： - 消息预处理（模板渲染 + Provider 路由推导） - DND（免打扰）时间段检查与策略处理（discard / delay） - 通过 SendLogRepository 持久化发送记录 - DND 恢复定时任务（flush pending 消息）
 * @module reach-send
 */

import type { HaiResult } from '@h-ai/core'
import type { ReachProvider } from './providers/reach-provider-types.js'
import type { DndConfig, ReachQueueConfig } from './reach-config.js'

import type { ReachMessage, ReachTemplateRegistry, SendResult } from './reach-types.js'
import type { SendLogRepository } from './repositories/reach-repository-send-log.js'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'

import { ReachQueueConfigSchema } from './reach-config.js'
import { deliverClaimedMessage } from './reach-delivery.js'
import { reachM } from './reach-i18n.js'
import { renderTemplate } from './reach-template.js'
import {
  HaiReachError,

} from './reach-types.js'

const logger = core.logger.child({ module: 'reach', scope: 'send' })
const FLUSH_LOCK_KEY = 'hai:reach:flush-pending'
const FLUSH_LOCK_TTL = 300
const FLUSH_BATCH_SIZE = 100
const FLUSH_CLAIM_LOCK_MS = 10 * 60 * 1000

/** 稳定的节点标识，用于分布式锁 owner（进程级别唯一） */
const reachNodeId = `reach:${crypto.randomUUID()}`

// ─── DND（免打扰）检查 ───

/**
 * 把已由DND Schema校验的HH:mm转换为当日分钟，不能直接用于未校验输入。
 * @param time - 已校验的24小时制文本。
 * @returns 0–1439分钟。
 *
 * @example 模块内部上下文
 * ```ts
 * const minutes = parseTimeToMinutes('22:30')
 * ```
 */
function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/**
 * 内部按节点本地时区判断半开区间DND，支持跨午夜；start=end不拦截，集群须统一时区/时钟。
 * @param dnd - 已校验免打扰配置。
 * @param now - 当前时间，测试可注入。
 * @returns 是否需要执行DND策略，不意味着已入队。
 *
 * @example 模块内部上下文
 * ```ts
 * const blocked = isDndBlocked({ enabled: true, strategy: 'delay', start: '22:00', end: '08:00' }, new Date(2026, 9, 23, 23, 0))
 * ```
 */
export function isDndBlocked(dnd: DndConfig | undefined, now: Date = new Date()): boolean {
  if (!dnd?.enabled) {
    return false
  }

  const startMin = parseTimeToMinutes(dnd.start)
  const endMin = parseTimeToMinutes(dnd.end)
  const currentMin = now.getHours() * 60 + now.getMinutes()

  if (startMin === endMin) {
    return false
  }

  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin
  }

  return currentMin >= startMin || currentMin < endMin
}

/**
 * 内部计算到下一次DND结束的毫秒数，按本地时区、秒精度调度；不是跨节点数据库时钟。
 * @param dnd - 已校验配置。
 * @param now - 当前本地时间。
 * @returns 下一结束点的延迟毫秒数。
 *
 * @example 模块内部上下文
 * ```ts
 * const delay = msUntilDndEnd({ enabled: true, strategy: 'delay', start: '22:00', end: '08:00' }, new Date(2026, 9, 23, 23, 0))
 * ```
 */
export function msUntilDndEnd(dnd: DndConfig, now: Date = new Date()): number {
  const [hours, minutes] = dnd.end.split(':').map(Number)
  const end = new Date(now)
  end.setHours(hours, minutes, 0, 0)
  if (end.getTime() <= now.getTime()) {
    end.setDate(end.getDate() + 1)
    end.setHours(hours, minutes, 0, 0)
  }
  return end.getTime() - now.getTime()
}

// ─── 消息预处理 ───

/**
 * 内部渲染模板并补全路由/主题/正文；消息显式字段优先，渲染失败原样返回。
 * @param message - 原消息，不原地修改。
 * @param templateRegistry - 真实数据库模板注册表。
 * @returns 补全消息或模板失败。
 *
 * @example 模块内部上下文
 * ```ts
 * async function prepare(message: ReachMessage, registry: ReachTemplateRegistry) {
 *   const result = await preprocessMessage(message, registry)
 *   if (!result.success) throw new Error(result.error.message)
 *   return result.data
 * }
 * ```
 */
export async function preprocessMessage(
  message: ReachMessage,
  templateRegistry: ReachTemplateRegistry,
): Promise<HaiResult<ReachMessage>> {
  if (!message.template) {
    return core.ok(message)
  }

  // 同一个持久模板快照决定内容和默认渠道，编辑模板不能拼出跨版本消息。
  const template = await templateRegistry.resolve(message.template)
  if (!template.success)
    return template
  const rendered = renderTemplate(template.data, message.vars ?? {})
  if (!rendered.success) {
    return rendered
  }

  const processed: ReachMessage = {
    ...message,
    provider: message.provider || template.data.provider || '',
    subject: message.subject ?? rendered.data.subject,
    body: message.body ?? rendered.data.body,
  }
  return core.ok(processed)
}

// ─── 发送记录持久化（通过 Repository） ───

/**
 * 等待持久写入并检查实际changes=1，可靠入队不能由内存状态或未等待的Promise代替。
 * @param repo - 真实数据库仓库。
 * @param message - 已完成模板预处理的消息。
 * @param status - pending可靠队列或sent观察日志。
 * @param provider - Provider配置名称。
 * @param messageId - 可选外部消息编号。
 * @param queueId - 延迟入队时预生成的持久UUID回执。
 * @param queueConfig - 随消息保存的重试预算与退避策略。
 * @returns 持久写入HaiResult；调用方按即时/入队语义分别处理失败。
 *
 * @example 模块内部上下文
 * ```ts
 * async function enqueue(repository: SendLogRepository, message: ReachMessage, providerName: string) {
 *   const queueId = crypto.randomUUID()
 *   const saved = await saveSendRecord(repository, message, 'pending', providerName, undefined, queueId)
 *   if (!saved.success) throw new Error(saved.error.message)
 *   return queueId
 * }
 * ```
 */
async function saveSendRecord(
  repo: SendLogRepository,
  message: ReachMessage,
  status: 'sent' | 'pending',
  provider: string,
  messageId?: string,
  queueId?: string,
  queueConfig?: ReachQueueConfig,
): Promise<HaiResult<void>> {
  const metadataOnly = message.sensitive === true
  try {
    const inserted = await repo.create({
      queueId: queueId ?? null,
      provider,
      toAddr: metadataOnly ? '' : message.to,
      subject: metadataOnly
        ? null
        : message.subject ?? null,
      body: metadataOnly
        ? null
        : message.body ?? null,
      template: message.template ?? null,
      varsJson: !metadataOnly && message.vars
        ? JSON.stringify(message.vars)
        : null,
      extraJson: !metadataOnly && message.extra
        ? JSON.stringify(message.extra)
        : null,
      status,
      ...queueConfig,
      messageId: messageId ?? null,
      createdAt: Date.now(),
    })
    if (!inserted.success)
      return inserted
    if (inserted.data.changes !== 1)
      return core.err(HaiReachError.SEND_FAILED, reachM('reach_sendRecordSaveFailed'))
    return core.ok(undefined)
  }
  catch (cause) {
    return core.err(HaiReachError.SEND_FAILED, reachM('reach_sendRecordSaveFailed'), cause)
  }
}

// ─── 持久发送恢复 ───

const RECOVERY_INTERVAL_MS = 60 * 1000

/**
 * 当前本机恢复循环的配置、依赖、计时器和在途任务。
 * @example 模块内部上下文
 * ```ts
 * function createContext(dndConfig: DndConfig, providers: Map<string, ReachProvider>, repo: SendLogRepository): SendSchedulerContext {
 *   return { dndConfig, providers, repo, concurrency: 1 }
 * }
 * ```
 */
interface SendSchedulerContext {
  dndConfig: DndConfig
  providers: Map<string, ReachProvider>
  repo: SendLogRepository
  concurrency: number
  timer?: ReturnType<typeof setTimeout>
  active?: Promise<void>
}

let schedulerContext: SendSchedulerContext | undefined

/**
 * delay 启用时启动队列恢复循环，免打扰时段外尝试投递。
 * @example 模块内部上下文
 * ```ts
 * function start(config: DndConfig, providers: Map<string, ReachProvider>, repository: SendLogRepository) {
 *   startDndScheduler(config, providers, repository)
 *   // 生命周期结束后等待 stopDndScheduler 完成在途提交。
 * }
 * ```
 */
export function startDndScheduler(
  dndConfig: DndConfig | undefined,
  providers: Map<string, ReachProvider>,
  repo: SendLogRepository | null,
  concurrency = 1,
): void {
  const closing = schedulerContext
    ? stopDndScheduler()
    : undefined
  if (!repo || !dndConfig?.enabled || dndConfig.strategy !== 'delay')
    return
  const context: SendSchedulerContext = {
    dndConfig,
    providers,
    repo,
    concurrency,
  }
  schedulerContext = context
  if (closing)
    void closing.then(() => runScheduledRecovery(context))
  else
    runScheduledRecovery(context)
}

function runScheduledRecovery(context: SendSchedulerContext): void {
  if (schedulerContext !== context)
    return
  const { dndConfig, providers, repo } = context
  const mayStart = () => schedulerContext === context && !isDndBlocked(dndConfig)
  let full = false
  context.active = (async () => {
    await recoverQueue(repo)
    if (mayStart())
      full = await flushPendingMessages(providers, repo, mayStart, context.concurrency)
  })().catch((error: unknown) => {
    logger.warn('Failed to recover queued messages', { error })
  }).finally(() => {
    if (schedulerContext !== context)
      return
    const wait = isDndBlocked(dndConfig)
      ? Math.min(RECOVERY_INTERVAL_MS, msUntilDndEnd(dndConfig))
      : full && context.concurrency > 1
        ? 250
        : RECOVERY_INTERVAL_MS
    context.timer = setTimeout(runScheduledRecovery, wait, context)
    context.timer.unref()
  })
}

/**
 * 即时停止新一轮及本轮的新领取，等待已开始的外部调用按原 owner 提交结果。
 * @example 模块内部上下文
 * ```ts
 * await stopDndScheduler()
 * ```
 */
export async function stopDndScheduler(): Promise<void> {
  const context = schedulerContext
  schedulerContext = undefined
  clearTimeout(context?.timer)
  await context?.active
}

/** 分布式锁只合并过期记录维护，慢速发送不会阻塞其他节点的行领取。 */
async function recoverQueue(repo: SendLogRepository) {
  let lockOwner: string | null = null
  if (cache.isInitialized) {
    const lockResult = await cache.lock.acquire(FLUSH_LOCK_KEY, { ttl: FLUSH_LOCK_TTL })
    if (!lockResult.success) {
      logger.warn('Failed to acquire flush lock, continuing with row claims only', { error: lockResult.error.message })
    }
    else if (!lockResult.data) {
      logger.info('Skipping recovery sweep, another node holds the lock')
      return
    }
    else {
      lockOwner = lockResult.data
    }
  }

  try {
    const recovered = await repo.recoverExpired()
    if (!recovered.success)
      logger.warn('Failed to recover expired delivery records', { errorCode: recovered.error.code })
  }
  finally {
    // 释放锁
    if (lockOwner) {
      try {
        const released = await cache.lock.release(FLUSH_LOCK_KEY, lockOwner)
        if (!released.success)
          logger.warn('Failed to release flush lock', { errorCode: released.error.code, traceId: released.error.traceId })
        else if (!released.data)
          logger.debug('Flush lock ownership already expired')
      }
      catch {
        logger.warn('Flush lock release threw')
      }
    }
  }
}

// ─── 发送入口 ───

/**
 * 一轮最多100次逐条领取，固定eligibleBefore让退避消息留给下轮，坏消息不在满批循环自旋。
 * 缓存锁只减少扫描；资格由数据库owner/租约/sending门闩决定，外部效果依赖幂等或unknown隔离。
 * @param providers - 当前已连接路由表。
 * @param repo - 持久队列。
 * @param mayStart - 同一生命周期仍有效且当前在免打扰时段外。
 * @param concurrency - 节点的最大并行投递数。
 *
 * @example 模块内部上下文
 * ```ts
 * async function flush(providers: Map<string, ReachProvider>, repository: SendLogRepository) {
 *   await flushPendingMessages(providers, repository, () => true, 1)
 *   // 生命周期调度负责下一轮；不在此函数外无界while重试。
 * }
 * ```
 */
async function flushPendingMessages(
  providers: Map<string, ReachProvider>,
  repo: SendLogRepository,
  mayStart: () => boolean,
  concurrency: number,
): Promise<boolean> {
  const clock = await repo.currentTime()
  if (!clock.success) {
    logger.warn('Failed to read queue clock', { errorCode: clock.error.code })
    return false
  }
  const eligibleBefore = clock.data
  let budget = FLUSH_BATCH_SIZE
  let claimed = 0
  async function consume() {
    const flushOwner = `${reachNodeId}:${crypto.randomUUID()}`
    while (mayStart() && budget > 0) {
      budget--
      // 按实际执行逐条领取，避免后排消息排队等待时耗尽租约；单轮处理数量有界。
      const claimResult = await repo.claimPendingBatch(flushOwner, {
        limit: 1,
        lockMs: FLUSH_CLAIM_LOCK_MS,
        eligibleBefore,
        skipRecovery: true,
      })
      if (!claimResult.success) {
        logger.warn('Failed to claim pending messages', { error: claimResult.error.message })
        return
      }

      const row = claimResult.data[0]
      if (!row)
        return
      claimed++
      if (!mayStart()) {
        const cancelled = await repo.cancelUnsentClaim(row, flushOwner)
        if (!cancelled.success) {
          logger.warn('Failed to return unstarted pending message', {
            queueId: row.queueId,
            id: row.id,
            errorCode: cancelled.error.code,
            traceId: cancelled.error.traceId,
          })
        }
        return
      }

      // 缺少 Provider 可由配置修复，但也必须消耗重试预算并退避，不能原地自旋。
      const provider = providers.get(row.provider)
      if (!provider) {
        const releaseResult = await repo.failClaim(row, flushOwner, 'provider_unavailable')
        if (!releaseResult.success) {
          logger.warn('Failed to release pending message claim', {
            queueId: row.queueId,
            id: row.id,
            errorCode: releaseResult.error.code,
            traceId: releaseResult.error.traceId,
          })
        }
        continue
      }

      const sent = await deliverClaimedMessage(row, flushOwner, provider, repo, FLUSH_CLAIM_LOCK_MS, mayStart)
      if (!sent.success) {
        logger.warn('Pending message delivery did not commit', {
          queueId: row.queueId,
          id: row.id,
          errorCode: sent.error.code,
          traceId: sent.error.traceId,
        })
      }
    }
  }
  // 等待全部消费者收尾后才能关闭后端或启动下一轮。
  const results = await Promise.allSettled(Array.from({ length: concurrency }, consume))
  const failed = results.find(result => result.status === 'rejected')
  if (failed)
    throw failed.reason
  return claimed === FLUSH_BATCH_SIZE
}

/**
 * 内部发送编排：模板/路由、DND、即时投递或持久pending入队。
 * delay仅在数据库写入确认为1条后返回deferred+queueId；即时外部成功不因可选日志故障返回失败，避免重发。
 * @param message - 原始消息。
 * @param providers - 已连接Provider路由。
 * @param templateRegistry - 真实模板注册表。
 * @param dndConfig - 可选DND策略。
 * @param repo - 可选日志仓库；delay必须存在。
 * @param queueConfig - 入队时保存的有界重试策略。
 * @returns 发送/可靠入队结果；不声称接收端业务恰好执行一次。
 *
 * @example 模块内部上下文
 * ```ts
 * async function sendDirect(message: ReachMessage, providers: Map<string, ReachProvider>, registry: ReachTemplateRegistry, repository: SendLogRepository) {
 *   const result = await executeSend(message, providers, registry, undefined, repository)
 *   if (!result.success) throw new Error(result.error.message)
 *   return result.data
 * }
 * ```
 */
export async function executeSend(
  message: ReachMessage,
  providers: Map<string, ReachProvider>,
  templateRegistry: ReachTemplateRegistry,
  dndConfig?: DndConfig,
  repo?: SendLogRepository | null,
  queueConfig: ReachQueueConfig = ReachQueueConfigSchema.parse({}),
): Promise<HaiResult<SendResult>> {
  if (!message.to) {
    return core.err(
      HaiReachError.INVALID_RECIPIENT,
      reachM('reach_invalidRecipient', {
        params: { recipient: '' },
      }),
    )
  }

  const preprocessed = await preprocessMessage(message, templateRegistry)
  if (!preprocessed.success) {
    return preprocessed
  }

  // 校验 Provider 存在性（在 DND 检查前，确保 delay 也能正确路由）
  const providerName = preprocessed.data.provider
  if (!providerName) {
    return core.err(
      HaiReachError.PROVIDER_NOT_FOUND,
      reachM('reach_providerRequired'),
    )
  }

  if (!providers.has(providerName)) {
    return core.err(
      HaiReachError.PROVIDER_NOT_FOUND,
      reachM('reach_providerNotFound', {
        params: { provider: providerName },
      }),
    )
  }

  if (preprocessed.data.ignoreDnd !== true && isDndBlocked(dndConfig)) {
    if (message.sensitive === true || message.deferPolicy === 'reject')
      return core.err(HaiReachError.DND_BLOCKED, reachM('reach_dndBlocked'))
    const strategy = dndConfig?.strategy ?? 'discard'

    if (strategy === 'delay') {
      if (!repo)
        return core.err(HaiReachError.SEND_FAILED, reachM('reach_dndPersistenceRequired'))

      // 预先生成并随消息落盘，避免依赖不同数据库的自增 ID 返回约定。
      const queueId = crypto.randomUUID()
      const saved = await saveSendRecord(repo, preprocessed.data, 'pending', providerName, undefined, queueId, queueConfig)
      if (!saved.success) {
        logger.warn('Failed to persist deferred message', { provider: providerName, code: saved.error.code })
        return core.err(
          HaiReachError.SEND_FAILED,
          reachM('reach_dndEnqueueFailed'),
          saved.error,
        )
      }
      logger.info('Message persisted for DND delivery', { provider: providerName, queueId })
      return core.ok({ success: true, deferred: true, queueId })
    }

    // discard 策略：直接拒绝
    logger.info('Message blocked by DND (discard strategy)', { provider: providerName })
    return core.err(
      HaiReachError.DND_BLOCKED,
      reachM('reach_dndBlocked'),
    )
  }

  const provider = providers.get(providerName)!

  logger.debug('Sending message', {
    provider: providerName,
    template: message.template,
  })

  const result = await provider.send(preprocessed.data)
  if (!result.success) {
    logger.warn('Message send failed', {
      provider: providerName,
      error: result.error.code,
    })
    return result
  }

  // 已完成的外部发送不因可选日志失败而返回失败，避免调用方重发；仍记录持久化失败。
  if (repo) {
    void saveSendRecord(repo, preprocessed.data, 'sent', providerName, result.data.messageId).then((saved) => {
      if (!saved.success)
        logger.warn('Failed to persist sent message log', { provider: providerName, code: saved.error.code })
    })
  }

  return result
}
