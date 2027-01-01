<script lang='ts'>
  import { Button, MetricCard } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let compact = $state(false)
</script>

<div class='grid gap-3 p-3'>
  <div><Button variant='outline' onclick={() => compact = !compact}>{compact
    ? m.ui_wide()
    : m.ui_phone()}</Button></div>
  <div class={[
    'grid grid-cols-3 gap-1 overflow-hidden',
    { 'max-w-xs': compact },
  ]}>
    <MetricCard title={m.design_orders()} value={86} />
    <MetricCard title={m.design_pending()} value={12} />
    <MetricCard title={m.design_shipped()} value={74} />
  </div>
</div>
