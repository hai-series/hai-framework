<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const pages = [
    m.ui_nav_studio(),
    m.ui_nav_insights(),
    m.ui_nav_mobile(),
    m.ui_nav_store(),
    m.ui_nav_catalog(),
    m.ui_nav_orders(),
    m.ui_nav_stock(),
    m.ui_nav_support(),
  ]
  let current = $state(pages[0])
</script>

<div class='max-w-xl p-4'>
  <div class='flex gap-3 overflow-x-auto border-b border-base-300 pb-2'>
    {#each pages as page (page)}
      <Button class='shrink-0' variant={page === current
        ? 'primary'
        : 'ghost'} onclick={() => current = page}>{page}</Button>
    {/each}
  </div>
  <p class='py-4'>{current} · {m.ui_nav_check()}</p>
</div>
