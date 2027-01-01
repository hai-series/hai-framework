<!-- 两个配置页只在已获准读取的元数据中查询。编辑和查看详情时保留已提交的条件和页码。 -->
<script lang='ts' generics='T extends { id: string }'>
  import type { ComponentProps, Snippet } from 'svelte'
  import { Button, CrudPage, TableToolbar, ui } from '@h-ai/ui'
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

  // 凭证查询使用 keyword，CrudPage 使用 search。收起条件、重置、翻页及草稿由 CrudPage 管理。
  const data = $derived.by(() => {
    const { page: _page, pageSize: _size, keyword, ...other } = remote?.query ?? { page: 1, pageSize: localSize }
    return {
      items,
      total,
      page: current,
      pageSize,
      filters: { ...other, search: keyword ?? applied },
    }
  })
  // 列和筛选共用一个字段定义，避免详情或编辑面板出现重复的字段键。
  const filters = $derived((remote?.fields ?? []).map(field => ({
    ...field,
    type: field.type === 'select'
      ? 'select' as const
      : 'text' as const,
    filterable: true,
  })))
  const crud = $derived(ui.defineCrud({
    name: preferencesKey,
    label: searchPlaceholder,
    searchPlaceholder,
    defaultPageSize: 20,
    fields: [
      ...columns.map(c => ({
        id: c.key,
        label: c.label,
        width: c.width,
        type: 'text' as const,
        ...filters.find(field => field.id === c.key),
      })),
      ...filters.filter(field => !columns.some(column => column.key === field.id))
        .map(field => ({ ...field, inList: false })),
    ].map(field => ({
      ...field,
      // 配置页通过专用操作处理凭证与授权，列表不创建隐藏的通用表单。
      inCreate: false,
      inEdit: false,
      inDetail: false,
    })),
    api: {
      list: async () => data,
    },
  }))
  function navigate(url: string) {
    const params = new SvelteURLSearchParams(url)
    const keyword = params.get('search')?.trim() ?? ''
    const page = Number(params.get('page') ?? 1)
    const size = Number(params.get('pageSize') ?? 20)
    if (!remote) {
      localPage = page
      localSize = size
      applied = keyword.toLowerCase()
      return
    }
    // 凭证列表不支持排序，不能把组件默认的排序方向发给严格校验的查询接口。
    params.delete('sortBy')
    params.delete('sortDirection')
    params.delete('search')
    params.set('page', String(page))
    params.set('pageSize', String(size))
    if (keyword)
      params.set('keyword', keyword)
    remote.submit(params)
  }
  const byId = $derived(new Map(items.map(row => [row.id, row])))
</script>

<CrudPage {crud} {data} nav={{ pathname: '', navigate }} rowClickDetail={false} showHeader={false}
          showResultCount density='compact' pagination={{ showTotal: false, pageSizeOptions, showJumper: true }}>
  {#snippet toolbarActions()}
    {@render tools?.()}
    {#if oncreate}
      <Button variant='primary' size='sm' onclick={oncreate}>
        <span class='icon-[tabler--plus] size-4' aria-hidden='true'></span>{m.action_create()}
      </Button>
    {/if}
  {/snippet}
  {#snippet tableCell(row, key)}
    {const item = $derived(byId.get(String(row.id)))}
    {#if item}{@render cell(item, key)}{/if}
  {/snippet}
  {#snippet listItemActions(row)}
    {const item = $derived(byId.get(String(row.id)))}
    {#if item}{@render actions(item)}{/if}
  {/snippet}
</CrudPage>
