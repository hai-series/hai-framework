import { expect, it, vi } from 'vitest'
import { ai, LLMConfigSchema } from '../src/index.js'

it('protocol 为全局、注册模型和请求临时覆盖选择协议', () => {
  const config = LLMConfigSchema.parse({
    apiKey: 'fixture-key',
    protocol: 'responses',
    models: [
      { id: 'claude', model: 'claude-test', protocol: 'anthropic' },
    ],
  })
  expect(ai.resolveModelApi(config)).toBe('responses')
  expect(ai.resolveModelApi(config, 'claude')).toBe('anthropic')
  expect(ai.resolveModelApi(config, 'claude', 'chat')).toBe('chat')
  const resolved = ai.resolveModelEntry(config, 'chat', 'claude')
  expect(resolved.success).toBe(true)
  if (resolved.success)
    expect(resolved.data).toMatchObject({ protocol: 'anthropic' })
})

it('iD 优先于同名供应商模型，聊天场景为缺省请求选择协议', () => {
  const config = LLMConfigSchema.parse({
    apiKey: 'fixture-key',
    models: [
      { id: 'different-id', model: 'selected', protocol: 'responses' },
      { id: 'selected', model: 'claude-test', protocol: 'anthropic' },
    ],
    scenarios: { chat: 'selected' },
  })
  expect(ai.resolveModelApi(config)).toBe('anthropic')
  expect(ai.resolveModelApi(config, 'selected')).toBe('anthropic')
  const result = ai.resolveModelEntry(config, 'chat', 'selected')
  expect(result.success).toBe(true)
  if (result.success)
    expect(result.data.model).toBe('claude-test')
})

it('缺省聊天走场景协议，临时模型不继承显式条目的协议，也不发送持久化选项', async () => {
  const requests: Array<{ path: string, body: unknown }> = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const path = new URL(request.url).pathname
    requests.push({ path, body: await request.json() })
    if (path === '/v1/messages') {
      return Response.json({
        id: 'message-1',
        model: 'claude-test',
        content: [
          { type: 'text', text: 'Claude summary' },
        ],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 5 },
      })
    }
    return Response.json({
      id: 'completion-1',
      model: 'temporary-model',
      choices: [
        {
          index: 0,
          message: { content: 'Temporary answer' },
          finish_reason: 'stop',
        },
      ],
    })
  })
  try {
    const initialized = await ai.init({
      llm: {
        apiKey: 'fixture-key',
        baseUrl: 'https://chat.example.test/v1',
        models: [
          {
            id: 'selected',
            model: 'claude-test',
            protocol: 'anthropic',
            baseUrl: 'https://claude.example.test',
          },
        ],
        scenarios: { chat: 'selected', summary: 'selected' },
      },
    })
    expect(initialized.success).toBe(true)
    const messages = [
      { role: 'user' as const, content: 'Summarize the agenda' },
    ]
    const result = await ai.llm.chat({ messages })
    const summary = await ai.summary.generate(messages)
    const models = await ai.llm.listModels()
    const temporary = await ai.llm.chat({
      model: 'selected',
      tempModel: { model: 'temporary-model' },
      messages,
      enablePersist: false,
    })
    expect(result.success).toBe(true)
    expect(summary).toMatchObject({ success: true, data: 'Claude summary' })
    expect(models).toMatchObject({
      success: true,
      data: ['claude-test'],
    })
    expect(temporary.success).toBe(true)
    expect(requests.map(request => request.path)).toEqual(['/v1/messages', '/v1/messages', '/v1/chat/completions'])
    expect(requests[2]?.body).toMatchObject({ model: 'temporary-model' })
    expect(requests[2]?.body).not.toHaveProperty('enablePersist')
  }
  finally {
    await ai.close()
    vi.unstubAllGlobals()
  }
})
