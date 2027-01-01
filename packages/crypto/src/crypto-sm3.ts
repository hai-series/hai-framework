/**
 * @h-ai/crypto — SM3 哈希
 *
 * 提供 SM3 消息摘要与 HMAC 操作。
 * @module crypto-sm3
 */

import type { HaiResult } from '@h-ai/core'
import type { HashOperations, HashOptions } from './crypto-types.js'
import { core } from '@h-ai/core'
import { bytesToHex, hexToBytes, sm3, sm3Hmac, utf8ToBytes } from 'sm-cipher'
import { cryptoM } from './crypto-i18n.js'
import { HaiCryptoError } from './crypto-types.js'

// ─── SM3 算法实现 ───

/**
 * 创建模块内部 SM3 摘要/HMAC 操作；HMAC 使用 SM3，不是 HMAC-SHA256。
 * @returns 同步 HaiResult 操作；调用方判断 success 后读取摘要或匹配结果。
 *
 * @example 模块内部上下文
 * ```ts
 * const hash = createSM3()
 * const digest = hash.hash(new Uint8Array([104, 105]))
 * if (!digest.success) throw new Error(digest.error.message)
 * const verified = hash.verify('hi', digest.data)
 * if (!verified.success) throw new Error(verified.error.message)
 * ```
 */
export function createSM3(): HashOperations {
  return {
    /**
     * 计算 SM3 哈希
     *
     * 支持字符串（UTF-8/Hex）和 Uint8Array 输入。
     *
     * @param data - 待哈希数据
     * @param options - 输入编码与输出格式
     * @returns 成功时返回 64 字符十六进制哈希值；失败时返回 INVALID_INPUT 或 HASH_FAILED
     */
    hash(
      data: string | Uint8Array,
      options: HashOptions = {},
    ): HaiResult<string> {
      try {
        const { inputEncoding = 'utf8' } = options
        if ((inputEncoding !== 'utf8' && inputEncoding !== 'hex')
          || (typeof data !== 'string' && !(data instanceof Uint8Array))) {
          return core.err(HaiCryptoError.INVALID_INPUT, cryptoM('crypto_inputInvalid'))
        }
        let input: Uint8Array
        if (typeof data !== 'string') {
          input = data
        }
        else if (inputEncoding === 'hex') {
          if (data.length % 2 !== 0 || /[^a-f0-9]/i.test(data))
            return core.err(HaiCryptoError.INVALID_INPUT, cryptoM('crypto_sm3HexInvalid'))
          input = hexToBytes(data)
        }
        else {
          input = utf8ToBytes(data)
        }
        const result = bytesToHex(sm3(input))

        if (!result) {
          return core.err(
            HaiCryptoError.HASH_FAILED,
            cryptoM('crypto_sm3HashEmpty'),
          )
        }

        return core.ok(result)
      }
      catch (error) {
        return core.err(
          HaiCryptoError.HASH_FAILED,
          cryptoM('crypto_sm3HashFailed', {
            params: {
              error: error instanceof Error
                ? error.message
                : String(error),
            },
          }),
          error,
        )
      }
    },

    /**
     * 计算 HMAC-SM3 消息认证码
     *
     * 实现遵循 RFC 2104；密钥超过块大小（64 字节）时先对密钥做哈希。
     *
     * @param data - 待计算数据
     * @param key - HMAC 密钥
     * @returns 成功时返回 64 字符十六进制 HMAC 值；失败时返回 HMAC_FAILED
     */
    hmac(data: string, key: string): HaiResult<string> {
      try {
        return core.ok(bytesToHex(sm3Hmac(utf8ToBytes(key), utf8ToBytes(data))))
      }
      catch (error) {
        return core.err(
          HaiCryptoError.HMAC_FAILED,
          cryptoM('crypto_sm3HmacFailed', {
            params: {
              error: error instanceof Error
                ? error.message
                : String(error),
            },
          }),
          error,
        )
      }
    },

    /**
     * 验证数据的哈希是否匹配
     *
     * 对数据做 SM3 哈希后与期望值比较（忽略大小写）。
     *
     * @param data - 原始数据
     * @param expectedHash - 期望的哈希值
     * @returns 成功时返回 boolean；失败时返回 HASH_FAILED
     */
    verify(data: string, expectedHash: string): HaiResult<boolean> {
      try {
        const hashResult = bytesToHex(sm3(utf8ToBytes(data)))
        return core.ok(core.string.constantTimeEqual(hashResult.toLowerCase(), expectedHash.toLowerCase()))
      }
      catch (error) {
        return core.err(
          HaiCryptoError.HASH_FAILED,
          cryptoM('crypto_sm3VerifyFailed', {
            params: {
              error: error instanceof Error
                ? error.message
                : String(error),
            },
          }),
          error,
        )
      }
    },
  }
}
