/** 同步加载随包发布的 WASM，保留 Node 和浏览器现有的同步接口。 */
interface Exports {
  abi: () => number
  memory: WebAssembly.Memory
}

/** 私有 ABI 的版本和函数表在使用前验证。 */
export function compile(encoded: string, decompress?: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>) {
  if (typeof WebAssembly !== 'object')
    throw new TypeError('WebAssembly is required by hai')
  // 新版 JS 引擎可以直接解码到字节数组，不创建中间二进制字符串。
  const native = (Uint8Array as typeof Uint8Array & { fromBase64?: (text: string) => Uint8Array<ArrayBuffer> }).fromBase64
  let bytes: Uint8Array<ArrayBuffer>
  if (native) {
    bytes = native(encoded)
  }
  else {
    const source = atob(encoded)
    bytes = new Uint8Array(source.length)
    for (let i = 0; i < source.length; i++)
      bytes[i] = source.charCodeAt(i)
  }
  return new WebAssembly.Module(decompress
    ? decompress(bytes)
    : bytes)
}

/** 共享编译后的模块，独立实例之间不共享线性内存。 */
export function instantiate<T extends object>(encoded: string | WebAssembly.Module, names: readonly (keyof T & string)[]): T & Exports {
  const { exports } = new WebAssembly.Instance(typeof encoded === 'string'
    ? compile(encoded)
    : encoded)
  if (typeof exports.abi !== 'function' || exports.abi() !== 1
    || !(exports.memory instanceof WebAssembly.Memory) || names.some(name => typeof exports[name] !== 'function')) {
    throw new Error('Incompatible hai WASM module')
  }
  // WASM 的参数类型由每个包内的桥接接口限定，加载时已检查 ABI 及全部方法名。
  return exports as T & Exports
}

/** 每个模块只有一个输入缓冲区，调用方同步消费写入结果。 */
export function inputBuffer(wasm: Exports & { input: () => number }) {
  const bytes = new Uint8Array(wasm.memory.buffer, wasm.input(), 65536)
  const encoder = new TextEncoder()
  return {
    bytes,
    encode: (value: string) => encoder.encodeInto(value, bytes).written,
  }
}

/** 动态长度请求的内存边界由 Rust 管理，宿主只在一次同步调用期间访问对应切片。 */
export interface Transfer {
  reserve: (size: number) => number
  response: () => number
  response_len: () => number
}

/** 写入前先完成 JS 快照，防止 toJSON 重入覆盖未提交的数据。 */
export function createTransfer(binding: Transfer & Exports) {
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  let bytes = new Uint8Array(0)
  let start = 0
  let capacity = 0
  return {
    split: 0,
    write(value: string, extra = '') {
      // UTF-16 每个码元最多需要 3 个 UTF-8 字节。WASM 扩容会使旧视图失效。
      const size = 3 * (value.length + extra.length)
      if (size > capacity || bytes.byteLength === 0) {
        if (size > capacity || capacity === 0) {
          if (size > 0x7FFF_FFFF)
            throw new RangeError('WASM input is too large')
          const requested = Math.max(size, 1024)
          const offset = binding.reserve(requested)
          if (!offset)
            throw new RangeError('WASM allocation failed')
          start = offset
          capacity = requested
        }
        bytes = new Uint8Array(binding.memory.buffer, start, capacity)
      }
      this.split = encoder.encodeInto(value, bytes).written
      return this.split + (extra
        ? encoder.encodeInto(extra, bytes.subarray(this.split)).written
        : 0)
    },
    read<T>(): T {
      const output = new Uint8Array(binding.memory.buffer, binding.response(), binding.response_len())
      return JSON.parse(decoder.decode(output)) as T
    },
  }
}

/** 将 Rust 生命周期指令绑定到当前宿主的 Promise。资源释放回调始终由所属模块执行。 */
export function bindLifecycle<T>(binding: { lifecycle: (event: number) => number }, release: () => Promise<T>) {
  let initialized: Promise<void> | undefined
  let notify: (() => void) | undefined
  let closing: Promise<T> | undefined
  return {
    beginInit() {
      if (!binding.lifecycle(0))
        return false
      initialized = new Promise<void>((resolve) => {
        notify = resolve
      })
      return true
    },
    finishInit() {
      binding.lifecycle(1)
      notify?.()
      notify = undefined
      initialized = undefined
    },
    close(): Promise<T> {
      const action = binding.lifecycle(2)
      if (action === 2 && closing)
        return closing
      // 先登记可复用的 Promise，防止驱动在释放连接时同步回调 close。
      let settle!: (result: Promise<T>) => void
      const pending = new Promise<T>((resolve) => {
        settle = resolve
      })
      closing = pending.finally(() => {
        binding.lifecycle(3)
        closing = undefined
      })
      settle(action === 1 && initialized
        ? initialized.then(release)
        : release())
      return closing
    },
  }
}
