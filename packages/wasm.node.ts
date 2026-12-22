/** Node 侧的较大模块采用 Brotli，首次使用时才解压和编译。 */
import type { Transfer } from './wasm.js'
import { Buffer } from 'node:buffer'
import { brotliDecompressSync } from 'node:zlib'
import { createTransfer, instantiate } from './wasm.js'

/** 跨实例只共享机器码，模块内存和可变状态独立。 */
export function nodeBinding<T extends Transfer>(wasm: string, names: (keyof T & string)[]) {
  let compiled: WebAssembly.Module | undefined
  return () => {
    compiled ??= new WebAssembly.Module(brotliDecompressSync(Buffer.from(wasm, 'base64')))
    const binding = instantiate<T>(compiled, [
      'reserve',
      'response',
      'response_len',
      ...names,
    ])
    return {
      binding,
      io: createTransfer(binding),
    }
  }
}
