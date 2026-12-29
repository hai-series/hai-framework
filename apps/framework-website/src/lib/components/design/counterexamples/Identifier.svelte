<script lang='ts'>
  import { Button, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const orders = ['SO-2026-12300057-0418', 'SO-2026-12300057-0419']
  let selected = $state('')
</script>

<div class='grid gap-2 p-4'>
  {#each orders as order (order)}
    <Button variant='outline' onclick={() => selected = order}>{order.slice(0, 7)}…</Button>
  {/each}
</div>
<Modal open={!!selected} onclose={() => selected = ''} title={m.design_orders()}>
  {selected.slice(0, 7)}…
</Modal>
