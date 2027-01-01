/**
 * =============================================================================
 * H5 App - 拍照识图历史 API
 * =============================================================================
 */

import { core } from '@h-ai/core'
import { kit } from '@h-ai/kit'
import { reldb } from '@h-ai/reldb'
import * as m from '#lib/paraglide/messages.js'
import { baseLocale, isLocale } from '#lib/paraglide/runtime.js'
import { ownedImageUrl } from '#lib/server/storage-access.js'
import { visionTimestamp } from '#lib/server/vision-records.js'

/** BIGINT 原样保留驱动类型，历史数据在返回浏览器前统一为毫秒数。 */
interface VisionRow {
  id: string
  storage_key: string
  file_name: string
  mime_type: string
  prompt: string | null
  analysis: string
  tags_json: string
  confidence: number | null
  created_at: number | bigint | string
}

function readTags(text: string): string[] {
  try {
    const tags: unknown = JSON.parse(text)
    return Array.isArray(tags)
      ? tags.filter((tag): tag is string => typeof tag === 'string')
      : []
  }
  catch {
    return []
  }
}

export const GET = kit.handler(async ({ locals }) => {
  const userId = locals.session?.userId
  if (!userId)
    return kit.response.unauthorized()
  const locale = isLocale(locals.locale)
    ? locals.locale
    : baseLocale
  const rowsResult = await reldb.sql.query<VisionRow>(
    `SELECT id, storage_key, file_name, mime_type, prompt, analysis, tags_json, confidence, created_at
     FROM vision_records
     WHERE user_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 20`,
    [userId],
  )

  if (!rowsResult.success) {
    core.logger.error('Vision history query failed', { code: rowsResult.error.code, traceId: rowsResult.error.traceId })
    return kit.response.internalError(m.vision_history_failed({}, { locale }))
  }

  const records = []
  for (const row of rowsResult.data) {
    const createdAt = visionTimestamp(row.created_at)
    if (row.confidence !== null && (!Number.isFinite(row.confidence) || row.confidence < 0 || row.confidence > 1)) {
      core.logger.error('Invalid vision record confidence', { recordId: row.id })
      return kit.response.internalError(m.vision_history_failed({}, { locale }))
    }
    if (createdAt === undefined) {
      core.logger.error('Invalid vision record timestamp', { recordId: row.id })
      return kit.response.internalError(m.vision_history_failed({}, { locale }))
    }
    records.push({
      id: row.id,
      key: row.storage_key,
      imageUrl: ownedImageUrl(row.storage_key),
      fileName: row.file_name,
      mimeType: row.mime_type,
      prompt: row.prompt,
      analysis: row.analysis,
      tags: readTags(row.tags_json),
      confidence: row.confidence,
      createdAt,
    })
  }
  return kit.response.ok(records)
})
