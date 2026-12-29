<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const filters = $state([
    m.design_pending(),
    m.design_city(),
  ])
</script>

<div class='flex flex-wrap items-center gap-3 p-4'>
  <span role='status'>{m.design_filters()} ({filters.length})</span>
  <Button disabled={!filters.length} onclick={() => filters.pop()}>{m.design_filter_reset()}</Button>
</div>
