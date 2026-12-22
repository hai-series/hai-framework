/**
 * @h-ai/core — Serv 与 Kit 共用的 Fetch CORS 策略。
 * @module core-function-cors
 */

import { textBinding } from '../core-text-wasm.js'

/**
 * 未指定方法时使用的浏览器 CORS 预检名单。
 * @example 模块内部上下文
 * ```ts
 * const methods = DEFAULT_HTTP_CORS_METHODS.join(", ")
 * ```
 */
export const DEFAULT_HTTP_CORS_METHODS = [
  'GET',
  'HEAD',
  'PUT',
  'PATCH',
  'POST',
  'DELETE',
  'OPTIONS',
] as const
/**
 * 未提供明确允许名单或浏览器请求头时使用的常见请求头。
 * @example 模块内部上下文
 * ```ts
 * const headers = DEFAULT_HTTP_CORS_HEADERS.join(", ")
 * ```
 */
export const DEFAULT_HTTP_CORS_HEADERS = [
  'Authorization',
  'Content-Type',
  'X-Requested-With',
  'X-Hai-Reauthentication',
  'X-Hai-Terminal',
] as const
/**
 * 默认预检缓存时间，以秒计。
 * @example 模块内部上下文
 * ```ts
 * const maxAgeSeconds = DEFAULT_HTTP_CORS_MAX_AGE
 * ```
 */
export const DEFAULT_HTTP_CORS_MAX_AGE = 86400
/**
 * 校验固定的完整站点路径，不接受相对部分、编码或通配。
 * @param value - 尚未通过路径校验的输入。
 * @returns 合法路径返回 true，并将值缩窄到绝对路径类型。
 * @example 模块内部上下文
 * ```ts
 * const mountedPath: unknown = '/partners/orders/a2a'
 * if (isHttpEndpointPath(mountedPath)) void mountedPath
 * ```
 */
export function isHttpEndpointPath(value: unknown): value is `/${string}` {
  return typeof value === 'string' && textBinding.http('endpoint', value)
}

/**
 * 校验 Header 字段名和 HTTP 方法使用的 token 语法。
 * @param value - 单个请求头名称或方法名。
 * @returns 成员合法时返回 true。
 * @example 模块内部上下文
 * ```ts
 * const accepted = ['Authorization', 'X-Request-Id'].every(isHttpToken)
 * ```
 */
export function isHttpToken(value: string): boolean {
  return textBinding.http('token', value)
}

/**
 * 校验显式完整来源，拒绝路径、用户信息、查询与不支持的协议。
 * @param origin - 配置中的单个来源，包含协议、主机和可选端口。
 * @returns 可规范化为完整来源时返回 true。
 * @example 模块内部上下文
 * ```ts
 * const allowed = isHttpCorsOrigin('https://console.orders.example.com')
 * const rejected = isHttpCorsOrigin('https://console.orders.example.com/reports')
 * ```
 */
export function isHttpCorsOrigin(origin: string): boolean {
  return normalizeOrigin(origin) !== undefined
}

/**
 * 宿主按 URL 标准解析端口及主机名，接受的协议由 Rust 限定。
 * @example 模块内部上下文
 * ```ts
 * const origin = normalizeOrigin('https://portal.example.com:443')
 * ```
 */
export function normalizeOrigin(origin: string): string | undefined {
  if (!textBinding.http('origin', origin))
    return undefined
  try {
    const url = new URL(origin)
    if (!url.hostname || url.username || url.password || !['', '/'].includes(url.pathname) || url.search || url.hash)
      return undefined
    return `${url.protocol}//${url.host}`
  }
  catch {
    return undefined
  }
}

/**
 * 拆分配置中的逗号分隔来源，移除每一项两侧的空白与空项。
 * @param origins - 尚未拆分的来源字符串。
 * @returns 待进一步校验的来源列表。
 * @example 模块内部上下文
 * ```ts
 * const origins = splitHttpCorsOrigins('capacitor://localhost, tauri://localhost')
 * const allowed = origins.every(isHttpCorsOrigin)
 * ```
 */
export function splitHttpCorsOrigins(origins: string): string[] {
  return origins.split(',').map(origin => origin.trim()).filter(Boolean)
}
