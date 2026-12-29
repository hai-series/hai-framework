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
    m.ui_nav_api(),
    m.ui_nav_account(),
    m.ui_nav_audit(),
    m.ui_nav_alerts(),
    m.ui_nav_handbook(),
    m.ui_nav_migration(),
    m.ui_nav_training(),
    m.ui_nav_review(),
  ]
  let current = $state(pages[0])
</script>

<div class='p-4'>
  <div class='flex flex-wrap gap-1'>
    {#each pages as page (page)}
      <Button variant={page === current
        ? 'primary'
        : 'ghost'} onclick={() => current = page}>{page}</Button>
    {/each}
  </div>
  <p class='mt-3 border-t border-base-300 pt-3'>{current} · {m.ui_nav_check()}</p>
</div>
