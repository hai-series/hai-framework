import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { z } from 'zod'
import { externalResponse } from '#lib/server/external-settings.js'

const schema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,95}$/u),
  settings: z.record(z.string(), z.unknown()).optional(),
})
export const GET = kit.handler(async ({ locals }) => {
  kit.guard.require(locals.session, 'system:settings')
  const result = await iam.providers.list()
  return result.success
    ? kit.response.ok(result.data)
    : kit.response.fromError(result.error)
})
export const PUT = kit.handler(async (event) => {
  kit.guard.require(event.locals.session, 'system:settings')
  await kit.guard.requireSensitive(iam, event, 'iam.providers.update')
  const { id, settings } = await kit.validate.body(event.request, schema)
  return settings
    ? externalResponse(await iam.providers.save(id, settings), 'iam.provider.save', id)
    : externalResponse(await iam.providers.remove(id), 'iam.provider.remove', id)
})
