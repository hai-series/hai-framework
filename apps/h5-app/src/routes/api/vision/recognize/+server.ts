/**
 * =============================================================================
 * H5 App - 拍照识图 API
 * =============================================================================
 */

import { Buffer } from 'node:buffer'
import { ai } from '@h-ai/ai'
import { core } from '@h-ai/core'
import { kit } from '@h-ai/kit'
import { reldb } from '@h-ai/reldb'
import { storage } from '@h-ai/storage'
import * as m from '#lib/paraglide/messages.js'
import { baseLocale, isLocale } from '#lib/paraglide/runtime.js'
import { ownedImageKey, ownedImageUrl } from '#lib/server/storage-access.js'
import { missingVisionConfidence } from '#lib/server/vision-records.js'
import { parseVisionAnalysis } from '#lib/server/vision.js'

const MAX_FILE_SIZE = 4 * 1024 * 1024
const IMAGE_EXTENSIONS = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])

export const POST = kit.handler(async ({ request, locals }) => {
  const userId = locals.session?.userId
  if (!userId)
    return kit.response.unauthorized()
  const locale = isLocale(locals.locale)
    ? locals.locale
    : baseLocale
  if (!storage.isInitialized) {
    return kit.response.error('STORAGE_UNAVAILABLE', m.vision_storage_unavailable({}, { locale }), 503)
  }

  if (!ai.isInitialized) {
    return kit.response.error('AI_UNAVAILABLE', m.vision_ai_unavailable({}, { locale }), 503)
  }

  const formData = await request.formData()
  const file = formData.get('file')
  const prompt = String(formData.get('prompt') ?? '').trim()

  if (!file || !(file instanceof File)) {
    return kit.response.badRequest(m.discover_error_no_file({}, { locale }))
  }

  if (file.size > MAX_FILE_SIZE) {
    return kit.response.badRequest(m.vision_size_exceeded({}, { locale }))
  }

  const ext = IMAGE_EXTENSIONS.get(file.type)
  if (!ext) {
    return kit.response.badRequest(m.vision_type_unsupported({}, { locale }))
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  const imageDataUrl = `data:${file.type};base64,${buffer.toString('base64')}`

  const systemPrompt = m.vision_system_prompt({}, { locale })
  const userText = m.vision_user_prompt({ prompt: prompt || m.vision_no_prompt({}, { locale }) }, { locale })

  const aiResult = await ai.llm.chat({
    temperature: 0.2,
    max_tokens: 700,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: [
          { type: 'text', text: userText },
          {
            type: 'image_url',
            image_url: { url: imageDataUrl, detail: 'auto' },
          },
        ],
      },
    ],
  })

  if (!aiResult.success) {
    core.logger.error('Vision AI analysis failed', { code: aiResult.error.code, traceId: aiResult.error.traceId })
    return kit.response.internalError(m.vision_analysis_failed({}, { locale }))
  }

  const raw = aiResult.data.choices[0]?.message.content?.trim() ?? ''
  const analysis = parseVisionAnalysis(raw)
  if (!analysis.summary.trim()) {
    core.logger.warn('Vision analysis returned no usable description')
    return kit.response.internalError(m.vision_analysis_failed({}, { locale }))
  }

  // 模型只读取内存中的图片，分析成功后才持久化。
  const recordId = core.id.generate()
  const key = ownedImageKey(userId, 'vision', `${recordId}.${ext}`)
  const stored = await storage.file.put(key, buffer, { contentType: file.type })
  if (!stored.success) {
    core.logger.error('Vision image upload failed', { code: stored.error.code, traceId: stored.error.traceId })
    return kit.response.internalError(m.vision_upload_failed({}, { locale }))
  }

  const createdAt = Date.now()
  const insertResult = await reldb.sql.execute(
    `INSERT INTO vision_records
      (id, user_id, storage_key, file_name, mime_type, prompt, analysis, tags_json, confidence, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      recordId,
      userId,
      key,
      file.name,
      file.type,
      prompt || null,
      analysis.summary,
      JSON.stringify(analysis.tags),
      analysis.confidence ?? missingVisionConfidence,
      createdAt,
    ],
  )

  if (!insertResult.success) {
    core.logger.error('Vision record insert failed', { recordId, code: insertResult.error.code, traceId: insertResult.error.traceId })
    // 写入回执丢失时记录可能已提交。仅在确认无引用时回收本次上传。
    const reference = await reldb.sql.get('SELECT id FROM vision_records WHERE id = ? OR storage_key = ? LIMIT 1', [recordId, key])
    if (!reference.success) {
      core.logger.warn('Vision image cleanup deferred', { recordId, code: reference.error.code, traceId: reference.error.traceId })
    }
    else if (reference.data === null) {
      const removed = await storage.file.delete(key)
      if (!removed.success)
        core.logger.warn('Vision image cleanup failed', { recordId, code: removed.error.code, traceId: removed.error.traceId })
    }
    return kit.response.internalError(m.vision_save_failed({}, { locale }))
  }

  return kit.response.ok({
    id: recordId,
    key,
    imageUrl: ownedImageUrl(key),
    prompt,
    analysis,
    createdAt,
  })
})
