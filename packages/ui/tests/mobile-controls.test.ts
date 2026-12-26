// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActionSheet, BottomNav, InfiniteScroll, SwipeCell, Tabs } from '../src/lib/components/compounds/index.js'
import { setUILocale } from '../src/lib/messages.js'

const children = createRawSnippet(() => ({
  render: () => '<span>商品</span>',
}))

afterEach(() => {
  setUILocale('zh-CN')
  document.body.replaceChildren()
})

describe('移动控件的操作与可访问性', () => {
  it('操作面板接管焦点、响应语言切换，并在关闭后回到触发点', async () => {
    const trigger = document.body.appendChild(document.createElement('button'))
    // jsdom 不计算布局，仅为可见控件补充真实浏览器提供的矩形信息。
    const rects = vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(() => {
      const rect = new DOMRect(0, 0, 100, 30)
      return {
        0: rect,
        length: 1,
        item: () => rect,
        * [Symbol.iterator]() {
          yield rect
        },
      }
    })
    trigger.focus()
    setUILocale('zh-CN')
    const close = vi.fn()
    const sheet = mount(ActionSheet, {
      target: document.body,
      props: {
        open: true,
        title: '操作',
        items: [
          { id: 'a', label: '选择' },
        ],
        onclose: close,
      },
    })
    try {
      flushSync()
      await Promise.resolve()
      const dialog = document.querySelector('[role="dialog"]')!
      expect(dialog?.contains(document.activeElement)).toBe(true)
      expect(dialog.textContent).toContain('取消')
      setUILocale('en-US')
      flushSync()
      expect(dialog.textContent).toContain('Cancel')
      setUILocale('ja-JP')
      flushSync()
      expect(dialog.textContent).toContain('キャンセル')
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      expect(close).toHaveBeenCalledOnce()
    }
    finally {
      await unmount(sheet)
      rects.mockRestore()
    }
    expect(document.activeElement).toBe(trigger)
  })

  it('首屏无滚动条也可以主动取下一批，加载中不重复调用', async () => {
    const load = vi.fn(async () => {})
    const list = mount(InfiniteScroll, {
      target: document.body,
      props: { children, onloadmore: load },
    })
    try {
      flushSync()
      const next = document.querySelector('button')
      next?.click()
      next?.click()
      expect(load).toHaveBeenCalledOnce()
    }
    finally {
      await unmount(list)
    }
  })

  it('加载失败后暂停自动加载，重试成功后恢复，默认文本跟随语言', async () => {
    const load = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('unavailable')).mockResolvedValue(undefined)
    const list = mount(InfiniteScroll, {
      target: document.body,
      props: { children, onloadmore: load },
    })
    try {
      flushSync()
      const feed = document.querySelector('[role="feed"]')!
      expect(feed.textContent).toContain('加载更多')
      setUILocale('en-US')
      flushSync()
      const next = feed.querySelector('button')!
      expect(next.textContent).toContain('Load more')
      next.click()
      flushSync()
      expect(feed.textContent).toContain('Loading…')
      await vi.waitFor(() => expect(feed.querySelector('[role="alert"]')?.textContent).toContain('Could not load more'))
      feed.dispatchEvent(new Event('scroll'))
      expect(load).toHaveBeenCalledOnce()
      setUILocale('ja-JP')
      flushSync()
      expect(feed.querySelector('button')?.textContent).toContain('再試行')
      feed.querySelector('button')?.click()
      await vi.waitFor(() => expect(feed.textContent).toContain('さらに読み込む'))
      expect(load).toHaveBeenCalledTimes(2)
      expect(feed.querySelector('[role="alert"]')).toBeNull()
    }
    finally {
      await unmount(list)
    }
  })

  it('列表末尾保留调用方提供的文案', async () => {
    const list = mount(InfiniteScroll, {
      target: document.body,
      props: { children, hasMore: false, noMoreText: '清单已读完' },
    })
    try {
      setUILocale('ja-JP')
      flushSync()
      expect(document.body.textContent).toContain('清单已读完')
      expect(document.querySelector('button')).toBeNull()
    }
    finally {
      await unmount(list)
    }
  })

  it('导航标记唯一当前页面，滑动操作收起时不能进入焦点顺序', async () => {
    const nav = mount(BottomNav, {
      target: document.body,
      props: {
        items: [
          { id: 'a', label: '首页' },
          { id: 'b', label: '我的' },
        ],
        active: 'b',
      },
    })
    const swipe = mount(SwipeCell, {
      target: document.body,
      props: {
        actions: [
          { id: 'a', label: '删除' },
        ],
        children,
      },
    })
    try {
      flushSync()
      expect(document.querySelectorAll('[aria-current=page]')).toHaveLength(1)
      expect(document.querySelector('[aria-current=page]')?.textContent).toContain('我的')
      const remove = Array.from(document.querySelectorAll('button')).find(el => el.textContent?.includes('删除'))
      expect(remove?.parentElement?.inert).toBe(true)
    }
    finally {
      await unmount(swipe)
      await unmount(nav)
    }
  })

  it('三种页签对相同输入提供不同的展示方式', async () => {
    const variants = new Set<string>()
    for (const type of ['line', 'card', 'pills'] as const) {
      const tabs = mount(Tabs, {
        target: document.body,
        props: {
          type,
          items: [
            { key: 'a', label: '首页' },
          ],
          active: 'a',
        },
      })
      try {
        flushSync()
        variants.add(document.querySelector('[role=tablist]')!.className)
      }
      finally {
        await unmount(tabs)
      }
    }
    expect(variants.size).toBe(3)
  })
})
