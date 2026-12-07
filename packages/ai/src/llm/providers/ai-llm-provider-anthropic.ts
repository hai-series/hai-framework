/**
 * @h-ai/ai — LLM Provider: Anthropic Messages API 实现
 *
 * 通过原生 `fetch` 直连 Anthropic Messages API（`/v1/messages`），无需引入 SDK，
 * 天然支持 `AbortSignal` 取消。将框架统一的 Chat Completions 请求/响应形状与
 * Anthropic 协议互相转换，使 `ai.llm.chat/chatStream` 的调用方无需感知底层协议差异。
 *
 * 流式与完整响应均映射文本、工具调用和用量。
 * @module ai-llm-provider-anthropic
 */

import type { HaiErrorDef, HaiResult } from '@h-ai/core'
import type { LLMConfig } from '../../ai-config.js'
import type { ChatCompletionChoice, ChatCompletionChunk, ChatCompletionDelta, ChatCompletionRequest, ChatCompletionResponse, ChatMessage, TempModelConfig, TokenUsage, ToolCall, ToolDefinition } from '../ai-llm-types.js'

import type { AILLMFunctionsDeps, LLMProvider } from './ai-llm-provider-types.js'
import process from 'node:process'
import { core } from '@h-ai/core'

import { selectLLMModel } from '../../ai-config.js'
import { aiM } from '../../ai-i18n.js'
import { HaiAIError } from '../../ai-types.js'
import { readSSEStream } from '../ai-llm-stream.js'

const ANTHROPIC_VERSION = '2023-06-01'
const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com'
const DEFAULT_MAX_TOKENS = 4096

// ─── Anthropic REST 形状（无 SDK，最小类型定义） ───

/**
 * Anthropic 原生文本内容块。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const block: AnthropicTextBlock = { type: 'text', text: '你好' }
 * const text = block.text
 * ```
 */
interface AnthropicTextBlock { type: 'text', text: string }
/**
 * Anthropic 工具调用块；input 保留未知结构，由工具 Schema 边界校验。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const block: AnthropicToolUseBlock = { type: 'tool_use', id: 'call-1', name: 'weather', input: { city: '北京' } }
 * const callId = block.id
 * ```
 */
interface AnthropicToolUseBlock { type: 'tool_use', id: string, name: string, input: unknown }
/**
 * Anthropic 工具结果块，通过 tool_use_id 关联先前调用。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const block: AnthropicToolResultBlock = { type: 'tool_result', tool_use_id: 'call-1', content: '晴' }
 * const message: AnthropicMessage = { role: 'user', content: [block] }
 * ```
 */
interface AnthropicToolResultBlock { type: 'tool_result', tool_use_id: string, content: string }
/**
 * 本适配器消费的 Anthropic 文本、工具调用和工具结果联合类型。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function text(block: AnthropicContentBlock) {
 *   if (block.type === 'text') return block.text
 *   if (block.type === 'tool_result') return block.content
 *   return block.name
 * }
 * ```
 */
type AnthropicContentBlock = AnthropicTextBlock | AnthropicToolUseBlock | AnthropicToolResultBlock

/**
 * Anthropic messages 项；系统与开发者指令由适配器移入顶层 system。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const message: AnthropicMessage = { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-1', content: '晴' }] }
 * const role = message.role
 * ```
 */
interface AnthropicMessage { role: 'user' | 'assistant', content: string | AnthropicContentBlock[] }

/**
 * 发送给 Anthropic 的工具定义，参数使用 JSON Schema。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const tool: AnthropicTool = { name: 'weather', description: '查询天气', input_schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } }
 * const schema = tool.input_schema
 * ```
 */
interface AnthropicTool { name: string, description?: string, input_schema: Record<string, unknown> }

/**
 * Anthropic Messages API 请求体；凭据只进入请求头，不写入此结构。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const request: AnthropicRequest = { model: 'claude-sonnet-4-5', max_tokens: 1024, messages: [{ role: 'user', content: '你好' }], stream: false }
 * const body = JSON.stringify(request)
 * ```
 */
interface AnthropicRequest {
  model: string
  max_tokens: number
  messages: AnthropicMessage[]
  system?: string
  temperature?: number
  top_p?: number
  tools?: AnthropicTool[]
  tool_choice?: { type: 'auto' | 'none' | 'any' } | { type: 'tool', name: string }
  stream?: boolean
}

/**
 * Anthropic 返回的输入与输出 token 计数。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const usage: AnthropicUsage = { input_tokens: 10, output_tokens: 5 }
 * const totalTokens = usage.input_tokens + usage.output_tokens
 * ```
 */
interface AnthropicUsage { input_tokens: number, output_tokens: number }

/**
 * Anthropic 非流式响应的最小消费形状，保留工具块与 token 用量。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const response: AnthropicResponse = { id: 'message-1', model: 'claude-sonnet-4-5', content: [{ type: 'text', text: '你好' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } }
 * const text = response.content.filter(block => block.type === 'text').map(block => block.text).join('')
 * ```
 */
interface AnthropicResponse {
  id: string
  model: string
  content: AnthropicContentBlock[]
  stop_reason: string | null
  usage: AnthropicUsage
}

/**
 * 已解析的 Anthropic 端点参数
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function endpoint(secret: string): ResolvedAnthropic {
 *   return { apiKey: secret, baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5', maxTokens: 1024, temperature: null, timeout: 30_000 }
 * }
 * ```
 */
interface ResolvedAnthropic {
  apiKey: string
  baseUrl: string
  model: string
  maxTokens: number
  temperature: number | null
  timeout: number
}

// ─── 辅助转换 ───

/** 从消息内容提取纯文本（字符串直接返回，多模态数组拼接 text 片段，忽略 refusal 等非文本块） */
function contentToText(content: unknown): string {
  if (typeof content === 'string')
    return content
  if (Array.isArray(content)) {
    return content.map(part => (isRecord(part) && part.type === 'text' && typeof part.text === 'string'
      ? part.text
      : '')).filter(Boolean).join('')
  }
  return ''
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * 将框架消息转换为 Anthropic messages + 顶层 system
 *
 * - system / developer 消息合并为顶层 `system` 字符串
 * - assistant 的 `tool_calls` 转 tool_use 块；tool 消息转 tool_result 块
 * - 连续同角色消息各自成条（Anthropic 允许交替，SDK 侧一般无强约束）
 */
function toAnthropicMessages(messages: ChatMessage[]): { messages: AnthropicMessage[], system?: string } {
  const systemParts: string[] = []
  const result: AnthropicMessage[] = []

  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') {
      const text = contentToText(message.content)
      if (text)
        systemParts.push(text)
      continue
    }

    if (message.role === 'tool') {
      result.push({
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: message.tool_call_id,
            content: contentToText(message.content),
          },
        ],
      })
      continue
    }

    if (message.role === 'assistant') {
      const blocks: AnthropicContentBlock[] = []
      const text = contentToText(message.content)
      if (text)
        blocks.push({ type: 'text', text })
      if (message.tool_calls) {
        for (const call of message.tool_calls) {
          if (call.type === 'function') {
            let input: unknown = {}
            try {
              input = call.function.arguments
                ? JSON.parse(call.function.arguments)
                : {}
            }
            catch {
              input = {}
            }
            blocks.push({
              type: 'tool_use',
              id: call.id,
              name: call.function.name,
              input,
            })
          }
        }
      }
      result.push({
        role: 'assistant',
        content: blocks.length > 0
          ? blocks
          : (text || ''),
      })
      continue
    }

    // user
    result.push({
      role: 'user',
      content: contentToText(message.content),
    })
  }

  return {
    messages: result,
    system: systemParts.length > 0
      ? systemParts.join('\n\n')
      : undefined,
  }
}

/** 将 Chat Completions 工具定义转换为 Anthropic 工具定义 */
function toAnthropicTools(tools?: ToolDefinition[]): AnthropicTool[] | undefined {
  if (!tools || tools.length === 0)
    return undefined
  const mapped: AnthropicTool[] = []
  for (const tool of tools) {
    if (tool.type !== 'function')
      continue
    mapped.push({
      name: tool.function.name,
      description: tool.function.description ?? undefined,
      input_schema: (tool.function.parameters ?? { type: 'object', properties: {} }) as Record<string, unknown>,
    })
  }
  return mapped.length > 0
    ? mapped
    : undefined
}

/** 将 Anthropic stop_reason 映射为 Chat Completions finish_reason */
function mapStopReason(stopReason: string | null, hasToolUse: boolean): ChatCompletionChoice['finish_reason'] {
  if (stopReason === 'max_tokens' || stopReason === 'model_context_window_exceeded')
    return 'length'
  if (stopReason === 'refusal')
    return 'content_filter'
  if (hasToolUse || stopReason === 'tool_use')
    return 'tool_calls'
  return 'stop'
}

/** 将 Anthropic 响应转换为 Chat Completions 响应形状 */
function toChatResponse(response: AnthropicResponse, model: string): ChatCompletionResponse {
  const textParts: string[] = []
  const toolCalls: ToolCall[] = []
  for (const block of response.content) {
    if (block.type === 'text') {
      textParts.push(block.text)
    }
    else if (block.type === 'tool_use') {
      toolCalls.push({
        id: block.id,
        type: 'function',
        function: {
          name: block.name,
          arguments: JSON.stringify(block.input ?? {}),
        },
      })
    }
  }
  const text = textParts.join('')

  return {
    id: response.id,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: response.model ?? model,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: toolCalls.length > 0 && text.length === 0
            ? null
            : text,
          refusal: null,
          ...(toolCalls.length > 0
            ? { tool_calls: toolCalls }
            : {}),
        },
        finish_reason: mapStopReason(response.stop_reason, toolCalls.length > 0),
        logprobs: null,
      },
    ],
    usage: {
      prompt_tokens: response.usage.input_tokens,
      completion_tokens: response.usage.output_tokens,
      total_tokens: response.usage.input_tokens + response.usage.output_tokens,
    },
  }
}

/** 构造文本、工具或终态流块。 */
function streamChunk(id: string, model: string, delta: ChatCompletionDelta, finishReason: ChatCompletionChunk['choices'][number]['finish_reason'] = null, usage?: TokenUsage): ChatCompletionChunk {
  return {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        index: 0,
        delta,
        finish_reason: finishReason,
        logprobs: null,
      },
    ],
    ...(usage && { usage }),
  }
}

// ─── 工厂 ───

/**
 * 创建 Anthropic LLM Provider
 *
 * @param deps - LLM 子功能依赖（含校验后配置）
 * @returns LLMProvider 实例
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function complete(deps: AILLMFunctionsDeps) {
 *   const provider = createAnthropicProvider(deps)
 *   const result = await provider.chat({ messages: [{ role: 'user', content: '你好' }] })
 *   if (!result.success) return result
 *   return result.data.choices[0]?.message.content
 * }
 * ```
 */
export function createAnthropicProvider(deps: AILLMFunctionsDeps): LLMProvider {
  const { config } = deps

  /**
   * 解析 Anthropic 端点参数
   *
   * 默认协议为 Anthropic 时使用全局标准配置与 HAI_AI_LLM_BASEURL；
   * 混合模型池中的 Anthropic 条目不继承 OpenAI 的全局端点，最后使用厂商变量兜底。
   */
  function resolveAnthropic(llmConfig: LLMConfig, requestModel?: string, tempModel?: TempModelConfig): HaiResult<ResolvedAnthropic> {
    const selected = tempModel
      ? { entry: undefined, model: tempModel.model }
      : selectLLMModel(llmConfig, 'chat', requestModel)
    const { entry, model } = selected
    const apiKey = tempModel?.apiKey ?? entry?.apiKey ?? llmConfig.apiKey ?? (process.env.HAI_AI_LLM_APIKEY?.trim() || process.env.ANTHROPIC_API_KEY)
    if (!apiKey) {
      return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_configError', {
        params: { error: 'API Key is required for Anthropic' },
      }))
    }
    const globalBaseUrl = llmConfig.protocol === 'anthropic'
      ? llmConfig.baseUrl ?? (process.env.HAI_AI_LLM_BASEURL?.trim() || undefined)
      : undefined
    const configuredBaseUrl = tempModel?.baseUrl ?? entry?.baseUrl ?? globalBaseUrl ?? process.env.ANTHROPIC_BASE_URL ?? DEFAULT_ANTHROPIC_BASE_URL
    let baseUrlEnd = configuredBaseUrl.length
    while (baseUrlEnd > 0 && configuredBaseUrl[baseUrlEnd - 1] === '/')
      baseUrlEnd--
    const baseUrl = configuredBaseUrl.slice(0, baseUrlEnd)
    const temperature = tempModel?.temperature ?? entry?.temperature
    return core.ok({
      apiKey,
      baseUrl,
      model,
      maxTokens: tempModel?.maxTokens ?? entry?.maxTokens ?? llmConfig.maxTokens ?? DEFAULT_MAX_TOKENS,
      temperature: temperature === undefined
        ? llmConfig.temperature
        : temperature,
      timeout: tempModel?.timeout ?? entry?.timeout ?? llmConfig.timeout ?? 60000,
    })
  }

  /** 构造 Anthropic 请求体 */
  function buildRequest(request: ChatCompletionRequest, resolved: ResolvedAnthropic, stream: boolean): HaiResult<AnthropicRequest> {
    const { messages, system } = toAnthropicMessages(request.messages)
    const temperature = request.temperature === undefined
      ? resolved.temperature
      : request.temperature
    const tools = toAnthropicTools(request.tools)
    const choice = request.tool_choice
    let toolChoice: AnthropicRequest['tool_choice']
    if (typeof choice === 'string') {
      toolChoice = {
        type: choice === 'required'
          ? 'any'
          : choice,
      }
    }
    else if (choice?.type === 'function') {
      toolChoice = { type: 'tool', name: choice.function.name }
    }
    else if (choice) {
      return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_llmUnsupportedToolChoice'))
    }
    return core.ok({
      model: resolved.model,
      max_tokens: request.max_completion_tokens ?? request.max_tokens ?? resolved.maxTokens,
      messages,
      ...(system
        ? { system }
        : {}),
      ...(temperature != null
        ? { temperature }
        : {}),
      ...(request.top_p != null
        ? { top_p: request.top_p }
        : {}),
      ...(tools && { tools }),
      ...(toolChoice && { tool_choice: toolChoice }),
      stream,
    })
  }

  /** 发送 fetch 请求并统一超时/取消/错误处理 */
  async function post(resolved: ResolvedAnthropic, body: AnthropicRequest, signal?: AbortSignal): Promise<Response> {
    // 信号覆盖正文消费，不能在只收到响应头时就解除总超时。
    const timeout = AbortSignal.timeout(resolved.timeout)
    return fetch(`${resolved.baseUrl}/v1/messages`, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'content-type': 'application/json',
        'x-api-key': resolved.apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
      },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, timeout])
        : timeout,
    })
  }

  /** 将 HTTP 错误状态映射为标准错误定义 */
  function httpError(status: number, detail: string): { def: HaiErrorDef, message: string } {
    if (status === 429)
      return { def: HaiAIError.RATE_LIMITED, message: detail }
    if (status === 404)
      return { def: HaiAIError.MODEL_NOT_FOUND, message: detail }
    if (status === 400)
      return { def: HaiAIError.INVALID_REQUEST, message: detail }
    return { def: HaiAIError.API_ERROR, message: detail }
  }

  return {
    async chat(request, llmConfig = config.llm): Promise<HaiResult<ChatCompletionResponse>> {
      const resolvedResult = resolveAnthropic(llmConfig, request.model, request.tempModel)
      if (!resolvedResult.success)
        return resolvedResult
      const resolved = resolvedResult.data
      try {
        const body = buildRequest(request, resolved, false)
        if (!body.success)
          return body
        const res = await post(resolved, body.data, request.signal)
        if (!res.ok) {
          const detail = await res.text().catch(() => res.statusText)
          const mapped = httpError(res.status, detail.slice(0, 500))
          return core.err(mapped.def, mapped.message, { status: res.status })
        }
        const data = await res.json() as AnthropicResponse
        return core.ok(toChatResponse(data, resolved.model))
      }
      catch (error) {
        if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
          return core.err(HaiAIError.TIMEOUT, aiM('ai_requestTimeout'), { message: error.message })
        return core.err(HaiAIError.INTERNAL_ERROR, aiM('ai_internalError', {
          params: {
            error: error instanceof Error
              ? error.message
              : 'Unknown error',
          },
        }), error)
      }
    },

    async* chatStream(request, llmConfig = config.llm): AsyncIterable<ChatCompletionChunk> {
      const resolvedResult = resolveAnthropic(llmConfig, request.model, request.tempModel)
      if (!resolvedResult.success)
        throw new Error(resolvedResult.error.message)
      const resolved = resolvedResult.data

      const body = buildRequest(request, resolved, true)
      if (!body.success)
        throw new Error(body.error.message)
      const res = await post(resolved, body.data, request.signal)
      if (!res.ok || !res.body) {
        const detail = await res.text().catch(() => res.statusText)
        throw new Error(`Anthropic stream failed (${res.status}): ${detail.slice(0, 300)}`)
      }

      let id = resolved.model
      let model = resolved.model
      let promptTokens = 0
      let outputTokens = 0
      let hasUsage = false
      let stopReason: string | null = null
      let hasToolUse = false
      const toolInputs = new Map<number, string>()
      for await (const event of readSSEStream(res, request.signal)) {
        if (!event.data)
          continue
        let payload: {
          type?: string
          index?: number
          content_block?: AnthropicContentBlock
          delta?: { type?: string, text?: string, partial_json?: string, stop_reason?: string }
          usage?: Partial<AnthropicUsage>
          message?: { id?: string, model?: string, usage?: Partial<AnthropicUsage> }
        }
        try {
          payload = event.data === '[DONE]'
            ? { type: 'message_stop' }
            : JSON.parse(event.data)
        }
        catch {
          continue
        }
        if (payload.type === 'error')
          throw new Error(aiM('ai_llmUpstreamFailed'))
        if (payload.type === 'message_start') {
          id = payload.message?.id ?? id
          model = payload.message?.model ?? model
          hasUsage = !!payload.message?.usage
          promptTokens = payload.message?.usage?.input_tokens ?? 0
          outputTokens = payload.message?.usage?.output_tokens ?? 0
        }
        if (payload.type === 'message_delta') {
          stopReason = payload.delta?.stop_reason ?? stopReason
          hasUsage ||= !!payload.usage
          promptTokens = payload.usage?.input_tokens ?? promptTokens
          outputTokens = payload.usage?.output_tokens ?? outputTokens
        }
        if (payload.type === 'message_stop') {
          const usage = hasUsage
            ? { prompt_tokens: promptTokens, completion_tokens: outputTokens, total_tokens: promptTokens + outputTokens }
            : undefined
          yield streamChunk(id, model, {}, mapStopReason(stopReason, hasToolUse), usage)
          return
        }
        if (payload.type === 'content_block_delta' && payload.delta?.type === 'text_delta' && payload.delta.text) {
          yield streamChunk(id, model, { content: payload.delta.text })
        }
        const index = payload.index
        if (index === undefined)
          continue
        const block = payload.content_block
        if (payload.type === 'content_block_start' && block?.type === 'tool_use') {
          hasToolUse = true
          toolInputs.set(index, JSON.stringify(block.input ?? {}))
          yield streamChunk(id, model, {
            tool_calls: [
              {
                index,
                id: block.id,
                type: 'function',
                function: { name: block.name, arguments: '' },
              },
            ],
          })
        }
        else if (payload.type === 'content_block_delta' && payload.delta?.type === 'input_json_delta' && payload.delta.partial_json) {
          toolInputs.delete(index)
          yield streamChunk(id, model, {
            tool_calls: [
              {
                index,
                function: { arguments: payload.delta.partial_json },
              },
            ],
          })
        }
        else if (payload.type === 'content_block_stop') {
          const input = toolInputs.get(index)
          if (input) {
            toolInputs.delete(index)
            yield streamChunk(id, model, {
              tool_calls: [
                {
                  index,
                  function: { arguments: input },
                },
              ],
            })
          }
        }
      }
      throw new Error(aiM('ai_llmStreamIncomplete'))
    },

    async listModels(llmConfig = config.llm): Promise<HaiResult<string[]>> {
      // 返回当前配置下可通过此协议访问的模型。
      const models = new Set<string>()
      if (llmConfig.protocol === 'anthropic' && llmConfig.model)
        models.add(llmConfig.model)
      for (const entry of llmConfig.models ?? []) {
        if ((entry.protocol ?? llmConfig.protocol) === 'anthropic')
          models.add(entry.model)
      }
      return core.ok([...models])
    },
  }
}
