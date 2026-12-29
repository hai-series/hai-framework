<script lang='ts'>
  import { Button, FileUpload } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let attempts = $state(0)
  let count = $state(0)
</script>

<div class='grid gap-3 p-4'>
  <p>{m.design_file_hint()}</p>
  <FileUpload multiple maxFiles={2} onchange={(files) => {
    count = files.length
    attempts = count
  }} />
  {#if count === 2}
    {#if attempts === 2}
      <p role='alert'>{m.design_interrupted()}</p>
      <Button onclick={() => attempts += count}>{m.design_retry()}</Button>
    {:else}<p role='status'>{m.ui_done()}</p>{/if}
    <p>{m.design_attempts()} · {attempts}</p>
  {/if}
</div>
