/** SET 和锁操作的共同输入边界。 */

import type { HaiResult } from '@h-ai/core'
import type { SetOptions } from '../cache-types.js'
import { core } from '@h-ai/core'
import { wasm } from '../../../../rust/bindings/generated/cache.json'
import { inputBuffer, instantiate } from '../../../wasm.js'
import { cacheM } from '../cache-i18n.js'
import { HaiCacheError } from '../cache-types.js'

const binding = instantiate<{
  cluster_batch: (remaining: number) => number
  lock_ttl: (owner: boolean, ttl: number, now: number) => number
  retry_delay: (times: number, limit: number, delay: number) => number
  lifecycle: (event: number) => number
  input: () => number
  diagnostic: (kind: number, length: number) => number
  valid_replay: (ttl: number, length: number) => number
  valid_owner: (length: number) => number
  cas_policy: (keep: boolean, px: number) => number
  deadline: (nx: boolean, xx: boolean, keep: boolean, ex: number, px: number, exat: number, pxat: number, now: number, redis: boolean) => number
}>(wasm, [
  'cluster_batch',
  'lock_ttl',
  'retry_delay',
  'lifecycle',
  'deadline',
  'input',
  'diagnostic',
  'valid_replay',
  'valid_owner',
  'cas_policy',
])
const { encode, bytes } = inputBuffer(binding)
const decoder = new TextDecoder()

// WASM 将 NaN 留作未传参数的标记。显式传入 NaN 或错误类型时映射为无效值。
function expiry(value: number | undefined): number {
  if (value === undefined)
    return Number.NaN
  return typeof value === 'number' && !Number.isNaN(value)
    ? value
    : 0
}

/**
 * 锁期限须是正安全整数秒，换算后的 Unix 毫秒也必须可精确表示。
 * @example 模块内部上下文
 * ```ts
 * const accepted = isValidLockTtl(30)
 * const rejected = isValidLockTtl(0)
 * ```
 */
export function isValidLockTtl(ttl: number): boolean {
  return binding.deadline(false, false, false, expiry(ttl), Number.NaN, Number.NaN, Number.NaN, Date.now(), false) > 0
}

/**
 * 检查凭据形状；实际所有权仍须比对当前锁记录。
 * @example 模块内部上下文
 * ```ts
 * const rejected = isValidLockOwner('worker-1')
 * ```
 */
export function isValidLockOwner(owner: unknown): owner is string {
  return typeof owner === 'string' && Boolean(binding.valid_owner(encode(owner)))
}

/**
 * 已验证的单一过期策略；相对时间仍由 Redis 自身时钟执行。
 * @example 模块内部上下文
 * ```ts
 * const expiry: ValidatedSetOptions = { nx: true, xx: false, keepTtl: false, expiresAt: Date.now() + 1000 }
 * const deadline = expiry.expiresAt
 * ```
 */
interface ValidatedSetOptions {
  /** 只允许不存在的键写入。 */
  nx: boolean
  /** 只允许存在的键写入，与 nx 互斥。 */
  xx: boolean
  /** 保留原 TTL，与所有显式期限互斥。 */
  keepTtl: boolean
  /** memory 使用的 Unix 毫秒期限；过去的正时间点会立即过期。 */
  expiresAt?: number
}

function invalid(): HaiResult<never> {
  return core.err(HaiCacheError.INVALID_SET_OPTIONS, cacheM('cache_invalidSetOptions'))
}

/**
 * 校验 SET 选项，不修改输入；零/负数、小数、非有限或不安全整数以及冲突策略均失败。
 * @param options - 调用方选项；省略时永久写入，条件未命中不会修改原值/TTL。
 * @returns 已验证策略或 INVALID_SET_OPTIONS；不抛业务异常。
 * @example 模块内部上下文
 * ```ts
 * const parsed = validateSetOptions({ nx: true, px: 1000 })
 * if (parsed.success) parsed.data.expiresAt
 * else parsed.error.code
 * ```
 */
export function validateSetOptions(options?: SetOptions): HaiResult<ValidatedSetOptions> {
  return setOptions(options, false)
}

/**
 * 生成 ioredis 的 SET 参数列表。只从输入读取一次选项，避免可变对象在校验后改变期限。
 * @example 模块内部上下文
 * ```ts
 * const result = redisSetArguments({ ex: 10, nx: true })
 * ```
 */
export function redisSetArguments(options?: SetOptions): HaiResult<(string | number)[]> {
  return setOptions(options, true)
}

function setOptions(options: SetOptions | undefined, redis: false): HaiResult<ValidatedSetOptions>
function setOptions(options: SetOptions | undefined, redis: true): HaiResult<(string | number)[]>
function setOptions(options: SetOptions | undefined, redis: boolean): HaiResult<ValidatedSetOptions | (string | number)[]> {
  if (options !== undefined && (options === null || typeof options !== 'object' || Array.isArray(options)))
    return invalid()
  const { nx = false, xx = false, keepTtl = false, ex, px, exat, pxat } = options ?? {}
  if (typeof nx !== 'boolean' || typeof xx !== 'boolean' || typeof keepTtl !== 'boolean')
    return invalid()

  const now = ex !== undefined || px !== undefined
    ? Date.now()
    : 0
  const result = binding.deadline(nx, xx, keepTtl, expiry(ex), expiry(px), expiry(exat), expiry(pxat), now, redis)
  if (result < 0)
    return invalid()
  if (!redis)
    return core.ok({ nx, xx, keepTtl, expiresAt: result })
  const args: (string | number)[] = []
  if (result) {
    const values: Record<string, number | undefined> = {
      EX: ex,
      PX: px,
      EXAT: exat,
      PXAT: pxat,
    }
    for (const name of decoder.decode(bytes.subarray(1, result)).split(' ')) {
      args.push(name)
      const value = values[name]
      if (value !== undefined)
        args.push(value)
    }
  }
  return core.ok(args)
}

/**
 * Redis CAS 脚本接收与 Rust 原生操作相同的三种期限模式。
 * @example 模块内部上下文
 * ```ts
 * const policy = casPolicy(false, 100)
 * ```
 */
export function casPolicy(keep?: boolean, px?: number) {
  const mode = binding.cas_policy(Boolean(keep), expiry(px))
  if (mode < 0)
    throw new TypeError('Invalid compare-and-swap expiry')
  return ['none', 'keep', 'px'][mode]
}

/**
 * 仅向模块入口提供生命周期指令，不暴露 WASM 内存。
 * @example 模块内部上下文
 * ```ts
 * const dispatch = lifecycleBinding.lifecycle
 * ```
 */
export const lifecycleBinding = { lifecycle: binding.lifecycle }

/**
 * Redis 重放使用与独立 Rust 客户端相同的安全整数边界。
 * @example 模块内部上下文
 * ```ts
 * const valid = isValidReplay(60000, 100)
 * ```
 */
export function isValidReplay(ttl: number, length: number): boolean {
  return typeof ttl === 'number' && typeof length === 'number' && Boolean(binding.valid_replay(ttl, length))
}

/**
 * 将驱动字段的有限前缀传给 Rust，只取回允许出现在诊断信息中的 ASCII 范围。
 * @example 模块内部上下文
 * ```ts
 * const code = redisDiagnostic('message', 'NOPERM command denied')
 * ```
 */
export function redisDiagnostic(kind: 'name' | 'code' | 'message' | 'trace', input: unknown) {
  if (typeof input !== 'string')
    return undefined
  // 多读一个码元，避免长字段截断后被当作合法的完整值。
  const size = binding.diagnostic({
    name: 0,
    code: 1,
    message: 2,
    trace: 3,
  }[kind], encode(input.slice(0, 129)))
  return size
    ? input.slice(0, size)
    : undefined
}

/**
 * 将 Rust 的停止信号转换为 ioredis 的 null。
 * @example 模块内部上下文
 * ```ts
 * const delay = redisRetryDelay(2, 3, 100)
 * ```
 */
export function redisRetryDelay(times: number, limit: number, delay: number): number | null {
  const value = binding.retry_delay(times, limit, delay)
  return Number.isNaN(value)
    ? null
    : value
}

/**
 * 将加锁选项映射为首次租期、重入或失败。
 * @example 模块内部上下文
 * ```ts
 * const seconds = lockTtl(false, 60)
 * ```
 */
export function lockTtl(owner: boolean, ttl?: number): number {
  return binding.lock_ttl(owner, expiry(ttl), Date.now())
}

/**
 * 当前分批调用可以交给 ioredis 的独立键数。原子命令禁止分批。
 * @example 模块内部上下文
 * ```ts
 * const size = clusterBatch(1024)
 * ```
 */
export const clusterBatch = binding.cluster_batch
