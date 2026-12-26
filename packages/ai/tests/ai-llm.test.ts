/**
 * ai.llm — LLM Provider（OpenAI 兼容）测试
 *
 * 通过 vi.mock 模拟 OpenAI SDK，验证 ai.llm.chat / chatStream / listModels
 * 的实际行为：请求参数组装、响应映射、错误映射、环境变量回退等。
 */

import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { tools } from '@h-ai/tools'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// vi.hoisted 确保变量在 vi.mock 工厂执行时已可用
const { mockCreate, mockResponsesCreate, mockListModels, MockAPIError, constructorCalls } = vi.hoisted(() => {
  class _MockAPIError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.name = 'APIError'
      this.status = status
    }
  }
  return {
    mockCreate: vi.fn(),
    mockResponsesCreate: vi.fn(),
    mockListModels: vi.fn(),
    MockAPIError: _MockAPIError,
    constructorCalls: [] as unknown[][],
  }
})

vi.mock('openai', () => {
  /** 使用普通函数模拟 OpenAI 构造函数，捕获参数 */
  function MockOpenAI(...args: unknown[]) {
    constructorCalls.push(args)
    return {
      chat: {
        completions: { create: mockCreate },
      },
      responses: { create: mockResponsesCreate },
      models: { list: mockListModels },
    }
  }
  MockOpenAI.APIError = MockAPIError
  return { default: MockOpenAI }
})

// eslint-disable-next-line import/first -- vi.mock 需在 import 之前，确保 mock 生效
import { ai, HaiAIError } from '../src/index.js'

// ─── 辅助工厂 ───

/** 构造 OpenAI SDK 的 ChatCompletion 响应 */
function makeSDKChatCompletion(content: string, options?: {
  model?: string
  toolCalls?: Array<{ id: string, function: { name: string, arguments: string } }>
  finishReason?: string
  usage?: { prompt_tokens: number, completion_tokens: number, total_tokens: number }
}) {
  return {
    id: 'chatcmpl-test',
    object: 'chat.completion',
    created: 1700000000,
    model: options?.model ?? 'gpt-4o-mini',
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content,
          tool_calls: options?.toolCalls?.map(tc => ({
            id: tc.id,
            type: 'function',
            function: tc.function,
          })),
        },
        finish_reason: options?.finishReason ?? 'stop',
      },
    ],
    usage: options?.usage ?? {
      prompt_tokens: 10,
      completion_tokens: 5,
      total_tokens: 15,
    },
  }
}

/** 构造 OpenAI SDK 的流式 chunk */
function makeSDKChunk(content: string | undefined, options?: {
  finishReason?: string | null
  role?: string
  toolCalls?: Array<{
    index: number
    id?: string
    type?: string
    function?: { name?: string, arguments?: string }
  }>
}) {
  return {
    id: 'chatcmpl-stream',
    object: 'chat.completion.chunk',
    created: 1700000000,
    model: 'gpt-4o-mini',
    choices: [
      {
        index: 0,
        delta: {
          role: options?.role ?? undefined,
          content: content ?? undefined,
          tool_calls: options?.toolCalls,
        },
        finish_reason: options?.finishReason ?? null,
      },
    ],
  }
}

// =============================================================================
// ai.llm.chat
// =============================================================================

describe('ai.llm.chat', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('成功发送聊天请求并获取响应', async () => {
    const sdkResponse = makeSDKChatCompletion('你好！很高兴见到你。')
    mockCreate.mockResolvedValue(sdkResponse)

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: '你好' },
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.id).toBe('chatcmpl-test')
      expect(result.data.object).toBe('chat.completion')
      expect(result.data.choices[0].message.role).toBe('assistant')
      expect(result.data.choices[0].message.content).toBe('你好！很高兴见到你。')
      expect(result.data.choices[0].finish_reason).toBe('stop')
      expect(result.data.usage).toBeDefined()
      if (result.data.usage) {
        expect(result.data.usage.total_tokens).toBe(15)
      }
    }
  })

  it('使用请求中指定的模型', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
      model: 'gpt-4o',
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4o', stream: false }),
    )
  })

  it('未指定模型时使用配置默认模型', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4o-mini', stream: false }),
    )
    expect(result.success).toBe(true)
  })

  it('透传 developer 角色消息给 OpenAI 请求', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'system', content: 'System guardrails.' },
        { role: 'developer', content: 'Repository instructions.' },
        { role: 'user', content: '请执行任务。' },
      ],
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        stream: false,
        messages: [
          { role: 'system', content: 'System guardrails.' },
          { role: 'developer', content: 'Repository instructions.' },
          { role: 'user', content: '请执行任务。' },
        ],
      }),
    )
  })

  it('tool_calls 响应正确映射', async () => {
    const sdkResponse = makeSDKChatCompletion('', {
      toolCalls: [
        {
          id: 'call-abc',
          function: { name: 'getWeather', arguments: '{"city":"北京"}' },
        },
      ],
      finishReason: 'tool_calls',
    })
    mockCreate.mockResolvedValue(sdkResponse)

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: '北京天气' },
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      const choice = result.data.choices[0]
      expect(choice.finish_reason).toBe('tool_calls')
      expect(choice.message.tool_calls).toHaveLength(1)
      expect(choice.message.tool_calls![0].id).toBe('call-abc')
      expect(choice.message.tool_calls![0].type).toBe('function')
      const tc0 = choice.message.tool_calls![0] as unknown as { function: { name: string } }
      expect(tc0.function.name).toBe('getWeather')
    }
  })

  it('usage 缺失时透传 undefined', async () => {
    const sdkResponse = makeSDKChatCompletion('ok')
    sdkResponse.usage = undefined as unknown as typeof sdkResponse.usage
    mockCreate.mockResolvedValue(sdkResponse)

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.usage).toBeUndefined()
    }
  })

  it('http 429 映射为 RATE_LIMITED', async () => {
    mockCreate.mockRejectedValue(new MockAPIError(429, 'Rate limit exceeded'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.RATE_LIMITED.code)
    }
  })

  it('http 404 映射为 MODEL_NOT_FOUND', async () => {
    mockCreate.mockRejectedValue(new MockAPIError(404, 'Model not found'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.MODEL_NOT_FOUND.code)
    }
  })

  it('http 400 映射为 INVALID_REQUEST', async () => {
    mockCreate.mockRejectedValue(new MockAPIError(400, 'Invalid request'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.INVALID_REQUEST.code)
    }
  })

  it('其他 APIError 映射为 API_ERROR', async () => {
    mockCreate.mockRejectedValue(new MockAPIError(500, 'Server error'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.API_ERROR.code)
    }
  })

  it('abortError 映射为 TIMEOUT', async () => {
    const abortErr = new Error('The operation was aborted')
    abortErr.name = 'AbortError'
    mockCreate.mockRejectedValue(abortErr)

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.TIMEOUT.code)
    }
  })

  it('未知异常映射为 INTERNAL_ERROR', async () => {
    mockCreate.mockRejectedValue(new TypeError('unexpected'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.INTERNAL_ERROR.code)
    }
  })

  it('非 Error 对象异常映射为 INTERNAL_ERROR', async () => {
    mockCreate.mockRejectedValue('string error')

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.INTERNAL_ERROR.code)
    }
  })

  it('传递 temperature / max_tokens 等参数', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
      temperature: 0.3,
      max_tokens: 1000,
      top_p: 0.9,
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0.3,
        max_tokens: 1000,
        top_p: 0.9,
        stream: false,
      }),
    )
  })

  it('传递 tools 定义和 tool_choice', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'search',
            description: '搜索',
            parameters: {
              type: 'object',
              properties: {
                q: { type: 'string' },
              },
            },
          },
        },
      ],
      tool_choice: 'auto',
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        tools: expect.arrayContaining([
          expect.objectContaining({ type: 'function' }),
        ]),
        tool_choice: 'auto',
      }),
    )
  })

  it('content 为 null 时透传 null', async () => {
    const sdkResponse = makeSDKChatCompletion('')
    sdkResponse.choices[0].message.content = null as unknown as string
    mockCreate.mockResolvedValue(sdkResponse)

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.choices[0].message.content).toBeNull()
    }
  })
})

// =============================================================================
// ai.llm.chatStream
// =============================================================================

describe('ai.llm.chatStream', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('流式接收文本响应', async () => {
    const streamChunks = [
      makeSDKChunk('Hello', { role: 'assistant' }),
      makeSDKChunk(' World'),
      makeSDKChunk(undefined, { finishReason: 'stop' }),
    ]

    mockCreate.mockResolvedValue((async function* () {
      for (const chunk of streamChunks) {
        yield chunk
      }
    })())

    const collected: string[] = []
    for await (const chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: 'hi' },
      ],
    })) {
      if (chunk.choices[0]?.delta?.content) {
        collected.push(chunk.choices[0].delta.content)
      }
    }

    expect(collected).toEqual(['Hello', ' World'])
  })

  it('流式接收工具调用', async () => {
    const streamChunks = [
      makeSDKChunk(undefined, {
        role: 'assistant',
        toolCalls: [
          {
            index: 0,
            id: 'call-1',
            type: 'function',
            function: { name: 'search', arguments: '{"q":' },
          },
        ],
      }),
      makeSDKChunk(undefined, {
        toolCalls: [
          {
            index: 0,
            function: { arguments: '"test"}' },
          },
        ],
      }),
      makeSDKChunk(undefined, { finishReason: 'tool_calls' }),
    ]

    mockCreate.mockResolvedValue((async function* () {
      for (const chunk of streamChunks) {
        yield chunk
      }
    })())

    const processor = ai.stream.createProcessor()
    for await (const chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: 'search test' },
      ],
    })) {
      processor.process(chunk)
    }

    const result = processor.getResult()
    expect(result.finishReason).toBe('tool_calls')
    expect(result.toolCalls).toHaveLength(1)
    expect((result.toolCalls[0] as unknown as { function: { name: string } }).function.name).toBe('search')
  })

  it('stream 请求会设置 stream: true', async () => {
    mockCreate.mockResolvedValue((async function* () {
      yield makeSDKChunk('ok', { finishReason: 'stop' })
    })())

    for await (const _chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })) {
      // consume stream
    }

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ stream: true }),
    )
  })
})

// =============================================================================
// ai.llm.listModels
// =============================================================================

describe('ai.llm.listModels', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('成功获取模型列表', async () => {
    mockListModels.mockResolvedValue({
      data: [
        { id: 'gpt-4o' },
        { id: 'gpt-4o-mini' },
        { id: 'gpt-3.5-turbo' },
      ],
    })

    const result = await ai.llm.listModels()
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual(['gpt-4o', 'gpt-4o-mini', 'gpt-3.5-turbo'])
    }
  })

  it('空模型列表', async () => {
    mockListModels.mockResolvedValue({ data: [] })

    const result = await ai.llm.listModels()
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toEqual([])
    }
  })

  it('api 异常映射为 AIError', async () => {
    mockListModels.mockRejectedValue(new MockAPIError(401, 'Unauthorized'))

    const result = await ai.llm.listModels()
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.API_ERROR.code)
    }
  })
})

// =============================================================================
// openAI 客户端初始化配置传递
// =============================================================================

describe('openAI 客户端配置', () => {
  afterEach(async () => {
    await ai.close()
    vi.clearAllMocks()
    constructorCalls.length = 0
  })

  it('apiKey 传递给 OpenAI 构造函数', async () => {
    constructorCalls.length = 0
    await ai.init({
      llm: { apiKey: 'sk-my-key' },
    })

    // 客户端延迟创建，需触发一次调用
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(constructorCalls).toHaveLength(1)
    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ apiKey: 'sk-my-key' }),
    )
  })

  it('baseUrl 传递给 OpenAI 构造函数', async () => {
    constructorCalls.length = 0
    await ai.init({
      llm: {
        apiKey: 'sk-key',
        baseUrl: 'https://custom.api.com/v1',
      },
    })

    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ baseURL: 'https://custom.api.com/v1' }),
    )
  })

  it('timeout 传递给 OpenAI 构造函数', async () => {
    constructorCalls.length = 0
    await ai.init({
      llm: {
        apiKey: 'sk-key',
        timeout: 30000,
      },
    })

    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ timeout: 30000 }),
    )
  })

  it('重新初始化使用新配置', async () => {
    await ai.init({
      llm: { apiKey: 'sk-old' },
    })
    constructorCalls.length = 0
    vi.clearAllMocks()

    await ai.init({
      llm: { apiKey: 'sk-new', model: 'gpt-4o' },
    })
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    expect(constructorCalls).toHaveLength(1)
    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ apiKey: 'sk-new' }),
    )
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gpt-4o' }),
    )
  })
})

// =============================================================================
// ai.llm — 临时模型 (tempModel)
// =============================================================================

describe('ai.llm — 临时模型 (tempModel)', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-global', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('chat 使用临时模型的 apiKey/baseUrl/timeout/model', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    constructorCalls.length = 0

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      tempModel: {
        model: 'claude-3',
        apiKey: 'sk-temp',
        baseUrl: 'https://temp.api/v1',
        timeout: 12345,
      },
    })

    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ apiKey: 'sk-temp', baseURL: 'https://temp.api/v1', timeout: 12345 }),
    )
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'claude-3', stream: false }),
    )
  })

  it('临时模型回填 maxTokens/temperature 默认值', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      tempModel: {
        model: 'm',
        apiKey: 'sk-temp',
        baseUrl: 'https://temp.example.test/v1',
        maxTokens: 2048,
        temperature: 0.2,
      },
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ max_tokens: 2048, temperature: 0.2 }),
    )
  })

  it('请求显式 max_tokens/temperature 优先于临时模型', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      max_tokens: 777,
      temperature: 0.9,
      tempModel: {
        model: 'm',
        apiKey: 'sk-temp',
        maxTokens: 2048,
        temperature: 0.2,
      },
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ max_tokens: 777, temperature: 0.9 }),
    )
  })

  it('tempModel 字段不透传给 OpenAI 请求', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      tempModel: { model: 'm', apiKey: 'sk-temp' },
    })

    const callArg = mockCreate.mock.calls[0][0]
    expect(callArg).not.toHaveProperty('tempModel')
  })

  it('临时模型 apiKey 缺失且无全局回退时返回 CONFIGURATION_ERROR', async () => {
    await ai.close()
    const savedHai = process.env.HAI_AI_LLM_APIKEY
    const savedOpenAI = process.env.OPENAI_API_KEY
    delete process.env.HAI_AI_LLM_APIKEY
    delete process.env.OPENAI_API_KEY
    try {
      await ai.init({
        llm: { model: 'gpt-4o-mini' },
      })
      mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

      const result = await ai.llm.chat({
        messages: [
          { role: 'user', content: 'hi' },
        ],
        tempModel: { model: 'm' },
      })

      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiAIError.CONFIGURATION_ERROR.code)
    }
    finally {
      if (savedHai !== undefined)
        process.env.HAI_AI_LLM_APIKEY = savedHai
      if (savedOpenAI !== undefined)
        process.env.OPENAI_API_KEY = savedOpenAI
    }
  })

  it('相同临时模型配置复用客户端实例（不重复创建）', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    constructorCalls.length = 0
    const tempModel = { model: 'm', apiKey: 'sk-temp', baseUrl: 'https://temp.api/v1' }

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'a' },
      ],
      tempModel,
    })
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'b' },
      ],
      tempModel,
    })

    // 全局客户端未触发（均走临时模型），临时客户端仅创建一次
    expect(constructorCalls).toHaveLength(1)
  })

  it('临时模型客户端缓存按 TTL 过期后重建', async () => {
    await ai.close()
    vi.useFakeTimers()
    try {
      await ai.init({
        llm: { apiKey: 'sk-global', tempModelCacheTtl: 1000 },
      })
      mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
      constructorCalls.length = 0
      const tempModel = { model: 'm', apiKey: 'sk-temp' }

      await ai.llm.chat({
        messages: [
          { role: 'user', content: 'a' },
        ],
        tempModel,
      })
      expect(constructorCalls).toHaveLength(1)

      // 未过期：复用缓存
      vi.advanceTimersByTime(500)
      await ai.llm.chat({
        messages: [
          { role: 'user', content: 'b' },
        ],
        tempModel,
      })
      expect(constructorCalls).toHaveLength(1)

      // 超过 TTL：缓存失效，重建客户端
      vi.advanceTimersByTime(1000)
      await ai.llm.chat({
        messages: [
          { role: 'user', content: 'c' },
        ],
        tempModel,
      })
      expect(constructorCalls).toHaveLength(2)
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('ask 透传 tempModel', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('答复'))
    constructorCalls.length = 0

    const result = await ai.llm.ask('问题', {
      tempModel: { model: 'm', apiKey: 'sk-temp', baseUrl: 'https://temp.api/v1' },
    })

    expect(result.success).toBe(true)
    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ apiKey: 'sk-temp', baseURL: 'https://temp.api/v1' }),
    )
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'm' }),
    )
  })

  it('chatStream 使用 tempModel', async () => {
    mockCreate.mockResolvedValue((async function* () {
      yield makeSDKChunk('ok', { finishReason: 'stop' })
    })())
    constructorCalls.length = 0

    for await (const _chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: 'x' },
      ],
      tempModel: { model: 'm', apiKey: 'sk-temp' },
    })) {
      // consume stream
    }

    expect(constructorCalls[0][0]).toEqual(
      expect.objectContaining({ apiKey: 'sk-temp' }),
    )
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'm', stream: true }),
    )
  })
})

// =============================================================================
// llm 完整对话流程集成测试
// =============================================================================

describe('llm 完整对话流程', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('多轮对话（system + user + assistant + user）', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('第二轮回复'))

    const result = await ai.llm.chat({
      messages: [
        { role: 'system', content: '你是助手' },
        { role: 'user', content: '你好' },
        { role: 'assistant', content: '你好！' },
        { role: 'user', content: '谢谢' },
      ],
    })

    expect(result.success).toBe(true)
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'system' }),
          expect.objectContaining({ role: 'user', content: '你好' }),
          expect.objectContaining({ role: 'assistant', content: '你好！' }),
          expect.objectContaining({ role: 'user', content: '谢谢' }),
        ]),
      }),
    )
  })

  it('工具调用完整循环：chat → tool_calls → tool result → chat', async () => {
    // 第一轮：模型决定调用工具
    const toolCallResponse = makeSDKChatCompletion('', {
      toolCalls: [
        {
          id: 'call-weather',
          function: { name: 'getWeather', arguments: '{"city":"北京"}' },
        },
      ],
      finishReason: 'tool_calls',
    })
    mockCreate.mockResolvedValueOnce(toolCallResponse)

    const firstResult = await ai.llm.chat({
      messages: [
        { role: 'user', content: '北京天气怎么样？' },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'getWeather',
            description: '获取天气',
            parameters: {
              type: 'object',
              properties: {
                city: { type: 'string' },
              },
            },
          },
        },
      ],
    })

    expect(firstResult.success).toBe(true)
    if (!firstResult.success)
      return
    expect(firstResult.data.choices[0].finish_reason).toBe('tool_calls')

    // 第二轮：把工具结果传回
    const finalResponse = makeSDKChatCompletion('北京今天晴天，25度。')
    mockCreate.mockResolvedValueOnce(finalResponse)

    const secondResult = await ai.llm.chat({
      messages: [
        { role: 'user', content: '北京天气怎么样？' },
        {
          role: 'assistant',
          content: null,
          tool_calls: firstResult.data.choices[0].message.tool_calls,
        },
        {
          role: 'tool',
          tool_call_id: 'call-weather',
          content: JSON.stringify({ city: '北京', temp: 25, weather: '晴天' }),
        },
      ],
    })

    expect(secondResult.success).toBe(true)
    if (secondResult.success) {
      expect(secondResult.data.choices[0].message.content).toBe('北京今天晴天，25度。')
      expect(secondResult.data.choices[0].finish_reason).toBe('stop')
    }
  })

  it('结合 tools.createRegistry 执行工具调用', async () => {
    const { z } = await import('zod')

    // 定义并注册工具
    const calculator = tools.define({
      name: 'calculate',
      description: '计算表达式',
      parameters: z.object({
        expression: z.string(),
      }),
      handler: ({ expression }) => {
        if (expression === '1+1')
          return { result: 2 }
        return { result: 0 }
      },
    })
    const registry = tools.createRegistry()
    registry.register(calculator)

    // 模型返回工具调用
    const toolCallResponse = makeSDKChatCompletion('', {
      toolCalls: [
        {
          id: 'call-calc',
          function: { name: 'calculate', arguments: '{"expression":"1+1"}' },
        },
      ],
      finishReason: 'tool_calls',
    })
    mockCreate.mockResolvedValueOnce(toolCallResponse)

    const chatResult = await ai.llm.chat({
      messages: [
        { role: 'user', content: '1+1=?' },
      ],
      tools: ai.tools.adapt(registry).getDefinitions(),
    })

    expect(chatResult.success).toBe(true)
    if (!chatResult.success)
      return

    // 用注册表执行工具调用
    const toolResult = await ai.tools.adapt(registry).executeAll(
      chatResult.data.choices[0].message.tool_calls!,
    )

    expect(toolResult.success).toBe(true)
    if (toolResult.success) {
      expect(toolResult.data).toHaveLength(1)
      expect(toolResult.data[0].role).toBe('tool')
      expect(toolResult.data[0].tool_call_id).toBe('call-calc')
      expect(JSON.parse(toolResult.data[0].content as string)).toEqual({ result: 2 })
    }
  })

  it('流式收集完整文本', async () => {
    const streamChunks = [
      makeSDKChunk('你', { role: 'assistant' }),
      makeSDKChunk('好'),
      makeSDKChunk('！'),
      makeSDKChunk(undefined, { finishReason: 'stop' }),
    ]

    mockCreate.mockResolvedValue((async function* () {
      for (const chunk of streamChunks) {
        yield chunk
      }
    })())

    const result = await ai.stream.collect(
      ai.llm.chatStream({
        messages: [
          { role: 'user', content: '你好' },
        ],
      }),
    )

    expect(result.content).toBe('你好！')
    expect(result.finishReason).toBe('stop')
  })
})

// =============================================================================
// ai.llm.getHistory / ai.llm.listSessions — 对话记录
// =============================================================================

describe('ai.llm — chat recording', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('传入 objectId 时自动记录对话', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('回复内容'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: '你好' },
      ],
      objectId: 'user-1',
      sessionId: 'session-1',
    })

    const historyResult = await ai.llm.getHistory({
      objectId: 'user-1',
      sessionId: 'session-1',
    })
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data.length).toBe(1)
      const record = historyResult.data[0]
      expect(record.objectId).toBe('user-1')
      expect(record.sessionId).toBe('session-1')
      expect(record.request.messages).toHaveLength(1)
      expect(record.response.content).toBe('回复内容')
      expect(record.response.usage.total_tokens).toBe(15)
      expect(record.duration).toBeGreaterThanOrEqual(0)
    }
  })

  it('未传 objectId 时不记录', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })

    const historyResult = await ai.llm.getHistory({
      objectId: 'user-1',
      sessionId: 'default',
    })
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(0)
    }
  })

  it('未传 sessionId 时默认使用 "default"', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: '你好' },
      ],
      objectId: 'user-1',
    })

    const historyResult = await ai.llm.getHistory({
      objectId: 'user-1',
      sessionId: 'default',
    })
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(1)
      expect(historyResult.data[0].sessionId).toBe('default')
    }
  })

  it('多条记录按时间倒序返回', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('first'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q1' },
      ],
      objectId: 'user-1',
      sessionId: 's1',
    })

    mockCreate.mockResolvedValue(makeSDKChatCompletion('second'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q2' },
      ],
      objectId: 'user-1',
      sessionId: 's1',
    })

    const historyResult = await ai.llm.getHistory(
      { objectId: 'user-1', sessionId: 's1' },
      { order: 'desc' },
    )
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(2)
      expect(historyResult.data[0].createdAt).toBeGreaterThanOrEqual(historyResult.data[1].createdAt)
    }
  })

  it('limit 限制返回数量', async () => {
    for (let i = 0; i < 3; i++) {
      mockCreate.mockResolvedValue(makeSDKChatCompletion(`reply-${i}`))
      await ai.llm.chat({
        messages: [
          { role: 'user', content: `q-${i}` },
        ],
        objectId: 'user-1',
        sessionId: 's1',
      })
    }

    const scope = { objectId: 'user-1', sessionId: 's1' }
    expect(await ai.llm.getHistory(scope, { limit: 0 })).toMatchObject({ success: true, data: [] })
    for (const limit of [-1, 0.5, Number.NaN, Infinity]) {
      expect(await ai.llm.getHistory(scope, { limit })).toMatchObject({
        success: false,
        error: { code: HaiAIError.INVALID_REQUEST.code },
      })
    }
    const historyResult = await ai.llm.getHistory(
      scope,
      { limit: 2 },
    )
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(2)
    }
  })
})

describe('ai.llm.listSessions', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('记录对话后自动创建会话', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: '你好' },
      ],
      objectId: 'user-1',
      sessionId: 'session-a',
    })

    const result = await ai.llm.listSessions('user-1')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toHaveLength(1)
      expect(result.data[0].sessionId).toBe('session-a')
      expect(result.data[0].objectId).toBe('user-1')
    }
  })

  it('多个会话分别记录', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q1' },
      ],
      objectId: 'user-1',
      sessionId: 'session-a',
    })
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q2' },
      ],
      objectId: 'user-1',
      sessionId: 'session-b',
    })

    const result = await ai.llm.listSessions('user-1')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toHaveLength(2)
      const sessionIds = result.data.map(s => s.sessionId)
      expect(sessionIds).toContain('session-a')
      expect(sessionIds).toContain('session-b')
    }
  })

  it('不同 objectId 的会话互不影响', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q1' },
      ],
      objectId: 'user-1',
      sessionId: 'session-a',
    })
    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'q2' },
      ],
      objectId: 'user-2',
      sessionId: 'session-b',
    })

    const result1 = await ai.llm.listSessions('user-1')
    const result2 = await ai.llm.listSessions('user-2')
    expect(result1.success).toBe(true)
    expect(result2.success).toBe(true)
    if (result1.success && result2.success) {
      expect(result1.data).toHaveLength(1)
      expect(result2.data).toHaveLength(1)
      expect(result1.data[0].sessionId).toBe('session-a')
      expect(result2.data[0].sessionId).toBe('session-b')
    }
  })

  it('新建会话时从用户消息提取 title', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    await ai.llm.chat({
      messages: [
        { role: 'user', content: '请帮我写一篇关于人工智能的文章' },
      ],
      objectId: 'user-1',
      sessionId: 'session-title',
    })

    const result = await ai.llm.listSessions('user-1')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toHaveLength(1)
      expect(result.data[0].title).toBe('请帮我写一篇关于人工智能的文章')
    }
  })

  it('长消息标题截断到 50 字符', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    const longMsg = '这是一条非常长的消息用来测试标题截断功能是否生效当消息超过五十个字符时应该被截断并追加省略号以确保用户体验保持良好的状态'
    await ai.llm.chat({
      messages: [
        { role: 'user', content: longMsg },
      ],
      objectId: 'user-1',
      sessionId: 'session-long',
    })

    const result = await ai.llm.listSessions('user-1')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data[0].title).toBe(`${longMsg.slice(0, 50)}...`)
    }
  })
})

// =============================================================================
// chatStream 记录保存
// =============================================================================

describe('ai.llm.chatStream 记录保存', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('传入 objectId 时流式对话自动记录', async () => {
    const usage = { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 }
    const streamChunks = [
      makeSDKChunk('Hello', { role: 'assistant' }),
      {
        ...makeSDKChunk(' World'),
        choices: [
          {
            index: 1,
            delta: { content: 'Alternative' },
            finish_reason: 'stop',
          },
          {
            index: 0,
            delta: { content: ' World' },
            finish_reason: null,
          },
        ],
      },
      makeSDKChunk(undefined, { finishReason: 'stop' }),
      {
        ...makeSDKChunk(),
        choices: [],
        usage,
      },
    ]

    mockCreate.mockResolvedValue((async function* () {
      for (const chunk of streamChunks) yield chunk
    })())

    for await (const _chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: '你好' },
      ],
      objectId: 'user-1',
      sessionId: 'stream-session',
    })) {
      // 消费所有 chunk
    }

    const historyResult = await ai.llm.getHistory({
      objectId: 'user-1',
      sessionId: 'stream-session',
    })
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(1)
      const record = historyResult.data[0]
      expect(record.objectId).toBe('user-1')
      expect(record.sessionId).toBe('stream-session')
      expect(record.response.content).toBe('Hello World')
      expect(record.response.finishReason).toBe('stop')
      expect(record.response.usage).toEqual(usage)
    }
  })

  it('空白主体不能读取历史或会话', async () => {
    const history = await ai.llm.getHistory({ objectId: ' ' })
    const sessions = await ai.llm.listSessions('')
    for (const result of [history, sessions]) {
      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiAIError.INVALID_REQUEST.code)
    }
  })

  it('流式对话自动创建会话并带 title', async () => {
    mockCreate.mockResolvedValue((async function* () {
      yield makeSDKChunk('回复', { role: 'assistant', finishReason: 'stop' })
    })())

    for await (const _chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: '帮我翻译这段话' },
      ],
      objectId: 'user-1',
      sessionId: 'stream-s',
    })) {
      // 消费所有 chunk
    }

    const sessions = await ai.llm.listSessions('user-1')
    expect(sessions.success).toBe(true)
    if (sessions.success) {
      expect(sessions.data).toHaveLength(1)
      expect(sessions.data[0].title).toBe('帮我翻译这段话')
    }
  })

  it('未传 objectId 时流式对话不记录', async () => {
    mockCreate.mockResolvedValue((async function* () {
      yield makeSDKChunk('ok', { finishReason: 'stop' })
    })())

    for await (const _chunk of ai.llm.chatStream({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })) {
      // 消费所有 chunk
    }

    const historyResult = await ai.llm.getHistory({
      objectId: 'user-1',
      sessionId: 'default',
    })
    expect(historyResult.success).toBe(true)
    if (historyResult.success) {
      expect(historyResult.data).toHaveLength(0)
    }
  })
})

// =============================================================================
// ai.llm.ask / askStream 便捷方法
// =============================================================================

describe('ai.llm.ask', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('简单问答返回文本', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('这是回答'))

    const result = await ai.llm.ask('你好')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('这是回答')
    }
  })

  it('支持 systemPrompt 参数', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('定制回答'))

    const result = await ai.llm.ask('你好', { systemPrompt: '你是一个翻译助手' })
    expect(result.success).toBe(true)

    // 验证传给 SDK 的 messages 包含 system 消息
    const sdkCall = mockCreate.mock.calls[0][0]
    expect(sdkCall.messages[0].role).toBe('system')
    expect(sdkCall.messages[0].content).toBe('你是一个翻译助手')
  })

  it('支持 model 参数', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('model answer'))

    await ai.llm.ask('test', { model: 'gpt-4o' })

    const sdkCall = mockCreate.mock.calls[0][0]
    expect(sdkCall.model).toBe('gpt-4o')
  })

  it('lLM 失败时返回错误', async () => {
    mockCreate.mockRejectedValue(new MockAPIError(500, 'Server error'))

    const result = await ai.llm.ask('test')
    expect(result.success).toBe(false)
  })
})

describe('ai.llm.askStream', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('流式问答返回文本片段', async () => {
    mockCreate.mockResolvedValue((async function* () {
      yield makeSDKChunk('Hello')
      yield makeSDKChunk(' World')
      yield makeSDKChunk(undefined, { finishReason: 'stop' })
    })())

    const chunks: string[] = []
    for await (const text of ai.llm.askStream('你好')) {
      chunks.push(text)
    }

    expect(chunks).toEqual(['Hello', ' World'])
  })
})

// =============================================================================
// AbortSignal 透传（issue #3）
// =============================================================================

describe('ai.llm chat AbortSignal', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('传入 signal 时作为请求选项透传给 SDK', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    const controller = new AbortController()

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      signal: controller.signal,
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ stream: false }),
      { signal: controller.signal },
    )
  })

  it('未传 signal 时不附加请求选项参数', async () => {
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))

    await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
    })

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ stream: false }),
    )
  })
})

// =============================================================================
// 多协议路由（issue #4）
// =============================================================================

describe('ai.llm 多协议路由', () => {
  afterEach(async () => {
    await ai.close()
  })

  it('api=responses 的模型走 Responses API 并映射响应', async () => {
    vi.clearAllMocks()
    const initResult = await ai.init({
      llm: {
        apiKey: 'sk-test',
        model: 'gpt-4.1',
        models: [
          {
            id: 'gpt-4.1',
            model: 'gpt-4.1',
            protocol: 'responses',
            maxTokens: 500,
            temperature: 0.4,
          },
        ],
        scenarios: { chat: 'gpt-4.1' },
      },
    })
    expect(initResult.success).toBe(true)

    mockResponsesCreate.mockResolvedValue({
      id: 'resp-1',
      created_at: 1700000000,
      output_text: '来自 Responses',
      model: 'gpt-4.1',
      output: [],
      usage: { input_tokens: 6, output_tokens: 3, total_tokens: 9 },
    })

    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
      model: 'gpt-4.1',
    })
    expect(result.success).toBe(true)
    if (!result.success)
      return
    expect(result.data.choices[0].message.content).toBe('来自 Responses')
    expect(mockResponsesCreate).toHaveBeenCalledTimes(1)
    expect(mockResponsesCreate).toHaveBeenCalledWith(expect.objectContaining({ max_output_tokens: 500, temperature: 0.4 }), expect.any(Object))
    // Chat Completions 路径不应被调用
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('默认 api=chat 的模型走 Chat Completions', async () => {
    vi.clearAllMocks()
    const initResult = await ai.init({
      llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
    })
    expect(initResult.success).toBe(true)

    mockCreate.mockResolvedValue(makeSDKChatCompletion('来自 Chat'))
    const result = await ai.llm.chat({
      messages: [
        { role: 'user', content: 'hi' },
      ],
    })
    expect(result.success && result.data.choices[0].message.content).toBe('来自 Chat')
    expect(mockResponsesCreate).not.toHaveBeenCalled()
  })

  it('将常规模型预算用于流式 Chat，且可按模型或请求省略温度', async () => {
    vi.clearAllMocks()
    const initialized = await ai.init({
      llm: {
        apiKey: 'fixture',
        baseUrl: 'https://api.openai.com/v1',
        maxTokens: 900,
        temperature: 0.4,
        models: [
          {
            id: 'fixed',
            model: 'fixture-model',
            maxTokens: 600,
            temperature: null,
          },
        ],
        scenarios: { chat: 'fixed' },
      },
    })
    expect(initialized.success).toBe(true)
    mockCreate.mockImplementation(async () => ({
      async* [Symbol.asyncIterator]() {
        yield makeSDKChunk('ok', { finishReason: 'stop' })
      },
    }))
    const messages = [
      { role: 'user', content: 'request' },
    ] as const
    const chunks = []
    for await (const chunk of ai.llm.chatStream({
      messages: [...messages],
    }))
      chunks.push(chunk)
    expect(chunks).toHaveLength(1)
    expect(mockCreate.mock.calls[0][0]).toMatchObject({ model: 'fixture-model', stream: true, max_completion_tokens: 600 })
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('temperature')
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('max_tokens')

    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    const overridden = await ai.llm.chat({
      messages: [...messages],
      max_completion_tokens: 300,
      temperature: 0,
    })
    expect(overridden.success).toBe(true)
    expect(mockCreate.mock.calls[1][0]).toMatchObject({ max_completion_tokens: 300, temperature: 0 })
    const omitted = await ai.llm.chat({
      messages: [...messages],
      model: 'direct',
      temperature: null,
    })
    expect(omitted.success).toBe(true)
    expect(mockCreate.mock.calls[2][0]).toMatchObject({ max_completion_tokens: 900, model: 'direct' })
    expect(mockCreate.mock.calls[2][0]).not.toHaveProperty('temperature')
  })

  it('模型 ID 点查、按型号匹配和临时模型复用各自客户端', async () => {
    vi.clearAllMocks()
    constructorCalls.length = 0
    const initialized = await ai.init({
      llm: {
        apiKey: 'fixture',
        models: [
          { id: 'fixed', model: 'provider-alias', baseUrl: 'https://fixed.example.test/v1' },
        ],
      },
    })
    expect(initialized.success).toBe(true)
    const registered = await ai.llm.models.register({ id: 'provider-alias', model: 'registered-model', baseUrl: 'https://stored.example.test/v1' })
    expect(registered.success).toBe(true)
    const query = vi.spyOn(reldb.sql, 'query')
    const get = vi.spyOn(reldb.sql, 'get')
    mockCreate.mockResolvedValue(makeSDKChatCompletion('ok'))
    try {
      const messages = [
        { role: 'user' as const, content: 'request' },
      ]
      const results = await Promise.all([
        ai.llm.chat({ messages, model: 'provider-alias' }),
        ai.llm.chat({ messages, model: 'fixed' }),
        ai.llm.chat({
          messages,
          tempModel: { model: 'temporary-model', baseUrl: 'https://temp.example.test/v1' },
        }),
      ])
      expect(results.every(result => result.success)).toBe(true)
      expect(get.mock.calls.filter(([sql]) => sql.includes('hai_ai_llm_models'))).toHaveLength(1)
      expect(query.mock.calls.filter(([sql]) => sql.includes('hai_ai_llm_models'))).toHaveLength(0)
      expect(mockCreate.mock.calls.map(([body]) => body.model).sort()).toEqual(['provider-alias', 'registered-model', 'temporary-model'])
      const byName = await ai.llm.chat({ messages, model: 'registered-model' })
      expect(byName.success).toBe(true)
      expect(query.mock.calls.filter(([sql]) => sql.includes('hai_ai_llm_models'))).toHaveLength(1)
      expect(constructorCalls).toHaveLength(3)
    }
    finally {
      query.mockRestore()
      get.mockRestore()
    }
  })

  it('模型目录读取故障时停止请求并保留失败类型', async () => {
    vi.clearAllMocks()
    const initialized = await ai.init({
      llm: {
        apiKey: 'fixture',
        scenarios: { chat: 'registered' },
      },
    })
    expect(initialized.success).toBe(true)
    const request = {
      messages: [
        { role: 'user' as const, content: 'request' },
      ],
    }
    const failure = core.err(HaiAIError.STORE_FAILED, 'database unavailable')
    const readSql = reldb.sql.get
    const querySql = reldb.sql.query
    const get = vi.spyOn(reldb.sql, 'get').mockImplementation((sql, params) => sql.includes('hai_ai_llm_models') && Array.isArray(params) && params.includes('registered')
      ? Promise.resolve(failure)
      : readSql(sql, params))
    const query = vi.spyOn(reldb.sql, 'query').mockImplementation((sql, params) => sql.includes('hai_ai_llm_models')
      ? Promise.resolve(failure)
      : querySql(sql, params))
    try {
      const result = await ai.llm.chat(request)
      expect(result).toMatchObject({
        success: false,
        error: { code: HaiAIError.RESOURCE_OPERATION_FAILED.code },
      })
      const stream = ai.llm.chatStream({ ...request, model: 'provider-name' })
      await expect(stream[Symbol.asyncIterator]().next()).rejects.toThrow()
      expect(mockCreate).not.toHaveBeenCalled()
      expect(mockResponsesCreate).not.toHaveBeenCalled()
    }
    finally {
      get.mockRestore()
      query.mockRestore()
    }
  })
})
