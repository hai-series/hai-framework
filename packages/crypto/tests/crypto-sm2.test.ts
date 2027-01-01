import { beforeAll, describe, expect, it } from 'vitest'
import { crypto, HaiCryptoError } from '../src/index.js'

describe('crypto.asymmetric', () => {
  beforeAll(async () => {
    await crypto.init()
  })

  // ─── 密钥对生成 ───

  it('should generate valid key pair', () => {
    const result = crypto.asymmetric.generateKeyPair()
    expect(result.success).toBe(true)
    if (!result.success)
      return

    expect(crypto.asymmetric.isValidPublicKey(result.data.publicKey)).toBe(true)
    expect(crypto.asymmetric.isValidPrivateKey(result.data.privateKey)).toBe(true)
  })

  it('should generate different key pairs each time', () => {
    const pair1 = crypto.asymmetric.generateKeyPair()
    const pair2 = crypto.asymmetric.generateKeyPair()
    expect(pair1.success && pair2.success).toBe(true)
    if (!pair1.success || !pair2.success)
      return

    expect(pair1.data.privateKey).not.toBe(pair2.data.privateKey)
  })

  // ─── 密钥格式校验 ───

  // 公开测试标量 11 对应的无前缀公钥，X 坐标本身也以 04 开头。
  const legacyPublicKey = '04b3cb10c9c6d8e27c1aab770f67f543125dcdd589c2ff82668c74d78ce20ace63516355287e39fe4918e5c02e2b0b930c94816e63c4bc72739a8fd805174a4b'

  it.each([
    { hash: true, signature: '99a8154b93774b561b7ea56838479a0c297de3acf4a2ad5d671add6a4bf3bc0be117b5b27da2f49fbf5a29e9f350e238d03638a122e275e30b9ce378dd62cdfa' },
    { hash: false, signature: 'a01c096811c6888830de598ff9c2c08f1afe0e6a16d336a28b9b938bf21d6d09d478ef5594a4bdf5a4e138272ebd3e7c34e775d5d6eca095d1eca11937f7431c' },
  ])('verifies a signature from the previous implementation with hash=$hash', ({ hash, signature }) => {
    const result = crypto.asymmetric.verify('旧版签名 / 🔐', signature, legacyPublicKey, { hash, userId: 'orders-service' })
    expect(result).toEqual({ success: true, data: true })
  })

  // 由独立实现用上方公开测试点生成，覆盖两种密文排列和多字节明文。
  it.each([
    { cipherMode: 0, ciphertext: 'e33644284625ba8ebc65355e4328a975990db3ce8fd4e319a8d0a07a84abd9ef6390608504a4a0aeab2993df3e50e10a70b01edbaf641f39cd781d439118515cd49afaca2e1029df5a4fb5cfc38177941fe72b1f68ac753c5e407ad4d3620a403991b3d3d11d1f89f9d6aba21226a6fa033af9' },
    { cipherMode: 1, ciphertext: 'e94ae2b9d90659166ee89d7f7c5c459c48b5ba81384d753a796016abcee6a999969305e54f6476c35798ac88f96ac00ce2ac05cd6d01c473997079d070d7c83b3d7794f6ac211e448a19a5a1652ad793346b8cc0fc09f4b3957ef4b158766bb35bbfc22cc4b8c5f8f2b559445e00bb5215e737' },
  ] as const)('decrypts an interoperable SM2 ciphertext with cipherMode=$cipherMode', ({ cipherMode, ciphertext }) => {
    const result = crypto.asymmetric.decrypt(ciphertext, (11).toString(16).padStart(64, '0'), { cipherMode })
    expect(result).toEqual({ success: true, data: '协议测试 / 🔐' })
  })

  it('handles an unprefixed public key whose X coordinate itself starts with 04', () => {
    const publicKey = legacyPublicKey
    const privateKey = (11).toString(16).padStart(64, '0')
    expect(crypto.asymmetric.isValidPublicKey(publicKey)).toBe(true)
    const encrypted = crypto.asymmetric.encrypt('prefix-boundary', publicKey)
    expect(encrypted.success).toBe(true)
    if (!encrypted.success)
      return
    const decrypted = crypto.asymmetric.decrypt(encrypted.data, privateKey)
    expect(decrypted.success && decrypted.data).toBe('prefix-boundary')
    const signature = crypto.asymmetric.sign('prefix-boundary', privateKey)
    expect(signature.success).toBe(true)
    if (!signature.success)
      return
    const verified = crypto.asymmetric.verify('prefix-boundary', signature.data, publicKey)
    expect(verified.success && verified.data).toBe(true)
  })

  it('should accept public key without 04 prefix', () => {
    const result = crypto.asymmetric.generateKeyPair()
    expect(result.success).toBe(true)
    if (!result.success)
      return

    const publicKey = result.data.publicKey
    const trimmed = publicKey.startsWith('04')
      ? publicKey.slice(2)
      : publicKey
    expect(crypto.asymmetric.isValidPublicKey(trimmed)).toBe(true)
  })

  it('should reject empty string as public key', () => {
    expect(crypto.asymmetric.isValidPublicKey('')).toBe(false)
  })

  it('should reject short string as public key', () => {
    expect(crypto.asymmetric.isValidPublicKey('04abcdef')).toBe(false)
  })

  it('should reject non-hex characters in public key', () => {
    const nonHex = `04${'zz'.repeat(64)}`
    expect(crypto.asymmetric.isValidPublicKey(nonHex)).toBe(false)
  })

  it('should reject empty string as private key', () => {
    expect(crypto.asymmetric.isValidPrivateKey('')).toBe(false)
  })

  it('should reject short string as private key', () => {
    expect(crypto.asymmetric.isValidPrivateKey('1234')).toBe(false)
  })

  it('should reject non-hex characters in private key', () => {
    const nonHex = 'zz'.repeat(32)
    expect(crypto.asymmetric.isValidPrivateKey(nonHex)).toBe(false)
  })

  // ─── 加密解密 ───

  it('should encrypt and decrypt roundtrip', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const encrypted = crypto.asymmetric.encrypt('hello', keyPair.data.publicKey)
    expect(encrypted.success).toBe(true)
    if (!encrypted.success)
      return

    const decrypted = crypto.asymmetric.decrypt(encrypted.data, keyPair.data.privateKey)
    expect(decrypted.success).toBe(true)
    if (!decrypted.success)
      return

    expect(decrypted.data).toBe('hello')
  })

  it('should encrypt and decrypt with base64 output', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const encrypted = crypto.asymmetric.encrypt('hello', keyPair.data.publicKey, { outputFormat: 'base64' })
    expect(encrypted.success).toBe(true)
    if (!encrypted.success)
      return

    // base64 密文应能被自动检测并解密
    const decrypted = crypto.asymmetric.decrypt(encrypted.data, keyPair.data.privateKey)
    expect(decrypted.success).toBe(true)
    if (!decrypted.success)
      return

    expect(decrypted.data).toBe('hello')
  })

  it('should encrypt and decrypt with cipherMode=0 (C1C2C3)', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const encrypted = crypto.asymmetric.encrypt('hello', keyPair.data.publicKey, { cipherMode: 0 })
    expect(encrypted.success).toBe(true)
    if (!encrypted.success)
      return

    const decrypted = crypto.asymmetric.decrypt(encrypted.data, keyPair.data.privateKey, { cipherMode: 0 })
    expect(decrypted.success).toBe(true)
    if (!decrypted.success)
      return

    expect(decrypted.data).toBe('hello')
  })

  it('should encrypt and decrypt Chinese text', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const text = '你好世界'
    const encrypted = crypto.asymmetric.encrypt(text, keyPair.data.publicKey)
    expect(encrypted.success).toBe(true)
    if (!encrypted.success)
      return

    const decrypted = crypto.asymmetric.decrypt(encrypted.data, keyPair.data.privateKey)
    expect(decrypted.success).toBe(true)
    if (!decrypted.success)
      return

    expect(decrypted.data).toBe(text)
  })

  it('should return INVALID_KEY for invalid public key on encrypt', () => {
    const result = crypto.asymmetric.encrypt('data', 'invalid-key')
    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(result.error.code).toBe(HaiCryptoError.INVALID_KEY.code)
  })

  it('should return INVALID_KEY for invalid private key on decrypt', () => {
    const result = crypto.asymmetric.decrypt('abcd', 'invalid-private-key')
    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(result.error.code).toBe(HaiCryptoError.INVALID_KEY.code)
  })

  // ─── 签名验签 ───

  it('should sign and verify', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const signature = crypto.asymmetric.sign('payload', keyPair.data.privateKey)
    expect(signature.success).toBe(true)
    if (!signature.success)
      return

    const verified = crypto.asymmetric.verify('payload', signature.data, keyPair.data.publicKey)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return

    expect(verified.data).toBe(true)
  })

  it('should return false when signature does not match payload', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const signature = crypto.asymmetric.sign('payload', keyPair.data.privateKey)
    expect(signature.success).toBe(true)
    if (!signature.success)
      return

    const verified = crypto.asymmetric.verify('another', signature.data, keyPair.data.publicKey)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return

    expect(verified.data).toBe(false)
  })

  it('should sign with custom userId and verify', () => {
    const keyPair = crypto.asymmetric.generateKeyPair()
    expect(keyPair.success).toBe(true)
    if (!keyPair.success)
      return

    const customOpts = { userId: 'customUser1234567' }
    const signature = crypto.asymmetric.sign('data', keyPair.data.privateKey, customOpts)
    expect(signature.success).toBe(true)
    if (!signature.success)
      return

    // 同一 userId 验签应通过
    const verified = crypto.asymmetric.verify('data', signature.data, keyPair.data.publicKey, customOpts)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return
    expect(verified.data).toBe(true)

    // 不同 userId 验签应失败
    const wrongUser = crypto.asymmetric.verify('data', signature.data, keyPair.data.publicKey, { userId: 'wrongUser12345678' })
    expect(wrongUser.success).toBe(true)
    if (!wrongUser.success)
      return
    expect(wrongUser.data).toBe(false)
  })

  it('should return INVALID_KEY for invalid private key in sign', () => {
    const result = crypto.asymmetric.sign('payload', 'invalid-private-key')
    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(result.error.code).toBe(HaiCryptoError.INVALID_KEY.code)
  })

  it('should return INVALID_KEY for invalid public key in verify', () => {
    const result = crypto.asymmetric.verify('data', 'fakesig', 'invalid-public-key')
    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(result.error.code).toBe(HaiCryptoError.INVALID_KEY.code)
  })
})
