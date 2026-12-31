/**
 * @h-ai/ai — LLM Provider: OpenAI 兼容实现
 *
 * 工厂函数创建，基于 OpenAI SDK 支持所有 OpenAI 兼容的 API 端点。
 * @module ai-llm-provider-openai
 */

import type { HaiErrorDef, HaiResult } from '@h-ai/core'
import type { LLMConfig } from '../../ai-config.js'
import type {
  ChatCompletionChunk,
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatMessage,
  TempModelConfig,
} from '../ai-llm-types.js'

import type { AILLMFunctionsDeps, LLMProvider } from './ai-llm-provider-types.js'
import process from 'node:process'
import { core } from '@h-ai/core'
import OpenAI from 'openai'

import { aiM } from '../../ai-i18n.js'
import { resolveModelEntry } from '../../ai-model-env.js'
import { HaiAIError } from '../../ai-types.js'
import {
  responsesEventToChunk,
  responsesToChatResponse,
  toResponsesInput,
  toResponsesTools,
} from './ai-llm-provider-openai-responses.js'

const clientCacheLimit = 128

// ─── 辅助函数 ───

/**
 * 清理错误对象中可能包含的敏感信息
 *
 * OpenAI SDK 的 APIError 可能在 headers 中携带 Authorization Bearer Token，
 * 直接作为 cause 传递会泄漏 API Key。此函数仅保留安全字段。
 *
 * @param error - 原始错误对象
 * @returns 去除敏感信息的错误摘要
 */
function sanitizeErrorCause(error: unknown): { message: string, status?: number, code?: string } {
  if (error instanceof OpenAI.APIError) {
    return { message: error.message, status: error.status, code: error.code ?? undefined }
  }
  if (error instanceof Error) {
    return { message: error.message }
  }
  return {
    message: String(error),
  }
}

/**
 * 将 OpenAI SDK 异常映射为标准错误定义 + 消息
 *
 * 映射规则：
 * - HTTP 429 → `RATE_LIMITED`
 * - HTTP 404 → `MODEL_NOT_FOUND`
 * - HTTP 400 → `INVALID_REQUEST`
 * - 其他 `APIError` → `API_ERROR`
 * - `AbortError` → `TIMEOUT`
 * - 其他 → `INTERNAL_ERROR`
 *
 * @param error - 捕获的异常
 * @returns 统一错误映射（cause 已脱敏，不含 API Key）
 */
function toAIError(error: unknown): { def: HaiErrorDef, message: string, cause: unknown } {
  if (error instanceof OpenAI.APIError) {
    let def = HaiAIError.API_ERROR
    if (error.status === 429) {
      def = HaiAIError.RATE_LIMITED
    }
    else if (error.status === 404) {
      def = HaiAIError.MODEL_NOT_FOUND
    }
    else if (error.status === 400) {
      def = HaiAIError.INVALID_REQUEST
    }
    return {
      def,
      message: error.message,
      cause: sanitizeErrorCause(error),
    }
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return {
      def: HaiAIError.TIMEOUT,
      message: aiM('ai_requestTimeout'),
      cause: sanitizeErrorCause(error),
    }
  }

  return {
    def: HaiAIError.INTERNAL_ERROR,
    message: aiM('ai_internalError', {
      params: {
        error: error instanceof Error
          ? error.message
          : 'Unknown error',
      },
    }),
    cause: sanitizeErrorCause(error),
  }
}

function toOpenAIMessage(message: ChatMessage): OpenAI.Chat.Completions.ChatCompletionMessageParam {
  if (message.role === 'developer') {
    const developerMessage: OpenAI.Chat.Completions.ChatCompletionDeveloperMessageParam = {
      role: 'developer',
      content: message.content,
      ...(message.name
        ? { name: message.name }
        : {}),
    }
    return developerMessage
  }

  return message
}

// ─── 工厂函数 ───

/**
 * 已解析的客户端、协议和生成参数默认值。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function resolved(client: OpenAI, model: string): ResolvedClient {
 *   return { client, model, baseUrl: 'https://api.openai.com/v1', protocol: 'chat', maxTokens: 1024, temperature: null }
 * }
 * ```
 */
interface ResolvedClient {
  client: OpenAI
  model: string
  baseUrl: string
  /** API 协议：chat = Chat Completions；responses = Responses API */
  protocol: 'chat' | 'responses'
  maxTokens: number
  temperature: number | null
}

/**
 * 创建 OpenAI 兼容 LLM Provider
 *
 * 支持所有 OpenAI 兼容 API 端点（如 Azure OpenAI、本地 Ollama 等）。
 * 通过 `resolveModelEntry()` 统一解析模型配置（apiKey / baseUrl / timeout 等），
 * 支持多模型条目各自配置不同的 API 端点。
 *
 * @param deps - LLM 子功能依赖（含校验后配置）
 * @returns LLMProvider 实例
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function complete(deps: AILLMFunctionsDeps) {
 *   const provider = createOpenAIProvider(deps)
 *   const result = await provider.chat({ messages: [{ role: 'user', content: '你好' }] })
 *   if (!result.success) return result
 *   return result.data.choices[0]?.message.content
 * }
 * ```
 */
export function createOpenAIProvider(deps: AILLMFunctionsDeps): LLMProvider {
  const { config } = deps

  // 缓存客户端实例，按 apiKey+baseURL+timeout 复用，支持多端点并发调用
  const clientCache = new Map<string, OpenAI>()

  // 临时模型客户端缓存：与常驻 clientCache 隔离，带 TTL 过期（默认 10 分钟，见 LLMConfig.tempModelCacheTtl）
  const tempClientCache = new Map<string, { client: OpenAI, expiresAt: number }>()
  const tempCacheTtl = config.llm.tempModelCacheTtl ?? 600000

  function getClient(apiKey: string, baseURL: string, timeout: number): OpenAI {
    const key = `${apiKey}::${baseURL}::${timeout}`
    let client = clientCache.get(key)
    if (!client) {
      client = new OpenAI({ apiKey, baseURL, timeout })
      // 模型目录更新后旧客户端可能闲置，限制进程内保留的实例数。
      if (clientCache.size >= clientCacheLimit) {
        const oldestKey = clientCache.keys().next().value
        if (oldestKey !== undefined)
          clientCache.delete(oldestKey)
      }
      clientCache.set(key, client)
    }
    return client
  }

  /**
   * 获取临时模型客户端（带 TTL 过期）
   *
   * 每次调用惰性清理过期实例（无需定时器，避免 close 清理负担）。
   * 命中未过期缓存直接复用；否则创建新实例并记录过期时间（自创建起 `tempCacheTtl` 毫秒）。
   */
  function getTempClient(apiKey: string, baseURL: string, timeout: number): OpenAI {
    const now = Date.now()
    // 惰性清理过期实例，避免缓存无限增长
    for (const [k, v] of tempClientCache) {
      if (v.expiresAt <= now)
        tempClientCache.delete(k)
    }
    const key = `${apiKey}::${baseURL}::${timeout}`
    const cached = tempClientCache.get(key)
    if (cached)
      return cached.client
    const client = new OpenAI({ apiKey, baseURL, timeout })
    tempClientCache.set(key, { client, expiresAt: now + tempCacheTtl })
    return client
  }

  function resolveClient(llmConfig: LLMConfig, requestModel?: string, tempModel?: TempModelConfig): HaiResult<ResolvedClient> {
    if (tempModel)
      return resolveTempClient(llmConfig, tempModel)
    const resolvedResult = resolveModelEntry(llmConfig, 'chat', requestModel, {
      missingApiKeyMessage: aiM('ai_configError', {
        params: { error: 'API Key is required for chat' },
      }),
    })
    if (!resolvedResult.success)
      return resolvedResult
    const { apiKey, baseUrl, timeout, model, protocol: api, maxTokens, temperature } = resolvedResult.data
    // 本 Provider 覆盖 OpenAI 原生的两种协议；anthropic 由路由层分派到 Anthropic Provider
    const resolvedApi = api === 'responses'
      ? 'responses'
      : 'chat'
    return core.ok({
      client: getClient(apiKey ?? '', baseUrl, timeout),
      model,
      baseUrl,
      protocol: resolvedApi,
      maxTokens,
      temperature,
    })
  }

  /**
   * 解析临时模型客户端
   *
   * 临时模型字段优先，未指定时回退到全局 LLM 配置 / 环境变量；
   * `maxTokens` / `temperature` 作为请求未显式指定时的回填默认值返回。
   */
  function resolveTempClient(llmConfig: LLMConfig, tempModel: TempModelConfig): HaiResult<ResolvedClient> {
    const apiKey = tempModel.apiKey ?? llmConfig.apiKey ?? (process.env.HAI_AI_LLM_APIKEY?.trim() || process.env.OPENAI_API_KEY)
    if (!apiKey) {
      return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_configError', {
        params: { error: 'API Key is required for temp model' },
      }))
    }
    const baseUrl = tempModel.baseUrl ?? llmConfig.baseUrl ?? (process.env.HAI_AI_LLM_BASEURL?.trim() || process.env.OPENAI_BASE_URL) ?? 'https://api.openai.com/v1'
    const timeout = tempModel.timeout ?? llmConfig.timeout ?? 60000
    const api = (tempModel.protocol ?? llmConfig.protocol) === 'responses'
      ? 'responses'
      : 'chat'
    return core.ok({
      client: getTempClient(apiKey, baseUrl, timeout),
      model: tempModel.model,
      baseUrl,
      protocol: api,
      maxTokens: tempModel.maxTokens ?? llmConfig.maxTokens,
      temperature: tempModel.temperature ?? llmConfig.temperature,
    })
  }

  function buildChatParams(request: ChatCompletionRequest, resolved: ResolvedClient): OpenAI.Chat.ChatCompletionCreateParamsNonStreaming {
    const { objectId: _objectId, sessionId: _sessionId, tempModel: _tempModel, enablePersist: _enablePersist, signal: _signal, max_tokens, max_completion_tokens, temperature, ...openaiRequest } = request
    const outputBudget = max_completion_tokens ?? max_tokens ?? resolved.maxTokens
    const sampling = temperature === undefined
      ? resolved.temperature
      : temperature
    const useCompletionBudget = max_completion_tokens != null || (max_tokens == null && URL.parse(resolved.baseUrl)?.hostname === 'api.openai.com')
    return {
      ...openaiRequest,
      messages: request.messages.map(toOpenAIMessage),
      model: resolved.model,
      ...(useCompletionBudget
        ? { max_completion_tokens: outputBudget }
        : { max_tokens: outputBudget }),
      ...(sampling == null
        ? {}
        : { temperature: sampling }),
      stream: false,
    }
  }

  /**
   * 构建 Responses API 请求参数（非流式基础形状）
   *
   * 将 Chat Completions 语义映射到 Responses：messages→input、max_tokens→max_output_tokens、
   * response_format→text.format，并映射 Responses 的工具定义及工具选择。
   */
  function buildResponsesParams(
    request: ChatCompletionRequest,
    resolved: ResolvedClient,
  ): HaiResult<OpenAI.Responses.ResponseCreateParamsNonStreaming> {
    const { response_format: responseFormat } = request
    let format: OpenAI.Responses.ResponseFormatTextConfig | undefined
    if (responseFormat?.type === 'json_schema') {
      const { json_schema: jsonSchema } = responseFormat
      if (!jsonSchema?.schema)
        return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_llmResponsesSchemaRequired'))
      const { name, schema, description, strict } = jsonSchema
      format = {
        type: 'json_schema',
        name,
        schema,
        description,
        strict,
      }
    }
    else {
      format = responseFormat
    }

    const maxOutput = request.max_completion_tokens ?? request.max_tokens ?? resolved.maxTokens
    const temperature = request.temperature === undefined
      ? resolved.temperature
      : request.temperature
    const choice = request.tool_choice
    let toolChoice: OpenAI.Responses.ResponseCreateParamsNonStreaming['tool_choice']
    if (typeof choice === 'string')
      toolChoice = choice
    else if (choice?.type === 'function')
      toolChoice = { type: 'function', name: choice.function.name }
    else if (choice)
      return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_llmUnsupportedToolChoice'))
    const tools = toResponsesTools(request.tools)
    return core.ok({
      model: resolved.model,
      input: toResponsesInput(request.messages),
      ...(format
        ? {
            text: { format },
          }
        : {}),
      max_output_tokens: maxOutput,
      ...(temperature != null
        ? { temperature }
        : {}),
      ...(request.top_p != null
        ? { top_p: request.top_p }
        : {}),
      ...(tools
        ? { tools }
        : {}),
      ...(toolChoice
        ? { tool_choice: toolChoice }
        : {}),
      stream: false,
    })
  }

  return {
    async chat(request, llmConfig = config.llm): Promise<HaiResult<ChatCompletionResponse>> {
      const clientResult = resolveClient(llmConfig, request.model, request.tempModel)
      if (!clientResult.success)
        return clientResult
      const resolved = clientResult.data
      const { client, model, protocol: api } = resolved
      const { signal } = request
      try {
        // Responses API 分支：转换请求/响应形状，对调用方透明
        if (api === 'responses') {
          const params = buildResponsesParams(request, resolved)
          if (!params.success)
            return params
          const response = await client.responses.create(params.data, { signal })
          if (response.status === 'failed' || response.status === 'cancelled')
            return core.err(HaiAIError.API_ERROR, aiM('ai_llmUpstreamFailed'))
          return core.ok(responsesToChatResponse(response, model))
        }

        const params = buildChatParams(request, resolved)
        // 仅在存在取消信号时传入请求选项，避免无谓的第二参数
        const response = signal
          ? await client.chat.completions.create(params, { signal })
          : await client.chat.completions.create(params)
        return core.ok(response)
      }
      catch (error) {
        const mapped = toAIError(error)
        return core.err(mapped.def, mapped.message, mapped.cause)
      }
    },

    async* chatStream(request, llmConfig = config.llm): AsyncIterable<ChatCompletionChunk> {
      const clientResult = resolveClient(llmConfig, request.model, request.tempModel)
      if (!clientResult.success)
        throw new Error(clientResult.error.message)
      const resolved = clientResult.data
      const { client, model, protocol: api } = resolved
      const { signal } = request

      // Responses 要求独立终态；只有 SSE 正常结束不能证明响应生成完成。
      if (api === 'responses') {
        const params = buildResponsesParams(request, resolved)
        if (!params.success)
          throw new Error(params.error.message)
        const responsesStream = await client.responses.create(
          {
            ...params.data,
            stream: true,
          },
          { signal },
        )
        for await (const event of responsesStream) {
          if (event.type === 'response.failed' || event.type === 'error')
            throw new Error(aiM('ai_llmUpstreamFailed'))
          const chunk = responsesEventToChunk(event, model)
          if (chunk)
            yield chunk
          if (event.type === 'response.completed' || event.type === 'response.incomplete')
            return
        }
        signal?.throwIfAborted()
        throw new Error(aiM('ai_llmStreamIncomplete'))
      }

      const params: OpenAI.Chat.ChatCompletionCreateParamsStreaming = {
        ...buildChatParams(request, resolved),
        stream: true,
      }
      const stream = signal
        ? await client.chat.completions.create(params, { signal })
        : await client.chat.completions.create(params)
      for await (const chunk of stream) {
        yield chunk
      }
    },

    async listModels(llmConfig = config.llm): Promise<HaiResult<string[]>> {
      const clientResult = resolveClient(llmConfig)
      if (!clientResult.success)
        return clientResult
      const { client } = clientResult.data
      try {
        const response = await client.models.list()
        const models = response.data.map((m: { id: string }) => m.id)
        return core.ok(models)
      }
      catch (error) {
        const mapped = toAIError(error)
        return core.err(mapped.def, mapped.message, mapped.cause)
      }
    },
  }
}
