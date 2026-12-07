// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Drawer from '../src/lib/components/compounds/Drawer.svelte'
import Modal from '../src/lib/components/compounds/Modal.svelte'
import ToastContainer from '../src/lib/components/compounds/ToastContainer.svelte'
import { focusDialog } from '../src/lib/internal/dialog-focus.js'
import { ui } from '../src/lib/ui-toast.js'
import DialogPopoverHarness from './fixtures/DialogPopoverHarness.svelte'

const releases: Array<() => Promise<void>> = []
const settleOpening = () => new Promise(resolve => setTimeout(resolve, 40))

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) {
    const visible = !this.closest('[hidden], [style*="display: none"]')
    return Object.assign(visible
      ? [
          new DOMRect(),
        ]
      : [], {
      item: (index: number) => visible && index === 0
        ? new DOMRect()
        : null,
    })
  })
})

afterEach(async () => {
  while (releases.length)
    await releases.pop()?.()
  ui.toast.clear()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

function renderDialog(kind: 'modal' | 'drawer' = 'modal') {
  const target = document.body.appendChild(document.createElement('div'))
  const component = mount(kind === 'modal'
    ? Modal
    : Drawer, {
    target,
    props: {
      open: true,
      showClose: false,
      closeOnEscape: false,
      children: createRawSnippet(() => ({
        render: () => '<div><button data-action="cancel">Cancel</button><button data-action="submit">Submit</button></div>',
      })),
    },
  })
  releases.push(async () => {
    await unmount(component)
  })
  flushSync()
  return {
    target,
    panel: target.querySelector<HTMLElement>('[role="dialog"]')!,
    cancel: target.querySelector<HTMLButtonElement>('[data-action="cancel"]')!,
    submit: target.querySelector<HTMLButtonElement>('[data-action="submit"]')!,
  }
}

describe('pending dialog focus', () => {
  it('repairs an action that already had focus when dialog management starts', async () => {
    const panel = document.body.appendChild(document.createElement('div'))
    panel.tabIndex = -1
    const action = panel.appendChild(document.createElement('button'))
    action.focus()
    const release = focusDialog(panel)
    releases.push(async () => release())
    await settleOpening()
    action.disabled = true
    action.blur()
    await vi.waitFor(() => expect(document.activeElement).toBe(panel))
  })

  it.each(['modal', 'drawer'] as const)('keeps %s focus while actions are disabled and makes restored actions reachable', async (kind) => {
    const { panel, cancel, submit } = renderDialog(kind)
    await settleOpening()
    submit.focus()
    cancel.disabled = true
    submit.disabled = true
    submit.blur()
    await vi.waitFor(() => expect(document.activeElement).toBe(panel))
    for (const shiftKey of [false, true]) {
      const event = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      })
      panel.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(panel)
    }
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(panel.isConnected).toBe(true)
    cancel.disabled = false
    submit.disabled = false
    await tick()
    submit.focus()
    submit.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(cancel)
  })

  it.each([
    'removed',
    'hidden',
    'inert',
    'visibility hidden',
  ] as const)('repairs focus when the current action is %s', async (change) => {
    const { panel, cancel, submit } = renderDialog()
    await settleOpening()
    submit.focus()
    cancel.disabled = true
    if (change === 'removed')
      submit.remove()
    else if (change === 'hidden')
      submit.hidden = true
    else if (change === 'inert')
      submit.setAttribute('inert', '')
    else
      submit.style.visibility = 'hidden'
    await vi.waitFor(() => expect(document.activeElement).toBe(panel))
  })

  it('does not steal focus from a nested dialog and restores focus after its close', async () => {
    const outer = renderDialog()
    outer.submit.focus()
    const inner = renderDialog()
    await settleOpening()
    outer.cancel.disabled = true
    await tick()
    expect(document.activeElement).toBe(inner.cancel)
    inner.cancel.disabled = true
    inner.submit.disabled = true
    inner.cancel.blur()
    await vi.waitFor(() => expect(document.activeElement).toBe(inner.panel))
    await releases.pop()?.()
    expect(document.activeElement).toBe(outer.submit)
    outer.submit.disabled = true
    outer.submit.blur()
    await vi.waitFor(() => expect(document.activeElement).toBe(outer.panel))
  })

  it.each([
    'disabled',
    'hidden',
    'removed',
    'inert',
  ] as const)('falls back into the parent when the nested dialog closes with a %s trigger', async (invalidation) => {
    const outer = renderDialog()
    const inner = renderDialog()
    await settleOpening()
    const trigger = outer.cancel
    if (invalidation === 'disabled')
      trigger.disabled = true
    else if (invalidation === 'hidden')
      trigger.hidden = true
    else if (invalidation === 'removed')
      trigger.remove()
    else
      trigger.setAttribute('inert', '')
    await releases.pop()?.()
    expect(outer.panel.contains(document.activeElement)).toBe(true)
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    outer.panel.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
    expect(outer.panel.contains(document.activeElement)).toBe(true)
    expect(inner.panel.isConnected).toBe(false)
  })

  it('preserves deliberate external focus when the nested dialog closes with an invalid trigger', async () => {
    const outer = renderDialog()
    renderDialog()
    await settleOpening()
    const external = document.body.appendChild(document.createElement('button'))
    external.focus()
    outer.cancel.disabled = true
    await tick()
    await releases.pop()?.()
    expect(document.activeElement).toBe(external)
  })

  it('restores the parent panel when every parent action becomes disabled while its child is open', async () => {
    const outer = renderDialog()
    renderDialog()
    await settleOpening()
    outer.cancel.disabled = true
    outer.submit.disabled = true
    await releases.pop()?.()
    expect(document.activeElement).toBe(outer.panel)
    for (const shiftKey of [false, true]) {
      const tab = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      })
      outer.panel.dispatchEvent(tab)
      expect(tab.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(outer.panel)
    }
  })

  it('keeps registered portal focus during parent mutations', async () => {
    const target = document.body.appendChild(document.createElement('div'))
    const component = mount(DialogPopoverHarness, { target })
    releases.push(async () => {
      await unmount(component)
    })
    flushSync()
    const trigger = target.querySelector<HTMLButtonElement>('[data-testid="trigger"]')!
    trigger.click()
    await tick()
    await settleOpening()
    const inside = document.querySelector<HTMLButtonElement>('[data-testid="inside"]')!
    inside.focus()
    target.querySelector<HTMLButtonElement>('[data-testid="before"]')!.disabled = true
    await tick()
    expect(document.activeElement).toBe(inside)
    inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(target.querySelector('[data-testid="after"]'))
  })

  it('repairs focus when a registered portal action is removed', async () => {
    const target = document.body.appendChild(document.createElement('div'))
    const component = mount(DialogPopoverHarness, { target })
    releases.push(async () => {
      await unmount(component)
    })
    flushSync()
    target.querySelector<HTMLButtonElement>('[data-testid="trigger"]')!.click()
    await tick()
    await settleOpening()
    const inside = document.querySelector<HTMLButtonElement>('[data-testid="inside"]')!
    inside.focus()
    inside.remove()
    await vi.waitFor(() => expect(target.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true))
  })

  it('preserves a valid programmatically focused child outside the Tab order', async () => {
    const { panel, cancel } = renderDialog()
    await settleOpening()
    const status = panel.appendChild(document.createElement('div'))
    status.tabIndex = -1
    status.focus()
    cancel.disabled = true
    await tick()
    expect(document.activeElement).toBe(status)
  })

  it('does not reclaim focus after a deliberate blur of an available action', async () => {
    const { cancel, submit } = renderDialog()
    await settleOpening()
    submit.focus()
    submit.blur()
    cancel.disabled = true
    await tick()
    expect(document.activeElement).toBe(document.body)
  })

  it('allows F8 toast focus during updates and removes observers on close', async () => {
    const { panel, cancel, submit } = renderDialog()
    const target = document.body.appendChild(document.createElement('div'))
    const toast = mount(ToastContainer, { target })
    releases.push(async () => {
      await unmount(toast)
    })
    ui.toast.success('Saved', 0)
    flushSync()
    await settleOpening()
    submit.focus()
    submit.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', bubbles: true, cancelable: true }))
    const dismiss = document.querySelector<HTMLButtonElement>('.hai-toast-layer button')!
    expect(document.activeElement).toBe(dismiss)
    cancel.disabled = true
    await tick()
    expect(document.activeElement).toBe(dismiss)
    dismiss.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', bubbles: true, cancelable: true }))
    expect(document.activeElement).toBe(submit)
    await releases.pop()?.()
    await releases.pop()?.()
    const background = document.body.appendChild(document.createElement('button'))
    background.focus()
    panel.appendChild(document.createElement('button'))
    await tick()
    expect(document.activeElement).toBe(background)
  })
})
