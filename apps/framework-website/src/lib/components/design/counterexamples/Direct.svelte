<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let expanded = $state(false)
  let selected = $state(false)
</script>

<div class='grid gap-2 p-4'>
  <Button variant='outline' onclick={() => expanded = !expanded}>{m.ui_nav_projects()} {expanded ? '−' : '+'}</Button>
  {#if expanded}
    <Button variant='ghost' onclick={() => selected = true}>{m.ui_nav_studio()}</Button>
  {/if}
  {#if selected}<h3>{m.ui_nav_studio()}</h3><p>{m.ui_nav_check()} · 2 / 4</p>{/if}
</div>
