/**
 * @h-ai/core — 异步操作工具
 * @module core-util-async
 */

import { textBinding } from '../core-text-wasm.js'
import { i18n } from '../i18n/core-i18n-utils.js'

/**
 * 延迟执行。
 *
 * @param ms - 延迟毫秒数
 * @returns 延迟完成后的 Promise
 *
 * @example
 * ```ts
 * await async.delay(1000)
 * ```
 */
function delay(ms: number): Promise<void> {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

/**
 * 添加超时限制。
 *
 * @param promise - 目标 Promise
 * @param ms - 超时时间（毫秒）
 * @returns 原 Promise 的结果；超时只结束等待，底层操作继续由调用方管理
 * @throws 超时以本地化 Error 拒绝；原 Promise 先拒绝时保留其拒绝原因
 *
 * @example
 * ```ts
 * await async.withTimeout(fetch('/api'), 5000)
 * ```
 */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  // 使用 Promise.race + 定时器实现超时控制，结束后清理定时器
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(i18n.coreM('core_errorTimeout'))), ms)
  })
  try {
    return await Promise.race([promise, timeout])
  }
  finally {
    if (timer !== null)
      clearTimeout(timer)
  }
}

/**
 * 重试操作。
 *
 * @param fn - 待重试函数
 * @param options - 重试配置
 * @param options.maxRetries - 含第一次的总尝试次数，默认 3；传入 0 时仍执行一次
 * @param options.delay - 两次尝试间的等待时长，默认 1000 毫秒
 * @returns 成功的结果
 * @throws 耗尽后以最后一次拒绝原因失败
 * @remarks 回调正常返回失败 HaiResult 时，重试结束，由调用方处理该结果。
 *
 * @example
 * ```ts
 * await async.retry(() => fetch('/api'), { maxRetries: 3, delay: 500 })
 * ```
 */
async function retry<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number, delay?: number } = {},
): Promise<T> {
  const { maxRetries = 3, delay: retryDelay = 1000 } = options
  // 至少执行一次，防止 maxRetries <= 0 时直接 throw undefined
  const attempts = textBinding.attempts(maxRetries)
  let lastError: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    }
    catch (e) {
      lastError = e
      if (i < attempts - 1)
        await delay(retryDelay)
    }
  }
  throw lastError
}

/**
 * 并行执行，限制并发数。
 *
 * @param items - 输入列表
 * @param fn - 处理函数
 * @param concurrency - 最大并发数，必须为大于 0 的安全整数
 * @returns 处理结果列表
 * @remarks 结果按输入排序。一个任务拒绝后，其它工作者可能继续处理队列。
 * @throws 并发数非法时拒绝为 RangeError，不执行任何任务；任务异常原样传播。
 *
 * @example
 * ```ts
 * await async.parallel([1, 2, 3], async n => n * 2, 2)
 * ```
 */
async function parallel<T, R>(
  items: T[],
  fn: (item: T, index: number) => Promise<R>,
  concurrency = 5,
): Promise<R[]> {
  const count = textBinding.workerCount(items.length, typeof concurrency === 'number'
    ? concurrency
    : Number.NaN)
  if (count < 0)
    throw new RangeError(i18n.coreM('core_parallelConcurrencyInvalid'))
  const results: R[] = []
  let index = 0

  async function worker(): Promise<void> {
    while (index < items.length) {
      const currentIndex = index++
      results[currentIndex] = await fn(items[currentIndex], currentIndex)
    }
  }

  const workers = Array.from(
    {
      length: count,
    },
    () => worker(),
  )
  await Promise.all(workers)
  return results
}

/**
 * 串行执行。
 *
 * @param items - 输入列表
 * @param fn - 处理函数
 * @returns 处理结果列表
 *
 * @example
 * ```ts
 * await async.serial([1, 2], async n => n * 2)
 * ```
 */
async function serial<T, R>(
  items: T[],
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = []
  for (let i = 0; i < items.length; i++) {
    results.push(await fn(items[i], i))
  }
  return results
}

/**
 * 防抖。
 *
 * @param fn - 目标函数
 * @param ms - 延迟毫秒数
 * @returns 防抖后的函数
 * @remarks 只会在最后一次调用后执行。
 *
 * @example
 * ```ts
 * const onInput = async.debounce(() => {}, 300)
 * ```
 */
function debounce<Args extends unknown[]>(
  fn: (...args: Args) => unknown,
  ms: number,
): (...args: Args) => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  return (...args: Args) => {
    if (timer)
      clearTimeout(timer)
    timer = setTimeout(fn, ms, ...args)
  }
}

/**
 * 节流。
 *
 * @param fn - 目标函数
 * @param ms - 间隔毫秒数
 * @returns 节流后的函数
 * @remarks 在时间窗口内最多触发一次。
 *
 * @example
 * ```ts
 * const onScroll = async.throttle(() => {}, 200)
 * ```
 */
function throttle<Args extends unknown[]>(
  fn: (...args: Args) => unknown,
  ms: number,
): (...args: Args) => void {
  let lastTime = 0
  return (...args: Args) => {
    const now = Date.now()
    if (textBinding.throttle(now, lastTime, ms)) {
      lastTime = now
      fn(...args)
    }
  }
}

/**
 * 异步操作工具对象。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const tools = core.async
 * await tools.retry(async () => 'ready', { maxRetries: 2 })
 * ```
 */
export const async = {
  delay,
  withTimeout,
  retry,
  parallel,
  serial,
  debounce,
  throttle,
}
