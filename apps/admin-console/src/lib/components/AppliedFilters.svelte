<!-- 使用服务端已应用的字段，避免把尚未提交的筛选草稿当作查询结果。 -->
<script lang='ts'>
  import type { CrudOperations } from '@h-ai/kit'
  import { page } from '$app/state'
  import { kit } from '@h-ai/kit'
  import { SvelteURLSearchParams } from 'svelte/reactivity'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    crud: CrudOperations
    values: Record<string, unknown>
  }

  const { crud, values }: Props = $props()

  const filters = $derived.by(() => {
    const applied: { key: string, label: string, value: string }[] = []
    if (typeof values.search === 'string' && values.search) {
      applied.push({
        key: 'search',
        label: m.admin_keyword(),
        value: values.search,
      })
    }
    for (const field of crud.getFilterFields()) {
      const value = values[field.id]
      if (value == null || value === '')
        continue
      const option = kit.crud.resolveOptions(field.options).find(item => item.value === value)
      applied.push({
        key: field.id,
        label: kit.crud.resolveText(field.label),
        value: option?.label ?? String(value),
      })
    }
    return applied
  })

  function withoutFilter(key: string) {
    const params = new SvelteURLSearchParams(page.url.search)
    params.delete(key)
    params.delete('page')
    return `?${params}`
  }
</script>

{#if filters.length}
  <div class='flex min-w-0 max-w-full flex-wrap items-center gap-1.5' data-testid='applied-filters'>
    {#each filters as filter (filter.key)}
      {const text = $derived(`${filter.label} · ${filter.value}`)}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 仅调整当前页的查询串，保留应用挂载路径。 -->
      <a href={withoutFilter(filter.key)} class='inline-flex min-h-7 min-w-0 max-w-full items-center gap-1 rounded-md bg-primary/8 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/15'
         aria-label={m.admin_remove_filter({ filter: text })} title={text} data-filter={filter.key}>
        <span class='max-w-64 truncate'>{text}</span>
        <span aria-hidden='true' class='icon-[tabler--x] size-3.5 shrink-0'></span>
      </a>
    {/each}
  </div>
{/if}
