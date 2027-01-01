/** 在表格内为操作提示选择脱离滚动区的渲染方式。 */
import type { TooltipProps } from '../types.js'
import { cn } from '../utils.js'

/**
 * 让嵌套表格内的提示也能避开固定表头。
 * @example 模块内部上下文
 * ```ts
 * const context = new Map([[tableTooltipKey, true]])
 * ```
 */
export const tableTooltipKey = Symbol('table-tooltip')

/**
 * 只在提示可见时挂载浮层和窗口监听。使用浏览器顶层避开固定列、表头与弹窗裁切。
 * @param trigger - 按钮或其可悬停的外层。
 * @param readOptions - 读取当前提示、位置和延迟。
 * @returns 卸载时移除提示和事件监听的清理函数。
 * @example 模块内部上下文
 * ```ts
 * const cleanup = floatingTooltip(document.createElement('span'), () => ({ content: '编辑' }))
 * cleanup()
 * ```
 */
export function floatingTooltip(trigger: HTMLElement, readOptions: () => TooltipProps) {
  const options = $derived(readOptions())
  let tip: HTMLDivElement | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let hovered = false
  let focused = false

  function place() {
    if (!tip)
      return
    tip.className = cn('pointer-events-none fixed z-[9999] m-0 max-w-[min(22rem,calc(100vw-1rem))] rounded-md border-0 bg-base-content px-2 py-1 text-xs text-base-100 shadow-md wrap-anywhere', options.class)
    tip.textContent = options.content
    const box = trigger.getBoundingClientRect()
    const { width, height } = tip.getBoundingClientRect()
    const edge = 8
    const gap = 6
    let left = box.left + (box.width - width) / 2
    let top = box.top + (box.height - height) / 2
    // 行操作紧邻表头或下一行。先利用操作组前的留白，避免浮层遮住相邻按钮。
    const actions = trigger.closest('td.action-cell')
    const first = actions?.querySelector('button, a, [role="button"]')
    const previous = actions?.previousElementSibling
    if ((!options.position || options.position === 'top') && first && previous && top >= edge && top + height <= innerHeight - edge) {
      const start = first.getBoundingClientRect().left - gap - width
      const content = document.createRange()
      content.selectNodeContents(previous.firstElementChild ?? previous)
      const end = Math.max(previous.getBoundingClientRect().left, content.getBoundingClientRect().right)
      if (start >= Math.max(edge, end + gap)) {
        tip.style.left = `${start}px`
        tip.style.top = `${top}px`
        return
      }
    }
    if (options.position === 'left' || options.position === 'right') {
      const fitsLeft = box.left >= width + gap + edge
      const fitsRight = box.right + gap + width <= innerWidth - edge
      left = fitsLeft && (options.position === 'left' || !fitsRight)
        ? box.left - width - gap
        : box.right + gap
    }
    else {
      const fitsAbove = box.top >= height + gap + edge
      const fitsBelow = box.bottom + gap + height <= innerHeight - edge
      top = fitsAbove && (options.position !== 'bottom' || !fitsBelow)
        ? box.top - height - gap
        : box.bottom + gap
      // 单元格之间没有足够空位时，在首行上方让开「操作」和列设置按钮。
      const heading = actions?.closest('table')?.tHead?.querySelector('.action-heading')
      if (heading && top < heading.getBoundingClientRect().bottom) {
        const range = document.createRange()
        range.selectNodeContents(heading)
        const label = range.getBoundingClientRect()
        const column = heading.getBoundingClientRect()
        const before = label.left - width - gap
        const after = label.right + gap
        if (after + width <= column.right && box.left >= label.right)
          left = after
        else if (before >= edge)
          left = before
      }
    }
    tip.style.left = `${Math.max(edge, Math.min(left, innerWidth - width - edge))}px`
    tip.style.top = `${Math.max(edge, Math.min(top, innerHeight - height - edge))}px`
  }

  function hide() {
    clearTimeout(timer)
    timer = undefined
    if (!tip)
      return
    tip.remove()
    tip = undefined
    window.removeEventListener('scroll', hide, true)
    window.removeEventListener('resize', hide)
    window.removeEventListener('keydown', onKey)
  }

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape')
      hide()
  }

  function show() {
    timer = undefined
    if (!trigger.isConnected || !options.content || tip)
      return
    tip = document.createElement('div')
    tip.setAttribute('role', 'tooltip')
    tip.style.inset = 'auto'
    document.body.appendChild(tip)
    if (typeof tip.showPopover === 'function') {
      tip.popover = 'manual'
      tip.showPopover()
    }
    place()
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    window.addEventListener('keydown', onKey)
  }

  function enter(event: Event) {
    if (event.type === 'mouseenter')
      hovered = true
    else
      focused = true
    if (!tip && !timer) {
      if (options.delay)
        timer = setTimeout(show, options.delay)
      else
        show()
    }
  }

  function leave(event: Event) {
    if (event.type === 'mouseleave')
      hovered = false
    else
      focused = false
    if (!hovered && !focused)
      hide()
  }

  trigger.addEventListener('mouseenter', enter)
  trigger.addEventListener('mouseleave', leave)
  trigger.addEventListener('focusin', enter)
  trigger.addEventListener('focusout', leave)
  trigger.addEventListener('click', hide)
  // 保留当前悬停和焦点状态，内容更新时只重排已显示的提示。
  $effect(() => {
    if (options.content)
      place()
    else
      hide()
  })
  return () => {
    hide()
    trigger.removeEventListener('mouseenter', enter)
    trigger.removeEventListener('mouseleave', leave)
    trigger.removeEventListener('focusin', enter)
    trigger.removeEventListener('focusout', leave)
    trigger.removeEventListener('click', hide)
  }
}
