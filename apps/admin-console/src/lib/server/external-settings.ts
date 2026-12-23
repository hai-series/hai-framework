import type { HaiResult } from '@h-ai/core'
import { audit } from '@h-ai/audit'
import { core } from '@h-ai/core'
import { credential, ListCredentialsSchema } from '@h-ai/credential'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { z } from 'zod'

// URL 只能提交筛选字段。关联 ID 由当前应用从提供方配置计算，禁止客户端注入。
const bool = z.enum(['true', 'false']).transform(value => value === 'true').optional()
export const CredentialQuerySchema = ListCredentialsSchema.omit({ keywordIds: true }).extend({
  page: z.coerce.number().optional().pipe(ListCredentialsSchema.shape.page),
  pageSize: z.coerce.number().optional().pipe(ListCredentialsSchema.shape.pageSize),
  enabled: bool,
  authorized: bool,
})

/** 先匹配引用方，再交给凭证库统一分页。空密钥环时仍保留相同的分页结构。 */
export async function listCredentials(query: z.output<typeof CredentialQuerySchema>) {
  const { page, pageSize, keyword } = query
  if (!credential.isInitialized)
    return core.ok({ items: [], total: 0, page, pageSize })
  const providers = await iam.providers.list()
  if (!providers.success)
    return providers
  const references = new Map<string, string[]>()
  const matched = new Set<string>()
  const term = keyword?.toLowerCase()
  for (const { id, provider } of providers.data) {
    const ref = provider.credentialRef
    if (!ref)
      continue
    const ids = references.get(ref) ?? []
    ids.push(id)
    references.set(ref, ids)
    if (term && (id.includes(term) || provider.label.toLowerCase().includes(term)))
      matched.add(ref)
  }
  const result = await credential.list({
    ...query,
    keywordIds: [...matched],
  })
  if (!result.success)
    return result
  return core.ok({
    ...result.data,
    items: result.data.items.map(item => ({
      ...item,
      references: references.get(item.id) ?? [],
    })),
  })
}

/** 只记录业务标识、计数和结果，禁止把配置、会话、票据或凭证值传入审计。 */
export async function auditExternalSettings(action: string, details: {
  success: boolean
  id?: string
  version?: number
  fromKeyId?: string
  toKeyId?: string
  processed?: number
  remaining?: number
}) {
  const recorded = await audit.capture({
    action,
    resource: 'external-settings',
    category: 'business',
    details,
  })
  if (!recorded.success)
    core.logger.error('External settings audit failed', { errorCode: recorded.error.code, traceId: recorded.error.traceId })
}

export async function externalResponse(result: HaiResult<void>, action: string, id: string, version?: number) {
  await auditExternalSettings(action, { id, version, success: result.success })
  return result.success
    ? kit.response.ok({ saved: true })
    : kit.response.fromError(result.error)
}
