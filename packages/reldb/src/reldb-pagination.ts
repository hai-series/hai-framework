/**
 * @h-ai/reldb — 分页工具
 *
 * 数据库无关的分页参数规范化与结果构建工具。
 * @module reldb-pagination
 */

import type { PaginatedResult, PaginationOptions, PaginationOptionsInput } from '@h-ai/core'
import type { NormalizedPagination, PaginationOverrides } from './reldb-types.js'

import { paginationBinding, sqlCommand } from './reldb-wasm.js'

/**
 * 规范化分页参数
 *
 * 将用户输入的可选分页参数转换为带有默认值的完整分页对象，
 * 同时计算 SQL 所需的 offset 和 limit。
 *
 * 处理规则：
 * - page < 1 或未提供 → 使用 defaultPage（默认 1）
 * - pageSize < 1 或未提供 → 使用 defaultPageSize（默认 20）
 * - pageSize > maxPageSize → 截断为 maxPageSize（默认 200）
 * - offset = (page - 1) * pageSize
 *
 * @param options - 用户传入的分页参数（可选）
 * @param overrides - 覆盖默认分页参数（可选）
 * @returns 规范化后的分页参数（含 offset、limit）
 * @example 模块内部上下文
 * ```ts
 * const page = normalizePagination({ page: 2, pageSize: 10 })
 * void page.offset // 10
 * ```
 */
export function normalizePagination(
  options?: PaginationOptionsInput,
  overrides?: PaginationOverrides,
): NormalizedPagination {
  return paginationBinding(options, overrides)
}

/**
 * 构建分页结果
 *
 * 将查询结果和分页元数据组装为统一的分页响应结构。
 *
 * @param items - 当前页数据
 * @param total - 总记录数
 * @param pagination - 当前分页参数
 * @returns 标准分页结果对象
 * @example 模块内部上下文
 * ```ts
 * const result = buildPaginatedResult([{ id: 'u1' }], 1, { page: 1, pageSize: 20 })
 * void result.items
 * ```
 */
export function buildPaginatedResult<T>(
  items: T[],
  total: number,
  pagination: PaginationOptions,
): PaginatedResult<T> {
  // 直接透传分页元信息
  return {
    items,
    total,
    page: pagination.page,
    pageSize: pagination.pageSize,
  }
}

/**
 * 分页工具集合
 *
 * 提供分页参数规范化与结果构建能力，通过 `reldb.pagination` 访问。
 * @example 模块内部上下文
 * ```ts
 * const page = pagination.normalize({ page: 2, pageSize: 10 })
 * const result = pagination.build([{ id: 'u1' }], 1, page)
 * void result
 * ```
 */
export const pagination = {
  normalize: normalizePagination,
  build: buildPaginatedResult,
}

// ─── 计数解析 ───

let countFields: string[] | undefined

/**
 * 解析 COUNT 查询返回值
 *
 * 兼容不同驱动/SQL 的列别名与返回类型（`total` / `__total__` / `cnt` / 首列值）。
 * 支持 bigint 类型的安全转换。
 *
 * @param row - 查询返回行（可能为 null/undefined）
 * @returns 解析后的数值，无数据时返回 0
 * @example 模块内部上下文
 * ```ts
 * const count = parseCount({ cnt: '42' })
 * void count
 * ```
 */
export function parseCount(row: Record<string, unknown> | null | undefined): number {
  if (!row)
    return 0
  const key = (countFields ??= sqlCommand<string[]>('countFields', '')).find(name => name in row)
  // 驱动可能返回 bigint、字符串或 null，由 JS 做原位数值转换。
  return Number((key
    ? row[key]
    : Object.values(row)[0]) ?? 0)
}
