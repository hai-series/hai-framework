import type { HaiError, HaiResult } from '@h-ai/core'
import type { RunnerContext, RunnerExecution, RunnerJson, RunnerSubmit } from '@h-ai/runner'
import type { ToolRegistryOperations } from '@h-ai/tools'
import type { ToolCatalog, ToolServiceContext } from '@h-ai/tools/server'
import type { RunnerToolServiceContext, ToolReceipt, ToolRun, ToolService, ToolServiceOptions } from './tools-runner-types.js'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { HaiToolsError, tools } from '@h-ai/tools'
import { z } from 'zod'
import { toolsRunnerM } from './tools-runner-i18n.js'

const logger = core.logger.child({ module: 'tools', scope: 'service' })
const scopeSchema = z.strictObject({
  tenantId: z.string().min(1).max(200),
  userId: z.string().min(1).max(200),
})
const keySchema = z.string().min(1).max(200)
const invocationSchema = z.strictObject({
  name: z.string().regex(/^[a-z][\w-]{0,63}$/i),
  input: z.json(),
  sessionId: keySchema.optional(),
  environmentId: z.string().min(1).max(100).optional(),
})
const receiptSchema = z.strictObject({
  id: z.string().regex(/^[a-f\d]{64}$/i),
  key: keySchema,
  revision: z.string().regex(/^[a-f\d]{64}$/),
})
const timeoutSchema = z.number().int().min(1).max(86_400_000)
const live = new Set(['queued', 'running', 'cancelling'])
const eventPageSize = 100
const errorEvent = z.object({
  type: z.literal('tool-error'),
  error: z.object({
    code: z.string(),
    message: z.string(),
    httpStatus: z.number(),
    traceId: z.string().refine(core.tracing.isTraceId).optional(),
  }),
})

function invalid(cause?: unknown) {
  return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_validationFailed'), cause)
}
function forbidden(cause?: unknown) {
  return core.err(HaiToolsError.FORBIDDEN, toolsRunnerM('tools_forbidden'), cause)
}
function failed(cause?: unknown) {
  return core.err(HaiToolsError.EXECUTION_FAILED, toolsRunnerM('tools_executionFailed'), cause)
}
function cancelled(cause?: unknown, receipt?: ToolReceipt) {
  const error = core.error.buildHaiErrorInst(HaiToolsError.CANCELLED, toolsRunnerM('tools_cancelled'), cause)
  if (receipt)
    error.ext = { receipt }
  return core.err(error)
}

/** 异步策略与 Schema 也受同一请求信号约束，不取消借入的模块。 */
async function interrupted<T>(run: () => T | Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    Promise.resolve().then(() => {
      signal.throwIfAborted()
      return run()
    }).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/**
 * 创建共享 Runner 上的工具服务。工厂只登记本服务的处理器，不管理 Runner 生命周期。
 * @example 模块内部上下文
 * ```ts
 * function configure(options: ToolServiceOptions) { return createToolService(options) }
 * ```
 */
export function createToolService(options: ToolServiceOptions): HaiResult<ToolService> {
  const configuration = z.object({
    id: z.string().min(1).max(60).regex(/^[\w.-]+$/),
    runTimeoutMs: timeoutSchema.default(300_000),
    queueTimeoutMs: timeoutSchema.default(300_000),
  }).safeParse(options)
  if (!configuration.success || typeof options.createTools !== 'function' || typeof options.authorize !== 'function')
    return invalid(configuration.error)
  const { id, runTimeoutMs, queueTimeoutMs } = configuration.data
  const kind = `hai.tools.${id}.v1`
  const lifecycle = new AbortController()

  function operationFailed(cause: unknown) {
    const failure = failed(cause)
    if (!failure.success) {
      const safe = core.error.toPublic(failure.error)
      failure.error.traceId = safe.traceId
      logger.error('Tool service operation failed', {
        service: id,
        errorCode: String(safe.code),
        traceId: safe.traceId,
      })
    }
    return failure
  }

  function context(input: ToolServiceContext, execution?: RunnerContext): RunnerToolServiceContext {
    return {
      scope: scopeSchema.parse(input.scope),
      ...(input.sessionId === undefined
        ? {}
        : {
            sessionId: keySchema.parse(input.sessionId),
          }),
      signal: execution?.signal ?? input.signal,
      ...(execution
        ? { execution }
        : {}),
    }
  }

  async function guarded<T>(input: ToolServiceContext, run: (current: RunnerToolServiceContext) => Promise<HaiResult<T>>): Promise<HaiResult<T>> {
    if (lifecycle.signal.aborted)
      return failed()
    if (input.signal?.aborted)
      return cancelled(input.signal.reason)
    try {
      const current = context(input)
      const signal = AbortSignal.any([
        lifecycle.signal,
        AbortSignal.timeout(runTimeoutMs),
        ...(current.signal
          ? [current.signal]
          : []),
      ])
      return await interrupted(() => run({ ...current, signal }), signal)
    }
    catch (cause) {
      if (input.signal?.aborted)
        return cancelled(cause)
      if (lifecycle.signal.aborted)
        return failed()
      if (cause instanceof Error && cause.name === 'TimeoutError')
        return core.err(HaiToolsError.TIMEOUT, toolsRunnerM('tools_timeout'), cause)
      if (cause instanceof z.ZodError)
        return invalid(cause)
      return operationFailed(cause)
    }
  }

  async function resolve(current: RunnerToolServiceContext): Promise<HaiResult<{ registry: ToolRegistryOperations, groups: Readonly<ToolCatalog['groups']>, environments: ReadonlyMap<string, string> }>> {
    const signal = current.signal ?? AbortSignal.timeout(runTimeoutMs)
    const set = await interrupted(() => options.createTools(current), signal)
    const select = options.enabled
    const selection = typeof select === 'function'
      ? await interrupted(() => select(current), signal)
      : select
    const allowed = new Set(selection.tools ?? [])
    const excluded = new Set(selection.exclude ?? [])
    const groups = set.groups ?? []
    for (const group of groups) {
      if (selection.groups?.includes(group.id)) {
        for (const name of group.tools)
          allowed.add(name)
      }
    }
    const registry = tools.createRegistry()
    const registered = registry.registerMany(set.tools.filter(tool => allowed.has(tool.name) && !excluded.has(tool.name)))
    if (!registered.success)
      return registered
    return core.ok({
      registry,
      groups,
      environments: new Map(Object.entries(set.environments ?? {})),
    })
  }

  async function authorize(current: RunnerToolServiceContext, name: string, input: unknown, phase: 'submit' | 'execute'): Promise<boolean> {
    try {
      return await interrupted(() => options.authorize({ context: current, name, input, phase }), current.signal ?? AbortSignal.timeout(runTimeoutMs)) === true
    }
    catch (cause) {
      if (current.signal?.aborted)
        throw cause
      return false
    }
  }

  async function execute(input: RunnerJson, execution: RunnerContext): Promise<RunnerJson> {
    const parsed = invocationSchema.parse(input)
    const current = context({ scope: execution.scope, sessionId: parsed.sessionId }, execution)
    const resolved = await resolve(current)
    let result: HaiResult<unknown>
    if (!resolved.success) {
      result = resolved
    }
    else if (!resolved.data.registry.has(parsed.name) || resolved.data.environments.get(parsed.name) !== parsed.environmentId) {
      result = forbidden()
    }
    else {
      result = await resolved.data.registry.execute(parsed.name, parsed.input, {
        signal: execution.signal,
        objectId: JSON.stringify([execution.scope.tenantId, execution.scope.userId]),
        sessionId: current.sessionId,
        authorize: request => authorize({ ...current, signal: request.context.signal }, parsed.name, request.input, 'execute'),
      })
    }
    if (!result.success) {
      const safe = core.error.toPublic(result.error)
      const diagnostic = {
        service: id,
        tool: parsed.name,
        executionId: execution.id,
        errorCode: String(safe.code),
        traceId: safe.traceId,
      }
      if ((safe.httpStatus ?? 500) >= 500)
        logger.error('Tool execution failed', diagnostic)
      else logger.debug('Tool execution rejected', diagnostic)
      const emitted = await execution.emit({
        type: 'tool-error',
        error: {
          code: String(safe.code),
          message: safe.message,
          httpStatus: safe.httpStatus ?? 500,
          ...(safe.traceId
            ? { traceId: safe.traceId }
            : {}),
        },
      })
      if (!emitted.success)
        logger.warn('Tool failure event could not be persisted', { executionId: execution.id, code: emitted.error.code })
      throw new Error('Tool operation failed')
    }
    const output = z.json().safeParse(result.data === undefined
      ? null
      : result.data)
    if (!output.success)
      throw new Error('Tool output is not a persistent JSON result')
    return output.data
  }

  const registration = options.runner.register(kind, (payload, execution) => {
    const { locale } = execution
    return locale === undefined
      ? execute(payload, execution)
      : core.i18n.runWithLocale(locale, () => execute(payload, execution))
  })
  if (!registration.success)
    return registration

  async function find(receipt: ToolReceipt, current: ToolServiceContext): Promise<HaiResult<RunnerExecution>> {
    const parsed = receiptSchema.safeParse(receipt)
    if (!parsed.success)
      return invalid(parsed.error)
    const found = await options.runner.find(current.scope, kind, receipt.key)
    if (!found.success)
      return found
    return found.data?.id === receipt.id && found.data.revision === receipt.revision
      ? core.ok(found.data)
      : core.err(HaiToolsError.NOT_FOUND, toolsRunnerM('tools_notFound'))
  }

  // 事件通道和取消操作都绑定受理时的那次执行，内部令牌不进入客户端回执。
  async function eventStatus(scope: ToolServiceContext['scope'], receipt: ToolReceipt) {
    const status = await options.runner.eventStatus(scope, receipt.id)
    if (status.success && status.data.revision !== receipt.revision)
      return core.err(HaiToolsError.NOT_FOUND, toolsRunnerM('tools_notFound'))
    return status
  }

  async function readEvents(scope: ToolServiceContext['scope'], receipt: ToolReceipt, after: number) {
    const status = await eventStatus(scope, receipt)
    if (!status.success)
      return status
    if (status.data.mode === 'projection')
      return core.ok({ eventsAvailable: false, items: [] })
    const { executionToken } = status.data
    const page = await options.runner.eventsPage(scope, receipt.id, after, eventPageSize, executionToken)
    if (!page.success)
      return page
    if (page.data.executionToken !== executionToken)
      return core.err(HaiToolsError.NOT_FOUND, toolsRunnerM('tools_notFound'))
    return core.ok({ eventsAvailable: true, items: page.data.items })
  }

  async function cancelExecution(scope: ToolServiceContext['scope'], receipt: ToolReceipt) {
    const status = await eventStatus(scope, receipt)
    if (!status.success)
      return status
    return options.runner.cancel(scope, receipt.id, status.data.executionToken)
  }

  async function project(execution: RunnerExecution, receipt: ToolReceipt, current: ToolServiceContext, after = 0): Promise<HaiResult<ToolRun>> {
    const events = await readEvents(current.scope, receipt, after)
    if (!events.success)
      return events
    return core.ok({
      receipt,
      status: execution.status,
      ...(execution.output === undefined
        ? {}
        : { output: execution.output }),
      ...(execution.failure
        ? { failure: execution.failure }
        : {}),
      eventsAvailable: events.data.eventsAvailable,
      events: events.data.items,
      next: events.data.items.at(-1)?.sequence ?? after,
    })
  }

  async function requestCancellation(scope: ToolServiceContext['scope'], receipt: ToolReceipt): Promise<void> {
    const executionId = receipt.id
    // 任务已经受理，即使底层撤销请求失败也要把回执交还给调用方。
    try {
      const stopped = await cancelExecution(scope, receipt)
      if (!stopped.success)
        logger.warn('Tool cancellation could not be requested', { executionId, errorCode: stopped.error.code, traceId: stopped.error.traceId })
    }
    catch {
      logger.warn('Tool cancellation request threw', { executionId })
    }
  }

  const service: ToolService = {
    find: (idempotencyKey, input) => guarded(input, async (current) => {
      const key = keySchema.safeParse(idempotencyKey)
      if (!key.success)
        return invalid(key.error)
      const found = await options.runner.find(current.scope, kind, key.data)
      if (!found.success)
        return found
      return found.data
        ? project(found.data, { id: found.data.id, key: key.data, revision: found.data.revision }, current)
        : core.ok(undefined)
    }),
    catalog: input => guarded(input, async (current) => {
      const resolved = await resolve(current)
      if (!resolved.success)
        return resolved
      const { registry, groups } = resolved.data
      return core.ok({
        tools: registry.getDefinitions(),
        groups: groups.map(group => ({
          ...group,
          tools: group.tools.filter(name => registry.has(name)),
        })).filter(group => group.tools.length > 0),
      })
    }),
    async submit(request, input) {
      const deadline = performance.now() + runTimeoutMs
      const requestLocale = core.i18n.getGlobalLocale()
      const locale = core.i18n.DEFAULT_LOCALES.find(language => language.code === requestLocale)?.code ?? core.i18n.DEFAULT_LOCALE
      const prepared = await guarded(input, async (current) => {
        const parsed = invocationSchema.safeParse({
          name: request.name,
          input: request.input,
          ...(current.sessionId === undefined
            ? {}
            : { sessionId: current.sessionId }),
        })
        const key = keySchema.safeParse(request.idempotencyKey ?? core.id.uuid())
        if (!parsed.success || !key.success)
          return invalid()
        const resolved = await resolve(current)
        if (!resolved.success)
          return resolved
        const tool = resolved.data.registry.get(parsed.data.name)
        if (!tool)
          return forbidden()
        const signal = current.signal ?? AbortSignal.timeout(runTimeoutMs)
        let validation: Awaited<ReturnType<typeof tool.parameters.safeParseAsync>>
        try {
          validation = await interrupted(() => tool.parameters.safeParseAsync(parsed.data.input), signal)
        }
        catch (cause) {
          if (signal.aborted)
            throw cause
          return invalid(cause)
        }
        if (!validation.success)
          return invalid(validation.error)
        if (!await authorize(current, parsed.data.name, validation.data, 'submit'))
          return forbidden()
        const environmentId = resolved.data.environments.get(parsed.data.name)
        const submission = {
          kind,
          scope: current.scope,
          input: {
            ...parsed.data,
            ...(environmentId
              ? { environmentId }
              : {}),
          },
          ...(environmentId
            ? { environmentId }
            : {}),
          locale,
          idempotencyKey: key.data,
          capacityClass: environmentId ? 'tool' : 'host-tool',
          runTimeoutMs,
          queueTimeoutMs,
        } satisfies RunnerSubmit
        return core.ok({ signal, submission })
      })
      if (!prepared.success)
        return prepared

      // 提交前最后检查取消和期限。Runner 开始持久化后，按实际回执或失败结算。
      const { signal, submission } = prepared.data
      if (input.signal?.aborted)
        return cancelled(input.signal.reason)
      if (lifecycle.signal.aborted)
        return failed()
      if (signal.aborted || performance.now() >= deadline)
        return core.err(HaiToolsError.TIMEOUT, toolsRunnerM('tools_timeout'), signal.reason)
      try {
        const accepted = await options.runner.submit(submission)
        if (!accepted.success)
          return accepted
        return core.ok({
          receipt: { id: accepted.data.id, key: submission.idempotencyKey, revision: accepted.data.revision },
          status: accepted.data.status,
          ...(accepted.data.output === undefined
            ? {}
            : { output: accepted.data.output }),
          ...(accepted.data.failure
            ? { failure: accepted.data.failure }
            : {}),
          events: [],
          next: 0,
        })
      }
      catch (cause) {
        return operationFailed(cause)
      }
    },
    inspect: (receipt, input, cursor = {}) => guarded(input, async (current) => {
      const after = z.number().int().min(0).max(100_000).safeParse(cursor.after ?? 0)
      if (!after.success)
        return invalid(after.error)
      const found = await find(receipt, current)
      return found.success
        ? project(found.data, receipt, current, after.data)
        : found
    }),
    cancel: (receipt, input) => guarded(input, async (current) => {
      const found = await find(receipt, current)
      if (!found.success)
        return found
      const cancelled = await cancelExecution(current.scope, receipt)
      return cancelled.success
        ? project(cancelled.data, receipt, current)
        : cancelled
    }),
    async invoke(request, input) {
      const submitted = await service.submit(request, input)
      if (!submitted.success)
        return submitted
      const { receipt } = submitted.data
      let current: Pick<RunnerExecution, 'status' | 'output' | 'failure'> = submitted.data
      // 显式键可能被其他等待者复用，只有独占调用随等待信号取消任务。
      const ownsExecution = request.idempotencyKey === undefined
      if (input.signal?.aborted) {
        if (ownsExecution && live.has(current.status))
          await requestCancellation(input.scope, receipt)
        return cancelled(input.signal.reason, receipt)
      }
      const signal = input.signal
        ? AbortSignal.any([
            input.signal,
            AbortSignal.timeout(runTimeoutMs + queueTimeoutMs + 1000),
          ])
        : AbortSignal.timeout(runTimeoutMs + queueTimeoutMs + 1000)
      try {
        let pause = 40
        while (live.has(current.status)) {
          await delay(pause, undefined, { signal })
          const observed = await interrupted(() => options.runner.get(input.scope, receipt.id), signal)
          if (!observed.success)
            return observed
          if (observed.data.revision !== receipt.revision)
            return core.err(HaiToolsError.NOT_FOUND, toolsRunnerM('tools_notFound'))
          pause = current.status === observed.data.status
            ? Math.min(pause * 2, 250)
            : 40
          current = observed.data
        }
        if (current.status === 'succeeded')
          return core.ok(current.output ?? null)
        // 已有明确取消终态，无需依赖事件存储才能交付回执。
        if (current.status === 'cancelled')
          return cancelled(undefined, receipt)
        // 任务终态后读取完整失败事件，保留最后一条公开工具错误。
        let lastError: HaiError | undefined
        let after = 0
        for (;;) {
          const events = await interrupted(() => readEvents(input.scope, receipt, after), signal)
          if (!events.success)
            return events
          for (const event of events.data.items) {
            const parsed = errorEvent.safeParse(event.data)
            if (parsed.success)
              lastError = parsed.data.error
          }
          if (events.data.items.length < eventPageSize)
            break
          after = events.data.items.at(-1)!.sequence
        }
        if (lastError?.code === HaiToolsError.CANCELLED.code) {
          return core.err({
            ...lastError,
            ext: { receipt },
          })
        }
        if (lastError)
          return core.err(lastError)
        if (current.failure === 'run-timeout' || current.failure === 'queue-timeout')
          return core.err(HaiToolsError.TIMEOUT, toolsRunnerM('tools_timeout'))
        return failed()
      }
      catch (cause) {
        if (input.signal?.aborted)
          return cancelled(cause, receipt)
        if (signal.aborted)
          return core.err(HaiToolsError.TIMEOUT, toolsRunnerM('tools_timeout'), cause)
        return operationFailed(cause)
      }
      finally {
        if (ownsExecution && signal.aborted && live.has(current.status))
          await requestCancellation(input.scope, receipt)
      }
    },
    close() {
      if (lifecycle.signal.aborted)
        return
      lifecycle.abort()
      registration.data()
    },
  }
  return core.ok(service)
}
