<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const actions = [
    m.ui_settings(),
    m.design_details(),
    m.ui_team(),
  ]
  let selected = $state('')
</script>

<div class='grid gap-3 p-4'>
  <h3>{m.ui_design()}</h3>
  <p>{m.ui_design_text()}</p>
  <div class='flex flex-wrap gap-2'>
    {#each actions as label (label)}
      <Button variant='primary' onclick={() => selected = label}>{label}</Button>
    {/each}
  </div>
  <p role='status'>{selected}</p>
</div>
