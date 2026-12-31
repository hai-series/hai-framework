/**
 * AI 实验台服务端初始化
 *
 * 配置统一由 core/cache/db/vecdb/ai 的 YAML 提供；约定环境变量拥有最高优先级。
 * @module server/init
 */

import type { AIConfig, AIConfigInput, AudioProviderName, ImageProviderName } from '@h-ai/ai'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { ai, AIConfigSchema } from '@h-ai/ai'
import { CacheConfigSchema } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb, ReldbConfigSchema } from '@h-ai/reldb'
import { runner, RunnerConfigSchema } from '@h-ai/runner'
import { vecdb, VecdbConfigSchema } from '@h-ai/vecdb'
import { playgroundJobFiles, registerPlaygroundIntegrations } from './integration-demos.js'

const DEFAULT_TTS_VOICES = [
  'mimo_default',
  '冰糖',
  '茉莉',
  '苏打',
  '白桦',
  'Mia',
  'Chloe',
  'Milo',
  'Dean',
]

/** 首页状态卡片所需的非敏感配置摘要。 */
export interface AIPlaygroundMetadata {
  provider: AudioProviderName
  llmModel: string
  ttsModel: string
  asrModel: string
  imageProvider: ImageProviderName
  imageModel: string
  ttsVoices: string[]
  memoryMode: 'persistent' | 'ephemeral'
}

let initPromise: Promise<void> | undefined
let metadata: AIPlaygroundMetadata | undefined
let cleanupPending = false
let runnerAttempted = false

/** 失败时保留清理义务，下次启动先重试，不把部分关闭当作成功。 */
async function cleanup(): Promise<void> {
  const failures: unknown[] = []
  for (const module of [
    ai,
    ...(runnerAttempted
      ? [runner]
      : []),
    vecdb,
    reldb,
    core.telemetry,
  ]) {
    try {
      const result = await module.close()
      if (result && !result.success)
        failures.push(result.error)
    }
    catch (error) {
      failures.push(error)
    }
  }
  if (failures.length > 0)
    throw new AggregateError(failures, 'AI Playground cleanup failed; retry is required')
  runnerAttempted = false
  cleanupPending = false
}

function createMetadata(config: AIConfig, memoryMode: AIPlaygroundMetadata['memoryMode']): AIPlaygroundMetadata {
  const transcribe = config.audio?.models?.find(model => model.id === config.audio?.transcribeModel)
  const synthesize = config.audio?.models?.find(model => model.id === config.audio?.synthesizeModel)
  const image = config.image?.models?.find(model => model.id === config.image?.generateModel)
  if (!transcribe || !synthesize || !image)
    throw new Error('AI config must define audio transcribe/synthesize models and an image generate model')

  return {
    provider: synthesize.provider,
    llmModel: config.llm.model,
    ttsModel: synthesize.model,
    asrModel: transcribe.model,
    imageProvider: image.provider,
    imageModel: image.model,
    ttsVoices: synthesize.provider === 'mimo'
      ? DEFAULT_TTS_VOICES
      : [],
    memoryMode,
  }
}

/** 返回已加载的非敏感 AI 配置摘要。 */
export function getAIPlaygroundMetadata(): AIPlaygroundMetadata {
  if (!metadata)
    throw new Error('AI Playground is not initialized')
  return metadata
}

/** 实际初始化：加载校验 → 关系库 → 向量库 → AI；失败逆序释放。 */
async function initialize(): Promise<void> {
  if (cleanupPending)
    await cleanup()
  // 不传 logging，确保 config/_core.yml 中的日志配置拥有最终决定权。
  core.init({
    configDir: './config',
    configSchemas: {
      ai: AIConfigSchema,
      cache: CacheConfigSchema,
      db: ReldbConfigSchema,
      runner: RunnerConfigSchema,
      vecdb: VecdbConfigSchema,
    },
  })

  const validated = core.config.validate('ai', AIConfigSchema)
  if (!validated.success) {
    core.logger.error('AI Playground config validation failed', { error: validated.error.message })
    throw new Error(`AI config validation failed: ${validated.error.message}`)
  }

  const dbConfig = core.config.validate('db', ReldbConfigSchema)
  const vectorConfig = core.config.validate('vecdb', VecdbConfigSchema)
  if (!dbConfig.success || !vectorConfig.success)
    throw new Error('AI Playground database or vector configuration is invalid')
  const runnerConfig = core.config.has('runner')
    ? core.config.validate('runner', RunnerConfigSchema)
    : undefined
  if (runnerConfig && !runnerConfig.success)
    throw new Error('AI Playground Runner configuration is invalid')
  // 本应用先初始化 RelDB/VecDB，AI 自动选择数据库 Store；只有显式 SQLite 内存库不跨重启保留记录。
  const memoryMode = dbConfig.data.type === 'sqlite' && dbConfig.data.database === ':memory:'
    ? 'ephemeral'
    : 'persistent'
  const nextMetadata = createMetadata(validated.data, memoryMode)
  const config = core.config.getOrThrow<AIConfigInput>('ai')
  if (dbConfig.data.type === 'sqlite' && dbConfig.data.database !== ':memory:')
    await mkdir(dirname(dbConfig.data.database), { recursive: true })
  cleanupPending = true
  try {
    const telemetry = await core.telemetry.init()
    if (!telemetry.success)
      throw new Error(telemetry.error.message)
    const database = await reldb.init(dbConfig.data)
    if (!database.success)
      throw new Error(`Database initialization failed: ${database.error.message}`)
    const vector = await vecdb.init(vectorConfig.data)
    if (!vector.success)
      throw new Error(`Vector initialization failed: ${vector.error.message}`)
    if (runnerConfig?.success) {
      runnerAttempted = true
      const runtime = await runner.init(runnerConfig.data)
      if (!runtime.success)
        throw new Error(`Runner initialization failed: ${runtime.error.message}`)
    }
    const result = await ai.init(config, runnerAttempted
      ? { runner, mcpJobFiles: playgroundJobFiles }
      : undefined)
    if (!result.success)
      throw new Error(`AI initialization failed: ${result.error.message}`)
    const integrations = registerPlaygroundIntegrations()
    if (!integrations.success)
      throw new Error(`AI Playground integration initialization failed: ${integrations.error.message}`)
  }
  catch (error) {
    try {
      await cleanup()
    }
    catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'AI Playground startup and cleanup failed')
    }
    throw error
  }
  cleanupPending = false
  metadata = nextMetadata
  core.logger.info('AI Playground initialized', {
    logLevel: core.logger.getLevel(),
    provider: metadata.provider,
    llmModel: metadata.llmModel,
    ttsModel: metadata.ttsModel,
    asrModel: metadata.asrModel,
    imageProvider: metadata.imageProvider,
    imageModel: metadata.imageModel,
  })
}

/** 确保 AI 已初始化（并发安全；失败时允许后续请求重试）。 */
export async function ensureAIInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = initialize().catch((error: unknown) => {
      initPromise = undefined
      metadata = undefined
      throw error
    })
  }
  await initPromise
}
