/**
 * serv feature audio — 统一语音 WebSocket 接入测试
 *
 * 验证「统一 WebSocket 消息 → ai.audio 调用 → 统一 WebSocket 返回」的服务层桥接：
 * - 流式 / 非流式识别、语音合成的消息往返
 * - 鉴权失败、超大消息等边界
 * - createApp 与 Node adapter 的真实 WebSocket 消息往返
 */

import type { AudioOperations } from '@h-ai/ai'

import type { HaiResult } from '@h-ai/core'
import type { IssueTicketOptions, User } from '@h-ai/iam'
import type { Hono } from 'hono'
import type { UpgradeWebSocket, WSContext } from 'hono/ws'
import type { AudioWsDeps } from '../src/features/serv-feature-audio.js'
import type { ServContext } from '../src/serv-context.js'
import { once } from 'node:events'
import { apiContract } from '@h-ai/api-contract'
import { cache } from '@h-ai/cache'
import { core, HaiCommonError } from '@h-ai/core'
import { crypto } from '@h-ai/crypto'
import { describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { registerAudioWsRoute } from '../src/features/serv-feature-audio.js'
import { audioWsServers } from '../src/serv-app.js'
import { ServConfigSchema } from '../src/serv-config.js'
import { serv } from '../src/serv-main.js'

/** 构造可控的 ai.audio mock */
function createAudioMock(): AudioOperations {
  return {
    transcribe: async () => core.ok({ text: '完整识别结果' }),
    async* transcribeStream() {
      yield { type: 'speech_started' }
      yield { type: 'transcript', text: '临时', final: false }
      yield { type: 'transcript', text: '最终', final: true }
      yield { type: 'speech_stopped' }
    },
    synthesize: async () => core.ok({
      data: new Uint8Array([1]),
      format: 'pcm16',
    }),
    async* synthesizeStream(request) {
      const segments = Symbol.asyncIterator in request.text
        ? request.text
        : single(request.text)
      for await (const segment of segments) {
        yield {
          type: 'segment_started',
          segmentId: segment.id,
          text: segment.text,
          format: 'pcm16',
          sampleRate: 24000,
          channels: 1,
        }
        yield {
          type: 'audio',
          segmentId: segment.id,
          data: new Uint8Array([1, 2]),
        }
        yield {
          type: 'audio',
          segmentId: segment.id,
          data: new Uint8Array([3, 4]),
        }
        yield { type: 'segment_done', segmentId: segment.id }
      }
    },
    getCapabilities: async () => core.ok({
      synthesize: { supported: true, incrementalTextInput: false, streamingAudioOutput: true },
    }),
  }
}

async function* single<T>(value: T): AsyncIterable<T> {
  yield value
}

const TEST_SESSION = {
  userId: 'user-1',
  roles: ['user'],
  permissions: ['ai:audio'],
}
type AudioWsTestDeps = Omit<AudioWsDeps, 'verifyTicket'> & Pick<Partial<AudioWsDeps>, 'verifyTicket'>

/** 取出 registerAudioWsRoute 注册的连接处理器 */
function captureHandlers(deps: AudioWsTestDeps, ticket = 'ticket-1'): WsHandlers {
  let factory: ((c: unknown) => WsHandlers) | undefined
  const app = {
    get: (_path: string, _handler: unknown) => {},
  } as unknown as Hono
  const upgradeWebSocket = ((f: (c: unknown) => WsHandlers) => {
    factory = f
    return () => {}
  }) as unknown as UpgradeWebSocket
  registerAudioWsRoute(app, '/api/v1/ai/audio', upgradeWebSocket, {
    ...deps,
    verifyTicket: deps.verifyTicket ?? (async () => core.ok({ session: TEST_SESSION })),
  })
  const honoContext = {
    req: {
      query: (name: string) => name === 'ticket'
        ? ticket
        : undefined,
      header: () => undefined,
    },
  }
  return factory!(honoContext)
}

interface WsHandlers {
  onOpen: (evt: unknown, ws: WSContext) => void
  onMessage: (evt: { data: unknown }, ws: WSContext) => void
  onClose: () => void
  onError: () => void
}

function createWsMock(): WSContext & { readonly messages: unknown[] } {
  const messages: unknown[] = []
  return {
    messages,
    send: (data: unknown) => { messages.push(data) },
    close: vi.fn(),
  } as unknown as WSContext & { readonly messages: unknown[] }
}

/** 等待微任务队列清空，让后台异步管线完成 */
async function flush(): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, 20))
}

function parseJsonMessages(ws: { messages: unknown[] }): Array<Record<string, unknown>> {
  return ws.messages.filter((m): m is string => typeof m === 'string').map(m => JSON.parse(m) as Record<string, unknown>)
}

describe('serv feature audio', () => {
  it('主动关闭存活语音连接，并让重复关闭复用同一结果', async () => {
    const contract = apiContract.create({})
    const app = serv.createApp({
      contract,
      procedures: serv.implement(contract).context<ServContext>().build(),
      audio: {
        ai: {
          audio: createAudioMock(),
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
      },
      http: { openapi: false, docs: false },
    })
    const handle = serv.listen(app, { port: 0 })
    let socket: WebSocket | undefined
    try {
      if (!handle.server.listening)
        await once(handle.server, 'listening')
      const address = handle.server.address()
      if (!address || typeof address === 'string')
        throw new Error('Missing test server address')
      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/ai/audio?ticket=test-ticket`)
      await once(socket, 'open')
      const disconnected = once(socket, 'close')
      const first = handle.close()
      expect(handle.close()).toBe(first)
      await first
      expect((await disconnected)[0]).toBe(1001)
      expect(audioWsServers.get(app)?.server.clients.size).toBe(0)
    }
    finally {
      socket?.terminate()
      await handle.close()
    }
  })

  it.each([
    [undefined, 1024 * 1024],
    [32 * 1024, 32 * 1024],
  ])('底层 WebSocket 接收器使用有效的 %s 字节配置', (maxMessageBytes, expected) => {
    const app = serv.createApp({
      contract: {},
      procedures: {},
      audio: {
        ai: {
          audio: createAudioMock(),
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
        maxMessageBytes,
      },
    })
    expect(audioWsServers.get(app)?.server.options.maxPayload).toBe(expected)
  })

  it.each([0, 1.5, 2 ** 31])('拒绝不受 WebSocket 接收器支持的字节配置 %s', (maxMessageBytes) => {
    expect(() => serv.createApp({
      contract: {},
      procedures: {},
      audio: {
        ai: {
          audio: createAudioMock(),
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
        maxMessageBytes,
      },
    })).toThrow(RangeError)
  })

  it('停机等待断连后才完成的语音授权及异步占用释放', async () => {
    const authorizationStarted = Promise.withResolvers<void>()
    const finishAuthorization = Promise.withResolvers<void>()
    const finishRelease = Promise.withResolvers<void>()
    const onSessionEnd = vi.fn(() => finishRelease.promise)
    const transcribeStream = vi.fn(createAudioMock().transcribeStream)
    const app = serv.createApp({
      contract: {},
      procedures: {},
      audio: {
        ai: {
          audio: {
            ...createAudioMock(),
            transcribeStream,
          },
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
        authorize: async () => {
          authorizationStarted.resolve()
          await finishAuthorization.promise
          return core.ok({ operation: 'transcribe' })
        },
        onSessionEnd,
      },
    })
    const handle = serv.listen(app, { port: 0 })
    let socket: WebSocket | undefined
    try {
      if (!handle.server.listening)
        await once(handle.server, 'listening')
      socket = new WebSocket(`ws://${handle.address.host}:${handle.address.port}/api/v1/ai/audio?ticket=test-ticket`)
      await once(socket, 'open')
      socket.send(JSON.stringify({ type: 'start', operation: 'transcribe', stream: true }))
      await authorizationStarted.promise

      const disconnected = once(socket, 'close')
      const closed = vi.fn()
      const closing = handle.close().then(closed)
      void closing.catch(() => {})
      await disconnected
      await vi.waitFor(() => expect(audioWsServers.get(app)?.server.clients.size).toBe(0))
      finishAuthorization.resolve()
      await vi.waitFor(() => expect(onSessionEnd).toHaveBeenCalledOnce())
      expect(closed).not.toHaveBeenCalled()
      expect(onSessionEnd).toHaveBeenCalledWith(TEST_SESSION, { operation: 'transcribe' })
      expect(transcribeStream).not.toHaveBeenCalled()

      finishRelease.resolve()
      await closing
      expect(closed).toHaveBeenCalledOnce()
      expect(onSessionEnd).toHaveBeenCalledOnce()
    }
    finally {
      finishAuthorization.resolve()
      finishRelease.resolve()
      socket?.terminate()
      await handle.close().catch(() => {})
    }
  })

  it.each(['result', 'throw'] as const)('真实 WebSocket 的 %s 失败不泄露上游实现信息', async (mode) => {
    const audio = createAudioMock()
    audio.transcribe = async () => {
      if (mode === 'throw')
        throw new Error('SELECT private_column; postgres://private-user:private-pass@internal-db/private-schema')
      return core.err({ code: 'provider:internal', httpStatus: 500 }, 'SELECT private_column; private-schema; credential=private-key')
    }
    const contract = apiContract.create({})
    const app = serv.createApp({
      contract,
      procedures: serv.implement(contract).context<ServContext>().build(),
      audio: {
        ai: { audio },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
      },
      http: { openapi: false, docs: false },
    })
    const handle = serv.listen(app, { host: '127.0.0.1', port: 0 })
    let socket: WebSocket | undefined
    try {
      if (!handle.server.listening)
        await once(handle.server, 'listening')
      const address = handle.server.address()
      if (!address || typeof address === 'string')
        throw new Error('Missing test server address')
      socket = new WebSocket(`ws://127.0.0.1:${address.port}/api/v1/ai/audio?ticket=test-ticket`)
      const received: string[] = []
      socket.on('message', (data, binary) => {
        if (!binary)
          received.push(data.toString())
      })
      await once(socket, 'open')
      const closed = once(socket, 'close')
      socket.send(JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: false,
        format: 'wav',
      }))
      socket.send(new Uint8Array([1, 2, 3]))
      socket.send(JSON.stringify({ type: 'done' }))
      await closed
      expect(received).toHaveLength(1)
      expect(JSON.parse(received[0]!)).toMatchObject({
        type: 'error',
        message: expect.stringContaining('traceId:'),
      })
      expect(received[0]).not.toContain('private')
      expect(received[0]).not.toContain('SELECT')
      expect(received[0]).not.toContain('postgres')
    }
    finally {
      socket?.terminate()
      await handle.close()
    }
  })

  it.each(['/front/api/v2/ai/audio', '/voice/orders'] as const)('node adapter 在 HTTP 加密启用时通过 %s 升级并转写', async (path) => {
    const contract = apiContract.create({})
    const procedures = serv.implement(contract).context<ServContext>().build()
    const config = ServConfigSchema.parse({
      http: { apiPrefix: '/front/api/v2' },
      audio: path === '/voice/orders'
        ? { path }
        : {},
    })
    expect(config.audio).toEqual({ path })
    expect((await crypto.init()).success).toBe(true)
    const key = crypto.asymmetric.generateKeyPair()
    if (!key.success)
      throw new Error(key.error.message)
    const app = serv.createApp({
      contract,
      procedures,
      audio: {
        path: config.audio ? config.audio.path : undefined,
        ai: {
          audio: createAudioMock(),
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
      },
      http: config.http,
      transport: {
        crypto,
        serverKeyRing: {
          activeKeyId: 'audio-test',
          keys: { 'audio-test': key.data },
        },
        keyStore: crypto.transport.createKeyStore({ cache }),
      },
    })
    expect((await app.request(path)).status).toBe(400)
    const handle = serv.listen(app, { port: 0 })
    if (!handle.server.listening)
      await once(handle.server, 'listening')
    const address = handle.server.address()
    if (!address || typeof address === 'string')
      throw new Error('The test HTTP server did not expose a TCP address')
    const socket = new WebSocket(`ws://127.0.0.1:${address.port}${path}?ticket=test-ticket`)
    try {
      await once(socket, 'open')
      const messages: Array<Record<string, unknown>> = []
      const completed = new Promise<void>((resolve, reject) => {
        socket.on('error', reject)
        socket.on('message', (data, isBinary) => {
          if (isBinary)
            return
          const message = JSON.parse(data.toString()) as Record<string, unknown>
          messages.push(message)
          if (message.type === 'end')
            resolve()
        })
      })
      socket.send(JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: false,
        format: 'wav',
      }))
      socket.send(new Uint8Array([1, 2, 3]))
      socket.send(JSON.stringify({ type: 'done' }))
      await completed
      expect(messages).toEqual([
        { type: 'transcript', text: '完整识别结果', final: true },
        { type: 'end' },
      ])
    }
    finally {
      socket.terminate()
      await handle.close()
      await crypto.close()
    }
  })

  it('签发前检查语音权限，消费票据时按当前账号和权限重新授权', async () => {
    const account: User = {
      id: TEST_SESSION.userId,
      username: 'auditor',
      accountStatus: 'active',
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    let granted = true
    let pending: IssueTicketOptions | undefined
    const audio = serv.createIamAudio({
      ai: {
        audio: createAudioMock(),
      },
      config: { path: '/voice/orders' },
      permission: 'ai:audio',
      iam: {
        user: {
          getUser: async () => core.ok(account),
        },
        authz: {
          getUserAuthorization: async () => core.ok({
            roles: TEST_SESSION.roles,
            permissions: granted
              ? TEST_SESSION.permissions
              : [],
          }),
        },
        ticket: {
          async issue(options) {
            pending = options
            return core.ok({ ticket: 'report-audio-test-ticket', expiresAt: Date.now() + 30_000 })
          },
          async consume(ticket, options) {
            if (!pending || ticket !== 'report-audio-test-ticket' || options?.purpose !== pending.purpose)
              return core.err(HaiCommonError.UNAUTHORIZED)
            const { subjectId, purpose, grant } = pending
            pending = undefined
            return core.ok({ subjectId, purpose, grant: grant ?? {} })
          },
        },
      },
    })
    if (!audio.config)
      throw new Error('Expected audio to be configured')
    const { verifyTicket } = audio.config
    const issueTicket = apiContract.extensions.ai.audio.issueTicket
    const app = serv.createApp({
      contract: {
        ai: {
          audio: { issueTicket },
        },
      },
      procedures: {
        ai: {
          audio: { issueTicket: audio.issueTicket },
        },
      },
      audio: audio.config,
      createContext: () => ({
        session: {
          ...TEST_SESSION,
          permissions: granted
            ? TEST_SESSION.permissions
            : [],
        },
      }),
    })
    const issue = () => app.request('/api/v1/ai/audio/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'synthesize' }),
    })
    const first = await issue()
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('no-store')
    expect(await first.json()).toMatchObject({
      success: true,
      data: { ticket: 'report-audio-test-ticket' },
    })
    expect(await verifyTicket('report-audio-test-ticket')).toMatchObject({
      success: true,
      data: {
        grant: { operation: 'synthesize' },
      },
    })
    expect(await verifyTicket('report-audio-test-ticket')).toMatchObject({ success: false })

    await issue()
    granted = false
    expect(await verifyTicket('report-audio-test-ticket')).toMatchObject({ success: false })
    expect(await (await issue()).json()).toMatchObject({ success: false })

    granted = true
    await issue()
    account.accountStatus = 'dormant'
    expect(await verifyTicket('report-audio-test-ticket')).toMatchObject({ success: false })
  })

  it('流式识别返回临时与最终文本，并以 end 结束', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: true,
        format: 'pcm16',
        sampleRate: 16000,
      }),
    }, ws)
    await flush()

    const msgs = parseJsonMessages(ws)
    expect(msgs).toEqual([
      { type: 'speech_started' },
      { type: 'transcript', text: '临时', final: false },
      { type: 'transcript', text: '最终', final: true },
      { type: 'speech_stopped' },
      { type: 'end' },
    ])
  })

  it('非流式识别缓冲音频后返回单条最终结果', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: false,
        format: 'wav',
      }),
    }, ws)
    handlers.onMessage({
      data: new Uint8Array([1, 2, 3]),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()

    const msgs = parseJsonMessages(ws)
    expect(msgs).toEqual([
      { type: 'transcript', text: '完整识别结果', final: true },
      { type: 'end' },
    ])
  })

  it('语音合成以二进制帧返回音频并以 end 结束', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize', format: 'pcm16' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'seg-1', text: '你好' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()

    const binaryFrames = ws.messages.filter(m => m instanceof ArrayBuffer)
    expect(binaryFrames.length).toBe(2)
    const jsonMsgs = parseJsonMessages(ws)
    expect(jsonMsgs).toEqual([
      {
        type: 'segment_started',
        segmentId: 'seg-1',
        text: '你好',
        format: 'pcm16',
        sampleRate: 24000,
        channels: 1,
      },
      { type: 'segment_done', segmentId: 'seg-1' },
      { type: 'end' },
    ])
  })

  it('无效或已消费的 ticket 返回错误并关闭', async () => {
    const verifyTicket = async (): Promise<HaiResult<never>> => core.err(HaiCommonError.UNAUTHORIZED, 'invalid')
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      verifyTicket,
    }, 'used-ticket')
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'transcribe', stream: true }),
    }, ws)
    await flush()

    const msgs = parseJsonMessages(ws)
    expect(msgs[0]).toMatchObject({ type: 'error' })
    expect(ws.close).toHaveBeenCalled()
  })

  it('缺失 ticket 时不会调用校验或付费能力', async () => {
    const verifyTicket = vi.fn(async () => core.ok({ session: TEST_SESSION }))
    const transcribeStream = vi.fn(createAudioMock().transcribeStream)
    const audio = {
      ...createAudioMock(),
      transcribeStream,
    }
    const handlers = captureHandlers({
      ai: { audio },
      verifyTicket,
    }, '')
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'transcribe', stream: true }),
    }, ws)
    await flush()

    expect(verifyTicket).not.toHaveBeenCalled()
    expect(transcribeStream).not.toHaveBeenCalled()
    expect(parseJsonMessages(ws)[0]).toMatchObject({ type: 'error', message: 'missing audio ticket' })
  })

  it('超大消息帧返回 AUDIO_INPUT_TOO_LARGE 错误码', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      maxMessageBytes: 4,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'transcribe', stream: true }),
    }, ws)
    handlers.onMessage({
      data: new Uint8Array(16),
    }, ws)
    await flush()

    const msgs = parseJsonMessages(ws)
    expect(msgs.find(m => m.type === 'error')).toMatchObject({ code: 'hai:ai:058' })
  })

  it('鉴权未完成前不调用付费 ASR（串行化 + 鉴权先行，消除竞态）', async () => {
    const transcribe = vi.fn(async () => core.ok({ text: '不该被识别' }))
    const audio = {
      ...createAudioMock(),
      transcribe,
    } as unknown as AudioOperations
    // 鉴权异步失败（下一 tick 才 resolve），模拟快速连发时的竞态窗口
    const verifyTicket = async (): Promise<HaiResult<never>> => {
      await Promise.resolve()
      return core.err(HaiCommonError.UNAUTHORIZED, 'invalid')
    }
    const handlers = captureHandlers({
      ai: { audio },
      verifyTicket,
    }, 'bad-ticket')
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    // 快速连发 start → binary → done，试图在鉴权完成前触发付费 ASR
    handlers.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: false,
        format: 'wav',
      }),
    }, ws)
    handlers.onMessage({
      data: new Uint8Array([1, 2, 3]),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()

    // 付费 ASR 未被调用，且返回鉴权错误
    expect(transcribe).not.toHaveBeenCalled()
    const msgs = parseJsonMessages(ws)
    expect(msgs[0]).toMatchObject({ type: 'error' })
  })

  it('文本累计超过 maxTextBytes 返回 AUDIO_INPUT_TOO_LARGE 并关闭', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      maxTextBytes: 4,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize', format: 'pcm16' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'seg-1', text: '这是一段很长的文本' }),
    }, ws)
    await flush()

    const msgs = parseJsonMessages(ws)
    expect(msgs.find(m => m.type === 'error')).toMatchObject({ code: 'hai:ai:058' })
    expect(ws.close).toHaveBeenCalled()
  })

  it('保存 ticket 对应 Session，并只使用授权后的模型与音色', async () => {
    const synthesizeStream = vi.fn(createAudioMock().synthesizeStream)
    const audio = {
      ...createAudioMock(),
      synthesizeStream,
    }
    const authorize = vi.fn(async () => core.ok({
      operation: 'synthesize' as const,
      model: 'allowed-tts',
      voice: 'ServerVoice',
      format: 'pcm16' as const,
    }))
    const handlers = captureHandlers({
      ai: { audio },
      authorize,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'synthesize',
        model: 'expensive-tts',
        voice: 'ClientVoice',
      }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'seg-1', text: '授权测试' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()

    expect(authorize).toHaveBeenCalledWith(TEST_SESSION, expect.objectContaining({ model: 'expensive-tts', voice: 'ClientVoice' }), undefined)
    expect(synthesizeStream).toHaveBeenCalledWith(expect.objectContaining({ model: 'allowed-tts', voice: 'ServerVoice' }))
  })

  it('未配置 authorize 时忽略客户端 model、voice 与 instruction', async () => {
    const synthesizeStream = vi.fn(createAudioMock().synthesizeStream)
    const audio = {
      ...createAudioMock(),
      synthesizeStream,
    }
    const handlers = captureHandlers({
      ai: { audio },
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'synthesize',
        model: 'expensive-tts',
        voice: 'ClientVoice',
        instruction: 'client rule',
      }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'seg-1', text: '默认授权' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()

    expect(synthesizeStream).toHaveBeenCalledWith(expect.objectContaining({ model: undefined, voice: undefined, instruction: undefined }))
  })

  it('连接结束后调用一次 onSessionEnd 释放并发占用', async () => {
    const onSessionEnd = vi.fn()
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      onSessionEnd,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'seg-1', text: '结束' }),
    }, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'done' }),
    }, ws)
    await flush()
    handlers.onClose()

    expect(onSessionEnd).toHaveBeenCalledOnce()
    expect(onSessionEnd).toHaveBeenCalledWith(TEST_SESSION, expect.objectContaining({ operation: 'synthesize' }))
  })

  it('无效的协议帧（非法 operation）被运行时 Schema 拒绝', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'delete-everything' }),
    }, ws)
    await flush()
    expect(parseJsonMessages(ws)[0]).toMatchObject({ type: 'error', code: 'hai:ai:050' })
  })

  it('识别会话拒绝文本帧、合成会话拒绝音频帧（严格状态机）', async () => {
    const transcribe = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const wsT = createWsMock()
    transcribe.onOpen({}, wsT)
    transcribe.onMessage({
      data: JSON.stringify({
        type: 'start',
        operation: 'transcribe',
        stream: true,
        format: 'pcm16',
        sampleRate: 16000,
      }),
    }, wsT)
    transcribe.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 's', text: 'x' }),
    }, wsT)
    await flush()
    expect(parseJsonMessages(wsT).find(m => m.type === 'error')).toMatchObject({ code: 'hai:ai:050' })

    const synth = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const wsS = createWsMock()
    synth.onOpen({}, wsS)
    synth.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize', format: 'pcm16' }),
    }, wsS)
    synth.onMessage({
      data: new Uint8Array([1, 2, 3]),
    }, wsS)
    await flush()
    expect(parseJsonMessages(wsS).find(m => m.type === 'error')).toMatchObject({ code: 'hai:ai:050' })
  })

  it('重复 segmentId 被状态机拒绝', async () => {
    const dupSeg = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
    })
    const ws2 = createWsMock()
    dupSeg.onOpen({}, ws2)
    dupSeg.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize', format: 'pcm16' }),
    }, ws2)
    dupSeg.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'dup', text: 'x' }),
    }, ws2)
    dupSeg.onMessage({
      data: JSON.stringify({ type: 'text', segmentId: 'dup', text: 'y' }),
    }, ws2)
    await flush()
    expect(parseJsonMessages(ws2).some(m => m.type === 'error' && String(m.message).includes('duplicate segmentId'))).toBe(true)
  })

  it('预鉴权超时：鉴权后未及时 start 即以领域错误关闭', async () => {
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      preAuthTimeoutMs: 5,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    // 不发送 start，等待超过预鉴权超时
    await new Promise(resolve => setTimeout(resolve, 40))
    expect(parseJsonMessages(ws).find(m => m.type === 'error')).toMatchObject({ code: 'hai:ai:057' })
    expect(ws.close).toHaveBeenCalled()
  })

  it('票据 grant 绑定操作与 start 不符时默认授权拒绝', async () => {
    const verifyTicket = async (): Promise<HaiResult<{ session: typeof TEST_SESSION, grant: { operation: 'transcribe' } }>> =>
      core.ok({
        session: TEST_SESSION,
        grant: { operation: 'transcribe' },
      })
    const handlers = captureHandlers({
      ai: {
        audio: createAudioMock(),
      },
      verifyTicket,
    })
    const ws = createWsMock()
    handlers.onOpen({}, ws)
    handlers.onMessage({
      data: JSON.stringify({ type: 'start', operation: 'synthesize', format: 'pcm16' }),
    }, ws)
    await flush()
    expect(parseJsonMessages(ws).find(m => m.type === 'error')).toBeDefined()
  })

  it('createApp 启用 audio 时注册 WebSocket 服务器', () => {
    const contract = apiContract.create({})
    const procedures = serv.implement(contract).context<ServContext>().build()
    const app = serv.createApp({
      contract,
      procedures,
      audio: {
        ai: {
          audio: createAudioMock(),
        },
        verifyTicket: async () => core.ok({ session: TEST_SESSION }),
      },
      http: { openapi: false, docs: false },
    })
    expect(audioWsServers.has(app)).toBe(true)
  })
})
