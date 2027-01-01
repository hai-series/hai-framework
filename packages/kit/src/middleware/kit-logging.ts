/**
 * @h-ai/kit — 日志中间件
 *
 * HTTP 请求日志中间件，记录请求/响应摘要（方法、路径、状态码、耗时）。
 * @module kit-logging
 */

import type { LoggingMiddlewareConfig, Middleware } from '../kit-types.js'
import { core } from '@h-ai/core'

/**
 * 创建日志中间件
 *
 * 以 `core.logger.trace` 级别记录请求进出信息，包含：
 * - 请求：method / path / queryParameterCount / userAgent / ip
 * - 响应：status / duration
 *
 * 请求正文、查询值和响应头不进入日志。
 *
 * @param config - 日志配置
 * @returns Middleware 实例
 * @example 模块内部上下文
 * ```ts
 * const middleware = loggingMiddleware({})
 * void middleware
 * ```
 */
export function loggingMiddleware(config: LoggingMiddlewareConfig = {}): Middleware {
  const { logBody = false } = config

  return async (context, next) => {
    const { event, requestId } = context
    const startTime = Date.now()

    // 安全获取客户端 IP，处理开发环境下可能的错误
    let clientIp = 'unknown'
    try {
      clientIp = event.getClientAddress?.() ?? 'unknown'
    }
    catch {
      // 开发环境下 getClientAddress 可能抛出错误
    }

    const logData: Record<string, unknown> = {
      requestId,
      method: event.request.method,
      path: event.url.pathname,
      // SvelteKit 预渲染禁止读取追踪 URL 的查询；日志只读原请求，不建立页面路由依赖。
      queryParameterCount: new URL(event.request.url).searchParams.size,
      userAgent: event.request.headers.get('user-agent'),
      ip: clientIp,
    }

    if (logBody)
      logData.hasBody = event.request.body !== null

    core.logger.trace('Incoming request', { ...logData })

    const response = await next()

    core.logger.trace('Request completed', {
      requestId,
      status: response.status,
      duration: Date.now() - startTime,
    })

    return response
  }
}
