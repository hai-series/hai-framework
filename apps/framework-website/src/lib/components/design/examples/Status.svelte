<script lang='ts'>
  import { Badge, Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let reviewed = $state(false)
</script>

<div class='grid gap-4 p-5'>
  {#each ['SO-0418', 'SO-0419'] as id, i (id)}
    <div class='flex flex-wrap items-center justify-between gap-2'>
      {id}
      {#if !i || reviewed}
        <Badge variant='success'>✓ {m.design_shipped()}</Badge>
      {:else}
        <Badge variant='warning'>! {m.design_check()}</Badge>
        <Button variant='outline' onclick={() => reviewed = true}>{m.design_ship()}</Button>
      {/if}
    </div>
  {/each}
</div>
