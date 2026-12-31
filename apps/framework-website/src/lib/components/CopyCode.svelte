<script lang='ts'>
  import { onDestroy } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  const { code, label }: { code: string, label?: string } = $props()
  let feedback = $state('')
  let reset: ReturnType<typeof setTimeout> | undefined
  onDestroy(() => clearTimeout(reset))

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      feedback = m.ui_copied()
    }
    catch {
      feedback = m.ui_copy_fail()
    }
    clearTimeout(reset)
    reset = setTimeout(() => feedback = '', 2200)
  }
</script>

<button type='button' class='inline-flex items-center gap-2 rounded-md p-2 hover:bg-white/10' onclick={copy}>
  <span class='icon-[tabler--copy] size-4 shrink-0' aria-hidden='true'></span>
  <span aria-live='polite'>{feedback || label || m.ui_copy()}</span>
</button>
