<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import { onDestroy } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'

  import * as m from '#lib/paraglide/messages.js'

  let writes = $state(0)
  let pending = $state(0)
  const timers = new SvelteSet<ReturnType<typeof setTimeout>>()
  function save() {
    pending++
    const timer = setTimeout(() => {
      writes++
      pending--
      timers.delete(timer)
    }, 1200)
    timers.add(timer)
  }
  onDestroy(() => timers.forEach(timer => clearTimeout(timer)))
</script>

<form class='flex flex-wrap items-center gap-4 p-5' onsubmit={(event) => {
  event.preventDefault()
  save()
}}>
  <Button variant='primary' type='submit'>{m.ui_save()}</Button>
  <span role='status'>{pending
    ? m.design_saving()
    : m.design_writes()} · {pending || writes}</span>
</form>
