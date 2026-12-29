// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WorkspaceNavigation } from '../src/lib/components/scenes/app/index.js'

const users = { label: '用户', href: '/users' }
const roles = { label: '角色', href: '/roles' }
const items = [
  {
    label: '账号',
    children: [users, roles],
  },
  {
    label: '设置',
    children: [
      {
        label: '访问',
        children: [
          { label: '日志', href: '/logs' },
        ],
      },
    ],
  },
  { label: '空分组', children: [] },
]

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('树形二级导航展开当前路径，搜索保留祖先，清空后还原手动折叠', async () => {
  const target = document.createElement('div')
  const component = mount(WorkspaceNavigation, {
    target,
    props: { label: '管理', items, current: '/users' },
  })
  try {
    flushSync()
    const group = target.querySelector('details')!
    expect(group.open).toBe(true)
    expect(target.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('用户')
    expect(target.textContent).not.toContain('空分组')
    group.querySelector('summary')!.click()
    flushSync()
    expect(group.open).toBe(false)
    const input = target.querySelector('input')!
    for (const query of ['日志', '不存在', '']) {
      input.value = query
      input.dispatchEvent(new Event('input'))
      flushSync()
      if (query === '日志') {
        expect(target.querySelectorAll('a')).toHaveLength(1)
        expect(target.querySelector('details[open] details[open] a')?.getAttribute('href')).toBe('/logs')
      }
      else if (query) {
        expect(target.querySelector('[role="status"]')?.textContent).toBeTruthy()
      }
    }
    expect(target.querySelector('details')!.open).toBe(false)
  }
  finally {
    await unmount(component)
  }
})

it.each(['horizontal', 'vertical', 'tree'] as const)('固定 %s 模式不遗漏路径，保留原生链接及只触发一次的回调', async (mode) => {
  const target = document.createElement('div')
  const onselect = vi.fn()
  const component = mount(WorkspaceNavigation, {
    target,
    props: {
      label: '管理',
      items,
      current: '/logs',
      mode,
      onselect,
    },
  })
  try {
    flushSync()
    expect([
      ...target.querySelectorAll('a'),
    ].map(a => a.getAttribute('href'))).toEqual(['/users', '/roles', '/logs'])
    const link = target.querySelector<HTMLAnchorElement>('[aria-current="page"]')!
    expect(link.getAttribute('href')).toBe('/logs')
    target.addEventListener('click', event => event.preventDefault())
    link.click()
    expect(onselect).toHaveBeenCalledTimes(1)
    expect(onselect).toHaveBeenCalledWith('/logs')
    expect(target.querySelector('nav')?.dataset.mode).toBe(mode)
  }
  finally {
    await unmount(component)
  }
})
