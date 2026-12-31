import type { CrudFieldDef, CrudOption } from './crud-controller.svelte.js'
import { uiM } from '../../../messages.js'

/**
 * 读取静态或动态的 CRUD 选项。
 * @param options - 字段的选项或选项工厂。
 * @returns 当前可用选项。
 *
 * @example 模块内部上下文
 * ```ts
 * const list = resolveOptions(() => [{ label: '待审核', value: 'pending' }])
 * ```
 */
export function resolveOptions(options?: CrudFieldDef['options']): CrudOption[] {
  if (!options)
    return []
  return typeof options === 'function'
    ? options()
    : options
}

/**
 * 名片和详情共用选项标签、日期、布尔值与缺失值的显示规则。
 * @param field - 字段类型和可选项。
 * @param field.type - 字段类型。
 * @param field.options - 选项或选项工厂。
 * @param value - 当前记录中的字段值。
 * @returns 可直接显示的纯文本。
 *
 * @example 模块内部上下文
 * ```ts
 * const text = formatCrudValue({ type: 'number' }, 0)
 * ```
 */
export function formatCrudValue(field: { type: string, options?: CrudFieldDef['options'] }, value: unknown): string {
  if (value === null || value === undefined)
    return uiM('crud_detail_empty')

  if (field.type === 'select' || field.type === 'radio') {
    const opts = resolveOptions(field.options)
    const found = opts.find(o => String(o.value) === String(value))
    return found?.label ?? String(value)
  }

  if (field.type === 'multi-select' && Array.isArray(value)) {
    const opts = resolveOptions(field.options)
    return value.map((v) => {
      const found = opts.find(o => String(o.value) === String(v))
      return found?.label ?? String(v)
    }).join(', ')
  }

  if (field.type === 'boolean' || field.type === 'checkbox') {
    return value ? '✓' : '✗'
  }

  if (field.type === 'date' && (typeof value === 'string' || typeof value === 'number' || value instanceof Date)) {
    return new Date(value as string | number).toLocaleDateString()
  }
  if (field.type === 'datetime' && (typeof value === 'string' || typeof value === 'number' || value instanceof Date)) {
    return new Date(value as string | number).toLocaleString()
  }

  return String(value)
}
