import type { SpanExporter } from '@opentelemetry/sdk-trace'
import type { z } from 'zod'
import type { CoreConfig, HaiResult } from '../core-types.js'
import process from 'node:process'
import { context, ProxyTracerProvider, trace } from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { ExportResultCode } from '@opentelemetry/core'
import { TelemetryConfigSchema } from '../core-config.js'
import { err, HaiCommonError, HaiConfigError, ok } from '../core-types.js'
import { i18n } from '../i18n/core-i18n-utils.js'
import { config } from './core-function-config.node.js'
import { logger } from './core-function-logger.node.js'

let manager: AsyncLocalStorageContextManager | undefined
let attempted = false
let owned: { shutdown: () => Promise<void> } | undefined
let transition = Promise.resolve()

/**
 * 首次实际埋点时为无宿主的 Node 进程提供异步上下文。已注册的宿主始终优先。
 * @example 模块内部上下文
 * ```ts
 * ensureContextManager()
 * ```
 */
export function ensureContextManager() {
  if (attempted)
    return
  attempted = true
  const local = new AsyncLocalStorageContextManager()
  if (context.setGlobalContextManager(local))
    manager = local.enable()
}

function hostAvailable() {
  const provider = trace.getTracerProvider()
  return !(provider instanceof ProxyTracerProvider) || !!provider.getDelegateTracer('@h-ai/core')
}

function serialize(operation: () => Promise<HaiResult<void>>) {
  const result = transition.then(operation).catch(() => err(HaiCommonError.INTERNAL_ERROR, i18n.coreM('core_errorInternal')))
  transition = result.then(() => {})
  return result
}

async function start(input?: z.input<typeof TelemetryConfigSchema>): Promise<HaiResult<void>> {
  const settings = config.get<CoreConfig>('core')
  const options = input ?? settings?.telemetry
  if (!options?.enabled || owned || hostAvailable() || process.env.OTEL_SDK_DISABLED === 'true')
    return ok(undefined)
  const env = process.env
  const checked = TelemetryConfigSchema.safeParse({
    ...options,
    serviceName: env.OTEL_SERVICE_NAME || options.serviceName || settings?.name || 'hai',
    endpoint: env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || (env.OTEL_EXPORTER_OTLP_ENDPOINT
      ? `${env.OTEL_EXPORTER_OTLP_ENDPOINT.replace(/\/+$/, '')}/v1/traces`
      : options.endpoint),
    protocol: env.OTEL_EXPORTER_OTLP_TRACES_PROTOCOL || env.OTEL_EXPORTER_OTLP_PROTOCOL || options.protocol,
    sampleRatio: env.OTEL_TRACES_SAMPLER_ARG
      ? Number(env.OTEL_TRACES_SAMPLER_ARG)
      : options.sampleRatio,
  })
  if (!checked.success)
    return err(HaiConfigError.CONFIG_VALIDATION_ERROR, i18n.coreM('core_configValidationFailed'))
  const { serviceName, endpoint, protocol, sampleRatio } = checked.data
  const [sdk, resources, { OTLPTraceExporter }] = await Promise.all([
    import('@opentelemetry/sdk-trace'),
    import('@opentelemetry/resources'),
    protocol === 'http/json'
      ? import('@opentelemetry/exporter-trace-otlp-http')
      : import('@opentelemetry/exporter-trace-otlp-proto'),
  ])
  if (hostAvailable())
    return ok(undefined)
  // 标准 SDK 自行解析 OTEL_EXPORTER_OTLP[_TRACES]_HEADERS，框架不记录地址、凭证或原始异常。
  const delegate = new OTLPTraceExporter({ url: endpoint, timeoutMillis: 3000 })
  let warnedAt = 0
  // SDK 刷新失败时会跳过导出器的 shutdown，失败路径也必须释放连接。
  let closing: Promise<void> | undefined
  function closeExporter() {
    closing ??= delegate.shutdown()
    return closing
  }
  const exporter: SpanExporter = {
    export(spans, done) {
      delegate.export(spans, (result) => {
        if (result.code === ExportResultCode.FAILED && Date.now() - warnedAt >= 60000) {
          warnedAt = Date.now()
          logger.getLogger().warn('OTLP trace export failed')
        }
        done(result)
      })
    },
    shutdown: closeExporter,
  }
  const provider = new sdk.TracerProvider({
    resource: resources.resourceFromAttributes({ 'service.name': serviceName }),
    sampler: new sdk.ParentBasedSampler({
      root: new sdk.TraceIdRatioBasedSampler(sampleRatio),
    }),
    spanProcessors: [
      new sdk.BatchSpanProcessor({
        exporter,
        maxQueueSize: 2048,
        maxExportBatchSize: 256,
        scheduledDelayMillis: 1000,
        exportTimeoutMillis: 4000,
      }),
    ],
  })
  ensureContextManager()
  if (trace.setGlobalTracerProvider(provider)) {
    owned = {
      shutdown: () => provider.shutdown().finally(closeExporter),
    }
  }
  else {
    await provider.shutdown()
  }
  return ok(undefined)
}

async function stop(): Promise<HaiResult<void>> {
  const provider = owned
  owned = undefined
  if (provider)
    trace.disable()
  if (manager && !hostAvailable()) {
    context.disable()
    manager = undefined
    attempted = false
  }
  if (provider) {
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        provider.shutdown(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Telemetry shutdown timeout')), 5000)
        }),
      ])
    }
    finally {
      clearTimeout(timer)
    }
  }
  return ok(undefined)
}

/**
 * 默认关闭 OTLP 上报。宿主已注册 SDK 时沿用其采样、处理器和生命周期。
 * @example 模块内部上下文
 * ```ts
 * const result = await telemetry.init({ enabled: false })
 * if (result.success) await telemetry.close()
 * ```
 */
export const telemetry = {
  init: (options?: z.input<typeof TelemetryConfigSchema>) => serialize(() => start(options)),
  close: () => serialize(stop),
}
