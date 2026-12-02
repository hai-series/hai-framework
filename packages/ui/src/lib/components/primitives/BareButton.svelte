<!--
  @component BareButton
  =============================================================================
  @h-ai/ui - BareButton 组件
  =============================================================================
  无样式按钮组件（不注入 btn 类），用于自定义布局场景

  使用 Svelte 5 Runes ($props)
  =============================================================================

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { BareButton } from '@h-ai/ui'
  const props: ComponentProps<typeof BareButton> = { type: 'button', ariaLabel: '关闭', children: createRawSnippet(() => ({ render: () => "<span>关闭</span>" })) }
  const component = mount(BareButton, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { BareButtonProps, DataAttributes } from '../../types.js'
  import { getDataAttributes } from '../../utils.js'

  const {
    type = 'button',
    disabled = false,
    class: className = '',
    ariaLabel = '',
    role = undefined,
    ariaSelected = undefined,
    ariaExpanded = undefined,
    ariaHasPopup = undefined,
    tabindex = undefined,
    onclick,
    onkeydown,
    children,
    ...restProps
  }: BareButtonProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  function handleClick(e: MouseEvent) {
    onclick?.(e)
  }
</script>

<button {...dataAttributes}
        {type}
        class={className}
        disabled={disabled}
        aria-label={ariaLabel || undefined}
        role={role}
        aria-selected={ariaSelected}
        aria-expanded={ariaExpanded}
        aria-haspopup={ariaHasPopup}
        tabindex={tabindex}
        onclick={handleClick}
        onkeydown={onkeydown}
>
  {#if children}
    {@render children()}
  {/if}
</button>
