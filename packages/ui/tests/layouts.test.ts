// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import { afterEach, expect, it, vi } from 'vitest'
import { MasterDetail, SplitPane } from '../src/lib/components/compounds/index.js'
import { PageLayout } from '../src/lib/components/scenes/app/index.js'

const target = document.body
let instance: object | undefined
const content = createRawSnippet(() => ({
  render: () => '<input value="draft">',
}))
const label = createRawSnippet(() => ({
  render: () => '<span>Header</span>',
}))

afterEach(async () => {
  if (instance)
    await unmount(instance)
  instance = undefined
  target.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('收起任一栏后能恢复，保留草稿与键盘调整的宽度', () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  instance = mount(SplitPane, {
    target,
    props: {
      first: content,
      children: content,
      width: 260,
      minFirst: 200,
      minSecond: 320,
    },
  })
  flushSync()
  const bar = target.querySelector<HTMLElement>('[role="separator"]')!
  const inputs = target.querySelectorAll('input')
  inputs[0].value = 'kept'
  const press = (key: string) => flushSync(() => bar.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })))
  press('Home')
  expect(bar.getAttribute('aria-valuenow')).toBe('200')
  press('End')
  expect(Number(bar.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(640)
  press('ArrowLeft')
  const width = Number(bar.getAttribute('aria-valuenow'))
  expect(width).toBeLessThan(Number(bar.getAttribute('aria-valuemax')))
  for (const [index, side] of ['first', 'second'].entries()) {
    const toggle = target.querySelector<HTMLButtonElement>(`[data-toggle-pane="${side}"]`)!
    flushSync(() => toggle.click())
    expect(inputs[index].closest('[hidden]')).not.toBeNull()
    expect(inputs[1 - index].closest('[hidden]')).toBeNull()
    flushSync(() => toggle.click())
    expect(inputs[index].closest('[hidden]')).toBeNull()
    expect(target.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).toBe(String(width))
  }
  expect(target.querySelector('input')?.value).toBe('kept')
})

it('隐藏手柄时保留恢复入口，展开后仍能用键盘调宽', () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(960)
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  instance = mount(SplitPane, {
    target,
    props: {
      first: content,
      children: content,
      handlePosition: 'hidden',
      collapsed: 'second',
      width: 240,
    },
  })
  flushSync()
  const toggle = target.querySelector<HTMLButtonElement>('[data-toggle-pane="second"]')!
  expect(toggle.closest('[hidden]')).toBeNull()
  flushSync(() => toggle.click())
  expect(toggle.closest('[hidden]')).not.toBeNull()
  const separator = target.querySelector<HTMLElement>('[role="separator"]')!
  expect(separator.closest('[hidden]')).toBeNull()
  flushSync(() => separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
  expect(separator.getAttribute('aria-valuenow')).toBe('232')
})

it('固定分栏没有调宽入口，手柄仍能收起和恢复', () => {
  instance = mount(SplitPane, {
    target,
    props: { first: content, children: content, resizable: false },
  })
  expect(target.querySelector('[role="separator"][tabindex]')).toBeNull()
  const toggle = target.querySelector<HTMLButtonElement>('[data-toggle-pane="first"]')!
  flushSync(() => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  flushSync(() => toggle.click())
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
})

it.each(['top', 'center', 'bottom', 'hidden'] as const)('列表详情把 %s 手柄位置传给分栏', (handlePosition) => {
  instance = mount(MasterDetail, {
    target,
    props: {
      list: content,
      detail: content,
      handlePosition,
      resizable: false,
    },
  })
  expect(target.querySelector('[data-handle-position]')?.getAttribute('data-handle-position')).toBe(handlePosition)
  expect(target.querySelector('[role="separator"][tabindex]')).toBeNull()
})

it('页面顶部与底部按传入的内容渲染，正文可以独立使用', async () => {
  instance = mount(PageLayout, {
    target,
    props: { header: label, children: content, footer: label },
  })
  expect(target.querySelectorAll('span')).toHaveLength(2)
  expect(target.querySelector('main input')).toBeTruthy()
  await unmount(instance)
  instance = mount(PageLayout, {
    target,
    props: { children: content },
  })
  expect(target.querySelectorAll('span')).toHaveLength(0)
  expect(target.querySelector('main input')).toBeTruthy()
})
