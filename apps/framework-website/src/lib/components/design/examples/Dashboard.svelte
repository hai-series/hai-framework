<script lang='ts'>
  import { Button, DashboardGrid, MetricCard } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let compact = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <div><Button variant='outline' onclick={() => compact = !compact}>{compact
    ? m.ui_wide()
    : m.ui_phone()}</Button></div>
  <div class={{ 'max-w-xs': compact }}>
    <DashboardGrid label={m.design_orders()} columns={3}>
      <MetricCard title={m.design_orders()} value={86} />
      <MetricCard title={m.design_pending()} value={12} />
      <MetricCard title={m.design_shipped()} value={74} />
    </DashboardGrid>
  </div>
</div>
