<script lang='ts'>
  import type { Snippet } from 'svelte'

  const { icon }: { icon?: string | Snippet } = $props()
</script>

{#if icon}
  <span class={typeof icon === 'string'
    ? icon
    : undefined} aria-hidden='true'>
    {#if typeof icon === 'function'}{@render icon()}{/if}
  </span>
{/if}

<style>
  span { display: inline-grid; place-items: center; flex: none; width: var(--hai-editor-icon, 1.125rem); height: var(--hai-editor-icon, 1.125rem); }
  span :global(svg) { width: 100%; height: 100%; }
</style>
