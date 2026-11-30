/**
 * @h-ai/ai — Retrieval 子功能实现
 *
 * 基于向量数据库 (@h-ai/vecdb) 和 Embedding 实现的检索功能。
 * @module ai-retrieval-functions
 */

import type { HaiResult } from '@h-ai/core'

import type { EmbeddingOperations } from '../embedding/ai-embedding-types.js'
import type { AIResourceRegistry } from '../registry/ai-registry-types.js'
import type { RerankOperations } from '../rerank/ai-rerank-types.js'
import type { AIRelStore, AIStoreProvider, KnowledgeStore } from '../store/ai-store-types.js'

import type {
  Citation,
  RetrievalOperations,
  RetrievalRequest,
  RetrievalResult,
  RetrievalResultItem,
  RetrievalSource,
} from './ai-retrieval-types.js'
import { core } from '@h-ai/core'

import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'

const logger = core.logger.child({ module: 'ai', scope: 'retrieval' })

/**
 * 创建 Retrieval 操作接口
 *
 * @param embeddingOps - Embedding 操作（用于将查询文本向量化）
 * @param storeProvider - 存储 Provider（用于按 collection 创建向量存储实例）
 * @param sourceStore - 检索源持久化存储（支持分布式一致）
 * @param rerankOps - 可选重排序操作
 * @param registry - 配置和数据库合并的检索源目录
 * @param registry.operations - 注册和移除检索源的公开目录操作
 * @param registry.values - 读取当前有效的检索源
 * @param knowledgeStore - 可选知识库，负责受管理集合的发布可见性
 * @returns RetrievalOperations 实例
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function retrieve(embedding: EmbeddingOperations, provider: AIStoreProvider, sources: AIRelStore<RetrievalSource>) {
 *   const retrieval = createRetrievalOperations(embedding, provider, sources)
 *   const registered = await retrieval.addSource({ id: 'docs', collection: 'documents', name: '项目文档' })
 *   if (!registered.success) return registered
 *   return await retrieval.retrieve({ query: '项目介绍', sources: ['docs'], topK: 5 })
 * }
 * ```
 */
export function createRetrievalOperations(
  embeddingOps: EmbeddingOperations,
  storeProvider: AIStoreProvider,
  sourceStore: AIRelStore<RetrievalSource>,
  rerankOps?: RerankOperations | null,
  registry?: { operations: AIResourceRegistry<RetrievalSource>, values: () => Promise<RetrievalSource[]> },
  knowledgeStore?: Pick<KnowledgeStore, 'collectionExists' | 'searchVectors' | 'searchManagedVectors'>,
): RetrievalOperations {
  // vectorStore 实例缓存（按 collection 复用，避免每次检索都创建新实例）
  const vectorStoreCache = new Map<string, ReturnType<AIStoreProvider['createVectorStore']>>()
  function getVectorStore(collection: string) {
    let store = vectorStoreCache.get(collection)
    if (!store) {
      store = storeProvider.createVectorStore(collection)
      vectorStoreCache.set(collection, store)
    }
    return store
  }

  async function searchManaged(...args: Parameters<KnowledgeStore['searchVectors']>) {
    if (!knowledgeStore)
      return undefined
    if (knowledgeStore.searchManagedVectors)
      return knowledgeStore.searchManagedVectors(...args)
    return await knowledgeStore.collectionExists(args[0])
      ? knowledgeStore.searchVectors(...args)
      : undefined
  }

  return {
    /**
     * 注册检索源
     *
     * 将配置好的检索源持久化到 store，后续 `retrieve` 时根据 source.id 匹配。
     * 同一 id 不可重复注册，重复调用返回错误。
     *
     * @param source - 检索源配置（id、collection、描述等）
     * @returns `ok(undefined)` 注册成功；`err` 含错误码 `RETRIEVAL_FAILED`（重复注册）
     */
    async addSource(source: RetrievalSource): Promise<HaiResult<void>> {
      if (registry) {
        const result = await registry.operations.register(source)
        return result.success
          ? core.ok(undefined)
          : result
      }
      const existing = await sourceStore.get(source.id)
      if (existing) {
        return core.err(HaiAIError.RETRIEVAL_FAILED, aiM('ai_internalError', {
          params: { error: `Source '${source.id}' already exists` },
        }))
      }
      await sourceStore.save(source.id, source)
      logger.debug('Retrieval source added', { sourceId: source.id, collection: source.collection })
      return core.ok(undefined)
    },

    /**
     * 取消注册检索源
     *
     * 从 store 删除指定 id 的检索源。源不存在时返回 `RETRIEVAL_SOURCE_NOT_FOUND` 错误。
     *
     * @param sourceId - 检索源的唯一标识
     * @returns `ok(undefined)` 删除成功；`err` 含错误码 `RETRIEVAL_SOURCE_NOT_FOUND`
     */
    async removeSource(sourceId: string): Promise<HaiResult<void>> {
      if (registry)
        return registry.operations.remove(sourceId)
      const existing = await sourceStore.get(sourceId)
      if (!existing) {
        return core.err(HaiAIError.RETRIEVAL_SOURCE_NOT_FOUND, aiM('ai_internalError', {
          params: { error: `Source '${sourceId}' not found` },
        }))
      }
      await sourceStore.remove(sourceId)
      logger.debug('Retrieval source removed', { sourceId })
      return core.ok(undefined)
    },

    /**
     * 列出所有已注册的检索源
     *
     * @returns 全部检索源数组（无源时返回空数组）
     */
    async listSources(): Promise<RetrievalSource[]> {
      return registry
        ? registry.values()
        : sourceStore.query({})
    },

    /**
     * 执行向量检索
     *
     * 流程：
     * 1. 将 `request.query` 向量化（Embedding）
     * 2. 对每个目标检索源并发执行向量近邻搜索
     * 3. 合并结果 → 按 score 降序 → 截取 topK
     *
     * @param request - 检索请求（query、可选 sources / topK / minScore 等）
     * @returns `ok(RetrievalResult)` 含检索项列表与引用信息；无源时返回 `RETRIEVAL_SOURCE_NOT_FOUND` 错误
     */
    async retrieve(request: RetrievalRequest): Promise<HaiResult<RetrievalResult>> {
      const startTime = Date.now()

      try {
        // 与 list/get 使用相同合并清单，确保配置优先且数据库墓碑不会继续参与检索。
        const targetSources = registry
          ? (await registry.values()).filter(source => !request.sources?.length || request.sources.includes(source.id))
          : await sourceStore.query(
              request.sources?.length
                ? {
                    where: {
                      id: { $in: request.sources },
                    },
                  }
                : {},
            )
        if (targetSources.length === 0) {
          return core.err(HaiAIError.RETRIEVAL_SOURCE_NOT_FOUND, aiM('ai_internalError', {
            params: { error: 'No retrieval sources configured' },
          }))
        }

        // 向量化查询文本
        const embedResult = await embeddingOps.embedText(request.query)
        if (!embedResult.success) {
          return core.err(HaiAIError.RETRIEVAL_FAILED, aiM('ai_internalError', {
            params: { error: 'Failed to embed query' },
          }), embedResult.error)
        }

        const queryVector = embedResult.data

        // 并发查询所有源
        const allItems: RetrievalResultItem[] = []

        const searchPromises = targetSources.map(async (source) => {
          const topK = request.topK ?? source.topK ?? 5
          const minScore = request.minScore ?? source.minScore

          const options = {
            topK,
            minScore,
            filter: source.filter,
          }
          let searchResults = await searchManaged(source.collection, queryVector, options)
          if (searchResults === undefined) {
            const raw = await getVectorStore(source.collection).search(queryVector, options)
            // 普通向量查询期间可能完成 Knowledge 注册并写入暂存记录，返回前复查归属。
            searchResults = await searchManaged(source.collection, queryVector, options) ?? raw
          }

          for (const item of searchResults) {
            // 从向量记录 metadata 构建结构化信源引用
            const citation: Citation = {
              documentId: item.metadata?.documentId as string | undefined,
              title: item.metadata?.title as string | undefined ?? source.name,
              url: item.metadata?.url as string | undefined ?? source.url,
              position: item.metadata?.position as string | undefined,
              chunkId: item.id,
              collection: source.collection,
            }

            allItems.push({
              id: item.id,
              content: item.content ?? '',
              score: item.score,
              sourceId: source.id,
              metadata: item.metadata,
              citation,
            })
          }
        })

        await Promise.all(searchPromises)

        // 可选：Rerank 重排序
        if (request.enableRerank && rerankOps && allItems.length > 0) {
          const rerankResult = await rerankOps.rerank({
            query: request.query,
            documents: allItems.map(item => item.content),
            model: request.rerankModel,
            topN: request.topK ?? 10,
            returnDocuments: false,
          })
          if (rerankResult.success) {
            const reranked = rerankResult.data.results
              .map(r => ({ ...allItems[r.index], score: r.relevanceScore }))
            allItems.length = 0
            allItems.push(...reranked)
          }
          else {
            logger.warn('Rerank failed, falling back to vector scores', { error: rerankResult.error })
          }
        }

        // 按分数降序排列
        allItems.sort((a, b) => b.score - a.score)

        // 限制总数（取全局 topK 或所有结果）
        const topK = request.topK ?? 10
        const limitedItems = allItems.slice(0, topK)

        const duration = Date.now() - startTime
        logger.trace('Retrieval completed', { queryLength: request.query.length, resultCount: limitedItems.length, duration })

        return core.ok({
          items: limitedItems,
          query: request.query,
          duration,
        })
      }
      catch (error) {
        logger.error('Retrieval failed', { error })
        return core.err(HaiAIError.RETRIEVAL_FAILED, aiM('ai_internalError', {
          params: {
            error: String(error),
          },
        }), error)
      }
    },
  }
}
