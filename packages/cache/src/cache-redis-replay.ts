import type { CacheConfig } from './cache-config.js'
import { scripts } from '../../../rust/bindings/generated/cache.json'
import { createRedisClient } from './providers/cache-redis-client.js'
import { isValidReplay } from './providers/cache-set-options.js'

/**
 * 为顺序编号的短期文本创建独立的 Redis Streams 连接，立即开始连接。
 * append 从序号 1 开始，返回 false 时调用方应停止该流的写入。read 返回 null 表示连续历史已丢失。
 * 两个操作均可因连接或命令失败而抛错。调用方应按可丢弃的展示数据处理失败，并在退出时 close。
 * @example
 * ```ts
 * import { cache, RedisConfigSchema } from '@h-ai/cache'
 * const replay = cache.createRedisReplay(RedisConfigSchema.parse({ type: 'redis' }), { ttlMs: 60_000, maxLength: 100 })
 * try {
 *   await replay.append('hai:example:response:123', 1, 'Hello')
 *   const page = await replay.read('hai:example:response:123', 0, 10)
 *   void page
 * }
 * finally {
 *   replay.close()
 * }
 * ```
 */
export function createRedisReplay(
  config: Extract<CacheConfig, { type: 'redis' }>,
  options: { ttlMs: number, maxLength: number },
) {
  if (!isValidReplay(options.ttlMs, options.maxLength)) {
    throw new RangeError('Redis replay needs a positive TTL and length')
  }
  const client = createRedisClient(config, {
    commandTimeout: 400,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
    retryStrategy: times => Math.min(100 * times, 2000),
  })
  void client.connect().catch(() => {})
  return {
    /** 以业务序号作为 Stream ID，续期并保留最近的有限条数。 */
    async append(key: string, sequence: number, text: string) {
      return await client.eval(scripts.append, 1, key, sequence, options.maxLength, options.ttlMs, text) === 1
    },
    /** 读取严格大于 after 的连续片段。连接异常由调用方处理。 */
    async read(key: string, after: number, limit: number): Promise<{ sequence: number, text: string }[] | null> {
      // Lua 只返回 nil 或由整数和字符串组成的二元组。
      const page = await client.eval(scripts.read, 1, key, after, limit) as [number, string][] | null
      return page?.map(([sequence, text]) => ({ sequence, text })) ?? null
    },
    close: () => client.disconnect(),
  }
}
