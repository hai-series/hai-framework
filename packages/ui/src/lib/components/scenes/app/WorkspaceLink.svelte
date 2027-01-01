<!--
  @component WorkspaceLink
  工作区内的快捷入口。可选图标、说明和宽屏平铺布局，保留原生链接行为。
  @example
  ```svelte
  <script lang="ts">
    import { WorkspaceLink } from '@h-ai/ui'
  </script>
  <WorkspaceLink href="/settings" label="Settings" description="Language and appearance" />
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import { cn, getDataAttributes } from '../../../utils.js'

  const {
    href,
    label,
    description,
    icon,
    layout = 'row',
    class: className,
    ...restProps
  }: DataAttributes & {
    /** 由调用方生成的目标地址。 */
    href: string
    /** 链接名称。 */
    label: string
    /** 打开页面后可以完成的任务。 */
    description?: string
    /** 装饰图标或色样。 */
    icon?: Snippet
    /** 默认横向排列。tile 在宽屏将图标放在文字上方。 */
    layout?: 'row' | 'tile'
    class?: string
  } = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

<a {href} {...dataAttributes} data-hai-glass-surface
   class={[
     cn('hai-workspace-link group flex min-w-0 items-center gap-3 rounded-box border border-base-content/10 bg-base-100 p-4 transition-colors hover:border-primary/60 sm:gap-4 sm:p-5', className),
     { tile: layout === 'tile' },
   ]}>
  {#if icon}<span class='shrink-0' aria-hidden='true'>{@render icon()}</span>{/if}
  <span class='copy min-w-0 flex-1 wrap-anywhere'>
    <span class='block text-sm font-semibold sm:text-base'>{label}</span>
    {#if description}<span class='mt-1 block text-xs leading-relaxed text-pretty text-base-content/75 sm:text-sm'>{description}</span>{/if}
  </span>
  <span class='arrow icon-[tabler--arrow-up-right] size-5 shrink-0 motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5' aria-hidden='true'></span>
</a>

<style>
  @media (min-width: 64rem) {
    .hai-workspace-link.tile {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-rows: 1fr auto;
      align-items: start;
      padding: 1.5rem;
    }
    .tile .copy {
      grid-column: 1 / -1;
      grid-row: 2;
    }
    .tile .arrow {
      grid-area: 1 / 2;
    }
  }
</style>
