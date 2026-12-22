import type { RedisOptions } from 'ioredis'
import type { CacheConfig } from '../cache-config.js'
import Redis from 'ioredis'
import { redisRetryDelay } from './cache-set-options.js'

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
    retryStrategy: times => redisRetryDelay(times, config.maxRetries, config.retryDelay),
    lazyConnect: true,
    ...(config.tls && { tls: {} }),
    ...(config.readOnly && { readOnly: true }),
    ...overrides,
  }
  if (config.url)
    return new Redis(config.url, options)
  if (config.cluster?.length) {
    return new Redis.Cluster(config.cluster, {
      lazyConnect: true,
      ...(options.enableOfflineQueue !== undefined && { enableOfflineQueue: options.enableOfflineQueue }),
      redisOptions: options,
      clusterRetryStrategy: options.retryStrategy,
    })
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
