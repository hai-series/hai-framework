/**
 * =============================================================================
 * H5 App - 当前用户的私有图片读取 API
 * =============================================================================
 *
 * 上传图和识图原图统一经当前会话检查后读取，不向浏览器公开整个存储空间。
 * =============================================================================
 */

import { arrayBuffer } from 'node:stream/consumers'
import { kit } from '@h-ai/kit'
import { storage } from '@h-ai/storage'
import * as m from '#lib/paraglide/messages.js'
import { baseLocale, isLocale } from '#lib/paraglide/runtime.js'
import { canReadOwnedImage } from '#lib/server/storage-access.js'

function isSafeStorageKey(key: string): boolean {
  return key.length > 0
    && !key.startsWith('/')
    && !key.includes('\\')
    && !key.split('/').some(segment => segment === '..' || segment.length === 0)
}

export const GET = kit.handler(async ({ params, locals, request }) => {
  const locale = isLocale(locals.locale)
    ? locals.locale
    : baseLocale
  const key = params.key
  const userId = locals.session?.userId
  if (!userId)
    return kit.response.unauthorized()

  if (!key || !isSafeStorageKey(key)) {
    return kit.response.badRequest(m.api_upload_invalid_path({}, { locale }))
  }
  if (!canReadOwnedImage(userId, key))
    return kit.response.notFound(m.api_upload_file_not_found({}, { locale }))

  if (!storage.isInitialized) {
    return kit.response.error('STORAGE_UNAVAILABLE', m.api_upload_storage_unavailable({}, { locale }), 503)
  }

  const opened = await storage.file.getStreamWithMetadata(key, { signal: request.signal })
  if (!opened.success)
    return kit.response.notFound(m.api_upload_file_not_found({}, { locale }))

  try {
    const { metadata, stream } = opened.data
    const bytes = await arrayBuffer(stream)
    return new Response(bytes, {
      headers: {
        'cache-control': 'private, no-store',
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
