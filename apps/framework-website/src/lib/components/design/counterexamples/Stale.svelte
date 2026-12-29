<script lang='ts'>
  import { Button, MetricCard } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let failed = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <MetricCard title={m.design_pending()} value={12}>
    {#snippet actions()}
      <Button variant='outline' onclick={() => failed = true}>{m.design_refresh()}</Button>
    {/snippet}
  </MetricCard>
  {#if failed}<p role='alert'>{m.design_failed()}</p>{/if}
</div>
