import type { PageServerLoad } from './$types'
import { credential } from '@h-ai/credential'
import { error, redirect } from '@sveltejs/kit'
import { CredentialQuerySchema, listCredentials } from '#lib/server/external-settings.js'
import { requireAdminData } from '#lib/server/iam-admin.js'
import { requirePagePermission } from '#lib/server/security-roles.js'

export const load: PageServerLoad = async ({ locals, url }) => {
  requirePagePermission(locals.session, 'credential:read')
  const parsed = CredentialQuerySchema.safeParse(Object.fromEntries(url.searchParams))
  if (!parsed.success)
    error(400)
  const query = parsed.data
  const entries = requireAdminData(await listCredentials(query))
  // 停用、撤权等操作可能使当前筛选结果的末页消失，保留其余查询条件。
  const last = Math.max(1, Math.ceil(entries.total / entries.pageSize))
  if (query.page > last) {
    const location = new URL(url)
    location.searchParams.set('page', String(last))
    redirect(307, location.pathname + location.search)
  }
  return { ready: credential.isInitialized, entries, query }
}
