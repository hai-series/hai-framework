<script lang='ts'>
  import { Button, Confirm, Pagination } from '@h-ai/ui'
  import { tick } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  let items = $state(['Lin', 'Sam', 'Yuki', 'Pat', 'Mina'])
  let page = $state(3)
  let target = $state('')
  let open = $state(false)
  let heading: HTMLHeadingElement
  const size = 2
  const rows = $derived(items.slice((page - 1) * size, page * size))
  async function remove() {
    items = items.filter(item => item !== target)
    page = Math.max(1, Math.min(page, Math.ceil(items.length / size)))
    open = false
    await tick()
    heading.focus()
  }
</script>

<div class='space-y-3 p-4'>
  <h3 tabindex='-1' bind:this={heading}>{m.ui_members()} · {items.length}</h3>
  {#each rows as item (item)}
    <div class='flex items-center justify-between border-t border-base-300 pt-2'>
      {item}
      <Button variant='error' size='sm' onclick={() => {
        target = item
        open = true
      }}>{m.design_delete()}</Button>
    </div>
  {/each}
  {#if items.length}
    <Pagination {page} total={items.length} pageSize={size} showTotal={false} showFirstLast={false} onchange={value => page = value} />
  {/if}
  <Confirm bind:open variant='error' title={m.design_delete()} message={target} onconfirm={remove} />
</div>
