<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const people = ['Mina', 'Sam']
  let done = $state(false)
</script>

<div class='grid gap-3 p-4'>
  {#each people as name (name)}
    <div class='flex flex-wrap items-center justify-between gap-2'>
      <b>{name}</b><span>{done ? 1 : 0} / 2</span>
      <Button size='sm' onclick={() => done = !done}>{done
        ? m.ui_table_undo()
        : m.ui_table_done()}</Button>
    </div>
  {/each}
</div>
