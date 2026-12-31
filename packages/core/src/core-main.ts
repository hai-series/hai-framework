/**
 * @h-ai/core — Core 服务聚合（通用部分）
 *
 * 提供 Node.js 与浏览器共用的 core 对象结构。 所有功能统一通过 core 对象访问，确保 API 一致性。
 * @module core-main
 */

import type { CoreFunctions, CoreLogger, LoggerFunctions } from './core-types.js'
import { err, ok } from './core-types.js'
import { auth } from './functions/core-function-auth.js'
import { requestContext } from './functions/core-function-context.js'
import { error } from './functions/core-function-error.js'
import { id } from './functions/core-function-id.js'
import { observeLogs } from './functions/core-function-log-observer.js'
import { tracing } from './functions/core-function-tracing.js'
import { i18n } from './i18n/core-i18n-utils.js'
import { zodValidation } from './i18n/core-zod-mapper.js'
import { array as arrayUtils } from './utils/core-util-array.js'
import { async as asyncUtils } from './utils/core-util-async.js'
import { createNotInitializedKit, requiresSharedState } from './utils/core-util-module.js'
import { object as objectUtils } from './utils/core-util-object.js'
import { createRuntime } from './utils/core-util-runtime.js'
import { sanitize as sanitizeUtils } from './utils/core-util-sanitize.js'

import { string as stringUtils } from './utils/core-util-string.js'
import { time as timeUtils } from './utils/core-util-time.js'
import { typeUtils } from './utils/core-util-type.js'

// ─── Core 对象工厂 ───

/**
 * 创建 Core 对象（通用内核）。
 * @param loggerFns - 平台特定的 Logger 函数集合
 * @returns core 对象（不含平台扩展）
 * @example 模块内部上下文
 * ```ts
 * function createPlatformCore(platform: LoggerFunctions): CoreFunctions {
 *   const tools = createCore(platform)
 *   tools.logger.info('Core ready')
 *   return tools
 * }
 * ```
 */
export function createCore(loggerFns: LoggerFunctions): CoreFunctions {
  let cachedCoreLogger: CoreLogger | null = null

  const buildCoreLogger = (): CoreLogger => {
    return {
      trace: (msg, ctx) => loggerFns.getLogger().trace(msg, ctx),
      debug: (msg, ctx) => loggerFns.getLogger().debug(msg, ctx),
      info: (msg, ctx) => loggerFns.getLogger().info(msg, ctx),
      warn: (msg, ctx) => loggerFns.getLogger().warn(msg, ctx),
      error: (msg, ctx) => loggerFns.getLogger().error(msg, ctx),
      fatal: (msg, ctx) => loggerFns.getLogger().fatal(msg, ctx),
      child: ctx => loggerFns.getLogger().child(ctx),
      create: loggerFns.createLogger,
      configure: loggerFns.configureLogger,
      setLevel: loggerFns.setLogLevel,
      getLevel: loggerFns.getLogLevel,
      observe: observeLogs,
    }
  }

  return {
    ok,
    err,
    auth,
    context: requestContext,
    tracing,
    // ─── Logger ───

    /**
     * 默认 Logger（懒加载单例），同时提供 create / configure / setLevel / getLevel 管理方法。
     *
     * @example
     * ```ts
     * core.logger.info('booting')
     * core.logger.configure({ level: 'debug' })
     * core.logger.setLevel('warn')
     * const level = core.logger.getLevel()
     * const db = core.logger.create({ name: 'db' })
     * ```
     */
    get logger(): CoreLogger {
      if (!cachedCoreLogger) {
        cachedCoreLogger = buildCoreLogger()
      }
      return cachedCoreLogger
    },

    // ─── i18n 国际化工具 ───

    /**
     * 国际化工具集合。
     *
     * @example
     * ```ts
     * // 配置浏览器语言或服务端启动默认值
     * core.i18n.setGlobalLocale('en-US')
     *
     * // Node 请求应包裹实际异步处理过程
     * await core.i18n.runWithLocale('zh-CN', () => handleRequest())
     * // 获取当前请求语言或应用默认语言
     * core.i18n.getGlobalLocale()
     *
     * // 创建消息获取器（读取全局 locale）
     * const getMessage = core.i18n.createMessageGetter(messages)
     * getMessage('hello')
     * ```
     */
    i18n,

    /**
     * Zod 校验错误 → i18n 消息映射工具（kit / serv / api-client 共享）。
     *
     * 调用方注入自己的 `ZodMessageGetter`，把统一的校验消息 key 映射到本模块的 i18n 字典。
     *
     * @example
     * ```ts
     * import { core } from '@h-ai/core'
     *
     * const errors = core.zodValidation.mapZodErrorToFormErrors(zodError, getMessage)
     * ```
     */
    zodValidation,

    // ─── ID ───

    /**
     * ID 生成工具。
     *
     * @example
     * ```ts
     * const id = core.id.generate()
     * const uuid = core.id.uuid()
     * ```
     */
    id,

    // ─── 工具函数（命名空间方式） ───

    /**
     * 类型检查工具。
     *
     * @example
     * ```ts
     * core.typeUtils.isDefined(value)
     * ```
     */
    typeUtils,

    /**
     * 对象操作工具。
     *
     * @example
     * ```ts
     * core.object.deepMerge(a, b)
     * ```
     */
    object: objectUtils,

    /**
     * 脱敏工具。
     *
     * @example
     * ```ts
     * core.sanitize.sanitizeSensitiveFields({ password: 'secret' })
     * ```
     */
    sanitize: sanitizeUtils,

    /**
     * 字符串操作工具。
     *
     * @example
     * ```ts
     * core.string.capitalize('hello')
     * ```
     */
    string: stringUtils,

    /**
     * 数组操作工具。
     *
     * @example
     * ```ts
     * core.array.unique([1, 1, 2])
     * ```
     */
    array: arrayUtils,

    /**
     * 异步操作工具。
     *
     * @example
     * ```ts
     * await core.async.delay(100)
     * ```
     */
    async: asyncUtils,

    /**
     * 时间操作工具。
     *
     * @example
     * ```ts
     * core.time.formatDate(new Date())
     * ```
     */
    time: timeUtils,

    // ─── 模块基础能力 ───

    /**
     * 错误工具（统一入口）。
     *
     * 提供错误定义生成与错误实例创建方法，支持跨模块统一的错误码和 HTTP 状态映射。
     *
     * @example
     * ```ts
     * // 为模块生成标准错误定义
     * const DbError = core.error.buildHaiErrorsDef('db', {
     *   CONNECTION_FAILED: '101:500',
     *   QUERY_TIMEOUT: '102:504',
     * })
     *
     * // 创建错误实例（带上下文信息）
     * const err = core.error.buildHaiErrorInst(
     *   DbError.CONNECTION_FAILED,
     *   'Unable to connect to PostgreSQL',
     *   originalError,
     *   'Please check database connection string'
     * )
     * ```
     */
    error,

    /**
     * 模块基础工具集。
     *
     * 提供各模块共用的未初始化错误处理等基础能力。
     *
     * @example
     * ```ts
     * const notInitialized = core.module.createNotInitializedKit(
     *   HaiDbError.NOT_INITIALIZED,
     *   () => dbM('db_notInitialized'),
     * )
     * ```
     */
    module: {
      createRuntime,
      createNotInitializedKit,
      requiresSharedState,
    },
  }
}
