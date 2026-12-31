<script lang='ts'>
  import { Button, Checkbox } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const rows = $state(['Mina', 'Sam'].map(name => ({ name, checked: false, writes: 0 })))
  let failed = $state(false)
  let attempts = 0

  function review() {
    attempts++
    failed = false
    for (const row of rows) {
      if (!row.checked)
        continue
      if (attempts === 1 && row.name === 'Sam')
        failed = true
      else
        row.writes++
    }
  }
</script>

<div class='grid gap-4 p-4'>
  {#each rows as row (row.name)}
    <div class='flex flex-wrap justify-between gap-2'>
      <Checkbox bind:checked={row.checked} label={row.name} />
      <span>{m.design_writes()} · {row.writes}</span>
    </div>
  {/each}
  <Button disabled={!rows.some(row => row.checked)} onclick={review}>{m.design_batch_review()}</Button>
  {#if failed}<p role='alert'>{m.design_failed()} · Sam</p>{/if}
</div>
