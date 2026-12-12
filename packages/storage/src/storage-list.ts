/**
 * @h-ai/storage — Local 和 S3 共用的目录列表参数。
 * @module storage-list
 */

import type { HaiResult } from '@h-ai/core'
import type { ListOptions } from './storage-types.js'
import { core } from '@h-ai/core'
import { storageM } from './storage-i18n.js'
import { HaiStorageError } from './storage-types.js'

// Unicode 模式下代理对按完整码点匹配，只有孤立的代理项会落入此范围。
const UNPAIRED_SURROGATE = /[\uD800-\uDFFF]/u

/**
 * 列表输入和回执的字符串都必须能无损编码为 UTF-8。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const valid = isListString('reports/月次')
 * ```
 */
export function isListString(value: unknown): value is string {
  return typeof value === 'string' && !UNPAIRED_SURROGATE.test(value)
}

/**
 * 在读目录或发送 SDK 请求前校验分页参数，避免驱动静默截断或替换输入。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const page = normalizeListOptions({ prefix: 'reports/', maxKeys: 10 })
 * if (page.success) void page.data.delimiter
 * ```
 */
export function normalizeListOptions(options: ListOptions): HaiResult<{
  prefix: string
  delimiter: string
  maxKeys: number
  continuationToken?: string
}> {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return core.err(HaiStorageError.INVALID_LIST_OPTIONS, storageM('storage_listOptionsInvalid'))
  const { prefix = '', delimiter = '', maxKeys = 1000, continuationToken } = options
  if (!Number.isInteger(maxKeys) || maxKeys < 1 || maxKeys > 1000 || !isListString(prefix) || !isListString(delimiter)) {
    return core.err(HaiStorageError.INVALID_LIST_OPTIONS, storageM('storage_listOptionsInvalid'))
  }
  if (continuationToken !== undefined && (!isListString(continuationToken) || !continuationToken))
    return core.err(HaiStorageError.INVALID_LIST_OPTIONS, storageM('storage_listCursorInvalid'))
  return core.ok({
    prefix,
    delimiter,
    maxKeys,
    continuationToken,
  })
}
