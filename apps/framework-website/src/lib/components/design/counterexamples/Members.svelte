<script lang='ts'>
  import { Badge, Button, Drawer } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const people = [
    'Lin 1',
    'Lin 2',
    'Yuki 3',
    'Mina 4',
    'Lin 5',
  ]
  let cards = $state(false)
  let open = $state(false)
  let selected = $state('')
</script>

<div class='grid gap-3 p-4'>
  <Button variant='outline' onclick={() => cards = !cards}>{cards
    ? m.design_table()
    : m.design_cards()}</Button>
  {#each people as name, i (name)}
    <div class='flex flex-wrap items-center justify-between gap-2 rounded-box border border-base-300 p-3'>
      {name}
      {#if !cards}
        <Badge>{i % 2
          ? m.design_dormant()
          : m.ui_active()}</Badge>
        <Button size='sm' onclick={() => {
          selected = name
          open = true
        }}>{m.design_details()}</Button>
      {/if}
    </div>
  {/each}
</div>
<Drawer title={selected} bind:open>{m.ui_name()} · {selected}</Drawer>
