<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let active = $state(0)
  const pages = [
    m.ui_nav_studio(),
    m.ui_nav_insights(),
    m.ui_nav_mobile(),
  ]
</script>

<div class='grid gap-3 p-4'>
  <div class='flex flex-wrap gap-2'>
    {#each pages as label, i (label)}
      <Button variant={active === i
        ? 'primary'
        : 'outline'} onclick={() => active = i}>{label}</Button>
    {/each}
  </div>
  <Button variant='outline' onclick={() => active = (active + 1) % pages.length}>{m.design_arrow()}</Button>
  <p role='status'>{m.design_selected()} · {pages[active]}</p>
</div>
