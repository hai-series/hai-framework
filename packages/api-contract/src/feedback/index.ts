import type { FeedbackContract } from './feedback-contract.js'
import type { FeedbackAddMessageInputSchema, FeedbackLimits, FeedbackSubmitInputSchema } from './feedback-schemas.js'
import { feedbackRequestBytes, feedbackTransportRoutes } from './feedback-budget.js'
import { feedbackContract } from './feedback-contract.js'
import { createFeedbackWriteSchemas } from './feedback-schemas.js'

export { feedbackLimits } from './feedback-budget.js'
export type { FeedbackContract } from './feedback-contract.js'
export {
  FeedbackAddMessageInputSchema,
  FeedbackAttachmentDataSchema,
  FeedbackAttachmentInputSchema,
  FeedbackAttachmentKindSchema,
  FeedbackAttachmentQuerySchema,
  FeedbackAttachmentSchema,
  FeedbackCaptureInputSchema,
  FeedbackDetailSchema,
  FeedbackIdInputSchema,
  FeedbackLimitsSchema,
  FeedbackListInputSchema,
  FeedbackMessageKindSchema,
  FeedbackMessageQuerySchema,
  FeedbackMessageSchema,
  FeedbackReportSchema,
  FeedbackSetStatusInputSchema,
  FeedbackStatusSchema,
  FeedbackSubmissionLimitsSchema,
  FeedbackSubmitInputSchema,
} from './feedback-schemas.js'
export type {
  FeedbackAddMessageInput,
  FeedbackAttachment,
  FeedbackAttachmentData,
  FeedbackAttachmentInput,
  FeedbackAttachmentKind,
  FeedbackAttachmentQuery,
  FeedbackCaptureInput,
  FeedbackDetail,
  FeedbackLimits,
  FeedbackListInput,
  FeedbackMessage,
  FeedbackMessageQuery,
  FeedbackReport,
  FeedbackSetStatusInput,
  FeedbackStatus,
  FeedbackSubmitInput,
} from './feedback-schemas.js'

/**
 * 反馈子路径为客户端提供路由和文件传输预算，也供服务端创建部署限额校验器。
 * @example
 * ```ts
 * import { apiContract } from '@h-ai/api-contract/feedback'
 * const submit = apiContract.feedback.reports.submit
 * const routePlaintextBytes = apiContract.feedbackTransportRoutes('/api')
 * ```
 */
export const apiContract: {
  feedback: FeedbackContract
  feedbackTransportRoutes: (apiPrefix?: string, maxTotalFileBytes?: number) => Record<string, number>
  feedbackRequestBytes: (maxTotalFileBytes: number) => number
  createFeedbackWriteSchemas: (settings: FeedbackLimits) => {
    submit: typeof FeedbackSubmitInputSchema
    addMessage: typeof FeedbackAddMessageInputSchema
  }
} = {
  feedback: feedbackContract,
  feedbackTransportRoutes,
  feedbackRequestBytes,
  createFeedbackWriteSchemas,
}

export type { FeedbackContext, FeedbackHttpOperations } from './feedback-types.js'
