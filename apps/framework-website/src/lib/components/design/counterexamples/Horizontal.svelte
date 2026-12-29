<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const pages = [
    m.ui_nav_studio(),
    m.ui_nav_insights(),
    m.ui_nav_mobile(),
  ]
  let current = $state(pages[0])
</script>

<div class='grid grid-cols-[45%_1fr]'>
  <div class='grid content-start gap-1 bg-base-200 p-3'>
    {#each pages as page (page)}
      <Button variant={current === page
        ? 'primary'
        : 'ghost'} onclick={() => current = page}>{page}</Button>
    {/each}
  </div>
  <div class='min-w-0 p-3 wrap-anywhere'><strong>{current}</strong><p>{m.ui_nav_flow()}</p></div>
</div>
