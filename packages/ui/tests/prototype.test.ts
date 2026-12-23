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

const current = { revision: 7, document: input }
const patch = {
  baseRevision: 7,
  catalog: input.catalog,
  operations: [
    {
      op: 'replaceNode',
      node: { id: 'title', kind: 'text', text: 'Updated' },
    },
  ],
}

it('按稳定 ID 修改多页原型，允许同批调整顺序与引用，重放得到相同的新快照', () => {
  const changes = {
    ...patch,
    operations: [
      ...patch.operations,
      {
        op: 'replaceNode',
        node: {
          ...input.nodes[0],
          children: ['name', 'help', 'submit'],
        },
      },
      {
        op: 'addNode',
        node: { id: 'help', kind: 'text', text: 'Help' },
      },
      {
        op: 'addPage',
        page: { id: 'support', root: 'link' },
      },
      {
        op: 'addNode',
        node: { id: 'link', kind: 'button', label: 'Contact' },
      },
    ],
  }
  const original = JSON.stringify([current, changes])
  const result = ui.patchPrototype(current, changes)
  expect(result.success).toBe(true)
  if (!result.success)
    throw new Error(result.reason)
  const next = result.data
  expect(next.revision).toBe(8)
  expect(next.document.pages.map(p => p.id)).toEqual(['home', 'about', 'support'])
  expect(next.document.nodes[0]).toMatchObject({
    children: ['name', 'help', 'submit'],
  })
  expect(next.document.nodes[3]).toMatchObject({ id: 'title', text: 'Updated' })
  expect(ui.patchPrototype(current, changes)).toEqual(result)
  expect(ui.patchPrototype(next, patch)).toEqual({ success: false, reason: 'conflict' })
  expect(ui.patchPrototype(next, {
    ...patch,
    baseRevision: 8,
    operations: [
      { op: 'removeNode', id: 'title' },
      {
        op: 'replacePage',
        page: { id: 'about', root: 'link' },
      },
      { op: 'removePage', id: 'support' },
    ],
  })).toMatchObject({
    success: true,
    data: {
      revision: 9,
      document: {
        pages: [
          input.pages[0],
          { id: 'about', root: 'link' },
        ],
      },
    },
  })
  next.document.nodes[0]!.id = 'changed'
  next.document.nodes[3]!.id = 'other'
  expect(JSON.stringify([current, changes])).toBe(original)
})

it('版本、清单、权限或任一操作不合法时整批失败，原稿保持不变', () => {
  const original = JSON.stringify(current)
  const invalid = { success: false, reason: 'invalid' }
  for (const operation of [
    { op: 'addNode', node: input.nodes[0] },
    { op: 'addPage', page: input.pages[0] },
    {
      op: 'replaceNode',
      node: { kind: 'text', id: 'missing', text: 'New' },
    },
    {
      op: 'replacePage',
      page: { id: 'absent', root: 'title' },
    },
    { op: 'removeNode', id: 'submit' },
    { op: 'removePage', id: 'about' },
    { op: 'removePage', id: 'absent' },
    { op: 'removeNode', id: 'absent' },
    {
      op: 'replaceNode',
      node: {
        ...input.nodes[0],
        children: ['form'],
      },
    },
    {
      op: 'replaceNode',
      node: {
        ...input.nodes[0],
        children: ['name', 'name', 'submit'],
      },
    },
    {
      op: 'replaceNode',
      node: { ...input.nodes[1], onclick: 'submit' },
    },
    {
      op: 'replaceNode',
      node: {
        ...input.nodes[1],
        label: 'x'.repeat(121),
      },
    },
    { op: 'move', path: '/nodes/1' },
  ]) {
    expect(ui.patchPrototype(current, {
      ...patch,
      operations: [...patch.operations, operation],
    })).toEqual(invalid)
  }
  for (const changes of [
    { operations: [] },
    {
      operations: Array.from({ length: 273 }).fill(patch.operations[0]),
    },
    { catalog: 'other' },
    { baseRevision: 0 },
    { baseRevision: 1.5 },
    { revision: 8 },
  ]) {
    expect(ui.patchPrototype(current, {
      ...patch,
      ...changes,
    })).toEqual(invalid)
  }
  expect(ui.patchPrototype({ ...current, revision: Number.MAX_SAFE_INTEGER }, { ...patch, baseRevision: Number.MAX_SAFE_INTEGER })).toEqual(invalid)
  expect(ui.patchPrototype({ ...current, document: {} }, patch)).toEqual(invalid)
  expect(ui.patchPrototype(current, patch, ['text'])).toEqual(invalid)
  expect(ui.patchPrototype(current, {
    ...patch,
    operations: [
      {
        op: 'replaceNode',
        node: { id: 'title', kind: 'input', placeholder: 'Email' },
      },
    ],
  }, ['stack', 'button', 'text'])).toEqual(invalid)
  expect(JSON.stringify(current)).toBe(original)
})

it('每步均受组件清单约束，预览只显示已通过整批校验的结果', async () => {
  const draft = {
    revision: 1,
    document: {
      ...input,
      nodes: [input.nodes[3]],
      pages: [input.pages[1]],
    },
  }
  const allowed = ['text'] as const
  const change = { ...patch, baseRevision: 1 }
  expect(ui.patchPrototype(draft, {
    ...change,
    operations: [
      { op: 'addNode', node: input.nodes[1] },
      { op: 'removeNode', id: 'submit' },
    ],
  }, allowed)).toEqual({ success: false, reason: 'invalid' })
  const result = ui.patchPrototype(draft, change, allowed)
  expect(result.success).toBe(true)
  if (!result.success)
    throw new Error(result.reason)
  const target = document.createElement('div')
  const component = mount(PrototypePreview, {
    target,
    props: { input: result.data.document, pageId: 'about', allowed },
  })
  try {
    flushSync()
    expect(target.textContent?.trim()).toBe('Updated')
  }
  finally {
    await unmount(component)
  }
})
