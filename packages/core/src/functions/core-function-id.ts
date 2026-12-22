/** ID 桥接。宿主提供安全随机源，Rust 负责字符映射、格式化和校验。 */
import { coreInput, coreWasm } from '../core-wasm.js'
import { i18n } from '../i18n/core-i18n-utils.js'

const DEFAULT_LENGTH = coreWasm.nano_size()
const decoder = new TextDecoder()

function random(bytes: Uint8Array<ArrayBuffer>): void {
  if (typeof globalThis.crypto?.getRandomValues !== 'function')
    throw new TypeError(i18n.coreM('core_cryptoRandomUnavailable'))
  globalThis.crypto.getRandomValues(bytes)
}

function nanoid(length = DEFAULT_LENGTH): string {
  if (!Number.isSafeInteger(length) || length < 0)
    throw new RangeError('Invalid ID length')
  let result = ''
  // Web Crypto 限制单次随机请求的字节数。每次只借用一个缓冲区。
  for (let offset = 0; offset < length; offset += coreInput.bytes.length) {
    const bytes = coreInput.bytes.subarray(0, length - offset)
    random(bytes)
    if (!coreWasm.nano(bytes.length))
      throw new Error('Invalid ID buffer')
    result += decoder.decode(bytes)
  }
  return result
}

function generateUUID(): string {
  random(coreInput.bytes.subarray(0, 16))
  if (!coreWasm.uuid())
    throw new Error('Invalid UUID buffer')
  return decoder.decode(coreInput.bytes.subarray(0, 36))
}

/**
 * ID 生成工具对象。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const tools = core.id
 * tools.withPrefix('order_')
 * ```
 */
export const id = {
  /**
   * 生成标准 nanoid（默认 21 字符）。
   *
   * @param length - ID 长度
   * @returns nanoid 字符串
   *
   * @example
   * ```ts
   * const id = core.id.generate(16)
   * ```
   */
  generate(length: number = DEFAULT_LENGTH): string {
    return nanoid(length)
  },

  /**
   * 生成短 ID（10 字符）。
   *
   * @example
   * ```ts
   * const shortId = core.id.short()
   * ```
   */
  short(): string {
    return nanoid(10)
  },

  /**
   * 生成带前缀的 ID。
   *
   * @param prefix - 前缀
   * @param length - ID 长度
   *
   * @example
   * ```ts
   * const userId = core.id.withPrefix('user_')
   * ```
   */
  withPrefix(prefix: string, length: number = DEFAULT_LENGTH): string {
    return `${prefix}${nanoid(length)}`
  },

  /**
   * 生成 Trace ID。
   *
   * @example
   * ```ts
   * const traceId = core.id.trace()
   * ```
   */
  trace(): string {
    return `trace-${nanoid()}`
  },

  /**
   * 生成 Request ID。
   *
   * @example
   * ```ts
   * const requestId = core.id.request()
   * ```
   */
  request(): string {
    return `req-${nanoid()}`
  },

  /**
   * 生成 UUID v4。
   *
   * @example
   * ```ts
   * const uuid = core.id.uuid()
   * ```
   */
  uuid(): string {
    return generateUUID()
  },

  /**
   * 验证是否为有效的 UUID v4。
   *
   * @example
   * ```ts
   * core.id.isValidUUID('f47ac10b-58cc-4372-a567-0e02b2c3d479')
   * ```
   */
  isValidUUID(uuid: string): boolean {
    return Boolean(coreWasm.valid_uuid(coreInput.encode(uuid)))
  },

  /**
   * 验证是否为有效的 nanoid。
   *
   * @param str - 待验证字符串
   * @param length - 期望长度
   *
   * @example
   * ```ts
   * core.id.isValidNanoId('abc', 3)
   * ```
   */
  isValidNanoId(str: string, length: number = DEFAULT_LENGTH): boolean {
    const value = String(str)
    const size = coreInput.bytes.length
    if (value.length !== length)
      return false
    if (value.length <= size)
      return Boolean(coreWasm.valid_nano(coreInput.encode(value), length))
    for (let i = 0; i < value.length; i += size) {
      const part = value.slice(i, i + size)
      if (!coreWasm.valid_nano(coreInput.encode(part), part.length))
        return false
    }
    return true
  },
}
