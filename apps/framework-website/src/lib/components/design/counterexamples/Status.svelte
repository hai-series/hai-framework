<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let reviewed = $state(false)
</script>

<div class='grid gap-4 p-4'>
  {#each ['SO-0418', 'SO-0419'] as id, i (id)}
    <div class='flex flex-wrap items-center justify-between gap-2'>
      {id}
      <span class={i && !reviewed
        ? 'text-warning'
        : 'text-success'}>●</span>
      {#if i && !reviewed}
        <Button variant='outline' onclick={() => reviewed = true}>{m.design_confirm()}</Button>
      {/if}
    </div>
  {/each}
</div>
