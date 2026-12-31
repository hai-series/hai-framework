# Trace requests across services with OpenTelemetry

[简体中文](tracing.md) · [English](tracing.en.md) · [日本語](tracing.ja.md)

## Follow a trace from the UI to the downstream service

When an order fails, expand the notification and copy its 32-character lowercase hexadecimal `traceId`. Search client logs, server logs and audit records for that value. Use `spanId` to identify the operation that failed. Each HTTP request along the path has its own `requestId`.

Serv and Kit use W3C `traceparent` and `tracestate` for parent context. Missing, duplicated or malformed parent headers start a new trace. Successful, denied and rate-limited responses include `X-Trace-Id` and `X-Request-Id`. A gateway ID is echoed separately in `traceHeader` and cannot set the parent span.

<a id="settings"></a>

## Configure propagation and export on the server

Set both options in `config/_core.yml`. Examples and CLI-generated services manage the lifecycle. With the default `enabled: false`, traces propagate without the framework contacting a collector. This example enables export and samples 10% of root traces. Children follow their parent’s sampling decision.

```yaml
tracing:
  traceHeader: X-Correlation-Id
  compatTraceHeaders: [X-Gateway-Id]
  propagateHeaders:
    - header: X-Region
      aliases: [X-Area]
      maxLength: 16
      allowedValues: [east, west]
      spanAttribute: app.region
telemetry:
  enabled: true
  serviceName: orders
  protocol: http/protobuf
  sampleRatio: 0.1
```

Primary names take precedence. Aliases are input only. Allow only non-sensitive values, up to 128 visible ASCII characters by default. Commas, multiple values, controls and values outside the allowlist are dropped. Never register credentials. Only fields explicitly mapped with `spanAttribute` are recorded. The framework omits bodies, cookies and authentication headers. Apply gateway trust rules to external sampling flags.

Environment variables take precedence. The generic endpoint gets a `/v1/traces` suffix. Supply the complete URL for the signal endpoint or the YAML `endpoint`. Keep authentication headers in the private server environment.

```ini
OTEL_SERVICE_NAME=orders
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_TRACES_SAMPLER_ARG=0.1
# OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://127.0.0.1:4318/v1/traces
# OTEL_EXPORTER_OTLP_HEADERS
```

<a id="instrumentation"></a>

## Custom services and clients

In a custom Node service initialize after loading configuration. Stop accepting traffic and drain requests before shutdown. An existing host SDK owns sampling, export and shutdown. The browser entry provides propagation APIs. The Node exporter runs on the server only.

Without an SDK or a parent span, the framework starts an unsampled trace (flag `00`). Downstream services honor that decision by default. To see browser-initiated traces in the Collector, use a browser OpenTelemetry SDK to make the sampling decision. Log correlation works without a browser SDK.

Export failures leave HTTP responses intact. If the final batch fails or times out, `close()` returns `success: false` so the application can log the failure.

```ts
import { core } from '@h-ai/core'

async function serve(run: () => Promise<void>) {
  core.init({ configDir: './config' })
  const ready = await core.telemetry.init()
  if (!ready.success)
    throw new Error(ready.error.message)
  try {
    await run()
  }
  finally {
    const closed = await core.telemetry.close()
    if (!closed.success)
      core.logger.warn('Telemetry shutdown failed', { code: closed.error.code })
  }
}
```

Override rules with `tracing` in `serv.createApp`, `kit.createHandle`, `apiClient.init` or `kit.client.create`. API Client and same-origin Kit clients inject child spans automatically. Inject headers immediately before sending a custom request. Forward only to trusted services and allow the intended origins in CORS.

```ts
import { core } from '@h-ai/core'

async function readStock() {
  return core.tracing.withSpan('inventory.read', { kind: 'client' }, async () => {
    const headers = new Headers({ 'X-Request-Id': core.id.request() })
    core.tracing.injectTraceHeaders(headers)
    const response = await fetch('http://127.0.0.1:8080/stock', { headers, redirect: 'error' })
    core.tracing.setSpanAttributes({ 'http.response.status_code': response.status })
    return response
  })
}
```

## Verify the trace

Send the request below. Check the response for trace `4bf92f3577b34da6a3ce929d0e0e4736` and the independent request ID `check-42`. In the collector, verify the server span has parent `00f067aa0ba902b7`. Downstream headers should have a fresh span ID. The exporter queues up to 2048 spans, drops overflow and limits failure warnings. Shutdown waits up to five seconds.

```bash
curl -i http://127.0.0.1:3000/health \
  -H 'traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' \
  -H 'X-Request-Id: check-42' -H 'X-Area: east'
```
