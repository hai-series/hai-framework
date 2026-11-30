/**
 * AI Knowledge 子模块功能测试
 *
 * 覆盖 setup / ingest / retrieve / ask / findByEntity / listEntities。
 * 使用 mock KnowledgeStore、datapipe、llm、embedding。
 */

import type { ChunkOptionsInput, CleanOptionsInput, PipelineBuilder } from '@h-ai/datapipe'
import type { EmbeddingOperations } from '../src/embedding/ai-embedding-types.js'
import type { LLMOperations } from '../src/llm/ai-llm-types.js'
import type { KnowledgeDocumentMetadata, KnowledgeDocumentRevision, KnowledgeStore } from '../src/store/ai-store-types.js'
import { HaiDatapipeError, datapipe as realDatapipe } from '@h-ai/datapipe'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeConfigSchema } from '../src/ai-config.js'
import { HaiAIError } from '../src/ai-types.js'
import { ai } from '../src/index.js'
import { createKnowledgeOperations } from '../src/knowledge/ai-knowledge-functions.js'
import { createMemoryStoreProvider } from '../src/store/providers/ai-store-provider-memory.js'

// ─── Mock 工厂 ───

function createMockLLM(entityJson?: string): LLMOperations {
  return {
    chat: vi.fn(async (opts: Record<string, unknown>) => {
      const messages = opts.messages as Array<{ role: string, content: string }>
      const isEntityExtraction = messages?.some(m => m.content?.includes('named entity'))

      // 实体提取调用
      if (isEntityExtraction || (entityJson !== undefined)) {
        return {
          success: true as const,
          data: {
            id: 'entity-call',
            object: 'chat.completion' as const,
            created: Date.now(),
            model: 'test-model',
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant' as const,
                  content: entityJson ?? '[]',
                },
                finish_reason: 'stop' as const,
              },
            ],
            usage: { prompt_tokens: 50, completion_tokens: 30, total_tokens: 80 },
          },
        }
      }

      // 普通 chat 调用（ask）
      return {
        success: true as const,
        data: {
          id: 'chat-call',
          object: 'chat.completion' as const,
          created: Date.now(),
          model: 'gpt-4o-mini',
          choices: [
            {
              index: 0,
              message: { role: 'assistant' as const, content: 'This is the answer based on the context.' },
              finish_reason: 'stop' as const,
            },
          ],
          usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
        },
      }
    }),
    chatStream: vi.fn(),
  } as unknown as LLMOperations
}

function createMockEmbedding(): EmbeddingOperations {
  return {
    embed: vi.fn(async () => ({
      success: true as const,
      data: {
        model: 'test',
        data: [
          {
            index: 0,
            embedding: [0.1, 0.2, 0.3],
          },
        ],
        usage: { prompt_tokens: 1, total_tokens: 1 },
      },
    })),
    embedText: vi.fn(async () => ({
      success: true as const,
      data: [0.1, 0.2, 0.3],
    })),
    embedBatch: vi.fn(async (texts: string[]) => ({
      success: true as const,
      data: texts.map(() => [0.1, 0.2, 0.3]),
    })),
  } as unknown as EmbeddingOperations
}

function createMockKnowledgeStore() {
  const vectors: Array<{ id: string, vector: number[], content?: string, metadata?: Record<string, unknown> }> = []
  const documents = new Map<string, KnowledgeDocumentMetadata>()
  const entities = new Map<string, { id: string, name: string, type: string, aliases?: string[], description?: string }>()
  const entityDocs: Array<{ entityId: string, documentId: string, chunkId?: string, collection: string, relevance?: number, context?: string }> = []
  const registeredCollections = new Set<string>()

  const store: KnowledgeStore = {
    initialize: vi.fn(async () => {}),
    replaceDocument: vi.fn(async (doc: KnowledgeDocumentRevision) => {
      vectors.push(...doc.chunks)
      documents.set(`${doc.documentId}:${doc.collection}`, {
        ...doc,
        title: doc.title ?? null,
        url: doc.url ?? null,
        chunkCount: doc.chunks.length,
        entityCount: doc.entities.length,
      })
      doc.entities.forEach(entity => entities.set(entity.id, entity))
      return { cleanupPending: false }
    }),
    repair: vi.fn(async () => ({ processed: 0, total: 0 })),
    findEntitiesByName: vi.fn(async () => []),
    listEntities: vi.fn(async () => []),
    findDocumentsByEntityIds: vi.fn(async () => []),
    findByEntityName: vi.fn(async () => []),
    getDocument: vi.fn(async (docId: string, collection: string) => documents.get(`${docId}:${collection}`) ?? undefined),
    listDocuments: vi.fn(async () => []),
    removeDocument: vi.fn(async (docId: string, collection: string) => { documents.delete(`${docId}:${collection}`) }),
    searchVectors: vi.fn(async (_collection: string, _vector: number[], options?: { topK?: number }) => {
      const topK = options?.topK ?? 10
      return vectors.slice(0, topK).map((v, i) => ({
        id: v.id,
        score: 0.95 - i * 0.05,
        content: v.content,
        metadata: v.metadata,
      }))
    }),
    ensureCollection: vi.fn(async () => {}),
    registerCollection: vi.fn(async (col: string) => { registeredCollections.add(col) }),
    collectionExists: vi.fn(async (col: string) => registeredCollections.has(col)),
    deleteCollection: vi.fn(async (col: string) => {
      // 清除 vectors、documents、entityDocs、collection 注册
      const docsInCol = Array.from(documents.keys()).filter(k => k.endsWith(`:${col}`))
      docsInCol.forEach(k => documents.delete(k))
      const idxToRemove: number[] = []
      entityDocs.forEach((rel, i) => {
        if (rel.collection === col)
          idxToRemove.push(i)
      })
      idxToRemove.reverse().forEach(i => entityDocs.splice(i, 1))
      registeredCollections.delete(col)
    }),
  }

  return {
    store,
    _vectors: vectors,
    _documents: documents,
    _entities: entities,
    _entityDocs: entityDocs,
  }
}

function createMockDatapipe() {
  const datapipe = {
    clean: vi.fn((text: string, _options?: CleanOptionsInput) => ({
      success: true as const,
      data: text.trim(),
    })),
    chunk: vi.fn((text: string, _options: Record<string, unknown>) => ({
      success: true as const,
      data: [
        {
          index: 0,
          content: text.slice(0, Math.floor(text.length / 2)),
          metadata: {},
        },
        {
          index: 1,
          content: text.slice(Math.floor(text.length / 2)),
          metadata: {},
        },
      ],
    })),
    pipeline: vi.fn((): PipelineBuilder => {
      let cleanOptions: CleanOptionsInput | undefined
      let chunkOptions: ChunkOptionsInput | undefined
      const builder: PipelineBuilder = {
        clean(options) {
          cleanOptions = options
          return builder
        },
        chunk(options) {
          chunkOptions = options
          return builder
        },
        transform: () => builder,
        chunkTransform: () => builder,
        async run(content) {
          const text = cleanOptions
            ? datapipe.clean(content, cleanOptions).data
            : content
          const chunks = chunkOptions
            ? datapipe.chunk(text, chunkOptions).data
            : []
          return {
            success: true,
            data: { text, chunks },
          }
        },
      }
      return builder
    }),
  }
  return datapipe
}

const DEFAULT_CONFIG = KnowledgeConfigSchema.parse({
  collection: 'hai_ai_knowledge1',
  dimension: 3,
  enableEntityExtraction: false,
})

// ─── setup ───

describe('knowledge setup', () => {
  it('部分清洗配置沿用空白处理默认值，也允许显式开启', () => {
    const partial = KnowledgeConfigSchema.parse({
      cleanOptions: { removeEmails: true },
    })
    expect(partial.cleanOptions).toMatchObject({
      removeEmails: true,
      normalizeWhitespace: false,
      trim: false,
    })

    const explicit = KnowledgeConfigSchema.parse({
      cleanOptions: { normalizeWhitespace: true, trim: true },
    })
    expect(explicit.cleanOptions).toMatchObject({ normalizeWhitespace: true, trim: true })
  })

  it('正常初始化：调用 store.initialize', async () => {
    const { store } = createMockKnowledgeStore()

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.setup()
    expect(result.success).toBe(true)

    // 应调用 store.initialize 和 store.registerCollection
    expect(store.initialize).toHaveBeenCalledWith('hai_ai_knowledge1', 3)
    expect(store.registerCollection).toHaveBeenCalledWith('hai_ai_knowledge1', 3)
  })

  it('store.initialize 抛出时 setup 返回错误', async () => {
    const { store } = createMockKnowledgeStore()
    store.initialize = vi.fn(async () => {
      throw new Error('init failed')
    })

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.setup()
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_SETUP_FAILED.code)
  })

  it('自定义 collection 和 dimension', async () => {
    const { store } = createMockKnowledgeStore()

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.setup({ collection: 'custom-kb', dimension: 768 })
    expect(result.success).toBe(true)
    expect(store.initialize).toHaveBeenCalledWith('custom-kb', 768)
    expect(store.registerCollection).toHaveBeenCalledWith('custom-kb', 768)
  })

  it('未提供 store 时 setup 返回错误', async () => {
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
    )

    const result = await ops.setup()
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_SETUP_FAILED.code)
  })
})

// ─── ingest ───

describe('knowledge ingest', () => {
  async function setupOps(options?: {
    enableEntityExtraction?: boolean
    entityJson?: string
    datapipe?: ReturnType<typeof createMockDatapipe>
    store?: ReturnType<typeof createMockKnowledgeStore>
  }) {
    const { store, _vectors } = options?.store ?? createMockKnowledgeStore()
    const datapipe = options?.datapipe ?? createMockDatapipe()
    const embedding = createMockEmbedding()
    const llm = createMockLLM(options?.entityJson)

    const config = {
      ...DEFAULT_CONFIG,
      enableEntityExtraction: options?.enableEntityExtraction ?? false,
    }

    const ops = createKnowledgeOperations(
      config,
      llm,
      embedding,
      datapipe,
      store,
    )

    // 先 setup
    await ops.setup()

    return {
      ops,
      store,
      datapipe,
      embedding,
      llm,
      _vectors,
    }
  }

  it('未 setup 时 ingest 返回错误', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.ingest({ documentId: 'doc-1', content: 'Hello world' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
    }
  })

  it('多 collection：setup col-a 后 ingest 到 col-b 应返回 KNOWLEDGE_NOT_SETUP', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    // 只初始化 col-a
    await ops.setup({ collection: 'col-a' })

    // 向 col-b（未 setup）导入应被拒绝
    const result = await ops.ingest({ documentId: 'doc-1', content: 'Hello world', collection: 'col-b' })
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
  })

  it('多 collection：分别 setup col-a 和 col-b 后均可 ingest', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    await ops.setup({ collection: 'col-a' })
    await ops.setup({ collection: 'col-b' })

    const resultA = await ops.ingest({ documentId: 'doc-a', content: 'Content A', collection: 'col-a' })
    const resultB = await ops.ingest({ documentId: 'doc-b', content: 'Content B', collection: 'col-b' })

    expect(resultA.success).toBe(true)
    expect(resultB.success).toBe(true)
  })

  it('正常导入：清洗 → 分块 → 向量化 → 存入 store', async () => {
    const { ops, store, datapipe, embedding } = await setupOps()

    const result = await ops.ingest({
      documentId: 'doc-1',
      content: 'This is a test document about AI and machine learning.',
      title: 'AI Overview',
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.documentId).toBe('doc-1')
      expect(result.data.chunkCount).toBe(2) // datapipe 返回 2 个 chunk
      expect(result.data.entities).toEqual([]) // 未开启实体提取
      expect(result.data.duration).toBeGreaterThanOrEqual(0)
    }

    // datapipe.clean 应被调用
    expect(datapipe!.clean).toHaveBeenCalled()
    // datapipe.chunk 应被调用
    expect(datapipe!.chunk).toHaveBeenCalled()
    // embedding.embedBatch 应被调用（2 个 chunk）
    expect(embedding.embedBatch).toHaveBeenCalled()
    // 完整版本统一交由 Store 暂存和发布。
    expect(store.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({
      collection: 'hai_ai_knowledge1',
      chunks: expect.any(Array),
    }))
  })

  it('清洗配置无效时在 embedding 与发布前返回原始原因', async () => {
    const { ops, embedding, store } = await setupOps({ datapipe: realDatapipe })
    const documentId = 'published-document'
    const published = await ops.ingest({ documentId, content: 'Published example.' })
    if (!published.success)
      throw new Error(published.error.message)
    vi.mocked(embedding.embedBatch).mockClear()
    vi.mocked(store.replaceDocument).mockClear()

    const result = await ops.ingest({
      documentId,
      content: 'Example document.',
      cleanOptions: {
        customReplacements: [
          { pattern: '[', replacement: '' },
        ],
      },
    })

    expect(result).toMatchObject({
      success: false,
      error: {
        code: HaiAIError.KNOWLEDGE_INGEST_FAILED.code,
        cause: { code: HaiDatapipeError.CONFIG_ERROR.code },
      },
    })
    expect(embedding.embedBatch).not.toHaveBeenCalled()
    expect(store.replaceDocument).not.toHaveBeenCalled()
    expect(await store.getDocument(documentId, DEFAULT_CONFIG.collection)).toMatchObject({ revision: published.data.revision })
  })

  it.each([
    undefined,
    { normalizeWhitespace: undefined, trim: undefined },
  ])('默认清洗保留 Markdown 缩进代码 %j', async (cleanOptions) => {
    const { ops, embedding, store } = await setupOps({ datapipe: realDatapipe })
    const preamble = '    # Shell comment\n\n'
    const section = '# Report\n\n    # Another comment\n\nReport text.'

    const result = await ops.ingest({
      documentId: 'markdown-indent',
      content: preamble + section,
      cleanOptions,
    })

    expect(result).toMatchObject({
      success: true,
      data: { chunkCount: 2 },
    })
    expect(embedding.embedBatch).toHaveBeenCalledExactlyOnceWith([preamble, section])
    expect(store.replaceDocument).toHaveBeenCalledOnce()
    const published = vi.mocked(store.replaceDocument).mock.calls[0]![0]
    expect(published.chunks.map(chunk => chunk.content)).toEqual([preamble, section])
  })

  it.each([
    { mode: 'paragraph', maxSize: 0, overlap: 0 },
    { mode: 'paragraph', maxSize: 4, overlap: 4 },
    {
      mode: 'custom',
      maxSize: 6,
      overlap: 0,
      separator: '[',
    },
  ] as const)('分块配置或表达式失败在 embedding/发布前返回错误，不绕过预算 %j', async (chunkOptions) => {
    const { ops, embedding, store } = await setupOps({ datapipe: realDatapipe })

    const result = await ops.ingest({
      documentId: 'doc-2',
      content: 'Short text.',
      chunkOptions,
    })

    expect(result).toMatchObject({
      success: false,
      error: { code: HaiAIError.KNOWLEDGE_INGEST_FAILED.code },
    })
    expect(embedding.embedBatch).not.toHaveBeenCalled()
    expect(store.replaceDocument).not.toHaveBeenCalled()
  })

  it('真实分块交付 embedding 与发布的内容均满足上限并保留源文', async () => {
    const { ops, embedding, store } = await setupOps({ datapipe: realDatapipe })
    const content = '  甲😀乙𠮷。\n\n第二段很长，需要保留完整意义。  '
    const result = await ops.ingest({
      documentId: 'bounded-document',
      content,
      cleanOptions: { removeHtml: false, normalizeWhitespace: false, trim: false },
      chunkOptions: { mode: 'paragraph', maxSize: 6, overlap: 2 },
    })
    expect(result.success).toBe(true)
    expect(embedding.embedBatch).toHaveBeenCalledOnce()
    const texts = vi.mocked(embedding.embedBatch).mock.calls[0]![0]
    expect(texts.every(text => Array.from(text).length <= 6)).toBe(true)
    expect(texts.map((text, index) => Array.from(text).slice(index === 0
      ? 0
      : 2).join('')).join('')).toBe(content)
    const published = vi.mocked(store.replaceDocument).mock.calls[0]![0]
    expect(published.chunks.map(chunk => chunk.content)).toEqual(texts)
  })

  it('导入时传入 cleanOptions 与 chunkOptions', async () => {
    const { ops, datapipe } = await setupOps()

    const result = await ops.ingest({
      documentId: 'doc-3b',
      content: '<p>Hello world</p>',
      cleanOptions: { removeHtml: true, normalizeWhitespace: true, trim: true },
      chunkOptions: { mode: 'paragraph', maxSize: 500, overlap: 50 },
    })

    expect(result.success).toBe(true)
    // 单次导入可以开启清洗选项，覆盖知识库默认值。
    expect(datapipe!.clean).toHaveBeenCalledWith('<p>Hello world</p>', expect.objectContaining({
      removeHtml: true,
      normalizeWhitespace: true,
      trim: true,
    }))
    // datapipe.chunk 应收到 mode: 'paragraph'
    expect(datapipe!.chunk).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ mode: 'paragraph', maxSize: 500, overlap: 50 }))
  })

  it('导入时继承 knowledge 默认 cleanOptions 与 chunkOptions', async () => {
    const { ops, datapipe } = await setupOps()

    const result = await ops.ingest({
      documentId: 'doc-3c',
      content: '  Hello world  ',
    })

    expect(result.success).toBe(true)
    expect(datapipe!.clean).toHaveBeenCalledWith('  Hello world  ', DEFAULT_CONFIG.cleanOptions)
    expect(datapipe!.chunk).toHaveBeenCalledWith(expect.any(String), DEFAULT_CONFIG.chunkOptions)
  })

  it('开启实体提取时提取并存储实体', async () => {
    const entityJson = JSON.stringify([
      { name: 'Alice', type: 'person', description: 'A researcher' },
    ])

    const { ops, store } = await setupOps({
      enableEntityExtraction: true,
      entityJson,
    })

    const result = await ops.ingest({
      documentId: 'doc-3',
      content: 'Alice published a paper on AI.',
    })

    expect(result.success).toBe(true)
    if (result.success) {
      // 实体应被提取
      expect(result.data.entities.length).toBeGreaterThan(0)
      expect(result.data.entities[0].name).toBe('Alice')
      expect(result.data.entities[0].type).toBe('person')
    }

    expect(store.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({
      entities: expect.arrayContaining([
        expect.objectContaining({ name: 'Alice' }),
      ]),
    }))
  })

  it('store.replaceDocument 抛出时 ingest 返回错误', async () => {
    const mockStore = createMockKnowledgeStore()
    mockStore.store.replaceDocument = vi.fn(async () => {
      throw new Error('upsert failed')
    })

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      mockStore.store,
    )
    await ops.setup()

    const result = await ops.ingest({ documentId: 'doc-4', content: 'Test' })
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_INGEST_FAILED.code)
  })
})

// ─── retrieve ───

describe('knowledge retrieve', () => {
  async function setupWithData() {
    const { store } = createMockKnowledgeStore()
    const datapipe = createMockDatapipe()
    const embedding = createMockEmbedding()
    const llm = createMockLLM('[]')

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      llm,
      embedding,
      datapipe,
      store,
    )

    await ops.setup()

    // 导入一个文档，让 store 有内容
    await ops.ingest({
      documentId: 'doc-1',
      content: 'Artificial intelligence is transforming the world of technology.',
      title: 'AI Overview',
      url: 'https://example.com/ai',
    })

    return { ops, store, embedding }
  }

  it('未 setup 时返回错误', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.retrieve('test query')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
    }
  })

  it('正常检索：返回结果和信源', async () => {
    const { ops } = await setupWithData()

    const result = await ops.retrieve('What is AI?')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.items.length).toBeGreaterThan(0)
      expect(result.data.query).toBe('What is AI?')
      expect(result.data.citations.length).toBeGreaterThan(0)
      expect(result.data.duration).toBeGreaterThanOrEqual(0)

      // 每个 item 应有 citation
      for (const item of result.data.items) {
        expect(item.citation).toBeDefined()
        expect(item.citation.collection).toBe('hai_ai_knowledge1')
        expect(item.score).toBeGreaterThan(0)
      }
    }
  })

  it('过滤查询失败转换为检索错误，不作为空的成功结果继续', async () => {
    const { ops, store } = await setupWithData()
    const failure = new Error('Unsupported metadata filter')
    store.searchVectors = vi.fn(async () => {
      throw failure
    })
    const filter = {
      owner: { name: 'alice' },
    }
    const result = await ops.retrieve('AI', { filter, topK: 1 })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_RETRIEVE_FAILED.code)
      expect(result.error.cause).toBe(failure)
    }
    expect(store.searchVectors).toHaveBeenCalledWith('hai_ai_knowledge1', expect.any(Array), expect.objectContaining({ filter, topK: 2 }))
  })

  it('检索结果包含文档元数据', async () => {
    const { ops } = await setupWithData()

    const result = await ops.retrieve('AI technology')
    expect(result.success).toBe(true)
    if (result.success) {
      const item = result.data.items[0]
      // 元数据应包含导入时的信息
      expect(item.metadata?.documentId).toBe('doc-1')
      expect(item.metadata?.title).toBe('AI Overview')
    }
  })

  it('自定义 topK', async () => {
    const { ops } = await setupWithData()

    const result = await ops.retrieve('AI', { topK: 1 })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.items.length).toBeLessThanOrEqual(1)
    }
  })
})

// ─── ask ───

describe('knowledge ask', () => {
  async function setupWithData() {
    const { store } = createMockKnowledgeStore()
    const datapipe = createMockDatapipe()
    const embedding = createMockEmbedding()
    const llm = createMockLLM('[]')

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      llm,
      embedding,
      datapipe,
      store,
    )

    await ops.setup()
    await ops.ingest({
      documentId: 'doc-1',
      content: 'Artificial intelligence is transforming the world.',
      title: 'AI Overview',
    })

    return { ops, llm }
  }

  it('正常问答：检索 + LLM 生成', async () => {
    const { ops } = await setupWithData()

    const result = await ops.ask('What is AI?')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.answer).toBeTruthy()
      expect(result.data.query).toBe('What is AI?')
      expect(result.data.citations.length).toBeGreaterThan(0)
      expect(result.data.context.length).toBeGreaterThan(0)
      expect(result.data.model).toBe('test-model')
    }
  })

  it('ask 返回 usage 信息', async () => {
    const { ops } = await setupWithData()

    const result = await ops.ask('Tell me about AI')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.usage).toBeDefined()
      expect(result.data.usage?.total_tokens).toBeGreaterThan(0)
    }
  })
})

// ─── findByEntity / listEntities ───

describe('knowledge 实体查询', () => {
  it('findByEntity — 未 setup 时返回 KNOWLEDGE_NOT_SETUP', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.findByEntity('Alice')
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
  })

  it('findByEntity — 正常返回（空结果）', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    await ops.setup()
    const result = await ops.findByEntity('Alice')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual([])
    }
  })

  it('listEntities — 正常返回（空结果）', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.listEntities()
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual([])
    }
  })

  it('listEntities — 传递过滤参数', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.listEntities({
      collection: 'col-a',
      type: 'person',
      keyword: 'Alice',
      limit: 5,
    })
    expect(result.success).toBe(true)

    // 验证 store.listEntities 被正确调用并传递过滤参数
    expect(store.listEntities).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'col-a',
        type: 'person',
        keyword: 'Alice',
        limit: 5,
      }),
    )
  })
})

// ─── listDocuments ───

describe('knowledge listDocuments', () => {
  it('未 setup 时返回 KNOWLEDGE_NOT_SETUP', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.listDocuments()
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
  })

  it('正常返回文档列表（空结果）', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    const result = await ops.listDocuments()
    expect(result.success).toBe(true)
    if (result.success)
      expect(result.data).toEqual([])
  })

  it('传递分页参数', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    const result = await ops.listDocuments({ offset: 10, limit: 5 })
    expect(result.success).toBe(true)

    // 验证 store.listDocuments 被调用且包含分页参数
    expect(store.listDocuments).toHaveBeenCalledWith(
      'hai_ai_knowledge1',
      expect.objectContaining({ offset: 10, limit: 5 }),
    )
  })
})

// ─── removeDocument ───

describe('knowledge removeDocument', () => {
  it('未 setup 时返回 KNOWLEDGE_NOT_SETUP', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    const result = await ops.removeDocument('doc-1')
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
  })

  it('正常删除文档 — 清理向量 + 实体关联 + 元数据', async () => {
    const { store } = createMockKnowledgeStore()

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    // 先导入一个文档，让 store 有数据
    await ops.ingest({
      documentId: 'doc-1',
      content: 'Test document for removal.',
    })

    const result = await ops.removeDocument('doc-1')
    expect(result.success).toBe(true)

    // 验证 store.removeDocument 被调用
    expect(store.removeDocument).toHaveBeenCalled()
  })
})

// ─── ingestBatch ───

describe('knowledge ingestBatch', () => {
  it('批量导入多个文档 — 全部成功', async () => {
    const { store } = createMockKnowledgeStore()

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    const inputs = [
      { documentId: 'doc-1', content: 'First document content' },
      { documentId: 'doc-2', content: 'Second document content' },
    ]

    const progressCalls: unknown[] = []
    const result = await ops.ingestBatch(inputs, (progress) => {
      progressCalls.push(progress)
      if (progress.completed === 1)
        throw new Error('Controlled notification failure')
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.successCount).toBe(2)
      expect(result.data.failureCount).toBe(0)
      expect(result.data.results).toHaveLength(2)
      expect(result.data.duration).toBeGreaterThanOrEqual(0)
    }

    // 进度通知第一轮异常仍继续发布第二个文档。
    expect(progressCalls).toHaveLength(2)
  })

  it('部分导入失败 — 不中断后续', async () => {
    const { store } = createMockKnowledgeStore()
    const embedding = createMockEmbedding()

    // 第一次 embedBatch 失败，第二次成功
    let callCount = 0
    embedding.embedBatch = vi.fn(async (texts: string[]) => {
      callCount++
      if (callCount === 1) {
        return {
          success: false,
          error: { message: 'embedding failed' },
        } as unknown as Awaited<ReturnType<EmbeddingOperations['embedBatch']>>
      }
      return {
        success: true,
        data: texts.map(() => [0.1, 0.2, 0.3]),
      } as unknown as Awaited<ReturnType<EmbeddingOperations['embedBatch']>>
    }) as unknown as EmbeddingOperations['embedBatch']

    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      embedding,
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    const inputs = [
      { documentId: 'doc-fail', content: 'This will fail' },
      { documentId: 'doc-ok', content: 'This will succeed' },
    ]

    const result = await ops.ingestBatch(inputs)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.successCount).toBe(1)
      expect(result.data.failureCount).toBe(1)
      expect(result.data.results).toHaveLength(2)
      // 第一个应有 error，第二个应有 result
      expect(result.data.results[0].error).toBeDefined()
      expect(result.data.results[1].result).toBeDefined()
    }
  })

  it('空输入 — 返回零结果', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )
    await ops.setup()

    const result = await ops.ingestBatch([])
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.successCount).toBe(0)
      expect(result.data.failureCount).toBe(0)
      expect(result.data.results).toHaveLength(0)
    }
  })
})

// ─── deleteCollection ───

describe('knowledge deleteCollection', () => {
  it('未提供 store 时返回错误', async () => {
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
    )

    const result = await ops.deleteCollection()
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.KNOWLEDGE_SETUP_FAILED.code)
  })

  it('删除后 collectionExists 返回 false，操作被拒绝', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    await ops.setup()
    expect((await ops.retrieve('test')).success).toBe(true)

    // 删除 collection
    const deleteResult = await ops.deleteCollection()
    expect(deleteResult.success).toBe(true)

    // 删除后 retrieve 应返回 KNOWLEDGE_NOT_SETUP
    const retrieveResult = await ops.retrieve('test')
    expect(retrieveResult.success).toBe(false)
    if (!retrieveResult.success)
      expect(retrieveResult.error.code).toBe(HaiAIError.KNOWLEDGE_NOT_SETUP.code)
  })

  it('删除指定 collection、不影响其他 collection', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    await ops.setup({ collection: 'col-a' })
    await ops.setup({ collection: 'col-b' })

    // 删除 col-a
    const deleteResult = await ops.deleteCollection('col-a')
    expect(deleteResult.success).toBe(true)

    // col-a 不可用
    const retrieveA = await ops.retrieve('query', { collection: 'col-a' })
    expect(retrieveA.success).toBe(false)

    // col-b 仍可用
    const retrieveB = await ops.retrieve('query', { collection: 'col-b' })
    expect(retrieveB.success).toBe(true)
  })

  it('删除后重新 setup 可以恢复使用', async () => {
    const { store } = createMockKnowledgeStore()
    const ops = createKnowledgeOperations(
      DEFAULT_CONFIG,
      createMockLLM(),
      createMockEmbedding(),
      createMockDatapipe(),
      store,
    )

    await ops.setup()
    await ops.deleteCollection()

    // 重新 setup
    const setupResult = await ops.setup()
    expect(setupResult.success).toBe(true)

    // 重新 setup 后可以正常 ingest
    const ingestResult = await ops.ingest({ documentId: 'doc-after-reset', content: 'Content after reset.' })
    expect(ingestResult.success).toBe(true)
  })
})

describe('自定义 KnowledgeStore 的通用检索边界', () => {
  it.each(['legacy', 'tombstone'] as const)('遵循 %s Store 的发布能力', async (kind) => {
    const { store } = createMockKnowledgeStore()
    const provider = createMemoryStoreProvider()
    const collection = 'custom_docs'
    const raw = provider.createVectorStore(collection)
    const vector = [1, 0]
    await raw.upsert('raw-vector', vector, { content: 'Stored in raw index' })
    vi.mocked(store.searchVectors).mockResolvedValue([
      { id: 'published-vector', score: 1, content: 'Published' },
    ])
    if (kind === 'tombstone')
      store.searchManagedVectors = async () => []
    const initialized = await ai.init({
      retrieval: {
        sources: [
          { id: 'docs', collection },
        ],
      },
    }, {
      storeProvider: {
        ...provider,
        createKnowledgeStore: () => store,
        createVectorStore: name => name === collection
          ? raw
          : provider.createVectorStore(name),
      },
    })
    expect(initialized.success).toBe(true)
    if (!initialized.success)
      return
    const embedding = vi.spyOn(ai.embedding, 'embedText').mockResolvedValue({ success: true, data: vector })
    try {
      const request = {
        query: 'docs',
        sources: ['docs'],
        topK: 3,
      }
      const retrieve = () => ai.retrieval.retrieve(request)
      if (kind === 'tombstone') {
        const spy = vi.spyOn(raw, 'search')
        expect(await retrieve()).toMatchObject({
          success: true,
          data: { items: [] },
        })
        expect(spy).not.toHaveBeenCalled()
        spy.mockRestore()
        return
      }
      expect(await retrieve()).toMatchObject({
        success: true,
        data: {
          items: [
            { id: 'raw-vector' },
          ],
        },
      })
      const search = raw.search.bind(raw)
      const spy = vi.spyOn(raw, 'search').mockImplementationOnce(async (...args) => {
        const hits = await search(...args)
        await store.registerCollection(collection, vector.length)
        return hits
      })
      expect(await retrieve()).toMatchObject({
        success: true,
        data: {
          items: [
            { id: 'published-vector' },
          ],
        },
      })
      expect(store.searchVectors).toHaveBeenCalledWith(collection, vector, expect.objectContaining({ topK: 3 }))
      spy.mockRestore()
    }
    finally {
      embedding.mockRestore()
      await ai.close()
    }
  })
})
