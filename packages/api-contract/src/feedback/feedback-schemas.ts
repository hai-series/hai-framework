import { z } from 'zod'
import { feedbackLimits } from './feedback-budget.js'

const maxSubmission = {
  maxBodyLength: 20_000,
  maxFiles: 20,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalFileBytes: 24 * 1024 * 1024,
}
const maxCapture = {
  windowSeconds: 1800,
  maxLogEntries: 5000,
  maxLogBytes: 2 * 1024 * 1024,
  maxReplayBytes: 8 * 1024 * 1024,
  maxReplayEvents: 10_000,
  maxRecordingSeconds: 300,
}

/**
 * 校验每次发送的正文与附件限额。文件大小按原始字节计算，省略字段使用默认值。
 * @example
 * ```ts
 * import { FeedbackSubmissionLimitsSchema } from '@h-ai/api-contract/feedback'
 * const limits = FeedbackSubmissionLimitsSchema.parse({ maxFiles: 2 })
 * ```
 */
export const FeedbackSubmissionLimitsSchema = z.strictObject({
  maxBodyLength: z.int().min(1).max(maxSubmission.maxBodyLength).default(feedbackLimits.maxBodyLength).describe('每次发送正文的 UTF-16 代码单元上限'),
  maxFiles: z.int().min(1).max(maxSubmission.maxFiles).default(feedbackLimits.maxFiles).describe('每次发送时手动附件的数量上限'),
  maxFileBytes: z.int().min(1).max(maxSubmission.maxFileBytes).default(feedbackLimits.maxFileBytes).describe('单个文件原始字节的上限'),
  maxTotalFileBytes: z.int().min(1).max(maxSubmission.maxTotalFileBytes).default(feedbackLimits.maxTotalFileBytes).describe('单次发送的手动附件与首帖现场合计原始字节上限'),
}).refine(value => value.maxFileBytes <= value.maxTotalFileBytes, {
  path: ['maxTotalFileBytes'],
})

const FeedbackCaptureLimitsSchema = z.strictObject({
  windowSeconds: z.int().min(1).max(maxCapture.windowSeconds).default(feedbackLimits.captureWindowMs / 1000).describe('日志与操作回放的回看秒数'),
  maxLogEntries: z.int().min(1).max(maxCapture.maxLogEntries).default(feedbackLimits.maxLogEntries).describe('每份浏览器或服务端日志的条数上限'),
  maxLogBytes: z.int().min(1).max(maxCapture.maxLogBytes).default(feedbackLimits.maxLogBytes).describe('每份日志的字节上限'),
  maxReplayBytes: z.int().min(1).max(maxCapture.maxReplayBytes).default(feedbackLimits.maxReplayBytes).describe('页面回放文件的字节上限'),
  maxReplayEvents: z.int().min(1).max(maxCapture.maxReplayEvents).default(feedbackLimits.maxReplayEvents).describe('单份页面回放的事件数量上限'),
  maxRecordingSeconds: z.int().min(1).max(maxCapture.maxRecordingSeconds).default(feedbackLimits.maxRecordingSeconds).describe('浏览器录屏的最长秒数'),
})

/**
 * 服务端和界面共用的发送及首帖采集配置。空配置展开为默认值。
 * @example
 * ```ts
 * import { FeedbackLimitsSchema } from '@h-ai/api-contract/feedback'
 * const settings = FeedbackLimitsSchema.parse({ capture: { windowSeconds: 120 } })
 * ```
 */
export const FeedbackLimitsSchema = z.strictObject({
  limits: FeedbackSubmissionLimitsSchema.prefault({}).describe('首帖、回复和补充请求的发送上限'),
  capture: FeedbackCaptureLimitsSchema.prefault({}).describe('首帖现场的采集上限'),
})

/**
 * 校验后已填充默认值的发送和采集设置。
 * @example
 * ```ts
 * import { type FeedbackLimits, FeedbackLimitsSchema } from '@h-ai/api-contract/feedback'
 * const settings: FeedbackLimits = FeedbackLimitsSchema.parse({ limits: { maxFiles: 3 } })
 * ```
 */
export type FeedbackLimits = z.output<typeof FeedbackLimitsSchema>

const id = z.uuid().transform(value => value.toLowerCase())
function bodySchema(maxLength: number) {
  return z.string().max(maxLength).trim().refine(value => !value.includes('\0'))
}
const body = bodySchema(maxSubmission.maxBodyLength)
const identity = z.string().min(1).max(128)
const timestamps = z.number().int().nonnegative().safe()
// URL 查询参数允许十进制字符串，拒绝布尔值、空串和非安全整数。
const queryTime = z.union([
  timestamps,
  z.string().regex(/^\d+$/),
]).pipe(z.coerce.number<number | string>().int().nonnegative().safe())
const page = {
  page: z.coerce.number<number | string>().int().min(1).max(1_000_000).optional(),
  pageSize: z.coerce.number<number | string>().int().min(1).max(20).optional(),
}
const maxBase64Length = 4 * Math.ceil(maxSubmission.maxFileBytes / 3)
const fileName = z.string().trim().min(1).max(255).refine(value =>
  ![...value].some(character => character.charCodeAt(0) < 32 || character === '/' || character === '\\'),
)
const mediaType = z.string().min(1).max(128).regex(/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/)

/**
 * 校验反馈列表和详情使用的状态，包括等待用户补充。
 * @example
 * ```ts
 * import { FeedbackStatusSchema } from '@h-ai/api-contract/feedback'
 * const status = FeedbackStatusSchema.parse('awaiting_user')
 * ```
 */
export const FeedbackStatusSchema = z.enum(['pending', 'awaiting_user', 'handled'])

/**
 * 区分普通回复与处理人员发起的补充请求。
 * @example
 * ```ts
 * import { FeedbackMessageKindSchema } from '@h-ai/api-contract/feedback'
 * const kind = FeedbackMessageKindSchema.parse('request_info')
 * ```
 */
export const FeedbackMessageKindSchema = z.enum(['reply', 'request_info'])

/**
 * 区分手动文件与截图、日志、回放和录屏等现场材料。
 * @example
 * ```ts
 * import { FeedbackAttachmentKindSchema } from '@h-ai/api-contract/feedback'
 * const kind = FeedbackAttachmentKindSchema.parse('screenshot')
 * ```
 */
export const FeedbackAttachmentKindSchema = z.enum([
  'file',
  'screenshot',
  'browser_logs',
  'server_logs',
  'replay',
  'recording',
])

/**
 * 校验文件名称、媒体类型和 Base64 内容。部署端继续校验实际字节预算。
 * @example
 * ```ts
 * import { FeedbackAttachmentInputSchema } from '@h-ai/api-contract/feedback'
 * const file = FeedbackAttachmentInputSchema.parse({ name: 'note.txt', contentType: 'text/plain', dataBase64: 'b2s=' })
 * ```
 */
export const FeedbackAttachmentInputSchema = z.strictObject({
  name: fileName,
  contentType: mediaType,
  dataBase64: z.base64().min(4).max(maxBase64Length),
})

function decodedBytes({ dataBase64 }: FeedbackAttachmentInput) {
  const padding = dataBase64.endsWith('==')
    ? 2
    : Number(dataBase64.endsWith('='))
  return dataBase64.length / 4 * 3 - padding
}

function captureFile(types: string[], maxBytes: number) {
  return FeedbackAttachmentInputSchema.refine(file => types.includes(file.contentType) && decodedBytes(file) <= maxBytes)
}

function captureSchema({ limits, capture }: FeedbackLimits) {
  return z.strictObject({
    screenshot: captureFile(['image/png', 'image/jpeg', 'image/webp'], limits.maxFileBytes).optional(),
    browserLogs: captureFile(['application/json'], Math.min(limits.maxFileBytes, capture.maxLogBytes)).optional(),
    replay: captureFile(['application/json'], Math.min(limits.maxFileBytes, capture.maxReplayBytes)).optional(),
    recording: captureFile(['video/webm', 'video/mp4'], limits.maxFileBytes).optional(),
    includeServerLogs: z.boolean().optional(),
  })
}

function validateContent(value: { body: string, attachments?: FeedbackAttachmentInput[], capture?: FeedbackCaptureInput }, context: z.RefinementCtx, limits: FeedbackLimits['limits']) {
  const { screenshot, browserLogs, replay, recording, includeServerLogs } = value.capture ?? {}
  const captures = [
    screenshot,
    browserLogs,
    replay,
    recording,
  ].filter(file => file !== undefined)
  if (!value.body && !value.attachments?.length && !captures.length && !includeServerLogs) {
    context.addIssue({
      code: 'custom',
      path: ['body'],
      message: 'Text or an attachment is required.',
    })
  }

  let totalBytes = captures.reduce((total, file) => total + decodedBytes(file), 0)
  for (const [index, file] of (value.attachments ?? []).entries()) {
    const bytes = decodedBytes(file)
    if (bytes > limits.maxFileBytes) {
      context.addIssue({
        code: 'custom',
        path: ['attachments', index, 'dataBase64'],
        message: 'Attachment exceeds the per-file limit.',
      })
    }
    totalBytes += bytes
  }
  if (totalBytes > limits.maxTotalFileBytes) {
    context.addIssue({
      code: 'custom',
      path: ['attachments'],
      message: 'Attachments exceed the combined size limit.',
    })
  }
}

const wireLimits: FeedbackLimits = { limits: maxSubmission, capture: maxCapture }

/**
 * 校验首帖现场材料。服务端日志由服务端按可信身份读取，客户端仅传选择标记。
 * @example
 * ```ts
 * import { FeedbackCaptureInputSchema } from '@h-ai/api-contract/feedback'
 * const capture = FeedbackCaptureInputSchema.parse({ includeServerLogs: true })
 * ```
 */
export const FeedbackCaptureInputSchema = captureSchema(wireLimits)

/**
 * 根据实际部署限额验证首帖和消息。HTTP 契约使用可配置范围的最大值。
 * @example
 * ```ts
 * import { apiContract, FeedbackLimitsSchema } from '@h-ai/api-contract/feedback'
 * const schemas = apiContract.createFeedbackWriteSchemas(FeedbackLimitsSchema.parse({ limits: { maxFiles: 2 } }))
 * ```
 */
export function createFeedbackWriteSchemas(settings: FeedbackLimits) {
  const { limits } = settings
  const messageContent = {
    body: bodySchema(limits.maxBodyLength),
    attachments: z.array(FeedbackAttachmentInputSchema).max(limits.maxFiles).optional(),
  }
  return {
    submit: z.strictObject({
      id,
      ...messageContent,
      capture: captureSchema(settings).optional(),
    }).superRefine((value, context) => validateContent(value, context, limits)),
    addMessage: z.strictObject({
      id,
      messageId: id,
      kind: FeedbackMessageKindSchema,
      ...messageContent,
    }).superRefine((value, context) => validateContent(value, context, limits)),
  }
}

/**
 * 校验反馈详情请求中的 UUID，并将其转为小写。
 * @example
 * ```ts
 * import { FeedbackIdInputSchema } from '@h-ai/api-contract/feedback'
 * const query = FeedbackIdInputSchema.parse({ id: '00000000-0000-4000-8000-000000000001' })
 * ```
 */
export const FeedbackIdInputSchema = z.strictObject({ id })

/**
 * 校验列表的状态筛选和分页参数，接受 HTTP 查询字符串中的数字。
 * @example
 * ```ts
 * import { FeedbackListInputSchema } from '@h-ai/api-contract/feedback'
 * const query = FeedbackListInputSchema.parse({ page: '2', pageSize: '10', status: 'pending' })
 * ```
 */
export const FeedbackListInputSchema = z.strictObject({
  ...page,
  status: FeedbackStatusSchema.optional(),
  search: z.string().trim().max(256).optional().describe('首帖正文包含的关键词，忽略首尾空格'),
  startTime: queryTime.optional().describe('首帖提交时间下限，含该 Unix 毫秒'),
  endTime: queryTime.optional().describe('首帖提交时间上限，不含该 Unix 毫秒'),
}).refine(input => input.startTime === undefined || input.endTime === undefined || input.startTime < input.endTime, {
  path: ['endTime'],
})
const wireWrites = createFeedbackWriteSchemas(wireLimits)

/**
 * 校验首帖的重试标识与正文字段。正文、附件或所选现场内容至少提供一项。
 * @example
 * ```ts
 * import { FeedbackSubmitInputSchema } from '@h-ai/api-contract/feedback'
 * const input = FeedbackSubmitInputSchema.parse({ id: '00000000-0000-4000-8000-000000000001', body: '导出报表时页面没有响应' })
 * ```
 */
export const FeedbackSubmitInputSchema = wireWrites.submit

/**
 * 校验指定反馈下的会话分页请求。
 * @example
 * ```ts
 * import { FeedbackMessageQuerySchema } from '@h-ai/api-contract/feedback'
 * const query = FeedbackMessageQuerySchema.parse({ id: '00000000-0000-4000-8000-000000000001', page: '1' })
 * ```
 */
export const FeedbackMessageQuerySchema = z.strictObject({ id, ...page })

/**
 * 校验回复或补充请求，其中 messageId 供同一次发送重试时复用。
 * @example
 * ```ts
 * import { FeedbackAddMessageInputSchema } from '@h-ai/api-contract/feedback'
 * const input = FeedbackAddMessageInputSchema.parse({ id: '00000000-0000-4000-8000-000000000001', messageId: '00000000-0000-4000-8000-000000000002', kind: 'reply', body: '问题已复现' })
 * ```
 */
export const FeedbackAddMessageInputSchema = wireWrites.addMessage

/**
 * 校验处理人员的状态更新输入，可标记已处理或重新设为待处理。
 * @example
 * ```ts
 * import { FeedbackSetStatusInputSchema } from '@h-ai/api-contract/feedback'
 * const input = FeedbackSetStatusInputSchema.parse({ id: '00000000-0000-4000-8000-000000000001', status: 'handled' })
 * ```
 */
export const FeedbackSetStatusInputSchema = z.strictObject({
  id,
  status: z.enum(['pending', 'handled']),
})

/**
 * 校验同时包含反馈 ID 和附件 ID 的读取请求。
 * @example
 * ```ts
 * import { FeedbackAttachmentQuerySchema } from '@h-ai/api-contract/feedback'
 * const query = FeedbackAttachmentQuerySchema.parse({ id: '00000000-0000-4000-8000-000000000001', attachmentId: '00000000-0000-4000-8000-000000000002' })
 * ```
 */
export const FeedbackAttachmentQuerySchema = z.strictObject({ id, attachmentId: id })

/**
 * 校验反馈首帖、所属应用和身份、处理状态及毫秒时间戳。
 * @example
 * ```ts
 * import { FeedbackReportSchema } from '@h-ai/api-contract/feedback'
 * const report = FeedbackReportSchema.parse({
 *   id: '00000000-0000-4000-8000-000000000001',
 *   appId: 'orders',
 *   scopeId: 'shop-1',
 *   userId: 'user-1',
 *   body: '导出报表时页面没有响应',
 *   status: 'pending',
 *   createdAt: 1_800_000_000_000,
 *   updatedAt: 1_800_000_000_000,
 * })
 * ```
 */
export const FeedbackReportSchema = z.strictObject({
  id,
  appId: identity,
  scopeId: identity,
  userId: identity,
  body,
  status: FeedbackStatusSchema,
  createdAt: timestamps,
  updatedAt: timestamps,
})

/**
 * 校验不含文件内容的附件元数据，size 为原始字节数。
 * @example
 * ```ts
 * import { FeedbackAttachmentSchema } from '@h-ai/api-contract/feedback'
 * const attachment = FeedbackAttachmentSchema.parse({ id: '00000000-0000-4000-8000-000000000002', kind: 'file', name: 'note.txt', contentType: 'text/plain', size: 2 })
 * ```
 */
export const FeedbackAttachmentSchema = z.strictObject({
  id,
  kind: FeedbackAttachmentKindSchema,
  name: fileName,
  contentType: mediaType,
  size: z.number().int().min(1).max(maxSubmission.maxFileBytes),
})

/**
 * 校验授权读取成功后返回的文件名称、媒体类型与 Base64 内容。
 * @example
 * ```ts
 * import { FeedbackAttachmentDataSchema } from '@h-ai/api-contract/feedback'
 * const file = FeedbackAttachmentDataSchema.parse({ name: 'note.txt', contentType: 'text/plain', dataBase64: 'b2s=' })
 * ```
 */
export const FeedbackAttachmentDataSchema = FeedbackAttachmentInputSchema

/**
 * 校验详情响应中的反馈首帖与首帖附件清单。
 * @example
 * ```ts
 * import { type FeedbackReport, FeedbackDetailSchema } from '@h-ai/api-contract/feedback'
 * function parseDetailWithoutFiles(report: FeedbackReport) {
 *   return FeedbackDetailSchema.parse({ report, attachments: [] })
 * }
 * ```
 */
export const FeedbackDetailSchema = z.strictObject({
  report: FeedbackReportSchema,
  attachments: z.array(FeedbackAttachmentSchema),
})

/**
 * 校验返回的会话消息、作者角色、创建时间及附件元数据。
 * @example
 * ```ts
 * import { FeedbackMessageSchema } from '@h-ai/api-contract/feedback'
 * const message = FeedbackMessageSchema.parse({
 *   id: '00000000-0000-4000-8000-000000000002',
 *   reportId: '00000000-0000-4000-8000-000000000001',
 *   authorId: 'staff-1',
 *   authorRole: 'staff',
 *   kind: 'reply',
 *   body: '问题已复现',
 *   createdAt: 1_800_000_000_100,
 *   attachments: [],
 * })
 * ```
 */
export const FeedbackMessageSchema = z.strictObject({
  id,
  reportId: id,
  authorId: identity,
  authorRole: z.enum(['author', 'staff']),
  kind: FeedbackMessageKindSchema,
  body,
  createdAt: timestamps,
  attachments: z.array(FeedbackAttachmentSchema),
})

/**
 * 首帖在提交、等待补充和处理完成阶段使用的状态。
 * @example
 * ```ts
 * import type { FeedbackStatus } from '@h-ai/api-contract/feedback'
 * const needsReply: FeedbackStatus = 'awaiting_user'
 * ```
 */
export type FeedbackStatus = z.infer<typeof FeedbackStatusSchema>

/**
 * 用户发送的附件，正文为 Base64 编码的原始文件。
 * @example
 * ```ts
 * import type { FeedbackAttachmentInput } from '@h-ai/api-contract/feedback'
 * const note: FeedbackAttachmentInput = { name: 'note.txt', contentType: 'text/plain', dataBase64: 'b2s=' }
 * ```
 */
export type FeedbackAttachmentInput = z.infer<typeof FeedbackAttachmentInputSchema>

/**
 * 附件在详情中的来源分类。
 * @example
 * ```ts
 * import type { FeedbackAttachmentKind } from '@h-ai/api-contract/feedback'
 * const screenshot: FeedbackAttachmentKind = 'screenshot'
 * ```
 */
export type FeedbackAttachmentKind = z.infer<typeof FeedbackAttachmentKindSchema>

/**
 * 随首帖主动提交的现场材料和服务端日志选择。
 * @example
 * ```ts
 * import type { FeedbackCaptureInput } from '@h-ai/api-contract/feedback'
 * const capture: FeedbackCaptureInput = { includeServerLogs: true }
 * ```
 */
export type FeedbackCaptureInput = z.infer<typeof FeedbackCaptureInputSchema>

/**
 * 客户端发送首帖时使用的正文、附件、现场材料和重试标识。
 * @example
 * ```ts
 * import type { FeedbackSubmitInput } from '@h-ai/api-contract/feedback'
 * const draft: FeedbackSubmitInput = { id: '00000000-0000-4000-8000-000000000001', body: '导出报表时页面没有响应' }
 * ```
 */
export type FeedbackSubmitInput = z.infer<typeof FeedbackSubmitInputSchema>

/**
 * 状态筛选及从第 1 页起计的分页输入。
 * @example
 * ```ts
 * import type { FeedbackListInput } from '@h-ai/api-contract/feedback'
 * const pending: FeedbackListInput = { status: 'pending', page: 1, pageSize: 10 }
 * ```
 */
export type FeedbackListInput = z.infer<typeof FeedbackListInputSchema>

/**
 * 分页读取指定反馈的会话消息。
 * @example
 * ```ts
 * import type { FeedbackMessageQuery } from '@h-ai/api-contract/feedback'
 * const query: FeedbackMessageQuery = { id: '00000000-0000-4000-8000-000000000001', page: 1 }
 * ```
 */
export type FeedbackMessageQuery = z.infer<typeof FeedbackMessageQuerySchema>

/**
 * 为已有反馈发送回复或补充请求的输入。
 * @example
 * ```ts
 * import type { FeedbackAddMessageInput } from '@h-ai/api-contract/feedback'
 * const reply: FeedbackAddMessageInput = { id: '00000000-0000-4000-8000-000000000001', messageId: '00000000-0000-4000-8000-000000000002', kind: 'reply', body: '问题已复现' }
 * ```
 */
export type FeedbackAddMessageInput = z.infer<typeof FeedbackAddMessageInputSchema>

/**
 * 处理人员提交的显式状态更新。
 * @example
 * ```ts
 * import type { FeedbackSetStatusInput } from '@h-ai/api-contract/feedback'
 * const update: FeedbackSetStatusInput = { id: '00000000-0000-4000-8000-000000000001', status: 'handled' }
 * ```
 */
export type FeedbackSetStatusInput = z.infer<typeof FeedbackSetStatusInputSchema>

/**
 * 用反馈 ID 和附件 ID 定位一份文件。
 * @example
 * ```ts
 * import type { FeedbackAttachmentQuery } from '@h-ai/api-contract/feedback'
 * const query: FeedbackAttachmentQuery = { id: '00000000-0000-4000-8000-000000000001', attachmentId: '00000000-0000-4000-8000-000000000002' }
 * ```
 */
export type FeedbackAttachmentQuery = z.infer<typeof FeedbackAttachmentQuerySchema>

/**
 * 反馈首帖记录，updatedAt 为最近活动的毫秒时间戳。
 * @example
 * ```ts
 * import type { FeedbackReport } from '@h-ai/api-contract/feedback'
 * function latestActivity(report: FeedbackReport) { return new Date(report.updatedAt) }
 * ```
 */
export type FeedbackReport = z.infer<typeof FeedbackReportSchema>

/**
 * 用于附件列表的元数据，size 为原始字节数。
 * @example
 * ```ts
 * import type { FeedbackAttachment } from '@h-ai/api-contract/feedback'
 * function fileLabel(file: FeedbackAttachment) { return file.name + ' (' + file.size + ' B)' }
 * ```
 */
export type FeedbackAttachment = z.infer<typeof FeedbackAttachmentSchema>

/**
 * 授权附件读取返回的文件内容及媒体类型。
 * @example
 * ```ts
 * import type { FeedbackAttachmentData } from '@h-ai/api-contract/feedback'
 * function decodedSize(file: FeedbackAttachmentData) { return atob(file.dataBase64).length }
 * ```
 */
export type FeedbackAttachmentData = z.infer<typeof FeedbackAttachmentDataSchema>

/**
 * 反馈首帖及其原始附件清单。
 * @example
 * ```ts
 * import type { FeedbackDetail } from '@h-ai/api-contract/feedback'
 * function countFirstPostFiles(detail: FeedbackDetail) { return detail.attachments.length }
 * ```
 */
export type FeedbackDetail = z.infer<typeof FeedbackDetailSchema>

/**
 * 会话中的普通回复或补充请求，附发送方角色与附件元数据。
 * @example
 * ```ts
 * import type { FeedbackMessage } from '@h-ai/api-contract/feedback'
 * function isStaffRequest(message: FeedbackMessage) { return message.authorRole === 'staff' && message.kind === 'request_info' }
 * ```
 */
export type FeedbackMessage = z.infer<typeof FeedbackMessageSchema>
