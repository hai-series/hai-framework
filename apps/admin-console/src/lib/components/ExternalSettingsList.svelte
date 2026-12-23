<!-- 两个配置页只在已获准读取的元数据中查询。编辑和查看详情时保留已提交的条件和页码。 -->
<script lang='ts' generics='T extends { id: string }'>
  import type { ComponentProps, Snippet } from 'svelte'
  import { Button, Card, DataTable, Pagination, TableToolbar } from '@h-ai/ui'
  import { SvelteURLSearchParams } from 'svelte/reactivity'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    rows: T[]
    columns: { key: string, label: string, width?: string }[]
    preferencesKey: string
    searchPlaceholder: string
    searchText?: (item: T) => string
    remote?: {
      query: { page: number, pageSize: number, keyword?: string }
      total: number
      fields: ComponentProps<typeof TableToolbar>['filterFields']
      submit: (params: URLSearchParams) => void
    }
    cell: Snippet<[T, string]>
    actions: Snippet<[T]>
    tools?: Snippet
    oncreate?: () => void
  }

  const { rows, columns, preferencesKey, searchPlaceholder, searchText, remote, cell, actions, tools, oncreate }: Props = $props()
  // 认证提供方来自一份合并配置，在页面内过滤。凭证由数据库分页，不能重复切片。
  let applied = $state('')
  let localPage = $state(1)
  let localSize = $state(20)
  const results = $derived(applied && searchText
    ? rows.filter(item => searchText?.(item).toLowerCase().includes(applied))
    : rows)
  const total = $derived(remote?.total ?? results.length)
  const pageSize = $derived(remote?.query.pageSize ?? localSize)
  // 外部链接可指定任意合法页长，选择框也要能回显该值。
  const sizes = [10, 20, 50, 100]
  const pageSizeOptions = $derived(sizes.includes(pageSize)
    ? sizes
    : [...sizes, pageSize].sort((a, b) => a - b))
  const current = $derived(remote?.query.page ?? Math.min(localPage, Math.max(1, Math.ceil(total / pageSize))))
  const items = $derived(remote
    ? rows
    : results.slice((current - 1) * pageSize, current * pageSize))

  // 查询按钮提交草稿。单独翻页沿用已提交条件，浏览器前进、后退时从服务端查询恢复。
  const submitted = $derived.by(() => {
    if (!remote)
      return {}
    const { page: _page, pageSize: _size, keyword: _keyword, ...filters } = remote.query
    return filters
  })
  let searchValue = $derived(remote?.query.keyword ?? '')
  let filterValues = $derived<Record<string, unknown>>({ ...submitted })
  function navigate(page: number, size: number, keyword = remote?.query.keyword, filters = submitted) {
    if (!remote) {
      localPage = page
      localSize = size
      return
    }
    const params = new SvelteURLSearchParams({
      page: String(page),
      pageSize: String(size),
    })
    if (keyword?.trim())
      params.set('keyword', keyword.trim())
    for (const [key, value] of Object.entries(filters)) {
      if (value != null && String(value).trim())
        params.set(key, String(value).trim())
    }
    remote.submit(params)
  }
  function search(value: string) {
    if (!remote)
      applied = value.trim().toLowerCase()
    navigate(1, pageSize, value, filterValues)
  }
</script>

<div class='flex h-full min-h-0 w-full min-w-0 flex-1 flex-col gap-3'>
  {#if tools || oncreate}
    <div class='flex shrink-0 flex-wrap justify-end gap-2'>
      {@render tools?.()}
      {#if oncreate}
        <Button variant='primary' size='sm' onclick={oncreate}>
          <span class='icon-[tabler--plus] size-4' aria-hidden='true'></span>{m.action_create()}
        </Button>
      {/if}
    </div>
  {/if}
  <Card padding='none' class='flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border-base-content/8 !shadow-none [&>.card-body]:min-h-0 [&>.card-body]:flex-1 [&>.card-body]:gap-0'>
    <TableToolbar class='max-h-[55%] shrink-0 overflow-y-auto border-b border-base-content/8 p-3' {searchPlaceholder}
                  bind:searchValue bind:filterValues filterFields={remote?.fields}
                  resultCount={total} onsearch={search} onclearfilters={() => search('')} />
    <DataTable data={items} {columns} {preferencesKey} keyField='id' {cell} {actions} density='compact'
               striped={false} class='min-h-0 w-full min-w-0 flex-1 overflow-auto' />
    <div class='mt-auto shrink-0 border-t border-base-content/8 px-3 py-2'>
      <Pagination page={current} {total} {pageSize} {pageSizeOptions} size='xs' showTotal={false}
                  showJumper showSizeChanger onchange={next => navigate(next, pageSize)}
                  onpagesizechange={size => navigate(1, size)} />
    </div>
  </Card>
</div>
