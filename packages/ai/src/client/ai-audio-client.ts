/**
 * @h-ai/ai/client — 浏览器语音客户端
 *
 * 通过统一 WebSocket 连接 `@h-ai/serv` 的语音入口，向浏览器暴露与 Node 端一致的
 * `ai.audio.*` 业务 API。WebSocket 建立、消息编解码等传输细节在此内部完成，
 * 调用方不接触任何厂商原生事件。
 * @module client/ai-audio-client
 */

import type {
  SynthesisEvent,
  SynthesisOptions,
  SynthesisRequest,
  SynthesisResult,
  SynthesisStreamRequest,
  SynthesisTextSegment,
  TranscriptionEvent,
  TranscriptionOptions,
  TranscriptionRequest,
  TranscriptionResult,
  TranscriptionStreamRequest,
} from '../audio/ai-audio-types.js'
import type { AudioWsServerMessage, AudioWsStartMessage } from '../audio/ai-audio-ws-protocol.js'
import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'
import { readAudioInput, receiveAudioWhileSending, waitForAudioInput } from '../audio/ai-audio-input.js'

/**
 * 构造带领域错误码的浏览器客户端错误
 *
 * 浏览器 Client 约定出错抛异常；此处在 `Error.code` 上保留领域错误码
 * （取消 / 连接失败 / 服务端领域错误），供调用方区分正常结束、取消与异常断连。
 */
function audioClientError(code: string | number, message: string): Error {
  const error = new Error(message)
  ;(error as { code?: string | number }).code = code
  return error
}

function audioClientAbort(signal?: AbortSignal): Error {
  return signal?.reason?.name === 'TimeoutError'
    ? audioClientError(HaiAIError.AUDIO_TIMEOUT.code, aiM('ai_audioTimeout'))
    : audioClientError(HaiAIError.AUDIO_CANCELLED.code, aiM('ai_audioCancelled'))
}

function rejectUnsupportedOption<Request>(request: Request, options: readonly (keyof Request)[]): void {
  const field = options.find(option => request[option] !== undefined)
  if (field !== undefined) {
    throw audioClientError(HaiAIError.AUDIO_UNSUPPORTED_INPUT.code, aiM('ai_audioClientUnsupportedOption', {
      params: {
        option: String(field),
      },
    }))
  }
}

const unsupportedTranscription = ['timestampGranularities', 'vad', 'strictCapabilities'] as const satisfies readonly (keyof TranscriptionOptions)[]
const unsupportedSynthesis = [
  'language',
  'speakerReference',
  'styleReference',
  'styleStrength',
  'speed',
  'strictCapabilities',
] as const satisfies readonly (keyof SynthesisOptions)[]

// ─── 客户端配置 ───

/**
 * getTicket 收到的当前 Audio 请求摘要
 *
 * 供应用签发与本次操作严格绑定的能力票据（如 `iam.ticket.issue({ grant })`），
 * 使票据只能用于本次操作 / 模型 / 会话，降低票据被重放的风险。
 *
 * @example
 * ```ts
 * import type { AudioTicketRequest } from '@h-ai/ai/client'
 * function grant(request: AudioTicketRequest) {
 *   return { operation: request.operation, model: request.model } // 经已登录 HTTP 接口签发并在服务端原子消费。
 * }
 * ```
 */
export interface AudioTicketRequest {
  /** 本次操作类型 */
  operation: 'transcribe' | 'synthesize'
  /** 本次使用的模型 ID（如有指定） */
  model?: string
}

/**
 * 浏览器语音客户端配置
 *
 * @example
 * ```ts
 * import { type AudioTicketRequest, ai } from '@h-ai/ai/client'
 *
 * function connect(issueTicket: (request: AudioTicketRequest) => Promise<string>) {
 *   return ai.createAudioClient({ url: 'wss://example.com/api/v1/ai/audio', getTicket: issueTicket })
 * }
 * ```
 */
export interface AudioClientConfig {
  /** 语音 WebSocket 完整 URL（如 `wss://host/api/v1/ai/audio`） */
  url: string
  /**
   * 获取短期、一次性的 Audio WebSocket ticket
   *
   * ticket 应由已登录 HTTP 请求签发，并在服务端首次校验时原子消费。
   * 收到当前请求摘要（operation / model），可签发与本次操作严格绑定的票据。
   */
  getTicket: (request: AudioTicketRequest) => string | Promise<string>
}

/**
 * 浏览器语音操作接口
 *
 * 浏览器通过语音 WebSocket 支持基础识别与合成。协议未承载的高级选项会抛出 AUDIO_UNSUPPORTED_INPUT。
 *
 * @example
 * ```ts
 * import type { AudioClientOperations } from '@h-ai/ai/client'
 * async function speak(audio: AudioClientOperations) {
 *   // 浏览器 AudioClient 普通方法也显式抛错，由应用交互边界处理。
 *   const result = await audio.synthesize({ text: '你好', format: 'mp3' })
 *   return result.data
 * }
 * ```
 */
export interface AudioClientOperations {
  /** 将完整音频识别为完整文本 */
  transcribe: (request: TranscriptionRequest) => Promise<TranscriptionResult>
  /** 持续音频产出识别和语音起止事件；完整音频只产出一条最终识别。 */
  transcribeStream: (request: TranscriptionStreamRequest) => AsyncIterable<TranscriptionEvent>
  /** 将完整文本合成为完整音频 */
  synthesize: (request: SynthesisRequest) => Promise<SynthesisResult>
  /** 持续输入文本段并按段输出结构化音频事件 */
  synthesizeStream: (request: SynthesisStreamRequest) => AsyncIterable<SynthesisEvent>
}

// ─── 浏览器 WebSocket 辅助 ───

/**
 * WebSocket 收到的消息
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const frame: BrowserWsMessage = { isBinary: true, binary: new Uint8Array([0, 0]) }
 * const bytes = frame.isBinary ? frame.binary : undefined
 * ```
 */
interface BrowserWsMessage {
  text?: string
  binary?: Uint8Array
  isBinary: boolean
}

/**
 * 浏览器 WebSocket 连接封装
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function consume(connection: BrowserWsConnection) {
 *   try {
 *     connection.send(JSON.stringify({ type: 'done' }))
 *     for await (const frame of connection.messages()) {
 *       if (!frame.isBinary && frame.text) return JSON.parse(frame.text)
 *     }
 *     return undefined
 *   }
 *   finally { connection.close() }
 * }
 * ```
 */
interface BrowserWsConnection {
  send: (data: string | Uint8Array) => void
  messages: () => AsyncIterableIterator<BrowserWsMessage>
  close: () => void
}

/** 建立浏览器 WebSocket 连接（内部消息队列 → 异步迭代） */
function openBrowserWs(url: string, signal?: AbortSignal): Promise<BrowserWsConnection> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'

    const queue: BrowserWsMessage[] = []
    let waiting: ((result: IteratorResult<BrowserWsMessage>) => void) | null = null
    let closed = false
    let opened = false
    let aborted = false
    let failure: Error | null = null

    function settleClosed(): void {
      if (closed)
        return
      closed = true
      signal?.removeEventListener('abort', onAbort)
      if (waiting) {
        const w = waiting
        waiting = null
        w({ value: undefined, done: true })
      }
    }

    function onAbort(): void {
      aborted = true
      settleClosed()
      if (!opened) {
        // 连接建立前取消：直接以取消错误拒绝建连
        reject(audioClientAbort(signal))
      }
      // 连接建立后取消：关闭连接，由消息迭代器在终止时抛出 AUDIO_CANCELLED
      ws.close()
    }

    /**
     * socket 关闭且未按协议正常收到 `end` 时的终止错误。
     *
     * 消费方在收到服务端 `end` 时会主动 break，因而正常结束不会走到此分支；
     * 走到此分支即意味着连接在完成前关闭，须区分取消 / 网络异常抛出对应领域错误。
     */
    function terminalError(): Error {
      if (aborted)
        return audioClientAbort(signal)
      if (failure)
        return failure
      return audioClientError(HaiAIError.AUDIO_CONNECTION_FAILED.code, 'Audio WebSocket closed before completion')
    }

    function push(message: BrowserWsMessage): void {
      if (closed)
        return
      if (waiting) {
        const w = waiting
        waiting = null
        w({ value: message, done: false })
      }
      else {
        queue.push(message)
      }
    }

    ws.onmessage = (event: MessageEvent): void => {
      if (typeof event.data === 'string') {
        push({ isBinary: false, text: event.data })
      }
      else {
        push({
          isBinary: true,
          binary: new Uint8Array(event.data as ArrayBuffer),
        })
      }
    }
    // 连接建立前后的错误都记录：建立前直接拒绝，建立后由迭代器在关闭时抛出 AUDIO_CONNECTION_FAILED
    ws.onerror = (): void => {
      failure = audioClientError(HaiAIError.AUDIO_CONNECTION_FAILED.code, 'Audio WebSocket connection failed')
      settleClosed()
      if (!opened) {
        reject(failure)
      }
    }
    ws.onclose = (): void => {
      settleClosed()
      if (!opened)
        reject(terminalError())
    }

    if (signal) {
      if (signal.aborted)
        onAbort()
      else
        signal.addEventListener('abort', onAbort, { once: true })
    }

    ws.onopen = (): void => {
      if (closed)
        return
      opened = true
      resolve({
        // DOM WebSocket.send 的 BufferSource 泛型限定为 ArrayBuffer，Uint8Array 需显式收窄
        send: data => ws.send(data as string | Uint8Array<ArrayBuffer>),
        async* messages() {
          while (true) {
            if (aborted)
              throw terminalError()
            if (queue.length > 0) {
              yield queue.shift() as BrowserWsMessage
              continue
            }
            if (closed)
              throw terminalError()
            const next = await new Promise<IteratorResult<BrowserWsMessage>>((res) => {
              waiting = res
            })
            if (next.done)
              throw terminalError()
            yield next.value
          }
        },
        close() {
          settleClosed()
          ws.close()
        },
      })
    }
  })
}

// ─── 客户端实现 ───

/**
 * 创建浏览器语音客户端
 *
 * @param config - 语音客户端配置
 * @returns 浏览器语音操作接口
 *
 * @example
 * ```ts
 * import { type AudioTicketRequest, ai } from '@h-ai/ai/client'
 *
 * function connect(issueTicket: (request: AudioTicketRequest) => Promise<string>) {
 *   return ai.createAudioClient({ url: 'wss://example.com/api/v1/ai/audio', getTicket: issueTicket })
 * }
 * ```
 */
export const createAudioClient: (config: AudioClientConfig) => AudioClientOperations = (config) => {
  async function buildUrl(request: AudioTicketRequest, signal?: AbortSignal): Promise<string> {
    let ticket: string
    try {
      ticket = signal
        ? await waitForAudioInput(() => config.getTicket(request), signal)
        : await config.getTicket(request)
    }
    catch (error) {
      throw signal?.aborted
        ? audioClientAbort(signal)
        : error
    }
    if (!ticket)
      throw new Error('Audio WebSocket ticket is required')
    const separator = config.url.includes('?')
      ? '&'
      : '?'
    return `${config.url}${separator}ticket=${encodeURIComponent(ticket)}`
  }

  function startMessage(operation: 'transcribe' | 'synthesize', extra: Partial<AudioWsStartMessage>): string {
    return JSON.stringify({ type: 'start', operation, ...extra } satisfies AudioWsStartMessage)
  }

  async function* transcribeStream(request: TranscriptionStreamRequest): AsyncIterable<TranscriptionEvent> {
    if (!('chunks' in request.audio)) {
      const result = await transcribe({ ...request, audio: request.audio })
      yield { type: 'transcript', text: result.text, final: true }
      return
    }
    rejectUnsupportedOption(request, unsupportedTranscription)
    const { audio, signal } = request
    const conn = await openBrowserWs(await buildUrl({ operation: 'transcribe', model: request.model }, signal), signal)
    try {
      const format = request.audio.format
      const sampleRate = request.audio.sampleRate
      conn.send(startMessage('transcribe', {
        stream: true,
        model: request.model,
        language: request.language,
        contextHints: request.contextHints,
        format,
        sampleRate,
        channels: request.audio.channels,
      }))

      const messages = receiveAudioWhileSending(conn, async (inputSignal) => {
        for await (const part of readAudioInput(audio.chunks, inputSignal))
          conn.send(part)
        conn.send(JSON.stringify({ type: 'done' }))
      })

      for await (const message of messages) {
        if (message.isBinary || !message.text)
          continue
        const event = JSON.parse(message.text) as AudioWsServerMessage
        if (event.type === 'transcript')
          yield { type: 'transcript', text: event.text, final: event.final }
        else if (event.type === 'speech_started')
          yield { type: 'speech_started' }
        else if (event.type === 'speech_stopped')
          yield { type: 'speech_stopped' }
        else if (event.type === 'error')
          throw audioClientError(event.code, event.message)
        else if (event.type === 'end')
          break
      }
    }
    finally {
      conn.close()
    }
  }

  async function transcribe(request: TranscriptionRequest): Promise<TranscriptionResult> {
    rejectUnsupportedOption(request, unsupportedTranscription)
    // 完整识别：服务端缓冲全部音频后返回单条最终结果
    const conn = await openBrowserWs(await buildUrl({ operation: 'transcribe', model: request.model }, request.signal), request.signal)
    try {
      conn.send(startMessage('transcribe', {
        stream: false,
        model: request.model,
        language: request.language,
        contextHints: request.contextHints,
        format: request.audio.format,
        sampleRate: request.audio.sampleRate,
        channels: request.audio.channels,
      }))
      conn.send(request.audio.data)
      conn.send(JSON.stringify({ type: 'done' }))

      let text = ''
      for await (const message of conn.messages()) {
        if (message.isBinary || !message.text)
          continue
        const event = JSON.parse(message.text) as AudioWsServerMessage
        if (event.type === 'transcript')
          text = event.text
        else if (event.type === 'error')
          throw audioClientError(event.code, event.message)
        else if (event.type === 'end')
          break
      }
      return { text }
    }
    finally {
      conn.close()
    }
  }

  async function* synthesizeStream(request: SynthesisStreamRequest): AsyncIterable<SynthesisEvent> {
    rejectUnsupportedOption(request, unsupportedSynthesis)
    const conn = await openBrowserWs(await buildUrl({ operation: 'synthesize', model: request.model }, request.signal), request.signal)
    try {
      conn.send(startMessage('synthesize', {
        model: request.model,
        voice: request.voice,
        instruction: request.instruction,
        format: request.format,
        sampleRate: request.sampleRate,
      }))

      const messages = receiveAudioWhileSending(conn, async (inputSignal) => {
        const segments = isSynthesisTextSegment(request.text)
          ? singleSegment(request.text)
          : request.text
        for await (const segment of readAudioInput(segments, inputSignal))
          conn.send(JSON.stringify({ type: 'text', segmentId: segment.id, text: segment.text }))
        conn.send(JSON.stringify({ type: 'done' }))
      })

      let activeSegmentId: string | undefined
      for await (const message of messages) {
        if (message.isBinary && message.binary) {
          if (!activeSegmentId)
            throw new Error('Audio frame received outside a synthesis segment')
          yield { type: 'audio', segmentId: activeSegmentId, data: message.binary }
          continue
        }
        if (!message.text)
          continue
        const event = JSON.parse(message.text) as AudioWsServerMessage
        if (event.type === 'segment_started') {
          if (activeSegmentId)
            throw new Error('Synthesis segment started before the previous segment completed')
          activeSegmentId = event.segmentId
          yield event
        }
        else if (event.type === 'segment_done') {
          if (activeSegmentId !== event.segmentId)
            throw new Error('Synthesis segment completion does not match the active segment')
          yield event
          activeSegmentId = undefined
        }
        else if (event.type === 'error') {
          throw audioClientError(event.code, event.message)
        }
        else if (event.type === 'end') {
          // 收到 end 但仍有未完成的合成段：视为本次合成失败，不得把部分音频当作成功结果
          if (activeSegmentId)
            throw audioClientError(HaiAIError.AUDIO_PROTOCOL_ERROR.code, 'Synthesis ended before the active segment completed')
          break
        }
      }
    }
    finally {
      conn.close()
    }
  }

  async function synthesize(request: SynthesisRequest): Promise<SynthesisResult> {
    rejectUnsupportedOption(request, ['targetDurationMs', 'durationToleranceMs'])
    const chunks: Uint8Array[] = []
    let meta: { format: SynthesisResult['format'], sampleRate?: number, channels?: 1 | 2 } | undefined
    for await (const event of synthesizeStream({
      ...request,
      text: { id: 'synthesis', text: request.text },
    })) {
      if (event.type === 'segment_started')
        meta = { format: event.format, sampleRate: event.sampleRate, channels: event.channels }
      else if (event.type === 'audio')
        chunks.push(event.data)
    }
    // 音频格式来自服务端解析后的 Provider 真实输出（随 segment_started 下发），不由请求参数猜测
    if (!meta)
      throw audioClientError(HaiAIError.AUDIO_PROTOCOL_ERROR.code, 'Synthesis completed without segment metadata')
    const total = chunks.reduce((sum, c) => sum + c.length, 0)
    const data = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      data.set(chunk, offset)
      offset += chunk.length
    }
    return {
      data,
      format: meta.format,
      sampleRate: meta.sampleRate,
      channels: meta.channels ?? 1,
    }
  }

  return {
    transcribe,
    transcribeStream,
    synthesize,
    synthesizeStream,
  }
}

function isSynthesisTextSegment(value: SynthesisStreamRequest['text']): value is SynthesisTextSegment {
  return typeof value === 'object' && value !== null && 'id' in value && 'text' in value
}

async function* singleSegment(segment: SynthesisTextSegment): AsyncIterable<SynthesisTextSegment> {
  yield segment
}
