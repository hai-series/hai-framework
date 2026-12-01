// @vitest-environment jsdom
import type { BareButtonProps } from '../src/lib/types.js'
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import { describe, expect, it, vi } from 'vitest'
import { BareButton } from '../src/lib/components/primitives/index.js'
import BareButtonPopup from './fixtures/BareButtonPopup.svelte'

describe('bareButton popup accessibility', () => {
  it('未配置弹出状态时不生成对应属性', async () => {
    const target = document.createElement('div')
    const component = mount(BareButton, { target })
    try {
      flushSync()
      const button = target.querySelector('button')!
      expect(button.hasAttribute('aria-expanded')).toBe(false)
      expect(button.hasAttribute('aria-haspopup')).toBe(false)
    }
    finally {
      await unmount(component)
    }
  })

  it.each([
    false,
    true,
    'false',
    'true',
    'menu',
    'listbox',
    'tree',
    'grid',
    'dialog',
  ] as const)('转发原生弹出类型 %s 并保留关闭状态', async (ariaHasPopup) => {
    const target = document.createElement('div')
    const component = mount(BareButton, {
      target,
      props: { ariaExpanded: false, ariaHasPopup },
    })
    try {
      flushSync()
      const button = target.querySelector('button')!
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(button.getAttribute('aria-haspopup')).toBe(String(ariaHasPopup))
    }
    finally {
      await unmount(component)
    }
  })

  it('宿主状态更新后同步关闭和展开属性', async () => {
    const target = document.createElement('div')
    const component = mount(BareButtonPopup, { target })
    try {
      flushSync()
      const button = target.querySelector('button')!
      button.click()
      flushSync()
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(button.getAttribute('aria-haspopup')).toBe('menu')
      button.click()
      flushSync()
      expect(button.getAttribute('aria-expanded')).toBe('true')
      button.click()
      flushSync()
      expect(button.getAttribute('aria-expanded')).toBe('false')
      component.reset()
      flushSync()
      expect(button.hasAttribute('aria-expanded')).toBe(false)
      expect(button.hasAttribute('aria-haspopup')).toBe(false)
    }
    finally {
      await unmount(component)
    }
  })

  it('保留原有点击、键盘、禁用和 data-* 行为', async () => {
    const onclick = vi.fn()
    const onkeydown = vi.fn()
    const props: BareButtonProps = {
      'type': 'button',
      'role': 'menuitem',
      'ariaLabel': 'Open menu',
      'ariaSelected': false,
      'ariaExpanded': false,
      'ariaHasPopup': 'menu',
      'data-testid': 'menu-toggle',
      onclick,
      onkeydown,
      'children': createRawSnippet(() => ({
        render: () => '<span>Open</span>',
      })),
    }
    const target = document.createElement('div')
    const component = mount(BareButton, { target, props })
    try {
      flushSync()
      const button = target.querySelector('button')!
      expect(button.type).toBe('button')
      expect(button.getAttribute('role')).toBe('menuitem')
      expect(button.getAttribute('aria-label')).toBe('Open menu')
      expect(button.getAttribute('aria-selected')).toBe('false')
      expect(button.dataset.testid).toBe('menu-toggle')
      expect(button.textContent).toBe('Open')
      button.click()
      expect(onclick).toHaveBeenCalledTimes(1)
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      expect(onkeydown).toHaveBeenCalledTimes(1)
      button.disabled = true
      button.click()
      expect(onclick).toHaveBeenCalledTimes(1)
    }
    finally {
      await unmount(component)
    }
  })
})
