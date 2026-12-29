<script lang='ts'>
  import { Alert, Badge, Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let verified = $state(false)
</script>

<div class='space-y-4 p-4'>
  {#if verified}
    <p role='status'>SO-0418 · ¥128.00 <Badge variant='success'>{m.design_refunded()}</Badge></p>
  {:else}
    <Alert variant='info'>{m.design_refund()}</Alert>
    <Button variant='primary' onclick={() => verified = true}>{m.design_receipt()}</Button>
  {/if}
</div>
