// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte'
import { afterEach, expect, it, vi } from 'vitest'
import Confirm from '../src/lib/components/compounds/Confirm.svelte'
import Button from '../src/lib/components/primitives/Button.svelte'
import LanguageSwitch from '../src/lib/components/scenes/app/LanguageSwitch.svelte'
import ThemeSelector from '../src/lib/components/scenes/app/ThemeSelector.svelte'
import CrudFilterBar from '../src/lib/components/scenes/crud/CrudFilterBar.svelte'

afterEach(() => vi.useRealTimers())

it.each(['submit', 'button', 'reset'] as const)('%s 按钮仅在原生提交时提示 Enter', async (type) => {
  const target = document.body.appendChild(document.createElement('div'))
  const component = mount(Button, {
    target,
    props: { type, submitHint: true },
  })
  try {
    flushSync()
    expect(target.querySelector('button')?.getAttribute('aria-keyshortcuts')).toBe(type === 'submit'
      ? 'Enter'
      : null)
    expect(target.querySelector('kbd') !== null).toBe(type === 'submit')
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('搜索原生提交只查询一次；输入法确认阻止隐式提交', async () => {
  vi.useFakeTimers()
  const target = document.body.appendChild(document.createElement('div'))
  const onsearch = vi.fn()
  const component = mount(CrudFilterBar, {
    target,
    props: { searchValue: 'needle', onsearch },
  })
  try {
    flushSync()
    const input = target.querySelector('input')!
    input.dispatchEvent(new Event('input', { bubbles: true }))
    const composing = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      bubbles: true,
      cancelable: true,
    })
    input.dispatchEvent(composing)
    expect(composing.defaultPrevented).toBe(true)
    expect(onsearch).not.toHaveBeenCalled()
    target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(onsearch).toHaveBeenCalledExactlyOnceWith('needle')
    vi.advanceTimersByTime(500)
    expect(onsearch).toHaveBeenCalledTimes(1)
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('原生取消事件同步关闭确认状态，并调用取消回调', async () => {
  // jsdom 缺少原生 dialog API；本用例只验证 cancel 的状态与回调，焦点另做浏览器验收。
  const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
  const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false
    },
  })
  const target = document.body.appendChild(document.createElement('div'))
  const oncancel = vi.fn()
  const component = mount(Confirm, {
    target,
    props: { open: true, oncancel },
  })
  try {
    flushSync()
    const dialog = target.querySelector('dialog')!
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    flushSync()
    expect(oncancel).toHaveBeenCalledTimes(1)
    expect(dialog.open).toBe(false)
  }
  finally {
    await unmount(component)
    target.remove()
    for (const [name, descriptor] of [
      ['showModal', show],
      ['close', close],
    ] as const) {
      if (descriptor)
        Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
      else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
    }
  }
})

it('主题可用方向键导航，Esc 收起并恢复触发按钮焦点', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const component = mount(ThemeSelector, { target })
  try {
    flushSync()
    const trigger = target.querySelector('button')!
    trigger.focus()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await tick()
    await vi.waitFor(() => expect(document.activeElement).not.toBe(trigger))
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    flushSync()
    expect(document.activeElement).toBe(trigger)
    expect(target.querySelectorAll('button')).toHaveLength(1)
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('语言菜单从当前语言开始，方向键循环，取消不切换，选定后恢复焦点', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const onchange = vi.fn()
  const component = mount(LanguageSwitch, {
    target,
    props: { currentLanguage: 'en-US', onchange },
  })
  try {
    flushSync()
    const trigger = target.querySelector('button')!
    trigger.focus()
    async function press(key: string) {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await tick()
    }
    await press('ArrowDown')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement?.textContent).toContain('English')
    await press('End')
    expect(document.activeElement?.textContent).toContain('日本語')
    await press('ArrowDown')
    expect(document.activeElement?.textContent).toContain('简体中文')
    await press('Escape')
    expect(onchange).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(trigger)
    await press('Home')
    await press('ArrowUp')
    target.querySelector<HTMLButtonElement>('button:focus')!.click()
    flushSync()
    expect(onchange).toHaveBeenCalledExactlyOnceWith('ja-JP')
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    await press('ArrowDown')
    const outside = target.appendChild(document.createElement('button'))
    outside.focus()
    flushSync()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(outside)
  }
  finally {
    await unmount(component)
    target.remove()
  }
})
