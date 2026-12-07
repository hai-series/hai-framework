/**
 * Anthropic Messages API Provider 测试（issue #4）
 *
 * 通过 mock 全局 fetch 验证请求体转换、响应映射、AbortSignal 透传与流式 SSE 解析，
 * 不依赖真实 Anthropic 端点。
 */

import type { AIConfig } from '../src/ai-config.js'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIConfigSchema } from '../src/ai-config.js'
import { HaiAIError } from '../src/ai-types.js'
import { ai } from '../src/index.js'
import { createAnthropicProvider } from '../src/llm/providers/ai-llm-provider-anthropic.js'

function makeConfig(): AIConfig {
  return AIConfigSchema.parse({
    llm: {
      protocol: 'anthropic',
      apiKey: 'sk-ant-test',
      model: 'claude-3-5-sonnet-latest',
      baseUrl: 'https://api.anthropic.com',
    },
  })
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    statusText: 'OK',
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response
}

describe('anthropic provider chat', () => {
  const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })

  afterEach(() => vi.unstubAllEnvs())

  it('标准全局环境变量用于 Anthropic 默认协议，混合模型不继承 OpenAI 端点', async () => {
    vi.stubEnv('HAI_AI_LLM_APIKEY', 'test-anthropic-key')
    vi.stubEnv('HAI_AI_LLM_BASEURL', 'https://anthropic-proxy.example///')
    fetchMock.mockImplementation(async () => jsonResponse({
      id: 'msg_env',
      model: 'claude-test',
      content: [],
      usage: { input_tokens: 0, output_tokens: 0 },
    }))
    const config = AIConfigSchema.parse({
      llm: { protocol: 'anthropic', model: 'claude-test' },
    })
    const result = await createAnthropicProvider({ config }).chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })
    expect(result.success).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe('https://anthropic-proxy.example/v1/messages')
    expect(((fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>)['x-api-key']).toBe('test-anthropic-key')

    config.llm.protocol = 'chat'
    config.llm.baseUrl = 'https://openai.example'
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://anthropic-vendor.example')
    await createAnthropicProvider({ config }).chat({
      model: 'claude-test',
      messages: [
        { role: 'user', content: 'test' },
      ],
    })
    expect(fetchMock.mock.calls[1][0]).toBe('https://anthropic-vendor.example/v1/messages')

    config.llm.protocol = 'anthropic'
    config.llm.baseUrl = undefined
    vi.stubEnv('HAI_AI_LLM_BASEURL', '   ')
    await createAnthropicProvider({ config }).chat({
      messages: [
        { role: 'user', content: 'test' },
      ],
    })
    expect(fetchMock.mock.calls[2][0]).toBe('https://anthropic-vendor.example/v1/messages')
  })

  it('转换 system + messages 并映射文本响应与用量', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      id: 'msg_1',
      model: 'claude-3-5-sonnet-latest',
      content: [
        { type: 'text', text: '你好！' },
      ],
      stop_reason: 'end_turn',
      usage: { input_tokens: 12, output_tokens: 4 },
    }))

    const provider = createAnthropicProvider({
      config: makeConfig(),
    })
    const result = await provider.chat({
      messages: [
        { role: 'system', content: '你是助手' },
        { role: 'user', content: '你好' },
      ],
    })

    expect(result.success).toBe(true)
    if (!result.success)
      return
    expect(result.data.choices[0].message.content).toBe('你好！')
    expect(result.data.usage).toEqual({ prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 })

    // 校验请求 URL / headers / body
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('sk-ant-test')
    expect((init.headers as Record<string, string>)['anthropic-version']).toBe('2023-06-01')
    const body = JSON.parse(init.body as string)
    expect(body.system).toBe('你是助手')
    expect(body.messages).toEqual([
      { role: 'user', content: '你好' },
    ])
  })

  it('映射 tool_use 块为 tool_calls，finish_reason 为 tool_calls', async () => {
    fetchMock.mockResolvedValue(jsonResponse({
      id: 'msg_2',
      model: 'claude-3-5-sonnet-latest',
      content: [
        {
          type: 'tool_use',
          id: 'tu_1',
          name: 'getWeather',
          input: { city: '北京' },
        },
      ],
      stop_reason: 'tool_use',
      usage: { input_tokens: 20, output_tokens: 8 },
    }))

    const provider = createAnthropicProvider({
      config: makeConfig(),
    })
    const result = await provider.chat({
      messages: [
        { role: 'user', content: '天气' },
      ],
    })
    expect(result.success).toBe(true)
    if (!result.success)
      return
    expect(result.data.choices[0].finish_reason).toBe('tool_calls')
    expect(result.data.choices[0].message.tool_calls).toEqual([
      {
        id: 'tu_1',
        type: 'function',
        function: {
          name: 'getWeather',
          arguments: JSON.stringify({ city: '北京' }),
        },
      },
    ])
  })

  it('透传 AbortSignal（外部已 abort 时请求被取消）', async () => {
    fetchMock.mockImplementation((_url, init) => {
      const signal = (init as RequestInit).signal
      return new Promise((_resolve, reject) => {
        if (signal?.aborted) {
          const e = new Error('aborted')
          e.name = 'AbortError'
          reject(e)
          return
        }
        signal?.addEventListener('abort', () => {
          const e = new Error('aborted')
          e.name = 'AbortError'
          reject(e)
        })
      })
    })

    const provider = createAnthropicProvider({
      config: makeConfig(),
    })
    const controller = new AbortController()
    controller.abort()
    const result = await provider.chat({
      messages: [
        { role: 'user', content: 'x' },
      ],
      signal: controller.signal,
    })
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiAIError.TIMEOUT.code)
  })

  it('非 2xx 状态映射为对应错误码', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'rate limited' }, false, 429))
    const provider = createAnthropicProvider({
      config: makeConfig(),
    })
    const result = await provider.chat({
      messages: [
        { role: 'user', content: 'x' },
      ],
    })
    expect(result.success).toBe(false)
  })
})

describe('anthropic provider chatStream', () => {
  const fetchMock = vi.fn<(...args: unknown[]) => Promise<Response>>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
  })

  it('常规与流式请求都拒绝 Anthropic 端点重定向', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    const initialized = await ai.init(makeConfig())
    expect(initialized.success).toBe(true)
    try {
      const request = {
        messages: [
          { role: 'user' as const, content: 'request' },
        ],
      }
      const result = await ai.llm.chat(request)
      expect(result).toMatchObject({
        success: false,
        error: { code: HaiAIError.INTERNAL_ERROR.code },
      })
      await expect(ai.stream.collect(ai.llm.chatStream(request))).rejects.toThrow()
      expect(fetchMock.mock.calls).toHaveLength(2)
      for (const [, options] of fetchMock.mock.calls)
        expect(options).toMatchObject({ redirect: 'error' })
    }
    finally {
      await ai.close()
    }
  })

  it('解析 SSE 文本增量事件', async () => {
    const sse = `${[
      'event: content_block_delta',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"你"}}',
      '',
      'event: content_block_delta',
      'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"好"}}',
      '',
      'data: {"type":"message_stop"}',
      '',
    ].join('\n')}\n`

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(sse))
        controller.close()
      },
    })
    fetchMock.mockResolvedValue({ ok: true, status: 200, body: stream } as unknown as Response)

    const provider = createAnthropicProvider({
      config: makeConfig(),
    })
    const chunks: string[] = []
    for await (const chunk of provider.chatStream({
      messages: [
        { role: 'user', content: '你好' },
      ],
    })) {
      const delta = chunk.choices[0]?.delta?.content
      if (delta)
        chunks.push(delta)
    }
    expect(chunks.join('')).toBe('你好')
  })

  it('通过公开流保留工具调用、截断原因和累计用量', async () => {
    const events = [
      {
        type: 'message_start',
        message: {
          id: 'msg-fixture',
          model: 'claude-fixture',
          usage: { input_tokens: 9, output_tokens: 1 },
        },
      },
      {
        type: 'content_block_start',
        index: 0,
        content_block: {
          type: 'tool_use',
          id: 'tool-fixture',
          name: 'lookup',
          input: {},
        },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '{"item":' },
      },
      {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '"agenda"}' },
      },
      { type: 'content_block_stop', index: 0 },
      {
        type: 'message_delta',
        delta: { stop_reason: 'max_tokens' },
        usage: { output_tokens: 5 },
      },
      { type: 'message_stop' },
    ]
    fetchMock.mockResolvedValue(new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')))
    try {
      const initialized = await ai.init(makeConfig())
      expect(initialized.success).toBe(true)
      const collected = await ai.stream.collect(ai.llm.chatStream({
        messages: [
          { role: 'user', content: 'Find the agenda' },
        ],
        objectId: 'fixture-subject',
      }))
      expect(collected).toMatchObject({
        finishReason: 'length',
        toolCalls: [
          {
            id: 'tool-fixture',
            function: { name: 'lookup', arguments: '{"item":"agenda"}' },
          },
        ],
      })
      const history = await ai.llm.getHistory({ objectId: 'fixture-subject' })
      expect(history.success).toBe(true)
      if (history.success) {
        expect(history.data[0]).toMatchObject({
          request: { model: 'claude-fixture' },
          response: {
            usage: { prompt_tokens: 9, completion_tokens: 5, total_tokens: 14 },
          },
        })
      }
    }
    finally {
      await ai.close()
    }
  })
})
