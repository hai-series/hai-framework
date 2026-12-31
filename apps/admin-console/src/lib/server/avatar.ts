import type { Buffer } from 'node:buffer'
import { core } from '@h-ai/core'
import { storage } from '@h-ai/storage'

import { avatarExtensions } from '#lib/avatar.js'

export function isAvatarKey(key: string): boolean {
  const extension = /^avatars\/[\w-]+\/[\w-]+(\.[a-z]+)$/.exec(key)?.[1]
  return !!extension && [
    ...avatarExtensions.values(),
  ].includes(extension)
}

/** 仅接受原上传流程能为本账号生成的完整地址，不从第三方 URL 推断对象所有权。 */
export async function removeManagedAvatar(userId: string, avatarUrl: string | undefined, origin: string): Promise<void> {
  if (!avatarUrl || !URL.canParse(avatarUrl))
    return
  const key = new URL(avatarUrl).pathname.split('/').slice(-3).join('/')
  if (!key.startsWith(`avatars/${userId}/`) || !isAvatarKey(key))
    return
  if (avatarUrl !== `${origin}/api/storage/${key}` && avatarUrl !== storage.presign.publicUrl(key))
    return

  // 上传使用独立对象键。事务已提交，清理失败只重试一次并记录诊断。
  const removed = await storage.file.delete(key)
  if (!removed.success) {
    const retry = await storage.file.delete(key)
    if (!retry.success)
      core.logger.warn('Failed to remove unbound avatar', { userId, errorCode: retry.error.code, traceId: retry.error.traceId })
  }
}

/** 校验声明的格式与文件头、尺寸或结尾，禁止把任意文本作为图片上传。 */
export function matchesImage(bytes: Buffer, contentType: string): boolean {
  if (contentType === 'image/gif') {
    return bytes.length >= 14 && /^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6))
      && bytes.readUInt16LE(6) > 0 && bytes.readUInt16LE(8) > 0 && bytes.at(-1) === 0x3B
  }
  if (contentType === 'image/png') {
    if (bytes.length < 33 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.toString('ascii', 12, 16) !== 'IHDR')
      return false
    const width = bytes.readUInt32BE(16)
    const height = bytes.readUInt32BE(20)
    return width > 0 && height > 0 && width <= 4096 && height <= 4096
  }
  if (contentType === 'image/jpeg')
    return bytes.length >= 4 && bytes.subarray(0, 3).toString('hex') === 'ffd8ff' && bytes.subarray(-2).toString('hex') === 'ffd9'
  return contentType === 'image/webp' && bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length
}
