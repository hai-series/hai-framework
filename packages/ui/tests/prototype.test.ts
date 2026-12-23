// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { expect, it } from 'vitest'
import PrototypePreview from '../src/lib/components/scenes/tools/PrototypePreview.svelte'
import { ui } from '../src/lib/ui-main.js'

const input = {
  version: 'ui/prototype/v1',
  catalog: 'hai-basic-1',
  pages: [
    { id: 'home', root: 'form' },
    { id: 'about', root: 'title' },
  ],
  nodes: [
    {
      id: 'form',
      kind: 'stack',
      direction: 'row',
      children: ['submit', 'name'],
    },
    { id: 'submit', kind: 'button', label: 'Submit' },
    { id: 'name', kind: 'input', placeholder: 'Name' },
    { id: 'title', kind: 'text', text: '<b>About</b>' },
  ],
}

it('清单不可变，校验输出独立，宿主可缩小允许的组件集合', () => {
  expect(ui.prototypeCatalog.id).toBe(input.catalog)
  expect(Object.isFrozen(ui.prototypeCatalog.components.stack.direction)).toBe(true)
  const parsed = ui.validatePrototype(input)
  expect(parsed).toEqual(input)
  expect(parsed?.nodes[0]).not.toBe(input.nodes[0])
  expect(ui.validatePrototype(input, ['stack', 'text'])).toBeNull()
  expect(ui.validatePrototype(input)).toEqual(parsed)
})

it('拒绝错误版本、非法引用、额外属性、未知组件和资源超限，保留原稿', () => {
  const original = JSON.stringify(input)
  const [layout, button, ...rest] = input.nodes
  for (const changes of [
    { version: 'ui/prototype/v2' },
    { catalog: 'other' },
    { events: [] },
    {
      pages: [input.pages[0]],
    },
    {
      pages: [...input.pages, input.pages[0]],
    },
    {
      nodes: [...input.nodes, button],
    },
    {
      nodes: [
        layout,
        { ...button, onclick: 'submit' },
        ...rest,
      ],
    },
    {
      nodes: [
        layout,
        { ...button, kind: 'html' },
        ...rest,
      ],
    },
    {
      nodes: [
        layout,
        {
          ...button,
          label: 'A'.repeat(121),
        },
        ...rest,
      ],
    },
    ...[
      ['form'],
      ['missing'],
      ['name', 'name', 'submit'],
      ['name', 'submit', 'title'],
    ].map(children => ({
      nodes: [
        { ...layout, children },
        button,
        ...rest,
      ],
    })),
    {
      nodes: Array.from({ length: 129 }).fill(layout),
    },
    {
      pages: [
        { id: 'nested', root: 'n0' },
      ],
      nodes: Array.from({ length: 13 }, (_, index) => ({
        ...layout,
        id: `n${index}`,
        children: index === 12
          ? []
          : [`n${index + 1}`],
      })),
    },
  ]) {
    expect(ui.validatePrototype({
      ...input,
      ...changes,
    })).toBeNull()
  }
  expect(JSON.stringify(input)).toBe(original)
})

it('页面选择由宿主控制，按钮和输入禁用，标记仅作文本显示', async () => {
  for (const pageId of ['home', 'about', 'absent', 'invalid']) {
    const target = document.createElement('div')
    const component = mount(PrototypePreview, {
      target,
      props: pageId === 'invalid'
        ? {
            input,
            allowed: ['text'],
          }
        : { input, pageId },
    })
    try {
      flushSync()
      if (pageId === 'home') {
        expect(target.querySelector('button')?.disabled).toBe(true)
        expect(target.querySelector('input')?.disabled).toBe(true)
        expect(target.textContent).not.toContain('About')
      }
      else if (pageId === 'about') {
        expect(target.querySelector('b')).toBeNull()
        expect(target.textContent).toContain('<b>About</b>')
      }
      else {
        expect(target.children).toHaveLength(0)
      }
    }
    finally {
      await unmount(component)
    }
  }
})
