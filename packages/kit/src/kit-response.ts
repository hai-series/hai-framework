/**
 * @h-ai/kit — API 响应工具
 *
 * 标准化 API 响应工具集，统一 `{ success, data?, error?, requestId? }` 结构。
 * 提供成功响应（ok / created / noContent）、错误响应
 * （badRequest / unauthorized / forbidden / notFound / conflict / validationError / internalError）
 * 以及重定向响应。
 * @module kit-response
 */

import type { HaiError, HaiResult } from '@h-ai/core'
import type { ApiResponse } from './kit-types.js'
import { core, HaiCommonError } from '@h-ai/core'
import { kitM } from './kit-i18n.js'

/**
 * 创建 200 成功响应
 *
 * @param data - 响应数据，序列化为 JSON
 * @param requestId - 可选请求 ID，用于链路追踪
 * @returns `{ success: true, data, requestId }` 格式的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.ok({ id: 'article_1' })
 * void response.status
 * ```
 */
export function ok<T>(data: T, requestId?: string): Response {
  const response: ApiResponse<T> = {
    success: true,
    data,
    requestId,
  }

  return new Response(JSON.stringify(response), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * 创建 201 资源创建成功响应
 *
 * @param data - 新创建的资源数据
 * @param requestId - 可选请求 ID
 * @returns `{ success: true, data }` 格式的 JSON Response（status 201）
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.created({ id: 'article_1' })
 * void response.status
 * ```
 */
export function created<T>(data: T, requestId?: string): Response {
  const response: ApiResponse<T> = {
    success: true,
    data,
    requestId,
  }

  return new Response(JSON.stringify(response), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  })
}

/**
 * 创建 204 无内容响应
 *
 * 通常用于 DELETE 成功或无返回值的更新操作。
 *
 * @returns 空 body、status 204 的 Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.noContent()
 * void response.status
 * ```
 */
export function noContent(): Response {
  return new Response(null, { status: 204 })
}

/**
 * 创建自定义错误响应
 *
 * @param code - 错误码（如 `'CUSTOM_ERROR'`）
 * @param message - 人可读错误消息
 * @param status - HTTP 状态码，默认 400
 * @param requestId - 可选请求 ID
 * @param details - 显式公开的业务详情；不要传原始异常、SQL、输入值或内部上下文
 * @returns `{ success: false, error: { code, message, details } }` 格式的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.error('ARTICLE_MISSING', 'Article missing', 404)
 * void response.status
 * ```
 */
export function error(
  code: HaiError['code'],
  message: string,
  status = 400,
  requestId?: string,
  details?: unknown,
): Response {
  const safe = core.error.toPublic({ code, message, httpStatus: status })
  const safeStatus = safe.httpStatus ?? 500
  const logContext = { traceId: safe.traceId, errorCode: safe.code, status: safeStatus }
  if (safeStatus >= 500) {
    core.logger.error('API request failed', {
      ...logContext,
      error: { code, message, httpStatus: status },
    })
  }
  else {
    core.logger.debug('API request failed', logContext)
  }
  const response: ApiResponse = {
    success: false,
    error: {
      code: String(safe.code),
      message: safe.message,
      traceId: safe.traceId,
      httpStatus: safeStatus,
      details: safeStatus < 500
        ? core.sanitize.sanitizeSensitiveFields(details)
        : undefined,
    },
    requestId: requestId && /^[\w.:-]{1,128}$/.test(requestId)
      ? requestId
      : core.context.get().requestId,
  }

  return new Response(JSON.stringify(response), {
    status: safeStatus,
    headers: {
      'Content-Type': 'application/json',
      ...core.tracing.responseHeaders(safe.traceId!),
    },
  })
}

/**
 * 创建 400 Bad Request 响应
 *
 * @param message - 错误消息
 * @param requestId - 可选请求 ID
 * @param details - 可选额外详情
 * @returns error code 为 `HaiCommonError.INVALID_REQUEST.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.badRequest('Invalid article')
 * void response.status
 * ```
 */
export function badRequest(message: string, requestId?: string, details?: unknown): Response {
  return error(HaiCommonError.INVALID_REQUEST.code, message, 400, requestId, details)
}

/**
 * 创建 401 Unauthorized 响应
 *
 * @param message - 错误消息，默认 `'Authentication required'`
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.UNAUTHORIZED.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.unauthorized()
 * void response.status
 * ```
 */
export function unauthorized(message?: string, requestId?: string): Response {
  return error(HaiCommonError.UNAUTHORIZED.code, message ?? kitM('kit_authRequired'), 401, requestId)
}

/**
 * 创建 403 Forbidden 响应
 *
 * @param message - 错误消息，默认 `'Access denied'`
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.FORBIDDEN.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.forbidden()
 * void response.status
 * ```
 */
export function forbidden(message?: string, requestId?: string): Response {
  return error(HaiCommonError.FORBIDDEN.code, message ?? kitM('kit_accessDenied'), 403, requestId)
}

/**
 * 创建 404 Not Found 响应
 *
 * @param message - 错误消息，默认 `'Resource not found'`
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.NOT_FOUND.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.notFound()
 * void response.status
 * ```
 */
export function notFound(message?: string, requestId?: string): Response {
  return error(HaiCommonError.NOT_FOUND.code, message ?? kitM('kit_resourceNotFound'), 404, requestId)
}

/**
 * 创建 409 Conflict 响应
 *
 * @param message - 冲突描述（如重复创建等）
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.CONFLICT.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.conflict('Already updated')
 * void response.status
 * ```
 */
export function conflict(message: string, requestId?: string): Response {
  return error(HaiCommonError.CONFLICT.code, message, 409, requestId)
}

/**
 * 创建 422 Unprocessable Entity 响应（验证错误）
 *
 * @param errors - 字段级别的验证错误列表
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.VALIDATION_ERROR.code`，cause 仅包含 field/message
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.validationError([{ field: 'title', message: 'Title is required' }])
 * void response.status
 * ```
 */
export function validationError(
  errors: Array<{ field: string, message: string }>,
  requestId?: string,
): Response {
  return fromError({
    ...HaiCommonError.VALIDATION_ERROR,
    message: kitM('kit_validationFailed'),
    httpStatus: 422,
    cause: errors,
  }, requestId)
}

/**
 * 创建 500 Internal Server Error 响应
 *
 * @param message - 错误消息，默认 `'Internal server error'`
 * @param requestId - 可选请求 ID
 * @returns error code 为 `HaiCommonError.INTERNAL_ERROR.code` 的 JSON Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.internalError()
 * void response.status
 * ```
 */
export function internalError(message?: string, requestId?: string): Response {
  return error(HaiCommonError.INTERNAL_ERROR.code, message ?? kitM('kit_internalError'), 500, requestId)
}

/**
 * 创建重定向响应
 *
 * @param url - 目标 URL
 * @param status - HTTP 状态码，默认 302；常用 303（POST 后重定向）
 * @returns 带 `Location` 头的空 body Response
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.redirect('/articles', 303)
 * void response.status
 * ```
 */
export function redirect(url: string, status: 301 | 302 | 303 | 307 | 308 = 302): Response {
  return new Response(null, {
    status,
    headers: { Location: url },
  })
}

// ─── HaiResult → Response 转换 ───

/**
 * 将 HaiResult<T> 转换为标准 API Response
 *
 * 成功时返回 200 ok(data)，失败时从 error 对象中提取 code、message，
 * 并根据 httpStatusMap 或错误定义映射 HTTP 状态码；未知状态按 500 安全处理。
 *
 * @param result - core HaiResult 对象（{ success, data } 或 { success: false, error }）
 * @param httpStatusMap - 模块导出的错误码 → HTTP 状态码映射表（如 IamErrorHttpStatus）
 * @param requestId - 可选请求 ID，用于链路追踪
 * @returns 标准化 JSON Response
 * @example
 * ```ts
 * import { HaiCommonError, type HaiResult, core } from '@h-ai/core'
 * import { kit } from '@h-ai/kit'
 *
 * function respond(result: HaiResult<{ id: string }>): Response {
 *   return kit.response.fromResult(result)
 * }
 * const response = kit.response.fromResult(core.err(HaiCommonError.NOT_FOUND, 'Article missing'))
 * void response.status
 * ```
 */
export function fromResult<T>(
  result: HaiResult<T>,
  httpStatusMap?: Record<number | string, number>,
  requestId?: string,
): Response {
  if (result.success) {
    return ok(result.data, requestId)
  }

  const status = httpStatusMap?.[result.error.code] ?? (typeof result.error.httpStatus === 'number'
    ? result.error.httpStatus
    : 500)
  return fromError({ ...result.error, httpStatus: status }, requestId)
}

/**
 * 按模块错误的 HTTP 状态构建安全的统一 API 错误响应。
 * @param haiError - 包含 code、message 和可选 httpStatus 的模块错误。
 * @param requestId - 可选的请求追踪标识。
 * @returns 包含统一错误结构和对应 HTTP 状态的 Response。
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const response = kit.response.fromError({ code: 'app:articles:001', message: 'Article missing', httpStatus: 404 })
 * void response.status
 * ```
 */
export function fromError(
  haiError: HaiError,
  requestId?: string,
): Response {
  const safe = core.error.toPublic(haiError)
  const logContext = { traceId: safe.traceId, errorCode: safe.code, status: safe.httpStatus }
  if ((safe.httpStatus ?? 500) >= 500)
    core.logger.error('API operation failed', { ...logContext, error: haiError })
  else
    core.logger.debug('API operation failed', logContext)
  // 已经过公开边界过滤，直接保留安全字段；再次调用 error 会丢失校验详情并重复记日志。
  const response: ApiResponse = {
    success: false,
    error: {
      ...safe,
      code: String(safe.code),
      httpStatus: safe.httpStatus ?? 500,
    },
    requestId: requestId && /^[\w.:-]{1,128}$/.test(requestId)
      ? requestId
      : core.context.get().requestId,
  }
  return new Response(JSON.stringify(response), {
    status: safe.httpStatus ?? 500,
    headers: {
      'Content-Type': 'application/json',
      ...core.tracing.responseHeaders(safe.traceId!),
    },
  })
}
