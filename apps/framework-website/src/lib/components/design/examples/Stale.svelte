<script lang='ts'>
  import { Alert, Button, MetricCard } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let failed = $state(true)
</script>

<div class='space-y-3 p-4'>
  {#if failed}
    <Alert variant='info'>{m.design_stale()}</Alert>
  {/if}
  <MetricCard title={m.design_pending()} value={failed ? 12 : 9} description={failed ? '14:20' : '14:25'}>
    {#snippet actions()}
      <Button variant='outline' onclick={() => failed = !failed}>{failed
        ? m.design_retry()
        : m.design_refresh()}</Button>
    {/snippet}
  </MetricCard>
</div>
