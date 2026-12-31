# 用 OpenTelemetry 追踪跨服务请求

[简体中文](tracing.md) · [English](tracing.en.md) · [日本語](tracing.ja.md)

## 从提示追到下游

用户在订单页收到失败提示时，展开提示里的排查信息，复制 32 位小写十六进制的 `traceId`。用它查前端日志、服务端日志和审计记录，再用 `spanId` 定位失败的操作。一次调用经过多个服务会产生多个 `requestId`，每个编号仅定位一次 HTTP 请求。

Serv 与 Kit 只用 W3C `traceparent` 和 `tracestate` 续接父链路。缺失、重复或无效的父头会开启新链路。成功、拒绝和限流响应都会返回 `X-Trace-Id` 和 `X-Request-Id`。网关的关联号通过独立的 `traceHeader` 回显，不能指定父 Span。

<a id="settings"></a>

## 在服务端配置传播与上报

在 `config/_core.yml` 中分别配置这两项。示例和 CLI 生成的服务已接入生命周期。默认 `enabled: false` 仍可建立和传播链路，框架不会连接 Collector。下面的示例开启上报，根链路采样 10%，有合法父级时跟随父级采样决定。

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

主头优先，别名仅用于读取。只登记可公开的关联值。默认上限为 128 个可见 ASCII 字符，逗号、多值、控制字符和不在允许列表内的值会被丢弃。禁止登记凭据。仅显式指定 `spanAttribute` 的字段写入 Span。框架不采集请求正文、Cookie 或认证头。生产入口应按信任边界处理外部采样标记。

环境变量优先。通用端点自动追加 `/v1/traces`，信号端点和配置中的 `endpoint` 使用完整地址。认证头只放在服务端私有环境。

```ini
OTEL_SERVICE_NAME=orders
OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318
OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
OTEL_TRACES_SAMPLER_ARG=0.1
# OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://127.0.0.1:4318/v1/traces
# OTEL_EXPORTER_OTLP_HEADERS
```

<a id="instrumentation"></a>

## 自定义服务与客户端

手动装配 Node 服务时，在加载配置后初始化，在停止接单并等待在途请求结束后关闭。已注册的宿主 SDK 负责采样、上报和关闭。浏览器入口提供传播 API，Node 上报模块仅在服务端可用。

没有 SDK 或父 Span 时，框架生成的链路使用未采样标记 `00`，下游默认沿用。要在 Collector 看到从浏览器发起的整条链路，请让浏览器的 OpenTelemetry SDK 做出采样决定。只需关联日志时，无需部署浏览器 SDK。

上报失败不影响 HTTP 响应。关闭时若最后一批上报失败或超时，`close()` 会返回 `success: false`，应用可以记录该结果。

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

`serv.createApp`、`kit.createHandle`、`apiClient.init` 和 `kit.client.create` 可以用 `tracing` 覆盖规则。API Client 和 Kit 同源客户端自动注入子 Span。自定义请求在发送前注入头。仅向可信下游传递这些头，跨域时明确允许目标源。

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

## 验证与排查

使用下面的请求验证服务。响应中应看到同一条链路的 `4bf92f3577b34da6a3ce929d0e0e4736` 和独立的 `check-42`。在 Collector 查看服务端 Span 的父编号 `00f067aa0ba902b7`，再检查下游请求头中的新 Span 编号。上报失败时批处理队列最多缓存 2048 条，队列满后丢弃，告警限频，关闭最多等待 5 秒。

```bash
curl -i http://127.0.0.1:3000/health \
  -H 'traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' \
  -H 'X-Request-Id: check-42' -H 'X-Area: east'
```
