// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { describe, expect, it } from 'vitest'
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
