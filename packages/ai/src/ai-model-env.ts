/**
 * 仅服务端使用进程环境作为回退。每次调用读取当前值，配置条目和显式继承始终优先。
 * @module ai-model-env
 */
import type { AudioProviderName, ImageProviderName } from './ai-config.js'
import process from 'node:process'
import { resolveAudioModelWithDefaults, resolveImageModelWithDefaults, resolveModelEntryWithDefaults } from './ai-config.js'

/** 读取指定平台的 API Key 环境变量（凭据未在配置中提供时的回退） */
function audioProviderEnvApiKey(provider: AudioProviderName): string | undefined {
  switch (provider) {
    case 'openai':
      return (process.env.HAI_AI_AUDIO_OPENAI_APIKEY?.trim() || process.env.OPENAI_API_KEY)
    case 'mimo':
      return (process.env.HAI_AI_AUDIO_MIMO_APIKEY?.trim() || process.env.MIMO_API_KEY)
    case 'qwen':
      return (process.env.HAI_AI_AUDIO_QWEN_APIKEY?.trim() || process.env.DASHSCOPE_API_KEY)
    case 'doubao':
      return (process.env.HAI_AI_AUDIO_DOUBAO_APIKEY?.trim() || process.env.VOLC_API_KEY)
    case 'whisper':
      return process.env.HAI_AI_AUDIO_WHISPER_APIKEY
    case 'indextts':
      return process.env.HAI_AI_AUDIO_INDEXTTS_APIKEY
  }
}

function imageProviderEnvApiKey(provider: ImageProviderName): string | undefined {
  switch (provider) {
    case 'openai':
      return (process.env.HAI_AI_IMAGE_OPENAI_APIKEY?.trim() || process.env.OPENAI_API_KEY)
    case 'google':
      return (process.env.HAI_AI_IMAGE_GOOGLE_APIKEY?.trim() || process.env.GEMINI_API_KEY)
    case 'qwen':
      return (process.env.HAI_AI_IMAGE_QWEN_APIKEY?.trim() || process.env.DASHSCOPE_API_KEY)
    case 'seedream':
      return (process.env.HAI_AI_IMAGE_SEEDREAM_APIKEY?.trim() || process.env.ARK_API_KEY) ?? process.env.VOLC_API_KEY
    case 'pollinations':
      return (process.env.HAI_AI_IMAGE_POLLINATIONS_APIKEY?.trim() || process.env.POLLINATIONS_API_KEY)
  }
}

/**
 * 使用服务端配置解析 LLM 模型。
 * @internal
 * @example
 * ```ts
 * import { ai, LLMConfigSchema } from '@h-ai/ai'
 * const model = ai.resolveModelEntry(LLMConfigSchema.parse({}), 'chat')
 * ```
 */
export const resolveModelEntry: typeof import('./ai-config.js').resolveModelEntry = (...args) => resolveModelEntryWithDefaults({
  apiKey: process.env.HAI_AI_LLM_APIKEY?.trim() || process.env.OPENAI_API_KEY,
  baseUrl: process.env.HAI_AI_LLM_BASEURL?.trim() || process.env.OPENAI_BASE_URL,
}, ...args)

/**
 * 使用服务端配置解析语音模型。
 * @internal
 * @example
 * ```ts
 * import { ai, AudioConfigSchema } from '@h-ai/ai'
 * const config = AudioConfigSchema.parse({ models: [{ id: 'asr', provider: 'openai', model: 'whisper-1', operations: ['transcribe'] }], transcribeModel: 'asr' })
 * const model = ai.resolveAudioModel(config, 'transcribe')
 * ```
 */
export const resolveAudioModel: typeof import('./ai-config.js').resolveAudioModel = (...args) => resolveAudioModelWithDefaults({
  apiKey: audioProviderEnvApiKey,
  appKey: process.env.VOLC_APP_KEY,
  accessKey: process.env.VOLC_ACCESS_KEY,
}, ...args)

/**
 * 使用服务端配置解析文生图模型。
 * @internal
 * @example
 * ```ts
 * import { ai, ImageConfigSchema } from '@h-ai/ai'
 * const config = ImageConfigSchema.parse({ models: [{ id: 'image', provider: 'openai', model: 'gpt-image-1' }], generateModel: 'image' })
 * const model = ai.resolveImageModel(config)
 * ```
 */
export const resolveImageModel: typeof import('./ai-config.js').resolveImageModel = (...args) => resolveImageModelWithDefaults(imageProviderEnvApiKey, ...args)
