import type { PageServerLoad } from './$types'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { requireAdminData } from '#lib/server/iam-admin.js'
import { requirePagePermission } from '#lib/server/security-roles.js'

export const load: PageServerLoad = async ({ locals }) => {
  requirePagePermission(locals.session, 'system:settings')
  return {
    providers: requireAdminData(await iam.providers.list()),
    canReadCredentials: !!locals.session && kit.guard.check(locals.session, 'credential:read'),
  }
}
