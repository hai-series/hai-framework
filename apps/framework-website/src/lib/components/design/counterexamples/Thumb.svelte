<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const items = [
    m.ui_overview(),
    m.ui_tasks(),
    m.ui_inbox(),
  ]
  let active = $state(0)
</script>

<div class='mx-auto max-w-[390px] p-3'>
  <div class='bg-base-200 p-4'>
    {#each [1, 2, 3] as index (index)}
      <p class='py-2'>{items[active]} · {index}</p>
    {/each}
  </div>
  <div class='flex justify-end'>
    {#each items as item, i (item)}
      <Button size='xs' variant={active === i
        ? 'primary'
        : 'ghost'} onclick={() => active = i}>{item}</Button>
    {/each}
  </div>
</div>
