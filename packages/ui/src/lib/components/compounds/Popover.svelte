<!--
  @component Popover
  =============================================================================
  @h-ai/ui - Popover 组件
  =============================================================================
  弹出层组件

  使用 Svelte 5 Runes ($props, $state, $effect)
  =============================================================================

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Popover } from '@h-ai/ui'
  const props: ComponentProps<typeof Popover> = { position: 'bottom', portal: true, children: createRawSnippet(() => ({ render: () => "<span>提示内容</span>" })) }
  const component = mount(Popover, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, PopoverProps } from '../../types.js'
  import { onDestroy, tick } from 'svelte'
  import { findDialogOwner, handleDialogKeydown, registerDialogPortal } from '../../internal/dialog-focus.js'
  import { getFormVisibilityContext } from '../../internal/form-context.js'
  import { cn, getDataAttributes, portal as mountPortal } from '../../utils.js'

  let {
    open = $bindable(false),
    position = 'bottom',
    trigger = 'click',
    offset = 8,
    align = 'center',
    nativeTrigger = false,
    triggerClass,
    panelClass,
    ariaLabel,
    portal = true,
    class: className = '',
    onopen,
    onclose,
    triggerContent,
    children,
    ...restProps
  }: PopoverProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const hostVisibility = getFormVisibilityContext()
  let triggerElement = $state<HTMLElement | null>(null)
  let popoverElement = $state<HTMLDivElement | null>(null)
  /** portal 模式下的 fixed 坐标；每次滚动或缩放后重新计算。 */
  let portalStyle = $state('')
  /** 首帧布局收敛后的二次定位帧，关闭时必须取消避免过期写入。 */
  let portalPositionFrame: number | undefined = $state()
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  let returnFocus: HTMLElement | null = null

  const positionClass = $derived(cn({
    top: 'bottom-full mb-2',
    bottom: 'top-full mt-2',
    left: 'right-full mr-2',
    right: 'left-full ml-2',
  }[position], position === 'top' || position === 'bottom'
    ? { start: 'left-0', center: 'left-1/2 -translate-x-1/2', end: 'right-0' }[align]
    : { start: 'top-0', center: 'top-1/2 -translate-y-1/2', end: 'bottom-0' }[align]))

  const arrowClass = $derived({
    top: 'top-full left-1/2 -translate-x-1/2 border-t-base-100 border-l-transparent border-r-transparent border-b-transparent',
    bottom: 'bottom-full left-1/2 -translate-x-1/2 border-b-base-100 border-l-transparent border-r-transparent border-t-transparent',
    left: 'left-full top-1/2 -translate-y-1/2 border-l-base-100 border-t-transparent border-r-transparent border-b-transparent',
    right: 'right-full top-1/2 -translate-y-1/2 border-r-base-100 border-t-transparent border-l-transparent border-b-transparent',
  }[position])

  /** portal 模式下不再依赖相对容器，改用视口坐标并在边缘自动收敛。 */
  function updatePortalPosition(): void {
    if (!triggerElement || !popoverElement) {
      return
    }

    const triggerRect = triggerElement.getBoundingClientRect()
    const popoverRect = popoverElement.getBoundingClientRect()
    const viewportPadding = 8
    const gap = offset
    const maxLeft = Math.max(viewportPadding, window.innerWidth - popoverRect.width - viewportPadding)
    const maxTop = Math.max(viewportPadding, window.innerHeight - popoverRect.height - viewportPadding)
    const fraction = { start: 0, center: 0.5, end: 1 }[align]
    let left = triggerRect.left + (triggerRect.width - popoverRect.width) * fraction
    let top = triggerRect.bottom + gap

    if (position === 'top') {
      top = triggerRect.top - popoverRect.height - gap
    }
    else if (position === 'left') {
      left = triggerRect.left - popoverRect.width - gap
      top = triggerRect.top + (triggerRect.height - popoverRect.height) * fraction
    }
    else if (position === 'right') {
      left = triggerRect.right + gap
      top = triggerRect.top + (triggerRect.height - popoverRect.height) * fraction
    }

    portalStyle = `position:fixed;left:${Math.round(Math.min(Math.max(viewportPadding, left), maxLeft))}px;top:${Math.round(Math.min(Math.max(viewportPadding, top), maxTop))}px;z-index:1200;`
  }

  /** 等 portal 挂载完成后复测，避免首帧按未完成内容高度定位。 */
  async function scheduleSettledPortalPosition(): Promise<void> {
    await tick()
    if (!open || !portal) {
      return
    }

    if (typeof window.requestAnimationFrame !== 'function') {
      return
    }

    portalPositionFrame = window.requestAnimationFrame(() => {
      portalPositionFrame = undefined
      if (open && portal) {
        updatePortalPosition()
      }
    })
  }

  function handleOpen() {
    open = true
    onopen?.()
  }

  function handleClose() {
    open = false
    onclose?.()
  }

  async function handleTriggerClick(): Promise<void> {
    if (trigger !== 'click')
      return
    if (open) {
      handleClose()
      return
    }

    const active = document.activeElement
    returnFocus = active instanceof HTMLElement && triggerElement?.contains(active)
      ? active
      : triggerElement
    handleOpen()
    await tick()
    if (open)
      popoverElement?.focus({ preventScroll: true })
  }

  function handleEscape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !open)
      return
    event.preventDefault()
    event.stopPropagation()
    handleClose()
    returnFocus?.focus({ preventScroll: true })
  }

  function handleTriggerKeydown(event: KeyboardEvent): void {
    // 插槽中的原生按钮会自行触发 click，只处理包装层本身的键盘激活。
    if (event.target === event.currentTarget && trigger === 'click' && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      void handleTriggerClick()
    }
    handleEscape(event)
  }

  function handlePanelKeydown(event: KeyboardEvent): void {
    handleEscape(event)
    if (event.key === 'Tab' && triggerElement) {
      const owner = findDialogOwner(triggerElement)
      if (owner)
        handleDialogKeydown(event, owner)
    }
  }

  function handleMouseEnter() {
    if (trigger === 'hover') {
      cancelClose()
      handleOpen()
    }
  }

  function handleMouseLeave() {
    if (trigger === 'hover') {
      scheduleClose()
    }
  }

  function scheduleClose() {
    cancelClose()
    closeTimer = setTimeout(() => {
      handleClose()
    }, 140)
  }

  function cancelClose() {
    clearTimeout(closeTimer)
    closeTimer = undefined
  }

  onDestroy(cancelClose)

  function handleClickOutside(e: MouseEvent) {
    if (
      open
      && triggerElement
      && popoverElement
      && !triggerElement.contains(e.target as Node)
      && !popoverElement.contains(e.target as Node)
    ) {
      handleClose()
    }
  }

  $effect(() => {
    // 宿主关闭后 body 中的 portal 也必须关闭，避免留下可聚焦的脱离内容。
    if (hostVisibility?.open === false && open)
      handleClose()
  })

  $effect(() => {
    if (open && portal && triggerElement && popoverElement)
      return registerDialogPortal(triggerElement, popoverElement)
    return undefined
  })

  $effect(() => {
    if (open) {
      document.addEventListener('click', handleClickOutside)
    }
    return () => {
      document.removeEventListener('click', handleClickOutside)
    }
  })

  // portal 内容脱离原始相对定位容器后，以 fixed 坐标跟随触发器滚动和缩放。
  $effect(() => {
    if (!open || !portal) {
      return
    }

    updatePortalPosition()
    void scheduleSettledPortalPosition()
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(updatePortalPosition)
    if (popoverElement)
      observer?.observe(popoverElement)
    const listenerOptions = { passive: true, capture: true } as const
    window.addEventListener('scroll', updatePortalPosition, listenerOptions)
    window.addEventListener('resize', updatePortalPosition)
    return () => {
      if (portalPositionFrame !== undefined) {
        window.cancelAnimationFrame(portalPositionFrame)
        portalPositionFrame = undefined
      }
      observer?.disconnect()
      window.removeEventListener('scroll', updatePortalPosition, listenerOptions)
      window.removeEventListener('resize', updatePortalPosition)
    }
  })
</script>

<div {...dataAttributes}
     class={cn('relative inline-block', className)}
     role='group'
     onmouseenter={handleMouseEnter}
     onmouseleave={handleMouseLeave}
>
  {#if nativeTrigger}
    <button
      bind:this={triggerElement}
      type='button'
      class={triggerClass}
      aria-haspopup='dialog'
      aria-expanded={open}
      onclick={handleTriggerClick}
      onkeydown={handleEscape}
    >
      {@render triggerContent?.()}
    </button>
  {:else}
    <div
      bind:this={triggerElement}
      class={cn('inline-block', triggerClass)}
      onclick={handleTriggerClick}
      role='button'
      tabindex='0'
      aria-haspopup='dialog'
      aria-expanded={open}
      onkeydown={handleTriggerKeydown}
    >
      {#if triggerContent}
        {@render triggerContent()}
      {/if}
    </div>

  {/if}
  <!-- 弹出内容；portal 模式用于逃逸滚动容器的 overflow 裁剪。 -->
  {#if open}
    {#if portal}
      <div
        bind:this={popoverElement}
        {@attach mountPortal}
        class={cn('hai-floating-surface fixed z-50 max-w-[calc(100vw-1rem)] rounded-box border border-base-200 bg-base-100 p-4 shadow-lg', panelClass)}
        style={portalStyle}
        role='dialog'
        aria-label={ariaLabel}
        tabindex='-1'
        onkeydown={handlePanelKeydown}
        onmouseenter={cancelClose}
        onmouseleave={handleMouseLeave}
      >
        {#if align === 'center'}
          <div class={cn('hai-popover-arrow absolute w-0 h-0 border-8', arrowClass)}></div>
        {/if}

        {#if children}
          {@render children()}
        {/if}
      </div>
    {:else}
      <div
        bind:this={popoverElement}
        class={cn(
          'hai-floating-surface absolute z-50 bg-base-100 rounded-box shadow-lg border border-base-200 p-4',
          positionClass,
          panelClass,
        )}
        style='--offset: {offset}px'
        role='dialog'
        aria-label={ariaLabel}
        tabindex='-1'
        onkeydown={handlePanelKeydown}
        onmouseenter={cancelClose}
        onmouseleave={handleMouseLeave}
      >
        <!-- 箭头 -->
        {#if align === 'center'}
          <div class={cn('hai-popover-arrow absolute w-0 h-0 border-8', arrowClass)}></div>
        {/if}

        {#if children}
          {@render children()}
        {/if}
      </div>
    {/if}
  {/if}
</div>
