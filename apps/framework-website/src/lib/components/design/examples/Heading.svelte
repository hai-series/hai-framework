<script lang='ts'>
  import { Button, Input, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let total = $state(86)
  let open = $state(false)
  let name = $state('')
</script>

<div class='space-y-4 p-5'>
  <h3 class='font-semibold'>{m.design_orders()}</h3>
  <div class='flex flex-wrap items-center justify-between gap-3 border-t border-base-300 pt-4'>
    <Button variant='primary' onclick={() => open = true}>{m.design_create()}</Button>
    <span role='status'>{m.design_results()} · {total}</span>
  </div>
</div>
<Modal bind:open title={m.design_create()}>
  <label class='grid gap-2'>{m.ui_name()}<Input bind:value={name} /></label>
  {#snippet footer()}
    <Button variant='primary' disabled={!name.trim()} onclick={() => {
      total++
      name = ''
      open = false
    }}>{m.ui_save()}</Button>
  {/snippet}
</Modal>
