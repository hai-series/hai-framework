<script lang='ts'>
  import { Button, Switch, WorkspaceLayout } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let large = $state(false)
  let saved = $state(false)
</script>

<div class='flex min-h-60 flex-col'>
  <WorkspaceLayout title={m.ui_title()}>
    {#snippet actions()}<Switch label='200%' bind:checked={large} />{/snippet}
    <div class='flex flex-wrap items-center gap-4'>
      <h3 class={[
        'min-w-0 flex-1 basis-48 font-semibold wrap-anywhere',
        { 'text-3xl': large },
      ]}>{m.design_long()}</h3>
      <Button variant='primary' onclick={() => saved = true}>{m.ui_save()}</Button>
    </div>
    {#if saved}<p role='status'>{m.ui_done()}</p>{/if}
  </WorkspaceLayout>
</div>
