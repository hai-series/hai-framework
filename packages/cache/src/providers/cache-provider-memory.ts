/**
 * @h-ai/cache — 进程内存储的同步 WASM 桥接。
 *
 * 每个 Provider 拥有独立实例，只有编译结果可复用。JS 负责快照、时钟、随机源和 Promise。
 * @module cache-provider-memory
 */
import type { HaiResult } from '@h-ai/core'
import type { CacheValue, HashOperations, KvOperations, ListOperations, SetOperations, ZSetOperations } from '../cache-types.js'
import type { CacheProvider } from './cache-provider-types.js'
import { core } from '@h-ai/core'
import { cacheM } from '../cache-i18n.js'
import { HaiCacheError } from '../cache-types.js'
import { openBinding } from '../cache-wasm.node.js'
import { validateSetOptions } from './cache-set-options.js'
import { serializeCacheValue } from './cache-value.js'

function failure(code: number, cause?: unknown): HaiResult<never> {
  switch (code) {
    case 3: return core.err(HaiCacheError.SERIALIZATION_FAILED, cacheM('cache_serializationFailed'), cause)
    case 5: return core.err(HaiCacheError.KEY_NOT_FOUND, cacheM('cache_keyNotFound'))
    case 10: return core.err(HaiCacheError.NOT_INITIALIZED, cacheM('cache_notInitialized'))
    case 13: return core.err(HaiCacheError.INVALID_SCAN, cacheM('cache_invalidScan'))
    default: return core.err(HaiCacheError.OPERATION_FAILED, cacheM('cache_operationFailed', {
      params: { error: 'Memory operation failed' },
    }), cause)
  }
}

// 只有分数接受无穷值，普通缓存值继续遵守 JSON 语义。
function encodeScore(_key: string, value: unknown) {
  if (value === Number.POSITIVE_INFINITY)
    return '+inf'
  if (value === Number.NEGATIVE_INFINITY)
    return '-inf'
  return value
}

function decodeScore(value: unknown) {
  if (value === '+inf')
    return Number.POSITIVE_INFINITY
  if (value === '-inf')
    return Number.NEGATIVE_INFINITY
  return value
}

// 每个缓存值都是独立的 JSON 根。将其放到命令数组后才序列化会改变 toJSON 的 key，
// 还会把无快照的值吞成 null 或省略字段。所有片段须经 JSON 编码后才能拼接。
function encodeCommand(name: string, args: unknown[]): string {
  const snapshot = (value: unknown) => serializeCacheValue(value as CacheValue)
  const [key, field, value] = args
  switch (name) {
    case 'mset': {
      const pairs = (key as [string, CacheValue][]).map(([k, v]) => `[${JSON.stringify(k)},${snapshot(v)}]`)
      return `["mset",[${pairs.join(',')}]]`
    }
    case 'compareAndSwap': {
      const optional = (item: unknown) => item === undefined
        ? '[]'
        : `[${snapshot(item)}]`
      return `["compareAndSwap",${JSON.stringify(key)},${optional(field)},${optional(value)},${JSON.stringify(args[3] ?? {})}]`
    }
    case 'hset':
      if (field && typeof field === 'object' && !Array.isArray(field)) {
        const fields = Object.entries(field).map(([k, v]) => `${JSON.stringify(k)}:${snapshot(v)}`)
        return `["hset",${JSON.stringify(key)},{${fields.join(',')}}]`
      }
      if (value === undefined)
        return JSON.stringify([name, key, field])
      return `["hset",${JSON.stringify(key)},${JSON.stringify(field)},${snapshot(value)}]`
    case 'lset':
    case 'lpush':
    case 'rpush':
    case 'sadd':
    case 'srem':
    case 'sismember':
      return `[${[name, ...args].map(snapshot).join(',')}]`
    case 'spop':
    case 'srandmember':
      if (field === undefined)
        return JSON.stringify([name, key])
  }
  return JSON.stringify([name, ...args], name.startsWith('z')
    ? encodeScore
    : undefined)
}

/**
 * 创建持有独立 Rust 存储的内存桥接实例。
 * @example 模块内部上下文
 * ```ts
 * const provider = createMemoryProvider()
 * const connected = await provider.connect({ type: 'memory' })
 * if (connected.success) {
 *   try { await provider.ping() }
 *   finally { await provider.close() }
 * }
 * ```
 */
export function createMemoryProvider(): CacheProvider {
  let instance: ReturnType<typeof openBinding> | undefined

  async function invoke<T>(name: string, ...args: unknown[]): Promise<HaiResult<T>> {
    if (!instance)
      return failure(10)
    const { io, binding } = instance
    let input: string
    try {
      input = encodeCommand(name, args)
    }
    catch (cause) {
      return failure(3, cause)
    }
    try {
      const code = binding.command(io.write(input), Date.now())
      if (code)
        return failure(code)
      if (name === 'mset' || name === 'ltrim' || name === 'lset')
        return core.ok(undefined as T)
      const data = io.read<T>()
      if (name === 'zscore' || name === 'zincrBy')
        return core.ok(decodeScore(data) as T)
      if (Array.isArray(data) && (name === 'zrange' || name === 'zrevrange' || name === 'zrangeByScore')) {
        for (const entry of data) {
          if (typeof entry === 'object')
            entry.score = decodeScore(entry.score)
        }
      }
      return core.ok(data)
    }
    catch (cause) {
      return failure(2, cause)
    }
  }

  // 方法表必须可枚举，供生命周期桥在关闭后拒绝旧实例的调用。
  function methods<T extends object>(names: (keyof T & string)[]): T {
    return Object.fromEntries(names.map(name => [
      name,
      (...args: unknown[]) => invoke(name, ...args),
    ])) as T
  }

  const kv: KvOperations = {
    ...methods<Omit<KvOperations, 'get' | 'set' | 'compareAndSwap'>>([
      'del',
      'exists',
      'expire',
      'expireAt',
      'ttl',
      'persist',
      'incr',
      'incrBy',
      'decr',
      'decrBy',
      'mget',
      'mset',
      'scan',
      'keys',
      'type',
    ]),
    async get<T = CacheValue>(key: string): Promise<HaiResult<T | null>> {
      if (!instance)
        return failure(10)
      const { io, binding } = instance
      try {
        const number = binding.get(io.write(key), Date.now())
        if (number === Number.NEGATIVE_INFINITY)
          return failure(2)
        if (number === Number.POSITIVE_INFINITY)
          return core.ok(null)
        return core.ok(Number.isNaN(number)
          ? io.read<T>()
          : number as T)
      }
      catch (cause) {
        return failure(2, cause)
      }
    },
    async set(key, value, options) {
      if (!instance)
        return failure(10)
      const { io, binding } = instance
      const parsed = options === undefined
        ? undefined
        : validateSetOptions(options)
      if (parsed && !parsed.success)
        return parsed
      const flags = parsed?.data
      let snapshot: string
      try {
        snapshot = typeof value === 'number'
          ? ''
          : serializeCacheValue(value)
      }
      catch (cause) {
        return failure(3, cause)
      }
      try {
        const length = io.write(key, snapshot)
        const code = binding.set(io.split, length, typeof value === 'number'
          ? value
          : 0, flags?.nx ?? false, flags?.xx ?? false, flags?.keepTtl ?? false, flags?.expiresAt ?? 0, Date.now())
        return code < 0
          ? failure(-code)
          : core.ok(code === 1)
      }
      catch (cause) {
        return failure(2, cause)
      }
    },
    compareAndSwap: (key, expected, value, options) => invoke('compareAndSwap', key, expected, value, options),
  }

  return {
    name: 'memory',
    async connect() {
      if (!instance) {
        const next = openBinding()
        if (!next.binding.memory_connect())
          return failure(2)
        instance = next
      }
      return core.ok(undefined)
    },
    async close() {
      instance?.binding.memory_close()
      instance = undefined
    },
    isConnected: () => !!instance,
    ping: async () => core.ok('PONG'),
    kv,
    hash: methods<HashOperations>([
      'hget',
      'hset',
      'hdel',
      'hexists',
      'hgetall',
      'hkeys',
      'hvals',
      'hlen',
      'hmget',
      'hincrBy',
    ]),
    list: methods<ListOperations>([
      'lpush',
      'rpush',
      'lpop',
      'rpop',
      'llen',
      'lrange',
      'lindex',
      'lset',
      'ltrim',
      'blpop',
      'brpop',
    ]),
    set_: methods<SetOperations>([
      'sadd',
      'srem',
      'smembers',
      'sismember',
      'scard',
      'srandmember',
      'spop',
      'sinter',
      'sunion',
      'sdiff',
    ]),
    zset: methods<ZSetOperations>([
      'zadd',
      'zrem',
      'zscore',
      'zrank',
      'zrevrank',
      'zrange',
      'zrevrange',
      'zrangeByScore',
      'zcard',
      'zcount',
      'zincrBy',
      'zremRangeByRank',
      'zremRangeByScore',
    ]),
    lock: {
      acquire: (key, options) => invoke('acquire', key, options ?? {}, core.id.uuid()),
      release: (key, owner) => invoke('release', key, owner),
      extend: (key, ttl, owner) => invoke('extend', key, ttl, owner),
      isLocked: key => invoke('isLocked', key),
    },
  }
}
