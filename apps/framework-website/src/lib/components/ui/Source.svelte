<script lang='ts'>
  import * as m from '#lib/paraglide/messages.js'

  const { code }: { code: string } = $props()
  let copied = $state('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      copied = m.ui_copied()
    }
    catch {
      copied = m.ui_copy_fail()
    }
    setTimeout(() => copied = '', 2200)
  }
</script>

<div class='relative min-w-0 overflow-hidden rounded-xl bg-[#101924] text-[#d3e2f3]'>
  <div class='flex items-center justify-between border-b border-white/10 px-4 py-2 font-mono text-xs'>
    <span>Svelte 5</span>
    <button type='button' class='inline-flex items-center gap-2 rounded-md p-1.5 hover:bg-white/10' onclick={copy}>
      <span class='icon-[tabler--copy] size-4'></span>{copied || m.ui_copy()}
    </button>
  </div>
  <pre class='max-h-[30rem] overflow-auto p-5 text-[13px] leading-6'><code>{code}</code></pre>
</div>
