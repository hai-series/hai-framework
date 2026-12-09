import type { CacheConfig } from './cache-config.js'
import { createRedisClient } from './providers/cache-redis-client.js'

// 写入和续期须原子执行。重复 ID 保持原内容，过期后拒绝从中间创建新流。
const append = `
local id = ARGV[1] .. '-0'
local tail = redis.call('XREVRANGE', KEYS[1], '+', '-', 'COUNT', 1)
if #tail == 0 then
  if ARGV[1] ~= '1' then return 0 end
else
  local last = tonumber(string.match(tail[1][1], '^%d+'))
  local next = tonumber(ARGV[1])
  if next <= last then return 1 end
  if next ~= last + 1 then return 0 end
end
redis.call('XADD', KEYS[1], 'MAXLEN', ARGV[2], id, 'text', ARGV[4])
redis.call('PEXPIRE', KEYS[1], ARGV[3])
return 1
`

// 既识别从未写入的流，也识别续传游标被裁剪、过期或超出尾部的情况。
const read = `
local after = tonumber(ARGV[1])
local id = ARGV[1] .. '-0'
local rows = redis.call('XRANGE', KEYS[1], '(' .. id, '+', 'COUNT', ARGV[2])
if #rows == 0 then
  if after > 0 and #redis.call('XRANGE', KEYS[1], id, id) == 0 then return false end
elseif tonumber(string.match(rows[1][1], '^%d+')) ~= after + 1 then
  return false
end
local page = {}
for i, row in ipairs(rows) do
  page[i] = {tonumber(string.match(row[1], '^%d+')), row[2][2]}
end
return page
`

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
  if (!Number.isSafeInteger(options.ttlMs) || options.ttlMs < 1
    || !Number.isSafeInteger(options.maxLength) || options.maxLength < 1) {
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
      return await client.eval(append, 1, key, sequence, options.maxLength, options.ttlMs, text) === 1
    },
    /** 读取严格大于 after 的连续片段。连接异常由调用方处理。 */
    async read(key: string, after: number, limit: number): Promise<{ sequence: number, text: string }[] | null> {
      // Lua 只返回 nil 或由整数和字符串组成的二元组。
      const page = await client.eval(read, 1, key, after, limit) as [number, string][] | null
      return page?.map(([sequence, text]) => ({ sequence, text })) ?? null
    },
    close: () => client.disconnect(),
  }
}
