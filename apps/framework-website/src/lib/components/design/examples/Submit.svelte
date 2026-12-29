<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import { onDestroy } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  let pending = $state(false)
  let writes = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  onDestroy(() => clearTimeout(timer))
  function save() {
    if (pending)
      return
    pending = true
    // 以本地延迟模拟保存，业务页面等待真实提交结果。
    timer = setTimeout(() => {
      writes++
      pending = false
    }, 1200)
  }
</script>

<form class='flex flex-wrap items-center gap-4 p-5' onsubmit={(event) => {
  event.preventDefault()
  save()
}}>
  <Button type='submit' variant='primary' loading={pending} disabled={pending}>{m.ui_save()}</Button>
  <span role='status'>{pending
    ? m.design_saving()
    : m.design_writes()} · {writes}</span>
</form>
