import type { FeedbackAttachmentData, FeedbackAttachmentInput, FeedbackAttachmentKind, FeedbackCaptureInput, FeedbackStatus } from '@h-ai/api-contract/feedback'
import { uiM } from '../../../messages.js'

const statusLabels = {
  pending: 'feedback_pending',
  awaiting_user: 'feedback_awaiting_user',
  handled: 'feedback_handled',
} as const

/**
 * 按当前语言取得反馈处理状态的显示文本。
 * @example 模块内部上下文
 * ```ts
 * const status = statusLabel('awaiting_user')
 * ```
 */
export function statusLabel(status: FeedbackStatus) {
  return uiM(statusLabels[status])
}

/**
 * 将首帖草稿字段映射到服务端返回的附件分类。
 * @example 模块内部上下文
 * ```ts
 * const kind = captureFiles.browserLogs
 * ```
 */
export const captureFiles = {
  screenshot: 'screenshot',
  browserLogs: 'browser_logs',
  replay: 'replay',
  recording: 'recording',
} as const satisfies Partial<Record<keyof FeedbackCaptureInput, FeedbackAttachmentKind>>

/**
 * 可在浏览器选择并预览的首帖现场文件字段。
 * @example 模块内部上下文
 * ```ts
 * const activePreview: CaptureFile = 'screenshot'
 * ```
 */
export type CaptureFile = keyof typeof captureFiles

/**
 * 编码前保存在弹窗中的现场文件。includeServerLogs 只表示用户选取服务端日志。
 * @example 模块内部上下文
 * ```ts
 * function includeScreenshot(screenshot: File): FeedbackCaptureDraft {
 *   return { screenshot, includeServerLogs: false }
 * }
 * ```
 */
export type FeedbackCaptureDraft = Partial<Record<CaptureFile, File>> & { includeServerLogs?: boolean }

/**
 * 草稿中可能存在的文件字段，用于统一遍历预览和编码。
 * @example 模块内部上下文
 * ```ts
 * function chosenFiles(draft: FeedbackCaptureDraft) {
 *   return captureFileKeys.filter(key => draft[key] !== undefined)
 * }
 * ```
 */
export const captureFileKeys = Object.keys(captureFiles) as CaptureFile[]

/**
 * 计算已选本地现场文件的总字节数。空草稿为零，服务端日志由服务端另行计算。
 * @example 模块内部上下文
 * ```ts
 * function exceedsBudget(draft: FeedbackCaptureDraft, remainingBytes: number) {
 *   return captureSize(draft) > remainingBytes
 * }
 * ```
 */
export function captureSize(capture?: FeedbackCaptureDraft) {
  return captureFileKeys.reduce((sum, key) => sum + (capture?.[key]?.size ?? 0), 0)
}

/**
 * 按整 MiB、整 KiB 或原始字节显示文件大小。
 * @example 模块内部上下文
 * ```ts
 * const label = formatFeedbackBytes(2048) // 2 KiB
 * ```
 */
export function formatFeedbackBytes(bytes: number) {
  if (bytes % (1024 * 1024) === 0)
    return `${bytes / (1024 * 1024)} MiB`
  if (bytes % 1024 === 0)
    return `${bytes / 1024} KiB`
  return `${bytes} B`
}

/**
 * 用 Base64 编码本次选中的现场文件，并保留服务端日志选择。文件读取失败会拒绝 Promise。
 * @example 模块内部上下文
 * ```ts
 * async function encodeReplay(replay: File) {
 *   return encodeFeedbackCapture({ replay, includeServerLogs: false })
 * }
 * ```
 */
export async function encodeFeedbackCapture(capture: FeedbackCaptureDraft): Promise<FeedbackCaptureInput> {
  const encoded: FeedbackCaptureInput = { includeServerLogs: capture.includeServerLogs }
  await Promise.all(captureFileKeys.map(async (key) => {
    const file = capture[key]
    if (file)
      encoded[key] = await encodeFeedbackFile(file)
  }))
  return encoded
}

/**
 * 现场附件分类对应的翻译键。普通文件显示原文件名。
 * @example 模块内部上下文
 * ```ts
 * const replayLabel = uiM(captureLabels.replay)
 * ```
 */
export const captureLabels = {
  screenshot: 'feedback_capture_screenshot',
  browser_logs: 'feedback_capture_browser_logs',
  server_logs: 'feedback_capture_server_logs_label',
  replay: 'feedback_replay',
  recording: 'feedback_capture_recording',
} as const satisfies Record<Exclude<FeedbackAttachmentKind, 'file'>, string>

/**
 * 读取本次选择的文件并编码为 API 附件。无媒体类型时使用 application/octet-stream，读取失败会拒绝 Promise。
 * @example 模块内部上下文
 * ```ts
 * const note = new File(['ok'], 'note.txt', { type: 'text/plain' })
 * const attachment = await encodeFeedbackFile(note)
 * ```
 */
export async function encodeFeedbackFile(file: File): Promise<FeedbackAttachmentInput> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const chunks: string[] = []
  for (let start = 0; start < bytes.length; start += 32768)
    chunks.push(String.fromCharCode(...bytes.subarray(start, start + 32768)))
  return {
    name: file.name,
    contentType: file.type || 'application/octet-stream',
    dataBase64: btoa(chunks.join('')),
  }
}

/**
 * 判断附件媒体类型是否属于界面可用的图片预览格式。
 * @example 模块内部上下文
 * ```ts
 * const preview = isPreviewImage('image/png')
 * ```
 */
export function isPreviewImage(contentType: string) {
  return [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
  ].includes(contentType)
}

/**
 * 把服务端返回的 Base64 文件转回浏览器 File。下载时指定通用二进制类型，编码错误会抛出异常。
 * @example 模块内部上下文
 * ```ts
 * function prepareDownload(file: FeedbackAttachmentData) {
 *   return decodeFeedbackFile(file, true)
 * }
 * ```
 */
export function decodeFeedbackFile(file: FeedbackAttachmentData, download = false) {
  const bytes = Uint8Array.from(atob(file.dataBase64), character => character.charCodeAt(0))
  return new File([bytes], file.name, {
    type: download ? 'application/octet-stream' : file.contentType,
  })
}
