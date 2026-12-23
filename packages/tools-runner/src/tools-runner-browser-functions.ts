import type { HaiResult } from '@h-ai/core'
import type { RunnerJson } from '@h-ai/runner'
import type { Tool } from '@h-ai/tools'
import type { BrowserSessionAction, BrowserSessionDriver, BrowserSessionOptions, BrowserSessionTools, RunnerToolServiceContext, RunnerToolSet } from './tools-runner-types.js'
import { createHash } from 'node:crypto'
import { core } from '@h-ai/core'
import { HaiToolsError, tools } from '@h-ai/tools'
import { z } from 'zod'
import { isBrowserUrl } from './tools-runner-browser-url.js'
import { toolsRunnerM } from './tools-runner-i18n.js'

const logger = core.logger.child({ module: 'tools', scope: 'browser' })
const key = z.string().min(1).max(200)
const ref = z.string().regex(/^[\w-]{1,128}$/u)
const validUrl = (value: string) => isBrowserUrl(value) && URL.canParse(value)
const policy = z.object({
  sessionId: key,
  signal: z.instanceof(AbortSignal).optional(),
  scope: z.object({ tenantId: key, userId: key }),
  owner: z.object({ nodeId: key, generation: key }),
  allowedOrigins: z.array(z.string().refine(value => validUrl(value) && new URL(value).origin === value)).min(1).max(64),
  deadline: z.int(),
  maxFileBytes: z.int().positive().max(50 * 1024 * 1024),
})
const elements = z.array(z.strictObject({
  ref,
  role: z.string().regex(/^[a-z][a-z-]{0,39}$/u),
})).max(100)
const fileKey = z.string().max(256).regex(/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/u)
const mediaType = z.string().max(128).regex(/^[\w.+-]+\/[\w.+-]+$/u)
const empty = z.strictObject({})
const target = z.strictObject({ ref })
const fill = target.extend({ inputRef: ref })
const url = z.strictObject({
  url: z.string().refine(validUrl),
})

/**
 * 创建绑定主体、会话和 Runner 节点代次的可选工具。宿主负责浏览器隔离、网络限制和输入授权。
 * @example
 * ```ts
 * import type { BrowserSessionOptions, ToolServiceOptions } from '@h-ai/tools-runner'
 * import { toolsRunner } from '@h-ai/tools-runner'
 * function configure(browser: BrowserSessionOptions, service: ToolServiceOptions) {
 *   const session = toolsRunner.createBrowserSessionTools(browser)
 *   if (!session.success) return session
 *   const { createTools, close } = session.data
 *   return { service: toolsRunner.createService({ ...service, createTools }), close }
 * }
 * ```
 */
export function createBrowserSessionTools(options: BrowserSessionOptions): HaiResult<BrowserSessionTools> {
  const parsed = policy.safeParse(options)
  if (!parsed.success || parsed.data.deadline <= Date.now() || parsed.data.deadline - Date.now() > 86_400_000
    || typeof options.authorize !== 'function' || typeof options.open !== 'function' || typeof options.publish !== 'function') {
    return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_validationFailed'))
  }
  const { scope, sessionId, owner, allowedOrigins, deadline, maxFileBytes } = parsed.data
  const lifetime = new AbortController()
  const seen = new Set<string>()
  let opening: Promise<BrowserSessionDriver> | undefined
  let driver: BrowserSessionDriver | undefined
  let closing: Promise<HaiResult<void>> | undefined
  let busy = false
  const timer = setTimeout(dispose, deadline - Date.now())
  timer.unref()
  options.signal?.addEventListener('abort', dispose, { once: true })
  if (options.signal?.aborted)
    dispose()

  function dispose() {
    void close()
  }

  function close(): Promise<HaiResult<void>> {
    if (closing)
      return closing
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', dispose)
    closing = Promise.resolve().then(async () => {
      // 打开迟于取消完成时，也必须回收刚创建的窗口。
      const current = driver ?? await opening?.catch(() => undefined)
      await current?.close()
      driver = undefined
      opening = undefined
      return core.ok(undefined)
    }).catch(() => {
      closing = undefined
      logger.warn('Browser session cleanup failed')
      return core.err(HaiToolsError.EXECUTION_FAILED, toolsRunnerM('tools_executionFailed'))
    })
    lifetime.abort()
    return closing
  }

  function allowed(value: string) {
    return validUrl(value) && allowedOrigins.includes(new URL(value).origin)
  }

  function matches(subject: RunnerToolServiceContext['scope']) {
    return subject.tenantId === scope.tenantId && subject.userId === scope.userId
  }

  async function act(current: RunnerToolServiceContext, action: BrowserSessionAction, request: AbortSignal): Promise<HaiResult<RunnerJson>> {
    const execution = current.execution
    const denied = () => core.err(HaiToolsError.FORBIDDEN, toolsRunnerM('tools_forbidden'))
    if (!execution || !matches(execution.scope) || !matches(current.scope) || current.sessionId !== sessionId
      || execution.owner.nodeId !== owner.nodeId || execution.owner.generation !== owner.generation) {
      return denied()
    }
    if (action.type === 'close') {
      const result = await close()
      return result.success
        ? core.ok({ closed: true })
        : result
    }
    const wrongState = action.type === 'open'
      ? !!driver
      : !driver
    if (busy || lifetime.signal.aborted || Date.now() >= deadline || wrongState
      || seen.has(execution.id) || seen.size >= 256) {
      return denied()
    }
    const signal = AbortSignal.any([
      request,
      execution.signal,
      lifetime.signal,
      ...(current.signal
        ? [current.signal]
        : []),
    ])
    const authorized = async (value: string) => allowed(value)
      && await options.authorize({ action, url: value, signal }) === true
    busy = true
    signal.addEventListener('abort', dispose, { once: true })
    try {
      signal.throwIfAborted()
      const before = driver?.url()
      const destination = 'url' in action
        ? action.url
        : before
      if (!destination || (before && before !== destination && !await authorized(before)) || !await authorized(destination))
        return denied()
      signal.throwIfAborted()
      // 每次 Runner 执行至多产生一次副作用。回执丢失时通过原幂等键查控。
      seen.add(execution.id)
      let output
      if (action.type === 'open') {
        opening = options.open(action.url, signal)
        driver = await opening
      }
      else {
        if (!driver)
          return denied()
        output = await driver.perform(action, signal)
      }
      signal.throwIfAborted()
      const after = driver.url()
      if (after !== destination && !await authorized(after)) {
        await close()
        return denied()
      }
      signal.throwIfAborted()
      if (action.type === 'inspect') {
        if (!output || !('elements' in output))
          throw new Error('Invalid element list')
        return core.ok({
          elements: elements.parse(output.elements),
        })
      }
      if (action.type !== 'screenshot' && action.type !== 'download')
        return core.ok({ completed: true })
      if (!output || !('data' in output) || !(output.data instanceof Uint8Array) || !output.data.byteLength
        || output.data.byteLength > maxFileBytes || !mediaType.safeParse(output.mediaType).success
        || (action.type === 'screenshot' && output.mediaType !== 'image/png')) {
        throw new Error('Invalid file output')
      }
      const data = Uint8Array.from(output.data)
      const size = data.byteLength
      const sha256 = createHash('sha256').update(data).digest('hex')
      const published = await options.publish({ ...current, signal }, {
        name: action.type === 'screenshot'
          ? 'screenshot.png'
          : 'download',
        kind: action.type === 'screenshot'
          ? 'image'
          : 'file',
        mediaType: output.mediaType,
        data,
      })
      signal.throwIfAborted()
      if (!published.success)
        throw new Error('File publication failed')
      return core.ok({
        key: fileKey.parse(published.data.id),
        size,
        mediaType: output.mediaType,
        sha256,
      })
    }
    catch {
      const cancelled = signal.aborted
      await close()
      if (cancelled)
        return core.err(HaiToolsError.CANCELLED, toolsRunnerM('tools_cancelled'))
      logger.warn('Browser action could not be confirmed', { executionId: execution.id, action: action.type })
      return core.err(HaiToolsError.EXECUTION_FAILED, toolsRunnerM('tools_browser_unknown'))
    }
    finally {
      signal.removeEventListener('abort', dispose)
      busy = false
    }
  }

  function createTools(current: RunnerToolServiceContext): RunnerToolSet {
    if (!matches(current.scope) || current.sessionId !== sessionId)
      return { tools: [] }
    const definitions: Tool[] = []
    function add<T>(name: BrowserSessionAction['type'], parameters: z.ZodType<T>, action: (input: T) => BrowserSessionAction) {
      const title = toolsRunnerM(`tools_browser_${name}`)
      definitions.push(tools.define<T, RunnerJson>({
        name: ['open', 'navigate', 'close'].includes(name)
          ? `browser_session_${name}`
          : `browser_${name}`,
        title,
        description: title,
        parameters,
        resultHandler: (input, { signal }) => act(current, action(input), signal),
      }))
    }
    add('open', url, input => ({ type: 'open', ...input }))
    add('navigate', url, input => ({ type: 'navigate', ...input }))
    add('inspect', empty, () => ({ type: 'inspect' }))
    add('click', target, input => ({ type: 'click', ...input }))
    add('type', fill, input => ({ type: 'type', ...input }))
    add('select', fill, input => ({ type: 'select', ...input }))
    add('wait', target, input => ({ type: 'wait', ...input }))
    add('screenshot', empty, () => ({ type: 'screenshot' }))
    add('download', target, input => ({ type: 'download', ...input }))
    add('close', empty, () => ({ type: 'close' }))
    return {
      tools: definitions,
      groups: [
        {
          id: 'browser_session',
          title: toolsRunnerM('tools_browser_group'),
          tools: definitions.map(tool => tool.name),
        },
      ],
    }
  }
  return core.ok({ createTools, close })
}
