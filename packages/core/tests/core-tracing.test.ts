import type { LogRecord } from '../src/index.js'
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { trace } from '@opentelemetry/api'
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace'
import { afterEach, expect, it, vi } from 'vitest'
import { core, HttpTracingConfigSchema } from '../src/index.js'

const upstream = '4bf92f3577b34da6a3ce929d0e0e4736'
const parentId = '00f067aa0ba902b7'
const parent = `00-${upstream}-${parentId}-01`
const rules = {
  traceHeader: 'X-Correlation-Id',
  compatTraceHeaders: ['X-Proxy-Id'],
  propagateHeaders: [
    {
      header: 'X-Region',
      aliases: ['X-Area'],
      maxLength: 4,
      allowedValues: ['east', 'west'],
      spanAttribute: 'app.region',
    },
  ],
}

function input(region: string) {
  return new Request('http://localhost/order?password=never-record', {
    headers: {
      'traceparent': parent,
      'tracestate': 'example=one',
      'X-Correlation-Id': 'gateway',
      'X-Proxy-Id': 'other',
      'X-Area': region,
      'Authorization': 'never-record',
    },
  })
}

afterEach(async () => {
  await core.telemetry.close()
  vi.unstubAllEnvs()
})

it('拒绝重复、保留头和非法值。别名仅归一到出站主头', () => {
  for (const header of [
    'Authorization',
    'Cookie',
    'X-Api-Key',
    'X-Request-Id',
    'traceparent',
    'X-Secret',
    'bad name',
  ])
    expect(HttpTracingConfigSchema.safeParse({ traceHeader: header }).success).toBe(false)
  expect(HttpTracingConfigSchema.safeParse({ ...rules, traceHeader: 'x-area' }).success).toBe(false)
  for (const value of [
    'east,west',
    'x'.repeat(129),
    'north',
    'abc',
    '',
  ]) {
    const headers = new Headers({ 'x-region': value, 'x-proxy-id': 'id1' })
    expect(core.tracing.extractTraceHeaders(headers, rules)).toMatchObject({ correlationId: 'id1', attributes: {} })
    expect(Object.keys(core.tracing.extractTraceHeaders(headers, rules).attributes)).toHaveLength(0)
  }
  for (const value of [
    parent.toUpperCase(),
    parent.replace(upstream, '0'.repeat(32)),
    parent.replace(parentId, '0'.repeat(16)),
    `${parent}, ${parent}`,
    `${parent}-bad`,
    'invalid',
  ])
    expect(core.tracing.extractTraceHeaders(new Headers({ traceparent: value })).parent).toBeUndefined()
})

it('关闭上报时并发请求各自传播标准上下文，根请求忽略自报的链路号', async () => {
  expect((await core.telemetry.init({ enabled: false })).success).toBe(true)
  await Promise.all(['east', 'west'].map(region => core.tracing.server(input(region), region, rules, async (traceId) => {
    await Promise.resolve()
    const active = core.context.get()
    expect(active).toMatchObject({
      traceId: upstream,
      requestId: region,
      correlationId: 'gateway',
      attributes: { 'x-region': region },
    })
    expect(traceId).toBe(upstream)
    expect(active.spanId).not.toBe(parentId)
    expect(trace.getActiveSpan()?.spanContext().spanId).toBe(active.spanId)
    const output = new Headers()
    await core.tracing.client('GET', output, rules, async () => {
      expect(output.get('traceparent')).toBe(core.context.get().traceparent)
      expect(output.get('traceparent')).not.toBe(active.traceparent)
      expect(output.get('tracestate')).toBe('example=one')
      expect(output.get('x-correlation-id')).toBe('gateway')
      expect(output.get('x-region')).toBe(region)
      expect(output.has('authorization') || output.has('x-area') || output.has('x-proxy-id')).toBe(false)
      return new Response()
    })
    expect(core.context.get().spanId).toBe(active.spanId)
    return new Response()
  })))
  await core.tracing.server(new Request('http://localhost', {
    headers: { 'X-Trace-Id': upstream },
  }), 'local', undefined, async (traceId) => {
    expect(core.tracing.isTraceId(traceId)).toBe(true)
    expect(traceId).not.toBe(upstream)
    return new Response()
  })
  expect(core.context.get().traceId).toBeUndefined()
})

it('手工上下文不能伪造父 Span 或把请求号当作链路 ID', () => {
  const forged = {
    requestId: 'req-1',
    traceId: 'req-1',
    traceparent: parent,
    tracestate: 'example=one',
  }
  core.context.run(forged, () => {
    expect(core.context.get().traceId).toBeUndefined()
    const headers = core.tracing.injectTraceHeaders(new Headers())
    expect(headers.has('traceparent') || headers.has('tracestate')).toBe(false)
  })
})

it('oTLP HTTP 接收端验证父子关系、采样、环境覆盖、日志和脱敏', async () => {
  const bodies: string[] = []
  const urls: string[] = []
  const collector = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk))
    req.on('end', () => {
      bodies.push(Buffer.concat(chunks).toString('utf8'))
      urls.push(req.url ?? '')
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end('{}')
    })
  })
  collector.listen(0, '127.0.0.1')
  await once(collector, 'listening')
  const records: LogRecord[] = []
  const stop = core.logger.observe(record => records.push(record))
  try {
    const address = collector.address()
    if (!address || typeof address === 'string')
      throw new Error('Collector address unavailable')
    vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', `http://127.0.0.1:${address.port}/collector/`)
    vi.stubEnv('OTEL_EXPORTER_OTLP_PROTOCOL', 'http/json')
    vi.stubEnv('OTEL_SERVICE_NAME', 'test-app')
    vi.stubEnv('OTEL_TRACES_SAMPLER_ARG', '0')
    const ready = await core.telemetry.init({ enabled: true, sampleRatio: 1 })
    expect(ready).toMatchObject({ success: true })
    await core.tracing.withSpan('unsampled', {}, () => {})
    const response = await core.tracing.server(input('east'), 'request-1', rules, async () => {
      await core.tracing.withSpan('lookup', {
        attributes: { 'authorization': 'never-record', 'app.count': 1 },
      }, async () => {
        await Promise.resolve()
        core.logger.info('Lookup completed')
      })
      return new Response(null, { status: 503 })
    })
    expect(response.status).toBe(503)
    expect((await core.telemetry.close()).success).toBe(true)
    expect(urls).toEqual(['/collector/v1/traces'])
    expect(bodies[0]).not.toContain('never-record')
    expect(bodies[0]).toContain('test-app')
    const spans: { name: string, traceId: string, spanId: string, parentSpanId: string }[] = JSON.parse(bodies[0]).resourceSpans[0].scopeSpans[0].spans
    expect(spans).toHaveLength(2)
    const server = spans.find(item => item.name === 'GET')
    const child = spans.find(item => item.name === 'lookup')
    expect(server).toMatchObject({
      traceId: upstream,
      parentSpanId: parentId,
      status: { code: 2 },
      attributes: expect.arrayContaining([
        {
          key: 'app.region',
          value: { stringValue: 'east' },
        },
      ]),
    })
    expect(child).toMatchObject({ traceId: upstream, parentSpanId: server?.spanId })
    const record = records.find(item => item.message === 'Lookup completed')
    expect(record?.context).toMatchObject({ requestId: 'request-1', traceId: upstream, spanId: child?.spanId })
    expect(record?.context).not.toHaveProperty('tracestate')
  }
  finally {
    stop()
    collector.closeAllConnections()
    collector.close()
  }
})

it('oTLP 接收端拒绝上报时保留业务响应，批处理结束时仅产生脱敏告警', async () => {
  const requests: string[] = []
  const records: LogRecord[] = []
  const collector = createServer((req, res) => {
    requests.push(`${req.url} ${req.headers['content-type']} ${req.headers['x-test']}`)
    req.resume()
    res.writeHead(400)
    res.end('private-diagnostic')
  })
  collector.listen(0, '127.0.0.1')
  await once(collector, 'listening')
  const stop = core.logger.observe(record => records.push(record))
  try {
    const address = collector.address()
    if (!address || typeof address === 'string')
      throw new Error('Collector address unavailable')
    vi.stubEnv('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT', `http://127.0.0.1:${address.port}/custom`)
    vi.stubEnv('OTEL_EXPORTER_OTLP_TRACES_PROTOCOL', 'http/protobuf')
    vi.stubEnv('OTEL_EXPORTER_OTLP_TRACES_HEADERS', 'x-test=mock-only')
    expect((await core.telemetry.init({ enabled: true })).success).toBe(true)
    const response = await core.tracing.server(input('east'), 'req-1', rules, async () => new Response('ok'))
    expect(await response.text()).toBe('ok')
    const closed = await core.telemetry.close()
    expect(closed.success).toBe(false)
    expect(JSON.stringify(closed)).not.toMatch(/mock-only|private-diagnostic/)
    expect((await core.telemetry.init({ enabled: true })).success).toBe(true)
    expect((await core.telemetry.close()).success).toBe(true)
    expect(requests).toEqual(['/custom application/x-protobuf mock-only'])
    const warnings = records.filter(record => record.message === 'OTLP trace export failed')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].level).toBe('warn')
    expect(JSON.stringify(records)).not.toMatch(/mock-only|private-diagnostic/)
  }
  finally {
    stop()
    collector.closeAllConnections()
    collector.close()
  }
})

it('沿用已有宿主 SDK，关闭框架不会停止宿主或吞掉异常', async () => {
  const sink = new InMemorySpanExporter()
  const provider = new TracerProvider({
    spanProcessors: [
      new SimpleSpanProcessor({ exporter: sink }),
    ],
  })
  expect(trace.setGlobalTracerProvider(provider)).toBe(true)
  try {
    expect((await core.telemetry.init({ enabled: true })).success).toBe(true)
    await expect(core.tracing.withSpan('throws', {}, () => {
      throw new Error('never-record')
    })).rejects.toThrow('never-record')
    await core.telemetry.close()
    await core.tracing.withSpan('still-running', {}, () => {})
    const spans = sink.getFinishedSpans()
    expect(spans.map(span => span.name)).toEqual(['throws', 'still-running'])
    expect(spans[0].status.code).toBe(2)
    expect(JSON.stringify(spans[0].events)).not.toContain('never-record')
  }
  finally {
    trace.disable()
    await provider.shutdown()
  }
})
