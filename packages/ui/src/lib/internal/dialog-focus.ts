/** 弹窗拥有的 portal 分支及其原始触发位置，不改变浏览器的全局焦点。 */
const portalBranches = new WeakMap<HTMLElement, Map<HTMLElement, HTMLElement>>()
const portalOwners = new WeakMap<HTMLElement, HTMLElement>()
const dialogStacks = new WeakMap<Document, HTMLElement[]>()
const refreshDialogObservers = new WeakMap<HTMLElement, () => void>()

/**
 * 从触发位置找到所属模态框；嵌套 portal 沿已登记的所属关系查找。
 * @example 模块内部上下文
 * ```ts
 * function owner(anchor: HTMLElement) { return findDialogOwner(anchor) }
 * ```
 */
export function findDialogOwner(anchor: HTMLElement): HTMLElement | undefined {
  const direct = anchor.closest<HTMLElement>('[role="dialog"][aria-modal="true"]')
  if (direct)
    return direct
  for (let node: HTMLElement | null = anchor; node; node = node.parentElement) {
    const owner = portalOwners.get(node)
    if (owner)
      return owner
  }
  return undefined
}

/**
 * 将 portal 纳入所属弹窗的 Tab 顺序，关闭或卸载时撤销登记。
 * @example 模块内部上下文
 * ```ts
 * function connect(anchor: HTMLElement, popup: HTMLElement) {
 *   const unregister = registerDialogPortal(anchor, popup)
 *   unregister()
 * }
 * ```
 */
export function registerDialogPortal(anchor: HTMLElement, portal: HTMLElement): () => void {
  const owner = findDialogOwner(anchor)
  if (!owner)
    return () => {}
  const branches = portalBranches.get(owner) ?? new Map<HTMLElement, HTMLElement>()
  portalBranches.set(owner, branches)
  branches.set(portal, anchor)
  portalOwners.set(portal, owner)
  refreshDialogObservers.get(owner)?.()
  return () => {
    branches.delete(portal)
    portalOwners.delete(portal)
    if (!branches.size)
      portalBranches.delete(owner)
    refreshDialogObservers.get(owner)?.()
  }
}

/** 弹窗和抽屉共享可见、可操作的焦点边界。 */
function available(element: HTMLElement): boolean {
  return element.isConnected && !element.matches(':disabled') && !element.closest('[hidden], [inert]')
    && element.getClientRects().length > 0 && !['hidden', 'collapse'].includes(getComputedStyle(element).visibility)
}

function localFocusable(panel: HTMLElement): HTMLElement[] {
  return [
    ...panel.querySelectorAll<HTMLElement>('button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]'),
  ]
    .filter(element => element.tabIndex >= 0 && available(element))
}

/** 从虚拟焦点序列尾部查找触发器，兼容组件库的 ES2022 目标。 */
function lastAnchorIndex(elements: HTMLElement[], anchor: HTMLElement): number {
  for (let index = elements.length - 1; index >= 0; index--) {
    const element = elements[index]
    if (element === anchor || anchor.contains(element))
      return index
  }
  return -1
}

/** portal 的控件在触发器之后参与阅读顺序，不把它们放到整个文档末尾。 */
function focusable(panel: HTMLElement): HTMLElement[] {
  const elements = localFocusable(panel)
  for (const [portal, anchor] of portalBranches.get(panel) ?? []) {
    if (!portal.isConnected)
      continue
    const index = lastAnchorIndex(elements, anchor)
    if (index >= 0)
      elements.splice(index + 1, 0, ...localFocusable(portal))
  }
  return elements
}

function preferred(panel: HTMLElement): HTMLElement {
  const elements = focusable(panel)
  return elements.find(element => element.matches('input:not([readonly]), textarea, select, [role="combobox"]')) ?? elements[0] ?? panel
}

/**
 * 打开后优先聚焦可编辑字段，清理时取消首帧校准并恢复触发控件。
 * @example 模块内部上下文
 * ```ts
 * function example(panel: HTMLElement) {
 *   const restore = focusDialog(panel)
 *   return restore
 * }
 * ```
 */
export function focusDialog(panel: HTMLElement): () => void {
  const ownerDocument = panel.ownerDocument
  const previous = ownerDocument.activeElement instanceof HTMLElement
    ? ownerDocument.activeElement
    : null
  const stack = dialogStacks.get(ownerDocument) ?? []
  dialogStacks.set(ownerDocument, stack)
  stack.push(panel)
  let focused: HTMLElement | null = null
  function owns(element: Element | null) {
    return element !== null && (panel.contains(element) || [
      ...(portalBranches.get(panel)?.keys() ?? []),
    ].some(portal => portal.contains(element)))
  }
  function onFocus(event: FocusEvent) {
    focused = event.target instanceof HTMLElement && owns(event.target)
      ? event.target
      : null
  }
  ownerDocument.addEventListener('focusin', onFocus)
  const initial = preferred(panel)
  initial.focus({ preventScroll: true })
  focused = ownerDocument.activeElement instanceof HTMLElement && owns(ownerDocument.activeElement)
    ? ownerDocument.activeElement
    : null
  function alignFocus() {
    const active = ownerDocument.activeElement
    if (stack.at(-1) === panel && panel.isConnected && (active === previous || active === initial || active === panel || active === ownerDocument.body))
      preferred(panel).focus({ preventScroll: true })
  }
  function repairFocus() {
    if (stack.at(-1) !== panel || !panel.isConnected)
      return
    const active = ownerDocument.activeElement
    if ((active instanceof HTMLElement && owns(active) && !available(active))
      || (active === ownerDocument.body && focused && !available(focused))) {
      preferred(panel).focus({ preventScroll: true })
    }
  }
  const observer = new MutationObserver(repairFocus)
  function observe() {
    observer.disconnect()
    for (const root of [
      panel,
      ...(portalBranches.get(panel)?.keys() ?? []),
    ]) {
      observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [
          'disabled',
          'hidden',
          'inert',
          'tabindex',
          'style',
          'class',
        ],
      })
    }
    repairFocus()
  }
  refreshDialogObservers.set(panel, observe)
  observe()
  function onTransition(event: TransitionEvent) {
    if (event.target === panel)
      alignFocus()
  }
  panel.addEventListener('transitionend', onTransition)
  const frame = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(alignFocus)
    : undefined
  return () => {
    const wasTop = stack.at(-1) === panel
    const index = stack.lastIndexOf(panel)
    if (index >= 0)
      stack.splice(index, 1)
    if (!stack.length)
      dialogStacks.delete(ownerDocument)
    observer.disconnect()
    refreshDialogObservers.delete(panel)
    ownerDocument.removeEventListener('focusin', onFocus)
    panel.removeEventListener('transitionend', onTransition)
    if (frame !== undefined)
      cancelAnimationFrame(frame)
    if (!wasTop)
      return
    const active = ownerDocument.activeElement
    if (active !== ownerDocument.body && active instanceof HTMLElement && !owns(active))
      return
    if (previous && available(previous)) {
      previous.focus({ preventScroll: true })
      return
    }
    const parent = stack.at(-1)
    if (parent?.isConnected)
      preferred(parent).focus({ preventScroll: true })
  }
}

/**
 * 原生 Tab 顺序只在边缘循环；嵌套弹层已处理的键盘事件不再拦截。
 * @example 模块内部上下文
 * ```ts
 * function example(event: KeyboardEvent, panel: HTMLElement) {
 *   handleDialogKeydown(event, panel, () => {})
 * }
 * ```
 */
export function handleDialogKeydown(event: KeyboardEvent, panel: HTMLElement, close?: () => void): void {
  if (event.defaultPrevented)
    return
  if (event.key === 'Escape' && close) {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
  else if (event.key === 'Tab') {
    const elements = focusable(panel)
    const first = elements[0]
    const last = elements.at(-1)
    const active = document.activeElement
    let index = elements.findIndex(element => element === active)
    const registrations = [
      ...(portalBranches.get(panel)?.entries() ?? []),
    ]
    const focusedBranch = registrations.find(([branch]) => branch.contains(active))
    if (index < 0 && focusedBranch) {
      const [branch, anchor] = focusedBranch
      const children = localFocusable(branch)
      const anchorIndex = lastAnchorIndex(elements, anchor)
      index = event.shiftKey
        ? children.length
          ? elements.indexOf(children[0])
          : anchorIndex + 1
        : anchorIndex
    }
    const next = index >= 0
      ? elements[(index + (event.shiftKey
        ? -1
        : 1) + elements.length) % elements.length]
      : undefined
    const branches = registrations.map(([branch]) => branch)
    const crossesPortal = next && branches.some(branch => branch.contains(active) || branch.contains(next))
    if (!first) {
      event.preventDefault()
      panel.focus()
    }
    else if (next && crossesPortal) {
      event.preventDefault()
      next.focus()
    }
    else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault()
      last?.focus()
    }
    else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
}
