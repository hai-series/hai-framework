<script lang='ts'>
  import { Button, MetricCard, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  const total = 12
</script>

<div class='p-4'>
  <MetricCard title={m.design_pending()} value={total}>
    {#snippet actions()}<Button size='sm' onclick={() => open = true}>{m.design_details()}</Button>{/snippet}
  </MetricCard>
</div>
<Modal bind:open title={m.design_pending()}><strong>{total}</strong></Modal>
