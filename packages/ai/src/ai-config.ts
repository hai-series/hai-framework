/**
 * @h-ai/ai — 错误码 + 配置 Schema
 *
 * 定义 AI 模块的错误码常量、Zod Schema 和配置类型。
 * @module ai-config
 */

import type { HaiError, HaiResult } from '@h-ai/core'
import process from 'node:process'
import { core } from '@h-ai/core'
import { ChunkOptionsSchema, CleanOptionsSchema } from '@h-ai/datapipe'
import { z } from 'zod'
import { ACPConfigSchema } from './acp/ai-acp-config.js'
import { aiM } from './ai-i18n.js'

import { HaiAIError } from './ai-types.js'
import { CompressionStrategySchema } from './compress/ai-compress-types.js'

/**
 * 可选密钥 Schema。
 *
 * 配置文件中的空插值、空白字符串或 YAML null 都表示“未配置”，输出统一为 undefined；
 * 非空密钥保持原值，避免模块调用方重复编写兼容清洗逻辑。
 *
 * @example
 * ```ts
 * import { OptionalSecretSchema } from '@h-ai/ai'
 *
 * const result = OptionalSecretSchema.safeParse(null)
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const OptionalSecretSchema = z.string().nullable().transform(value =>
  value === null || value.trim() === ''
    ? undefined
    : value,
).optional()

// ─── LLM 配置 Schema ───

// ─── 多模型配置 ───

/**
 * 模型场景枚举
 *
 * 预定义的模型使用场景，用于自动选择合适的模型。
 *
 * - `default` — 默认场景（兜底）
 * - `chat` — 对话场景
 * - `reasoning` — 推理场景（ReAct、CoT，需要强逻辑能力）
 * - `plan` — Plan-Execute 规划阶段（需要强推理）
 * - `execute` — Plan-Execute 执行阶段（需要工具调用能力）
 * - `extraction` — 信息提取场景（记忆提取、实体抽取）
 * - `summary` — 摘要/压缩场景（上下文摘要）
 * - `embedding` — 向量嵌入场景
 * - `rerank` — 文档重排序场景
 * - `ocr` — 图片 OCR 识别场景（视觉模型）
 * - `fast` — 快速响应场景（低延迟优先）
 *
 * @example
 * ```ts
 * import { ModelScenarioSchema } from '@h-ai/ai'
 *
 * const result = ModelScenarioSchema.safeParse('summary')
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ModelScenarioSchema = z.enum([
  'default',
  'chat',
  'reasoning',
  'plan',
  'execute',
  'extraction',
  'summary',
  'embedding',
  'rerank',
  'ocr',
  'fast',
])

/**
 * 模型场景类型
 *
 * @example
 * ```ts
 * import type { ModelScenario } from '@h-ai/ai'
 * import { ModelScenarioSchema } from '@h-ai/ai'
 *
 * const config: ModelScenario = ModelScenarioSchema.parse('summary')
 * ```
 */
export type ModelScenario = z.infer<typeof ModelScenarioSchema>

/**
 * LLM API 协议枚举
 *
 * 决定底层通过哪种 API 协议与模型交互（对使用方透明，公共请求/响应形状保持一致）：
 *
 * - `chat` — OpenAI Chat Completions API（`/v1/chat/completions`，默认，兼容绝大多数厂商）
 * - `responses` — OpenAI Responses API（`/v1/responses`，新一代有状态接口）
 * - `anthropic` — Anthropic Messages API（Claude 原生协议，使用 fetch 直接调用）
 *
 * @example
 * ```ts
 * import { ApiTypeSchema } from '@h-ai/ai'
 *
 * const result = ApiTypeSchema.safeParse('anthropic')
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ApiTypeSchema = z.enum(['chat', 'responses', 'anthropic'])

/**
 * LLM API 协议类型
 *
 * @example
 * ```ts
 * import type { ApiType } from '@h-ai/ai'
 * import { ApiTypeSchema } from '@h-ai/ai'
 *
 * const config: ApiType = ApiTypeSchema.parse('anthropic')
 * ```
 */
export type ApiType = z.infer<typeof ApiTypeSchema>

/**
 * 模型能力元数据；缺省字段表示未知，不从调用预算推断容量。
 * @example
 * ```ts
 * import { ModelCapabilitiesSchema } from '@h-ai/ai'
 * const capabilities = ModelCapabilitiesSchema.parse({ contextWindow: 128000, toolCalling: true })
 * ```
 */
export const ModelCapabilitiesSchema = z.strictObject({
  /** 可用上下文总容量（Token）；未知时省略，不由输出预算推断。 */
  contextWindow: z.number().int().positive().optional(),
  /** 模型单次输出能力上限（Token）；与默认 maxTokens 预算不同。 */
  maxOutputTokens: z.number().int().positive().optional(),
  /** 已确认支持的输入模态；未知时省略。 */
  inputModalities: z.array(z.enum(['text', 'image', 'audio', 'video'])).min(1).optional(),
  /** 已确认支持的输出模态；仍需调用接口支持。 */
  outputModalities: z.array(z.enum(['text', 'image', 'audio', 'video'])).min(1).optional(),
  /** 模型是否支持函数工具调用；未知时省略。 */
  toolCalling: z.boolean().optional(),
  /** 推理能力元数据，不自动启用推理请求参数。 */
  reasoning: z.strictObject({
    /** 是否支持推理能力。 */
    supported: z.boolean(),
    /** 已确认可选择的推理级别。 */
    efforts: z.array(z.string().min(1)).min(1).optional(),
  }).refine(value => value.supported || !value.efforts, {
    message: aiM('ai_modelCapabilitiesInvalid'),
  }).optional(),
}).refine(value => !value.contextWindow || !value.maxOutputTokens || value.maxOutputTokens <= value.contextWindow, {
  message: aiM('ai_modelCapabilitiesInvalid'),
})

/**
 * 模型条目 Schema
 *
 * 定义单个模型的配置信息，包含唯一 ID、模型名称和可选参数覆盖。
 *
 * @example
 * ```ts
 * import { ModelEntrySchema } from '@h-ai/ai'
 *
 * const result = ModelEntrySchema.safeParse({ id: 'chat', model: 'gpt-4o-mini', temperature: 0.2 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ModelEntrySchema = z.strictObject({
  /** 模型唯一标识（用于 ModelResolver 解析） */
  id: z.string(),
  /** 已确认的模型能力，缺省表示未知 */
  capabilities: ModelCapabilitiesSchema.optional(),
  /** 模型名称（传给 API 的实际模型名） */
  model: z.string(),
  /** API 协议（可选，未指定时回退全局 `protocol`，再回退 `chat`；决定走 Chat Completions / Responses / Anthropic） */
  protocol: ApiTypeSchema.optional(),
  /** API Key 覆盖（可选，未提供时使用全局配置） */
  apiKey: OptionalSecretSchema,
  /** Base URL 覆盖（可选） */
  baseUrl: z.url().optional(),
  /** 最大 Token 数覆盖（可选） */
  maxTokens: z.number().positive().optional(),
  /** 温度覆盖（可选）；null 表示省略该参数。 */
  temperature: z.number().min(0).max(2).nullable().optional(),
  /** 超时覆盖（可选，毫秒） */
  timeout: z.number().positive().optional(),
})

/**
 * 模型条目类型
 *
 * @example
 * ```ts
 * import type { ModelEntry } from '@h-ai/ai'
 * import { ModelEntrySchema } from '@h-ai/ai'
 *
 * const config: ModelEntry = ModelEntrySchema.parse({ id: 'chat', model: 'gpt-4o-mini', temperature: 0.2 })
 * ```
 */
export type ModelEntry = z.infer<typeof ModelEntrySchema>

/**
 * LLM 配置 Schema
 *
 * 配置大模型调用参数：模型名称、API Key、Base URL、温度等。
 * 支持多模型注册和场景映射。
 *
 * 顶层 `apiKey`、`baseUrl`、`maxTokens`、`temperature`、`timeout` 作为全局默认值，
 * 当 `models` 条目中未指定对应字段时，自动回退到这些全局默认值。
 * 通过 `resolveModelEntry()` 统一解析。
 *
 * @example
 * ```ts
 * import { LLMConfigSchema } from '@h-ai/ai'
 *
 * const result = LLMConfigSchema.safeParse({ apiKey: process.env.HAI_AI_LLM_APIKEY, models: [{ id: 'fast', model: 'gpt-4o-mini' }], scenarios: { chat: 'fast', summary: 'fast' } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const LLMConfigSchema = z.strictObject({
  /** 默认服务密钥；模型项可单独覆盖。未填写时读取 HAI_AI_LLM_APIKEY 或对应供应商密钥变量，真实值只放服务端。 */
  apiKey: OptionalSecretSchema,
  /** 默认模型服务地址；使用代理时填写，模型项可覆盖。未填写时按协议读取环境地址或使用供应商默认地址。 */
  baseUrl: z.url().optional(),
  /** 默认模型名称（默认 `'gpt-4o-mini'`） */
  model: z.string().optional().default('gpt-4o-mini'),
  /** 默认请求格式：chat 为 Chat Completions，responses 为 OpenAI Responses，anthropic 为 Anthropic Messages；模型项可覆盖。 */
  protocol: ApiTypeSchema.optional().default('chat'),
  /** 单次回答最多生成多少 Token，默认 4096；模型项可覆盖，需符合供应商限制。 */
  maxTokens: z.number().positive().optional().default(4096),
  /** 回答的随机程度，0–2，默认 0.7；较低通常更稳定，模型项可覆盖，部分模型不支持自定义。 */
  temperature: z.number().min(0).max(2).optional().default(0.7),
  /** 一次模型请求最多等待多少毫秒，默认 60000；模型项可覆盖。 */
  timeout: z.number().positive().optional().default(60000),
  /** 临时模型客户端缓存存活时间（毫秒，默认 `600000` = 10 分钟；超时后临时模型客户端实例失效并重建） */
  tempModelCacheTtl: z.number().positive().optional().default(600000),
  /** 多模型配置列表（各字段可选，未指定时回退到全局默认值） */
  models: z.array(ModelEntrySchema).optional(),
  /** 场景模型映射（场景名 → 模型 ID 或直接模型名称，各场景均可选） */
  scenarios: z.object(Object.fromEntries(ModelScenarioSchema.options.map(k => [
    k,
    z.string().optional(),
  ])) as Record<ModelScenario, z.ZodOptional<z.ZodString>>).optional(),
})

/**
 * LLM 配置类型
 *
 * @example
 * ```ts
 * import type { LLMConfig } from '@h-ai/ai'
 * import { LLMConfigSchema } from '@h-ai/ai'
 *
 * const config: LLMConfig = LLMConfigSchema.parse({ apiKey: process.env.HAI_AI_LLM_APIKEY, models: [{ id: 'fast', model: 'gpt-4o-mini' }], scenarios: { chat: 'fast', summary: 'fast' } })
 * ```
 */
export type LLMConfig = z.infer<typeof LLMConfigSchema>

/**
 * 已解析的模型配置
 *
 * 由 `resolveModelEntry()` 返回，包含模型名称和完整的参数配置（已合并全局默认值和环境变量）。
 *
 * @example
 * ```ts
 * import type { ResolvedModelConfig } from '@h-ai/ai'
 *
 * // 展示模型选择，不输出配置中的 apiKey。
 * function label(config: ResolvedModelConfig): string {
 *   return `${config.protocol}/${config.model}, timeout=${config.timeout}ms`
 * }
 * ```
 */
export interface ResolvedModelConfig {
  /** 已确认的模型能力 */
  capabilities?: z.infer<typeof ModelCapabilitiesSchema>
  /** 模型名称（传给 API 的实际模型名） */
  model: string
  /** API 协议（模型条目 > 全局配置 > `chat`） */
  protocol: ApiType
  /** API Key（模型条目 > 全局配置 > 环境变量） */
  apiKey: string | undefined
  /** API 基础 URL（模型条目 > 全局配置 > 环境变量 > 默认 OpenAI） */
  baseUrl: string
  /** 最大 Token 数（模型条目 > 全局配置） */
  maxTokens: number
  /** 采样温度（模型条目 > 全局配置）；null 表示省略该参数。 */
  temperature: number | null
  /** 请求超时时间（毫秒）（模型条目 > 全局配置） */
  timeout: number
}

/**
 * 必需模型解析选项
 *
 * @example
 * ```ts
 * import type { ResolveRequiredModelEntryOptions } from '@h-ai/ai'
 *
 * const value: ResolveRequiredModelEntryOptions = { missingApiKeyMessage: '请在服务端私有配置中提供模型凭据。' }
 * ```
 */
export interface ResolveRequiredModelEntryOptions {
  /** 缺少 API Key 时的自定义错误消息 */
  missingApiKeyMessage?: string
}

/**
 * 选择模型条目与供应商模型名，显式 ID 优先于同名供应商模型。
 *
 * @example
 * ```ts
 * // 模块内部上下文：从当前配置读取摘要模型，不访问供应商。
 * const config = LLMConfigSchema.parse({ models: [{ id: 'brief', model: 'gpt-4o-mini' }] })
 * const selected = selectLLMModel(config, 'summary', 'brief')
 * ```
 */
export function selectLLMModel(
  llmConfig: LLMConfig,
  scenario: ModelScenario,
  explicit?: string,
): { entry?: ModelEntry, model: string } {
  const models = llmConfig.models
  const requested = explicit || undefined
  const id = requested ?? llmConfig.scenarios?.[scenario] ?? llmConfig.scenarios?.default
  const entry = models?.find(item => item.id === id) ?? models?.find(item => item.model === requested)
  return { entry, model: entry?.model ?? id ?? llmConfig.model ?? 'gpt-4o-mini' }
}

/**
 * 解析模型条目及凭据、地址和请求默认值。
 *
 * @param llmConfig - 已校验的 LLM 配置
 * @param scenario - 调用场景
 * @param explicit - 优先使用的条目 ID 或供应商模型名
 * @param options - 可覆盖缺少凭据的提示
 * @returns 完整模型配置，缺少凭据时返回 `CONFIGURATION_ERROR`
 *
 * @example
 * ```ts
 * import { LLMConfigSchema, ai } from '@h-ai/ai'
 * const config = LLMConfigSchema.parse({ apiKey: process.env.HAI_AI_LLM_APIKEY, models: [{ id: 'brief', model: 'gpt-4o-mini' }] })
 * const result = ai.resolveModelEntry(config, 'summary', 'brief')
 * if (!result.success) throw new Error(result.error.message)
 * const model = result.data.model
 * ```
 */
export function resolveModelEntry(
  llmConfig: LLMConfig,
  scenario: ModelScenario,
  explicit?: string,
  options?: ResolveRequiredModelEntryOptions,
): HaiResult<ResolvedModelConfig> {
  const { entry, model } = selectLLMModel(llmConfig, scenario, explicit)

  const resolved: ResolvedModelConfig = {
    model,
    capabilities: entry?.capabilities,
    protocol: entry?.protocol ?? llmConfig.protocol ?? 'chat',
    apiKey: entry?.apiKey ?? llmConfig.apiKey ?? (process.env.HAI_AI_LLM_APIKEY?.trim() || process.env.OPENAI_API_KEY),
    baseUrl: entry?.baseUrl ?? llmConfig.baseUrl ?? (process.env.HAI_AI_LLM_BASEURL?.trim() || process.env.OPENAI_BASE_URL) ?? 'https://api.openai.com/v1',
    maxTokens: entry?.maxTokens ?? llmConfig.maxTokens ?? 4096,
    temperature: entry?.temperature === undefined
      ? llmConfig.temperature ?? 0.7
      : entry.temperature,
    timeout: entry?.timeout ?? llmConfig.timeout ?? 60000,
  }

  if (!resolved.apiKey) {
    return core.err(HaiAIError.CONFIGURATION_ERROR, options?.missingApiKeyMessage ?? aiM('ai_configMissingApiKey', {
      params: { scenario },
    }))
  }

  return core.ok(resolved)
}

/**
 * 解析某次 chat 请求应使用的 API 协议（不校验 API Key）
 *
 * 供 LLM Provider 路由层选择底层实现使用：优先取显式或聊天场景模型条目的 `protocol`，
 * 其次全局 `protocol`，最后回退 `chat`。临时模型的 `protocol` 由调用方单独传入优先。
 *
 * @param llmConfig - LLM 配置
 * @param explicitModel - 显式指定的模型名/ID（可选）
 * @param tempApi - 临时模型显式指定的 API 协议（可选，最高优先级）
 * @returns 解析出的 API 协议
 *
 * @example
 * ```ts
 * import { LLMConfigSchema, ai } from '@h-ai/ai'
 *
 * const config = LLMConfigSchema.parse({ models: [{ id: 'claude', model: 'claude-sonnet-4', protocol: 'anthropic' }] })
 * const protocol = ai.resolveModelApi(config, 'claude')
 * ```
 */
export function resolveModelApi(llmConfig: LLMConfig, explicitModel?: string, tempApi?: ApiType): ApiType {
  if (tempApi)
    return tempApi
  const { entry } = selectLLMModel(llmConfig, 'chat', explicitModel)
  return entry?.protocol ?? llmConfig.protocol ?? 'chat'
}

// ─── MCP 配置 Schema ───

/**
 * MCP 服务器能力 Schema
 *
 * @example
 * ```ts
 * import { MCPServerCapabilitiesSchema } from '@h-ai/ai'
 *
 * const result = MCPServerCapabilitiesSchema.safeParse({ tools: true, resources: false, prompts: true })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const MCPServerCapabilitiesSchema = z.object({
  /** 是否支持工具调用（默认 `true`） */
  tools: z.boolean().optional().default(true),
  /** 是否支持资源访问（默认 `true`） */
  resources: z.boolean().optional().default(true),
  /** 是否支持提示词模板（默认 `true`） */
  prompts: z.boolean().optional().default(true),
})

/**
 * MCP 服务器能力类型
 *
 * @example
 * ```ts
 * import type { MCPServerCapabilities } from '@h-ai/ai'
 * import { MCPServerCapabilitiesSchema } from '@h-ai/ai'
 *
 * const config: MCPServerCapabilities = MCPServerCapabilitiesSchema.parse({ tools: true, resources: false, prompts: true })
 * ```
 */
export type MCPServerCapabilities = z.infer<typeof MCPServerCapabilitiesSchema>

/**
 * MCP 服务器配置 Schema
 *
 * @example
 * ```ts
 * import { MCPServerConfigSchema } from '@h-ai/ai'
 *
 * const result = MCPServerConfigSchema.safeParse({ name: 'support-tools', version: '1.0.0', capabilities: { tools: true, resources: false, prompts: false } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const MCPServerConfigSchema = z.object({
  /** 服务器名称 */
  name: z.string(),
  /** 服务器版本（默认 `'1.0.0'`） */
  version: z.string().optional().default('1.0.0'),
  /** 服务器能力声明 */
  capabilities: MCPServerCapabilitiesSchema.optional(),
})

/**
 * MCP 服务器配置类型
 *
 * @example
 * ```ts
 * import type { MCPServerConfig } from '@h-ai/ai'
 * import { MCPServerConfigSchema } from '@h-ai/ai'
 *
 * const config: MCPServerConfig = MCPServerConfigSchema.parse({ name: 'support-tools', version: '1.0.0', capabilities: { tools: true, resources: false, prompts: false } })
 * ```
 */
export type MCPServerConfig = z.infer<typeof MCPServerConfigSchema>

/**
 * 外部 MCP 服务清单项；凭据仅保存环境变量引用，可供 ACP 会话选择。
 * @example
 * ```ts
 * import { MCPExternalServerSchema } from '@h-ai/ai'
 * const server = MCPExternalServerSchema.parse({ id: 'docs', name: 'Docs', transport: 'http', url: 'https://mcp.example.com' })
 * ```
 */
export const MCPExternalServerSchema = z.strictObject({
  /** 服务唯一标识。 */
  id: z.string().min(1),
  /** 传给原生 MCP 客户端的服务名。 */
  name: z.string().min(1),
  /** 原生 MCP 传输类型。 */
  transport: z.enum(['stdio', 'http', 'sse', 'job']),
  /** 固定工具作业环境 ID，仅 job 模式使用。 */
  environmentId: z.string().regex(/^[\w.-]{1,128}$/u).optional(),
  /** stdio 程序路径；仅可信服务端配置。 */
  command: z.string().min(1).optional(),
  /** stdio 参数，不使用 shell 拼接。 */
  args: z.array(z.string()).default([]),
  /** HTTP/SSE 地址。 */
  url: z.url().optional(),
  /** stdio 变量名到宿主凭据变量名的映射。 */
  environmentRefs: z.record(z.string(), z.string()).default({}),
  /** 认证 Header 名到宿主凭据变量名的映射。 */
  headerEnv: z.record(z.string(), z.string()).default({}),
  /** 受管工具入口允许调用的名称；省略时不开放给 ai.mcp.services。 */
  allowedTools: z.array(z.string().min(1).max(128)).min(1).max(256).optional(),
  /** 受管工具连接和调用的总超时，单位毫秒；缺省为 30 秒。 */
  timeoutMs: z.number().int().min(1).max(300_000).optional(),
  /** 集群范围内该服务允许同时领取的作业数量，仅 job 模式使用。 */
  pool: z.strictObject({
    /** 同时执行的实例上限；未配置服务池时默认为 4。 */
    maxRunning: z.number().int().min(1).max(1000),
    /** 部署预热池期望保留的干净实例数量。 */
    minReady: z.number().int().min(0).max(1000).optional(),
    /** 集群内预热、启动、运行、销毁中实例的总上限。 */
    maxTotal: z.number().int().min(1).max(1000).optional(),
  }).refine(pool => pool.maxTotal === undefined
    ? pool.minReady === undefined
    : pool.maxTotal >= Math.max(pool.minReady ?? 0, pool.maxRunning)).optional(),
}).refine((value) => {
  if (value.transport === 'job')
    return Boolean(/^[\w.-]{1,100}$/u.test(value.id) && value.environmentId && value.allowedTools?.length && !value.command && !value.url && !value.args.length && !Object.keys(value.headerEnv).length && !Object.keys(value.environmentRefs).length)
  if (value.environmentId || value.pool)
    return false
  return value.transport === 'stdio'
    ? Boolean(value.command)
    : Boolean(value.url && /^https?:/.test(value.url))
})

/**
 * 外部 MCP 服务配置。
 * @example
 * ```ts
 * import type { MCPExternalServer } from '@h-ai/ai'
 * function serverId(server: MCPExternalServer) { return server.id }
 * ```
 */
export type MCPExternalServer = z.infer<typeof MCPExternalServerSchema>

/**
 * MCP 配置 Schema
 *
 * 配置 MCP（Model Context Protocol）服务器参数。
 *
 * @example
 * ```ts
 * import { MCPConfigSchema } from '@h-ai/ai'
 *
 * const result = MCPConfigSchema.safeParse({ server: { name: 'support-tools', version: '1.0.0' } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const MCPConfigSchema = z.object({
  /** 外部 MCP 服务只读清单；与数据库记录合并供受管 Agent 使用。 */
  servers: z.array(MCPExternalServerSchema).optional(),
  /** 服务器配置 */
  server: MCPServerConfigSchema.optional(),
})

/**
 * MCP 配置类型
 *
 * @example
 * ```ts
 * import type { MCPConfig } from '@h-ai/ai'
 * import { MCPConfigSchema } from '@h-ai/ai'
 *
 * const config: MCPConfig = MCPConfigSchema.parse({ server: { name: 'support-tools', version: '1.0.0' } })
 * ```
 */
export type MCPConfig = z.infer<typeof MCPConfigSchema>

// ─── 统一 AI 配置 ───

/**
 * Embedding 配置 Schema
 *
 * 配置文本向量化参数。
 * 模型通过 LLMConfigSchema.scenarios.embedding 解析，
 * apiKey / baseUrl 统一使用 LLM 配置。
 *
 * @example
 * ```ts
 * import { EmbeddingConfigSchema } from '@h-ai/ai'
 *
 * const result = EmbeddingConfigSchema.safeParse({ dimensions: 1536, batchSize: 20 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const EmbeddingConfigSchema = z.object({
  /** 向量维度（可选，部分模型支持指定维度） */
  dimensions: z.number().int().positive().optional(),
  /** 批量大小（单次请求最多处理的文本数，默认 100） */
  batchSize: z.number().int().positive().default(100),
})

/**
 * Embedding 配置类型
 *
 * @example
 * ```ts
 * import type { EmbeddingConfig } from '@h-ai/ai'
 * import { EmbeddingConfigSchema } from '@h-ai/ai'
 *
 * const config: EmbeddingConfig = EmbeddingConfigSchema.parse({ dimensions: 1536, batchSize: 20 })
 * ```
 */
export type EmbeddingConfig = z.infer<typeof EmbeddingConfigSchema>

// ─── Knowledge 配置 Schema ───

export { CompressionStrategySchema } from './compress/ai-compress-types.js'
export type { CompressionStrategy } from './compress/ai-compress-types.js'

const KnowledgeCleanOptionsSchema = CleanOptionsSchema.extend({
  /** 合并多余空格和空行，知识库默认关闭以保留缩进。 */
  normalizeWhitespace: z.boolean().default(false),
  /** 去除首尾空白，知识库默认关闭以保留文档开头的缩进。 */
  trim: z.boolean().default(false),
})

/**
 * Knowledge 配置 Schema
 *
 * 配置知识库管理参数：向量集合、分块策略、实体提取等。
 * 模型通过 LLMConfigSchema.scenarios 解析，
 * apiKey / baseUrl 统一使用 LLM 配置。
 *
 * @example
 * ```ts
 * import { KnowledgeConfigSchema } from '@h-ai/ai'
 *
 * const result = KnowledgeConfigSchema.safeParse({ collection: 'product_docs', dimension: 1536, enableEntityExtraction: true, chunkOptions: { mode: 'markdown', maxSize: 1500, overlap: 200 } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const KnowledgeConfigSchema = z.object({
  /** 默认向量集合名（默认 'hai_ai_knowledge'） */
  collection: z.string().default('hai_ai_knowledge'),
  /** 向量维度（默认 1536，需与 embedding 模型匹配） */
  dimension: z.number().int().positive().default(1536),
  /** 是否启用实体提取（默认 true） */
  enableEntityExtraction: z.boolean().default(true),
  /**
   * 默认文本清洗选项
   *
   * 字段含义遵循 Datapipe 的 CleanOptionsInput。
   * 知识库默认关闭 normalizeWhitespace 和 trim，保留 Markdown 的行首缩进。
   */
  cleanOptions: KnowledgeCleanOptionsSchema.default(KnowledgeCleanOptionsSchema.parse({})),
  /**
   * 默认分块选项
   *
   * 字段含义与 @h-ai/datapipe ChunkOptionsInput 完全一致，
   * 支持 mode、maxSize、overlap、separator、markdownMinLevel 等完整选项。
   * word 按非空白词计量，其余按 Unicode code point；上限包含分隔符及 overlap，且 overlap < maxSize。
   * AI 默认 markdown/1500/200；导入覆盖预算时仍须满足约束，分块失败不会退回整篇文档。
   */
  chunkOptions: ChunkOptionsSchema.default(ChunkOptionsSchema.parse({
    mode: 'markdown',
    maxSize: 1500,
    overlap: 200,
  })),
  /** 实体查询命中的额外加权系数（默认 0.15，叠加到向量分数上） */
  entityBoostWeight: z.number().min(0).max(1).default(0.15),
  /** 自定义实体类型列表（不指定时使用内置默认类型） */
  entityTypes: z.array(z.string()).optional(),
  /** 自定义实体提取系统提示词（不指定时使用内置默认提示词） */
  systemPrompt: z.string().optional(),
})

/**
 * Knowledge 配置类型
 *
 * @example
 * ```ts
 * import type { KnowledgeConfig } from '@h-ai/ai'
 * import { KnowledgeConfigSchema } from '@h-ai/ai'
 *
 * const config: KnowledgeConfig = KnowledgeConfigSchema.parse({ collection: 'product_docs', dimension: 1536, enableEntityExtraction: true, chunkOptions: { mode: 'markdown', maxSize: 1500, overlap: 200 } })
 * ```
 */
export type KnowledgeConfig = z.infer<typeof KnowledgeConfigSchema>

// ─── Memory 配置 Schema ───

// EntityTypeSchema / EntityType 定义在 knowledge/ai-knowledge-types.ts 中
export { EntityTypeSchema } from './knowledge/ai-knowledge-types.js'
export type { EntityType } from './knowledge/ai-knowledge-types.js'

/**
 * Memory 配置 Schema
 *
 * 配置对话记忆的提取、存储与检索参数。两种 provider 均为嵌入式，复用同一套
 * vecdb / reldb / LLM / Embedding；模型通过 LLMConfigSchema.scenarios.extraction
 * 解析，apiKey / baseUrl 统一使用 LLM 配置。
 *
 * @example
 * ```ts
 * import { MemoryConfigSchema } from '@h-ai/ai'
 *
 * const result = MemoryConfigSchema.safeParse({ provider: 'native', maxEntriesPerObject: 500, defaultTopK: 5 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const MemoryConfigSchema = z.object({
  /** 记忆后端：native 使用框架原生存储与批量合并；mem0 将框架提取结果以 Mem0 数据格式写入 Qdrant */
  provider: z.enum(['native', 'mem0']).default('native'),
  /** 原生记忆向量命名空间，首次初始化后与关系库绑定。 */
  vectorNamespace: z.string().regex(/^[a-z](?:[a-z0-9_-]{0,18}[a-z0-9])?$/, aiM('ai_memoryVectorNamespaceInvalid')).default('default'),
  /**
   * 是否允许在配置了持久化向量后端但 mem0 无法映射时退回内存存储（默认 false）
   *
   * 仅影响 `provider='mem0'`：当前框架适配仅映射 qdrant；其它持久化后端使用 native Provider。底层 vecdb 是
   * lancedb / chroma / 未知后端时，默认 fail-fast（初始化失败），避免服务重启后记忆静默丢失；
   * 仅当显式设为 true 时才在开发或明确 E2E 环境退回内存存储（数据不持久）。
   * 生产始终要求实际持久化连接，不能通过此开关绕过共享状态要求。
   */
  allowEphemeralFallback: z.boolean().default(false),
  /**
   * 单个主体（objectId）的最大记忆条数（默认 1000）
   *
   * native 淘汰按 objectId 分区触发：某个主体写入超过此上限时，只淘汰该主体自身
   * 最低优先级的条目，不会波及其他主体的记忆。
   */
  maxEntriesPerObject: z.number().int().positive().default(1000),
  /**
   * 全局最大记忆条数（默认 100000）
   *
   * 跨所有主体的总量上限，作为整体保护阈值；超过时淘汰全局最低优先级条目。
   */
  maxEntriesGlobal: z.number().int().positive().default(100000),
  /** 自定义记忆提取 systemPrompt（可选，覆盖内置默认提示词） */
  systemPrompt: z.string().optional(),
  /** 时间衰减系数（默认 0.95，每次检索乘以此系数调整 recency 权重） */
  recencyDecay: z.number().min(0).max(1).default(0.95),
  /** 是否启用向量检索（默认 true，关闭则仅使用关键词匹配） */
  embeddingEnabled: z.boolean().default(true),
  /** 检索时默认返回数量（默认 10） */
  defaultTopK: z.number().int().positive().default(10),
  /**
   * 候选池倍数（默认 5）
   *
   * 检索时先从向量后端取回 `topK × candidateMultiplier` 条候选，再按 scope / 重要性等
   * 条件在内存中过滤，最后截取 topK。用于修正「向量后端仅返回 topK，随后被 scope 过滤
   * 掉大部分、导致同一主体下特定主题/角色记忆漏召回」的问题：候选池越大，scope 命中越充分。
   *
   * native provider 会对全部候选评分，故此值仅影响向量预取宽度；mem0 provider 无法下推
   * scope，必须依赖更大的候选池才能保证 scope 内记忆被召回。
   */
  candidateMultiplier: z.number().int().positive().default(5),
  /** 写回 / 合并时检索相关记忆的数量（仅 native，默认 20） */
  writebackRelatedTopK: z.number().int().positive().default(20),
})

/**
 * Memory 配置类型
 *
 * @example
 * ```ts
 * import type { MemoryConfig } from '@h-ai/ai'
 * import { MemoryConfigSchema } from '@h-ai/ai'
 *
 * const config: MemoryConfig = MemoryConfigSchema.parse({ provider: 'native', maxEntriesPerObject: 500, defaultTopK: 5 })
 * ```
 */
export type MemoryConfig = z.infer<typeof MemoryConfigSchema>
// MemoryTypeSchema / MemoryType 定义在 memory/ai-memory-types.ts 中
export { MemoryTypeSchema } from './memory/ai-memory-types.js'
export type { MemoryType } from './memory/ai-memory-types.js'

/**
 * Token 配置 Schema
 *
 * 配置 Token 估算参数。
 *
 * @example
 * ```ts
 * import { TokenConfigSchema } from '@h-ai/ai'
 *
 * const result = TokenConfigSchema.safeParse({ tokenRatio: 0.25 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const TokenConfigSchema = z.object({
  /** Token 估算每字符系数（默认 0.25，即 4 字符 ≈ 1 token） */
  tokenRatio: z.number().positive().default(0.25),
})

/**
 * Token 配置类型
 *
 * @example
 * ```ts
 * import type { TokenConfig } from '@h-ai/ai'
 * import { TokenConfigSchema } from '@h-ai/ai'
 *
 * const config: TokenConfig = TokenConfigSchema.parse({ tokenRatio: 0.25 })
 * ```
 */
export type TokenConfig = z.infer<typeof TokenConfigSchema>

/**
 * Summary 配置 Schema
 *
 * 配置摘要生成参数。
 * 模型通过 LLMConfigSchema.scenarios.summary 解析，
 * apiKey / baseUrl 统一使用 LLM 配置。
 *
 * @example
 * ```ts
 * import { SummaryConfigSchema } from '@h-ai/ai'
 *
 * const result = SummaryConfigSchema.safeParse({ systemPrompt: '保留已确认决策与未完成事项。' })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const SummaryConfigSchema = z.object({
  /** 自定义摘要 systemPrompt（可选，覆盖内置默认提示词） */
  systemPrompt: z.string().optional(),
})

/**
 * Summary 配置类型
 *
 * @example
 * ```ts
 * import type { SummaryConfig } from '@h-ai/ai'
 * import { SummaryConfigSchema } from '@h-ai/ai'
 *
 * const config: SummaryConfig = SummaryConfigSchema.parse({ systemPrompt: '保留已确认决策与未完成事项。' })
 * ```
 */
export type SummaryConfig = z.infer<typeof SummaryConfigSchema>

/**
 * Compress 配置 Schema
 *
 * 配置上下文压缩参数：压缩策略、Token 预算、保留消息数。
 *
 * @example
 * ```ts
 * import { CompressConfigSchema } from '@h-ai/ai'
 *
 * const result = CompressConfigSchema.safeParse({ defaultStrategy: 'hybrid', defaultMaxTokens: 4000, preserveLastN: 4 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const CompressConfigSchema = z.object({
  /** 默认压缩策略（默认 'hybrid'） */
  defaultStrategy: CompressionStrategySchema.default('hybrid'),
  /** 默认 Token 预算（默认 0 表示取模型上限的 80%） */
  defaultMaxTokens: z.number().int().min(0).default(0),
  /** 默认保留最近消息数（默认 4） */
  preserveLastN: z.number().int().min(0).default(4),
})

/**
 * Compress 配置类型
 *
 * @example
 * ```ts
 * import type { CompressConfig } from '@h-ai/ai'
 * import { CompressConfigSchema } from '@h-ai/ai'
 *
 * const config: CompressConfig = CompressConfigSchema.parse({ defaultStrategy: 'hybrid', defaultMaxTokens: 4000, preserveLastN: 4 })
 * ```
 */
export type CompressConfig = z.infer<typeof CompressConfigSchema>

// ─── File 配置 Schema ───

/**
 * File 配置 Schema
 *
 * 配置文件解析参数：OCR 提示词。
 * OCR 使用的视觉模型通过 `llm.scenarios.ocr` 指定。
 *
 * @example
 * ```ts
 * import { FileConfigSchema } from '@h-ai/ai'
 *
 * const result = FileConfigSchema.safeParse({ systemPrompt: '忠实提取图片中的可见文字，不补写缺失内容。' })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const FileConfigSchema = z.object({
  /** OCR 系统提示词（可选，覆盖内置默认提示词） */
  systemPrompt: z.string().optional(),
})

/**
 * File 配置类型
 *
 * @example
 * ```ts
 * import type { FileConfig } from '@h-ai/ai'
 * import { FileConfigSchema } from '@h-ai/ai'
 *
 * const config: FileConfig = FileConfigSchema.parse({ systemPrompt: '忠实提取图片中的可见文字，不补写缺失内容。' })
 * ```
 */
export type FileConfig = z.infer<typeof FileConfigSchema>

// ─── Retrieval 配置 Schema ───

/**
 * 检索源配置 Schema
 *
 * 与 `RetrievalSource` 接口字段对齐，支持在 `ai.init()` 中预注册检索源。
 *
 * @example
 * ```ts
 * import { RetrievalSourceSchema } from '@h-ai/ai'
 *
 * const result = RetrievalSourceSchema.safeParse({ id: 'docs', collection: 'product_docs', name: '产品文档', topK: 5, minScore: 0.7 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const RetrievalSourceSchema = z.object({
  /** 来源唯一标识 */
  id: z.string(),
  /** vecdb collection 名称 */
  collection: z.string(),
  /** 信源显示名 */
  name: z.string().optional(),
  /** 信源 URL / 路径 */
  url: z.string().optional(),
  /** 最大返回条数（默认 5） */
  topK: z.number().int().positive().optional(),
  /** 最低相似度 0~1（低于此值的结果被过滤） */
  minScore: z.number().min(0).max(1).optional(),
  /** 元数据过滤条件 */
  filter: z.record(z.string(), z.unknown()).optional(),
})

/**
 * 检索源配置类型
 *
 * @example
 * ```ts
 * import type { RetrievalSourceConfig } from '@h-ai/ai'
 * import { RetrievalSourceSchema } from '@h-ai/ai'
 *
 * const config: RetrievalSourceConfig = RetrievalSourceSchema.parse({ id: 'docs', collection: 'product_docs', name: '产品文档', topK: 5, minScore: 0.7 })
 * ```
 */
export type RetrievalSourceConfig = z.infer<typeof RetrievalSourceSchema>

/**
 * Retrieval 配置 Schema
 *
 * 在 `ai.init()` 时预注册检索源，等价于初始化后逐条调用 `ai.retrieval.addSource()`。
 *
 * @example
 * ```ts
 * import { RetrievalConfigSchema } from '@h-ai/ai'
 *
 * const result = RetrievalConfigSchema.safeParse({ sources: [{ id: 'docs', collection: 'product_docs', topK: 5 }] })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const RetrievalConfigSchema = z.object({
  /** 预注册检索源列表 */
  sources: z.array(RetrievalSourceSchema).optional(),
})

/**
 * Retrieval 配置类型
 *
 * @example
 * ```ts
 * import type { RetrievalConfig } from '@h-ai/ai'
 * import { RetrievalConfigSchema } from '@h-ai/ai'
 *
 * const config: RetrievalConfig = RetrievalConfigSchema.parse({ sources: [{ id: 'docs', collection: 'product_docs', topK: 5 }] })
 * ```
 */
export type RetrievalConfig = z.infer<typeof RetrievalConfigSchema>

// ─── A2A 配置 Schema ───

/**
 * A2A Agent Skill 配置 Schema
 *
 * @example
 * ```ts
 * import { A2ASkillConfigSchema } from '@h-ai/ai'
 *
 * const result = A2ASkillConfigSchema.safeParse({ id: 'support', name: '产品支持', tags: ['documentation'] })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const A2ASkillConfigSchema = z.object({
  /** 技能 ID */
  id: z.string(),
  /** 技能名称 */
  name: z.string(),
  /** 技能描述 */
  description: z.string().optional(),
  /** 标签列表 */
  tags: z.array(z.string()).optional(),
})

/**
 * A2A 配置 Schema
 *
 * 配置 Agent-to-Agent 协议参数：Agent Card、认证等。
 *
 * @example
 * ```ts
 * import { A2AConfigSchema } from '@h-ai/ai'
 *
 * const result = A2AConfigSchema.safeParse({ agentCard: { name: 'support', url: 'https://agent.example.com/a2a', skills: [{ id: 'help', name: '产品帮助' }] }, security: { apiKey: { in: 'header', name: 'x-api-key' } } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const A2AConfigSchema = z.object({
  /** 共享执行预算；最终提交同时受数据库租约与绝对执行期限约束。 */
  execution: z.object({
    /** 活跃执行租约毫秒数，默认30秒，范围1秒至1天。 */
    leaseMs: z.number().int().min(1000).max(86_400_000).default(30000),
    /** 共享事件/状态订阅轮询间隔毫秒数，默认250。 */
    pollIntervalMs: z.number().int().min(10).max(5000).default(250),
    /** 单次执行绝对上限毫秒数，默认5分钟；超时标中断，不自动重放。 */
    maxExecutionMs: z.number().int().min(1000).max(86_400_000).default(300000),
  }).prefault({}),
  /** Agent Card 配置 */
  agentCard: z.object({
    /** Agent 名称 */
    name: z.string(),
    /** Agent 描述 */
    description: z.string().optional(),
    /** Agent 对外 URL */
    url: z.string(),
    /** Agent 版本 */
    version: z.string().optional(),
    /** Agent 技能列表 */
    skills: z.array(A2ASkillConfigSchema).optional(),
  }),
  /** A2A 安全认证配置 */
  security: z.object({
    /** API Key 认证（通过 IAM apiKey.verifyApiKey 验证） */
    apiKey: z.object({
      /** API Key 的传递位置（默认 header） */
      in: z.enum(['header', 'query']).default('header'),
      /** 参数名（默认 x-api-key） */
      name: z.string().default('x-api-key'),
    }).optional(),
  }).optional(),
})

/**
 * A2A 配置类型
 *
 * @example
 * ```ts
 * import type { A2AConfig } from '@h-ai/ai'
 * import { A2AConfigSchema } from '@h-ai/ai'
 *
 * const config: A2AConfig = A2AConfigSchema.parse({ agentCard: { name: 'support', url: 'https://agent.example.com/a2a', skills: [{ id: 'help', name: '产品帮助' }] }, security: { apiKey: { in: 'header', name: 'x-api-key' } } })
 * ```
 */
export type A2AConfig = z.infer<typeof A2AConfigSchema>

// ─── Audio 配置 Schema ───

/**
 * 语音平台枚举
 *
 * 决定 `ai.audio` 底层调用哪个厂商 / 协议（对使用方透明，公共请求/响应形状保持一致）：
 *
 * - `openai` — OpenAI Audio API（transcriptions / speech）
 * - `mimo` — 小米 MiMo（Chat Completions 风格 ASR / TTS）
 * - `qwen` — 阿里云百炼 Qwen Realtime（DashScope WebSocket ASR / TTS）
 * - `doubao` — 火山引擎豆包语音（二进制 WebSocket ASR / TTS）
 * - `whisper` — hai-framework Whisper Service 协议（HTTP 文件识别，可自托管）
 * - `indextts` — hai-framework IndexTTS Service 协议（HTTP 合成，可自托管）
 *
 * 平台仅表示「用哪种协议调用」，不表示服务部署在哪里；`whisper` / `indextts` 需显式配置 `baseUrl`。
 *
 * @example
 * ```ts
 * import { AudioProviderSchema } from '@h-ai/ai'
 *
 * const result = AudioProviderSchema.safeParse('indextts')
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AudioProviderSchema = z.enum([
  'openai',
  'mimo',
  'qwen',
  'doubao',
  'whisper',
  'indextts',
])

/**
 * 语音平台类型
 *
 * @example
 * ```ts
 * import type { AudioProviderName } from '@h-ai/ai'
 * import { AudioProviderSchema } from '@h-ai/ai'
 *
 * const config: AudioProviderName = AudioProviderSchema.parse('indextts')
 * ```
 */
export type AudioProviderName = z.infer<typeof AudioProviderSchema>

/**
 * 单个语音操作类型
 *
 * @example
 * ```ts
 * import { AudioOperationSchema } from '@h-ai/ai'
 *
 * const result = AudioOperationSchema.safeParse('synthesize')
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AudioOperationSchema = z.enum(['transcribe', 'synthesize'])

/**
 * 语音操作类型
 *
 * @example
 * ```ts
 * import type { AudioOperation } from '@h-ai/ai'
 * import { AudioOperationSchema } from '@h-ai/ai'
 *
 * const config: AudioOperation = AudioOperationSchema.parse('synthesize')
 * ```
 */
export type AudioOperation = z.infer<typeof AudioOperationSchema>

/**
 * 语音模型允许的操作列表
 *
 * 至少一项，且不允许重复。
 *
 * @example
 * ```ts
 * import { AudioOperationsSchema } from '@h-ai/ai'
 *
 * const result = AudioOperationsSchema.safeParse(['transcribe', 'synthesize'])
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AudioOperationsSchema = z
  .array(AudioOperationSchema)
  .min(1)
  .refine(operations => new Set(operations).size === operations.length, {
    message: 'audio model operations must be unique',
  })

/**
 * 语音模型条目 Schema
 *
 * 定义单个语音模型：唯一 ID、所属平台、厂商模型名及凭据。凭据未提供时回退到对应平台的环境变量。
 *
 * @example
 * ```ts
 * import { AudioModelEntrySchema } from '@h-ai/ai'
 *
 * const result = AudioModelEntrySchema.safeParse({ id: 'local-tts', provider: 'indextts', model: 'indextts2', operations: ['synthesize'], baseUrl: 'http://127.0.0.1:8000' })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AudioModelEntrySchema = z.object({
  /** 模型唯一标识（用于场景解析与请求显式指定） */
  id: z.string(),
  /** 所属语音平台 */
  provider: AudioProviderSchema,
  /** 厂商模型名（传给厂商 API 的实际模型名） */
  model: z.string(),
  /** 模型允许执行的操作；解析模型时会在调用厂商前校验 */
  operations: AudioOperationsSchema,
  /** API Key 覆盖（未提供时可按 Audio 配置继承 LLM 密钥，最后回退对应平台环境变量） */
  apiKey: OptionalSecretSchema,
  /** HTTP / WebSocket 端点覆盖（`whisper` / `indextts` 无默认端点，必须显式配置） */
  baseUrl: z.string().optional(),
  /** 火山引擎 App Key（`X-Api-App-Key`，旧版控制台 ASR 需要） */
  appKey: OptionalSecretSchema,
  /** 火山引擎 Access Key（`X-Api-Access-Key`，旧版控制台 ASR 需要） */
  accessKey: OptionalSecretSchema,
  /** 火山引擎资源 ID（`X-Api-Resource-Id`；未提供时使用平台默认资源 ID） */
  resourceId: z.string().optional(),
  /** 阿里云百炼业务空间 ID（`X-DashScope-WorkSpace`，可选） */
  workspaceId: z.string().optional(),
  /** 请求超时（毫秒，默认 60000） */
  timeout: z.number().positive().optional(),
})

/**
 * 语音模型条目类型
 *
 * @example
 * ```ts
 * import type { AudioModelEntry } from '@h-ai/ai'
 * import { AudioModelEntrySchema } from '@h-ai/ai'
 *
 * const config: AudioModelEntry = AudioModelEntrySchema.parse({ id: 'local-tts', provider: 'indextts', model: 'indextts2', operations: ['synthesize'], baseUrl: 'http://127.0.0.1:8000' })
 * ```
 */
export type AudioModelEntry = z.infer<typeof AudioModelEntrySchema>

/**
 * Audio 配置 Schema
 *
 * 注册语音模型并映射默认识别 / 合成模型。调用方通常无需指定模型，仅在临时切换时通过 `request.model` 覆盖。
 *
 * @example
 * ```ts
 * import { AudioConfigSchema } from '@h-ai/ai'
 *
 * const result = AudioConfigSchema.safeParse({ models: [{ id: 'local-tts', provider: 'indextts', model: 'indextts2', operations: ['synthesize'], baseUrl: 'http://127.0.0.1:8000' }], synthesizeModel: 'local-tts', inheritLlmApiKey: false })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AudioConfigSchema = z.object({
  /** 注册的语音模型列表 */
  models: z.array(AudioModelEntrySchema).optional(),
  /** 是否允许未单独配置密钥的语音模型继承 LLM 全局密钥；跨供应商部署应保持关闭。 */
  inheritLlmApiKey: z.boolean().default(false),
  /** 默认识别模型 ID（`ai.audio.transcribe*` 未指定 model 时使用） */
  transcribeModel: z.string().optional(),
  /** 默认合成模型 ID（`ai.audio.synthesize*` 未指定 model 时使用） */
  synthesizeModel: z.string().optional(),
  /** 单次音频字节上限（默认 10 MiB，防止资源耗尽） */
  maxAudioBytes: z.number().int().positive().default(10 * 1024 * 1024),
  /** 实时连接最长持续时间（毫秒，默认 5 分钟） */
  maxStreamDurationMs: z.number().int().positive().default(5 * 60 * 1000),
})

/**
 * Audio 配置类型
 *
 * @example
 * ```ts
 * import type { AudioConfig } from '@h-ai/ai'
 * import { AudioConfigSchema } from '@h-ai/ai'
 *
 * const config: AudioConfig = AudioConfigSchema.parse({ models: [{ id: 'local-tts', provider: 'indextts', model: 'indextts2', operations: ['synthesize'], baseUrl: 'http://127.0.0.1:8000' }], synthesizeModel: 'local-tts', inheritLlmApiKey: false })
 * ```
 */
export type AudioConfig = z.infer<typeof AudioConfigSchema>

/**
 * 已解析的语音模型配置
 *
 * 由 `resolveAudioModel()` 返回，凭据已按模型条目、显式 LLM 继承、平台环境变量的顺序解析，
 * 端点已应用平台默认值。
 *
 * @example
 * ```ts
 * import type { ResolvedAudioModel } from '@h-ai/ai'
 *
 * // 凭据只供请求使用，不写入面向用户的模型标签。
 * function label(model: ResolvedAudioModel): string {
 *   return `${model.provider}/${model.model}, timeout=${model.timeout}ms`
 * }
 * ```
 */
export interface ResolvedAudioModel {
  /** 模型条目 ID */
  id: string
  /** 所属平台 */
  provider: AudioProviderName
  /** 厂商模型名 */
  model: string
  /** API Key（模型条目 > 显式启用的 LLM 密钥继承 > 平台环境变量） */
  apiKey: string | undefined
  /** 端点（条目 > 平台默认） */
  baseUrl: string
  /** 火山引擎 App Key */
  appKey: string | undefined
  /** 火山引擎 Access Key */
  accessKey: string | undefined
  /** 火山引擎资源 ID（条目 > 平台默认） */
  resourceId: string
  /** 阿里云百炼业务空间 ID */
  workspaceId: string | undefined
  /** 请求超时（毫秒） */
  timeout: number
}

/**
 * 各平台默认端点
 *
 * 仅有 canonical 服务地址的云平台定义默认值；`whisper` / `indextts` 为可自托管协议，
 * 没有固定服务端，必须由模型条目显式配置 `baseUrl`。
 */
const AUDIO_PROVIDER_DEFAULT_BASE_URL: Partial<Record<AudioProviderName, string>> = {
  openai: 'https://api.openai.com/v1',
  mimo: 'https://api.xiaomimimo.com/v1',
  qwen: 'wss://dashscope.aliyuncs.com/api-ws/v1/realtime',
  doubao: 'wss://openspeech.bytedance.com',
}

/** 无需凭据即可调用的自托管平台（凭据由 Endpoint 决定，未配置时无认证） */
const AUDIO_PROVIDER_CREDENTIAL_OPTIONAL = new Set<AudioProviderName>(['whisper', 'indextts'])

/** 火山引擎默认资源 ID（按操作类型区分 ASR / TTS） */
function doubaoDefaultResourceId(operation: 'transcribe' | 'synthesize'): string {
  return operation === 'transcribe'
    ? 'volc.bigasr.sauc.duration'
    : 'seed-tts-2.0'
}

/** 读取指定平台的 API Key 环境变量（凭据未在配置中提供时的回退） */
function audioProviderEnvApiKey(provider: AudioProviderName): string | undefined {
  switch (provider) {
    case 'openai':
      return (process.env.HAI_AI_AUDIO_OPENAI_APIKEY?.trim() || process.env.OPENAI_API_KEY)
    case 'mimo':
      return (process.env.HAI_AI_AUDIO_MIMO_APIKEY?.trim() || process.env.MIMO_API_KEY)
    case 'qwen':
      return (process.env.HAI_AI_AUDIO_QWEN_APIKEY?.trim() || process.env.DASHSCOPE_API_KEY)
    case 'doubao':
      return (process.env.HAI_AI_AUDIO_DOUBAO_APIKEY?.trim() || process.env.VOLC_API_KEY)
    case 'whisper':
      return process.env.HAI_AI_AUDIO_WHISPER_APIKEY
    case 'indextts':
      return process.env.HAI_AI_AUDIO_INDEXTTS_APIKEY
  }
}

/**
 * 解析语音操作应使用的模型配置
 *
 * 解析优先级：请求显式 `model` > 场景默认（transcribe/synthesize）；凭据回退到平台环境变量。
 *
 * @param audioConfig - Audio 配置
 * @param operation - 操作类型（识别 / 合成），决定使用哪个默认模型
 * @param explicit - 请求显式指定的模型 ID（最高优先级）
 * @param llmApiKey - LLM 全局密钥，仅在 `inheritLlmApiKey` 启用时参与解析
 * @returns 成功返回已解析模型；无匹配模型返回 `AUDIO_MODEL_NOT_FOUND`；缺少凭据返回 `CONFIGURATION_ERROR`
 *
 * @example
 * ```ts
 * import { AudioConfigSchema, ai } from '@h-ai/ai'
 *
 * const config = AudioConfigSchema.parse({ models: [{ id: 'tts', provider: 'indextts', model: 'indextts2', operations: ['synthesize'], baseUrl: 'http://127.0.0.1:8000' }], synthesizeModel: 'tts' })
 * const result = ai.resolveAudioModel(config, 'synthesize')
 * if (result.success) {
 *   const endpoint = result.data.baseUrl
 * }
 * ```
 */
export function resolveAudioModel(
  audioConfig: AudioConfig,
  operation: 'transcribe' | 'synthesize',
  explicit?: string,
  llmApiKey?: string,
): HaiResult<ResolvedAudioModel> {
  const targetId = explicit ?? (operation === 'transcribe'
    ? audioConfig.transcribeModel
    : audioConfig.synthesizeModel)
  if (!targetId) {
    return core.err(HaiAIError.AUDIO_MODEL_NOT_FOUND, aiM('ai_audioModelNotFound', {
      params: { model: `<${operation}>` },
    }))
  }

  const entry = audioConfig.models?.find(m => m.id === targetId || m.model === targetId)
  if (!entry) {
    return core.err(HaiAIError.AUDIO_MODEL_NOT_FOUND, aiM('ai_audioModelNotFound', {
      params: { model: targetId },
    }))
  }

  const operations: readonly string[] = entry.operations
  if (!operations.includes(operation)) {
    return core.err(
      HaiAIError.AUDIO_UNSUPPORTED_INPUT,
      aiM('ai_audioUnsupportedInput', {
        params: { provider: entry.provider, reason: `model ${entry.id} does not support ${operation}` },
      }),
    )
  }

  const apiKey = entry.apiKey
    ?? (audioConfig.inheritLlmApiKey ? llmApiKey : undefined)
    ?? audioProviderEnvApiKey(entry.provider)

  // 端点：模型条目优先，其次平台 canonical 默认；无 canonical 的自托管平台必须显式配置
  const baseUrl = entry.baseUrl ?? AUDIO_PROVIDER_DEFAULT_BASE_URL[entry.provider]
  if (!baseUrl) {
    return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_audioMissingBaseUrl', {
      params: { provider: entry.provider },
    }))
  }

  return core.ok({
    id: entry.id,
    provider: entry.provider,
    model: entry.model,
    apiKey,
    baseUrl,
    appKey: entry.appKey ?? process.env.VOLC_APP_KEY,
    accessKey: entry.accessKey ?? process.env.VOLC_ACCESS_KEY,
    resourceId: entry.resourceId ?? (entry.provider === 'doubao'
      ? doubaoDefaultResourceId(operation)
      : ''),
    workspaceId: entry.workspaceId,
    timeout: entry.timeout ?? 60000,
  })
}

/**
 * 校验已解析模型是否具备该平台协议所需的凭据
 *
 * 凭据是否必需由平台协议决定：自托管的 `whisper` / `indextts` 可无凭据；豆包允许 API Key
 * 或 App/Access Key 组合；其余云平台必须提供 API Key。仅在真正发起识别 / 合成前调用，
 * 能力查询（`getCapabilities`）不需要凭据。
 *
 * @param model - 已解析模型
 * @returns 缺少必需凭据时返回 `CONFIGURATION_ERROR`，否则返回 `null`
 *
 * @example
 * ```ts
 * import { AudioConfigSchema, ai } from '@h-ai/ai'
 *
 * const config = AudioConfigSchema.parse({ models: [{ id: 'asr', provider: 'openai', model: 'whisper-1', operations: ['transcribe'] }], transcribeModel: 'asr' })
 * const result = ai.resolveAudioModel(config, 'transcribe')
 * if (result.success) {
 *   const missingCredential = ai.ensureAudioCredential(result.data)
 *   if (missingCredential) {
 *     const code = missingCredential.code
 *   }
 * }
 * ```
 */
export function ensureAudioCredential(model: ResolvedAudioModel): HaiError | null {
  if (AUDIO_PROVIDER_CREDENTIAL_OPTIONAL.has(model.provider))
    return null
  const hasDoubaoLegacy = model.provider === 'doubao' && Boolean(model.appKey && model.accessKey)
  if (model.apiKey || hasDoubaoLegacy)
    return null
  return core.error.buildHaiErrorInst(HaiAIError.CONFIGURATION_ERROR, aiM('ai_audioMissingApiKey', {
    params: { provider: model.provider },
  }))
}

// ─── Image 配置 Schema ───

/**
 * 文生图平台枚举
 *
 * - `openai` — OpenAI GPT Image（Image API）
 * - `google` — Google Gemini Image / Nano Banana（Generate Content API）
 * - `qwen` — 阿里云百炼 Qwen-Image 2.0 / 3.0
 * - `seedream` — 火山方舟 Seedream 4.x / 5.x
 * - `pollinations` — Pollinations 免费额度图片 API
 *
 * @example
 * ```ts
 * import { ImageProviderSchema } from '@h-ai/ai'
 *
 * const result = ImageProviderSchema.safeParse('openai')
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ImageProviderSchema = z.enum([
  'openai',
  'google',
  'qwen',
  'seedream',
  'pollinations',
])

/**
 * 文生图平台类型
 *
 * @example
 * ```ts
 * import type { ImageProviderName } from '@h-ai/ai'
 * import { ImageProviderSchema } from '@h-ai/ai'
 *
 * const config: ImageProviderName = ImageProviderSchema.parse('openai')
 * ```
 */
export type ImageProviderName = z.infer<typeof ImageProviderSchema>

/**
 * 文生图模型条目 Schema
 *
 * @example
 * ```ts
 * import { ImageModelEntrySchema } from '@h-ai/ai'
 *
 * const result = ImageModelEntrySchema.safeParse({ id: 'image', provider: 'openai', model: 'gpt-image-1', apiKey: process.env.HAI_AI_IMAGE_OPENAI_APIKEY })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ImageModelEntrySchema = z.object({
  /** 模型唯一标识（供请求选择） */
  id: z.string(),
  /** 所属文生图平台 */
  provider: ImageProviderSchema,
  /** 厂商模型名 */
  model: z.string(),
  /** API Key 覆盖；未提供时回退厂商环境变量 */
  apiKey: OptionalSecretSchema,
  /** API 基础 URL 覆盖 */
  baseUrl: z.url().optional(),
  /** 阿里云百炼业务空间 ID（可选） */
  workspaceId: z.string().optional(),
  /** 整次图片生成与下载超时（毫秒，1–2147483647，默认 120000） */
  timeout: z.number().int().positive().max(2_147_483_647).default(120000),
})

/**
 * 文生图模型条目类型
 *
 * @example
 * ```ts
 * import type { ImageModelEntry } from '@h-ai/ai'
 * import { ImageModelEntrySchema } from '@h-ai/ai'
 *
 * const config: ImageModelEntry = ImageModelEntrySchema.parse({ id: 'image', provider: 'openai', model: 'gpt-image-1', apiKey: process.env.HAI_AI_IMAGE_OPENAI_APIKEY })
 * ```
 */
export type ImageModelEntry = z.infer<typeof ImageModelEntrySchema>

/**
 * 文生图配置 Schema；资源限制对所有厂商路径生效。
 *
 * @example
 * ```ts
 * import { ImageConfigSchema } from '@h-ai/ai'
 *
 * const result = ImageConfigSchema.safeParse({ models: [{ id: 'image', provider: 'openai', model: 'gpt-image-1', apiKey: process.env.HAI_AI_IMAGE_OPENAI_APIKEY }], generateModel: 'image', maxImages: 2, maxImageBytes: 20971520 })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const ImageConfigSchema = z.object({
  /** 单张图片或参考图的字节上限，默认 20 MiB；JSON 上限为 max(64 KiB, 两倍图片上限)。 */
  maxImageBytes: z.number().int().positive().max(100 * 1024 * 1024).default(20 * 1024 * 1024),
  /** 单次生成/参考图数量上限，默认 4，最大 16；临时 URL 串行下载。 */
  maxImages: z.number().int().positive().max(16).default(4),
  /** 注册的文生图模型 */
  models: z.array(ImageModelEntrySchema).optional(),
  /** 默认文生图模型 ID */
  generateModel: z.string().optional(),
})

/**
 * 文生图配置类型
 *
 * @example
 * ```ts
 * import type { ImageConfig } from '@h-ai/ai'
 * import { ImageConfigSchema } from '@h-ai/ai'
 *
 * const config: ImageConfig = ImageConfigSchema.parse({ models: [{ id: 'image', provider: 'openai', model: 'gpt-image-1', apiKey: process.env.HAI_AI_IMAGE_OPENAI_APIKEY }], generateModel: 'image', maxImages: 2, maxImageBytes: 20971520 })
 * ```
 */
export type ImageConfig = z.infer<typeof ImageConfigSchema>

/**
 * 已解析的文生图模型
 *
 * @example
 * ```ts
 * import type { ResolvedImageModel } from '@h-ai/ai'
 *
 * function label(model: ResolvedImageModel): string {
 *   return `${model.provider}/${model.model}`
 * }
 * ```
 */
export interface ResolvedImageModel {
  id: string
  provider: ImageProviderName
  model: string
  apiKey: string
  baseUrl: string
  workspaceId?: string
  timeout: number
}

const IMAGE_PROVIDER_DEFAULT_BASE_URL: Record<ImageProviderName, string> = {
  openai: 'https://api.openai.com/v1',
  google: 'https://generativelanguage.googleapis.com',
  qwen: 'https://dashscope.aliyuncs.com/api/v1',
  seedream: 'https://ark.cn-beijing.volces.com/api/v3',
  pollinations: 'https://gen.pollinations.ai',
}

function imageProviderEnvApiKey(provider: ImageProviderName): string | undefined {
  switch (provider) {
    case 'openai':
      return (process.env.HAI_AI_IMAGE_OPENAI_APIKEY?.trim() || process.env.OPENAI_API_KEY)
    case 'google':
      return (process.env.HAI_AI_IMAGE_GOOGLE_APIKEY?.trim() || process.env.GEMINI_API_KEY)
    case 'qwen':
      return (process.env.HAI_AI_IMAGE_QWEN_APIKEY?.trim() || process.env.DASHSCOPE_API_KEY)
    case 'seedream':
      return (process.env.HAI_AI_IMAGE_SEEDREAM_APIKEY?.trim() || process.env.ARK_API_KEY) ?? process.env.VOLC_API_KEY
    case 'pollinations':
      return (process.env.HAI_AI_IMAGE_POLLINATIONS_APIKEY?.trim() || process.env.POLLINATIONS_API_KEY)
  }
}

/**
 * 解析文生图模型配置
 *
 * @param imageConfig - 文生图配置
 * @param explicit - 请求显式模型 ID 或厂商模型名
 * @returns 已解析模型；模型或凭据缺失时返回 HaiResult 错误
 *
 * @example
 * ```ts
 * import { ImageConfigSchema, ai } from '@h-ai/ai'
 *
 * const config = ImageConfigSchema.parse({ models: [{ id: 'image', provider: 'openai', model: 'gpt-image-1', apiKey: process.env.HAI_AI_IMAGE_OPENAI_APIKEY }], generateModel: 'image' })
 * const result = ai.resolveImageModel(config)
 * if (result.success) {
 *   const modelName = result.data.model
 * }
 * ```
 */
export function resolveImageModel(imageConfig: ImageConfig, explicit?: string): HaiResult<ResolvedImageModel> {
  const target = explicit ?? imageConfig.generateModel
  if (!target) {
    return core.err(HaiAIError.IMAGE_MODEL_NOT_FOUND, aiM('ai_imageModelNotFound', {
      params: { model: '<generate>' },
    }))
  }
  const entry = imageConfig.models?.find(model => model.id === target || model.model === target)
  if (!entry) {
    return core.err(HaiAIError.IMAGE_MODEL_NOT_FOUND, aiM('ai_imageModelNotFound', {
      params: { model: target },
    }))
  }
  const apiKey = entry.apiKey ?? imageProviderEnvApiKey(entry.provider)
  if (!apiKey) {
    return core.err(HaiAIError.CONFIGURATION_ERROR, aiM('ai_imageMissingApiKey', {
      params: { provider: entry.provider },
    }))
  }
  const configuredUrl = entry.baseUrl ?? IMAGE_PROVIDER_DEFAULT_BASE_URL[entry.provider]
  let urlEnd = configuredUrl.length
  while (urlEnd > 0 && configuredUrl[urlEnd - 1] === '/')
    urlEnd--
  return core.ok({
    id: entry.id,
    provider: entry.provider,
    model: entry.model,
    apiKey,
    baseUrl: configuredUrl.slice(0, urlEnd),
    workspaceId: entry.workspaceId,
    timeout: entry.timeout,
  })
}

/**
 * AI 配置 Schema
 *
 * 统一 AI 模块配置：LLM、MCP、Embedding、Knowledge、Retrieval、Memory、Token、Summary、Compress、File。
 * 模型通过 LLM.scenarios 映射场景，子系统不再独立配置 apiKey / baseUrl / model。
 *
 * @example
 * ```ts
 * import { AIConfigSchema } from '@h-ai/ai'
 *
 * const result = AIConfigSchema.safeParse({ llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY }, token: { tokenRatio: 0.25 }, compress: { defaultStrategy: 'hybrid', preserveLastN: 4 } })
 * if (!result.success) {
 *   const issues = result.error.issues
 * }
 * else {
 *   const config = result.data
 * }
 * ```
 */
export const AIConfigSchema = z.object({
  /** ACP 会话与执行限制（仅 Node 服务端）。 */
  acp: ACPConfigSchema.optional(),
  /** LLM 配置（可选，所有字段有默认值） */
  llm: LLMConfigSchema.default({
    model: 'gpt-4o-mini',
    protocol: 'chat',
    maxTokens: 4096,
    temperature: 0.7,
    timeout: 60000,
    tempModelCacheTtl: 600000,
  }),
  /** MCP 配置 */
  mcp: MCPConfigSchema.optional(),
  /** Embedding 配置 */
  embedding: EmbeddingConfigSchema.optional(),
  /** Knowledge 配置 */
  knowledge: KnowledgeConfigSchema.optional(),
  /** Memory 配置 */
  memory: MemoryConfigSchema.optional(),
  /** Token 配置 */
  token: TokenConfigSchema.optional(),
  /** Summary 配置 */
  summary: SummaryConfigSchema.optional(),
  /** Compress 配置 */
  compress: CompressConfigSchema.optional(),
  /** Retrieval 配置（预注册检索源） */
  retrieval: RetrievalConfigSchema.optional(),
  /** File 解析配置 */
  file: FileConfigSchema.optional(),
  /** A2A 配置（Agent-to-Agent 协议） */
  a2a: A2AConfigSchema.optional(),
  /** Audio 配置（语音识别 / 语音合成） */
  audio: AudioConfigSchema.optional(),
  /** Image 配置（文生图） */
  image: ImageConfigSchema.optional(),
})

/**
 * AI 配置类型（校验后的完整类型）
 *
 * @example
 * ```ts
 * import type { AIConfig } from '@h-ai/ai'
 * import { AIConfigSchema } from '@h-ai/ai'
 *
 * const config: AIConfig = AIConfigSchema.parse({ llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY }, token: { tokenRatio: 0.25 }, compress: { defaultStrategy: 'hybrid', preserveLastN: 4 } })
 * ```
 */
export type AIConfig = z.infer<typeof AIConfigSchema>

/**
 * AI 配置输入类型（允许部分字段）
 *
 * @example
 * ```ts
 * import type { AIConfigInput } from '@h-ai/ai'
 *
 * const value: AIConfigInput = { llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY }, embedding: { dimensions: 1536 } }
 * ```
 */
export type AIConfigInput = z.input<typeof AIConfigSchema>
