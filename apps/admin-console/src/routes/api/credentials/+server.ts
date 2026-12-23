import { CreateCredentialSchema, credential, RotateCredentialSchema } from '@h-ai/credential'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { z } from 'zod'
import { CredentialQuerySchema, externalResponse, listCredentials } from '#lib/server/external-settings.js'

const id = CreateCredentialSchema.shape.id
const schema = z.discriminatedUnion('action', [
  CreateCredentialSchema.extend({
    action: z.literal('create'),
  }),
  RotateCredentialSchema.extend({
    action: z.literal('rotate'),
  }),
  z.strictObject({
    action: z.literal('authorize'),
    id,
    authorized: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('enable'),
    id,
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal('revoke'),
    id,
    version: z.number().int().positive(),
  }),
])
export const GET = kit.handler(async ({ locals, url }) => {
  kit.guard.require(locals.session, 'credential:read')
  const result = await listCredentials(kit.validate.query(url, CredentialQuerySchema))
  return result.success
    ? kit.response.ok(result.data)
    : kit.response.fromError(result.error)
})
export const PUT = kit.handler(async (event) => {
  kit.guard.require(event.locals.session, 'credential:read')
  const input = await kit.validate.body(event.request, schema)
  // 读元数据与各类写操作分开授权，创建者不能仅靠写权限批准凭证投入使用。
  const permission = {
    create: 'write',
    enable: 'write',
    authorize: 'authorize',
    revoke: 'revoke',
    rotate: 'rotate',
  }[input.action]
  kit.guard.require(event.locals.session, `credential:${permission}`)
  const action = `credential.${input.action}`
  await kit.guard.requireSensitive(iam, event, action)
  if (input.action === 'enable')
    return externalResponse(await credential.setEnabled(input.id, input.enabled), action, input.id)
  if (input.action === 'authorize')
    return externalResponse(await credential.authorize(input.id, input.authorized), action, input.id)
  if (input.action === 'revoke')
    return externalResponse(await credential.revoke(input.id, input.version), action, input.id, input.version)
  const { action: method, ...entry } = input
  const result = method === 'create' && 'target' in entry
    ? await credential.create(entry)
    : await credential.rotate(entry)
  return externalResponse(result, action, input.id)
})
