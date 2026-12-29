<script lang='ts'>
  import { Button, Input, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let total = $state(86)
  let open = $state(false)
  let name = $state('')
</script>

<div class='grid gap-2 p-4'>
  <strong>{m.design_orders()} ({total})</strong>
  <div>{m.design_orders()} / {m.design_results()} · {total}</div>
  <div class='flex flex-wrap items-center justify-between gap-2'>
    <b>{m.design_orders()} ({total})</b>
    <Button variant='ghost' size='sm' onclick={() => open = true}>{m.design_create()}</Button>
  </div>
</div>
<Modal bind:open title={m.design_create()}>
  <label>{m.ui_name()}<Input bind:value={name} /></label>
  {#snippet footer()}<Button disabled={!name.trim()} onclick={() => {
    total++
    name = ''
    open = false
  }}>{m.ui_save()}</Button>{/snippet}
</Modal>
