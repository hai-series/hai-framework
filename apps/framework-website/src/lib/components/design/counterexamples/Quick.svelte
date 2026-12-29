<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const members = Array.from({ length: 21 }, (_, id) => ({
    name: `${['Lin', 'Lin', 'Yuki', 'Mina'][id % 4]} ${id + 1}`,
    dormant: id % 2 === 1,
  }))
  let draft = $state('')
  let term = $state('')
  let dormant = $state(false)
  let page = $state(1)
  const results = $derived(members.filter(person => (!dormant || person.dormant) && person.name.toLowerCase().includes(term)))
  const rows = $derived(results.slice((page - 1) * 5, page * 5))
</script>

<div class='grid gap-3 p-4'>
  <form class='flex items-end gap-2' onsubmit={(event) => {
    event.preventDefault()
    term = draft.trim().toLowerCase()
    page = 1
  }}>
    <label class='min-w-0'>{m.ui_name()}<Input bind:value={draft} /></label>
    <Button type='submit'>{m.design_search()}</Button>
  </form>
  <div class='flex gap-2'>
    <Button variant={dormant ? 'outline' : 'primary'} onclick={() => dormant = false}>{m.design_all()}</Button>
    <Button variant={dormant ? 'primary' : 'outline'} onclick={() => dormant = true}>{m.design_dormant()}</Button>
  </div>
  {#each rows as row (row.name)}
    <div>{row.name} · {row.dormant
      ? m.design_dormant()
      : m.ui_active()}</div>
  {:else}<p role='status'>{m.design_no_data()}</p>{/each}
  <div class='flex items-center gap-3'>
    <Button ariaLabel={m.design_prev()} disabled={page === 1} onclick={() => page--}>‹</Button>
    {page} / {Math.max(1, Math.ceil(results.length / 5))}
    <Button ariaLabel={m.design_next()} disabled={page * 5 >= results.length} onclick={() => page++}>›</Button>
  </div>
</div>
