/**
 * @h-ai/core — Logger（Node.js 版本，基于 pino）
 *
 * 提供统一的日志接口，Node.js 环境使用 pino 实现。
 * @module core-function-logger.node
 */

import type { LogContext, LogFormat, Logger, LoggerFunctions, LoggerOptions, LoggingConfig, LogLevel } from '../core-types.js'

import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import process from 'node:process'
import pino from 'pino'
import { sanitize } from '../utils/core-util-sanitize.js'
import { requestContext } from './core-function-context.js'
import { emitLogRecord, requestLogContext, sanitizeLogFields } from './core-function-log-observer.js'

// ESM 场景下通过 createRequire 复用 CommonJS 的 resolve 能力，用来探测可选依赖是否存在。
const nodeRequire = createRequire(import.meta.url)

if (process.platform === 'win32' && process.stdout.isTTY) {
  try {
    // 强制切换控制台代码页为 UTF-8（避免 GBK/GB2312 导致的乱码）
    execSync('chcp 65001 > nul', { stdio: 'ignore' })

    // 设置 stdout/stderr 编码为 UTF-8
    if (process.stdout.setDefaultEncoding) {
      process.stdout.setDefaultEncoding('utf8')
    }
    if (process.stderr.setDefaultEncoding) {
      process.stderr.setDefaultEncoding('utf8')
    }

    // 仅调整当前终端，不改写调用方语言或子进程编码环境。
  }
  // eslint-disable-next-line unused-imports/no-unused-vars
  catch (_e) {
    // 忽略错误，某些环境可能不支持
  }
}

// ─── 全局配置 ───

/** 全局日志级别（默认 'info'） */
let globalLevel: LogLevel = 'info'

/** 全局日志格式（默认 'pretty'，适合开发环境） */
let globalFormat: LogFormat = 'pretty'

/** 全局默认上下文（每条日志自动附带） */
let globalContext: Record<string, unknown> = {}

/** 全局脱敏字段路径列表（如 ['password', 'token']） */
let globalRedact: string[] = []

/** 格式和脱敏规则变化时，已有 Logger 在下次输出时更新底层实例。 */
let outputRevision = 0

/** 默认 Logger 单例缓存 */
let defaultLogger: Logger | null = null

/**
 * 配置全局 Logger 选项。
 *
 * @param config - 日志配置
 *
 * @example
 * ```ts
 * logger.configureLogger({ level: 'debug' })
 * ```
 */
function configureLogger(config: Partial<LoggingConfig>): void {
  if (config.level)
    globalLevel = config.level
  if (config.format) {
    globalFormat = config.format
    outputRevision++
  }
  if (config.context) {
    globalContext = {
      ...globalContext,
      ...config.context,
    }
  }
  if (config.redact) {
    globalRedact = [...config.redact]
    outputRevision++
  }
}

/**
 * 设置全局日志级别。
 *
 * @param level - 日志级别
 *
 * @example
 * ```ts
 * logger.setLogLevel('warn')
 * ```
 */
function setLogLevel(level: LogLevel): void {
  globalLevel = level
}

/**
 * 获取当前全局日志级别。
 *
 * @example
 * ```ts
 * const level = logger.getLogLevel()
 * ```
 */
function getLogLevel(): LogLevel {
  return globalLevel
}

function sanitizeLogContext(ctx?: LogContext): LogContext | undefined {
  if (!ctx || Object.keys(ctx).length === 0) {
    return ctx
  }

  return sanitizeLogFields(ctx, globalRedact)
}

// ─── Logger 实现 ───

/**
 * 包装 pino 实例为统一 Logger 接口。
 *
 * 将 pino 的原生方法映射为 Logger 接口，自动合并上下文。
 *
 * @param resolvePino - 当前配置对应的 pino 实例
 * @param resolveContext - 当前基础上下文（会与每次调用时的 ctx 合并）
 * @returns 统一 Logger 实例
 */
function wrapPino(resolvePino: () => pino.Logger, resolveContext: () => Record<string, unknown>): Logger {
  const write = (level: LogLevel, message: string, ctx?: LogContext): void => {
    const output = resolvePino()
    if (!output.isLevelEnabled(level))
      return
    const context = sanitizeLogContext({
      ...resolveContext(),
      ...ctx,
      ...requestLogContext(),
    }) ?? {}
    message = sanitize.sanitizeText(message)
    output[level](context, message)
    if (!requestContext.get().suppressLogObservers) {
      emitLogRecord({
        timestamp: Date.now(),
        level,
        message,
        context,
      })
    }
  }
  return {
    trace(message: string, ctx?: LogContext) {
      write('trace', message, ctx)
    },
    debug(message: string, ctx?: LogContext) {
      write('debug', message, ctx)
    },
    info(message: string, ctx?: LogContext) {
      write('info', message, ctx)
    },
    warn(message: string, ctx?: LogContext) {
      write('warn', message, ctx)
    },
    error(message: string, ctx?: LogContext) {
      write('error', message, ctx)
    },
    fatal(message: string, ctx?: LogContext) {
      write('fatal', message, ctx)
    },
    child(childContext: Record<string, unknown>): Logger {
      // 只保存本地上下文，输出时继承父级的当前配置；不绑定旧 pino child。
      return wrapPino(resolvePino, () => ({
        ...resolveContext(),
        ...childContext,
      }))
    },
  }
}

/**
 * 创建 Logger 实例。
 *
 * @param options - Logger 选项
 * @returns Logger 实例
 *
 * @example
 * ```ts
 * const appLogger = logger.createLogger({ name: 'api', level: 'info' })
 * appLogger.info('ready')
 * ```
 */
function createLogger(options: LoggerOptions = {}): Logger {
  const localOptions = {
    ...options,
    context: { ...options.context },
  }
  let revision = outputRevision
  let output = createPinoOutput(localOptions)
  const resolvePino = (): pino.Logger => {
    if (revision !== outputRevision) {
      const updated = createPinoOutput(localOptions)
      output.close()
      output = updated
      revision = outputRevision
    }
    const level = localOptions.level ?? globalLevel
    if (output.instance.level !== level)
      output.instance.level = level
    return output.instance
  }
  return wrapPino(resolvePino, () => ({
    ...globalContext,
    ...localOptions.context,
  }))
}

/** 底层输出只负责格式和脱敏；已有包装在输出时应用当前全局配置。 */
function createPinoOutput(options: LoggerOptions): { instance: pino.Logger, close: () => void } {
  const level = options.level ?? globalLevel
  const format = options.format ?? globalFormat

  // 先构造一份与输出介质无关的基础配置，后面再按 transport 能力决定是否启用 pretty。
  const pinoOptions: pino.LoggerOptions = {
    level,
    name: options.name,
    formatters: {
      level: label => ({ level: label }),
    },
  }

  // redact 支持
  if (globalRedact.length > 0) {
    pinoOptions.redact = {
      paths: globalRedact,
      censor: '[REDACTED]',
    }
  }

  let pinoInstance: pino.Logger
  let transport: ReturnType<typeof pino.transport> | undefined

  if (format === 'pretty' && isPrettyTransportAvailable()) {
    // 只有在 pino-pretty 可解析时才挂载 transport，避免可选依赖缺失直接导致 logger 初始化失败。
    try {
      transport = pino.transport({
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      })
      pinoInstance = pino(pinoOptions, transport)
      // 日志 worker 不拥有应用生命周期；启动失败时仍由 pino 的退出钩子同步排空日志。
      // pino 的 ThreadStream 声明未包含运行时 unref，使用能力检查兼容该声明。
      if ('unref' in transport && typeof transport.unref === 'function')
        transport.unref()
    }
    catch (error) {
      // 其他初始化异常应重新抛出，便于排查
      if (isPrettyTransportUnavailable(error)) {
        pinoInstance = pino(pinoOptions)
      }
      else {
        throw error
      }
    }
  }
  else {
    pinoInstance = pino(pinoOptions)
  }

  return {
    instance: pinoInstance,
    close: () => transport?.end(),
  }
}

function isPrettyTransportAvailable(): boolean {
  try {
    // pino-pretty 是可选依赖，这里用 resolve 做能力探测，避免在缺失场景下直接 import 失败。
    nodeRequire.resolve('pino-pretty')
    return true
  }
  catch {
    return false
  }
}

function isPrettyTransportUnavailable(error: unknown): boolean {
  const message
    = error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : ''

  const normalized = message.toLowerCase()

  return normalized.includes('pino-pretty')
    && (normalized.includes('cannot find module')
      || normalized.includes('unable to determine transport target')
      || normalized.includes('cannot load')
      || normalized.includes('not found'))
}

// ─── 默认 Logger 实例 ───

/**
 * 获取默认 Logger 实例（单例）。
 *
 * @example
 * ```ts
 * const defaultLogger = logger.getLogger()
 * ```
 */
function getLogger(): Logger {
  if (!defaultLogger) {
    defaultLogger = createLogger()
  }
  return defaultLogger
}

// ─── 对外出口 ───

/**
 * Node.js Logger 函数集合。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const logger = core.logger.create({ name: 'orders' })
 * logger.info('Order created', { orderId: 'order-1' })
 * ```
 */
export const logger: LoggerFunctions = {
  configureLogger,
  setLogLevel,
  getLogLevel,
  createLogger,
  getLogger,
}
