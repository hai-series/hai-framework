import { Buffer } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { storage } from '@h-ai/storage'
import { avatarExtensions } from '#lib/avatar.js'

import * as m from '#lib/paraglide/messages.js'
import { matchesImage, removeManagedAvatar } from '#lib/server/avatar.js'

/** 头像上传大小上限：2MB */
const MAX_AVATAR_SIZE = 2 * 1024 * 1024

/**
 * 上传头像并保存至当前用户资料，返回公开可访问 URL。
 *
 * 说明：
 * - 本地 `/api/storage/[...key]` 只公开服务器生成的规范头像路径
 * - 优先使用 `storage.presign.publicUrl(key)`，本地存储回退到该头像端点
 * - 绑定时复核本人会话，成功后清理事务实际替换的旧头像
 * - 绑定失败时回查账号，只删除确认未绑定的新文件
 *
 * @returns 上传处理结果，成功时返回头像 URL
 */
export const POST = kit.handler(async ({ request, locals, cookies }) => {
  await kit.guard.requireSensitive(iam, { request, cookies }, 'iam.profile.avatar')
  const locale = locals.locale === 'en-US'
    ? 'en-US'
    : locals.locale === 'ja-JP'
      ? 'ja-JP'
      : 'zh-CN'
  if (!locals.accessToken) {
    return kit.response.unauthorized(m.common_error({}, { locale }))
  }
  if (iam.publicConfig?.reauthentication?.enabled) {
    const checked = await iam.auth.checkSensitiveOperation(locals.accessToken, 'iam.profile.update', request.headers.get('x-hai-profile-reauthentication') ?? undefined)
    if (!checked.success)
      return kit.response.fromError(checked.error)
  }
  const userResult = await iam.user.getCurrentUser(locals.accessToken)
  if (!userResult.success)
    return kit.response.fromError(userResult.error)

  const formData = await request.formData()
  const file = formData.get('file')
  if (!(file instanceof File)) {
    return kit.response.badRequest(m.api_common_required_fields({}, { locale }))
  }

  const ext = avatarExtensions.get(file.type)
  if (!ext) {
    return kit.response.badRequest(m.api_auth_avatar_invalid_type({}, { locale }))
  }

  if (file.size > MAX_AVATAR_SIZE) {
    return kit.response.badRequest(m.api_auth_avatar_size_exceeded({}, { locale }))
  }

  const userId = userResult.data.id
  // 使用随机后缀避免同名覆盖，路径按用户隔离
  const hash = randomBytes(8).toString('hex')
  const key = `avatars/${userId}/${hash}${ext}`

  const buffer = Buffer.from(await file.arrayBuffer())
  if (!matchesImage(buffer, file.type))
    return kit.response.badRequest(m.api_auth_avatar_invalid_type({}, { locale }))
  const putResult = await storage.file.put(key, buffer, { contentType: file.type })
  if (!putResult.success) {
    return kit.response.internalError(m.common_error({}, { locale }))
  }

  // 头像优先使用公开存储地址，本地存储由只开放规范头像键的端点读取。
  const origin = new URL(request.url).origin
  const encodedKey = key.split('/').map(segment => encodeURIComponent(segment)).join('/')
  const avatarUrl = storage.presign.publicUrl(key) ?? `${origin}/api/storage/${encodedKey}`
  const updated = await iam.user.replaceAvatar(userId, avatarUrl, { accessToken: locals.accessToken })
  if (!updated.success) {
    // 事务提交的回执可能丢失，只清理已确认没有绑定的新文件。
    const latest = await iam.user.getUser(userId)
    if (latest.success && latest.data?.avatarUrl !== avatarUrl) {
      const removed = await storage.file.delete(key)
      if (!removed.success)
        core.logger.warn('Failed to clean up rejected avatar', { error: removed.error.code })
    }
    else if (!latest.success) {
      core.logger.warn('Avatar cleanup deferred after read failure', { error: latest.error.code })
    }
    return kit.response.fromError(updated.error)
  }

  await removeManagedAvatar(userId, updated.data.previousAvatarUrl, origin)
  return kit.response.ok({ avatar: avatarUrl })
})
