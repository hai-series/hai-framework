// @vitest-environment jsdom
import { CalendarDate } from '@internationalized/date'
import { flushSync, mount, unmount } from 'svelte'
import { describe, expect, it, vi } from 'vitest'
import DatePicker from '../src/lib/components/compounds/DatePicker.svelte'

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
