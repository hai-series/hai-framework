import type { Context, Span, SpanContext } from '@opentelemetry/api'
import type { HttpTracingConfig } from '../core-config.js'
import { context, createTraceState, isSpanContextValid, ROOT_CONTEXT, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api'
import { HttpTracingConfigSchema } from '../core-config.js'
import { isTraceId, requestContext, runWithSpan } from './core-function-context.js'
import { id } from './core-function-id.js'

let defaults: HttpTracingConfig = {}
let ensureContext: (() => void) | undefined

/**
 * 仅由 Node 入口安装配置及异步上下文，浏览器不加载 SDK。
 * @example 模块内部上下文
 * ```ts
 * configureTracing({}, () => {})
 * ```
 */
export function configureTracing(config: HttpTracingConfig | undefined, install: () => void) {
  defaults = config ?? {}
  ensureContext = install
}

function rulesFor(rules?: HttpTracingConfig) {
  return rules === undefined
    ? defaults
    : HttpTracingConfigSchema.parse(rules)
}

function createTraceId() {
  return id.trace()
}

function clean(value: string | null | undefined, maxLength = 128) {
  return value && value.length <= maxLength && /^[\x21-\x2B\x2D-\x7E]+$/.test(value)
    ? value
    : undefined
}

function pick(headers: Headers, header: string, aliases?: string[], max?: number, allowed?: string[]) {
  for (const name of [
    header,
    ...aliases ?? [],
  ]) {
    const value = clean(headers.get(name), max)
    if (value && (!allowed || allowed.includes(value)))
      return value
  }
  return undefined
}

function extractTraceHeaders(headers: Headers, rules?: HttpTracingConfig) {
  const config = rulesFor(rules)
  const raw = headers.get('traceparent')
  const match = raw && /^(?!ff)([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(-[\x21-\x2B\x2D-\x7E]+)?$/.exec(raw)
  let parent: SpanContext | undefined
  if (match && (match[1] !== '00' || !match[5]) && isTraceId(match[2]) && !/^0+$/.test(match[3])) {
    const state = headers.get('tracestate')
    const members = state?.split(',').map(item => item.trim())
    const parsed = state && state.length <= 512 && members && members.length <= 32
      ? createTraceState(members.join(','))
      : undefined
    parent = {
      traceId: match[2],
      spanId: match[3],
      traceFlags: Number.parseInt(match[4], 16) & 1,
      isRemote: true,
      traceState: parsed && parsed.serialize() === members?.join(',')
        ? parsed
        : undefined,
    }
  }
  const attributes: Record<string, string> = {}
  for (const rule of config.propagateHeaders ?? []) {
    const value = pick(headers, rule.header, rule.aliases, rule.maxLength, rule.allowedValues)
    if (value)
      attributes[rule.header.toLowerCase()] = value
  }
  const correlationId = config.traceHeader
    ? pick(headers, config.traceHeader, config.compatTraceHeaders)
    : undefined
  return {
    parent,
    correlationId,
    attributes: Object.freeze(attributes),
  }
}

function responseHeaders(traceId: string, rules?: HttpTracingConfig) {
  const { traceHeader } = rulesFor(rules)
  const gatewayId = clean(requestContext.get().correlationId)
  return {
    'X-Trace-Id': traceId,
    ...(traceHeader
      ? { [traceHeader]: gatewayId ?? traceId }
      : {}),
  }
}

function injectTraceHeaders(headers: Headers, rules?: HttpTracingConfig) {
  const config = rulesFor(rules)
  const current = requestContext.get()
  const supplied = extractTraceHeaders(headers, config)
  headers.delete('tracestate')
  headers.delete('traceparent')
  if (current.traceparent && current.traceId && isTraceId(current.traceId)) {
    headers.set('traceparent', current.traceparent)
    if (current.tracestate)
      headers.set('tracestate', current.tracestate)
    headers.set('X-Trace-Id', current.traceId)
  }
  else {
    headers.delete('X-Trace-Id')
  }
  if (config.traceHeader) {
    const gatewayId = clean(current.correlationId) ?? supplied.correlationId ?? current.traceId
    for (const header of [
      config.traceHeader,
      ...config.compatTraceHeaders ?? [],
    ])
      headers.delete(header)
    if (gatewayId)
      headers.set(config.traceHeader, gatewayId)
  }
  for (const rule of config.propagateHeaders ?? []) {
    const name = rule.header.toLowerCase()
    const value = clean(current.attributes?.[name] ?? supplied.attributes[name], rule.maxLength)
    for (const header of [
      rule.header,
      ...rule.aliases ?? [],
    ])
      headers.delete(header)
    if (value && (!rule.allowedValues || rule.allowedValues.includes(value)))
      headers.set(rule.header, value)
  }
  return headers
}

// 未装上下文管理器的浏览器只在同步调用栈内保留父 Span，不能跨异步任务共享。
let synchronousParent: Context | undefined

function activeContext(): Context {
  const active = context.active()
  return synchronousParent && !trace.getSpan(active)
    ? synchronousParent
    : active
}

function setSpanAttributes(attributes: Readonly<Record<string, string | boolean | number>>) {
  const span = trace.getSpan(activeContext())
  if (!span?.isRecording())
    return
  for (const [key, value] of Object.entries(attributes)) {
    if (!/^[\w.-]{1,128}$/.test(key) || /auth|token|secret|credential|password|cookie|api[-_.]?key|body|headers|query|baggage|session/i.test(key))
      continue
    if (typeof value === 'boolean' || Number.isFinite(value) || (typeof value === 'string' && value.length <= 256 && !/[\r\n]/.test(value)))
      span.setAttribute(key, value)
  }
}

async function runSpan<T>(name: string, kind: SpanKind, parent: Context, fn: (span: Span) => Promise<T> | T): Promise<T> {
  ensureContext?.()
  const upstream = trace.getSpanContext(parent)
  let span = trace.getTracer('@h-ai/core').startSpan(name, { kind }, parent)
  // 未注册 SDK 时 API 的空实现会原样返回父 Span，仍须建立独立的本次操作。
  if (!isSpanContextValid(span.spanContext()) || span.spanContext().spanId === upstream?.spanId) {
    span = trace.wrapSpanContext({
      traceId: upstream?.traceId ?? createTraceId(),
      spanId: createTraceId().slice(0, 16),
      traceFlags: upstream?.traceFlags ?? 0,
      traceState: upstream?.traceState,
    })
  }
  try {
    const active = trace.setSpan(parent, span)
    return await context.with(active, () => {
      const previous = synchronousParent
      if (!ensureContext)
        synchronousParent = active
      try {
        return runWithSpan(span.spanContext(), () => fn(span))
      }
      finally {
        synchronousParent = previous
      }
    })
  }
  catch (error) {
    span.setStatus({ code: SpanStatusCode.ERROR })
    span.recordException({ name: 'Error', message: 'Operation failed' })
    throw error
  }
  finally {
    span.end()
  }
}

function withSpan<T>(name: string, options: { kind?: 'server' | 'client' | 'internal', attributes?: Record<string, string | number | boolean> }, fn: () => T | Promise<T>) {
  const kind = options.kind === 'server'
    ? SpanKind.SERVER
    : options.kind === 'client'
      ? SpanKind.CLIENT
      : SpanKind.INTERNAL
  return runSpan(name, kind, activeContext(), () => {
    if (options.attributes)
      setSpanAttributes(options.attributes)
    return fn()
  })
}

function finishHttp(span: Span, status: number, client: boolean) {
  span.setAttribute('http.response.status_code', status)
  if (status >= (client ? 400 : 500))
    span.setStatus({ code: SpanStatusCode.ERROR })
}

function server(request: Request, requestId: string, rules: HttpTracingConfig | undefined, fn: (traceId: string) => Promise<Response>) {
  const config = rulesFor(rules)
  const { parent, correlationId, attributes } = extractTraceHeaders(request.headers, config)
  const incoming = parent
    ? trace.setSpanContext(ROOT_CONTEXT, parent)
    : ROOT_CONTEXT
  return runSpan(request.method, SpanKind.SERVER, incoming, async (span) => {
    const { traceId } = span.spanContext()
    span.setAttribute('http.request.method', request.method)
    for (const rule of config.propagateHeaders ?? []) {
      const value = attributes[rule.header.toLowerCase()]
      if (rule.spanAttribute && value)
        span.setAttribute(rule.spanAttribute, value)
    }
    const response = await requestContext.run({
      requestId,
      correlationId,
      attributes,
      scopeId: undefined,
      userId: undefined,
      jobId: undefined,
    }, () => fn(traceId))
    finishHttp(span, response.status, false)
    return response
  })
}

function client(method: string, headers: Headers, rules: HttpTracingConfig | undefined, send: (traceId: string) => Promise<Response>) {
  const supplied = extractTraceHeaders(headers, rules)
  const active = activeContext()
  const parent = trace.getSpan(active) || !supplied.parent
    ? active
    : trace.setSpanContext(active, supplied.parent)
  return runSpan(method, SpanKind.CLIENT, parent, async (span) => {
    span.setAttribute('http.request.method', method)
    injectTraceHeaders(headers, rules)
    const requestId = clean(headers.get('X-Request-Id')) ?? id.request()
    headers.set('X-Request-Id', requestId)
    const response = await requestContext.run({ requestId }, () => send(span.spanContext().traceId))
    finishHttp(span, response.status, true)
    return response
  })
}

function corsHeaders(rules?: HttpTracingConfig) {
  const config = rulesFor(rules)
  return {
    allowed: [
      'traceparent',
      'tracestate',
      'X-Request-Id',
      'X-Trace-Id',
      ...config.traceHeader
        ? [
            config.traceHeader,
            ...config.compatTraceHeaders ?? [],
          ]
        : [],
      ...config.propagateHeaders?.flatMap(rule => [
        rule.header,
        ...rule.aliases ?? [],
      ]) ?? [],
    ],
    exposed: [
      'X-Request-Id',
      'X-Trace-Id',
      ...config.traceHeader
        ? [config.traceHeader]
        : [],
    ],
  }
}

/**
 * 标准链路上下文、受控关联头与 HTTP 埋点。
 * @example 模块内部上下文
 * ```ts
 * const headers = await tracing.withSpan('read', {}, () => tracing.injectTraceHeaders(new Headers()))
 * ```
 */
export const tracing = {
  isTraceId,
  createTraceId,
  withSpan,
  setSpanAttributes,
  extractTraceHeaders,
  injectTraceHeaders,
  responseHeaders,
  client,
  server,
  corsHeaders,
}
