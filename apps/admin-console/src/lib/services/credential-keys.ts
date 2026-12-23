import type { CredentialKeyUsage, CredentialReencryptionResult } from '@h-ai/credential'
import { apiContract } from '@h-ai/api-contract'
import { z } from 'zod'
import { apiFetch } from '#lib/utils/api.js'
import { sensitiveFetch } from './sensitive-actions.svelte.js'

const count = z.number().int().nonnegative()
const usage = apiContract.haiResultSchema(z.array(z.strictObject({
  keyId: z.string(),
  configured: z.boolean(),
  active: z.boolean(),
  credentialCount: count,
  versionCount: count,
}) satisfies z.ZodType<CredentialKeyUsage>))
const proof = z.strictObject({
  ticket: z.string(),
  expiresAt: count,
})
const scope = z.strictObject({
  fromKeyId: z.string(),
  toKeyId: z.string(),
  remaining: count,
})
const preview = scope.extend({
  ...proof.shape,
  credentialCount: count,
  batchSize: z.number().int().positive(),
})
const progress = scope.extend({ processed: count }) satisfies z.ZodType<CredentialReencryptionResult>
const batch = apiContract.haiResultSchema(progress.extend({
  next: proof.optional(),
}).refine(result => (result.remaining > 0) === !!result.next))
export type ReencryptionPreview = z.infer<typeof preview>

const endpoint = '/api/credentials/reencrypt'
function request(body: object, signal: AbortSignal) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }
}

export async function loadKeyUsage(signal: AbortSignal) {
  const response = await apiFetch('/api/credentials/keys', { signal, cache: 'no-store' })
  return usage.parse(await response.json())
}

export async function previewKeyChange(fromKeyId: string, signal: AbortSignal) {
  const response = await apiFetch(endpoint, request({ action: 'preview', fromKeyId }, signal))
  return apiContract.haiResultSchema(preview).parse(await response.json())
}

/** 首批走敏感操作校验。每次只消费上一批签发的票据，调用方停止迭代即停止发起新请求。 */
export async function* reencryptBatches(ticket: string, signal: AbortSignal) {
  let response = await sensitiveFetch('credential.reencrypt', endpoint, request({ action: 'confirm', ticket }, signal))
  while (!signal.aborted) {
    const result = batch.parse(await response.json())
    yield result
    if (!result.success || !result.data.next || signal.aborted)
      return
    response = await apiFetch(endpoint, request({ action: 'continue', ticket: result.data.next.ticket }, signal))
  }
}
