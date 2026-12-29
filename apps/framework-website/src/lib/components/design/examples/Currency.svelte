<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let ascending = $state(false)
  const data = [128, 9.5, 32.2]
  const rows = $derived([...data].sort((a, b) => ascending
    ? a - b
    : b - a))
</script>

<div class='p-4'>
  <table class='table w-full tabular-nums'>
    <thead><tr>
      <th>{m.design_orders()}</th>
      <th class='text-right' aria-sort={ascending ? 'ascending' : 'descending'}>
        <Button variant='ghost' onclick={() => ascending = !ascending}>{m.design_paid()} {ascending ? '↑' : '↓'}</Button>
      </th>
    </tr></thead>
    <tbody>
      {#each rows as amount (amount)}
        <tr><td>SO-0{418 + data.indexOf(amount)}</td><td class='text-right'>{amount.toFixed(2)}</td></tr>
      {/each}
    </tbody>
  </table>
</div>
