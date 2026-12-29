<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state('SO-0419')
  let previous = $state('SO-0418')
  let failed = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <label>{m.design_orders()}<Input bind:value={draft} /></label>
  {#if failed}
    <p role='alert'>{m.design_failed()}</p>
    <Button onclick={() => {
      failed = false
      previous = draft
    }}>{m.design_retry()}</Button>
  {:else}
    <Button onclick={() => {
      previous = ''
      draft = ''
      failed = true
    }}>{m.design_fail_query()}</Button>
  {/if}
  <p role='status'>{m.design_applied()} · {previous || m.design_no_data()}</p>
</div>
