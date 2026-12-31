import type { McpServer } from '@agentclientprotocol/sdk'
import type { HaiResult, Logger } from '@h-ai/core'
import type { DatapipeFunctions } from '@h-ai/datapipe'
import type { RunnerFunctions } from '@h-ai/runner'
import type { z } from 'zod'
import type { A2ADeps } from './a2a/ai-a2a-functions.js'
import type { ACPPlatformPolicy } from './acp/ai-acp-platform.js'
import type { ACPAgentAdapter, ACPOperations } from './acp/ai-acp-types.js'

import type { AIConfig } from './ai-config.js'
import type { AIInitOptions } from './ai-types.js'
import type { CompressOperations } from './compress/ai-compress-types.js'
/**
 * @h-ai/ai — 子功能组装工厂
 *
 * 将所有子功能的创建逻辑集中在此文件，main.ts 仅做生命周期管理和 API 编排。
 * @module ai-functions
 */

import type { PersistedContextState } from './context/ai-context-state.js'
import type { ContextOperations } from './context/ai-context-types.js'

import type { EmbeddingOperations } from './embedding/ai-embedding-types.js'
import type { FileOperations } from './file/ai-file-types.js'
import type { KnowledgeOperations } from './knowledge/ai-knowledge-types.js'
import type { ChatRecord } from './llm/ai-llm-types.js'
import type { MCPJobFiles } from './mcp/ai-mcp-types.js'
import type { MemoryOperations } from './memory/ai-memory-types.js'
import type { MemoryVectorNamespace } from './memory/ai-memory-vector-namespace.js'
import type { MemoryVectorScanState } from './memory/ai-memory-vector-scan.js'
import type { MemoryVectorJob, StoredMemory } from './memory/ai-memory-vector-sync.js'
import type {
  PersonaOperations,
  PersonaProfile,
} from './persona/ai-persona-types.js'
import type { RagOperations } from './rag/ai-rag-types.js'
import type { ReasoningOperations } from './reasoning/ai-reasoning-types.js'
import type { ResourceRecord } from './registry/ai-registry-functions.js'
import type {
  ManagedAudioOperations,
  ManagedImageOperations,
  ManagedLLMOperations,
  ManagedMCPOperations,
  ManagedRetrievalOperations,
} from './registry/ai-registry-types.js'
import type { RerankOperations } from './rerank/ai-rerank-types.js'
import type { RetrievalSource } from './retrieval/ai-retrieval-types.js'
import type { AIStoreProvider, SessionInfo } from './store/ai-store-types.js'
import type { SummaryOperations } from './summary/ai-summary-types.js'
import type { TokenOperations } from './token/ai-token-types.js'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { createA2AStores } from './a2a/ai-a2a-functions.js'
import { resolveEnvironment } from './acp/ai-acp-adapters.js'

import { createACPOperations } from './acp/ai-acp-functions.js'
import {
  AIConfigSchema,
  AudioConfigSchema,
  AudioModelEntrySchema,
  CompressConfigSchema,
  ImageConfigSchema,
  ImageModelEntrySchema,
  KnowledgeConfigSchema,
  MCPExternalServerSchema,
  MemoryConfigSchema,
  ModelEntrySchema,
  RetrievalSourceSchema,
  SummaryConfigSchema,
  TokenConfigSchema,
} from './ai-config.js'
import { aiM } from './ai-i18n.js'
import { HaiAIError } from './ai-types.js'

import { createAudioOperations } from './audio/ai-audio-functions.js'
import { createCompressOperations } from './compress/ai-compress-functions.js'
import { createContextOperations } from './context/ai-context-functions.js'
import { createEmbeddingOperations } from './embedding/ai-embedding-functions.js'
import { createFileOperations, parseBoundedLocalFile } from './file/ai-file-functions.js'
import { createImageOperations } from './image/ai-image-functions.js'
import { createKnowledgeOperations } from './knowledge/ai-knowledge-functions.js'
import { createAILLMFunctions } from './llm/ai-llm-functions.js'
import { createAIMCPFunctions } from './mcp/ai-mcp-functions.js'
import { createMCPServiceOperations } from './mcp/ai-mcp-services.js'
import { createMemoryOperations } from './memory/ai-memory-facade.js'
import { bindMemoryVectorNamespace } from './memory/ai-memory-vector-namespace.js'
import { createMem0MemoryOperations } from './memory/providers/ai-memory-provider-mem0.js'
import { assembleNativeMemory } from './memory/providers/ai-memory-provider-native.js'
import { createPersonaOperations } from './persona/ai-persona-functions.js'
import { createRagOperations } from './rag/ai-rag-functions.js'
import { createReasoningOperations } from './reasoning/ai-reasoning-functions.js'
import { createResourceRegistry } from './registry/ai-registry-functions.js'
import { createRerankOperations } from './rerank/ai-rerank-functions.js'
import { createRetrievalOperations } from './retrieval/ai-retrieval-functions.js'
import { createDbStoreProviderFromModules, isDbStoreAvailable } from './store/providers/ai-store-provider-db.js'
import { createMemoryStoreProvider } from './store/providers/ai-store-provider-memory.js'
import { createSummaryOperations } from './summary/ai-summary-functions.js'
import { createTokenOperations } from './token/ai-token-functions.js'

/**
 * 子功能组装依赖
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function dependencies(storeProvider: AIStoreProvider, datapipe: DatapipeFunctions): AISubsystemDeps {
 *   return { storeProvider, datapipe }
 * }
 * ```
 */
export interface AISubsystemDeps {
  storeProvider: AIStoreProvider
  acpAdapters?: Record<string, ACPAgentAdapter>
  runner?: RunnerFunctions
  acpPolicy?: ACPPlatformPolicy
  mcpJobFiles?: MCPJobFiles
  datapipe: DatapipeFunctions
}

/**
 * 子功能组装结果
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * function openContext(subsystems: AISubsystems) {
 *   const result = subsystems.context.createManager({ scope: { objectId: 'user-1', sessionId: 'session-1' } })
 *   if (!result.success) throw new Error(result.error.message)
 *   return result.data
 * }
 * ```
 */
export interface AISubsystems {
  /** 使已捕获的资源清单句柄失效并结束内部后台操作。 */
  closeRegistries: () => Promise<void>
  /** 在统一初始化之前创建的 A2A 存储 */
  a2aStores: A2ADeps | null
  llm: ManagedLLMOperations
  acp: ACPOperations
  mcp: ManagedMCPOperations
  embedding: EmbeddingOperations
  reasoning: ReasoningOperations
  rerank: RerankOperations
  retrieval: ManagedRetrievalOperations
  rag: RagOperations
  knowledge: KnowledgeOperations
  memory: MemoryOperations
  persona: PersonaOperations
  token: TokenOperations
  summary: SummaryOperations
  compress: CompressOperations
  context: ContextOperations
  file: FileOperations
  audio: ManagedAudioOperations
  image: ManagedImageOperations
}

// 运行时按实际功能注册；迁移进程注册全部可选关系表，不初始化模型或向量连接。
function createAIStores(storeProvider: AIStoreProvider, useMem0Oss: boolean, a2a: boolean) {
  // 通过 Provider 创建存储实例
  const chatRecordStore = storeProvider.createRelStore<ChatRecord>(
    'hai_ai_chat_records',
    { hasObjectId: true, hasSessionId: true },
  )
  const sessionStore = storeProvider.createRelStore<SessionInfo>(
    'hai_ai_sessions',
    { hasObjectId: true },
  )
  const sourceStore = storeProvider.createRelStore<RetrievalSource>(
    'hai_ai_retrieval_sources',
  )
  const memoryStore = useMem0Oss
    ? null
    : storeProvider.createRelStore<StoredMemory>('hai_ai_memory', {
        hasObjectId: true,
        hasScopeIndex: true,
        hasMemoryVectorIndex: true,
        serializeWrites: true,
      })
  const memoryVectorQueue = memoryStore?.withRelatedWriteLock
    ? storeProvider.createRelStore<MemoryVectorJob>('hai_ai_memory_vector_outbox', { hasUpdatedAtIndex: true })
    : undefined
  const contextStore = storeProvider.createRelStore<PersistedContextState>(
    'hai_ai_context',
    { hasObjectId: true, hasSessionId: true },
  )
  const personaStore = storeProvider.createRelStore<PersonaProfile>(
    'hai_ai_persona',
    { hasObjectId: true },
  )
  const a2aStores = a2a
    ? createA2AStores(storeProvider)
    : null

  const memoryNamespace = memoryStore
    ? storeProvider.createRelStore<MemoryVectorNamespace>('hai_ai_memory_vector_namespace', { serializeWrites: true })
    : undefined
  const memoryVectorScan = memoryStore?.getMemoryVectorIds
    ? storeProvider.createRelStore<MemoryVectorScanState>('hai_ai_memory_vector_scan', { serializeWrites: true })
    : undefined

  const llmModelStore = storeProvider.createRelStore<ResourceRecord<z.output<typeof ModelEntrySchema>>>('hai_ai_llm_models')
  const audioStore = storeProvider.createRelStore<
    ResourceRecord<z.output<typeof AudioModelEntrySchema>>
  >('hai_ai_audio_models')
  const imageStore = storeProvider.createRelStore<
    ResourceRecord<z.output<typeof ImageModelEntrySchema>>
  >('hai_ai_image_models')
  const mcpStore = storeProvider.createRelStore<
    ResourceRecord<z.output<typeof MCPExternalServerSchema>>
  >('hai_ai_mcp_servers')
  return {
    chatRecordStore,
    sessionStore,
    sourceStore,
    memoryStore,
    memoryVectorQueue,
    contextStore,
    personaStore,
    a2aStores,
    memoryNamespace,
    memoryVectorScan,
    llmModelStore,
    audioStore,
    imageStore,
    mcpStore,
  }
}

function supportsSchema() {
  return reldb.isInitialized && (reldb.config?.type === 'postgresql' || reldb.config?.type === 'sqlite')
}

/**
 * 迁移账号准备持久表，不发布 AI 运行实例。已存在的表只校验结构。
 * @example 模块内部上下文
 * ```ts
 * async function migrate() { return prepareAIStoreSchema() }
 * ```
 */
export async function prepareAIStoreSchema(): Promise<HaiResult<void>> {
  if (!supportsSchema())
    return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_storeSchemaUnavailable'))
  const provider = createDbStoreProviderFromModules('prepare')
  try {
    createAIStores(provider, false, true)
    // ACP 在组装时登记表，只有 registerManagedExecutors 才会启动执行器。
    const acp = createACPOperations(provider, AIConfigSchema.parse({}))
    await acp.close()
    await provider.initialize()
    return core.ok(undefined)
  }
  catch (cause) {
    const failure = core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_initFailed', {
      params: {
        error: String(cause),
      },
    }), cause)
    if (!failure.success)
      core.logger.error('AI schema preparation failed', { code: failure.error.code, traceId: failure.error.traceId })
    return failure
  }
  finally {
    await provider.close?.()
  }
}

/**
 * 组装所有 AI 子功能实例
 *
 * 根据 parsed config 和外部依赖创建所有子功能操作接口。
 * 与 main.ts 解耦——main 仅负责生命周期，本函数负责创建逻辑。
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function assemble(config: AIConfig, dependencies: AISubsystemDeps) {
 *   // 生命周期与失败清理由 ai.init/close 管理，此工厂复用注入的真实依赖。
 *   const subsystems = await createAISubsystems(config, dependencies)
 *   const result = subsystems.context.createManager({ scope: { objectId: 'user-1', sessionId: 'session-1' } })
 *   if (!result.success) throw new Error(result.error.message)
 *   return subsystems
 * }
 * ```
 */
export async function createAISubsystems(
  config: AIConfig,
  deps: AISubsystemDeps,
): Promise<AISubsystems> {
  const { storeProvider, datapipe: datapipeDep } = deps

  // 记忆后端：Mem0 数据格式适配自管理存储，无需 hai 的 memoryStore / memoryVectorStore
  const memoryParsed = MemoryConfigSchema.parse(config.memory ?? {})
  const useMem0Oss = memoryParsed.provider === 'mem0'

  const { chatRecordStore, sessionStore, sourceStore, memoryStore, memoryVectorQueue, contextStore, personaStore, a2aStores, memoryNamespace, memoryVectorScan, llmModelStore, audioStore, imageStore, mcpStore }
    = createAIStores(storeProvider, useMem0Oss, !!config.a2a)

  let registriesOpen = true
  const isOpen = () => registriesOpen
  const configuredModels = structuredClone(config.llm.models ?? [])
  const configuredModelIds = new Set(configuredModels.map(model => model.id))
  const llmModels = createResourceRegistry(llmModelStore, ModelEntrySchema, configuredModels, isOpen)
  const audioModels = createResourceRegistry(
    audioStore,
    AudioModelEntrySchema,
    config.audio?.models ?? [],
    isOpen,
  )
  const imageModels = createResourceRegistry(
    imageStore,
    ImageModelEntrySchema,
    config.image?.models ?? [],
    isOpen,
  )
  const mcpServers = createResourceRegistry(
    mcpStore,
    MCPExternalServerSchema,
    config.mcp?.servers ?? [],
    isOpen,
  )
  const retrievalSources = createResourceRegistry(
    sourceStore,
    RetrievalSourceSchema,
    config.retrieval?.sources ?? [],
    isOpen,
  )
  async function llmConfig(): Promise<AIConfig> {
    return {
      ...config,
      llm: { ...config.llm, models: await llmModels.values() },
    }
  }
  async function scenarioModels(scenario: 'chat' | 'embedding' | 'rerank', explicit?: string): Promise<AIConfig['llm']> {
    const modelId = (explicit || undefined) ?? config.llm.scenarios?.[scenario] ?? config.llm.scenarios?.default
    if (!modelId)
      return config.llm
    const match = await llmModels.read(modelId)
    let model = match?.value
    if (!model && explicit) {
      model = configuredModels.find(item => item.model === explicit)
      if (!model) {
        const candidates = await llmModelStore.query({
          where: {
            model: explicit,
            __deleted: { $ne: true },
          },
        })
        model = candidates.find(item => !item.__deleted && !configuredModelIds.has(item.id) && item.model === explicit)
      }
    }
    return {
      ...config.llm,
      models: model
        ? [model]
        : [],
    }
  }
  async function audioConfig(): Promise<AIConfig> {
    return {
      ...config,
      audio: AudioConfigSchema.parse({
        ...config.audio,
        models: await audioModels.values(),
      }),
    }
  }
  async function imageConfig(): Promise<AIConfig> {
    return {
      ...config,
      image: ImageConfigSchema.parse({
        ...config.image,
        models: await imageModels.values(),
      }),
    }
  }
  async function mcpLookup(ids: string[]): Promise<McpServer[]> {
    const servers: McpServer[] = []
    for (const id of ids) {
      const entry = await mcpServers.read(id)
      if (!entry)
        throw new Error('MCP resource missing')
      const server = entry.value
      if (server.transport === 'job')
        throw new Error('Managed MCP jobs require a scoped broker')
      if (server.transport === 'stdio') {
        servers.push({
          name: server.name,
          command: server.command!,
          args: server.args,
          env: Object.entries(resolveEnvironment(server.environmentRefs)).map(
            ([name, value]) => ({ name, value }),
          ),
        })
      }
      else {
        servers.push({
          type: server.transport,
          name: server.name,
          url: server.url!,
          headers: Object.entries(resolveEnvironment(server.headerEnv)).map(
            ([name, value]) => ({ name, value }),
          ),
        })
      }
    }
    return servers
  }
  const acp = createACPOperations(
    storeProvider,
    config,
    deps.acpAdapters,
    llmConfig,
    mcpLookup,
    deps.runner,
    deps.acpPolicy,
  )

  // 统一初始化（建表等）
  await storeProvider.initialize()

  const memoryCollection = memoryNamespace && await bindMemoryVectorNamespace(memoryNamespace, memoryParsed.vectorNamespace)
  const memoryVectorStore = memoryCollection
    ? storeProvider.createVectorStore(memoryCollection)
    : undefined

  const llmOperations = createAILLMFunctions(config, {
    recordStore: chatRecordStore,
    sessionStore,
    async resolveConfig(request) {
      if (!isOpen())
        throw new Error(aiM('ai_notInitialized'))
      if (!request)
        return (await llmConfig()).llm
      if (request.tempModel)
        return config.llm
      return scenarioModels('chat', request.model)
    },
  })
  const llm: ManagedLLMOperations = Object.assign(llmOperations, {
    models: llmModels.operations,
  })

  // Embedding
  async function resourceCall<T>(operation: () => Promise<T>) {
    try {
      return await operation()
    }
    catch {
      return core.err(
        HaiAIError.RESOURCE_OPERATION_FAILED,
        aiM('ai_resourceOperationFailed'),
      )
    }
  }
  const embeddingRuntime = createEmbeddingOperations(config, model => scenarioModels('embedding', model))
  const embedding: EmbeddingOperations = {
    embed: request => resourceCall(() => embeddingRuntime.embed(request)),
    embedText: text => resourceCall(() => embeddingRuntime.embedText(text)),
    embedBatch: texts => resourceCall(() => embeddingRuntime.embedBatch(texts)),
  }

  // Reasoning（依赖 LLM）
  const reasoning: ReasoningOperations = {
    run: (query, options) => resourceCall(async () => createReasoningOperations(await llmConfig(), llm).run(query, options)),
    async* runStream(query, options) { yield* createReasoningOperations(await llmConfig(), llm).runStream(query, options) },
  }

  // Rerank
  const rerankRuntime = createRerankOperations(config, model => scenarioModels('rerank', model))
  const rerank: RerankOperations = {
    rerank: request => resourceCall(() => rerankRuntime.rerank(request)),
    rerankTexts: (query, texts, topN) => resourceCall(() => rerankRuntime.rerankTexts(query, texts, topN)),
  }

  const knowledgeStore = storeProvider.createKnowledgeStore?.()
  const retrieval: ManagedRetrievalOperations = Object.assign(
    createRetrievalOperations(
      embedding,
      storeProvider,
      sourceStore,
      rerank,
      retrievalSources,
      knowledgeStore,
    ),
    { sources: retrievalSources.operations },
  )

  // RAG（依赖 LLM + Retrieval）
  const rag = createRagOperations(llm, retrieval)

  // Knowledge（依赖 KnowledgeStore + LLM + Embedding + datapipe）
  const knowledgeParsed = KnowledgeConfigSchema.parse(config.knowledge ?? {})
  const knowledge = createKnowledgeOperations(
    knowledgeParsed,
    llm,
    embedding,
    datapipeDep,
    knowledgeStore,
  )

  const nativeMemory = memoryStore && memoryVectorStore
    ? assembleNativeMemory(memoryParsed, llm, embedding, memoryStore, memoryVectorStore, memoryVectorQueue, memoryVectorScan, memoryCollection)
    : undefined
  const memoryCore = nativeMemory?.operations ?? await createMem0MemoryOperations({
    config: memoryParsed,
    embedding,
    llm,
    collectionName: 'hai_ai_memory',
    embeddingDims: config.embedding?.dimensions,
    vectorBackend: storeProvider.getVectorBackend?.(),
  })
  // 封装出对外的公共记忆接口（作用域绑定 scoped + 管理接口 admin + clear 空过滤保护）
  const memory: MemoryOperations = createMemoryOperations(memoryCore)

  // Token / Summary / Compress
  const tokenParsed = TokenConfigSchema.parse(config.token ?? {})
  const summaryParsed = SummaryConfigSchema.parse(config.summary ?? {})
  const compressParsed = CompressConfigSchema.parse(config.compress ?? {})

  const token = createTokenOperations(tokenParsed)
  const summary: SummaryOperations = {
    generate: (messages, options) => resourceCall(async () => createSummaryOperations((await llmConfig()).llm, llm, token, summaryParsed).generate(messages, options)),
    summarize: (messages, options) => resourceCall(async () => createSummaryOperations((await llmConfig()).llm, llm, token, summaryParsed).summarize(messages, options)),
  }
  const compress = createCompressOperations(
    compressParsed,
    token,
    summary,
    config.llm.maxTokens ?? 4096,
  )

  const context = createContextOperations(
    compressParsed,
    token,
    compress,
    contextStore,
    sessionStore,
    {
      llm,
      memory: memory ?? undefined,
      rag: rag ?? undefined,
      reasoning: reasoning ?? undefined,
      summary,
    },
  )

  // Persona（全局共享的 AI 角色档案）
  const persona = createPersonaOperations(personaStore)

  // File（依赖 LLM）
  const file: FileOperations = {
    parse: request => resourceCall(async () => request.options?.mode === 'local'
      ? parseBoundedLocalFile(request)
      : createFileOperations(await llmConfig(), llm).parse(request)),
    parseText: (content, filename) => resourceCall(async () => createFileOperations(await llmConfig(), llm).parseText(content, filename)),
  }

  // Audio（语音识别 / 语音合成，独立平台 Provider）
  async function currentAudio() {
    return createAudioOperations(await audioConfig())
  }
  const audio: ManagedAudioOperations = {
    models: audioModels.operations,
    transcribe: request =>
      resourceCall(async () => (await currentAudio()).transcribe(request)),
    synthesize: request =>
      resourceCall(async () => (await currentAudio()).synthesize(request)),
    async* transcribeStream(request) {
      yield* (await currentAudio()).transcribeStream(request)
    },
    async* synthesizeStream(request) {
      yield* (await currentAudio()).synthesizeStream(request)
    },
    getCapabilities: request =>
      resourceCall(async () => (await currentAudio()).getCapabilities(request)),
  }
  const image: ManagedImageOperations = {
    models: imageModels.operations,
    generate: request =>
      resourceCall(async () =>
        createImageOperations(await imageConfig()).generate(request),
      ),
  }

  // MCP 在其他异步装配完成后注册执行处理器和预热池。
  const mcpServices = createMCPServiceOperations(
    async id => (await mcpServers.read(id))?.value,
    deps.runner,
    deps.mcpJobFiles,
    config.mcp?.servers,
  )
  const managedMCPServers: ManagedMCPOperations['servers'] = {
    ...mcpServers.operations,
    register: input => input?.pool?.maxTotal === undefined
      ? mcpServers.operations.register(input)
      : Promise.resolve(core.err(HaiAIError.RESOURCE_INVALID, aiM('ai_resourceInvalid'))),
    update: (input, version) => input?.pool?.maxTotal === undefined
      ? mcpServers.operations.update(input, version)
      : Promise.resolve(core.err(HaiAIError.RESOURCE_INVALID, aiM('ai_resourceInvalid'))),
  }
  const mcp: ManagedMCPOperations = Object.assign(createAIMCPFunctions(), {
    servers: managedMCPServers,
    services: mcpServices.operations,
  })
  nativeMemory?.sync?.start()

  return {
    closeRegistries: async () => {
      mcpServices.close()
      registriesOpen = false
      await nativeMemory?.sync?.close()
    },
    a2aStores,
    llm,
    acp,
    mcp,
    embedding,
    reasoning,
    rerank,
    retrieval,
    rag,
    knowledge,
    memory,
    persona,
    token,
    summary,
    compress,
    context,
    file,
    audio,
    image,
  }
}

/**
 * 选择 AI 初始化实际使用的存储，并按部署环境核验共享状态要求。
 * @param provided - 应用显式注入的后端；省略时优先使用已就绪的数据库，随后回退到内存。
 * @param logger - AI 初始化日志。
 * @returns 选中的存储后端；部署要求共享状态但后端只在进程内可见时返回配置失败。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function readStateScope(provider: AIStoreProvider, logger: Logger) {
 *   const result = selectAIStoreProvider(provider, logger)
 *   if (!result.success) return result
 *   return result.data.stateScope
 * }
 * ```
 */
export function selectAIStoreProvider(provided: AIStoreProvider | undefined, logger: Logger, options?: AIInitOptions): HaiResult<AIStoreProvider> {
  const { schemaMode } = options ?? {}
  if ((schemaMode !== undefined && schemaMode !== 'auto' && schemaMode !== 'validate')
    || (schemaMode === 'validate'
      && (provided || !isDbStoreAvailable() || !supportsSchema()))) {
    return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_storeSchemaUnavailable'))
  }
  // 注入存储 Provider：外部 Provider > 已初始化的 DB Provider > 进程内临时 Provider。
  // 临时 Provider 让 LLM-only 场景零依赖启动；生产持久化仍应显式初始化 reldb + vecdb。
  let storeProvider: AIStoreProvider
  if (provided) {
    storeProvider = provided
  }
  else if (isDbStoreAvailable()) {
    storeProvider = createDbStoreProviderFromModules(schemaMode)
  }
  else {
    storeProvider = createMemoryStoreProvider()
    logger.warn('AI is using the ephemeral in-memory store; initialize reldb and vecdb before ai.init() for persistent data')
  }
  if (core.module.requiresSharedState(process.env) && storeProvider.stateScope !== 'shared')
    return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_sharedBackendRequired'))
  return core.ok(storeProvider)
}
