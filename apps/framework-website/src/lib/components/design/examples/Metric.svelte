<script lang='ts'>
  import { Button, Drawer, MetricCard } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  const orders = Array.from({ length: 12 }, (_, i) => `SO-${4100 + i}`)
</script>

<div class='p-4'>
  <MetricCard title={m.design_pending()} value={orders.length}>
    {#snippet actions()}
      <Button size='sm' variant='outline' onclick={() => open = true}>{m.design_details()}</Button>
    {/snippet}
  </MetricCard>
  <Drawer bind:open title={m.design_pending()}>
    <ol class='divide-y divide-base-300'>
      {#each orders as order (order)}
        <li class='flex justify-between gap-3 py-3'><b>{order}</b>{m.design_pending()}</li>
      {/each}
    </ol>
  </Drawer>
</div>
