// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { describe, expect, it, vi } from 'vitest'
import CronExpressionBuilder from '../src/lib/components/compounds/CronExpressionBuilder.svelte'
import { uiM } from '../src/lib/messages.js'

function host() {
  const target = document.createElement('div')
  document.body.append(target)
  return target
}

describe('cronExpressionBuilder', () => {
  it('本地化星期和周期，Esc 回到输入框并允许重复打开', async () => {
    const target = host()
    const component = mount(CronExpressionBuilder, {
      target,
      props: {
        value: '0 9 * * 1-5',
        labels: { presets: 'My schedules' },
        presets: [
          { expression: '0 9 * * 1-5', label: 'Review' },
        ],
      },
    })
    try {
      flushSync()
      const input = target.querySelector<HTMLInputElement>('[data-cron-manual-input]')!
      flushSync(() => input.focus())
      const panel = target.querySelector<HTMLElement>('[data-cron-config-panel]')!
      expect(input.getAttribute('aria-controls')).toBe(panel.id)
      expect(input.getAttribute('aria-expanded')).toBe('true')
      expect(panel.textContent).toContain('My schedules')
      expect(panel.textContent).toContain(uiM('schedule_input_cron_mode_week'))
      const weekday = panel.querySelector<HTMLInputElement>('[data-cron-weekday="1"]')!
      expect(weekday.checked).toBe(true)
      weekday.focus()
      flushSync(() => weekday.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      expect(document.activeElement).toBe(input)
      expect(input.getAttribute('aria-expanded')).toBe('false')
      expect(target.querySelector('[data-cron-config-panel]')).toBeNull()
      flushSync(() => input.click())
      expect(target.querySelector('[data-cron-config-panel]')).not.toBeNull()
      expect(input.value).toBe('0 9 * * 1-5')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('opens its configuration panel and writes visual mode changes through onchange', async () => {
    const target = host()
    const onchange = vi.fn()
    const component = mount(CronExpressionBuilder, {
      target,
      props: {
        id: 'schedule-cron',
        name: 'schedule',
        value: '0 10 * * *',
        onchange,
      },
    })

    try {
      flushSync()
      const input = target.querySelector<HTMLInputElement>('[data-cron-manual-input]')!
      expect(input.value).toBe('0 10 * * *')
      expect(target.querySelector('[data-cron-config-panel]')).toBeNull()

      input.focus()
      flushSync()
      expect(target.querySelector('[data-cron-config-panel]')).not.toBeNull()

      target.querySelector<HTMLButtonElement>('[data-cron-mode="minute"]')!.click()
      flushSync()
      expect(input.value).toBe('*/5 * * * *')
      expect(target.querySelector<HTMLInputElement>('input[type="hidden"][name="schedule"]')?.value).toBe('*/5 * * * *')
      expect(onchange).toHaveBeenLastCalledWith('*/5 * * * *')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('preserves manual custom expressions and prevents changes while disabled', async () => {
    const target = host()
    const onchange = vi.fn()
    const component = mount(CronExpressionBuilder, {
      target,
      props: {
        value: '0 0 L * *',
        disabled: true,
        onchange,
      },
    })

    try {
      flushSync()
      const input = target.querySelector<HTMLInputElement>('[data-cron-manual-input]')!
      expect(input.value).toBe('0 0 L * *')
      expect(input.disabled).toBe(true)
      input.dispatchEvent(new Event('focus', { bubbles: true }))
      flushSync()
      expect(target.querySelector('[data-cron-config-panel]')).toBeNull()
      expect(onchange).not.toHaveBeenCalled()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
})
