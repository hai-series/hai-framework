/** Node 专用的同步调用桥。每个有状态工厂独享 Rust 实例，旧实例随引用一起回收。 */
import type { Transfer } from '../../wasm.js'
import { wasm } from '../../../rust/bindings/generated/control.json'
import { nodeBinding } from '../../wasm.node.js'

const open = nodeBinding<Transfer & { control: (length: number) => number }>(wasm, ['control'])

/**
 * 创建可独立编译访问策略、保存计数器的调用入口。
 * @example 模块内部上下文
 * ```ts
 * const call = createControl()
 * const key = call<string>('clientKey', '192.0.2.1')
 * ```
 */
export function createControl() {
  let instance: ReturnType<typeof open> | undefined
  return <T>(method: string, ...args: unknown[]): T => {
    const { binding, io } = instance ??= open()
    const length = io.write(JSON.stringify([method, ...args]))
    if (!binding.control(length))
      throw new Error(io.read<string>())
    return io.read<T>()
  }
}

/**
 * 无状态操作复用一次编译和实例化。
 * @example 模块内部上下文
 * ```ts
 * const key = control<string>('segment', 'cache')
 * ```
 */
export const control = createControl()
