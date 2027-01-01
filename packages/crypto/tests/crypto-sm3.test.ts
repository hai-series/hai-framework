import { beforeAll, describe, expect, it } from 'vitest'
import { crypto } from '../src/index.js'

describe('crypto.hash', () => {
  beforeAll(async () => {
    await crypto.init()
  })

  // ─── 哈希基本功能 ───

  it('matches independent SM3 and HMAC vectors with UTF-8 input', () => {
    const text = '协议测试 / 🔐'
    expect(crypto.hash.hash(text)).toEqual({ success: true, data: '56fe4ef6fe5e6616e886c69f3838d6c77b51952a661a7d0baebbe95be007da48' })
    expect(crypto.hash.hmac(text, '示例')).toEqual({ success: true, data: '2d3632a35615d62815322ac7907020289d60f06e461d4645029f91f2bcd6825d' })
  })

  it('should hash string and produce 64-char hex', () => {
    const hash = crypto.hash.hash('hello')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    // SM3 输出 256 位 = 64 个十六进制字符
    expect(hash.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  it('should produce deterministic hash for same input', () => {
    const hash1 = crypto.hash.hash('hello')
    const hash2 = crypto.hash.hash('hello')
    expect(hash1.success && hash2.success).toBe(true)
    if (!hash1.success || !hash2.success)
      return

    expect(hash1.data).toBe(hash2.data)
  })

  it('should produce different hashes for different inputs', () => {
    const hash1 = crypto.hash.hash('hello')
    const hash2 = crypto.hash.hash('world')
    expect(hash1.success && hash2.success).toBe(true)
    if (!hash1.success || !hash2.success)
      return

    expect(hash1.data).not.toBe(hash2.data)
  })

  it('should hash empty string', () => {
    const hash = crypto.hash.hash('')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    expect(hash.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  it('should hash Chinese text', () => {
    const hash = crypto.hash.hash('你好世界')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    expect(hash.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  // ─── 输入格式 ───

  it('should hash Uint8Array input', () => {
    const input = new TextEncoder().encode('hello')
    const hash = crypto.hash.hash(input)
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    expect(hash.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  it('should hash hex input when inputEncoding is hex', () => {
    const hash = crypto.hash.hash('68656c6c6f', { inputEncoding: 'hex' })
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    expect(hash.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  // ─── 验证 ───

  it('should hash and verify', () => {
    const hash = crypto.hash.hash('hello')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    const verified = crypto.hash.verify('hello', hash.data)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return

    expect(verified.data).toBe(true)
  })

  it('should verify false when hash does not match', () => {
    const hash = crypto.hash.hash('hello')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    const verified = crypto.hash.verify('hello', `${hash.data}00`)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return

    expect(verified.data).toBe(false)
  })

  it('should verify case-insensitively', () => {
    const hash = crypto.hash.hash('hello')
    expect(hash.success).toBe(true)
    if (!hash.success)
      return

    const upperHash = hash.data.toUpperCase()
    const verified = crypto.hash.verify('hello', upperHash)
    expect(verified.success).toBe(true)
    if (!verified.success)
      return

    expect(verified.data).toBe(true)
  })

  // ─── HMAC ───

  it('should calculate hmac', () => {
    const hmac = crypto.hash.hmac('data', 'secret')
    expect(hmac.success).toBe(true)
    if (!hmac.success)
      return

    expect(hmac.data).toMatch(/^[0-9a-f]{64}$/i)
  })

  it('should produce stable hmac with same inputs', () => {
    const first = crypto.hash.hmac('data', 'secret')
    const second = crypto.hash.hmac('data', 'secret')
    expect(first.success && second.success).toBe(true)
    if (!first.success || !second.success)
      return

    expect(first.data).toBe(second.data)
  })

  it('should produce different hmac with different keys', () => {
    const hmac1 = crypto.hash.hmac('data', 'key1')
    const hmac2 = crypto.hash.hmac('data', 'key2')
    expect(hmac1.success && hmac2.success).toBe(true)
    if (!hmac1.success || !hmac2.success)
      return

    expect(hmac1.data).not.toBe(hmac2.data)
  })

  it('should produce different hmac with different data', () => {
    const hmac1 = crypto.hash.hmac('data1', 'secret')
    const hmac2 = crypto.hash.hmac('data2', 'secret')
    expect(hmac1.success && hmac2.success).toBe(true)
    if (!hmac1.success || !hmac2.success)
      return

    expect(hmac1.data).not.toBe(hmac2.data)
  })

  it('should calculate hmac with long key', () => {
    const longKey = 'k'.repeat(100)
    const hmac = crypto.hash.hmac('data', longKey)
    expect(hmac.success).toBe(true)
    if (!hmac.success)
      return

    expect(hmac.data).toMatch(/^[0-9a-f]{64}$/i)
  })
})
