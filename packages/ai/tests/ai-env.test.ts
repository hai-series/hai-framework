import { ai, AudioConfigSchema, ImageConfigSchema, LLMConfigSchema } from '@h-ai/ai'
import { afterEach, expect, it, vi } from 'vitest'
import { ai as browserAi } from '../src/ai-index.browser.js'

afterEach(() => vi.unstubAllEnvs())

it('浏览器模型解析只使用传入的配置，同进程服务端保留环境变量回退', () => {
  vi.stubEnv('HAI_AI_LLM_APIKEY', 'server-only')
  vi.stubEnv('HAI_AI_LLM_BASEURL', 'https://server.example/v1')
  vi.stubEnv('HAI_AI_AUDIO_OPENAI_APIKEY', 'server-only')
  vi.stubEnv('HAI_AI_IMAGE_OPENAI_APIKEY', 'server-only')
  const llm = LLMConfigSchema.parse({})
  const audio = AudioConfigSchema.parse({
    transcribeModel: 'asr',
    models: [
      {
        id: 'asr',
        provider: 'openai',
        model: 'whisper-1',
        operations: ['transcribe'],
      },
    ],
  })
  const image = ImageConfigSchema.parse({
    generateModel: 'image',
    models: [
      { id: 'image', provider: 'openai', model: 'gpt-image-1' },
    ],
  })
  expect(browserAi.resolveModelEntry(llm, 'chat').success).toBe(false)
  expect(browserAi.resolveModelEntry({ ...llm, apiKey: 'explicit' }, 'chat')).toMatchObject({
    success: true,
    data: { apiKey: 'explicit', baseUrl: 'https://api.openai.com/v1' },
  })
  expect(browserAi.resolveImageModel(image).success).toBe(false)
  expect(browserAi.resolveAudioModel(audio, 'transcribe')).toMatchObject({
    success: true,
    data: { apiKey: undefined },
  })
  expect(ai.resolveModelEntry(llm, 'chat')).toMatchObject({
    success: true,
    data: { apiKey: 'server-only', baseUrl: 'https://server.example/v1' },
  })
})

it('公共环境文件中的空凭据不屏蔽厂商回退，本机标准变量可覆盖厂商变量', () => {
  vi.stubEnv('OPENAI_API_KEY', 'vendor-test-key')
  vi.stubEnv('HAI_AI_LLM_APIKEY', '')
  vi.stubEnv('HAI_AI_AUDIO_OPENAI_APIKEY', '   ')
  vi.stubEnv('HAI_AI_IMAGE_OPENAI_APIKEY', '')
  const audio = AudioConfigSchema.parse({
    transcribeModel: 'asr',
    models: [
      {
        id: 'asr',
        provider: 'openai',
        model: 'whisper-1',
        operations: ['transcribe'],
      },
    ],
  })
  const image = ImageConfigSchema.parse({
    generateModel: 'image',
    models: [
      { id: 'image', provider: 'openai', model: 'gpt-image-1' },
    ],
  })
  expect(ai.resolveModelEntry(LLMConfigSchema.parse({}), 'chat')).toMatchObject({
    success: true,
    data: { apiKey: 'vendor-test-key' },
  })
  expect(ai.resolveAudioModel(audio, 'transcribe')).toMatchObject({
    success: true,
    data: { apiKey: 'vendor-test-key' },
  })
  expect(ai.resolveImageModel(image)).toMatchObject({
    success: true,
    data: { apiKey: 'vendor-test-key' },
  })
  vi.stubEnv('HAI_AI_LLM_APIKEY', 'machine-test-key')
  expect(ai.resolveModelEntry(LLMConfigSchema.parse({}), 'chat')).toMatchObject({
    success: true,
    data: { apiKey: 'machine-test-key' },
  })
})

it('豆包识别与合成共用 API 密钥，能力查询仍允许无凭据的模型', () => {
  const model = {
    id: 'voice',
    provider: 'doubao',
    model: 'voice',
    operations: ['transcribe', 'synthesize'],
  }
  const audio = AudioConfigSchema.parse({
    models: [model],
  })
  expect(AudioConfigSchema.safeParse({
    models: [
      { ...model, appKey: 'unused', accessKey: 'unused' },
    ],
  }).success).toBe(false)
  vi.stubEnv('HAI_AI_AUDIO_DOUBAO_APIKEY', 'server-only')
  for (const operation of ['transcribe', 'synthesize'] as const) {
    const browser = browserAi.resolveAudioModel(audio, operation, 'voice')
    const server = ai.resolveAudioModel(audio, operation, 'voice')
    if (!browser.success || !server.success)
      throw new Error('Expected configured voice model')
    expect(browserAi.ensureAudioCredential(browser.data)).not.toBeNull()
    expect(server.data.apiKey).toBe('server-only')
    expect(ai.ensureAudioCredential(server.data)).toBeNull()
  }
})
