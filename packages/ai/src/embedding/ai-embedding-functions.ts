/**
 * @h-ai/ai — Embedding 子功能实现
 *
 * 基于 OpenAI Embeddings API 的向量嵌入实现。
 * @module ai-embedding-functions
 */

import type { HaiResult } from '@h-ai/core'

import type { AIConfig, EmbeddingConfig, LLMConfig, ResolvedModelConfig } from '../ai-config.js'

import type {
  EmbeddingOperations,
  EmbeddingRequest,
  EmbeddingResponse,
} from './ai-embedding-types.js'
import { core } from '@h-ai/core'
import OpenAI from 'openai'

import { aiM } from '../ai-i18n.js'
import { resolveModelEntry } from '../ai-model-env.js'
import { HaiAIError } from '../ai-types.js'

const logger = core.logger.child({ module: 'ai', scope: 'embedding' })

/**
 * 创建 Embedding 操作接口
 *
 * 提供文本向量嵌入能力，支持单条、批量和原始请求三种模式。
 * 内部复用同一个 OpenAI 客户端实例，批量请求按 batchSize 自动拆分。
 *
 * @param config - 校验后的 AI 配置（apiKey / baseUrl 来自 llm 配置，dimensions / batchSize 来自 embedding 配置）
 * @param loadModels - 每次请求读取相关模型配置，整个批次共用本次解析结果。
 * @returns EmbeddingOperations 实例（`embed` / `embedText` / `embedBatch`）
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function embed(config: AIConfig) {
 *   const embedding = createEmbeddingOperations(config)
 *   const result = await embedding.embedText('语义检索')
 *   if (!result.success) return result
 *   return result.data.length
 * }
 * ```
 */
export function createEmbeddingOperations(config: AIConfig, loadModels: (model?: string) => LLMConfig | Promise<LLMConfig> = () => config.llm): EmbeddingOperations {
  const embeddingConfig: EmbeddingConfig = config.embedding ?? { batchSize: 100 }

  /**
   * 缓存的 OpenAI 客户端实例（按 apiKey + baseURL + timeout 缓存，避免不同端点共用同一个客户端）
   */
  let cachedClient: OpenAI | null = null
  let cachedResolvedKey: string | undefined

  /**
   * 获取或创建 OpenAI 客户端（首次调用时初始化，后续复用同一实例）
   */
  function getOrCreateClient(resolved: ResolvedModelConfig) {
    const apiKey = resolved.apiKey
    const baseURL = resolved.baseUrl
    const timeout = resolved.timeout
    const cacheKey = `${apiKey}::${baseURL}::${timeout}`

    // 如果端点或超时配置变化，需要重建客户端
    if (cachedClient && cachedResolvedKey === cacheKey)
      return cachedClient

    cachedClient = new OpenAI({ apiKey, baseURL, timeout })
    cachedResolvedKey = cacheKey
    return cachedClient
  }

  /**
   * 调用 OpenAI Embeddings API（单次请求）
   */
  async function callEmbeddingAPI(request: EmbeddingRequest, resolved: ResolvedModelConfig): Promise<HaiResult<EmbeddingResponse>> {
    const input = Array.isArray(request.input)
      ? request.input
      : [request.input]

    try {
      const client = getOrCreateClient(resolved)

      const params: Parameters<typeof client.embeddings.create>[0] = {
        model: resolved.model,
        input,
      }

      if (request.dimensions ?? embeddingConfig.dimensions) {
        params.dimensions = request.dimensions ?? embeddingConfig.dimensions
      }

      const response = await client.embeddings.create(params)

      return core.ok({
        model: response.model,
        data: response.data.map(item => ({
          index: item.index,
          embedding: item.embedding,
        })),
        usage: {
          prompt_tokens: response.usage.prompt_tokens,
          total_tokens: response.usage.total_tokens,
        },
      })
    }
    catch (error) {
      logger.error('Embedding API call failed', { error })
      return core.err(HaiAIError.EMBEDDING_API_ERROR, aiM('ai_internalError', {
        params: {
          error: String(error),
        },
      }), error)
    }
  }

  /**
   * 对外统一嵌入入口：单条 / 批量都复用同一套分批逻辑
   */
  async function embedRequest(request: EmbeddingRequest): Promise<HaiResult<EmbeddingResponse>> {
    const resolved = resolveModelEntry(await loadModels(request.model), 'embedding', request.model, {
      missingApiKeyMessage: aiM('ai_configError', {
        params: { error: 'API Key is required for embedding' },
      }),
    })
    if (!resolved.success)
      return resolved
    const input = Array.isArray(request.input)
      ? request.input
      : [request.input]
    const batchSize = embeddingConfig.batchSize

    // 如果输入不超过 batchSize，直接调用
    if (input.length <= batchSize) {
      return callEmbeddingAPI(request, resolved.data)
    }

    // 批量处理：按 batchSize 分组
    const allData: EmbeddingResponse['data'] = []
    let totalPromptTokens = 0
    let totalTokens = 0
    let resultModel = ''

    for (let i = 0; i < input.length; i += batchSize) {
      const batch = input.slice(i, i + batchSize)
      const result = await callEmbeddingAPI({ ...request, input: batch }, resolved.data)
      if (!result.success)
        return result

      resultModel = result.data.model
      totalPromptTokens += result.data.usage.prompt_tokens
      totalTokens += result.data.usage.total_tokens

      // 调整 index 以反映全局位置
      for (const item of result.data.data) {
        allData.push({
          index: i + item.index,
          embedding: item.embedding,
        })
      }
    }

    return core.ok({
      model: resultModel,
      data: allData,
      usage: { prompt_tokens: totalPromptTokens, total_tokens: totalTokens },
    })
  }

  return {
    async embed(request: EmbeddingRequest): Promise<HaiResult<EmbeddingResponse>> {
      return embedRequest(request)
    },

    async embedText(text: string): Promise<HaiResult<number[]>> {
      const result = await embedRequest({ input: text })
      if (!result.success)
        return result
      const first = result.data.data.find(item => item.index === 0)
      if (!first) {
        return core.err(HaiAIError.EMBEDDING_API_ERROR, aiM('ai_internalError', {
          params: { error: 'Embedding result is empty' },
        }))
      }
      return core.ok(first.embedding)
    },

    async embedBatch(texts: string[]): Promise<HaiResult<number[][]>> {
      const result = await embedRequest({ input: texts })
      if (!result.success)
        return result
      const sorted = [...result.data.data].sort((a, b) => a.index - b.index)
      return core.ok(sorted.map(item => item.embedding))
    },
  }
}
