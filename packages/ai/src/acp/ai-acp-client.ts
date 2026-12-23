import type {
  AnyMessage,
  ContentBlock,
  McpServer,
  SessionNotification,
  Stream,
} from '@agentclientprotocol/sdk'
import type { z } from 'zod'
import type { ACPClientOptions, ACPTransport } from './ai-acp-types.js'
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import process from 'node:process'
import { Readable, Writable } from 'node:stream'
import {
  client,
  methods,
  ndJsonStream,
  PROTOCOL_VERSION,
} from '@agentclientprotocol/sdk'
import { createHttpStream } from '@agentclientprotocol/sdk/experimental/http-client'
import { createWebSocketStream } from '@agentclientprotocol/sdk/experimental/ws-client'
import { WebSocket } from 'ws'
import { ACPConfigSchema } from './ai-acp-config.js'
import { ACPFailure, ACPStartupCleanupFailure } from './ai-acp-errors.js'
import { windowsACPCommand } from './ai-acp-process-windows.js'
import { baseEnvironment, stopProcess } from './ai-acp-process.js'

// SDK 会丢弃已知类型上的扩展字段，通过它保留的字段元数据传递 writeOnly。
// 只保留标记，敏感默认值在协议解码前移除。
const privateFlag = 'hai.ai/writeOnly'
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function preservePrivateFields(params: unknown) {
  if (!record(params) || !record(params.requestedSchema) || !record(params.requestedSchema.properties))
    return
  for (const field of Object.values(params.requestedSchema.properties)) {
    if (!record(field))
      continue
    if (record(field._meta))
      delete field._meta[privateFlag]
    if (field.writeOnly === undefined || field.writeOnly === false)
      continue
    delete field.default
    field._meta = {
      ...(record(field._meta) && field._meta),
      [privateFlag]: field.type === 'string' && field.writeOnly === true,
    }
  }
}

/**
 * 创建实际 ACP 连接，失败和关闭都等待拥有的子进程退出。
 * @param transport - 实际原生传输配置。
 * @param options - 可信回调及初始化信号。
 * @param inputLimits - 超时、消息大小与事件数量限制。
 * @returns 已完成握手的连接；调用方必须关闭。
 * @example
 * ```ts
 * // 模块内部上下文。
 * async function probe(transport: ACPTransport) { const connection = await connectACP(transport); try { return connection.initialized } finally { await connection.close() } }
 * ```
 */
export async function connectACP(
  transport: ACPTransport | { type: 'pipe', stdin: Writable, stdout: Readable, close: () => Promise<void> },
  options: ACPClientOptions = {},
  inputLimits?: z.input<typeof ACPConfigSchema>,
) {
  const limits = ACPConfigSchema.parse(inputLimits ?? {})
  const handlers = options.handlers ?? {}
  const capabilities = options.capabilities ?? {}
  const required: string[] = []
  if (capabilities.fs?.readTextFile)
    required.push(methods.client.fs.readTextFile)
  if (capabilities.fs?.writeTextFile)
    required.push(methods.client.fs.writeTextFile)
  if (capabilities.terminal)
    required.push(...Object.values(methods.client.terminal))
  if (capabilities.elicitation)
    required.push(methods.client.elicitation.create)
  if (required.some(name => !Object.hasOwn(handlers, name))) {
    throw new ACPFailure('invalid')
  }
  if (options.signal?.aborted)
    throw new ACPFailure('cancelled')
  let stop: () => Promise<void> = async () => {}
  let stream: Stream
  if (transport.type === 'stdio') {
    const job = process.platform === 'win32'
      ? windowsACPCommand(transport.command, transport.args ?? [])
      : undefined
    const child = spawn(job ? 'powershell.exe' : transport.command, job?.args ?? transport.args ?? [], {
      cwd: transport.cwd,
      env: {
        ...baseEnvironment(),
        ...transport.env,
        ...job?.env,
      },
      detached: process.platform !== 'win32',
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let childClosed = false
    child.once('close', () => {
      childClosed = true
    })
    child.stderr.resume()
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', () => reject(new ACPFailure('runtime')))
    })
    stop = () => stopProcess(child, { ownedTree: true, closeObserved: childClosed, windowsJob: job?.name })
    // Node 与 DOM 流声明不同；pipe stdout 始终产生 Uint8Array。
    stream = ndJsonStream(
      Writable.toWeb(child.stdin),
      Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>,
      { maxMessageBytes: limits.maxContentBytes },
    )
  }
  else if (transport.type === 'pipe') {
    stop = transport.close
    stream = ndJsonStream(
      Writable.toWeb(transport.stdin),
      Readable.toWeb(transport.stdout) as ReadableStream<Uint8Array>,
      { maxMessageBytes: limits.maxContentBytes },
    )
  }
  else if (transport.type === 'http') {
    stream = createHttpStream(transport.url, {
      headers: transport.headers,
      maxMessageBytes: limits.maxContentBytes,
    })
  }
  else {
    class BoundedWebSocket extends WebSocket {
      constructor(
        url: string,
        protocols?: string | string[],
        options?: { headers?: Record<string, string> },
      ) {
        super(url, protocols, {
          ...options,
          maxPayload: limits.maxContentBytes,
        })
      }
    }
    stream = createWebSocketStream(transport.url, {
      headers: transport.headers,
      WebSocket: BoundedWebSocket,
    })
  }
  const requests = new Set<string | number>()
  const originalWriter = stream.writable.getWriter()
  const guardedStream: Stream = {
    writable: new WritableStream<AnyMessage>({
      async write(message) {
        if (
          'method' in message
          && 'id' in message
          && message.id !== undefined
          && message.id !== null
        ) {
          requests.add(message.id)
        }
        await originalWriter.write(message)
      },
      close: () => originalWriter.close(),
      abort: reason => originalWriter.abort(reason),
    }),
    readable: stream.readable.pipeThrough(
      new TransformStream<AnyMessage, AnyMessage>({
        transform(message, controller) {
          if (
            !('method' in message)
            && 'id' in message
            && message.id !== undefined
            && message.id !== null
          ) {
            requests.delete(message.id)
          }
          if ('method' in message && message.method === methods.client.elicitation.create && 'params' in message)
            preservePrivateFields(message.params)
          controller.enqueue(message)
        },
      }),
    ),
  }
  let closed = false
  let failure: unknown
  let closePromise: Promise<void> | undefined
  const routes = new Map<string, (event: SessionNotification) => void>()
  let opening = 0
  let earlyBytes = 0
  const early: SessionNotification[] = []
  const app = client({ name: 'hai-ai' })
  // 新建响应前的事件按原生 ID 缓冲，确认归属后才交给调用者。
  app.onNotification(methods.client.session.update, ({ params }) => {
    try {
      const route = routes.get(params.sessionId)
      if (route) {
        route(params)
      }
      else if (opening) {
        earlyBytes += Buffer.byteLength(JSON.stringify(params))
        if (early.length >= limits.maxPendingEvents || earlyBytes > limits.maxContentBytes)
          throw new ACPFailure('output')
        early.push(params)
      }
    }
    catch (error) {
      failure = error
      void close().catch(() => {})
    }
  })
  function owned(id: string) {
    if (!routes.has(id))
      throw new ACPFailure('missing')
  }
  app.onRequest(methods.client.session.requestPermission, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['session/request_permission']
    if (!handler) {
      return {
        outcome: { outcome: 'cancelled' },
      }
    }
    return handler(context)
  })
  app.onRequest(methods.client.fs.readTextFile, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['fs/read_text_file']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.fs.writeTextFile, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['fs/write_text_file']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.terminal.create, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['terminal/create']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.terminal.output, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['terminal/output']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.terminal.release, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['terminal/release']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.terminal.waitForExit, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['terminal/wait_for_exit']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onRequest(methods.client.terminal.kill, async (context) => {
    owned(context.params.sessionId)
    const handler = handlers['terminal/kill']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  app.onNotification(methods.client.elicitation.complete, ({ params }) => {
    options.onElicitationComplete?.(params.elicitationId)
  })
  app.onRequest(methods.client.elicitation.create, async (context) => {
    if (
      'sessionId' in context.params
      && typeof context.params.sessionId === 'string'
    ) {
      owned(context.params.sessionId)
    }
    else if (
      !('requestId' in context.params)
      || (typeof context.params.requestId !== 'string'
        && typeof context.params.requestId !== 'number')
      || !requests.has(context.params.requestId)
    ) {
      throw new ACPFailure('missing')
    }
    if ('requestedSchema' in context.params && record(context.params.requestedSchema) && record(context.params.requestedSchema.properties)) {
      for (const field of Object.values(context.params.requestedSchema.properties)) {
        if (record(field) && record(field._meta) && Object.hasOwn(field._meta, privateFlag)) {
          if (field._meta[privateFlag] !== true)
            return { action: 'decline' }
          delete field._meta[privateFlag]
          Object.assign(field, { writeOnly: true })
        }
      }
    }
    const handler = handlers['elicitation/create']
    if (!handler)
      throw new ACPFailure('unsupported')
    return handler(context)
  })
  const connection = app.connect(guardedStream)
  function close() {
    closed = true
    if (!closePromise) {
      const task = (async () => {
        // 先停止拥有的进程树，避免先关 stdin 导致主进程自然退出后无法核验后台工具。
        try {
          await stop()
        }
        catch (error) {
          if (error instanceof ACPFailure && error.kind === 'cleanup')
            throw error
          throw new ACPFailure('cleanup')
        }
        finally {
          connection.close()
        }
      })()
      closePromise = task
      // 保留关闭失败的资源占用，但允许显式重试清理；并发关闭仍共享同一轮 Promise。
      void task.catch(() => {
        if (closePromise === task)
          closePromise = undefined
      })
    }
    return closePromise
  }
  async function request<T>(
    operation: () => Promise<T>,
    timeout = limits.requestTimeout,
    signal?: AbortSignal,
    promptSession?: string,
    isCancelledResponse?: (output: T) => boolean,
  ) {
    if (closed)
      throw new ACPFailure('closed')
    if (signal?.aborted)
      throw new ACPFailure('cancelled')
    let timer: ReturnType<typeof setTimeout> | undefined
    let abort: () => void = () => {}
    let reason: ACPFailure | undefined
    const deadline = new Promise<never>((_, reject) => {
      const fail = (kind: 'timeout' | 'cancelled') => {
        if (reason)
          return
        reason = new ACPFailure(kind)
        if (promptSession) {
          void connection.agent
            .notify(methods.agent.session.cancel, { sessionId: promptSession })
            .catch(() => {})
        }
        // 合作取消不能保证对端响应，期限后必须关闭拥有的传输。
        clearTimeout(timer)
        timer = setTimeout(
          () => {
            void close().then(() => reject(reason), reject)
          },
          promptSession ? limits.cancelTimeout : 0,
        )
      }
      timer = setTimeout(fail, timeout, 'timeout')
      abort = () => fail('cancelled')
      signal?.addEventListener('abort', abort, { once: true })
    })
    try {
      const output = await Promise.race([
        operation(),
        deadline,
      ])
      if (failure)
        throw failure
      if (reason) {
        // 主动取消已获原生终态确认时保留会话；超时或未确认仍关闭，目录占用始终由宿主控制。
        if (!(reason.kind === 'cancelled' && promptSession && isCancelledResponse?.(output)))
          await close()
        throw reason
      }
      return output
    }
    catch (error) {
      if (failure)
        throw failure
      if (reason && error !== reason) {
        if (error instanceof ACPFailure && error.kind === 'cleanup')
          throw error
        await close()
        throw reason
      }
      throw error
    }
    finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }
  try {
    const initialized = await request(
      () =>
        connection.agent.request(methods.agent.initialize, {
          protocolVersion: PROTOCOL_VERSION,
          clientCapabilities: capabilities,
        }),
      limits.requestTimeout,
      options.signal,
    )
    if (initialized.protocolVersion !== PROTOCOL_VERSION)
      throw new ACPFailure('unsupported')
    const agentCapabilities = initialized.agentCapabilities ?? {}
    function checkMcp(servers: McpServer[]) {
      for (const server of servers) {
        if (
          'type' in server
          && server.type === 'http'
          && !agentCapabilities.mcpCapabilities?.http
        ) {
          throw new ACPFailure('unsupported')
        }
        if (
          'type' in server
          && server.type === 'sse'
          && !agentCapabilities.mcpCapabilities?.sse
        ) {
          throw new ACPFailure('unsupported')
        }
      }
    }
    function channel(observer?: ACPClientOptions['onEvent']) {
      let sessionId: string | undefined
      let sessionOpening = false
      const listeners = new Set<(event: SessionNotification) => void>()
      function dispatch(event: SessionNotification) {
        observer?.(event)
        for (const listener of listeners) listener(event)
      }
      function bind(id: string) {
        if (routes.has(id))
          throw new ACPFailure('conflict')
        sessionId = id
        routes.set(id, dispatch)
        for (const event of early) {
          if (event.sessionId === id)
            dispatch(event)
        }
      }
      function unbind() {
        if (sessionId)
          routes.delete(sessionId)
        sessionId = undefined
      }
      let activePrompt: { controller: AbortController, done: Promise<unknown> } | undefined
      async function prompt(content: ContentBlock[], signal?: AbortSignal) {
        if (activePrompt)
          throw new ACPFailure('busy')
        if (!sessionId)
          throw new ACPFailure('missing')
        if (Buffer.byteLength(JSON.stringify(content)) > limits.maxContentBytes)
          throw new ACPFailure('output')
        for (const item of content) {
          if (
            (item.type === 'image'
              && !agentCapabilities.promptCapabilities?.image)
            || (item.type === 'audio'
              && !agentCapabilities.promptCapabilities?.audio)
            || (item.type === 'resource'
              && !agentCapabilities.promptCapabilities?.embeddedContext)
          ) {
            throw new ACPFailure('unsupported')
          }
        }
        const events: SessionNotification[] = []
        let bytes = 0
        let text = ''
        let messageId: string | null | undefined
        const listener = (event: SessionNotification) => {
          bytes += Buffer.byteLength(JSON.stringify(event))
          if (
            events.length >= limits.maxPendingEvents
            || bytes > limits.maxContentBytes
          ) {
            throw new ACPFailure('output')
          }
          events.push(event)
          if (
            event.update.sessionUpdate === 'agent_message_chunk'
            && event.update.content.type === 'text'
          ) {
            if (event.update.messageId && event.update.messageId !== messageId)
              text = ''
            messageId = event.update.messageId
            text += event.update.content.text
          }
        }
        listeners.add(listener)
        const controller = new AbortController()
        const response = request(
          () => connection.agent.request(methods.agent.session.prompt, { sessionId: sessionId!, prompt: content }),
          limits.promptTimeout,
          signal
            ? AbortSignal.any([controller.signal, signal])
            : controller.signal,
          sessionId,
          output => output.stopReason === 'cancelled',
        )
        activePrompt = { controller, done: response }
        try {
          const result = await response
          if (result.stopReason === 'cancelled')
            throw new ACPFailure('cancelled')
          return { ...result, text, events }
        }
        finally {
          listeners.delete(listener)
          activePrompt = undefined
        }
      }
      return {
        /**
         * 执行单轮原生请求并收集有限事件。
         * @param content - 原生内容块。
         * @param signal - 本轮取消信号。
         * @returns 最终文本、停止原因及事件；业务边界负责转换异常。
         * @example
         * ```ts
         * // 内部上下文：runtime/git/connection 为相应工厂已创建的句柄。
         * const response = await connection.prompt([{ type: 'text', text: '检查工程' }])
         * ```
         */
        prompt,
        /**
         * 订阅会话事件；返回取消订阅函数。
         * @param listener - 消费原生事件的回调；抛错会关闭连接。
         * @returns 取消订阅函数。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * const unsubscribe = connection.subscribe(event => consume(event)); unsubscribe()
         * ```
         */
        subscribe(listener: (event: SessionNotification) => void) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        /**
         * 通过正在执行的轮次发送一次原生取消通知，并等待确认或清理。
         * @returns 当前轮已取消或没有活动轮次时完成；对端未确认时以超时或清理错误失败。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.cancel()
         * ```
         */
        cancel: async () => {
          const current = activePrompt
          if (!current)
            return
          current.controller.abort()
          try {
            await current.done
          }
          catch (error) {
            if (!(error instanceof ACPFailure && error.kind === 'cancelled'))
              throw error
            if (closed)
              throw new ACPFailure('timeout')
          }
        },
        /**
         * 创建此连接唯一的原生会话；MCP 类型必须由智能体声明支持。
         * @param cwd - 对端可见的绝对工作目录。
         * @param mcpServers - 原生 MCP 定义，默认空列表。
         * @returns 包含原生 sessionId 的新建响应。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.createSession('/srv/project', [])
         * ```
         */
        async createSession(cwd: string, mcpServers: McpServer[] = []) {
          if (sessionId || sessionOpening)
            throw new ACPFailure('busy')
          sessionOpening = true
          opening++
          try {
            checkMcp(mcpServers)
            const response = await request(() =>
              connection.agent.request(methods.agent.session.new, {
                cwd,
                mcpServers,
              }),
            )
            bind(response.sessionId)
            return response
          }
          finally {
            sessionOpening = false
            if (!--opening) {
              early.length = 0
              earlyBytes = 0
            }
          }
        },
        /**
         * 优先调用原生 resume，否则使用已声明的 load；均不支持则失败。
         * @param id - 原生会话 ID。
         * @param cwd - 原会话绝对工作目录。
         * @param mcpServers - 当前原生 MCP 定义。
         * @returns 恢复或加载响应；能力缺失时抛错。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.resumeSession('native-id', '/srv/project')
         * ```
         */
        async resumeSession(
          id: string,
          cwd: string,
          mcpServers: McpServer[] = [],
        ) {
          if (sessionId || sessionOpening)
            throw new ACPFailure('busy')
          checkMcp(mcpServers)
          bind(id)
          try {
            if (agentCapabilities.sessionCapabilities?.resume) {
              return await request(() =>
                connection.agent.request(methods.agent.session.resume, {
                  sessionId: id,
                  cwd,
                  mcpServers,
                }),
              )
            }
            if (agentCapabilities.loadSession) {
              return await request(() =>
                connection.agent.request(methods.agent.session.load, {
                  sessionId: id,
                  cwd,
                  mcpServers,
                }),
              )
            }
            throw new ACPFailure('unsupported')
          }
          catch (error) {
            unbind()
            throw error
          }
        },
        /**
         * 若远端声明 close 能力则关闭原生会话；进程停止由 close 负责。
         * @returns 原生关闭完成的 Promise；未声明能力时无需请求。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.closeSession()
         * ```
         */
        async closeSession() {
          if (activePrompt)
            throw new ACPFailure('busy')
          if (!closed && sessionId && agentCapabilities.sessionCapabilities?.close) {
            await request(() =>
              connection.agent.request(methods.agent.session.close, {
                sessionId: sessionId!,
              }),
            )
            unbind()
          }
        },
        /**
         * 给当前原生会话设置智能体公布的模式。
         * @param modeId - 原生模式 ID。
         * @returns 原生模式响应。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.setMode('code')
         * ```
         */
        setMode: (modeId: string) =>
          request(() =>
            connection.agent.request(methods.agent.session.setMode, {
              sessionId: sessionId!,
              modeId,
            }),
          ),
        /**
         * 给当前原生会话设置智能体公布的配置选项。
         * @param configId - 原生配置选项 ID。
         * @param value - 智能体允许的选项值。
         * @returns 原生配置响应。
         * @example
         * ```ts
         * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
         * await connection.setConfigOption('model', 'coding')
         * ```
         */
        setConfigOption: (configId: string, value: string | boolean) => {
          if (typeof value === 'boolean' && !capabilities.session?.configOptions?.boolean)
            throw new ACPFailure('unsupported')
          return request(() =>
            connection.agent.request(methods.agent.session.setConfigOption, {
              sessionId: sessionId!,
              configId,
              ...(typeof value === 'boolean'
                ? { type: 'boolean' as const, value }
                : { value }),
            }),
          )
        },
      }
    }
    return {
      initialized,
      close,
      channel,
      ...channel(options.onEvent),
      /**
       * 选择握手 authMethods 中的认证方法，凭据由原生进程或远程服务提供。
       * @param methodId - 对端握手声明的认证方法。
       * @returns 原生认证响应。
       * @example
       * ```ts
       * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
       * await connection.authenticate('api-key')
       * ```
       */
      authenticate: (methodId: string) =>
        request(() =>
          connection.agent.request(methods.agent.authenticate, { methodId }),
        ),
      /**
       * 按智能体原生游标列出会话；未声明 list 能力则失败。
       * @param cursor - 可选分页游标。
       * @returns 原生分页会话列表。
       * @example
       * ```ts
       * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
       * const page = await connection.listSessions()
       * ```
       */
      async listSessions(cursor?: string) {
        if (!agentCapabilities.sessionCapabilities?.list)
          throw new ACPFailure('unsupported')
        return request(() =>
          connection.agent.request(methods.agent.session.list, { cursor }),
        )
      },
      /**
       * 要求远端删除指定原生会话；不代替框架工作区清理。
       * @param id - 原生会话 ID。
       * @returns 原生删除响应。
       * @example
       * ```ts
       * // 模块内部，connection 为 connectACP 返回值，异常由业务边界转换。
       * await connection.deleteSession('native-id')
       * ```
       */
      async deleteSession(id: string) {
        if (!agentCapabilities.sessionCapabilities?.delete)
          throw new ACPFailure('unsupported')
        return request(() =>
          connection.agent.request(methods.agent.session.delete, {
            sessionId: id,
          }),
        )
      },
    }
  }
  catch (error) {
    try {
      await close()
    }
    catch (cleanupError) {
      throw new ACPStartupCleanupFailure(close, undefined, new AggregateError([error, cleanupError], 'ACP handshake and cleanup failed'))
    }
    throw error
  }
}
/**
 * 拥有明确关闭行为的协议连接。
 * @example
 * ```ts
 * // 模块内部上下文。
 * async function release(connection: ACPConnection) { await connection.close() }
 * ```
 */
export type ACPConnection = Awaited<ReturnType<typeof connectACP>>
