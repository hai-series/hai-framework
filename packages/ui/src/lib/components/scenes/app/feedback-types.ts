import type {
  FeedbackAddMessageInput,
  FeedbackAttachmentData,
  FeedbackAttachmentQuery,
  FeedbackDetail,
  FeedbackLimits,
  FeedbackListInput,
  FeedbackMessage,
  FeedbackMessageQuery,
  FeedbackReport,
  FeedbackSetStatusInput,
  FeedbackSubmitInput,
} from '@h-ai/api-contract/feedback'
import type { HaiResult, PaginatedResult } from '@h-ai/core'

/**
 * 反馈视图通过宿主已鉴权的操作查询和处理反馈，各调用返回 HaiResult。
 * @example
 * ```ts
 * import type { FeedbackViewActions } from '@h-ai/ui'
 * async function loadMyFirstPage(actions: FeedbackViewActions) {
 *   const result = await actions.list({ page: 1 })
 *   return result.success ? result.data.items : result.error
 * }
 * ```
 */
export interface FeedbackViewActions {
  getLimits?: FeedbackLimitsAction
  list: (query: FeedbackListInput) => Promise<HaiResult<PaginatedResult<FeedbackReport>>>
  get: (input: { id: string }) => Promise<HaiResult<FeedbackDetail>>
  listMessages: (query: FeedbackMessageQuery) => Promise<HaiResult<PaginatedResult<FeedbackMessage>>>
  addMessage: (input: FeedbackAddMessageInput) => Promise<HaiResult<FeedbackMessage>>
  getAttachment: (input: FeedbackAttachmentQuery) => Promise<HaiResult<FeedbackAttachmentData>>
  setStatus?: (input: FeedbackSetStatusInput) => Promise<HaiResult<FeedbackReport>>
}

/**
 * 验证并发送本次选中的正文与附件。成功时界面使用提交 ID，失败时显示返回的错误。
 * @example
 * ```ts
 * import type { FeedbackSubmitInput } from '@h-ai/api-contract/feedback'
 * import type { FeedbackSubmitAction } from '@h-ai/ui'
 * async function sendDraft(submit: FeedbackSubmitAction, draft: FeedbackSubmitInput) {
 *   const result = await submit(draft)
 *   return result.success ? draft.id : result.error
 * }
 * ```
 */
export type FeedbackSubmitAction = (input: FeedbackSubmitInput) => Promise<HaiResult<unknown>>

/**
 * 读取服务端生效的发送与采集上限。宿主认证、网络或服务失败时返回失败结果。
 * @example 模块内部上下文
 * ```ts
 * async function loadFileBudget(getLimits: FeedbackLimitsAction) {
 *   const result = await getLimits()
 *   return result.success ? result.data.limits.maxTotalFileBytes : result.error
 * }
 * ```
 */
export type FeedbackLimitsAction = () => Promise<HaiResult<FeedbackLimits>>
