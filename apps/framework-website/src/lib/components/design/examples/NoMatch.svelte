<script lang='ts'>
  import { Button, Empty } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let filtered = $state(true)
</script>

<div class='p-4'>
  {#if filtered}
    <Empty icon='search' title={m.design_nothing()} description={`${m.design_pending()} · ${m.design_city()}`}>
      {#snippet action()}
        <Button variant='primary' onclick={() => filtered = false}>{m.design_clear()}</Button>
      {/snippet}
    </Empty>
  {:else}
    <p role='status'>SO-0418 · {m.design_shipped()}</p>
  {/if}
</div>
