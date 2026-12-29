<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let ascending = $state(false)
  const prices = [
    { value: 128, text: '¥128' },
    { value: 9.5, text: '9.5 CNY' },
    { value: 32.2, text: '¥32.20' },
  ]
  const rows = $derived([...prices].sort((a, b) => (a.value - b.value) * (ascending
    ? 1
    : -1)))
</script>

<div class='p-3'>
  <table class='table'>
    <thead><tr><th>{m.design_orders()}</th><th aria-sort={ascending ? 'ascending' : 'descending'}>
      <Button variant='ghost' size='sm' onclick={() => ascending = !ascending}>{m.design_paid()} {ascending ? '↑' : '↓'}</Button>
    </th></tr></thead>
    <tbody>{#each rows as price (price.value)}
      <tr><td>SO-0{418 + prices.indexOf(price)}</td><td>{price.text}</td></tr>
    {/each}</tbody>
  </table>
</div>
