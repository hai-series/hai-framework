<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state('SO-0419')
  let lastResult = $state('SO-0418')
  let failedQuery = $state('')
</script>

<div class='grid gap-3 p-4'>
  <label class='grid gap-2'>{m.design_orders()}<Input bind:value={draft} /></label>
  <Button disabled={!draft.trim()} onclick={() => failedQuery = draft.trim()}>{m.design_fail_query()}</Button>
  {#if failedQuery}
    <div role='alert' class='flex flex-wrap items-center gap-3 rounded-box border border-warning p-3'>
      <span>{m.design_failed()} · {failedQuery}</span>
      <Button variant='outline' onclick={() => {
        lastResult = failedQuery
        failedQuery = ''
      }}>{m.design_retry()}</Button>
    </div>
  {/if}
  <p role='status'>{failedQuery
    ? m.design_previous()
    : m.design_applied()} · {lastResult}</p>
</div>
