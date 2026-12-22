/** Redis 单节点/Cluster 的无进程游标状态扫描。 */
import type { Cluster, Redis } from 'ioredis'
import type { ScanOptions } from '../cache-types.js'
import { createHash } from 'node:crypto'
import { openBinding } from '../cache-wasm.node.js'

/**
 * 内部校验错误，由 Provider 转换为 HaiResult。
 * @example 模块内部上下文
 * ```ts
 * const error = new RedisScanError('topology')
 * const restartTraversal = error.reason === 'topology'
 * ```
 */
export class RedisScanError extends Error {
  constructor(readonly reason: 'invalid' | 'topology') {
    super(`Redis scan ${reason}`)
  }
}

let instance: ReturnType<typeof openBinding> | undefined

/** 宿主仅持有连接和摘要算法，节点顺序、游标与逻辑键由 Rust 返回。 */
function scan<T>(...args: unknown[]): T {
  const { io, binding } = instance ??= openBinding()
  const status = binding.command(io.write(JSON.stringify(args)), Date.now())
  if (status) {
    throw new RedisScanError(status === 14
      ? 'topology'
      : 'invalid')
  }
  return io.read<T>()
}

/**
 * 扫描逻辑 key，Cluster 游标携带拓扑指纹和节点位置。
 *
 * @param client - 已连接的 Redis 客户端
 * @param cursor - 首次传 '0'，之后原样传回返回的游标
 * @param options - match/count；一次遍历的 match 必须保持不变
 * @returns 下一游标及去除 keyPrefix 的逻辑 key；'0' 表示遍历结束
 * @throws 无效游标或拓扑变化，由 Provider 边界转换为结构化失败。
 * @example 模块内部上下文
 * ```ts
 * async function scan(client: Redis | Cluster) {
 *   const [cursor, keys] = await scanRedisKeys(client, '0', { match: 'orders:*', count: 100 })
 *   return { cursor, keys: [...new Set(keys)] }
 * }
 * ```
 */
export async function scanRedisKeys(client: Redis | Cluster, cursor: string, options: ScanOptions = {}): Promise<[string, string[]]> {
  const prefix = client.options.keyPrefix ?? ('redisOptions' in client.options
    ? client.options.redisOptions?.keyPrefix
    : '') ?? ''
  const count = options.count ?? 10
  if (typeof count !== 'number' || typeof cursor !== 'string')
    throw new RedisScanError('invalid')
  const match = options.match ?? '*'
  const pattern = scan<string>('redisPattern', prefix, match, count, cursor.length)
  let topology: string | undefined
  let masters: Redis[] = []
  if ('nodes' in client) {
    const nodes = client.nodes('master')
    const order = scan<number[]>('redisMasters', nodes.map(node => `${node.options.host}:${node.options.port}`))
    masters = order.map(index => nodes[index]!)
    topology = createHash('sha256').update(JSON.stringify({
      nodes: masters.map(master => [master.options.host, master.options.port]),
      slots: client.slots.map(nodes => nodes[0]),
      prefix,
      match,
    })).digest('hex')
  }
  const [index, position] = scan<[number, string]>('redisNode', cursor, topology, masters.length)
  const node = 'nodes' in client
    ? masters[index]!
    : client
  const [next, keys] = await node.scan(position, 'MATCH', pattern, 'COUNT', count)
  return scan('redisPage', prefix, keys, index, masters.length, next, topology)
}
