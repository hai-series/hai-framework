<script lang='ts'>
  import { Button, Confirm } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let canceled = $state(false)
</script>

<div class='flex flex-wrap items-center justify-between gap-2 p-4'>
  <b>SO-0418</b>
  {#if canceled}<span role='status'>{m.ui_done()}</span>
  {:else}<Button variant='error' onclick={() => open = true}>{m.design_cancel()}</Button>{/if}
</div>
<Confirm bind:open title={m.design_cancel()} message={m.design_unsure()}
         confirmText={m.design_cancel()} cancelText={m.ui_reencrypt_cancel()} onconfirm={() => { canceled = true }} />
