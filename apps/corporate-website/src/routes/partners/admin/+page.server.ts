import type { PageServerLoad } from './$types'
import { core } from '@h-ai/core'
import * as m from '#lib/paraglide/messages.js'
import { listPartnerLeads, PartnerLeadQuerySchema } from '#lib/server/partner-service.js'

export const load: PageServerLoad = async ({ url, locals }) => {
  if (!locals.session) {
    return {
      records: [],
      total: 0,
      page: 1,
      pageSize: 20,
      search: '',
      status: '',
      sortBy: 'created_at' as const,
      sortDirection: 'desc' as const,
      loadError: 'Unauthorized',
    }
  }

  const query = PartnerLeadQuerySchema.parse({
    page: url.searchParams.get('page') ?? '1',
    pageSize: url.searchParams.get('pageSize') ?? '20',
    search: url.searchParams.get('search') ?? undefined,
    status: url.searchParams.get('status') ?? undefined,
    sortBy: url.searchParams.get('sortBy') ?? undefined,
    sortDirection: url.searchParams.get('sortDirection') ?? undefined,
  })

  const result = await listPartnerLeads(query)
  if (!result.success) {
    return {
      records: [],
      total: 0,
      page: query.page,
      pageSize: query.pageSize,
      search: query.search ?? '',
      status: query.status ?? '',
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
      loadError: core.error.formatMessage({
        message: m.admin_list_failed(),
        traceId: result.error.traceId,
      }),
    }
  }

  return {
    records: result.data.items,
    total: result.data.total,
    page: query.page,
    pageSize: query.pageSize,
    search: query.search ?? '',
    status: query.status ?? '',
    sortBy: query.sortBy,
    sortDirection: query.sortDirection,
    loadError: '',
  }
}
