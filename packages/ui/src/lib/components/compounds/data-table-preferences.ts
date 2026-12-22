/** @h-ai/ui — 表格仅保存字段标识和排序方向，不保存行数据或显示文案。 */
import { readStoredValue, writeStoredValue } from '../../internal/browser-safety.js'

/**
 * 同一浏览器、同源、同一表格键共享的展示偏好。缺失项使用调用方声明的默认布局。
 *
 * @example 模块内部上下文
 * ```ts
 * const preferences: TablePreferences = { order: ['name', 'role'], hidden: ['role'], sort: { key: 'name', dir: 'asc' } }
 * ```
 */
export interface TablePreferences {
  /** 包含隐藏列的完整顺序。 */
  order?: string[]
  /** 隐藏列的字段标识。 */
  hidden?: string[]
  /** 用户最后一次点选的排序，恢复时仍须核对当前列是否允许排序。 */
  sort?: { key: string, dir: 'asc' | 'desc' }
}

/**
 * 将列偏好应用到最新的列定义。移除的键失效，新列按声明顺序追加，列集缩减时至少保留一列。
 * @param columns - 当前允许展示的列，键转成字符串后应唯一。
 * @param preferences - 组件内的偏好，包含暂时隐藏的列。
 * @returns 设置面板所需的完整列顺序、有效隐藏键和表格所需的可见列。
 * @example 模块内部上下文
 * ```ts
 * const { visibleColumns } = resolveTableColumns([{ key: 'name' }, { key: 'role' }], { hidden: ['role'] })
 * ```
 */
export function resolveTableColumns<T extends { key: PropertyKey }>(columns: T[], preferences: TablePreferences) {
  if (!preferences.order?.length && !preferences.hidden?.length) {
    return {
      orderedColumns: columns,
      hiddenKeys: new Set<string>(),
      visibleColumns: columns,
    }
  }

  const remaining = new Map(columns.map(col => [
    String(col.key),
    col,
  ]))
  const hiddenKeys = new Set(preferences.hidden?.filter(key => remaining.has(key)))
  if (hiddenKeys.size === columns.length)
    hiddenKeys.clear()

  // 列对象始终来自宿主，避免恢复过期的权限、文案或渲染回调。
  const orderedColumns: T[] = []
  for (const key of preferences.order ?? []) {
    const column = remaining.get(key)
    if (column) {
      orderedColumns.push(column)
      remaining.delete(key)
    }
  }
  orderedColumns.push(...remaining.values())
  const visibleColumns = orderedColumns.filter(col => !hiddenKeys.has(String(col.key)))
  return { orderedColumns, hiddenKeys, visibleColumns }
}

/** 只保留字符串标识，并按首次出现的位置去重。 */
function columnKeys(value: unknown): string[] {
  return Array.isArray(value)
    ? [
        ...new Set(value.filter((key): key is string => typeof key === 'string')),
      ]
    : []
}

/**
 * 读取并校验表格偏好，未开启、存储受限或内容损坏时返回空偏好。
 * @param key - 调用方提供的表格标识，不含组件前缀。
 * @returns 已校验的列标识和排序方向。
 * @example 模块内部上下文
 * ```ts
 * const hidden = readTablePreferences('users').hidden ?? []
 * ```
 */
export function readTablePreferences(key: string): TablePreferences {
  const raw = key && readStoredValue(`hai-ui:table:${key}`)
  if (!raw)
    return {}

  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object')
      return {}
    const sort = 'sort' in value && value.sort
    return {
      order: columnKeys('order' in value && value.order),
      hidden: columnKeys('hidden' in value && value.hidden),
      sort: sort && typeof sort === 'object' && 'key' in sort && typeof sort.key === 'string'
        && 'dir' in sort && (sort.dir === 'asc' || sort.dir === 'desc')
        ? { key: sort.key, dir: sort.dir }
        : undefined,
    }
  }
  catch {
    return {}
  }
}

/**
 * 受控表格在首次查询前读取已存排序，只接受当前业务允许的列。
 * @param preferencesKey - 与 DataTable 一致的表格键，空白键关闭读取。
 * @param sortableKeys - 当前服务端允许的排序字段，空数组不接受任何字段。
 * @returns 可用的字段和方向。未保存、字段失效、无浏览器存储或内容损坏时返回 undefined。
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * // 在发起用户列表查询前校验字段，缺少偏好时使用业务默认排序。
 * const saved = ui.readTableSort('users', ['username', 'createdAt'] as const)
 * const sortBy = saved?.key ?? 'createdAt'
 * const sortDirection = saved?.dir ?? 'desc'
 * ```
 */
export function readTableSort<K extends string>(preferencesKey: string, sortableKeys: readonly K[]): { key: K, dir: 'asc' | 'desc' } | undefined {
  const sort = readTablePreferences(preferencesKey.trim()).sort
  if (!sort)
    return undefined
  const key = sortableKeys.find(candidate => candidate === sort.key)
  return key === undefined
    ? undefined
    : { key, dir: sort.dir }
}

/**
 * 删除表格已存排序，保留列顺序与显隐。受控表格的当前排序和重新查询由宿主处理。
 * @param preferencesKey - 与 DataTable 一致的表格键，空白键跳过保存。
 * @returns 成功写入时返回 true。未启用或浏览器拒绝写入时返回 false。
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * // 点击查询重置时清除已存的用户排序，返回 false 时本次仍可按默认值查询。
 * const persisted = ui.clearTableSort('users')
 * ```
 */
export function clearTableSort(preferencesKey: string): boolean {
  return saveTablePreferences(preferencesKey.trim(), { sort: undefined })
}

/**
 * 仅合并本次交互改变的字段，避免列调整写回已由 CRUD 查询栏清除的排序。
 * @param key - 表格标识，空串表示不持久化。
 * @param changes - 要更新的偏好，传 undefined 清除对应字段。
 * @returns 是否成功写入，失败时组件仍保留本次交互的内存状态。
 * @example 模块内部上下文
 * ```ts
 * const saved = saveTablePreferences('users', { sort: undefined })
 * ```
 */
export function saveTablePreferences(key: string, changes: TablePreferences): boolean {
  if (!key)
    return false
  const preferences = {
    ...readTablePreferences(key),
    ...changes,
  }
  return writeStoredValue(`hai-ui:table:${key}`, JSON.stringify(preferences))
}
