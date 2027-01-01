/**
 * @h-ai/crypto — SM2 非对称加密
 *
 * 提供 SM2 密钥对生成、加解密、签名与验签操作。
 * @module crypto-sm2
 */

import type { HaiResult } from '@h-ai/core'

import type { AsymmetricEncryptOptions, AsymmetricOperations, KeyPair, SignOptions } from './crypto-types.js'
import { core } from '@h-ai/core'
import { bytesToHex, generateKeyPair, hexToBytes, sm2Decrypt, sm2Encrypt, sm2Sign, sm2Verify, utf8ToBytes } from 'sm-cipher'
import { cryptoM } from './crypto-i18n.js'
import { isValidSM2PublicKey } from './crypto-public-key.js'
import { HaiCryptoError } from './crypto-types.js'
import { base64ToHex, hexToBase64 } from './crypto-utils.js'

const SM2_PRIVATE_KEY_REGEX = /^[0-9a-f]{64}$/i
// SM2 签名要求 1 <= d <= n-2；n-1 会使 (1+d) 不可逆，底层签名循环无法结束。
const SM2_PRIVATE_KEY_MAX = 0xFFFFFFFEFFFFFFFFFFFFFFFFFFFFFFFF7203DF6B21C6052B53BBF40939D54121n

// ─── SM2 算法实现 ───

/**
 * 创建模块内部 SM2 原语；支持匹配的密文模式与 hex/base64 编码，公钥验证实际曲线点。
 * 包用户通过初始化后的 crypto.asymmetric 访问。
 * @returns 非对称操作；加密与签名使用不同方法，不能用加密代替发送方认证。
 *
 * @example 模块内部上下文
 * ```ts
 * const asymmetric = createSM2()
 * const generated = asymmetric.generateKeyPair()
 * if (!generated.success) throw new Error(generated.error.message)
 * const encrypted = asymmetric.encrypt('hello', generated.data.publicKey)
 * if (!encrypted.success) throw new Error(encrypted.error.message)
 * const decrypted = asymmetric.decrypt(encrypted.data, generated.data.privateKey)
 * if (!decrypted.success) throw new Error(decrypted.error.message)
 * ```
 */
export function createSM2(): AsymmetricOperations {
  return {
    /**
     * 生成 SM2 密钥对
     *
     * @returns 成功时返回包含公钥（130 字符含 04 前缀）和私钥（64 字符）的密钥对
     */
    generateKeyPair(): HaiResult<KeyPair> {
      try {
        const keyPair = generateKeyPair()
        return core.ok({
          publicKey: bytesToHex(keyPair.publicKey),
          privateKey: bytesToHex(keyPair.privateKey),
        })
      }
      catch (error) {
        return core.err(
          HaiCryptoError.KEY_GENERATION_FAILED,
          cryptoM('crypto_sm2KeyPairGenerateFailed', {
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
     * SM2 非对称加密
     *
     * 公钥自动补齐 04 前缀；支持 hex/base64 输出。
     *
     * @param data - 非空明文，空字符串返回 INVALID_INPUT
     * @param publicKey - 公钥（支持带/不带 04 前缀）
     * @param options - 加密选项（密文模式、输出格式）
     * @returns 成功时返回密文；失败时返回 INVALID_INPUT、INVALID_KEY 或 ENCRYPTION_FAILED
     */
    encrypt(
      data: string,
      publicKey: string,
      options: AsymmetricEncryptOptions = {},
    ): HaiResult<string> {
      if (!this.isValidPublicKey(publicKey)) {
        return core.err(
          HaiCryptoError.INVALID_KEY,
          cryptoM('crypto_sm2PublicKeyInvalid'),
        )
      }

      try {
        const { cipherMode = 1, outputFormat = 'hex' } = options
        // 密文中必须包含至少一个明文字节，与解密入口的长度校验一致。
        if (typeof data !== 'string' || data.length === 0
          || (cipherMode !== 0 && cipherMode !== 1) || (outputFormat !== 'hex' && outputFormat !== 'base64')) {
          return core.err(HaiCryptoError.INVALID_INPUT, cryptoM('crypto_inputInvalid'))
        }
        // 确保公钥带 04 前缀
        const key = publicKey.length === 130
          ? publicKey
          : `04${publicKey}`
        const encrypted = bytesToHex(sm2Encrypt(utf8ToBytes(data), hexToBytes(key), cipherMode))

        if (!encrypted) {
          return core.err(
            HaiCryptoError.ENCRYPTION_FAILED,
            cryptoM('crypto_sm2EncryptEmpty'),
          )
        }

        if (outputFormat === 'base64') {
          return core.ok(hexToBase64(encrypted))
        }

        return core.ok(encrypted)
      }
      catch (error) {
        return core.err(
          HaiCryptoError.ENCRYPTION_FAILED,
          cryptoM('crypto_sm2EncryptFailed', {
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
     * SM2 非对称解密
     *
     * 按显式编码或检测转换为 hex 后解密，C3 认证失败返回 DECRYPTION_FAILED。
     *
     * @param ciphertext - 密文（hex 或 base64）
     * @param privateKey - 私钥（64 字符十六进制）
     * @param options - 解密选项（密文模式需与加密时一致）
     * @returns 成功时返回明文；失败时返回 INVALID_KEY 或 DECRYPTION_FAILED
     */
    decrypt(
      ciphertext: string,
      privateKey: string,
      options: AsymmetricEncryptOptions = {},
    ): HaiResult<string> {
      if (!this.isValidPrivateKey(privateKey)) {
        return core.err(
          HaiCryptoError.INVALID_KEY,
          cryptoM('crypto_sm2PrivateKeyInvalid'),
        )
      }

      try {
        const { cipherMode = 1, outputFormat } = options
        if ((cipherMode !== 0 && cipherMode !== 1)
          || (outputFormat !== undefined && outputFormat !== 'hex' && outputFormat !== 'base64')) {
          return core.err(HaiCryptoError.INVALID_INPUT, cryptoM('crypto_inputInvalid'))
        }
        // 显式 Base64 或非 Hex 输入走完整解码，不依赖 +、/、= 的启发式。
        const input = outputFormat === 'base64' || /[^a-f0-9]/i.test(ciphertext)
          ? base64ToHex(ciphertext)
          : ciphertext
        // C1 64 字节、C3 32 字节，C2 至少包含一个字节；拒绝不完整和畸形编码。
        if (input.length <= 192 || input.length % 2 !== 0 || /[^a-f0-9]/i.test(input))
          return core.err(HaiCryptoError.DECRYPTION_FAILED, cryptoM('crypto_sm2DecryptFailed'))

        const bytes = sm2Decrypt(hexToBytes(input), hexToBytes(privateKey), cipherMode)
        const decrypted = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)

        if (decrypted.length === 0) {
          return core.err(
            HaiCryptoError.DECRYPTION_FAILED,
            cryptoM('crypto_sm2DecryptFailed'),
          )
        }

        return core.ok(decrypted)
      }
      catch (error) {
        return core.err(
          HaiCryptoError.DECRYPTION_FAILED,
          cryptoM('crypto_sm2DecryptFailedWithError', {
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
     * SM2 数字签名
     *
     * 默认对数据先做哈希（hash=true），使用 userId 作为签名附加参数。
     *
     * @param data - 待签名数据
     * @param privateKey - 私钥（64 字符十六进制）
     * @param options - 签名选项（hash 开关、userId）
     * @returns 成功时返回签名字符串；失败时返回 INVALID_KEY 或 SIGN_FAILED
     */
    sign(
      data: string,
      privateKey: string,
      options: SignOptions = {},
    ): HaiResult<string> {
      if (!this.isValidPrivateKey(privateKey)) {
        return core.err(
          HaiCryptoError.INVALID_KEY,
          cryptoM('crypto_sm2PrivateKeyInvalid'),
        )
      }

      try {
        const { hash = true, userId = '1234567812345678' } = options
        const signature = bytesToHex(sm2Sign(utf8ToBytes(data), hexToBytes(privateKey), {
          hash,
          userId: utf8ToBytes(userId),
        }))

        if (!signature) {
          return core.err(
            HaiCryptoError.SIGN_FAILED,
            cryptoM('crypto_sm2SignEmpty'),
          )
        }

        return core.ok(signature)
      }
      catch (error) {
        return core.err(
          HaiCryptoError.SIGN_FAILED,
          cryptoM('crypto_sm2SignFailed', {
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
     * SM2 签名验证
     *
     * 公钥自动补齐 04 前缀；hash/userId 需与签名时一致。
     *
     * @param data - 原始数据
     * @param signature - 签名值
     * @param publicKey - 公钥（支持带/不带 04 前缀）
     * @param options - 验签选项（hash 开关、userId）
     * @returns 成功时返回 boolean；失败时返回 INVALID_KEY 或 VERIFY_FAILED
     */
    verify(
      data: string,
      signature: string,
      publicKey: string,
      options: SignOptions = {},
    ): HaiResult<boolean> {
      if (!this.isValidPublicKey(publicKey)) {
        return core.err(
          HaiCryptoError.INVALID_KEY,
          cryptoM('crypto_sm2PublicKeyInvalid'),
        )
      }

      try {
        const { hash = true, userId = '1234567812345678' } = options
        // 只接受定长的 r 和 s，拒绝超长、前导填充和非 Hex 的非规范签名。
        if (typeof signature !== 'string' || signature.length !== 128 || !/^[a-f0-9]{128}$/i.test(signature))
          return core.ok(false)
        // 确保公钥带 04 前缀
        const key = publicKey.length === 130
          ? publicKey
          : `04${publicKey}`
        return core.ok(sm2Verify(utf8ToBytes(data), hexToBytes(signature), hexToBytes(key), {
          hash,
          userId: utf8ToBytes(userId),
        }))
      }
      catch (error) {
        return core.err(
          HaiCryptoError.VERIFY_FAILED,
          cryptoM('crypto_sm2VerifyFailed', {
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
     * 校验公钥编码及曲线点是否合法
     *
     * 合法格式：128 字符十六进制（无前缀）或 130 字符（含 04 前缀）。
     *
     * @param key - 待校验公钥
     * @returns 编码有效且为 SM2 曲线上的非无穷远点时返回 true
     * @example `crypto.asymmetric.isValidPublicKey(clientPublicKey)`
     */
    isValidPublicKey(key: unknown): key is string {
      return isValidSM2PublicKey(key)
    },

    /**
     * 校验私钥编码和有效签名标量范围
     *
     * 64 字符十六进制，数值须为 1～n-2；排除零、越界和不可签名的 n-1。
     *
     * @param key - 待校验私钥
     * @returns 格式合法返回 true
     */
    isValidPrivateKey(key: string): boolean {
      if (!key || typeof key !== 'string')
        return false
      // 私钥长度：64 字符
      if (key.length !== 64 || !SM2_PRIVATE_KEY_REGEX.test(key))
        return false
      const scalar = BigInt(`0x${key}`)
      return scalar > 0n && scalar <= SM2_PRIVATE_KEY_MAX
    },
  }
}
