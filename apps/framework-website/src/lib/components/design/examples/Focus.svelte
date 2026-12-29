<script lang='ts'>
  import { Button, Input, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let draft = $state('Yuki')
</script>

<div class='p-5'>
  <Button variant='primary' onclick={() => open = true}>{m.design_edit()}</Button>
</div>
<Modal bind:open title={m.ui_account()}>
  <label class='grid gap-2'>{m.ui_name()}<Input bind:value={draft} /></label>
  {#snippet footer()}
    <Button variant='outline' onclick={() => open = false}>{m.ui_back()}</Button>
    <Button variant='primary' onclick={() => open = false}>{m.ui_save()}</Button>
  {/snippet}
</Modal>
