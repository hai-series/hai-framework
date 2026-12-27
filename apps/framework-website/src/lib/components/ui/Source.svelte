<script lang='ts'>
  import CopyCode from '../CopyCode.svelte'

  const { code }: { code: string } = $props()
</script>

<div class='relative min-w-0 overflow-hidden rounded-xl bg-[#101924] text-[#d3e2f3]'>
  <div class='flex items-center justify-between border-b border-white/10 px-4 py-2 font-mono text-xs'>
    <span>Svelte 5</span>
    <CopyCode {code} />
  </div>
  <pre class='max-h-[30rem] overflow-auto p-5 text-[13px] leading-6'><code>{code}</code></pre>
</div>
