/** 应用启动边界：共享存储先于 AI，失败逆序释放且清理失败后可重试。 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  calls: [] as string[],
  fail: '',
  cleanupFailures: 0,
  databaseType: 'postgresql',
  database: 'test',
  runnerConfigured: false,
}))
const modelConfig = vi.hoisted(() => ({
  llm: { model: 'test' },
  audio: {
    transcribeModel: 'asr',
    synthesizeModel: 'tts',
    models: [
      { id: 'asr', model: 'asr-test', provider: 'mimo' },
      { id: 'tts', model: 'tts-test', provider: 'mimo' },
    ],
  },
  image: {
    generateModel: 'image',
    models: [
      { id: 'image', model: 'image-test', provider: 'openai' },
    ],
  },
}))

vi.mock('@h-ai/ai', () => ({
  AIConfigSchema: {},
  ai: {
    init: async (_config: unknown, options?: { runner?: unknown }) => {
      if (state.runnerConfigured && !options?.runner)
        throw new Error('Runner injection missing')
      state.calls.push('ai.init')
      return state.fail === 'ai'
        ? {
            success: false,
            error: { message: 'AI unavailable' },
          }
        : { success: true }
    },
    close: async () => {
      state.calls.push('ai.close')
      return { success: true }
    },
  },
}))
vi.mock('@h-ai/reldb', () => ({
  ReldbConfigSchema: {},
  reldb: {
    init: async () => {
      state.calls.push('db.init')
      return { success: true }
    },
    close: async () => {
      state.calls.push('db.close')
      return { success: true }
    },
  },
}))
vi.mock('@h-ai/cache', () => ({ CacheConfigSchema: {} }))
vi.mock('../src/lib/server/integration-demos.js', () => ({
  playgroundJobFiles: {},
  registerPlaygroundIntegrations: () => ({ success: true }),
}))
vi.mock('@h-ai/runner', () => ({
  RunnerConfigSchema: {},
  runner: {
    init: async () => {
      state.calls.push('runner.init')
      return { success: true }
    },
    close: async () => {
      state.calls.push('runner.close')
      return { success: true }
    },
  },
}))
vi.mock('@h-ai/vecdb', () => ({
  VecdbConfigSchema: {},
  vecdb: {
    init: async () => {
      state.calls.push('vecdb.init')
      return state.fail === 'vecdb'
        ? {
            success: false,
            error: { message: 'Vector unavailable' },
          }
        : { success: true }
    },
    close: async () => {
      state.calls.push('vecdb.close')
      if (state.cleanupFailures-- > 0) {
        return {
          success: false,
          error: { message: 'Vector cleanup unavailable' },
        }
      }
      return { success: true }
    },
  },
}))
vi.mock('@h-ai/core', () => ({
  core: {
    init: () => undefined,
    telemetry: {
      init: async () => {
        state.calls.push('telemetry.init')
        return { success: true }
      },
      close: async () => {
        state.calls.push('telemetry.close')
        return { success: true }
      },
    },
    config: {
      has: (name: string) => name === 'runner' && state.runnerConfigured,
      validate: (name: string) => ({
        success: true,
        data: name === 'ai'
          ? modelConfig
          : { type: state.databaseType, database: state.database },
      }),
      getOrThrow: () => modelConfig,
    },
    logger: {
      info: () => undefined,
      error: () => undefined,
      getLevel: () => 'info',
    },
  },
}))

beforeEach(() => {
  state.calls.length = 0
  state.fail = ''
  state.cleanupFailures = 0
  state.databaseType = 'postgresql'
  state.database = 'test'
  state.runnerConfigured = false
  vi.resetModules()
})

describe('aI Playground initialization', () => {
  it.each([
    ['postgresql', 'test', 'persistent'],
    ['sqlite', 'fixture.db', 'persistent'],
    ['sqlite', ':memory:', 'ephemeral'],
  ])('按成功初始化的 %s/%s 显示存储模式 %s', async (type, database, mode) => {
    state.databaseType = type
    state.database = database
    const { ensureAIInitialized, getAIPlaygroundMetadata } = await import('../src/lib/server/init.js')
    await ensureAIInitialized()
    expect(getAIPlaygroundMetadata().memoryMode).toBe(mode)
  })
  it('并发请求共享一次启动，db/vecdb先于AI', async () => {
    const { ensureAIInitialized, getAIPlaygroundMetadata } = await import('../src/lib/server/init.js')
    await Promise.all([
      ensureAIInitialized(),
      ensureAIInitialized(),
    ])
    expect(state.calls).toEqual([
      'telemetry.init',
      'db.init',
      'vecdb.init',
      'ai.init',
    ])
    expect(getAIPlaygroundMetadata().llmModel).toBe('test')
  })

  it('仅配置 Runner 时启动并注入 AI，失败后在存储前关闭 Runner', async () => {
    state.runnerConfigured = true
    state.fail = 'ai'
    const { ensureAIInitialized } = await import('../src/lib/server/init.js')
    await expect(ensureAIInitialized()).rejects.toThrow('AI initialization failed')
    expect(state.calls).toEqual([
      'telemetry.init',
      'db.init',
      'vecdb.init',
      'runner.init',
      'ai.init',
      'ai.close',
      'runner.close',
      'vecdb.close',
      'db.close',
      'telemetry.close',
    ])
  })

  it.each(['vecdb', 'ai'])('%s失败后逆序释放，后续请求可以重试', async (failed) => {
    const { ensureAIInitialized } = await import('../src/lib/server/init.js')
    state.fail = failed
    await expect(ensureAIInitialized()).rejects.toThrow('initialization failed')
    expect(state.calls.slice(-4)).toEqual([
      'ai.close',
      'vecdb.close',
      'db.close',
      'telemetry.close',
    ])
    state.fail = ''
    await ensureAIInitialized()
    expect(state.calls.slice(-4)).toEqual([
      'telemetry.init',
      'db.init',
      'vecdb.init',
      'ai.init',
    ])
  })

  it('清理失败继续关闭其它模块并保留重试义务', async () => {
    const { ensureAIInitialized } = await import('../src/lib/server/init.js')
    state.fail = 'ai'
    state.cleanupFailures = 1
    await expect(ensureAIInitialized()).rejects.toThrow('startup and cleanup failed')
    expect(state.calls.slice(-4)).toEqual([
      'ai.close',
      'vecdb.close',
      'db.close',
      'telemetry.close',
    ])
    state.fail = ''
    const offset = state.calls.length
    await ensureAIInitialized()
    expect(state.calls.slice(offset)).toEqual([
      'ai.close',
      'vecdb.close',
      'db.close',
      'telemetry.close',
      'telemetry.init',
      'db.init',
      'vecdb.init',
      'ai.init',
    ])
  })
})
