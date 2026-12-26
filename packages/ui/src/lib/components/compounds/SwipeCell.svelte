<!--
  @component SwipeCell
  @h-ai/ui — SwipeCell（滑动操作 — 列表项左滑删除等）

  用法：
  <SwipeCell
    actions={[
      { id: 'delete', label: '删除', variant: 'error' },
    ]}
    onaction={(id) => handleAction(id)}
  >
    <div class="p-4">列表项内容</div>
  </SwipeCell>

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { SwipeCell } from '@h-ai/ui'
  const props: ComponentProps<typeof SwipeCell> = { actions: [{ id: 'remove', label: '删除', variant: 'error' }], children: createRawSnippet(() => ({ render: () => "<p>向左滑动显示操作。</p>" })) }
  const component = mount(SwipeCell, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import type { SwipeCellAction } from './swipe-cell-types.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  // eslint-disable-next-line no-import-assign -- type re-export
  export type { SwipeCellAction }

  /**
   * SwipeCell 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount, createRawSnippet } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { SwipeCell } from '@h-ai/ui'
   * const props: ComponentProps<typeof SwipeCell> = { actions: [{ id: 'remove', label: '删除', variant: 'error' }], children: createRawSnippet(() => ({ render: () => "<p>向左滑动显示操作。</p>" })) }
   * const component = mount(SwipeCell, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 右侧操作列表 */
    actions: SwipeCellAction[]
    /** 操作回调 */
    onaction?: (id: string) => void
    /** 是否禁用 */
    disabled?: boolean
    /** 额外 CSS 类 */
    class?: string
    /** 内容 */
    children: Snippet
  }

  const {
    actions,
    onaction,
    disabled = false,
    class: className,
    children,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  let offsetX = $state(0)
  let startX = 0
  let swiping = false
  let toggle = $state<HTMLButtonElement>()
  let startOffset = 0

  const totalActionWidth = $derived(actions.reduce((sum, a) => sum + (a.width ?? 72), 0))

  function handleTouchStart(e: TouchEvent) {
    if (disabled)
      return
    startX = e.touches[0].clientX
    startOffset = offsetX
    swiping = true
  }

  function handleTouchMove(e: TouchEvent) {
    if (!swiping || disabled)
      return
    const diff = startOffset + startX - e.touches[0].clientX
    // 只允许左滑
    offsetX = Math.max(0, Math.min(diff, totalActionWidth))
  }

  function handleTouchEnd() {
    if (!swiping)
      return
    swiping = false
    // 超过一半则展开，否则收回
    offsetX = offsetX > totalActionWidth / 2
      ? totalActionWidth
      : 0
  }

  function collapse(event: FocusEvent) {
    const root = event.currentTarget
    if (root instanceof HTMLElement && !root.contains(event.relatedTarget instanceof Node
      ? event.relatedTarget
      : null)) {
      offsetX = 0
    }
  }

  function handleAction(id: string) {
    onaction?.(id)
    offsetX = 0
  }

  const variantBg: Record<string, string> = {
    primary: 'bg-primary text-primary-content',
    error: 'bg-error text-error-content',
    warning: 'bg-warning text-warning-content',
    info: 'bg-info text-info-content',
  }
</script>

<div {...dataAttributes} class={cn('relative overflow-clip', className)} onfocusout={collapse}>
  <!-- 内容层 -->
  <div
    class='relative transition-transform'
    style='transform: translateX(-{offsetX}px)'
    ontouchstart={handleTouchStart}
    ontouchmove={handleTouchMove}
    ontouchend={handleTouchEnd}
    role='row'
    tabindex='-1'
    ontouchcancel={() => {
      swiping = false
      offsetX = 0
    }}
  >
    {@render children()}
  </div>

  <!-- 操作按钮层 -->
  {#if !disabled && actions.length > 0}
    <button bind:this={toggle} type='button' class='sr-only focus:not-sr-only focus:absolute focus:left-1 focus:top-1 focus:z-10 focus:bg-base-100 focus:p-2'
            aria-expanded={offsetX === totalActionWidth} onclick={() => offsetX = offsetX ? 0 : totalActionWidth}>
      {uiM('data_table_actions')}
    </button>
  {/if}
  <div role='group' aria-label={uiM('data_table_actions')} class='absolute top-0 right-0 h-full flex' inert={disabled || offsetX !== totalActionWidth}
       style='transform: translateX({totalActionWidth - offsetX}px)'>
    {#each actions as action (action.id)}
      <button
        type='button'
        class={cn(
          'flex items-center justify-center h-full text-sm font-medium',
          variantBg[action.variant ?? 'primary'],
        )}
        style='width: {action.width ?? 72}px'
        onkeydown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            offsetX = 0
            toggle?.focus()
          }
        }}
        onclick={() => handleAction(action.id)}
      >
        {action.label}
      </button>
    {/each}
  </div>
</div>
