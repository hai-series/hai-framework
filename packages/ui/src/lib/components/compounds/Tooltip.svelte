<!--
  @component Tooltip
  =============================================================================
  @h-ai/ui - Tooltip 组件
  =============================================================================
  提示框组件，支持两种渲染模式：
  - 默认：DaisyUI CSS 伪元素（::before），轻量无 JS 开销
  - portal：通过 document.body 渲染，不受父容器 overflow 裁剪；在 overflow 裁剪容器内请显式传入 `portal`

  使用 Svelte 5 Runes ($props, $derived)
  =============================================================================

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Tooltip } from '@h-ai/ui'
  const props: ComponentProps<typeof Tooltip> = { content: '复制链接', position: 'top', children: createRawSnippet(() => ({ render: () => "<span>复制</span>" })) }
  const component = mount(Tooltip, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, TooltipProps } from '../../types.js'
  import { getContext } from 'svelte'
  import { floatingTooltip, tableTooltipKey } from '../../internal/floating-tooltip.svelte.js'
  import { cn, getDataAttributes } from '../../utils.js'

  const inTable = getContext<boolean | undefined>(tableTooltipKey)
  const {
    content,
    position = 'top',
    delay,
    class: className = '',
    children,
    portal = inTable ?? false,
    ...restProps
  }: TooltipProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))

  // ─── CSS 模式（默认） ───

  const positionMap = {
    top: 'tooltip-top',
    right: 'tooltip-right',
    bottom: 'tooltip-bottom',
    left: 'tooltip-left',
  }

  const tooltipClass = $derived(
    cn(
      'tooltip',
      positionMap[position],
      className,
    ),
  )

</script>

{#if portal}
  <div
    {...dataAttributes}
    {@attach node => floatingTooltip(node, () => ({
      content,
      position,
      delay,
      class: className,
    }))}
    class='inline-flex'
  >
    {#if children}
      {@render children()}
    {/if}
  </div>
{:else}
  <div {...dataAttributes} class={tooltipClass} data-tip={content}>
    {#if children}
      {@render children()}
    {/if}
  </div>
{/if}
