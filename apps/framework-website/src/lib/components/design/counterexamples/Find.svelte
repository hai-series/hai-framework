<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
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
  let search = $state('')
  let selected = $state('')
</script>

<div class='grid gap-3 p-4'>
  <label>{m.design_search()}<Input type='search' bind:value={search} /></label>
  <div class='flex flex-wrap gap-2'>
    {#each pages.filter(name => name.toLowerCase().includes(search.toLowerCase())) as page (page)}
      <Button variant={selected === page
        ? 'primary'
        : 'outline'} onclick={() => selected = page}>{page}</Button>
    {/each}
  </div>
  <p role='status'>{m.design_selected()} · {selected}</p>
</div>
