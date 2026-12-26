/**
 * =============================================================================
 * Admin Console - 本地头像公开读取端点
 * =============================================================================
 *
 * 仅用于本地开发 / E2E 下为 local storage 提供公开可访问 URL。
 * 若上游已提供 `storage.presign.publicUrl()`，业务优先使用上游公开地址。
 * =============================================================================
 */

import { arrayBuffer } from 'node:stream/consumers'
import { kit } from '@h-ai/kit'
import { storage } from '@h-ai/storage'
import * as m from '#lib/paraglide/messages.js'

import { isAvatarKey } from '#lib/server/avatar.js'

function isSafeStorageKey(key: string): boolean {
  return key.length > 0
    && !key.startsWith('/')
    && !key.includes('\\')
    && !key.split('/').some(segment => segment === '..' || segment.length === 0)
}

export const GET = kit.handler(async ({ params, locals, request }) => {
  const locale = locals.locale === 'en-US'
    ? 'en-US'
    : locals.locale === 'ja-JP'
      ? 'ja-JP'
      : 'zh-CN'
  const key = params.key

  if (!key || !isSafeStorageKey(key)) {
    return kit.response.badRequest(m.common_error({}, { locale }))
  }

  // 只开放服务器生成的规范头像键，避免 Windows 大小写/尾点别名绕过私有文件边界。
  if (!isAvatarKey(key))
    return kit.response.notFound(m.common_error({}, { locale }))

  const opened = await storage.file.getStreamWithMetadata(key, { signal: request.signal })
  if (!opened.success)
    return kit.response.notFound(m.common_error({}, { locale }))

  try {
    const { metadata, stream } = opened.data
    const bytes = await arrayBuffer(stream)
    return new Response(bytes, {
      headers: {
        'cache-control': 'public, max-age=300',
        'content-length': String(bytes.byteLength),
        'content-type': metadata.contentType || 'application/octet-stream',
        'x-content-type-options': 'nosniff',
        ...(metadata.etag
          ? { etag: metadata.etag }
          : {}),
      },
    })
  }
  finally {
    await opened.data.close()
  }
})
