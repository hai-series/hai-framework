<!--
  @component Drawer
  =============================================================================
  @h-ai/ui - Drawer 组件
  =============================================================================
  抽屉组件

  使用 Svelte 5 Runes ($props, $derived, $effect, $bindable)
  使用 primitives 组件：IconButton
  =============================================================================

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Drawer } from '@h-ai/ui'
  const props: ComponentProps<typeof Drawer> = { open: true, title: '详情', position: 'right', width: '28rem', children: createRawSnippet(() => ({ render: () => "<span>详情内容</span>" })) }
  const component = mount(Drawer, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, DrawerProps } from '../../types.js'
  import { onDestroy, onMount, setContext } from 'svelte'
  import { readStoredValue, writeStoredValue } from '../../internal/browser-safety.js'
  import { focusDialog, handleDialogKeydown } from '../../internal/dialog-focus.js'
  import { FORM_VISIBILITY_CONTEXT } from '../../internal/form-context.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import IconButton from '../primitives/IconButton.svelte'

  let {
    open = $bindable(false),
    title = '',
    position = 'right',
    size = 'md',
    width,
    resizable = false,
    widthStorageKey,
    closeOnBackdrop = true,
    closeOnEscape = true,
    showClose = true,
    class: className = '',
    onclose,
    children,
    footer,
    safeArea = true,
    ...restProps
  }: DrawerProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  setContext(FORM_VISIBILITY_CONTEXT, {
    get open() { return open },
  })
  const id = $props.id()
  const titleId = `${id}-title`
  let panel = $state<HTMLDivElement>()
  let resizing = false
  $effect(() => {
    if (!open || !panel)
      return
    const restore = focusDialog(panel)
    return () => {
      finishResize()
      restore()
    }
  })
  /** 用户拖动后的像素宽度；优先于 width 与 size。 */
  let resizedWidth = $state<number | null>(null)
  /** 与响应式渲染解耦的同步宽度，确保 mouseup 时持久化最后一次 mousemove 的值。 */
  let resizeWidthForStorage: number | null = null
  /** 当前拖动起点的指针横坐标。 */
  let resizeStartX = 0
  /** 当前拖动起点的抽屉宽度。 */
  let resizeStartWidth = 0
  /** 拖动期间临时保存页面原有的文本选择样式。 */
  let previousUserSelect = ''

  const sizeMap = {
    'xs': 'w-60',
    'sm': 'w-72',
    'md': 'w-80',
    'lg': 'w-96',
    'xl': 'w-[30rem]',
    '2xl': 'w-[34rem]',
    '3xl': 'w-[38rem]',
    '4xl': 'w-[42rem]',
  }

  // width 优先：传入自定义 CSS 宽度时通过 inline style 覆盖预设宽度类
  const hasCustomWidth = $derived(typeof width === 'string' && width.trim().length > 0)
  const widthStyle = $derived(
    resizedWidth !== null
      ? `width: ${resizedWidth}px; max-width: calc(100vw - 1rem)`
      : hasCustomWidth
      ? `width: ${width!.trim()}; max-width: 100vw`
      : undefined,
  )
  /** 纵向抽屉没有横向宽度拖动语义。 */
  const canResize = $derived(resizable && (position === 'left' || position === 'right'))

  const drawerClass = $derived(
    cn(
      'drawer',
      position === 'right' && 'drawer-end',
    ),
  )

  const sideClass = $derived(
    cn(
      'drawer-side z-50',
    ),
  )

  const contentClass = $derived(
    cn(
      'hai-drawer-panel relative z-10 flex flex-col flex-nowrap overflow-hidden bg-base-200 text-base-content p-4',
      !hasCustomWidth && sizeMap[size],
      className,
    ),
  )

  function handleClose() {
    finishResize()
    open = false
    onclose?.()
  }

  function handleBackdropClick() {
    if (closeOnBackdrop) {
      handleClose()
    }
  }

  /** 将宽度限制在可视区域内，并保留移动端可关闭抽屉的边距。 */
  function clampWidth(nextWidth: number): number {
    const maximum = Math.max(0, globalThis.innerWidth - 16)
    const minimum = Math.min(280, maximum)
    return Math.round(Math.min(Math.max(nextWidth, minimum), maximum))
  }

  /** 根据抽屉方向计算拖动宽度。 */
  function handleResizeMove(event: MouseEvent) {
    const delta = position === 'right'
      ? resizeStartX - event.clientX
      : event.clientX - resizeStartX
    const nextWidth = clampWidth(resizeStartWidth + delta)
    resizeWidthForStorage = nextWidth
    resizedWidth = nextWidth
  }

  /** 结束拖动并在配置了 key 时记忆最终宽度。 */
  function finishResize() {
    if (typeof document === 'undefined' || !resizing)
      return
    resizing = false

    globalThis.removeEventListener('mousemove', handleResizeMove)
    globalThis.removeEventListener('mouseup', finishResize)
    document.documentElement.style.userSelect = previousUserSelect
    if (widthStorageKey && resizeWidthForStorage !== null) {
      writeStoredValue(widthStorageKey, String(resizeWidthForStorage))
    }
  }

  /** 从抽屉可见边缘开始宽度拖动。 */
  function startResize(event: MouseEvent) {
    if (!canResize)
      return

    const drawer = event.currentTarget instanceof HTMLElement
      ? event.currentTarget.parentElement
      : null
    if (!drawer)
      return

    event.preventDefault()
    resizeStartX = event.clientX
    resizeStartWidth = drawer.getBoundingClientRect().width
    resizeWidthForStorage = resizeStartWidth
    previousUserSelect = document.documentElement.style.userSelect
    resizing = true
    document.documentElement.style.userSelect = 'none'
    globalThis.addEventListener('mousemove', handleResizeMove)
    globalThis.addEventListener('mouseup', finishResize, { once: true })
  }

  /** 键盘左右键以固定步长调整宽度，并立即持久化。 */
  function handleResizeKeydown(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
      return

    const drawer = event.currentTarget instanceof HTMLElement
      ? event.currentTarget.parentElement
      : null
    if (!drawer)
      return

    event.preventDefault()
    const edgeDelta = event.key === 'ArrowLeft'
      ? -16
      : 16
    const nextWidth = clampWidth(drawer.getBoundingClientRect().width + (position === 'right'
      ? -edgeDelta
      : edgeDelta))
    resizeWidthForStorage = nextWidth
    resizedWidth = nextWidth
    if (widthStorageKey) {
      writeStoredValue(widthStorageKey, String(nextWidth))
    }
  }

  onMount(() => {
    if (!canResize || !widthStorageKey)
      return

    const storedWidth = Number(readStoredValue(widthStorageKey))
    if (Number.isFinite(storedWidth) && storedWidth > 0) {
      const nextWidth = clampWidth(storedWidth)
      resizeWidthForStorage = nextWidth
      resizedWidth = nextWidth
    }
  })

  onDestroy(finishResize)
</script>

<div {...dataAttributes} class={drawerClass} role='presentation' onkeydown={(event) => {
  if (open && panel)
    handleDialogKeydown(event, panel, closeOnEscape ? handleClose : undefined)
}}>
  <input {id} type='checkbox' class='drawer-toggle' tabindex='-1' aria-hidden='true' bind:checked={open} />

  <!-- 展开时立即允许聚焦，避免 visibility 的过渡延迟让 Esc 落到抽屉外。面板仍保留滑入动画。 -->
  <div class={sideClass} inert={!open} style:transition-property={open ? 'opacity' : undefined}>
    <button
      type='button'
      tabindex='-1'
      aria-label={uiM('drawer_close')}
      class='drawer-overlay'
      onclick={handleBackdropClick}
    ></button>

    <div bind:this={panel} class={contentClass} data-safe-area={safeArea} style={widthStyle} role='dialog' aria-modal={open ? 'true' : undefined} aria-labelledby={title ? titleId : undefined} aria-label={title
      ? undefined
      : uiM('common_dialog')} tabindex='-1'>
      {#if canResize}
        <button
          type='button'
          aria-label={uiM('drawer_resize')}
          data-drawer-resize-handle
          class='absolute inset-y-0 z-20 hidden w-2 cursor-col-resize touch-none border-0 bg-transparent p-0 md:block {position === 'right'
            ? 'left-0'
            : 'right-0'}'
          onmousedown={startResize}
          onkeydown={handleResizeKeydown}
        ></button>
      {/if}

      {#if title || showClose}
        <div class='hai-drawer-header mb-4 flex shrink-0 items-center justify-between gap-3 border-b border-base-content/10 pb-3'>
          {#if title}
            <h3 id={titleId} class='min-w-0 text-lg leading-snug font-semibold tracking-tight wrap-anywhere'>{title}</h3>
          {:else}
            <div></div>
          {/if}

          {#if showClose}
            <IconButton size='sm' variant='ghost' class='shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11' label={uiM('common_close')} onclick={handleClose}>
              <svg xmlns='http://www.w3.org/2000/svg' class='h-5 w-5' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 18L18 6M6 6l12 12' />
              </svg>
            </IconButton>
          {/if}
        </div>
      {/if}
      <div class='hai-drawer-body min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain'>
        {#if children}{@render children()}{/if}
      </div>
      {#if footer}
        <div class='hai-drawer-actions flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-base-content/10 pt-4'>
          {@render footer()}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .hai-drawer-panel {
    height: 100dvh;
    max-height: 100%;
    max-width: 100vw;
  }
  .hai-drawer-panel[data-safe-area='true'] {
    padding-top: max(1rem, env(safe-area-inset-top, 0px));
    padding-bottom: max(1rem, env(safe-area-inset-bottom, 0px));
    padding-inline-start: max(1rem, env(safe-area-inset-left, 0px));
    padding-inline-end: max(1rem, env(safe-area-inset-right, 0px));
  }
  .hai-drawer-body {
    padding: .25rem;
    margin: -.25rem;
    scroll-padding-block: 1rem;
  }
  .hai-drawer-actions { margin-top: 1rem; }
  .hai-drawer-actions:empty { display: none; }
</style>
