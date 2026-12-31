import type { FeedbackAttachmentInput, FeedbackContext, FeedbackLimits } from '@h-ai/api-contract/feedback'
import { Buffer } from 'node:buffer'
import { core } from '@h-ai/core'

/**
 * 进程内采集的一条已清洗日志，记录可信身份和请求 ID。
 * timestamp 为毫秒，bytes 包含用于组装 JSON 的分隔符。
 * @example 模块内部上下文
 * ```ts
 * function belongsTo(row: RequestLog, context: FeedbackContext) {
 *   return row.scopeId === context.scopeId && row.userId === context.userId
 * }
 * ```
 */
interface RequestLog {
  timestamp: number
  scopeId: string
  userId: string
  requestId: string
  line: string
  bytes: number
}

/**
 * 按实际反馈设置在当前进程保留有界日志。
 * 快照只取匹配身份的记录。没有可用记录或剩余字节不足时返回 undefined。
 * @example 模块内部上下文
 * ```ts
 * function collectSnapshot(settings: FeedbackLimits, context: FeedbackContext) {
 *   const capture = startFeedbackLogCapture(settings)
 *   // 宿主在后续提交中调用 snapshot，关闭模块时调用 close。
 *   return { snapshot: () => capture.snapshot(context, 32 * 1024), close: capture.close }
 * }
 * ```
 */
export function startFeedbackLogCapture({ limits, capture }: FeedbackLimits) {
  const rows: RequestLog[] = []
  let totalBytes = 0
  const windowMs = capture.windowSeconds * 1000
  const maxLogBytes = Math.min(limits.maxFileBytes, capture.maxLogBytes)
  const trim = (now: number) => {
    let remove = 0
    while (rows[remove] && (rows[remove]!.timestamp < now - windowMs
      || rows.length - remove > capture.maxLogEntries * 5
      || totalBytes > maxLogBytes * 8)) {
      totalBytes -= rows[remove]!.bytes
      remove++
    }
    if (remove)
      rows.splice(0, remove)
  }

  const stop = core.logger.observe((record) => {
    // 只采用请求实际上下文，不采用日志调用方临时附加的标识。
    const { scopeId, userId, requestId, traceId, spanId } = core.context.get()
    if (!scopeId || !userId || !requestId || scopeId.length > 128 || userId.length > 128 || requestId.length > 128)
      return
    const timestamp = Date.now()
    const line = JSON.stringify({
      timestamp,
      level: record.level,
      requestId,
      traceId,
      spanId,
      message: core.sanitize.sanitizeText(record.message.slice(0, 4096)).slice(0, 2048),
    })
    const bytes = Buffer.byteLength(line) + 1
    rows.push({
      timestamp,
      scopeId,
      userId,
      requestId,
      line,
      bytes,
    })
    totalBytes += bytes
    trim(timestamp)
  })

  return {
    snapshot(context: FeedbackContext, remainingBytes: number): FeedbackAttachmentInput | undefined {
      trim(Date.now())
      const budget = Math.min(remainingBytes, maxLogBytes)
      const currentRequest = core.context.get().requestId
      const lines: string[] = []
      let bytes = 2
      for (let index = rows.length - 1; index >= 0 && lines.length < capture.maxLogEntries; index--) {
        const row = rows[index]!
        if (row.scopeId !== context.scopeId || row.userId !== context.userId || row.requestId === currentRequest)
          continue
        if (bytes + row.bytes > budget)
          break
        lines.push(row.line)
        bytes += row.bytes
      }
      if (!lines.length)
        return undefined
      return {
        name: 'server-logs.json',
        contentType: 'application/json',
        dataBase64: Buffer.from(`[${lines.reverse().join(',')}]`).toString('base64'),
      }
    },
    close() {
      stop()
      rows.length = 0
      totalBytes = 0
    },
  }
}
