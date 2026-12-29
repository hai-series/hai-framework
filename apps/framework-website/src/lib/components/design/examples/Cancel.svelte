<script lang='ts'>
  import { Button, Confirm } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let canceled = $state(false)
</script>

<div class='flex flex-wrap items-center justify-between gap-3 p-5'>
  <b>SO-0418</b>
  {#if !canceled}
    <Button variant='error' onclick={() => open = true}>{m.design_cancel()}</Button>
  {:else}
    <span role='status'>{m.design_cancel_done()}</span>
  {/if}
</div>
<Confirm bind:open title={m.design_cancel_title()} message={m.design_cancel_body()}
         confirmText={m.design_cancel()} cancelText={m.design_keep()} variant='error'
         onconfirm={() => { canceled = true }} />
