import type { SpanContext } from '@opentelemetry/api'
/** 请求关联上下文：Node 入口安装异步隔离，浏览器仅支持同步作用域。 */
import type { AsyncLocalStorage } from 'node:async_hooks'
import type { RequestContext } from '../core-types.js'
import { isSpanContextValid, trace } from '@opentelemetry/api'

let storage: AsyncLocalStorage<Readonly<RequestContext>> | undefined
let synchronousContext: Readonly<RequestContext> = Object.freeze({})

/**
 * 模块内部：仅由 Node 条件入口安装，不进入公共 barrel。
 * @example 模块内部上下文
 * ```ts
 * function install(storage: Parameters<typeof installRequestContext>[0]) { installRequestContext(storage) }
 * ```
 */
export function installRequestContext(value: AsyncLocalStorage<Readonly<RequestContext>>): void {
  storage = value
}

/**
 * 校验小写且非全零的 W3C 链路 ID。
 * @example 模块内部上下文
 * ```ts
 * const valid = isTraceId('0123456789abcdef0123456789abcdef')
 * ```
 */
export function isTraceId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value) && !/^0+$/.test(value)
}

function runStored<T>(merged: Readonly<RequestContext>, operation: () => T): T {
  if (storage)
    return storage.run(merged, operation)
  const previous = synchronousContext
  synchronousContext = merged
  try {
    return operation()
  }
  finally {
    synchronousContext = previous
  }
}

function projectSpan(current: Readonly<RequestContext>, span: SpanContext) {
  const { traceId, spanId, traceFlags, traceState } = span
  return Object.freeze({
    ...current,
    traceId,
    spanId,
    traceparent: `00-${traceId}-${spanId}-${(traceFlags & 1)
      ? '01'
      : '00'}`,
    tracestate: traceState?.serialize(),
  })
}

/**
 * 模块内部实现，经 core.context 暴露。
 * @example 模块内部上下文
 * ```ts
 * const id = requestContext.run({ requestId: 'request-1' }, () => requestContext.get().requestId)
 * ```
 */
export const requestContext = {
  get(): Readonly<RequestContext> {
    const current = storage?.getStore() ?? synchronousContext
    const span = trace.getActiveSpan()?.spanContext()
    if (!span || !isSpanContextValid(span))
      return current
    return projectSpan(current, span)
  },
  run<T>(value: Omit<RequestContext, 'spanId' | 'traceparent' | 'tracestate'>, operation: () => T): T {
    const previousValue = requestContext.get()
    // 仅传播关联字段，不能把调用方的权限列表或其它身份对象顺带写入日志。
    const merged = Object.freeze({
      requestId: Object.hasOwn(value, 'requestId')
        ? value.requestId
        : previousValue.requestId,
      traceId: !previousValue.spanId && isTraceId(value.traceId)
        ? value.traceId
        : previousValue.traceId,
      spanId: previousValue.spanId,
      traceparent: previousValue.traceparent,
      tracestate: previousValue.tracestate,
      correlationId: Object.hasOwn(value, 'correlationId')
        ? value.correlationId
        : previousValue.correlationId,
      attributes: value.attributes
        ? Object.freeze({ ...value.attributes })
        : previousValue.attributes,
      scopeId: Object.hasOwn(value, 'scopeId')
        ? value.scopeId
        : previousValue.scopeId,
      userId: Object.hasOwn(value, 'userId')
        ? value.userId
        : previousValue.userId,
      jobId: Object.hasOwn(value, 'jobId')
        ? value.jobId
        : previousValue.jobId,
      suppressLogObservers: Object.hasOwn(value, 'suppressLogObservers')
        ? value.suppressLogObservers
        : previousValue.suppressLogObservers,
    })
    return runStored(merged, operation)
  },
}

/**
 * 只允许从 Span 派生传播头，浏览器未安装上下文管理器时保留同步作用域。
 * @example 模块内部上下文
 * ```ts
 * function current(span: SpanContext) { return runWithSpan(span, () => requestContext.get()) }
 * ```
 */
export function runWithSpan<T>(span: SpanContext, operation: () => T): T {
  return runStored(projectSpan(requestContext.get(), span), operation)
}
