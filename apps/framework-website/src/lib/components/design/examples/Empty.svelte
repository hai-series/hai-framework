<script lang='ts'>
  import { Button, Empty, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let searching = $state(false)
  let created = $state(false)
</script>

<div class='p-4'>
  <Switch label={m.design_simulate()} bind:checked={searching} />
  {#if created && !searching}
    <p class='py-4' role='status'>SO-0418</p>
  {:else}
    <Empty icon={searching ? 'search' : 'inbox'} title={searching
      ? m.design_nothing()
      : m.design_first()}>
      {#snippet action()}
        {#if searching}
          <Button variant='outline' onclick={() => searching = false}>{m.design_clear()}</Button>
        {:else}
          <Button variant='primary' onclick={() => created = true}>{m.design_create()}</Button>
        {/if}
      {/snippet}
    </Empty>
  {/if}
</div>
