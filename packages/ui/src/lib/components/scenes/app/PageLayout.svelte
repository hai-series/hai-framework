<!--
  @component PageLayout
  门户或移动端页面骨架。顶栏、正文和底部导航由应用提供，未提供的区域不占位。
  @example
  ```ts
  import { createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { PageLayout } from '@h-ai/ui'
  const content = createRawSnippet(() => ({ render: () => '<p>内容</p>' }))
  const props: ComponentProps<typeof PageLayout> = { mobile: true, children: content }
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import { cn, getDataAttributes } from '../../../utils.js'

  const {
    header,
    children,
    footer,
    mobile = false,
    mainClass,
    class: className,
    ...restProps
  }: DataAttributes & {
    header?: Snippet
    children: Snippet
    footer?: Snippet
    /** 使用移动端外壳和滚动区域样式。 */
    mobile?: boolean
    mainClass?: string
    class?: string
  } = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

<div {...dataAttributes} class={cn(mobile ? 'hai-mobile-shell' : 'flex min-h-screen flex-col', className)}>
  {@render header?.()}
  <main class={cn(mobile ? 'hai-mobile-main' : 'min-w-0 flex-1', mainClass)}>{@render children()}</main>
  {@render footer?.()}
</div>
