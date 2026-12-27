/**
 * @h-ai/cache — 配置 Schema
 *
 * 定义缓存模块的 Zod Schema 和配置类型。
 * @module cache-config
 */

import { z } from 'zod'

// ─── 配置 Schema ───

/**
 * Redis 集群节点配置
 * @example
 * ```ts
 * import { RedisClusterNodeSchema } from '@h-ai/cache'
 * const config = RedisClusterNodeSchema.parse({ host: 'redis.internal', port: 6379 })
 * ```
 */
export const RedisClusterNodeSchema = z.object({
  /** 节点主机地址 */
  host: z.string(),
  /** 节点端口号（1~65535） */
  port: z.number().int().min(1).max(65535),
})

/**
 * Redis 集群节点类型
 * @example
 * ```ts
 * import type { RedisClusterNode } from '@h-ai/cache'
 * const options: RedisClusterNode = { host: 'redis.internal', port: 6379 }
 * ```
 */
export type RedisClusterNode = z.infer<typeof RedisClusterNodeSchema>

/**
 * Redis 哨兵模式配置
 * @example
 * ```ts
 * import { RedisSentinelConfigSchema } from '@h-ai/cache'
 * const config = RedisSentinelConfigSchema.parse({ name: 'primary', sentinels: [{ host: 'sentinel.internal', port: 26379 }] })
 * ```
 */
export const RedisSentinelConfigSchema = z.object({
  /** 哨兵节点列表（至少 1 个） */
  sentinels: z.array(RedisClusterNodeSchema).min(1),
  /** 哨兵监控的主节点名称 */
  name: z.string(),
})

/**
 * Redis 哨兵模式配置类型
 * @example
 * ```ts
 * import type { RedisSentinelConfig } from '@h-ai/cache'
 * const options: RedisSentinelConfig = { name: 'primary', sentinels: [{ host: 'sentinel.internal', port: 26379 }] }
 * ```
 */
export type RedisSentinelConfig = z.infer<typeof RedisSentinelConfigSchema>

/**
 * 内存缓存配置（仅用于开发/测试，不支持跨进程共享）
 * @example
 * ```ts
 * import { MemoryConfigSchema } from '@h-ai/cache'
 * const config = MemoryConfigSchema.parse({ type: 'memory' })
 * ```
 */
export const MemoryConfigSchema = z.object({
  type: z.literal('memory'),
})

/**
 * Redis 缓存配置
 *
 * 连接优先级：url > cluster > sentinel > host
 * @example
 * ```ts
 * import { RedisConfigSchema } from '@h-ai/cache'
 * const config = RedisConfigSchema.parse({ type: 'redis', host: 'redis.internal' })
 * ```
 */
export const RedisConfigSchema = z.object({
  type: z.literal('redis'),

  // 连接（优先级：url > cluster > sentinel > host）
  /** Redis 连接 URL（如 redis://user:pass@host:6379/0），优先级最高 */
  url: z.string().optional(),
  /** 主机地址；默认 'localhost' */
  host: z.string().default('localhost'),
  /** 端口号；默认 6379 */
  port: z.number().int().min(1).max(65535).default(6379),
  /** 单机、Cluster 和 Sentinel 数据节点的认证密码；url 模式使用 URL 内凭据。 */
  password: z.string().optional(),
  /** 数据库编号（0~15）；默认 0 */
  db: z.number().int().min(0).max(15).default(0),
  /** 集群节点列表；列表非空时以集群模式连接 */
  cluster: z.array(RedisClusterNodeSchema).optional(),
  /** 哨兵配置；配置后以哨兵模式连接 */
  sentinel: RedisSentinelConfigSchema.optional(),

  // 通用选项
  /** 连接超时时间（毫秒）；默认 10000 */
  connectTimeout: z.number().int().min(0).default(10000),
  /** 普通命令执行超时（毫秒）；默认 5000。阻塞弹出使用调用指定的 Redis 等待时间。 */
  commandTimeout: z.number().int().min(0).default(5000),
  /** 键前缀（自动加在所有键前） */
  keyPrefix: z.string().optional(),
  /** 是否开启 TLS；默认 false */
  tls: z.boolean().default(false),
  /** 单请求重试预算与 Cluster 初连重试上限，默认 3 */
  maxRetries: z.number().int().min(0).default(3),
  /** 后台重连退避基数，最少 50 毫秒，带抖动且上限 5 秒 */
  retryDelay: z.number().int().min(0).default(50),
  /** 非 Cluster 连接启用时发送 Redis READONLY；Cluster 按节点角色处理。写入权限由 Redis ACL 控制；默认 false。 */
  readOnly: z.boolean().default(false),
})

/**
 * 缓存配置 Schema；通过 type 字段区分 memory / redis
 * @example
 * ```ts
 * import { CacheConfigSchema } from '@h-ai/cache'
 * const config = CacheConfigSchema.parse({ type: 'redis', host: 'redis.internal' })
 * ```
 */
export const CacheConfigSchema = z.discriminatedUnion('type', [
  MemoryConfigSchema,
  RedisConfigSchema,
])

/**
 * 缓存配置类型（Zod parse 后的完整类型，所有默认值已填充）
 * @example
 * ```ts
 * import { CacheConfigSchema, type CacheConfig } from '@h-ai/cache'
 * const config: CacheConfig = CacheConfigSchema.parse({ type: 'redis', host: 'redis.internal' })
 * ```
 */
export type CacheConfig = z.infer<typeof CacheConfigSchema>

/**
 * 缓存配置输入类型（Zod parse 前，允许省略带默认值的字段）
 * @example
 * ```ts
 * import type { CacheConfigInput } from '@h-ai/cache'
 * const options: CacheConfigInput = { type: 'redis', host: 'redis.internal', keyPrefix: 'orders:' }
 * ```
 */
export type CacheConfigInput = z.input<typeof CacheConfigSchema>
