/**
 * @h-ai/ai — LLM 子功能工厂
 *
 * 根据配置的 API 协议选择 Provider，组装 LLM 操作接口。
 * 同时导出工具与流处理的纯函数包装器（不依赖配置，可独立使用）。
 * @module ai-llm-functions
 */

import type { HaiResult } from '@h-ai/core'

import type { AIConfig } from '../ai-config.js'
import type {
  AIRelStore,
  InteractionScope,
  SessionInfo,
} from '../store/ai-store-types.js'

import type {
  AskOptions,
  ChatCompletionChunk,
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatHistoryOptions,
  ChatMessage,
  ChatRecord,
  GenerateObjectRequest,
  LLMOperations,
  StreamOperations,
  TokenUsage,
  ToolsOperations,
} from './ai-llm-types.js'
import { core } from '@h-ai/core'
import { z } from 'zod'

import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'
import { updateSessionInfo } from '../store/ai-store-session.js'
import { createJsonFieldPreview } from './ai-llm-json-preview.js'
import {
  collectStream,
  createSSEDecoder,
  createStreamProcessor,
  encodeSSE,
} from './ai-llm-stream.js'
import { adaptToolRegistry } from './ai-llm-tool.js'
import { createLLMProvider } from './providers/ai-llm-provider-router.js'

const logger = core.logger.child({ module: 'ai', scope: 'llm' })

// ─── LLM 子功能 ───

/**
 * LLM 子功能存储依赖
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function bindHistory(recordStore: AIRelStore<ChatRecord>, sessionStore: AIRelStore<SessionInfo>): AILLMStores {
 *   return { recordStore, sessionStore }
 * }
 * ```
 */
export interface AILLMStores {
  /** 可维护模型清单提供的请求配置快照。 */
  resolveConfig?: () => Promise<AIConfig>
  /** 对话记录存储（可选；未传入时不记录） */
  recordStore?: AIRelStore<ChatRecord>
  /** 会话信息存储（可选；未传入时 listSessions 返回空） */
  sessionStore?: AIRelStore<SessionInfo>
}

/**
 * LLM 子功能创建结果
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function encodeMessage(functions: AILLMFunctions): string {
 *   return functions.stream.encodeSSE({ event: 'message', data: '你好' })
 * }
 * ```
 */
export interface AILLMFunctions {
  /** LLM 操作接口（对话 / 流式对话 / 模型列表 / 历史 / 会话） */
  llm: LLMOperations
  /** 模型工具协议适配接口 */
  tools: Pick<ToolsOperations, 'adapt'>
  /** 流处理操作接口（流处理器 / SSE 编解码） */
  stream: StreamOperations
}

/**
 * 创建 LLM 相关的全部子功能
 *
 * 根据配置的 API 协议选择 Provider，组装 LLM、工具、流处理三个操作接口。
 * 若传入 `deps.recordStore`，chat 调用会自动保存 ChatRecord。
 *
 * @param config - 校验后的 AI 配置
 * @param deps - 可选依赖（记录存储、会话存储）
 * @returns `{ llm, tools, stream }` 三个操作接口
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function ask(config: AIConfig, stores: AILLMStores) {
 *   const functions = createAILLMFunctions(config, stores)
 *   const result = await functions.llm.chat({ messages: [{ role: 'user', content: '你好' }], objectId: 'user-1', sessionId: 'session-1' })
 *   if (!result.success) throw new Error(result.error.message)
 *   return result.data
 * }
 * ```
 */
export function createAILLMFunctions(
  config: AIConfig,
  deps?: AILLMStores,
): AILLMFunctions {
  let provider = createLLMProvider({ config })
  let signature = JSON.stringify(config.llm)
  async function currentProvider() {
    if (!deps?.resolveConfig)
      return provider
    const snapshot = await deps.resolveConfig()
    const next = JSON.stringify(snapshot.llm)
    if (next !== signature) {
      provider = createLLMProvider({ config: snapshot })
      signature = next
    }
    return provider
  }
  const recordStore = deps?.recordStore
  const sessionStore = deps?.sessionStore
  let recordSeq = 0

  /**
   * 从消息列表中提取会话标题（取最后一条用户消息，截断到 50 字符）
   */
  function extractTitle(messages: ChatMessage[]): string {
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i]
      if (msg.role === 'user') {
        const text
          = typeof msg.content === 'string'
            ? msg.content
            : msg.content
                .filter(c => c.type === 'text')
                .map(c => c.text)
                .join(' ')
        return text.length > 50
          ? `${text.slice(0, 50)}...`
          : text
      }
    }
    return 'New Session'
  }

  /**
   * 保存 ChatRecord 并同步更新 SessionInfo
   */
  async function saveRecordAndSession(
    record: ChatRecord,
    messages: ChatMessage[],
  ): Promise<void> {
    await recordStore!.save(record.id, record, {
      objectId: record.objectId,
      sessionId: record.sessionId,
    })
    logger.trace('Chat record saved', {
      id: record.id,
      objectId: record.objectId,
      sessionId: record.sessionId,
    })

    if (sessionStore) {
      await updateSessionInfo(sessionStore, record, (existing, now) => {
        if (existing?.deleted)
          return undefined
        return existing
          ? { ...existing, updatedAt: now }
          : {
              sessionId: record.sessionId,
              objectId: record.objectId,
              title: extractTitle(messages),
              createdAt: now,
              updatedAt: now,
            }
      })
    }
  }

  /**
   * 包装 chat，在有 objectId 时自动保存 ChatRecord
   */
  async function chatWithRecord(
    request: ChatCompletionRequest,
  ): Promise<HaiResult<ChatCompletionResponse>> {
    const start = Date.now()
    const context = {
      model: request.model ?? request.tempModel?.model,
      messageCount: request.messages.length,
    }
    logger.debug('LLM chat started', context)
    let result: HaiResult<ChatCompletionResponse>
    try {
      result = await (await currentProvider()).chat(request)
    }
    catch {
      return core.err(
        HaiAIError.RESOURCE_OPERATION_FAILED,
        aiM('ai_resourceOperationFailed'),
      )
    }
    if (result.success) {
      logger.info('LLM chat completed', {
        ...context,
        model: result.data.model,
        durationMs: Date.now() - start,
        choiceCount: result.data.choices.length,
        totalTokens: result.data.usage?.total_tokens,
      })
    }
    else {
      logger.warn('LLM chat failed', {
        ...context,
        durationMs: Date.now() - start,
        code: result.error.code,
        error: result.error.message,
      })
    }

    // 仅在调用成功且传入了 objectId + recordStore 且未禁用持久化时记录
    if (
      result.success
      && request.objectId
      && recordStore
      && request.enablePersist !== false
    ) {
      try {
        const response = result.data
        const choice = response.choices[0]
        const record: ChatRecord = {
          id: `${response.id}_${Date.now()}_${recordSeq++}`,
          objectId: request.objectId,
          sessionId: request.sessionId ?? 'default',
          request: {
            model: response.model,
            messages: request.messages,
          },
          response: {
            content: choice?.message?.content ?? '',
            toolCalls: choice?.message?.tool_calls,
            finishReason: choice?.finish_reason ?? 'stop',
            usage: response.usage ?? {
              prompt_tokens: 0,
              completion_tokens: 0,
              total_tokens: 0,
            },
          },
          createdAt: Date.now(),
          duration: Date.now() - start,
        }
        await saveRecordAndSession(record, request.messages)
      }
      catch (error) {
        // 记录失败不影响 chat 结果
        logger.debug('Failed to save chat record', { error })
      }
    }

    return result
  }

  /**
   * 包装 chatStream，在有 objectId 时自动保存 ChatRecord
   *
   * 流式输出不受影响，记录在流消费完成后异步保存。
   */
  async function* chatStreamWithRecord(
    request: ChatCompletionRequest,
  ): AsyncIterable<ChatCompletionChunk> {
    const start = Date.now()
    const logContext = {
      model: request.model ?? request.tempModel?.model,
      messageCount: request.messages.length,
    }
    logger.debug('LLM chat stream started', logContext)
    const shouldRecord = !!(
      request.objectId
      && recordStore
      && request.enablePersist !== false
    )

    const processor = shouldRecord
      ? createStreamProcessor()
      : undefined
    let streamId = ''
    let resolvedModel = ''
    let usage: TokenUsage | undefined
    let contentLength = 0

    try {
      for await (const chunk of (await currentProvider()).chatStream(request)) {
        streamId ||= chunk.id
        resolvedModel ||= chunk.model
        usage = chunk.usage ?? usage
        const choice = chunk.choices.find(item => item.index === 0)
        if (choice) {
          contentLength += choice.delta.content?.length ?? 0
          processor?.process({
            ...chunk,
            choices: [choice],
          })
        }
        yield chunk
      }
      logger.info('LLM chat stream completed', {
        ...logContext,
        model: resolvedModel || logContext.model,
        durationMs: Date.now() - start,
        contentLength,
      })
    }
    catch (error) {
      logger.warn('LLM chat stream failed', {
        ...logContext,
        durationMs: Date.now() - start,
        error,
      })
      throw error
    }

    // 只保存消费结束且主选项有终态的响应。独立用量帧可出现在终态帧之后。
    const generated = processor?.getResult()
    if (generated?.finishReason && request.objectId) {
      try {
        const record: ChatRecord = {
          id: `${streamId || 'stream'}_${Date.now()}_${recordSeq++}`,
          objectId: request.objectId,
          sessionId: request.sessionId ?? 'default',
          request: {
            model: resolvedModel || request.tempModel?.model || request.model || '',
            messages: request.messages,
          },
          response: {
            content: generated.content,
            toolCalls: generated.toolCalls.length > 0
              ? generated.toolCalls
              : undefined,
            finishReason: generated.finishReason,
            usage: usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          },
          createdAt: Date.now(),
          duration: Date.now() - start,
        }
        await saveRecordAndSession(record, request.messages)
      }
      catch (error) {
        logger.debug('Failed to save stream chat record', { error })
      }
    }
  }

  /**
   * 查询对话历史记录
   */
  async function getHistory(
    scope: InteractionScope,
    options?: ChatHistoryOptions,
  ): Promise<HaiResult<ChatRecord[]>> {
    if (typeof scope?.objectId !== 'string' || !scope.objectId.trim())
      return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
    if (!recordStore) {
      return core.ok([])
    }
    try {
      const records = await recordStore.query({
        objectId: scope.objectId,
        sessionId: scope.sessionId,
        orderBy: { field: 'createdAt', direction: options?.order ?? 'desc' },
        limit: options?.limit,
      })
      return core.ok(records)
    }
    catch (error) {
      return core.err(
        HaiAIError.LLM_HISTORY_FAILED,
        aiM('ai_llmHistoryFailed', {
          params: {
            error: error instanceof Error
              ? error.message
              : String(error),
          },
        }),
        error,
      )
    }
  }

  /**
   * 列出指定 objectId 下的所有会话
   */
  async function listSessions(
    objectId: string,
  ): Promise<HaiResult<SessionInfo[]>> {
    if (typeof objectId !== 'string' || !objectId.trim())
      return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
    if (!sessionStore) {
      return core.ok([])
    }
    try {
      const sessions = await sessionStore.query({
        objectId,
        orderBy: { field: 'updatedAt', direction: 'desc' },
      })
      return core.ok(sessions.filter(item => !item.deleted))
    }
    catch (error) {
      return core.err(
        HaiAIError.LLM_HISTORY_FAILED,
        aiM('ai_llmHistoryFailed', {
          params: {
            error: error instanceof Error
              ? error.message
              : String(error),
          },
        }),
        error,
      )
    }
  }

  const llm: LLMOperations = {
    chat: chatWithRecord,
    chatStream: chatStreamWithRecord,
    listModels: async () => {
      try {
        return await (await currentProvider()).listModels()
      }
      catch {
        return core.err(
          HaiAIError.RESOURCE_OPERATION_FAILED,
          aiM('ai_resourceOperationFailed'),
        )
      }
    },
    getHistory,
    listSessions,

    async ask(
      question: string,
      options?: AskOptions,
    ): Promise<HaiResult<string>> {
      const messages: ChatMessage[] = []
      if (options?.systemPrompt) {
        messages.push({ role: 'system', content: options.systemPrompt })
      }
      messages.push({ role: 'user', content: question })
      const result = await chatWithRecord({
        messages,
        model: options?.model,
        temperature: options?.temperature,
        objectId: options?.objectId,
        sessionId: options?.sessionId,
        enablePersist: options?.enablePersist,
        tempModel: options?.tempModel,
        signal: options?.signal,
      })
      if (!result.success)
        return result as HaiResult<never>
      return core.ok(result.data.choices[0]?.message?.content ?? '')
    },

    async* askStream(
      question: string,
      options?: AskOptions,
    ): AsyncIterable<string> {
      const messages: ChatMessage[] = []
      if (options?.systemPrompt) {
        messages.push({ role: 'system', content: options.systemPrompt })
      }
      messages.push({ role: 'user', content: question })
      for await (const chunk of chatStreamWithRecord({
        messages,
        model: options?.model,
        temperature: options?.temperature,
        objectId: options?.objectId,
        sessionId: options?.sessionId,
        enablePersist: options?.enablePersist,
        tempModel: options?.tempModel,
        signal: options?.signal,
      })) {
        const delta = chunk.choices[0]?.delta?.content
        if (delta)
          yield delta
      }
    },

    async generateObject<T>(
      request: GenerateObjectRequest<T>,
    ): Promise<HaiResult<T>> {
      const baseMessages: ChatMessage[] = []
      if (request.systemPrompt)
        baseMessages.push({ role: 'system', content: request.systemPrompt })
      baseMessages.push(...request.messages)

      let jsonSchema: Record<string, unknown>
      try {
        jsonSchema = z.toJSONSchema(request.schema)
      }
      catch {
        return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_generateObjectFailed', {
          params: { error: 'schema cannot be represented as JSON Schema' },
        }))
      }
      const jsonObject = request.responseFormat === 'json_object'
      if (jsonObject) {
        baseMessages.unshift({
          role: 'system',
          content: aiM('ai_generateObjectJson', {
            params: {
              schema: JSON.stringify(jsonSchema),
            },
          }),
        })
      }
      const schemaName = request.schemaName ?? 'result'
      const maxRepairs = request.maxRepairs ?? 1
      let lastError = ''

      for (let attempt = 0; attempt <= maxRepairs; attempt++) {
        const messages: ChatMessage[]
          = attempt === 0
            ? baseMessages
            : [
                ...baseMessages,
                {
                  role: 'user',
                  content: aiM('ai_generateObjectRepair', {
                    params: { error: lastError },
                  }),
                },
              ]
        const chatRequest: ChatCompletionRequest = {
          messages,
          model: request.model,
          temperature: request.temperature,
          tempModel: request.tempModel,
          enablePersist: false,
          signal: request.signal,
          max_tokens: request.maxTokens,
          response_format: jsonObject
            ? { type: 'json_object' }
            : {
                type: 'json_schema',
                json_schema: { name: schemaName, schema: jsonSchema, strict: true },
              },
        }
        const preview = request.preview
        let text = ''
        let previewPublished = false
        async function clearPreview(): Promise<void> {
          if (!previewPublished)
            return
          try {
            await preview?.onPrefix('')
          }
          catch {
            logger.warn('Structured output preview cleanup failed')
          }
        }

        let finishReason: string | null = null
        if (preview) {
          try {
            const parser = createJsonFieldPreview(preview.field, preview)
            for await (const chunk of chatStreamWithRecord(chatRequest)) {
              const choice = chunk.choices.find(item => item.index === 0)
              if (!choice)
                continue
              finishReason = choice.finish_reason ?? finishReason
              const fragment = choice.delta.content
              if (!fragment)
                continue
              const prefix = parser.push(fragment)
              text += fragment
              if (prefix !== undefined) {
                previewPublished = true
                await preview.onPrefix(prefix)
              }
            }
          }
          catch {
            await clearPreview()
            return core.err(HaiAIError.RESOURCE_OPERATION_FAILED, aiM('ai_resourceOperationFailed'))
          }
          if (request.signal?.aborted || finishReason !== 'stop') {
            await clearPreview()
            lastError = 'structured response did not finish'
            if (request.signal?.aborted)
              break
            continue
          }
        }
        else {
          const result = await chatWithRecord(chatRequest)
          if (!result.success)
            return result
          const choice = result.data.choices.find(item => item.index === 0)
          if (request.signal?.aborted || choice?.finish_reason !== 'stop') {
            lastError = aiM('ai_llmStreamIncomplete')
            if (request.signal?.aborted)
              break
            continue
          }
          const content = choice.message.content
          text = typeof content === 'string'
            ? content
            : ''
        }

        let parsed: unknown
        try {
          parsed = JSON.parse(text)
        }
        catch {
          await clearPreview()
          lastError = 'invalid JSON'
          continue
        }
        let validated: z.ZodSafeParseResult<T>
        try {
          validated = await request.schema.safeParseAsync(parsed)
        }
        catch (error) {
          await clearPreview()
          logger.error('Structured output schema validation failed', { code: HaiAIError.INTERNAL_ERROR.code })
          return core.err(HaiAIError.INTERNAL_ERROR, aiM('ai_generateObjectValidationFailed'), error)
        }
        if (request.signal?.aborted) {
          await clearPreview()
          return core.err(HaiAIError.TIMEOUT, aiM('ai_requestTimeout'), request.signal.reason)
        }
        if (validated.success)
          return core.ok(validated.data)
        await clearPreview()
        lastError = validated.error.message
      }

      return core.err(
        HaiAIError.INVALID_REQUEST,
        aiM('ai_generateObjectFailed', {
          params: { error: lastError || 'unknown' },
        }),
      )
    },
  }

  const tools: Pick<ToolsOperations, 'adapt'> = {
    adapt: adaptToolRegistry,
  }

  const stream: StreamOperations = {
    createProcessor: createStreamProcessor,
    createJsonFieldPreview,
    collect: collectStream,
    createSSEDecoder,
    encodeSSE,
  }

  return { llm, tools, stream }
}
