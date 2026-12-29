<script lang='ts'>
  import { Button, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let query = $state('')
  let count = $state(0)
  function keydown(key: string) {
    if (key === 'Enter')
      count++
  }
</script>

<div class='grid gap-3 p-4'>
  <label>{m.design_search()}<Input bind:value={query} onkeydown={e => keydown(e.key)} /></label>
  <Button variant='outline' onclick={() => keydown('Enter')}>{m.design_ime()}</Button>
  <Button onclick={() => keydown('Enter')}>{m.design_search()}</Button>
  <p role='status'>{m.design_queries()} · {count}</p>
</div>
