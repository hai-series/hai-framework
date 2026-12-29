<script lang='ts'>
  import { Button, Confirm } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let deleted = $state(false)
</script>

<div class='flex flex-wrap items-center justify-between gap-2 p-4'>
  {#if deleted}<p role='status'>{m.design_deleted()}</p>
  {:else}
    {m.design_reviewer()}
    <Button variant='error' onclick={() => open = true}>{m.design_delete()}</Button>
  {/if}
</div>
<Confirm bind:open title={m.design_unsure()} message={m.design_delete()} confirmText={m.design_confirm()} onconfirm={() => { deleted = true }} />
