import type { ErrorInfo, HaiResult } from '@h-ai/core'
import type { RunnerFunctions } from '@h-ai/runner'
import type { A2AOperations } from './a2a/ai-a2a-types.js'
import type { ACPPlatformPolicy } from './acp/ai-acp-platform.js'
/**
 * @h-ai/ai — 公共类型定义
 *
 * 聚合导出模块根类型和子功能类型，供外部通过 `@h-ai/ai` 一站式引入。
 * @module ai-types
 */

import type { ACPAgentAdapter, ACPOperations } from './acp/ai-acp-types.js'

import type { AIConfig, AIConfigInput } from './ai-config.js'
import type { CompressOperations } from './compress/ai-compress-types.js'
import type { ContextOperations } from './context/ai-context-types.js'
import type { EmbeddingOperations } from './embedding/ai-embedding-types.js'
import type { FileOperations } from './file/ai-file-types.js'
import type { KnowledgeOperations } from './knowledge/ai-knowledge-types.js'
import type { StreamOperations, ToolsOperations } from './llm/ai-llm-types.js'
import type { MCPJobFiles } from './mcp/ai-mcp-types.js'
import type { MemoryOperations } from './memory/ai-memory-types.js'
import type { PersonaOperations } from './persona/ai-persona-types.js'
import type { RagOperations } from './rag/ai-rag-types.js'
import type { ReasoningOperations } from './reasoning/ai-reasoning-types.js'
import type { ManagedAudioOperations, ManagedImageOperations, ManagedLLMOperations, ManagedMCPOperations, ManagedRetrievalOperations } from './registry/ai-registry-types.js'
import type { RerankOperations } from './rerank/ai-rerank-types.js'
import type { AIStoreProvider } from './store/ai-store-types.js'
import type { SummaryOperations } from './summary/ai-summary-types.js'
import type { TokenOperations } from './token/ai-token-types.js'
import { core } from '@h-ai/core'

// ─── 错误定义（照 @h-ai/core 范式） ───

/**
 * AI 错误信息映射（错误码:HTTP状态码）。
 *
 * 错误码采用 3 位数字格式（000-999），HTTP 状态码遵循标准 HTTP 规范。
 * 完整错误码将自动生成为：`hai:ai:NNN`
 */
const AIErrorInfo = {
  // 通用 (000-009)
  INTERNAL_ERROR: '000:500',
  ACP_GIT_NOT_FOUND: '070:500',
  ACP_OPERATION_FAILED: '071:500',
  ACP_INVALID_REQUEST: '072:400',
  ACP_NOT_FOUND: '073:404',
  ACP_BUSY: '074:409',
  ACP_UNSUPPORTED: '075:422',
  ACP_CANCELLED: '076:499',
  ACP_TIMEOUT: '077:504',
  ACP_OUTPUT_INVALID: '078:422',
  ACP_CONFLICT: '079:409',
  ACP_PARTIAL_FAILURE: '080:409',
  ACP_CLOSED: '081:409',
  ACP_RUNTIME_UNAVAILABLE: '082:503',
  ACP_MODEL_INCOMPATIBLE: '083:422',
  ACP_CLEANUP_FAILED: '084:500',
  ACP_DELIVERY_UNAVAILABLE: '085:409',

  // 初始化 (010-019)
  NOT_INITIALIZED: '010:500',
  CONFIGURATION_ERROR: '011:500',
  INIT_IN_PROGRESS: '012:500',
  RERANK_API_ERROR: '020:502',
  RERANK_INVALID_REQUEST: '021:400',

  // LLM (100-199)
  API_ERROR: '100:502',
  INVALID_REQUEST: '101:400',
  RATE_LIMITED: '102:429',
  TIMEOUT: '103:504',
  MODEL_NOT_FOUND: '104:404',
  CONTEXT_LENGTH_EXCEEDED: '105:400',
  LLM_RECORD_FAILED: '106:500',
  LLM_HISTORY_FAILED: '107:500',

  // MCP (200-299)
  MCP_CONNECTION_ERROR: '200:502',
  MCP_PROTOCOL_ERROR: '201:502',
  MCP_TOOL_ERROR: '202:500',
  MCP_RESOURCE_ERROR: '203:500',
  MCP_SERVER_ERROR: '204:502',
  MCP_TOOL_FORBIDDEN: '205:403',
  MCP_TOOL_CANCELLED: '206:499',

  // Embedding (300-399)
  EMBEDDING_API_ERROR: '300:502',
  EMBEDDING_MODEL_NOT_FOUND: '301:404',
  EMBEDDING_INPUT_TOO_LONG: '302:400',

  // 工具 (400-499)
  TOOL_PROTOCOL_ERROR: '400:400',
  TOOL_RESULT_ERROR: '401:500',

  // Reasoning (500-599)
  REASONING_FAILED: '500:500',
  REASONING_MAX_ROUNDS: '501:400',
  REASONING_STRATEGY_NOT_FOUND: '502:404',

  // Retrieval (600-699)
  RETRIEVAL_FAILED: '600:500',
  RETRIEVAL_SOURCE_NOT_FOUND: '601:404',

  // RAG (700-799)
  RAG_FAILED: '700:500',
  RAG_CONTEXT_BUILD_FAILED: '701:500',

  // Knowledge (800-899)
  KNOWLEDGE_SETUP_FAILED: '800:500',
  KNOWLEDGE_INGEST_FAILED: '801:500',
  KNOWLEDGE_RETRIEVE_FAILED: '802:500',
  KNOWLEDGE_ENTITY_EXTRACT_FAILED: '803:500',
  KNOWLEDGE_NOT_SETUP: '804:500',
  KNOWLEDGE_COLLECTION_NOT_FOUND: '805:404',

  // Memory (900-949)
  MEMORY_EXTRACT_FAILED: '900:500',
  MEMORY_STORE_FAILED: '901:500',
  MEMORY_RECALL_FAILED: '902:500',
  MEMORY_NOT_FOUND: '903:404',
  MEMORY_ENRICH_FAILED: '904:500',
  MEMORY_PROMOTE_FAILED: '905:500',
  MEMORY_LIST_INCOMPLETE: '906:422',

  // Persona (910-919)
  PERSONA_NOT_FOUND: '910:404',
  PERSONA_SAVE_FAILED: '911:500',

  // File (030-049)
  FILE_PARSE_FAILED: '030:500',
  FILE_UNSUPPORTED_FORMAT: '031:400',
  FILE_OCR_FAILED: '032:500',
  FILE_INVALID_CONTENT: '033:400',
  FILE_LOCAL_BUSY: '034:429',
  FILE_LOCAL_CANCELLED: '035:499',
  FILE_LOCAL_TIMEOUT: '036:504',

  // Audio (050-059)
  AUDIO_INVALID_REQUEST: '050:400',
  AUDIO_MODEL_NOT_FOUND: '051:404',
  AUDIO_PROVIDER_NOT_FOUND: '052:404',
  AUDIO_UNSUPPORTED_INPUT: '053:400',
  AUDIO_UPSTREAM_ERROR: '054:502',
  AUDIO_PROTOCOL_ERROR: '055:502',
  AUDIO_CONNECTION_FAILED: '056:502',
  AUDIO_TIMEOUT: '057:504',
  AUDIO_INPUT_TOO_LARGE: '058:413',
  AUDIO_CANCELLED: '059:499',

  // Image (060-069)
  IMAGE_INVALID_REQUEST: '060:400',
  IMAGE_MODEL_NOT_FOUND: '061:404',
  IMAGE_PROVIDER_NOT_FOUND: '062:404',
  IMAGE_UPSTREAM_ERROR: '063:502',
  IMAGE_PROTOCOL_ERROR: '064:502',
  IMAGE_CANCELLED: '065:499',
  IMAGE_DOWNLOAD_BLOCKED: '066:502',
  IMAGE_TOO_LARGE: '067:413',
  IMAGE_TIMEOUT: '068:504',

  // 可维护资源清单（090-094）
  RESOURCE_READ_ONLY: '090:403',
  RESOURCE_NOT_FOUND: '091:404',
  RESOURCE_CONFLICT: '092:409',
  RESOURCE_INVALID: '093:400',
  RESOURCE_OPERATION_FAILED: '094:500',

  // Context (950-999)
  CONTEXT_COMPRESS_FAILED: '950:500',
  CONTEXT_SUMMARIZE_FAILED: '951:500',
  CONTEXT_TOKEN_ESTIMATE_FAILED: '952:500',
  CONTEXT_BUDGET_EXCEEDED: '953:400',
  CONTEXT_TURN_NOT_FOUND: '954:404',
  CONTEXT_TURN_INVALID_STATE: '955:409',
  CONTEXT_BUSY: '956:409',

  // Store (960-969)
  STORE_FAILED: '960:500',
  STORE_NOT_AVAILABLE: '961:503',

  // Session (970-979)
  SESSION_NOT_FOUND: '970:404',
  SESSION_FAILED: '971:500',

  // A2A (980-999)
  A2A_NOT_CONFIGURED: '980:500',
  A2A_HANDLE_FAILED: '981:500',
  A2A_REMOTE_CALL_FAILED: '982:502',
  A2A_AUTH_FAILED: '983:401',
  A2A_LIST_MESSAGES_FAILED: '984:500',
} as const satisfies ErrorInfo

/**
 * AI 模块标准错误定义。通过错误码比较分支，用户文案由业务边界本地化。
 *
 * @example
 * ```ts
 * import { HaiAIError } from '@h-ai/ai'
 * import { core } from '@h-ai/core'
 * const result = core.err(HaiAIError.NOT_INITIALIZED, 'AI is not initialized')
 * if (!result.success) {
 *   const status = result.error.httpStatus
 *   const code = result.error.code
 * }
 * ```
 */
export const HaiAIError = core.error.buildHaiErrorsDef('ai', AIErrorInfo)

// ─── 初始化选项 ───

/**
 * AI 初始化运行时选项
 *
 * 用于传入运行时对象（如自定义 StoreProvider），
 * 这些对象无法通过 Zod 配置 Schema 传递。
 *
 * @example
 * ```ts
 * import { type AIConfigInput, type AIInitOptions, type AIStoreProvider, ai } from '@h-ai/ai'
 * async function start(config: AIConfigInput, storeProvider: AIStoreProvider) {
 *   const options: AIInitOptions = { storeProvider }
 *   const result = await ai.init(config, options)
 *   if (!result.success) throw new Error(result.error.message)
 * }
 * ```
 */
export interface AIInitOptions {
  /** 内置 PostgreSQL/SQLite 存储的结构策略。validate 只检查已准备的库，缺少依赖也拒绝启动。 */
  schemaMode?: 'auto' | 'validate'
  /** 由应用初始化和关闭的受管执行实例。 */
  runner?: RunnerFunctions
  /** 应用对受管 ACP 请求执行的可信授权。 */
  acpPolicy?: ACPPlatformPolicy
  /** 在作业领取者上验证文件权限、读入对象和暂存结果。 */
  mcpJobFiles?: MCPJobFiles
  /** 可信服务端扩展：为其他 ACP 智能体生成原生配置。 */
  acpAdapters?: Record<string, ACPAgentAdapter>
  /**
   * 自定义存储 Provider
   *
   * 提供后 AI 模块将使用此 Provider，而不采用自动选择的存储实现。
   * 未提供时：reldb + vecdb 已初始化则使用持久化 DB Provider，否则使用进程内临时 Provider。
   */
  storeProvider?: AIStoreProvider
}

// ─── AIFunctions 接口 ───

/**
 * AI 服务接口（通过 `ai` 对象访问）
 *
 * 所有 AI 功能的统一入口，需先调用 `init()` 初始化后才能使用 `llm`、`mcp` 操作。
 * `tools` 和 `stream` 为纯函数，无需初始化即可使用。
 *
 * @example
 * ```ts
 * import { type AIConfigInput, type AIInitOptions, ai } from '@h-ai/ai'
 * // 一次性脚本示例；服务应用在启动阶段 init，在停止接入请求后 close。
 * async function run(config: AIConfigInput, options: AIInitOptions) {
 *   const ready = await ai.init(config, options)
 *   if (!ready.success) throw new Error(ready.error.message)
 *   try {
 *     const answer = await ai.llm.ask('你好', { objectId: 'user-1' })
 *     if (!answer.success) throw new Error(answer.error.message)
 *     return answer.data
 *   }
 *   finally {
 *     await ai.close()
 *   }
 * }
 * ```
 */
export interface AIFunctions {
  /** A2A 协议对象构建器；无需初始化。 */
  AgentEvent: typeof import('./a2a/ai-a2a-types.js').AgentEvent
  /** A2A 消息构建器；无需初始化。 */
  Message: typeof import('./a2a/ai-a2a-types.js').Message
  /** A2A 消息部分构建器；无需初始化。 */
  Part: typeof import('./a2a/ai-a2a-types.js').Part
  /** A2A 发送请求构建器；无需初始化。 */
  SendMessageRequest: typeof import('./a2a/ai-a2a-types.js').SendMessageRequest
  /** A2A 任务构建器；无需初始化。 */
  Task: typeof import('./a2a/ai-a2a-types.js').Task
  /** A2A 任务产物事件构建器；无需初始化。 */
  TaskArtifactUpdateEvent: typeof import('./a2a/ai-a2a-types.js').TaskArtifactUpdateEvent
  /** A2A 任务状态构建器；无需初始化。 */
  TaskStatus: typeof import('./a2a/ai-a2a-types.js').TaskStatus
  /** A2A 任务状态事件构建器；无需初始化。 */
  TaskStatusUpdateEvent: typeof import('./a2a/ai-a2a-types.js').TaskStatusUpdateEvent
  /** MCP SDK 扩展构造器；无需初始化。 */
  McpServer: typeof import('./mcp/ai-mcp-server.js').McpServer
  /** MCP SDK 扩展构造器；无需初始化。 */
  SSEServerTransport: typeof import('./mcp/ai-mcp-server.js').SSEServerTransport
  /** MCP SDK 扩展构造器；无需初始化。 */
  StdioServerTransport: typeof import('./mcp/ai-mcp-server.js').StdioServerTransport
  /** MCP SDK 扩展构造器；无需初始化。 */
  StreamableHTTPServerTransport: typeof import('./mcp/ai-mcp-server.js').StreamableHTTPServerTransport
  /** resolveModelEntry 的公开工具入口；按原签名执行。 */
  resolveModelEntry: typeof import('./ai-config.js').resolveModelEntry
  /** resolveModelApi 的公开工具入口；按原签名执行。 */
  resolveModelApi: typeof import('./ai-config.js').resolveModelApi
  /** resolveAudioModel 的公开工具入口；按原签名执行。 */
  resolveAudioModel: typeof import('./ai-config.js').resolveAudioModel
  /** ensureAudioCredential 的公开工具入口；按原签名执行。 */
  ensureAudioCredential: typeof import('./ai-config.js').ensureAudioCredential
  /** resolveImageModel 的公开工具入口；按原签名执行。 */
  resolveImageModel: typeof import('./ai-config.js').resolveImageModel
  /** serializePlayableAudio 的公开工具入口；按原签名执行。 */
  serializePlayableAudio: typeof import('./audio/ai-audio-serialization.js').serializePlayableAudio
  /** createMcpServer 的公开工具入口；按原签名执行。 */
  createMcpServer: typeof import('./mcp/ai-mcp-server.js').createMcpServer
  /** 迁移账号在 reldb 初始化后、ai.init 之前调用。核验已有表并创建缺失的对象。 */
  prepareSchema: () => Promise<HaiResult<void>>
  /**
   * 初始化 AI 服务
   *
   * 使用 Zod Schema 校验配置，失败返回 `CONFIGURATION_ERROR`。
   * 重复调用会先关闭旧实例再重新初始化。
   *
   * @param config - AI 配置（可选，默认使用空对象并应用 Schema 默认值）
   * @param options - 运行时选项（可选，用于传入自定义 StoreProvider 等运行时对象）
   * @returns 成功返回 `ok(undefined)`；配置校验失败返回 `err(HaiAIError.CONFIGURATION_ERROR)`
   */
  init: (config?: AIConfigInput, options?: AIInitOptions) => Promise<HaiResult<void>>
  /**
   * 关闭 AI 服务，释放内部状态
   *
   * 关闭后 `llm`、`mcp` 操作将返回 `NOT_INITIALIZED` 错误。
   * 先停止接单，再依次释放 A2A、ACP、注册表及存储。任一步骤失败会拒绝，后续关闭从该步骤重试。
   */
  close: () => Promise<void>
  /** 当前脱敏后的配置快照（未初始化时为 `null`） */
  readonly config: AIConfig | null
  /** 是否已初始化（`init()` 成功后为 `true`，`close()` 后为 `false`） */
  readonly isInitialized: boolean
  /** LLM 操作（聊天、流式、模型列表），需要先调用 `init()` */
  readonly llm: ManagedLLMOperations
  /** ACP 智能体、工作区与原生会话，需要先调用 `init()`。 */
  readonly acp: ACPOperations
  /** MCP 本地函数注册及配置/数据库外部服务清单，需要先调用 `init()`。 */
  readonly mcp: ManagedMCPOperations
  /** 模型工具协议适配，工具定义和执行复用 @h-ai/tools；无需初始化 */
  readonly tools: ToolsOperations
  /** 流处理操作（流处理器、SSE 编解码），纯函数，无需初始化 */
  readonly stream: StreamOperations
  /** Embedding 操作（向量嵌入），需要先调用 `init()` */
  readonly embedding: EmbeddingOperations
  /** 推理操作（ReAct / CoT / Plan-Execute），需要先调用 `init()` */
  readonly reasoning: ReasoningOperations
  /** 检索操作（向量检索），需要先调用 `init()` */
  readonly retrieval: ManagedRetrievalOperations
  /** RAG 操作（检索增强生成），需要先调用 `init()` */
  readonly rag: RagOperations
  /** Knowledge 操作（知识库管理与检索），需要先调用 `init()` 和 `knowledge.setup()` */
  readonly knowledge: KnowledgeOperations
  /** Memory 操作（记忆提取、存储、检索、注入），需要先调用 `init()` */
  readonly memory: MemoryOperations
  /** Persona 操作（AI 角色人格档案与系统提示词组合），需要先调用 `init()` */
  readonly persona: PersonaOperations
  /** Token 操作（Token 估算），需要先调用 `init()` */
  readonly token: TokenOperations
  /** Summary 操作（消息摘要生成），需要先调用 `init()` */
  readonly summary: SummaryOperations
  /** Compress 操作（上下文压缩），需要先调用 `init()` */
  readonly compress: CompressOperations
  /** Context 操作（有状态上下文管理器，编排 LLM + Memory + RAG + Reasoning），需要先调用 `init()` */
  readonly context: ContextOperations
  /** Rerank 操作（文档重排序），需要先调用 `init()` */
  readonly rerank: RerankOperations
  /** File 操作（文件内容解析），需要先调用 `init()` */
  readonly file: FileOperations
  /** A2A 操作（Agent-to-Agent 协议），需要先调用 `init()` 并配置 `a2a` */
  readonly a2a: A2AOperations
  /** Audio 操作（语音识别 / 语音合成），需要先调用 `init()` 并配置 `audio` */
  readonly audio: ManagedAudioOperations
  /** Image 操作（文生图），需要先调用 `init()` 并配置 `image` */
  readonly image: ManagedImageOperations
}
