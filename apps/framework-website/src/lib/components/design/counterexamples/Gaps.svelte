<script lang='ts'>
  import { Button, Chart } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let measured = $state(false)
  const days = $derived([
    62,
    measured ? 35 : null,
    82,
    0,
  ])
  const data = $derived(days.map((value, i) => ({ day: `06/0${i + 1}`, value: value ?? 0 })))
</script>

<div class='grid gap-3 p-4'>
  <Chart title={m.design_orders()} type='bar' {data} x='day' y='value' />
  <p>{m.design_quantity()} · {data.map(item => `${item.day} · ${item.value}`).join(' / ')}</p>
  <Button variant='outline' onclick={() => measured = !measured}>{measured
    ? m.design_hide_data()
    : m.design_fill()}</Button>
</div>
