import type { RedisOptions } from 'ioredis'
import type { CacheConfig } from '../cache-config.js'
import Redis from 'ioredis'

/**
 * 普通缓存和重放通道共用 Redis 拓扑、认证与键前缀配置。
 * @example 模块内部上下文
 * ```ts
 * function connect(config: Parameters<typeof createRedisClient>[0]) {
 *   return createRedisClient(config, { commandTimeout: 400 })
 * }
 * ```
 */
export function createRedisClient(config: Extract<CacheConfig, { type: 'redis' }>, overrides?: RedisOptions) {
  const options: RedisOptions = {
    ...(!config.url && config.password !== undefined && { password: config.password }),
    connectTimeout: config.connectTimeout,
    commandTimeout: config.commandTimeout,
    keyPrefix: config.keyPrefix,
    maxRetriesPerRequest: config.maxRetries,
    // 命令失败交给调用方核对，不能在新连接上重放结果未知的写入。
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    retryStrategy: (times) => {
      const ceiling = Math.min(5000, Math.max(50, config.retryDelay) * 2 ** Math.min(times - 1, 8))
      return Math.ceil(ceiling * (0.5 + Math.random() / 2))
    },
    lazyConnect: true,
    ...(config.tls && { tls: {} }),
    ...(config.readOnly && { readOnly: true }),
    ...overrides,
  }
  if (config.url)
    return new Redis(config.url, options)
  if (config.cluster?.length) {
    let established = false
    const cluster = new Redis.Cluster(config.cluster, {
      lazyConnect: true,
      ...(options.enableOfflineQueue !== undefined && { enableOfflineQueue: options.enableOfflineQueue }),
      redisOptions: options,
      // 首次建连仍有界；初始化成功后由实例持续恢复，disconnect 取消计时器。
      clusterRetryStrategy: times => !established && times > config.maxRetries
        ? null
        : options.retryStrategy?.(times) ?? null,
    })
    cluster.once('ready', () => {
      established = true
    })
    return cluster
  }
  if (config.sentinel) {
    return new Redis({
      ...options,
      sentinels: config.sentinel.sentinels,
      name: config.sentinel.name,
      db: config.db,
    })
  }
  return new Redis({
    ...options,
    host: config.host,
    port: config.port,
    db: config.db,
  })
}
