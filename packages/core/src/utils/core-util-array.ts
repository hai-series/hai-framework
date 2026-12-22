/**
 * @h-ai/core — 数组操作工具
 * @module core-util-array
 */

import { arrayBinding, textBinding } from '../core-text-wasm.js'

/** JS 对象只在本次调用中编号，保持对象引用、NaN 及 SameValueZero 语义。 */
function select<T>(method: 'unique' | 'intersection' | 'difference', left: T[], right: T[] = []): T[] {
  const indices: Map<T, number> & { getOrInsert?: (item: T, index: number) => number } = new Map()
  const values: T[] = []
  values.length = left.length
  const ids = new Uint32Array(left.length + right.length)
  let pos = 0
  for (let i = 0; i < left.length; i++) {
    if (method !== 'unique' && !(i in left))
      continue
    const item = left[i]
    let index = indices.getOrInsert
      ? indices.getOrInsert(item, indices.size)
      : indices.get(item)
    if (index === undefined) {
      index = indices.size
      indices.set(item, index)
    }
    ids[pos] = index
    // Map 按 SameValueZero 比较，只有 unique 的结果需将 -0 归一为 +0。
    values[pos++] = method === 'unique' && item === 0
      ? 0 as T
      : item
  }
  const split = pos
  for (const item of right)
    ids[pos++] = indices.get(item) ?? split
  const selected = arrayBinding(method, pos === ids.length
    ? ids
    : ids.subarray(0, pos), split)
  // Rust 返回单调递增的左侧位置，可以直接在私有快照上收紧结果，避免再分配一份数组。
  if (selected.length !== split) {
    for (let i = 0; i < selected.length; i++)
      values[i] = values[selected[i]]
  }
  values.length = selected.length
  return values
}

/**
 * 数组去重。
 * @param arr - 输入数组
 * @returns 去重后的新数组
 * @remarks 保留首次出现的顺序；空数组返回空数组。
 *
 * @example
 * ```ts
 * array.unique([1, 1, 2]) // [1, 2]
 * ```
 */
function unique<T>(arr: T[]): T[] {
  return select('unique', arr)
}

/**
 * 按条件分组。
 * @param arr - 输入数组
 * @param fn - 分组键生成函数
 * @returns 分组结果对象
 * @remarks 当数组为空时返回空对象；原型同名键也作为独立的自有分组。
 *
 * @example
 * ```ts
 * array.groupBy([{ r: 'a' }, { r: 'b' }], item => item.r)
 * ```
 */
function groupBy<T, K extends string | number>(
  arr: T[],
  fn: (item: T) => K,
): Record<K, T[]> {
  const keys = new Map<string, number>()
  const ids: number[] = []
  const items: T[] = []
  for (const item of arr) {
    const key = String(fn(item))
    if (!keys.has(key))
      keys.set(key, keys.size)
    ids.push(keys.get(key)!)
    items.push(item)
  }
  const names = [
    ...keys.keys(),
  ]
  const groups = arrayBinding('groupBy', ids)
  const entries: [string, T[]][] = []
  for (let i = 0; i < groups.length;) {
    const name = names[groups[i++]]
    const count = groups[i++]
    entries.push([
      name,
      Array.from(groups.subarray(i, i + count), index => items[index]),
    ])
    i += count
  }
  return Object.fromEntries(entries) as Record<K, T[]>
}

/**
 * 分割为指定大小的块。
 * @param arr - 输入数组
 * @param size - 每块最多包含的元素数，须为正安全整数
 * @returns 分块后的二维数组；大小无效时返回空数组
 *
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * core.array.chunk([1, 2, 3], 2) // [[1, 2], [3]]
 * ```
 */
function chunk<T>(arr: T[], size: number): T[][] {
  const count = textBinding.chunkCount(arr.length, typeof size === 'number'
    ? size
    : Number.NaN)
  return Array.from({ length: count }, (_, i) => arr.slice(i * size, (i + 1) * size))
}

/**
 * 获取第一个元素。
 * @param arr - 输入数组
 * @returns 第一个元素或 undefined
 * @remarks 空数组返回 undefined。
 *
 * @example
 * ```ts
 * array.first([1, 2, 3]) // 1
 * ```
 */
function first<T>(arr: T[]): T | undefined {
  return arr[0]
}

/**
 * 获取最后一个元素。
 * @param arr - 输入数组
 * @returns 最后一个元素或 undefined
 * @remarks 空数组返回 undefined。
 *
 * @example
 * ```ts
 * array.last([1, 2, 3]) // 3
 * ```
 */
function last<T>(arr: T[]): T | undefined {
  return arr[arr.length - 1]
}

/**
 * 数组扁平化。
 * @param arr - 二维数组
 * @returns 扁平化后的数组
 * @remarks 仅扁平一层。
 *
 * @example
 * ```ts
 * array.flatten([[1], [2, 3]]) // [1, 2, 3]
 * ```
 */
function flatten<T>(arr: T[][]): T[] {
  return arr.flat()
}

/**
 * 过滤掉 null 和 undefined。
 * @param arr - 输入数组
 * @returns 过滤后的数组
 * @remarks 会保留 0、false、'' 等假值。
 *
 * @example
 * ```ts
 * array.compact([0, null, 1]) // [0, 1]
 * ```
 */
function compact<T>(arr: (T | null | undefined)[]): T[] {
  const present = arr.map(item => Number(item !== null && item !== undefined))
  return Array.from(arrayBinding('compact', present), index => arr[index] as T)
}

/**
 * 随机打乱数组。
 * @param arr - 输入数组
 * @returns 打乱后的新数组
 * @remarks 不修改原数组。
 *
 * @example
 * ```ts
 * const shuffled = array.shuffle([1, 2, 3])
 * ```
 */
function shuffle<T>(arr: T[]): T[] {
  const random = Array.from({ length: arr.length }, () => Math.floor(Math.random() * 0x1_0000_0000))
  return Array.from(arrayBinding('shuffle', random), index => arr[index])
}

/**
 * 取数组交集。
 * @param arr1 - 数组 1
 * @param arr2 - 数组 2
 * @returns 交集数组
 * @remarks 保持 arr1 中的顺序。
 *
 * @example
 * ```ts
 * array.intersection([1, 2], [2, 3]) // [2]
 * ```
 */
function intersection<T>(arr1: T[], arr2: T[]): T[] {
  return select('intersection', arr1, arr2)
}

/**
 * 取数组差集。
 * @param arr1 - 数组 1
 * @param arr2 - 数组 2
 * @returns 差集数组（arr1 中存在且 arr2 不存在）
 * @remarks 保持 arr1 中的顺序。
 *
 * @example
 * ```ts
 * array.difference([1, 2, 3], [2]) // [1, 3]
 * ```
 */
function difference<T>(arr1: T[], arr2: T[]): T[] {
  return select('difference', arr1, arr2)
}

/**
 * 数组操作工具对象。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const tools = core.array
 * tools.chunk([1, 2, 3], 2)
 * ```
 */
export const array = {
  unique,
  groupBy,
  chunk,
  first,
  last,
  flatten,
  compact,
  shuffle,
  intersection,
  difference,
}
