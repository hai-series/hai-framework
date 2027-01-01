/**
 * @h-ai/kit — CRUD 操作定义
 *
 * 声明式 CRUD 资源定义工厂函数。
 * @module kit-crud
 */

import type {
  CrudFieldDef,
  CrudFieldOptions,
  CrudOperations,
  CrudResourceDef,
  CrudTableColumn,
  CrudText,
} from './kit-crud-types.js'

/**
 * 在渲染资源列或表单字段时获取文案。
 * @param text - 已有字符串，或按当前语言提供字符串的回调
 * @returns 用于界面显示的文案
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * // 表格渲染时读取库存列的当前文案。
 * const stockHeading = kit.crud.resolveText(() => 'In stock')
 * void stockHeading
 * ```
 */
export const resolveText: (text: CrudText) => string = (text) => {
  return typeof text === 'function'
    ? text()
    : text
}

/**
 * 按 order 排序字段
 */
function sortFields(fields: CrudFieldDef[]): CrudFieldDef[] {
  return [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
}

/**
 * 在渲染筛选器或表单时获取资源选项。
 * @param options - 固定选项列表、返回选项的回调，或未配置
 * @returns 可供选择的列表，未配置时返回空列表
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * // 商品筛选器以显示标签和发布状态组成选项。
 * const publishedOptions = kit.crud.resolveOptions([{ label: 'Published', value: true }])
 * void publishedOptions
 * ```
 */
export const resolveOptions: (options: CrudFieldOptions | undefined) => Array<{ label: string, value: string | number | boolean }> = (options) => {
  if (!options)
    return []
  return typeof options === 'function'
    ? options()
    : options
}

/**
 * 定义 CRUD 资源
 *
 * 返回 CrudOperations 对象，包含字段过滤、列构建和 API 代理等能力。
 * 与 @h-ai/ui 的 CrudPage 组件配合使用。
 *
 * @param resource - 资源定义
 * @returns CRUD 操作对象
 * @example
 * ```ts
 * import { type CrudApiDef, kit } from '@h-ai/kit'
 *
 *
 *
 * function articleResource(api: CrudApiDef<{ id: string, title: string }>) {
 *   return kit.crud.define({ name: 'article', label: 'Articles', fields: [{ id: 'title', label: 'Title', type: 'string' }], api })
 * }
 * ```
 */
export const defineCrud: <T = Record<string, unknown>>(resource: CrudResourceDef<T>) => CrudOperations<T> = (resource) => {
  const fields = resource.fields

  function getListFields(): CrudFieldDef[] {
    return sortFields(fields.filter(f => f.inList !== false))
  }

  function getFilterFields(): CrudFieldDef[] {
    return sortFields(fields.filter(f => f.filterable === true))
  }

  function getCreateFields(): CrudFieldDef[] {
    return sortFields(fields.filter(f => f.inCreate !== false))
  }

  function getEditFields(): CrudFieldDef[] {
    return sortFields(fields.filter(f => f.inEdit !== false))
  }

  function getDetailFields(): CrudFieldDef[] {
    return sortFields(fields.filter(f => f.inDetail !== false))
  }

  function toTableColumns(): CrudTableColumn[] {
    return getListFields().map(f => ({
      key: f.id,
      label: resolveText(f.label),
      width: f.width,
      align: f.align,
      render: f.render
        ? (item: Record<string, unknown>) => f.render!(item[f.id], item)
        : undefined,
    }))
  }

  function getDefaultValues(): Record<string, unknown> {
    const defaults: Record<string, unknown> = {}
    for (const f of fields) {
      if (f.defaultValue !== undefined) {
        defaults[f.id] = f.defaultValue
      }
      else if (f.type === 'boolean' || f.type === 'checkbox') {
        defaults[f.id] = false
      }
      else if (f.type === 'multi-select') {
        defaults[f.id] = []
      }
      else if (f.type === 'number') {
        defaults[f.id] = undefined
      }
      else {
        defaults[f.id] = ''
      }
    }
    return defaults
  }

  return {
    resource,
    getListFields,
    getFilterFields,
    getCreateFields,
    getEditFields,
    getDetailFields,
    toTableColumns,
    getDefaultValues,
    api: resource.api,
  }
}
