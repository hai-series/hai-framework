// @vitest-environment jsdom
import { CalendarDate } from '@internationalized/date'
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import { describe, expect, it, vi } from 'vitest'
import DatePicker from '../src/lib/components/compounds/DatePicker.svelte'
import Modal from '../src/lib/components/compounds/Modal.svelte'

describe('datePicker click area', () => {
  it.each(['frame', 'segment'])('opens the calendar by clicking the %s', async (area) => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(DatePicker, {
      target,
      props: { ariaLabel: 'Execution date' },
    })
    try {
      flushSync()
      const input = target.querySelector<HTMLElement>('[data-date-field-input]')!
      const element = area === 'frame'
        ? input
        : input.querySelector<HTMLElement>('[data-segment="year"]')!
      element.click()
      flushSync()
      expect(target.querySelector('button[aria-expanded="true"]')).not.toBeNull()
      expect(document.querySelector('[data-calendar-root]')).not.toBeNull()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it.each([false, true])('keeps the clicked segment editable (calendar already open: %s)', async (startsOpen) => {
    const target = document.createElement('div')
    document.body.append(target)
    const onchange = vi.fn()
    const component = mount(DatePicker, {
      target,
      props: {
        value: new CalendarDate(2030, 1, 2),
        onchange,
      },
    })
    try {
      flushSync()
      const year = target.querySelector<HTMLElement>('[data-segment="year"]')!
      if (startsOpen) {
        target.querySelector<HTMLButtonElement>('[data-calendar-trigger]')!.click()
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }
      else {
        year.focus()
      }
      year.click()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      expect(target.querySelector('button[aria-expanded="true"]')).not.toBeNull()
      expect(document.activeElement).toBe(year)

      for (const key of '2031') {
        year.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
        flushSync()
      }
      expect(onchange.mock.lastCall?.[0]?.toString()).toBe('2031-01-02')
      year.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))
      flushSync()
      expect(onchange.mock.lastCall?.[0]?.toString()).toBe('2032-01-02')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('keeps the icon toggle usable after opening from the frame', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(DatePicker, { target })
    try {
      flushSync()
      target.querySelector<HTMLElement>('[data-date-field-input]')!.click()
      flushSync()
      target.querySelector<HTMLButtonElement>('[data-calendar-trigger]')!.click()
      flushSync()
      expect(target.querySelector('button[aria-expanded="true"]')).toBeNull()
      target.querySelector<HTMLButtonElement>('[data-calendar-trigger]')!.click()
      flushSync()
      expect(target.querySelector('button[aria-expanded="true"]')).not.toBeNull()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('closes the calendar before the surrounding modal on Escape', async () => {
    // jsdom 不计算布局，为可见控件补上弹窗焦点管理使用的矩形。
    const rect = new DOMRect(0, 0, 120, 30)
    const layout = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(Object.assign(
      [rect],
      {
        item: (index: number) => index === 0
          ? rect
          : null,
      },
    ))
    const target = document.createElement('div')
    document.body.append(target)
    const onclose = vi.fn()
    const component = mount(Modal, {
      target,
      props: {
        open: true,
        onclose,
        children: createRawSnippet(() => ({
          render: () => '<div></div>',
          setup: (element) => {
            const picker = mount(DatePicker, {
              target: element,
              props: {
                value: new CalendarDate(2030, 1, 2),
              },
            })
            return () => void unmount(picker)
          },
        })),
      },
    })
    try {
      flushSync()
      const icon = target.querySelector<HTMLButtonElement>('[data-calendar-trigger]')!
      icon.focus()
      icon.click()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const day = target.querySelector<HTMLElement>('[data-bits-day][data-focused]')!
      expect(document.activeElement).toBe(day)
      day.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      flushSync()

      expect(onclose).not.toHaveBeenCalled()
      expect(icon.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(icon)

      icon.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      flushSync()
      expect(onclose).toHaveBeenCalledOnce()
    }
    finally {
      await unmount(component)
      target.remove()
      layout.mockRestore()
    }
  })

  it('keeps a disabled date field closed', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(DatePicker, {
      target,
      props: { disabled: true },
    })
    try {
      flushSync()
      target.querySelector<HTMLElement>('[data-date-field-input]')!.click()
      flushSync()
      expect(target.querySelector('button[aria-expanded="true"]')).toBeNull()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
})
