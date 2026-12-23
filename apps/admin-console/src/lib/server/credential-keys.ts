import type { HaiError } from '@h-ai/core'
import { credential, HaiCredentialError, ReencryptCredentialsSchema } from '@h-ai/credential'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { z } from 'zod'
import * as m from '#lib/paraglide/messages.js'
import { auditExternalSettings } from './external-settings.js'

interface Actor {
  subjectId: string
  sessionId: string
}

const batchSize = 100
const operation = 'credential.reencrypt'
const grantSchema = z.strictObject({
  sessionId: z.string(),
  fromKeyId: ReencryptCredentialsSchema.shape.fromKeyId,
  toKeyId: ReencryptCredentialsSchema.shape.fromKeyId,
  batchSize: z.literal(batchSize),
  remaining: z.number().int().positive(),
})

/** 预览和续批使用不同用途。票据只在服务端缓存保存授权范围，浏览器不能指定目标或放大批量。 */
function issue(subjectId: string, action: 'confirm' | 'continue', grant: z.infer<typeof grantSchema>) {
  return iam.ticket.issue({
    subjectId,
    purpose: `${operation}.${action}`,
    ttlMs: 120_000,
    grant,
  })
}

function batchFailure(error: HaiError) {
  return kit.response.fromError(error.code === HaiCredentialError.CONFLICT.code
    ? {
        ...error,
        message: m.credential_keys_changed(),
      }
    : error)
}

/** 重新统计，不采信列表页打开时的数字。仅已加载且仍有引用的非写入编号可进入确认。 */
export async function previewReencryption(actor: Actor, fromKeyId: string) {
  const usage = await credential.keyUsage()
  if (!usage.success)
    return kit.response.fromError(usage.error)
  const source = usage.data.find(row => row.keyId === fromKeyId)
  const target = usage.data.find(row => row.active)
  if (!source?.configured || source.active || !source.versionCount || !target) {
    await auditExternalSettings(`${operation}.preview`, { fromKeyId, success: false })
    return kit.response.conflict(m.credential_keys_changed())
  }
  const plan = {
    fromKeyId,
    toKeyId: target.keyId,
    remaining: source.versionCount,
    batchSize,
  } as const
  const proof = await issue(actor.subjectId, 'confirm', { ...plan, sessionId: actor.sessionId })
  await auditExternalSettings(`${operation}.preview`, {
    fromKeyId,
    toKeyId: plan.toKeyId,
    remaining: plan.remaining,
    success: proof.success,
  })
  return proof.success
    ? kit.response.ok({
        ...plan,
        credentialCount: source.credentialCount,
        ...proof.data,
      })
    : kit.response.fromError(proof.error)
}

/** 每个请求最多改写一个事务。已提交的结果与后续签票分开审计，网络中断后重新查库。 */
export async function runReencryptionBatch(actor: Actor, action: 'confirm' | 'continue', ticket: string) {
  const purpose = `${operation}.${action}`
  const proof = await iam.ticket.consume(ticket, { purpose })
  if (!proof.success) {
    await auditExternalSettings(purpose, { success: false })
    return kit.response.fromError(proof.error)
  }
  const grant = grantSchema.safeParse(proof.data.grant)
  if (!grant.success || proof.data.subjectId !== actor.subjectId || grant.data.sessionId !== actor.sessionId) {
    await auditExternalSettings(purpose, { success: false })
    return kit.response.forbidden()
  }
  const { fromKeyId, toKeyId, remaining } = grant.data
  const batch = await credential.reencrypt({
    fromKeyId,
    batchSize: grant.data.batchSize,
    expected: { toKeyId, remaining },
  })
  await auditExternalSettings(purpose, {
    fromKeyId,
    toKeyId,
    processed: batch.success ? batch.data.processed : 0,
    remaining: batch.success ? batch.data.remaining : undefined,
    success: batch.success,
  })
  if (!batch.success)
    return batchFailure(batch.error)
  if (batch.data.remaining > 0) {
    const next = await issue(actor.subjectId, 'continue', { ...grant.data, remaining: batch.data.remaining })
    if (!next.success) {
      await auditExternalSettings(`${operation}.issue`, { fromKeyId, toKeyId, success: false })
      return kit.response.fromError(next.error)
    }
    return kit.response.ok({ ...batch.data, next: next.data })
  }
  // 已提交后再从数据库核对一次，避免在旧节点仍有写入时报告“已清零”。
  const check = await credential.reencrypt({
    fromKeyId,
    dryRun: true,
    expected: { toKeyId, remaining: 0 },
  })
  await auditExternalSettings(`${operation}.verify`, {
    fromKeyId,
    toKeyId,
    remaining: check.success ? check.data.remaining : undefined,
    success: check.success,
  })
  return check.success
    ? kit.response.ok(batch.data)
    : batchFailure(check.error)
}
