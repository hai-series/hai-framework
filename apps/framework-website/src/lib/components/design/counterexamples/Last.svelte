<script lang='ts'>
  import { Button, Confirm } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let rows = $state(['Lin', 'Sam', 'Yuki', 'Pat', 'Mina'])
  let page = $state(3)
  let target = $state('')
  let open = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <p>{m.ui_members()} · {rows.length}</p>
  {#each rows.slice((page - 1) * 2, page * 2) as person (person)}
    <div class='flex items-center justify-between'>{person}
      <Button variant='error' onclick={() => {
        target = person
        open = true
      }}>{m.design_delete()}</Button>
    </div>
  {:else}<p role='status'>{m.design_no_data()}</p>{/each}
  <div class='flex items-center gap-3'>
    <Button ariaLabel={m.design_prev()} disabled={page === 1} onclick={() => page--}>‹</Button>
    {page} / {Math.max(1, Math.ceil(rows.length / 2))}
    <Button ariaLabel={m.design_next()} disabled={page * 2 >= rows.length} onclick={() => page++}>›</Button>
  </div>
</div>
<Confirm bind:open variant='error' title={m.design_delete()} message={target} onconfirm={() => {
  rows = rows.filter(item => item !== target)
}} />
