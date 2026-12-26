/**
 * @h-ai/ai/client — 浏览器语音客户端入口。
 *
 * createAudioClient 连接统一 Audio WebSocket；HTTP 领域能力由 @h-ai/api-client 的 typed contract 提供。
 * @module index
 */
export type { AudioClientConfig, AudioClientOperations, AudioTicketRequest } from './ai-audio-client.js'

// 仅转发函数类型，保证下游导出命名空间成员时不引用构建产物中的私有分块。
export type { createAudioClient } from './ai-audio-client.js'

export type { AudioRecorder, AudioRecorderOptions } from './ai-audio-recorder.js'

export type { createAudioRecorder } from './ai-audio-recorder.js'

export type { AudioWavOptions } from './ai-audio-wav.js'
export type { blobToWav } from './ai-audio-wav.js'
export { ai } from './ai-client-main.js'
