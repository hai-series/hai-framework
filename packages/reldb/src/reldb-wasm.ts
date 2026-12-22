/** RelDB 的同步 WASM 传输协议。数据库句柄、行对象及回调由 Node 持有。 */
import type { PaginationOptionsInput } from '@h-ai/core'
import type { Transfer } from '../../wasm.js'
import type { NormalizedPagination, PaginationOverrides } from './reldb-types.js'
import { wasm } from '../../../rust/bindings/generated/sql.json'
import { nodeBinding } from '../../wasm.node.js'
import { reldbM } from './reldb-i18n.js'

const open = nodeBinding<Transfer & {
  sql_command: (length: number) => number
  pagination: (page: number, size: number, defaultPage: number, defaultSize: number, max: number) => number
}>(wasm, ['sql_command', 'pagination'])
let instance: ReturnType<typeof open> | undefined

/**
 * 按内部 ABI 传递方言元数据。传给数据库的用户值不进入此处。
 * @example 模块内部上下文
 * ```ts
 * const name = sqlCommand('quote', 'users')
 * ```
 */
export function sqlCommand<T = string>(operation: string, ...args: unknown[]): T {
  const { binding, io } = instance ??= open()
  const length = io.write(JSON.stringify([operation, ...args]))
  if (!binding.sql_command(length)) {
    if (operation === 'merge')
      throw new TypeError(reldbM('reldb_jsonPatchObjectRequired'))
    if (operation === 'createTable' || operation === 'addColumn')
      throw new TypeError(reldbM('reldb_mysqlForeignKeyActionInvalid'))
    throw new TypeError(reldbM('reldb_queryFailed'))
  }
  return io.read<T>()
}

/**
 * 分页直接传递数值，保留非有限输入的既有行为。
 * @example 模块内部上下文
 * ```ts
 * const page = paginationBinding({ page: 2 })
 * ```
 */
export function paginationBinding(options?: PaginationOptionsInput, overrides?: PaginationOverrides): NormalizedPagination {
  const { binding } = instance ??= open()
  const ptr = binding.pagination(options?.page ?? Number.NaN, options?.pageSize ?? Number.NaN, overrides?.defaultPage ?? Number.NaN, overrides?.defaultPageSize ?? Number.NaN, overrides?.maxPageSize ?? Number.NaN)
  const [page, pageSize, offset] = new Float64Array(binding.memory.buffer, ptr, 3)
  return {
    page,
    pageSize,
    offset,
    limit: pageSize,
  }
}
