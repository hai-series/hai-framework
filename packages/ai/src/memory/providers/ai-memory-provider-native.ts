/**
 * @h-ai/ai — 原生记忆 Provider（hai 自研引擎）
 *
 * 基于 AIRelStore + AIVectorStore 抽象，复用 vecdb / reldb / LLM / Embedding 组件，
 * 提供记忆的提取、存储、检索与注入。`extract` 采用共享的 mem0 式批量合并
 * （ADD/UPDATE/DELETE/NONE），跨条去重并增量更新。
 *
 * 与 Mem0 数据格式 Provider（`ai-memory-provider-mem0.ts`）并列，二者实现同一
 * `MemoryOperations` 接口，通过 `memory.provider` 配置切换。
 * @module ai-memory-provider-native
 */

import type { HaiResult } from '@h-ai/core'

import type { MemoryConfig } from '../../ai-config.js'
import type { EmbeddingOperations } from '../../embedding/ai-embedding-types.js'
import type { ChatMessage, LLMOperations } from '../../llm/ai-llm-types.js'
import type { AIRelStore, AIVectorStore, StorePage, WhereClause } from '../../store/ai-store-types.js'
import type {
  MemoryAccessScope,
  MemoryClearOptions,
  MemoryCoreOperations,
  MemoryEntry,
  MemoryEntryInput,
  MemoryExtractOptions,
  MemoryInjectionOptions,
  MemoryListOptions,
  MemoryListPageOptions,
  MemoryRecallOptions,
  MemoryUpdateInput,
} from '../ai-memory-types.js'
import type { MemoryVectorScanState } from '../ai-memory-vector-scan.js'

import type { MemoryVectorJob, StoredMemory } from '../ai-memory-vector-sync.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { core } from '@h-ai/core'

import { aiM } from '../../ai-i18n.js'
import { HaiAIError } from '../../ai-types.js'
import { extractAndConsolidate } from '../ai-memory-consolidation.js'
import { injectRelevantMemories, isMemoryAccessDenied } from '../ai-memory-injection.js'
import { createMemoryVectorSync } from '../ai-memory-vector-sync.js'

const logger = core.logger.child({ module: 'ai', scope: 'memory-native' })

/** 记忆淘汰的时间窗口：超过 7 天的记忆 recency 分量衰减为 0。 */
const EVICTION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const EVICTION_CANDIDATES = 64

/**
 * 生成记忆条目唯一 ID
 *
 * 形如 `mem_<UUID>`，由关系存储作为业务记录主键。
 */
function generateId(): string {
  return `mem_${randomUUID()}`
}

/** 向量键留在持久层，公开记忆只返回调用方已有的字段。 */
function publicEntry({ vectorId: _vectorId, ...entry }: StoredMemory): MemoryEntry {
  return entry
}

/**
 * 计算两个等长向量的余弦相似度
 *
 * 长度不一致或任一向量为零向量时返回 0（视为不相关），作为向量检索的回退度量。
 */
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length)
    return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom === 0
    ? 0
    : dot / denom
}

/**
 * 判断记忆条目是否匹配指定的业务作用域
 *
 * scope 存放在 JSON 列中，未建立索引，因此匹配在内存中完成：
 * 要求 scope 的每个 key-value 都与条目的 scope 严格相等；条目无 scope 时不匹配
 * （指定 scope 的查询不应召回全局记忆）。
 *
 * @param entry - 记忆条目
 * @param scope - 期望匹配的作用域（key-value 全部满足才算命中）
 */
function matchScope(entry: MemoryEntry, scope: Record<string, unknown>): boolean {
  if (!entry.scope)
    return false
  return Object.entries(scope).every(([k, v]) => entry.scope![k] === v)
}

/**
 * 创建原生 Memory 操作接口
 *
 * 提供基于 LLM 的记忆提取并持久化、基于向量相似度的记忆检索，并支持将相关记忆
 * 注入消息用于 LLM 上下文。
 *
 * @param config - 记忆配置（maxEntriesPerObject / maxEntriesGlobal、recencyDecay、systemPrompt 等）
 * @param llm - LLM 操作接口（用于记忆提取）
 * @param embedding - Embedding 接口（可为 null，为 null 时使用关键词回退）
 * @param store - 记忆条目持久化存储
 * @param vectorStore - 向量库存储（用于语义检索）
 * @param vectorQueue - 可与记忆记录原子提交的向量补偿队列
 * @returns MemoryCoreOperations 实例
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function prepare(config: MemoryConfig, llm: LLMOperations, store: AIRelStore<MemoryEntry>, vectors: AIVectorStore, embedding: EmbeddingOperations) {
 *   const memory = createNativeMemoryOperations(config, llm, embedding, store, vectors)
 *   const result = await memory.recall('茶饮偏好', { objectId: 'user-1', topK: 5 })
 *   if (!result.success) return result
 *   return result.data
 * }
 * ```
 */
export function createNativeMemoryOperations(
  config: MemoryConfig,
  llm: LLMOperations,
  embedding: EmbeddingOperations | null,
  store: AIRelStore<StoredMemory>,
  vectorStore: AIVectorStore,
  vectorQueue?: AIRelStore<MemoryVectorJob>,
): MemoryCoreOperations {
  return assembleNativeMemory(config, llm, embedding, store, vectorStore, vectorQueue).operations
}

/**
 * 组装原生记忆操作与补偿器的生命周期，业务入口只暴露操作。
 * @example
 * ```ts
 * // 模块内部上下文
 * function closeMemory(memory: ReturnType<typeof assembleNativeMemory>) { return memory.sync?.close() }
 * ```
 */
export function assembleNativeMemory(
  config: MemoryConfig,
  llm: LLMOperations,
  embedding: EmbeddingOperations | null,
  store: AIRelStore<StoredMemory>,
  vectorStore: AIVectorStore,
  vectorQueue?: AIRelStore<MemoryVectorJob>,
  vectorScan?: AIRelStore<MemoryVectorScanState>,
  vectorCollection?: string,
) {
  const sync = vectorQueue && createMemoryVectorSync(store, vectorQueue, vectorStore, vectorScan, vectorCollection)
  const maxPending = Math.max(1024, config.maxEntriesGlobal * 2)

  async function ensureVectorCapacity(pending?: AIRelStore<MemoryVectorJob>) {
    if (pending && await pending.count() >= maxPending)
      throw new Error('Memory vector synchronization backlog is full')
  }

  async function deleteEntry(activeStore: AIRelStore<StoredMemory>, entry: StoredMemory, pending?: AIRelStore<MemoryVectorJob>) {
    if (sync && pending) {
      if (entry.vector)
        await sync.retire(pending, entry)
    }
    else {
      await vectorStore.remove(entry.id)
    }
    return activeStore.remove(entry.id)
  }

  /** Store 故障始终留在公开 HaiResult 边界内。 */
  async function protect<T>(operation: () => Promise<HaiResult<T>>): Promise<HaiResult<T>> {
    try {
      return await operation()
    }
    catch (error) {
      logger.error('Memory storage operation failed', {
        error: core.sanitize.sanitizeSensitiveFields(error),
      })
      return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryOperationFailed'))
    }
  }

  /** 访问统计只更新仍存在的最新版本，不能用旧快照复活删除或覆盖内容更新。 */
  async function touchEntry(memoryId: string, accessScope?: MemoryAccessScope): Promise<StoredMemory | undefined> {
    for (let attempt = 0; attempt < 64; attempt++) {
      const record = await store.readVersioned(memoryId)
      if (!record || isMemoryAccessDenied(record.data, accessScope))
        return undefined
      const entry = {
        ...record.data,
        lastAccessedAt: Date.now(),
        accessCount: record.data.accessCount + 1,
      }
      if (await store.compareAndSwap(memoryId, {
        expectedVersion: record.version,
        data: entry,
        scope: { objectId: entry.objectId },
      })) {
        return entry
      }
    }
    throw new Error('Memory changed too frequently')
  }
  /**
   * 为文本计算 embedding 向量（embedding 不可用或关闭时返回 undefined）
   */
  async function computeVector(text: string): Promise<number[] | undefined> {
    if (!config.embeddingEnabled || !embedding)
      return undefined

    const result = await embedding.embedText(text)
    if (result.success)
      return result.data

    logger.warn('Failed to compute embedding for memory', { error: result.error })
    return undefined
  }

  /**
   * 从给定候选集中淘汰优先级最低的条目。
   *
   * @param activeStore - 当前写事务内的关系存储
   * @param candidates - 参与淘汰评估的候选条目（通常按 objectId 或全局筛出）
   * @param count - 本批需释放的容量
   */
  async function evictLowest(activeStore: AIRelStore<StoredMemory>, candidates: StoredMemory[], count: number, pending?: AIRelStore<MemoryVectorJob>): Promise<number> {
    const now = Date.now()
    const ranked = candidates.map((entry) => {
      const age = now - entry.createdAt
      const recency = Math.max(0, 1 - age / EVICTION_MAX_AGE_MS)
      return { entry, score: entry.importance * 0.7 + recency * 0.3 }
    }).sort((left, right) => left.score - right.score).slice(0, count)
    for (const { entry } of ranked)
      await deleteEntry(activeStore, entry, pending)
    return ranked.length
  }

  /**
   * 按需淘汰记忆条目，保障多用户配额隔离
   *
   * 分两级触发：
   * 1. 单主体配额（maxEntriesPerObject）：仅在传入 objectId 时生效，只统计并淘汰
   *    该主体自身的条目，避免用户 A 大量写入淘汰掉用户 B 的记忆。
   * 2. 全局配额（maxEntriesGlobal）：跨所有主体的总量保护，超限时淘汰全局最低优先级条目。
   *
   * @param activeStore - 当前写事务内的关系存储
   * @param objectId - 即将写入条目的所属主体（undefined 表示全局记忆，仅受全局配额约束）
   * @returns 全部配额有余量时为 true。既有超量数据分批收敛。
   */
  async function evictIfNeeded(activeStore: AIRelStore<StoredMemory>, objectId?: string, pending?: AIRelStore<MemoryVectorJob>): Promise<boolean> {
    // 先执行主体配额，主体内释放一项可能同时满足全局配额。
    if (objectId) {
      const objectTotal = await activeStore.count({ objectId })
      if (objectTotal >= config.maxEntriesPerObject) {
        const objectEntries = await activeStore.query({
          objectId,
          orderBy: { field: 'createdAt', direction: 'asc' },
          limit: EVICTION_CANDIDATES,
        })
        const needed = objectTotal - config.maxEntriesPerObject + 1
        if (await evictLowest(activeStore, objectEntries, needed, pending) < needed)
          return false
      }
    }
    const globalTotal = await activeStore.count()
    if (globalTotal >= config.maxEntriesGlobal) {
      const candidates = await activeStore.query({
        orderBy: { field: 'createdAt', direction: 'asc' },
        limit: EVICTION_CANDIDATES,
      })
      const needed = globalTotal - config.maxEntriesGlobal + 1
      return await evictLowest(activeStore, candidates, needed, pending) >= needed
    }
    return true
  }

  // 网络调用不占 SQL 锁。每一次实际增删改都在共享写锁内重验代次。
  const extraction = new AsyncLocalStorage<{ key: string, generation: string, signal: AbortSignal }>()
  let localWrites = Promise.resolve()

  async function writeMemory<T>(write: (activeStore: AIRelStore<StoredMemory>, pending?: AIRelStore<MemoryVectorJob>) => Promise<T>): Promise<T> {
    const ticket = extraction.getStore()
    if (ticket) {
      const apply = write
      write = async (active, pending) => {
        const current = await active.extractionGenerations?.get(ticket.key)
        if (ticket.signal.aborted || current?.generation !== ticket.generation)
          throw new Error('Memory extraction superseded')
        return apply(active, pending)
      }
    }
    if (sync) {
      const written = await sync.write(write)
      sync.kick()
      return written
    }
    if (store.withWriteLock)
      return store.withWriteLock(write)
    const pending = localWrites.then(() => write(store))
    localWrites = pending.then(() => {}, () => {})
    return pending
  }

  /**
   * 持久化一条记忆条目（含向量 upsert），写入前按主体配额淘汰
   */
  async function saveEntry(input: MemoryEntryInput, vector?: number[]): Promise<MemoryEntry | undefined> {
    const now = Date.now()
    const entry: StoredMemory = {
      id: generateId(),
      content: input.content,
      type: input.type,
      importance: input.importance ?? 0.5,
      objectId: input.objectId,
      scope: input.scope,
      metadata: input.metadata,
      vector,
      createdAt: now,
      lastAccessedAt: now,
      accessCount: 0,
    }

    return writeMemory(async (activeStore, pending) => {
      await ensureVectorCapacity(pending)
      if (!await evictIfNeeded(activeStore, input.objectId, pending))
        return undefined
      if (sync && pending && vector) {
        entry.vectorId = randomUUID()
        await sync.enqueue(pending, entry)
      }
      await activeStore.save(entry.id, entry, { objectId: entry.objectId })
      if (vector) {
        if (!pending)
          await vectorStore.upsert(entry.id, vector, { objectId: entry.objectId, type: entry.type })
      }
      return publicEntry(entry)
    })
  }

  /**
   * 更新一条记忆的任意字段（content / type / importance / metadata），
   * content 变更时重算向量并同步向量库。
   */
  async function updateEntry(memoryId: string, updates: MemoryUpdateInput, allowed: (entry: MemoryEntry) => boolean): Promise<HaiResult<MemoryEntry>> {
    try {
      const before = await store.get(memoryId)
      if (!before || !allowed(before)) {
        return core.err(HaiAIError.MEMORY_NOT_FOUND, aiM('ai_memoryNotFound', {
          params: { id: memoryId },
        }))
      }
      // 网络请求在 SQL 事务外完成。随后在共享写锁内重新读取并核验归属。
      const vector = updates.content !== undefined
        ? await computeVector(updates.content)
        : undefined
      const existing = await writeMemory(async (active, pending) => {
        const record = await active.readVersioned(memoryId)
        if (!record || !allowed(record.data))
          return undefined
        const previous = record.data
        const changed: StoredMemory = {
          ...previous,
          ...(updates.type !== undefined && { type: updates.type }),
          ...(updates.importance !== undefined && { importance: updates.importance }),
          ...(updates.metadata !== undefined && { metadata: updates.metadata }),
          ...(updates.content !== undefined && { content: updates.content }),
          ...(updates.content !== undefined && { vector }),
        }
        const changesVector = updates.content !== undefined || (updates.type !== undefined && updates.type !== previous.type)
        if (changesVector && sync && pending) {
          if (previous.vector)
            await sync.retire(pending, previous)
          changed.vectorId = changed.vector
            ? randomUUID()
            : undefined
          if (changed.vector) {
            await ensureVectorCapacity(pending)
            await sync.enqueue(pending, changed)
          }
        }
        if (!await active.compareAndSwap(memoryId, {
          expectedVersion: record.version,
          data: changed,
          scope: { objectId: changed.objectId },
        })) {
          throw new Error('Memory was concurrently changed or deleted')
        }
        if (changesVector && !pending) {
          if (changed.vector)
            await vectorStore.upsert(memoryId, changed.vector, { objectId: changed.objectId, type: changed.type })
          else if (previous.vector)
            await vectorStore.remove(memoryId)
        }
        return publicEntry(changed)
      })
      if (!existing) {
        return core.err(HaiAIError.MEMORY_NOT_FOUND, aiM('ai_memoryNotFound', {
          params: { id: memoryId },
        }))
      }
      logger.trace('Memory updated', { id: memoryId })
      return core.ok(existing)
    }
    catch (error) {
      logger.error('Memory update failed', {
        id: memoryId,
        error: core.sanitize.sanitizeSensitiveFields(error),
      })
      return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryOperationFailed'))
    }
  }

  /**
   * 检索最相关的记忆条目（内部实现，供 recall / extract / injectMemories 共用）
   *
   * 三阶段：候选筛选（objectId / type / minImportance / scope）→ 综合打分
   * （向量相似度 + 重要性 + 时间新鲜度）→ 排序截取 topK。
   *
   * @param query - 查询文本
   * @param options - 检索选项（objectId / type / minImportance / scope / topK 等）
   * @param updateAccessStats - 是否更新命中条目的访问统计（recall 为 true，提取阶段为 false）
   */
  async function recallEntries(
    query: string,
    options?: MemoryRecallOptions,
    updateAccessStats = true,
    allowed?: (entry: MemoryEntry) => boolean,
  ): Promise<HaiResult<MemoryEntry[]>> {
    const topK = options?.topK ?? config.defaultTopK
    const recencyWeight = options?.recencyWeight ?? (1 - config.recencyDecay)
    const candidateMultiplier = Math.max(1, options?.candidateMultiplier ?? config.candidateMultiplier)

    logger.trace('Recalling memories', {
      queryLength: query.length,
      topK,
      updateAccessStats,
    })

    try {
      const where: WhereClause<MemoryEntry> = {}

      const types = options?.types
      if (types && types.length === 1) {
        where.type = types[0]
      }
      else if (types && types.length > 1) {
        where.type = { $in: types }
      }

      if (options?.minImportance && options.minImportance > 0) {
        where.importance = { $gte: options.minImportance }
      }

      const filter = {
        objectId: options?.objectId,
        scope: allowed ? undefined : options?.scope,
        where: Object.keys(where).length > 0
          ? where
          : undefined,
      }
      // 自定义授权、向量及复合作用域必须执行完整打分，不能在筛选前随意截断。
      const ranked = !allowed && (!config.embeddingEnabled || !embedding) && store.rankMemory
        && Number.isSafeInteger(topK) && topK > 0 && Number.isFinite(recencyWeight) && !query.includes('\0')
        && Object.values(filter.scope ?? {}).every(value => value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value))
      const allCandidates = ranked
        ? await store.rankMemory!({ ...filter, limit: topK }, {
            query,
            now: Date.now(),
            recencyWeight,
            maxAge: EVICTION_MAX_AGE_MS,
          })
        : await store.query(filter)

      // scope 过滤在内存中完成：指定 scope 时 key-value 严格匹配，不纳入全局记忆（scope 为 null/undefined）
      const scope = options?.scope
      const candidates = allowed
        ? allCandidates.filter(allowed)
        : scope
          ? allCandidates.filter(entry => matchScope(entry, scope))
          : allCandidates

      if (candidates.length === 0) {
        return core.ok([])
      }

      let queryVector: number[] | undefined
      if (config.embeddingEnabled && embedding) {
        const embedResult = await embedding.embedText(query)
        if (embedResult.success) {
          queryVector = embedResult.data
        }
      }

      const vectorScores = new Map<string, number>()
      if (queryVector) {
        try {
          const vectorResults = await vectorStore.search(queryVector, {
            topK: topK * candidateMultiplier,
            filter: options?.objectId
              ? { objectId: options.objectId }
              : undefined,
          })
          for (const r of vectorResults)
            vectorScores.set(r.id, r.score)
        }
        catch (error) {
          if (!sync)
            throw error
          logger.debug('Memory vector search unavailable; using persisted embeddings')
        }
      }

      const now = Date.now()

      const scored = candidates.map((entry) => {
        let similarity = entry.vector
          ? (vectorScores.get(entry.vectorId ?? entry.id) ?? 0)
          : 0
        if (!similarity && queryVector && entry.vector) {
          similarity = cosineSimilarity(queryVector, entry.vector)
        }
        else if (!similarity) {
          const queryLower = query.toLowerCase()
          const contentLower = entry.content.toLowerCase()
          similarity = contentLower.includes(queryLower)
            ? 0.8
            : 0
        }

        const age = now - entry.createdAt
        const recency = Math.max(0, 1 - age / EVICTION_MAX_AGE_MS)
        const relevance = similarity * 0.8 + entry.importance * 0.2
        const score = relevance * (1 - recencyWeight) + recency * recencyWeight

        return { entry, score }
      })

      scored.sort((a, b) => b.score - a.score)
      const hits = scored.slice(0, topK)
      const results: MemoryEntry[] = []
      if (updateAccessStats && store.updateExisting) {
        for (let offset = 0; offset < hits.length; offset += 128) {
          const entries = await store.updateExisting(hits.slice(offset, offset + 128).map(hit => hit.entry.id), (entry) => {
            if ((options?.objectId !== undefined && entry.objectId !== options.objectId)
              || (scope && !matchScope(entry, scope)) || (options?.types?.length && !options.types.includes(entry.type))
              || (allowed && !allowed(entry))) {
              return undefined
            }
            return {
              data: {
                ...entry,
                accessCount: entry.accessCount + 1,
                lastAccessedAt: Date.now(),
              },
              scope: { objectId: entry.objectId },
            }
          })
          results.push(...entries.map(publicEntry))
        }
        return core.ok(results)
      }
      for (const { entry } of hits) {
        if (updateAccessStats) {
          const updated = await touchEntry(entry.id, options?.objectId
            ? { objectId: options.objectId, scope: options.scope }
            : undefined)
          if (updated && (!options?.scope || matchScope(updated, options.scope)) && (!options?.types?.length || options.types.includes(updated.type)))
            results.push(publicEntry(updated))
          continue
        }

        results.push(publicEntry(entry))
      }

      logger.trace('Memory recall completed', {
        queryLength: query.length,
        resultCount: results.length,
        updateAccessStats,
      })
      return core.ok(results)
    }
    catch (error) {
      logger.error('Memory recall failed', {
        error: core.sanitize.sanitizeSensitiveFields(error),
      })
      return core.err(HaiAIError.MEMORY_RECALL_FAILED, aiM('ai_memoryOperationFailed'))
    }
  }

  async function removeEntry(memoryId: string, allowed: (entry: MemoryEntry) => boolean): Promise<HaiResult<void>> {
    const removed = await writeMemory(async (active, pending) => {
      const existing = await active.get(memoryId)
      if (!existing || !allowed(existing))
        return false
      return deleteEntry(active, existing, pending)
    })
    if (!removed) {
      return core.err(HaiAIError.MEMORY_NOT_FOUND, aiM('ai_memoryNotFound', {
        params: { id: memoryId },
      }))
    }
    logger.trace('Memory removed', { id: memoryId })
    return core.ok(undefined)
  }

  const operations: MemoryCoreOperations = {
    /**
     * 从对话消息中提取记忆并合并存储（Mem0 式增量更新）
     *
     * 抽取事实 → 检索相关记忆 → 单次 LLM 批量合并 → 应用 ADD/UPDATE/DELETE/NONE。
     * 相比逐条写回，能跨条去重、增量更新并删除被矛盾的旧记忆。
     *
     * @param messages - 待分析的对话消息列表
     * @param options - 可选（记忆类型过滤、最小重要性阈值、自定义 model / systemPrompt / scope 等）
     * @returns `ok(MemoryEntry[])` 新写入与更新后的记忆列表；LLM 调用失败时返回 `MEMORY_EXTRACT_FAILED`
     */
    async extract(messages: ChatMessage[], options?: MemoryExtractOptions): Promise<HaiResult<MemoryEntry[]>> {
      const objectId = options?.objectId
      if (objectId !== undefined && (typeof objectId !== 'string' || !objectId.trim()))
        return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
      const scope = structuredClone(options?.scope)
      // 自动对账只比较与新事实同归属的记忆；公共召回的较宽筛选语义不适用于写入。
      const sameOwner = (entry: MemoryEntry) => entry.objectId === objectId && isDeepStrictEqual(entry.scope, scope)
      const run = (signal?: AbortSignal) => extractAndConsolidate({
        llm,
        recall: (query, recallOptions) => recallEntries(query, recallOptions, false, sameOwner),
        add: entry => operations.add(entry),
        update: (memoryId, updates) => updateEntry(memoryId, updates, sameOwner),
        remove: memoryId => protect(() => removeEntry(memoryId, sameOwner)),
        relatedTopK: config.writebackRelatedTopK,
        systemPrompt: config.systemPrompt,
      }, messages, options && { ...options, objectId, scope, signal })
      if (!options?.latestOnly)
        return run(options?.signal)
      if (!objectId || !store.extractionGenerations || !store.withWriteLock)
        return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_memoryBackendUnsupported'))
      const key = createHash('sha256').update(objectId).digest('hex')
      const generation = randomUUID()
      const controller = new AbortController()
      const signal = options.signal
        ? AbortSignal.any([options.signal, controller.signal])
        : controller.signal
      await store.withWriteLock(async (active) => {
        signal.throwIfAborted()
        await active.extractionGenerations!.save(key, { generation })
      })
      // 轮询只节省模型开销，暂停、超时或丢失取消通知仍由事务内的代次校验兜底。
      let checking = false
      const timer = setInterval(async () => {
        if (checking || signal.aborted)
          return
        checking = true
        try {
          if ((await store.extractionGenerations!.get(key))?.generation !== generation)
            controller.abort()
        }
        catch {
          controller.abort()
        }
        finally {
          checking = false
        }
      }, 1000)
      try {
        return await extraction.run({ key, generation, signal }, () => run(signal))
      }
      finally {
        clearInterval(timer)
        controller.abort()
        await store.withWriteLock(async (active) => {
          const generations = active.extractionGenerations!
          if ((await generations.get(key))?.generation === generation)
            await generations.remove(key)
        })
      }
    },

    /**
     * 根据查询文本检索最相关的记忆条目并更新访问统计
     */
    async recall(query: string, options?: MemoryRecallOptions): Promise<HaiResult<MemoryEntry[]>> {
      return recallEntries(query, options, true)
    },

    /**
     * 将检索到的相关记忆注入消息列表（system 追加或最后一条用户消息前插入）
     */
    async injectMemories(messages: ChatMessage[], options?: MemoryInjectionOptions): Promise<HaiResult<ChatMessage[]>> {
      return injectRelevantMemories(messages, options, recallEntries)
    },

    /**
     * 手动添加一条记忆（非 LLM 提取），超过主体配额时自动淘汰最低优先级条目
     *
     * @param entry - 记忆条目输入（content、type、importance、objectId、scope、metadata 等）
     * @returns `ok(MemoryEntry)` 含完整字段（id、时间戳等）；存储失败时返回 `MEMORY_STORE_FAILED`
     */
    async add(entry: MemoryEntryInput): Promise<HaiResult<MemoryEntry>> {
      try {
        const vector = await computeVector(entry.content)
        const stored = await saveEntry(entry, vector)
        if (!stored)
          return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryOperationFailed'))
        logger.trace('Memory added', { id: stored.id, type: stored.type })
        return core.ok(stored)
      }
      catch (error) {
        logger.error('Memory add failed', {
          error: core.sanitize.sanitizeSensitiveFields(error),
        })
        return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryOperationFailed'))
      }
    },

    /**
     * 更新一条已有记忆（仅更新传入字段，content 变更时重算向量）
     */
    async update(memoryId: string, updates: MemoryUpdateInput, accessScope?: MemoryAccessScope): Promise<HaiResult<MemoryEntry>> {
      return updateEntry(memoryId, updates, entry => !isMemoryAccessDenied(entry, accessScope))
    },

    /**
     * 根据 ID 获取一条记忆并更新访问统计
     *
     * @param memoryId - 记忆条目的唯一 ID
     * @param accessScope - 可选归属校验（不匹配返回 MEMORY_NOT_FOUND）
     * @returns `ok(MemoryEntry)` 操作成功；ID 不存在或归属不符时返回 `MEMORY_NOT_FOUND`
     */
    async get(memoryId: string, accessScope?: MemoryAccessScope): Promise<HaiResult<MemoryEntry>> {
      const entry = await touchEntry(memoryId, accessScope)
      if (!entry) {
        return core.err(HaiAIError.MEMORY_NOT_FOUND, aiM('ai_memoryNotFound', {
          params: { id: memoryId },
        }))
      }
      return core.ok(publicEntry(entry))
    },

    /**
     * 根据 ID 删除一条记忆（同时清理关系存储与向量库）
     *
     * @param memoryId - 记忆条目的唯一 ID
     * @param accessScope - 可选归属校验（不匹配返回 MEMORY_NOT_FOUND）
     * @returns `ok(undefined)` 删除成功；ID 不存在或归属不符时返回 `MEMORY_NOT_FOUND`
     */
    async remove(memoryId: string, accessScope?: MemoryAccessScope): Promise<HaiResult<void>> {
      return removeEntry(memoryId, entry => !isMemoryAccessDenied(entry, accessScope))
    },

    /**
     * 列出记忆条目（不分页）
     *
     * objectId / type 走存储层索引过滤，scope 在内存中 key-value 严格匹配。
     *
     * @param options - 可选（objectId、type、scope 过滤，limit 限制数量）
     * @returns `ok(MemoryEntry[])` 按创建时间降序排列的记忆列表
     */
    async list(options?: MemoryListOptions): Promise<HaiResult<MemoryEntry[]>> {
      const where: WhereClause<MemoryEntry> = {}
      if (options?.types && options.types.length === 1)
        where.type = options.types[0]
      else if (options?.types && options.types.length > 1)
        where.type = { $in: options.types }

      const results = await store.query({
        objectId: options?.objectId,
        scope: options?.scope,
        where: Object.keys(where).length > 0
          ? where
          : undefined,
        orderBy: { field: 'createdAt', direction: 'desc' },
        // scope 需要内存过滤，故不能在存储层直接 limit（否则可能截断掉待匹配条目）
        limit: options?.scope ? undefined : options?.limit,
      })

      if (!options?.scope)
        return core.ok(results.map(publicEntry))

      const filtered = results.filter(e => matchScope(e, options.scope!))
      return core.ok((options.limit
        ? filtered.slice(0, options.limit)
        : filtered).map(publicEntry))
    },

    /**
     * 分页列出记忆条目
     *
     * 无 scope 时走存储层原生分页；指定 scope 时因作用域存于 JSON 列无法下推，
     * 先按 objectId / type 取出候选，再内存过滤后切片（数据量大时应优先用 objectId 收窄）。
     *
     * @param options - 可选（objectId、type、scope 过滤，offset / limit 分页参数）
     * @returns `ok(StorePage<MemoryEntry>)` 含当前页数据与总数
     */
    async listPage(options?: MemoryListPageOptions): Promise<HaiResult<StorePage<MemoryEntry>>> {
      const where: WhereClause<MemoryEntry> = {}
      if (options?.types && options.types.length === 1)
        where.type = options.types[0]
      else if (options?.types && options.types.length > 1)
        where.type = { $in: options.types }

      const offset = options?.offset ?? 0
      const limit = options?.limit ?? 20

      if (!options?.scope) {
        const page = await store.queryPage(
          {
            objectId: options?.objectId,
            where: Object.keys(where).length > 0
              ? where
              : undefined,
            orderBy: { field: 'createdAt', direction: 'desc' },
          },
          { offset, limit },
        )
        return core.ok({
          ...page,
          items: page.items.map(publicEntry),
        })
      }

      const all = await store.query({
        objectId: options?.objectId,
        scope: options?.scope,
        where: Object.keys(where).length > 0
          ? where
          : undefined,
        orderBy: { field: 'createdAt', direction: 'desc' },
      })
      const filtered = all.filter(e => matchScope(e, options.scope!))
      return core.ok({
        items: filtered.slice(offset, offset + limit).map(publicEntry),
        total: filtered.length,
      })
    },

    /**
     * 清除记忆条目（安全语义）
     *
     * - 不传任何过滤条件：清空全部记忆（含向量库）。
     * - 传入 objectId / types / scope：仅删除同时满足全部条件的条目，避免误删。
     *
     * @param options - 可选范围过滤（objectId / types / scope 任意组合）
     * @returns `ok(undefined)` 操作成功
     */
    async clear(options?: MemoryClearOptions): Promise<HaiResult<void>> {
      if (!sync && !options?.types && !options?.objectId && !options?.scope) {
        // 两后端不共享事务；向量失败时保留权威记录，使同一管理入口可重试。
        await vectorStore.clear()
        await store.clear()
        logger.debug('All memories cleared')
        return core.ok(undefined)
      }

      const where: WhereClause<MemoryEntry> = {}
      if (options?.types && options.types.length === 1)
        where.type = options.types[0]
      else if (options?.types && options.types.length > 1)
        where.type = { $in: options.types }

      const filter = {
        objectId: options?.objectId,
        scope: options?.scope,
        where: Object.keys(where).length > 0
          ? where
          : undefined,
      }
      const scope = options?.scope
      let removed = 0
      let afterId = ''
      while (true) {
        const batch = await writeMemory(async (active, pending) => {
          if (!afterId && options?.objectId && !options.types?.length)
            await active.extractionGenerations?.remove(createHash('sha256').update(options.objectId).digest('hex'))
          const rows = await active.query(sync
            ? { ...filter, afterId, limit: EVICTION_CANDIDATES }
            : filter)
          const selected = scope
            ? rows.filter(e => matchScope(e, scope))
            : rows
          for (const entry of selected)
            await deleteEntry(active, entry, pending)
          return { nextId: rows.at(-1)?.id, total: rows.length, selected: selected.length }
        })
        removed += batch.selected
        if (!sync || batch.total < EVICTION_CANDIDATES || !batch.nextId)
          break
        if (batch.nextId === afterId)
          throw new Error('Memory store did not advance the primary-key cursor')
        afterId = batch.nextId
      }

      logger.debug('Memories cleared', {
        removed,
        objectId: options?.objectId,
        types: options?.types,
        scoped: Boolean(scope),
      })
      return core.ok(undefined)
    },
  }

  return {
    sync,
    operations: {
      ...operations,
      extract: (messages: ChatMessage[], options?: MemoryExtractOptions) => protect(() => operations.extract(messages, options)),
      get: (id: string, scope?: MemoryAccessScope) => protect(() => operations.get(id, scope)),
      remove: (id: string, scope?: MemoryAccessScope) => protect(() => operations.remove(id, scope)),
      list: (options?: MemoryListOptions) => protect(() => operations.list(options)),
      listPage: (options?: MemoryListPageOptions) => protect(() => operations.listPage(options)),
      clear: (options?: MemoryClearOptions) => protect(() => operations.clear(options)),
    } satisfies MemoryCoreOperations,
  }
}
