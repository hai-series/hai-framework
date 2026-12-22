/** Core 的私有 Rust 入口。Node 和浏览器复用同一份同步实现。 */
import { wasm } from '../../../rust/bindings/generated/core.json'
import { inputBuffer, instantiate } from '../../wasm.js'

/**
 * 跨端 Core 使用的同步函数表，长度参数单位为字节。
 * @example 模块内部上下文
 * ```ts
 * function defaultLength(binding: CoreBinding) { return binding.nano_size() }
 * ```
 */
interface CoreBinding {
  input: () => number
  nano_size: () => number
  nano: (length: number) => number
  uuid: () => number
  valid_uuid: (length: number) => number
  valid_nano: (length: number, expected: number) => number
  shared: (node: boolean, hai: boolean, test: boolean, mock: boolean) => number
}

/**
 * 提供 Core 的同步 WASM 函数。
 * @example 模块内部上下文
 * ```ts
 * const size = coreWasm.nano_size()
 * ```
 */
export const coreWasm = instantiate<CoreBinding>(wasm, [
  'input',
  'nano_size',
  'nano',
  'uuid',
  'valid_uuid',
  'valid_nano',
  'shared',
])

/**
 * Rust 提供的临时输入区，仅在当前同步调用中使用。
 * @example 模块内部上下文
 * ```ts
 * const size = coreInput.encode('abc')
 * ```
 */
export const coreInput = inputBuffer(coreWasm)
