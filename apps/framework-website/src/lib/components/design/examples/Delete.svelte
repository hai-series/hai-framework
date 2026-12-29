<script lang='ts'>
  import { Button, Confirm } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let deleted = $state(false)
</script>

<div class='flex flex-wrap items-center justify-between gap-3 p-4'>
  {#if deleted}
    <span role='status'>{m.design_deleted()}</span>
  {:else}
    <b>{m.design_reviewer()}</b>
    <Button variant='error' onclick={() => open = true}>{m.design_delete()}</Button>
  {/if}
</div>
<Confirm bind:open variant='error' title={m.design_delete_title()} message={m.design_delete_body()}
         confirmText={m.design_delete()} cancelText={m.ui_reencrypt_cancel()} onconfirm={() => { deleted = true }} />
