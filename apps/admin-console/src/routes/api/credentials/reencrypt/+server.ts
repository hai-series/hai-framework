import { ReencryptCredentialsSchema } from '@h-ai/credential'
import { crypto } from '@h-ai/crypto'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { z } from 'zod'
import { previewReencryption, runReencryptionBatch } from '#lib/server/credential-keys.js'

const schema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('preview'),
    fromKeyId: ReencryptCredentialsSchema.shape.fromKeyId,
  }),
  z.strictObject({
    action: z.enum(['confirm', 'continue']),
    ticket: z.string().min(1).max(128),
  }),
])

export const POST = kit.handler(async (event) => {
  const { session, accessToken } = event.locals
  kit.guard.require(session, 'credential:read')
  kit.guard.require(session, 'credential:reencrypt')
  if (!session || !accessToken)
    return kit.response.unauthorized()
  const input = await kit.validate.body(event.request, schema)
  // 首批需要重新鉴别时先验证，再消费预览票据。续批只能使用上一批成功后签发的专用票据。
  if (input.action === 'confirm')
    await kit.guard.requireSensitive(iam, event, 'credential.reencrypt')
  const digest = crypto.hash.hash(accessToken)
  if (!digest.success)
    return kit.response.fromError(digest.error)
  const actor = { subjectId: session.userId, sessionId: digest.data }
  const response = input.action === 'preview'
    ? await previewReencryption(actor, input.fromKeyId)
    : await runReencryptionBatch(actor, input.action, input.ticket)
  response.headers.set('Cache-Control', 'no-store')
  return response
})
