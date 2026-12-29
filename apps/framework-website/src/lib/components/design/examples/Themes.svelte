<script lang='ts'>
  import { Badge, Button, ThemeSelector } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let theme = $state('light')
  let saved = $state(false)
</script>

<div data-theme={theme} class='min-h-64 space-y-6 rounded-box bg-base-100 p-5 text-base-content'>
  <div class='flex flex-wrap items-center justify-between gap-2'>
    <h3 class='font-semibold'>{m.ui_theme()}</h3>
    <ThemeSelector currentTheme={theme} onchange={next => theme = next} />
  </div>
  <div class='flex flex-wrap items-center gap-3 border-t border-base-300 pt-5'>
    <Button variant='primary' onclick={() => saved = !saved}>{saved
      ? m.ui_back()
      : m.ui_save()}</Button>
    <Button disabled>{m.design_delete()}</Button>
    {#if saved}<Badge variant='success'>{m.ui_done()}</Badge>{/if}
  </div>
</div>
