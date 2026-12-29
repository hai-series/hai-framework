<!--
  @component WorkspaceSidebar
  工作区一级侧栏。固定品牌区和底部操作，中间的导航独立滚动。
  @example
  ```svelte
  <script lang="ts">
    import { WorkspaceSidebar } from '@h-ai/ui'
  </script>
  <WorkspaceSidebar>
    {#snippet header()}Console{/snippet}
    <nav aria-label="Primary"><a href="/orders" aria-current="page">Orders</a></nav>
  </WorkspaceSidebar>
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import { cn, getDataAttributes } from '../../../utils.js'

  const {
    id,
    header,
    children,
    footer,
    class: className,
    ...restProps
  }: DataAttributes & {
    id?: string
    /** 品牌或工作区名称。 */
    header?: Snippet
    /** 主导航。由应用提供已授权的链接，通过 aria-current 指示当前项。 */
    children: Snippet
    /** 固定在底部的折叠按钮或账号操作。 */
    footer?: Snippet
    class?: string
  } = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

<aside {id} {...dataAttributes} class={cn('hai-workspace-sidebar flex h-full min-h-0 w-full flex-col', className)}>
  {#if header}
    <div class='flex min-h-16 shrink-0 items-center gap-2.5 border-b border-current/10 px-4 text-sm font-semibold'>
      {@render header()}
    </div>
  {/if}
  <div class='min-h-0 flex-1 overflow-y-auto'>
    {@render children()}
  </div>
  {#if footer}
    <div class='shrink-0 border-t border-current/15 p-2'>{@render footer()}</div>
  {/if}
</aside>

<style>
  .hai-workspace-sidebar {
    background: var(--color-base-100);
    color: var(--color-base-content);
  }
  .hai-workspace-sidebar :global(nav > a) {
    display: flex;
    align-items: center;
    min-height: 2.75rem;
    padding: .5rem .75rem;
    gap: .75rem;
    font-size: .875rem;
    font-weight: 500;
    border-radius: var(--radius-field);
    overflow-wrap: anywhere;
  }
  .hai-workspace-sidebar :global(nav > a:hover) {
    background: color-mix(in srgb, currentColor 9%, transparent);
  }
  .hai-workspace-sidebar :global(nav > a:is([aria-current='true'], [aria-current='page'])) {
    font-weight: 600;
    background: var(--color-base-200);
  }
  .hai-workspace-sidebar :global(:focus-visible) {
    outline: 2px solid currentColor;
    outline-offset: -3px;
  }
  @media (min-width: 64rem) {
    .hai-workspace-sidebar {
      background: light-dark(
        color-mix(in oklab, var(--color-base-content) 84%, var(--color-primary)),
        color-mix(in oklab, var(--color-base-100) 72%, black)
      );
      color: light-dark(var(--color-base-100), var(--color-base-content));
    }
    .hai-workspace-sidebar :global(nav > a:is([aria-current='true'], [aria-current='page'])) {
      background: light-dark(var(--color-base-100), var(--color-primary));
      color: light-dark(var(--color-base-content), var(--color-primary-content));
      box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
    }
  }
</style>
