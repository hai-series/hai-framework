// @vitest-environment jsdom
import { ui } from '@h-ai/ui'
import { flushSync, mount, unmount } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'
import { describe, expect, it } from 'vitest'
import { Tooltip } from '../src/lib/components/compounds/index.js'

describe('浮层 DOM 附件', () => {
  it('portal 在节点所属文档内查找目标，卸载后移除节点', () => {
    const frame = document.implementation.createHTMLDocument()
    const node = frame.createElement('div')
    const cleanup = ui.portal(node)
    try {
      expect(node.parentNode).toBe(frame.body)
    }
    finally {
      cleanup()
    }
    expect(node.parentNode).toBeNull()
  })

  it('悬停期间更新浮层内容，卸载时移除浮层', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const labels = new SvelteMap([
      ['tip', '保存'],
    ])
    const component = mount(Tooltip, {
      target,
      props: {
        portal: true,
        get content() { return labels.get('tip')! },
      },
    })
    try {
      flushSync()
      target.firstElementChild!.dispatchEvent(new MouseEvent('mouseenter'))
      const tip = document.querySelector('[role="tooltip"]')
      expect(tip?.textContent).toBe('保存')
      flushSync(() => labels.set('tip', '已保存'))
      expect(tip?.textContent).toBe('已保存')
      expect(tip?.isConnected).toBe(true)
    }
    finally {
      await unmount(component)
      target.remove()
    }
    expect(document.querySelector('[role="tooltip"]')).toBeNull()
  })
})
