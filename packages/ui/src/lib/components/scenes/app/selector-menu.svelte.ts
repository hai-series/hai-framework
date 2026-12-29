import { tick } from 'svelte'

/**
 * 语言和主题选择器共用键盘与外部关闭逻辑。每个实例只管理自己的触发按钮和选项。
 * @example 模块内部上下文
 * ```ts
 * const menu = createSelectorMenu()
 * menu.toggle()
 * ```
 */
export function createSelectorMenu() {
  let open = $state(false)
  let container = $state<HTMLDivElement | null>(null)

  function close() {
    open = false
    container?.querySelector('button')?.focus()
  }

  function dismissOutside(event: MouseEvent | FocusEvent) {
    if (container && !container.contains(event.target as Node))
      open = false
  }

  $effect(() => {
    if (!open)
      return
    document.addEventListener('click', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('click', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
    }
  })

  async function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)
      return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key))
      return
    event.preventDefault()
    const opening = !open
    open = true
    await tick()
    if (!open || !container)
      return
    const choices = [
      ...container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'),
    ]
    if (!choices.length)
      return
    const current = choices.findIndex(button => button === document.activeElement)
    let index = choices.findIndex(button => button.getAttribute('aria-pressed') === 'true')
    if (event.key === 'Home') {
      index = 0
    }
    else if (event.key === 'End') {
      index = choices.length - 1
    }
    else if (!opening && current >= 0) {
      const step = event.key === 'ArrowDown'
        ? 1
        : -1
      index = (current + step + choices.length) % choices.length
    }
    choices[Math.max(0, index)]?.focus()
  }

  return {
    get open() { return open },
    get container() { return container },
    set container(value: HTMLDivElement | null) { container = value },
    toggle() { open = !open },
    close,
    keydown,
  }
}
