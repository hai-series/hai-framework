import type { FeedbackHttpOperations } from '@h-ai/api-contract/feedback'
import type { ErrorInfo, HaiResult } from '@h-ai/core'
import type { FeedbackConfig, FeedbackConfigInput } from './feedback-config.js'
import { core } from '@h-ai/core'

const FeedbackErrorInfo = {
  NOT_INITIALIZED: '010:503',
  INIT_IN_PROGRESS: '011:409',
  CONFIG_ERROR: '013:500',
  OPERATION_FAILED: '020:500',
  NOT_FOUND: '021:404',
  FORBIDDEN: '022:403',
  CONFLICT: '023:409',
  INVALID_INPUT: '025:400',
} satisfies ErrorInfo

/**
 * 反馈服务公开错误定义，调用方可按 code 识别失败原因。
 * @example
 * ```ts
 * import { type FeedbackContext, feedback, HaiFeedbackError } from '@h-ai/feedback'
 * async function reportUnavailable(id: string, context: FeedbackContext) {
 *   const result = await feedback.get(id, context)
 *   return !result.success && result.error.code === HaiFeedbackError.NOT_FOUND.code
 * }
 * ```
 */
export const HaiFeedbackError = core.error.buildHaiErrorsDef('feedback', FeedbackErrorInfo)

/**
 * 使用 RelDB 保存反馈、对话和私有附件的服务，关闭时等候进行中的操作。
 * @example
 * ```ts
 * import { type FeedbackFunctions, feedback } from '@h-ai/feedback'
 * // 已连接 RelDB 的宿主在启动时调用此函数，并登记返回的关闭方法。
 * async function startFeedback() {
 *   const service: FeedbackFunctions = feedback
 *   const ready = await service.init({ appId: 'orders' })
 *   if (!ready.success) return ready
 *   return { close: () => service.close() }
 * }
 * ```
 */
export interface FeedbackFunctions extends FeedbackHttpOperations {
  init: (config: FeedbackConfigInput) => Promise<HaiResult<void>>
  close: () => Promise<HaiResult<void>>
  readonly config: FeedbackConfig | null
}

export type {
  FeedbackAddMessageInput,
  FeedbackAttachment,
  FeedbackAttachmentData,
  FeedbackAttachmentInput,
  FeedbackAttachmentKind,
  FeedbackAttachmentQuery,
  FeedbackCaptureInput,
  FeedbackContext,
  FeedbackDetail,
  FeedbackLimits,
  FeedbackListInput,
  FeedbackMessage,
  FeedbackMessageQuery,
  FeedbackReport,
  FeedbackSetStatusInput,
  FeedbackStatus,
  FeedbackSubmitInput,
} from '@h-ai/api-contract/feedback'
