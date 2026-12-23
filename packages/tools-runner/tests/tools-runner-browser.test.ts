import type { HaiResult } from '@h-ai/core'
import type { RunnerOwner } from '@h-ai/runner'
import type { BrowserSessionAction, BrowserSessionDriver, BrowserSessionOptions, BrowserSessionTools } from '../src/index.js'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner as frameworkRunner } from '@h-ai/runner'
import { HaiToolsError, tools } from '@h-ai/tools'
import { afterEach, expect, it, vi } from 'vitest'
import { toolsRunner } from '../src/index.js'

const scope = { tenantId: 'test', userId: 'alice' }
const sessionId = 'session'
const owner = { nodeId: 'worker', generation: 'current' }
const origin = 'https://example.com'
const context = { scope, sessionId }
const sessions: BrowserSessionTools[] = []

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(result.error.code)
  return result.data
}

function fixture(overrides: Partial<BrowserSessionOptions> = {}) {
  let address = origin
  const perform = vi.fn<BrowserSessionDriver['perform']>(async (action: BrowserSessionAction) => {
    if (action.type === 'navigate')
      address = action.url
    if (action.type === 'inspect') {
      return {
        elements: [
          { ref: 'field-1', role: 'textbox' },
        ],
      }
    }
    if (action.type === 'download' || action.type === 'screenshot') {
      return {
        data: new Uint8Array([1, 2, 3]),
        mediaType: 'image/png',
      }
    }
  })
  const close = vi.fn(async () => {})
  const open = vi.fn(async () => ({
    url: () => address,
    perform,
    close,
  }))
  const publish = vi.fn(async () => core.ok({
    id: 'files/artifact-1',
    kind: 'image',
    mediaType: 'image/png',
    title: 'private-title',
    version: 1,
  }))
  const authorize = vi.fn(() => true)
  const options = {
    ...context,
    owner,
    allowedOrigins: [origin],
    deadline: Date.now() + 60_000,
    maxFileBytes: 8,
    open,
    publish,
    authorize,
    ...overrides,
  }
  const session = value(toolsRunner.createBrowserSessionTools(options))
  sessions.push(session)
  let id = 0
  function registry(node: RunnerOwner = owner) {
    const registry = tools.createRegistry()
    const execution = {
      id: String(++id),
      executionToken: 'token',
      scope,
      owner: node,
      signal: new AbortController().signal,
      emit: async () => core.ok(undefined),
      start: async () => core.err(HaiToolsError.NOT_FOUND, 'Unused'),
    }
    value(registry.registerMany(session.createTools({ ...context, execution }).tools))
    return registry
  }
  return {
    options,
    session,
    registry,
    perform,
    publish,
    open,
    close,
    authorize,
    redirect: (url: string) => {
      address = url
    },
  }
}

afterEach(async () => {
  for (const session of sessions.splice(0))
    await session.close()
  vi.useRealTimers()
})

it('拒绝无效的源、过期授权和文件限额', () => {
  const { options } = fixture()
  for (const invalid of [
    {
      allowedOrigins: ['https://example.com/path'],
    },
    {
      allowedOrigins: ['https://localhost'],
    },
    { maxFileBytes: 0 },
    { deadline: Date.now() - 1 },
  ]) {
    expect(toolsRunner.createBrowserSessionTools({
      ...options,
      ...invalid,
    })).toMatchObject({
      success: false,
      error: { code: HaiToolsError.VALIDATION_FAILED.code },
    })
  }
})

it('保留同一窗口并只发布文件引用、长度、类型和摘要', async () => {
  const { registry, open, perform, session, publish, close } = fixture()
  expect(session.createTools({ ...context, sessionId: 'other' }).tools).toHaveLength(0)
  expect(session.createTools({
    ...context,
    scope: { ...scope, userId: 'bob' },
  }).tools).toHaveLength(0)
  expect((await registry({ ...owner, generation: 'old' }).execute('browser_session_open', { url: origin })).success).toBe(false)
  expect((await registry().execute('browser_session_open', { url: 'https://other.example.com' })).success).toBe(false)
  value(await registry().execute('browser_session_open', { url: origin }))
  value(await registry().execute('browser_session_navigate', { url: `${origin}/form` }))
  expect(value(await registry().execute('browser_inspect', {}))).toEqual({
    elements: [
      { ref: 'field-1', role: 'textbox' },
    ],
  })
  expect((await registry().execute('browser_type', { ref: 'field-1', value: 'raw' })).success).toBe(false)
  for (const name of ['browser_type', 'browser_select'])
    value(await registry().execute(name, { ref: 'field-1', inputRef: 'input-1' }))
  for (const name of ['browser_click', 'browser_wait'])
    value(await registry().execute(name, { ref: 'field-1' }))
  for (const name of ['browser_screenshot', 'browser_download']) {
    expect(value(await registry().execute(name, name === 'browser_download'
      ? { ref: 'link' }
      : {}))).toEqual({
      key: 'files/artifact-1',
      size: 3,
      mediaType: 'image/png',
      sha256: '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81',
    })
  }
  expect(open).toHaveBeenCalledTimes(1)
  expect(perform).toHaveBeenCalledTimes(8)
  expect(publish).toHaveBeenCalledTimes(2)
  value(await registry().execute('browser_session_close', {}))
  value(await registry().execute('browser_session_close', {}))
  expect(close).toHaveBeenCalledTimes(1)
  expect((await registry().execute('browser_session_open', { url: origin })).success).toBe(false)
})

it('拒绝新的未授权动作、超限数据和越界跳转', async () => {
  for (const mode of ['redirect', 'oversize', 'invalid']) {
    const { registry, perform, redirect, publish, close, authorize } = fixture({ maxFileBytes: 2 })
    value(await registry().execute('browser_session_open', { url: origin }))
    authorize.mockReturnValueOnce(false)
    expect((await registry().execute('browser_click', { ref: 'next' })).success).toBe(false)
    expect(perform).not.toHaveBeenCalled()
    if (mode === 'redirect')
      perform.mockImplementationOnce(async () => redirect('https://other.example.com'))
    if (mode === 'invalid') {
      perform.mockResolvedValueOnce({
        elements: [
          { role: 'textbox', ref: 'raw value' },
        ],
      })
    }
    expect((await registry().execute(mode === 'oversize'
      ? 'browser_screenshot'
      : 'browser_inspect', {})).success).toBe(false)
    expect(close).toHaveBeenCalledTimes(1)
    expect(publish).not.toHaveBeenCalled()
  }
})

it('宿主取消或到期后释放窗口，包括迟到的创建结果', async () => {
  const controller = new AbortController()
  const pending = Promise.withResolvers<BrowserSessionDriver>()
  const open = vi.fn(() => pending.promise)
  const { registry, close, session } = fixture({ signal: controller.signal, open })
  const started = registry().execute('browser_session_open', { url: origin })
  await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1))
  controller.abort()
  pending.resolve({
    url: () => origin,
    perform: vi.fn(),
    close,
  })
  expect((await started).success).toBe(false)
  value(await session.close())
  expect(close).toHaveBeenCalledTimes(1)
  vi.useFakeTimers()
  const timed = fixture({ deadline: Date.now() + 500 })
  value(await timed.registry().execute('browser_session_open', { url: origin }))
  await vi.advanceTimersByTimeAsync(500)
  expect(timed.close).toHaveBeenCalledTimes(1)
  expect((await timed.registry().execute('browser_inspect', {})).success).toBe(false)
})

it('通过 Runner 找回原动作，断线或丢失回执时不能重放点击', async () => {
  const runner = frameworkRunner.create()
  value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
  try {
    value(await runner.init({ nodeId: 'browser', pollMs: 10 }))
    const [node] = value(await runner.nodes())
    const { session, perform, close } = fixture({ owner: node })
    const service = value(toolsRunner.createService({
      id: 'browser-test',
      runner,
      enabled: {
        groups: ['browser_session'],
      },
      authorize: () => true,
      createTools: session.createTools,
    }))
    try {
      value(await service.invoke({
        name: 'browser_session_open',
        input: { url: origin },
        idempotencyKey: 'open',
      }, context))
      const request = {
        name: 'browser_click',
        input: { ref: 'save' },
        idempotencyKey: 'save-1',
      }
      perform.mockRejectedValueOnce(new Error('private details'))
      const first = await service.invoke(request, context)
      expect(first.success).toBe(false)
      expect(JSON.stringify(first)).not.toContain('private details')
      expect(value(await service.find('save-1', context))?.receipt.key).toBe('save-1')
      expect((await service.invoke(request, context)).success).toBe(false)
      expect((await service.invoke({
        ...request,
        input: { ref: 'other' },
      }, context)).success).toBe(false)
      expect(perform).toHaveBeenCalledTimes(1)
      expect(close).toHaveBeenCalledTimes(1)
    }
    finally {
      service.close()
    }
  }
  finally {
    await runner.close()
    await reldb.close()
  }
})
