/** 缓存的结构化请求通道。状态操作按连接实例隔离，Redis 元数据计算不创建存储。 */
import type { Transfer } from '../../wasm.js'
import { wasm } from '../../../rust/bindings/generated/memory.json'
import { nodeBinding } from '../../wasm.node.js'

/**
 * 每个内存实例独立持有函数表和请求缓冲区。
 * @example 模块内部上下文
 * ```ts
 * function connect(binding: Memory) { return binding.memory_connect() }
 * ```
 */
interface Memory extends Transfer {
  memory_connect: () => number
  memory_close: () => number
  get: (keyLength: number, now: number) => number
  set: (keyLength: number, length: number, value: number, nx: boolean, xx: boolean, keep: boolean, end: number, now: number) => number
  command: (length: number, now: number) => number
}

/**
 * 每次打开产生独立的存储和缓冲区。
 * @example 模块内部上下文
 * ```ts
 * const memory = openBinding()
 * ```
 */
export const openBinding = nodeBinding<Memory>(wasm, [
  'memory_connect',
  'memory_close',
  'get',
  'set',
  'command',
])
