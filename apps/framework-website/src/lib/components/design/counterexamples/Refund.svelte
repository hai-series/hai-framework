<script lang='ts'>
  import { Alert, Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let requests = $state(1)
</script>

<div class='grid gap-3 p-4'>
  <Alert variant='info'>{m.design_refund()}</Alert>
  <Button variant='primary' onclick={() => requests++}>{m.design_retry()}</Button>
  <p role='status'>{m.design_repeat()} · {requests}</p>
</div>
