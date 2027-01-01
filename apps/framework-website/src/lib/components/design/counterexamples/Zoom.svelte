<script lang='ts'>
  import { Button, Switch } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let large = $state(false)
  let saved = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <Switch label='200%' bind:checked={large} />
  <div class='flex h-11 max-w-96 items-center gap-2 overflow-hidden'>
    <h3 class={[
      'truncate font-semibold',
      { 'text-3xl': large },
    ]}>{m.design_long()}</h3>
    <Button onclick={() => saved = true}>{m.ui_save()}</Button>
  </div>
  {#if saved}<p role='status'>{m.ui_done()}</p>{/if}
</div>
