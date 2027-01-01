<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const choices = [
    m.design_pending(),
    m.design_city(),
  ]
  let filters = $state([...choices])
</script>

<div class='flex flex-wrap items-center gap-2 p-4'>
  {#each choices as label (label)}
    {const active = $derived(filters.includes(label))}
    <Button variant={active ? 'primary' : 'outline'} onclick={() => {
      filters = active
        ? filters.filter(item => item !== label)
        : [...filters, label]
    }}>{label} {active ? '×' : '+'}</Button>
  {/each}
  <Button variant='ghost' disabled={!filters.length} onclick={() => filters = []}>{m.design_clear()}</Button>
</div>
