/**
 * @h-ai/ai — Audio Provider: Qwen（阿里云百炼）实现
 *
 * 基于 DashScope Realtime WebSocket 协议实现实时语音识别与语音合成。
 * Provider 内部负责 Session、Buffer、Commit 等协议事件，公共 API 不暴露这些概念：
 * - ASR（`qwen3-asr-flash-realtime`）：完整音频用 Manual 模式，持续音频输入用 VAD 模式。
 * - TTS（`qwen3-tts-flash-realtime`）：完整文本用 Commit 模式，持续文本输入用 ServerCommit 模式。
 * @internal
 * @module audio/providers/ai-audio-provider-qwen
 */

import type { HaiResult } from '@h-ai/core'

import type { ResolvedAudioModel } from '../../ai-config.js'
import type { AudioFormat, AudioModelCapabilities, SynthesisResult, TranscriptionEvent, TranscriptionResult } from '../ai-audio-types.js'

import type {
  AudioProvider,
  AudioWsConnection,
  ProviderSynthesisRequest,
  ProviderSynthesisStreamRequest,
  ProviderTranscriptionRequest,
  ProviderTranscriptionStreamRequest,
  SynthesisOutputMeta,
} from './ai-audio-provider.js'
import { core } from '@h-ai/core'
import { nanoid } from 'nanoid'
import { aiM } from '../../ai-i18n.js'
import { HaiAIError } from '../../ai-types.js'
import { readAudioInput, receiveAudioWhileSending } from '../ai-audio-input.js'
import { audioError, combineSignal, concatChunks, errorMessage, fromBase64, openAudioWebSocket, toAudioErrorResult, toBase64 } from './ai-audio-provider.js'

const logger = core.logger.child({ module: 'ai', scope: 'audio-qwen' })

/** Qwen 实时平台能力：WebSocket 实时识别（含服务端 VAD）+ 实时合成（支持增量文本输入） */
const QWEN_CAPABILITIES: AudioModelCapabilities = {
  transcribe: {
    supported: true,
    realtimeAudioInput: true,
    speechBoundaryEvents: true,
    streamingTranscriptOutput: true,
  },
  synthesize: { supported: true, incrementalTextInput: true, streamingAudioOutput: true },
}

/** 我方音频格式 → Qwen input_audio_format / response_format */
const QWEN_FORMAT: Record<AudioFormat, string> = {
  pcm16: 'pcm',
  wav: 'wav',
  mp3: 'mp3',
  opus: 'opus',
}

/**
 * Qwen 服务端事件（仅取本模块关心的字段，字段名做防御性兼容）
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const event: QwenServerEvent = { type: 'conversation.item.input_audio_transcription.completed', transcript: '你好' }
 * const text = event.transcript ?? event.text ?? ''
 * ```
 */
interface QwenServerEvent {
  type?: string
  text?: string
  transcript?: string
  delta?: string
  audio?: string
  transcription?: { text?: string, transcript?: string }
}
/**
 * 创建 Qwen Audio Provider
 *
 * @internal
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function invoke(request: ProviderTranscriptionRequest) {
 *   const provider = createQwenAudioProvider()
 *   if (!provider.transcription) throw new Error('Audio operation is unavailable')
 *   const result = await provider.transcription.transcribe(request)
 *   if (!result.success) return result
 *   return result.data
 * }
 * ```
 */
export function createQwenAudioProvider(): AudioProvider {
  function connect(model: ResolvedAudioModel, signal?: AbortSignal): Promise<AudioWsConnection> {
    const url = `${model.baseUrl}?model=${encodeURIComponent(model.model)}`
    const headers: Record<string, string> = {}
    if (model.apiKey)
      headers.Authorization = `Bearer ${model.apiKey}`
    if (model.workspaceId)
      headers['X-DashScope-WorkSpace'] = model.workspaceId
    return openAudioWebSocket(url, headers, { signal, timeout: model.timeout })
  }

  function newEventId(): string {
    return `event_${nanoid()}`
  }

  async function transcribe(request: ProviderTranscriptionRequest): Promise<HaiResult<TranscriptionResult>> {
    const signal = combineSignal(request.signal, request.model.timeout)
    try {
      let finalText = ''
      for await (const event of transcribeStream({
        model: request.model,
        audio: request.audio,
        language: request.language,
        contextHints: request.contextHints,
        signal,
      })) {
        if (event.type === 'transcript' && event.final) {
          finalText = finalText
            ? `${finalText}${event.text}`
            : event.text
        }
      }
      return core.ok({ text: finalText })
    }
    catch (error) {
      logger.debug('Qwen transcribe failed', {
        error: errorMessage(error),
      })
      return toAudioErrorResult(error, signal)
    }
  }

  async function* transcribeStream(request: ProviderTranscriptionStreamRequest): AsyncIterable<TranscriptionEvent> {
    const { model, audio, language, signal } = request
    const isStreamInput = 'chunks' in audio
    const format = audio.format
    const sampleRate = audio.sampleRate

    const conn = await connect(model, signal)
    try {
      // 会话配置：持续音频输入用服务端 VAD 断句；完整音频用 Manual 模式（手动 commit）
      conn.send(JSON.stringify({
        event_id: newEventId(),
        type: 'session.update',
        session: {
          input_audio_format: QWEN_FORMAT[format],
          sample_rate: sampleRate ?? 16000,
          input_audio_transcription: language
            ? { language }
            : {},
          turn_detection: isStreamInput
            ? { type: 'server_vad' }
            : null,
        },
      }))

      // 音频发送：持续输入边到边送，完整音频一次送出后手动 commit
      const messages = receiveAudioWhileSending(conn, async (inputSignal) => {
        if ('chunks' in audio) {
          for await (const part of readAudioInput(audio.chunks, inputSignal)) {
            conn.send(JSON.stringify({
              event_id: newEventId(),
              type: 'input_audio_buffer.append',
              audio: toBase64(part),
            }))
          }
        }
        else {
          conn.send(JSON.stringify({
            event_id: newEventId(),
            type: 'input_audio_buffer.append',
            audio: toBase64(audio.data),
          }))
          conn.send(JSON.stringify({
            event_id: newEventId(),
            type: 'input_audio_buffer.commit',
          }))
        }
        conn.send(JSON.stringify({
          event_id: newEventId(),
          type: 'session.finish',
        }))
      })

      for await (const message of messages) {
        if (message.isBinary || !message.text)
          continue
        const event = parseEvent(message.text)
        switch (event.type) {
          case 'input_audio_buffer.speech_started':
            yield { type: 'speech_started' }
            break
          case 'input_audio_buffer.speech_stopped':
            yield { type: 'speech_stopped' }
            break
          case 'conversation.item.input_audio_transcription.text': {
            const text = event.text ?? event.transcript ?? event.transcription?.text ?? event.delta
            if (text)
              yield { type: 'transcript', text, final: false }
            break
          }
          case 'conversation.item.input_audio_transcription.completed': {
            const text = event.transcript ?? event.text ?? event.transcription?.transcript ?? event.transcription?.text
            if (text)
              yield { type: 'transcript', text, final: true }
            break
          }
          case 'session.finished':
            return
        }
      }
      throw audioError(HaiAIError.AUDIO_CONNECTION_FAILED, aiM('ai_audioIncompleteStream'))
    }
    finally {
      conn.close()
    }
  }

  async function synthesize(request: ProviderSynthesisRequest): Promise<HaiResult<SynthesisResult>> {
    const { format, sampleRate } = request
    const out = resolveSynthesisOutput({ format, sampleRate })
    const signal = combineSignal(request.signal, request.model.timeout)
    try {
      const chunks: Uint8Array[] = []
      for await (const audio of synthesizeStream({
        model: request.model,
        text: request.text,
        voice: request.voice,
        instruction: request.instruction,
        format: out.format,
        sampleRate,
        signal,
      }))
        chunks.push(audio)
      return core.ok({
        data: concatChunks(chunks),
        format: out.format,
        sampleRate: out.sampleRate,
        channels: out.channels,
      })
    }
    catch (error) {
      logger.debug('Qwen synthesize failed', {
        error: errorMessage(error),
      })
      return toAudioErrorResult(error, signal)
    }
  }

  async function* synthesizeStream(request: ProviderSynthesisStreamRequest): AsyncIterable<Uint8Array> {
    const { model, text, voice, instruction, format, sampleRate, signal } = request
    const isStreamInput = typeof text !== 'string'
    const outFormat = resolveSynthesisOutput({ format }).format

    const conn = await connect(model, signal)
    try {
      conn.send(JSON.stringify({
        event_id: newEventId(),
        type: 'session.update',
        session: {
          voice: voice ?? 'Cherry',
          // 持续文本输入用 ServerCommit（服务端智能分段，低时延）；完整文本用 Commit
          mode: isStreamInput ? 'server_commit' : 'commit',
          response_format: QWEN_FORMAT[outFormat],
          sample_rate: sampleRate ?? 24000,
          ...(instruction
            ? { instructions: instruction }
            : {}),
        },
      }))

      const messages = receiveAudioWhileSending(conn, async (inputSignal) => {
        if (typeof text === 'string') {
          conn.send(JSON.stringify({
            event_id: newEventId(),
            type: 'input_text_buffer.append',
            text,
          }))
          conn.send(JSON.stringify({
            event_id: newEventId(),
            type: 'input_text_buffer.commit',
          }))
        }
        else {
          for await (const part of readAudioInput(text, inputSignal)) {
            conn.send(JSON.stringify({
              event_id: newEventId(),
              type: 'input_text_buffer.append',
              text: part,
            }))
          }
        }
        conn.send(JSON.stringify({
          event_id: newEventId(),
          type: 'session.finish',
        }))
      })

      for await (const message of messages) {
        if (message.isBinary || !message.text)
          continue
        const event = parseEvent(message.text)
        if (event.type === 'response.audio.delta') {
          const base64 = event.audio ?? event.delta
          if (base64)
            yield fromBase64(base64)
        }
        else if (event.type === 'session.finished') {
          return
        }
      }
      throw audioError(HaiAIError.AUDIO_CONNECTION_FAILED, aiM('ai_audioIncompleteStream'))
    }
    finally {
      conn.close()
    }
  }

  return {
    transcription: { transcribe, transcribeStream },
    synthesis: { synthesize, synthesizeStream, resolveSynthesisOutput },
    getCapabilities: () => QWEN_CAPABILITIES,
  }
}

/** Qwen 未指定格式时默认 pcm16；pcm16 时补默认采样率 24000。 */
function resolveSynthesisOutput(request: { format?: AudioFormat, sampleRate?: number }): SynthesisOutputMeta {
  const format: AudioFormat = request.format ?? 'pcm16'
  return {
    format,
    sampleRate: format === 'pcm16'
      ? (request.sampleRate ?? 24000)
      : undefined,
    channels: 1,
  }
}

/** 解析服务端 JSON 事件（解析失败返回空对象，交由调用方忽略） */
function parseEvent(text: string): QwenServerEvent {
  let event: QwenServerEvent | null
  try {
    event = JSON.parse(text) as QwenServerEvent | null
  }
  catch {
    return {}
  }
  if (event?.type === 'error')
    throw audioError(HaiAIError.AUDIO_UPSTREAM_ERROR, aiM('ai_audioProviderRejected'))
  return event ?? {}
}
