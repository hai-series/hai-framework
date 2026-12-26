<script lang='ts'>
  import type { PageData } from './$types'
  import { goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { kit } from '@h-ai/kit/client'
  import { Badge, Button, CrudPage, ui } from '@h-ai/ui'

  import * as m from '#lib/paraglide/messages.js'
  import { logoutPartnerAdmin } from '#lib/services/partner-admin.js'

  const { data }: { data: PageData } = $props()

  let loggingOut = $state(false)
  let logoutError = $state('')

  const statusOptions = $derived([
    {
      value: 'pending',
      label: m.admin_status_pending(),
    },
    {
      value: 'contacted',
      label: m.admin_status_contacted(),
    },
    {
      value: 'archived',
      label: m.admin_status_archived(),
    },
  ])

  const statusVariantMap: Record<string, 'info' | 'success' | 'default'> = {
    pending: 'info',
    contacted: 'success',
    archived: 'default',
  }

  $effect(() => {
    if (data.loadError === 'Unauthorized') {
      const loginHref = resolve('partners/admin/login')
      void goto(loginHref)
    }
  })

  const columns = $derived([
    {
      key: 'created_at',
      label: m.admin_col_time(),
      sortable: true,
    },
    {
      key: 'company_name',
      label: m.admin_col_company(),
      sortable: true,
    },
    {
      key: 'contact_name',
      label: m.admin_col_contact(),
      sortable: true,
    },
    {
      key: 'contact_info',
      label: m.admin_col_contact_info(),
    },
    {
      key: 'cooperation_type',
      label: m.admin_col_type(),
      sortable: true,
    },
    {
      key: 'budget_range',
      label: m.admin_col_budget(),
      sortable: true,
    },
    {
      key: 'status',
      label: m.admin_col_status(),
      sortable: true,
    },
  ])

  // 路由是唯一数据源。navigate 已刷新 load，不再追加 refresh。
  const route = kit.client.createSvelteKitNavAdapter()
  const nav = {
    get pathname() { return route.pathname },
    navigate: route.navigate,
  }
  const pageData = $derived({
    items: data.records,
    page: data.page,
    pageSize: data.pageSize,
    total: data.total,
    filters: {
      search: data.search,
      status: data.status,
      sortBy: data.sortBy,
      sortDirection: data.sortDirection,
    },
  })
  const crud = $derived(ui.defineCrud({
    name: 'partner-leads',
    label: m.nav_partner_admin,
    defaultPageSize: 20,
    searchPlaceholder: m.admin_search_placeholder,
    fields: columns.map(c => c.key === 'status'
      ? {
        id: c.key,
        label: c.label,
        type: 'select' as const,
        options: statusOptions,
        filterable: true,
      }
      : { id: c.key, label: c.label, type: 'text' as const }),
    api: {
      list: async () => pageData,
    },
  }))

  async function handleLogout() {
    if (loggingOut)
      return
    loggingOut = true
    logoutError = ''
    try {
      await logoutPartnerAdmin()
      await goto(resolve('partners/admin/login'))
    }
    catch {
      logoutError = m.admin_logout_failed()
    }
    finally {
      loggingOut = false
    }
  }

  ui.useToastFeedback(() => logoutError)
</script>

<svelte:head>
  <title>{m.nav_partner_admin()} - {m.brand()}</title>
</svelte:head>

<section class='flex h-[calc(100dvh-4rem)] min-h-0 min-w-0 flex-col gap-3 px-4 py-4 lg:px-6'>
  <CrudPage {crud} {nav} data={pageData} title={m.nav_partner_admin()} rowClickDetail={false}
            error={data.loadError === 'Unauthorized'
              ? undefined
              : data.loadError} onRetry={() => route.refresh?.()}
            sortableColumns={columns.filter(column => column.sortable)} data-testid='partner-filters'>
    {#snippet headerActions()}
      <Button variant='default' size='sm' outline loading={loggingOut} onclick={handleLogout}><span class='icon-[tabler--logout] size-4'></span>{m.admin_logout()}</Button>
    {/snippet}
    {#snippet tableCell(item, key)}
      {#if key === 'contact_info'}<div class='text-xs leading-5'><div>{String(item.phone ?? '')}</div><div class='text-base-content/60'>{String(item.email ?? '')}</div></div>
      {:else if key === 'status'}<Badge variant={statusVariantMap[String(item.status ?? '')] ?? 'default'} outline>{statusOptions.find(option => option.value === item.status)?.label ?? item.status}</Badge>
      {:else}{String(item[key] ?? '')}{/if}
    {/snippet}
  </CrudPage>
</section>
