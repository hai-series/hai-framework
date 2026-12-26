<!--
  UsersView — 分页列出用户，演示 `desktopApiClient.iam.users.list`。
  使用公共表格、分页与根 ToastContainer 展示结果。
-->
<script lang='ts'>
  import { core, HaiCommonError } from '@h-ai/core'
  import { Button, Card, DataTable, PageHeader, Pagination, TableToolbar, ui } from '@h-ai/ui'

  import { desktopApiClient } from '../lib/api.js'
  import { desktopM as m } from '../lib/messages.svelte.js'

  type ListUsersResult = Extract<
    Awaited<ReturnType<typeof desktopApiClient.iam.users.list>>,
    { success: true }
  >['data']
  type IamUser = ListUsersResult['items'][number]

  let users = $state<IamUser[]>([])
  let total = $state(0)
  let loading = $state(false)
  let error = $state('')
  let page = $state(1)
  const pageSize = 20
  let search = $state('')
  let appliedSearch = $state('')
  let sortKey = $state<'username' | 'email' | 'accountStatus'>('username')
  let sortDir = $state<'asc' | 'desc'>('asc')
  let requestVersion = 0
  let queryRevision = $state(0)

  const columns = $derived([
    { key: 'id', label: 'ID', width: '8rem' },
    {
      key: 'username',
      sortable: true,
      label: m('username'),
    },
    {
      key: 'email',
      sortable: true,
      label: m('email'),
    },
    {
      key: 'accountStatus',
      sortable: true,
      label: m('status'),
      align: 'center' as const,
      width: '6rem',
      render: (item: IamUser) => item.accountStatus === 'active'
        ? m('account_active')
        : item.accountStatus === 'dormant'
        ? m('account_dormant')
        : m('account_closed'),
    },
  ])

  async function fetchUsers(query: Parameters<typeof desktopApiClient.iam.users.list>[0]): Promise<void> {
    const version = ++requestVersion
    loading = true
    error = ''
    const result = await desktopApiClient.iam.users.list(query)
    if (version !== requestVersion)
      return
    if (result.success) {
      users = result.data.items
      total = result.data.total
    }
    else {
      users = []
      total = 0
      error = result.error.code === HaiCommonError.REQUEST_ACCESS_DENIED.code
        ? ui.authErrorMessage(result.error)
        : core.error.formatMessage({
          message: m('users_failed'),
          traceId: result.error.traceId,
        })
    }
    loading = false
  }

  $effect(() => {
    void queryRevision
    void fetchUsers({
      page,
      pageSize,
      search: appliedSearch || undefined,
      sortBy: sortKey,
      sortDirection: sortDir,
    })
  })

  function sort(key: string, direction: 'asc' | 'desc') {
    const field = (['username', 'email', 'accountStatus'] as const).find(field => field === key)
    if (!field)
      return
    sortKey = field
    sortDir = direction
    page = 1
  }

</script>

<div class='flex min-h-0 flex-1 flex-col gap-4'>
  <PageHeader title={m('nav_users')} description={loading || error
    ? undefined
    : m('users_total', { total })} class='mb-0 shrink-0' />

  <Card padding='none' shadow={false} class='min-h-0 flex-1 overflow-hidden'>
    <TableToolbar class='shrink-0 border-b border-base-content/8 p-3' bind:searchValue={search} searchPlaceholder={m('users_search')} onsearch={(value) => {
      appliedSearch = value.trim()
      page = 1
      queryRevision++
    }} onclearfilters={() => {
      appliedSearch = ''
      sortKey = 'username'
      sortDir = 'asc'
      page = 1
      queryRevision++
    }} />
    {#if error}
      <div class='flex items-center gap-3 p-4'>
        <p role='alert' class='text-error'>{error}</p>
        <Button variant='outline' onclick={() => queryRevision++}>{m('users_retry')}</Button>
      </div>
    {:else if !loading && users.length === 0 && appliedSearch}
      <div class='flex items-center gap-3 p-4'>
        <p role='status'>{m('users_no_match')}</p>
        <Button variant='outline' onclick={() => {
          search = ''
          appliedSearch = ''
          page = 1
        }}>{m('users_clear')}</Button>
      </div>
    {:else}
      <DataTable
        data={users}
        {columns}
        keyField='id'
        {loading}
        striped={false}
        {sortKey}
        {sortDir}
        onsort={sort}
        class='min-h-0 flex-1 overflow-auto'
      />
      <div class='mt-auto shrink-0 border-t border-base-content/8 px-3 py-2'><Pagination bind:page {total} {pageSize} showJumper /></div>
    {/if}
  </Card>
</div>
