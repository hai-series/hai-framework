/**
 * @h-ai/core — 时间操作工具
 * @module core-util-time
 */

import { textBinding } from '../core-text-wasm.js'
import { i18n } from '../i18n/core-i18n-utils.js'

/**
 * 按运行环境的本地时区格式化日期。
 * @param date - 待格式化的有效 Date
 * @param format - 模板，支持 YYYY、MM、DD、HH、mm、ss，默认为 YYYY-MM-DD
 * @returns 替换模板内每处日期占位符后的字符串
 *
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * core.time.formatDate(new Date(2026, 0, 1), 'DD/MM/YYYY') // '01/01/2026'
 * ```
 */
function formatDate(date: Date, format = 'YYYY-MM-DD'): string {
  return textBinding.formatDate(format, date)
}

const timeMessages = [
  'core_timeJustNow',
  'core_timeSecondsAgo',
  'core_timeMinutesAgo',
  'core_timeHoursAgo',
  'core_timeDaysAgo',
  'core_timeWeeksAgo',
  'core_timeMonthsAgo',
  'core_timeYearsAgo',
] as const

/**
 * 相对时间描述。
 * @param date - 目标日期
 * @returns 相对时间文案
 * @remarks 使用 i18n 消息返回结果。
 *
 * @example
 * ```ts
 * time.timeAgo(new Date(Date.now() - 60000))
 * ```
 */
function timeAgo(date: Date): string {
  const { n, unit } = textBinding.elapsed(Date.now() - date.getTime())
  const key = timeMessages[unit]
  return i18n.coreM(key, {
    params: { n },
  })
}

/**
 * 获取当前时间戳（毫秒）。
 * @returns 当前时间戳（毫秒）
 *
 * @example
 * ```ts
 * const ts = time.now()
 * ```
 */
function now(): number {
  return Date.now()
}

/**
 * 获取当前时间戳（秒）。
 * @returns 当前时间戳（秒）
 *
 * @example
 * ```ts
 * const ts = time.nowSeconds()
 * ```
 */
function nowSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

/**
 * 解析日期字符串。
 * @param dateStr - 日期字符串
 * @returns Date 对象
 * @remarks 无效字符串将生成 Invalid Date。
 *
 * @example
 * ```ts
 * const date = time.parseDate('2024-01-01')
 * ```
 */
function parseDate(dateStr: string): Date {
  return new Date(dateStr)
}

/**
 * 判断是否为有效日期。
 * @param date - Date 对象
 * @returns 是否为有效日期
 *
 * @example
 * ```ts
 * time.isValidDate(new Date('invalid')) // false
 * ```
 */
function isValidDate(date: Date): boolean {
  return !Number.isNaN(date.getTime())
}

/**
 * 添加天数。
 * @param date - 原始日期
 * @param days - 增加天数（可为负数）
 * @returns 新的日期对象
 *
 * @example
 * ```ts
 * time.addDays(new Date(), 7)
 * ```
 */
function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

/**
 * 添加小时。
 * @param date - 原始日期
 * @param hours - 增加小时（可为负数）
 * @returns 新的日期对象
 *
 * @example
 * ```ts
 * time.addHours(new Date(), 1)
 * ```
 */
function addHours(date: Date, hours: number): Date {
  const result = new Date(date)
  result.setHours(result.getHours() + hours)
  return result
}

/**
 * 获取日期的开始时间（00:00:00）。
 * @param date - 目标日期
 * @returns 当天开始时间
 *
 * @example
 * ```ts
 * time.startOfDay(new Date())
 * ```
 */
function startOfDay(date: Date): Date {
  const result = new Date(date)
  result.setHours(0, 0, 0, 0)
  return result
}

/**
 * 获取日期的结束时间（23:59:59）。
 * @param date - 目标日期
 * @returns 当天结束时间
 *
 * @example
 * ```ts
 * time.endOfDay(new Date())
 * ```
 */
function endOfDay(date: Date): Date {
  const result = new Date(date)
  result.setHours(23, 59, 59, 999)
  return result
}

/**
 * 时间操作工具对象。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const tools = core.time
 * tools.addDays(new Date('2026-01-01T00:00:00Z'), 1)
 * ```
 */
export const time = {
  formatDate,
  timeAgo,
  now,
  nowSeconds,
  parseDate,
  isValidDate,
  addDays,
  addHours,
  startOfDay,
  endOfDay,
}
