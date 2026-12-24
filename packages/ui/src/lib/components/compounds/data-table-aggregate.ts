/**
 * 表尾统计按列声明，读取未经过 render 和插槽格式化的原始值。
 * @example 模块内部上下文
 * ```ts
 * const methods: TableAggregate[] = ['count', 'sum', 'avg']
 * ```
 */
export type TableAggregate = 'count' | 'sum' | 'avg' | 'min' | 'max'

/**
 * 每个字段只扫描一次。计数包含零和布尔值，数值运算只接受有限数字。
 * @param data - 当前表格收到的记录。
 * @param key - 原始字段。
 * @param methods - 统计项，保留声明顺序并去重。
 * @returns 统计值。没有有效数字时数值类统计为空，避免把缺失值当成零。
 * @example 模块内部上下文
 * ```ts
 * const totals = aggregateColumn([{ quantity: 2 }, { quantity: 4 }], 'quantity', ['sum', 'avg'])
 * ```
 */
export function aggregateColumn<T>(data: readonly T[], key: keyof T, methods: TableAggregate | readonly TableAggregate[]) {
  const requested = new Set(typeof methods === 'string'
    ? [methods]
    : methods)
  let count = 0
  let numeric = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  for (const row of data) {
    const value = row[key]
    if (value == null || (typeof value === 'string' && !value.trim()) || (typeof value === 'number' && !Number.isFinite(value)))
      continue
    count++
    if (typeof value !== 'number')
      continue
    numeric++
    sum += value
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  const result = {
    count,
    sum,
    avg: sum / numeric,
    min,
    max,
  }
  return Array.from(requested, (method) => {
    const value = result[method]
    return {
      method,
      value: (method === 'count' || numeric > 0) && Number.isFinite(value)
        ? value
        : undefined,
    }
  })
}
