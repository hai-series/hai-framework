<script lang='ts'>
  import { Button, ThemeSelector } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let theme = $state('light')
  let saved = $state(false)
</script>

<div data-theme={theme} class='grid gap-4 rounded-box bg-base-100 p-4 text-base-content'>
  <div><ThemeSelector currentTheme={theme} onchange={next => theme = next} /></div>
  <div class='flex flex-wrap items-center gap-3'>
    <Button variant='primary' onclick={() => saved = !saved}>{m.ui_save()}</Button>
    <Button disabled>{m.design_delete()}</Button>
  </div>
  <p class='rounded-field bg-white p-3 text-base-content'>{m.ui_status()} · {saved
    ? m.ui_done()
    : m.ui_settings()}</p>
</div>
