// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte'
import { fromStore, writable } from 'svelte/store'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Combobox, DataTable, Dropdown, LogViewer, MasterDetail, Popover, Steps, TableToolbar, TreeView } from '../src/lib/components/compounds/index.js'
import { MetricCard } from '../src/lib/components/scenes/charts/index.js'

const target = document.body
let instance: object | undefined
function node<T extends HTMLElement = HTMLElement>(selector: string) {
  const el = target.querySelector<T>(selector)
  expect(el, selector).toBeTruthy()
  return el!
}
const click = (selector: string) => flushSync(() => node(selector).click())
const content = createRawSnippet(() => ({
  render: () => '<span>Demo</span>',
}))
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})
afterEach(async () => {
  if (instance)
    await unmount(instance)
  instance = undefined
  vi.unstubAllGlobals()
  target.replaceChildren()
  localStorage.clear()
})

const data = [
  { id: 1 },
  { id: 2 },
  { id: 3 },
]
const columns = [
  { key: 'id', label: 'ID', sortable: true },
]

it('勾选不会开详情，本页全选排除禁选项，取消只移除本页键，排序保留选择且不写入偏好', () => {
  const changed = vi.fn()
  const row = vi.fn()
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      data,
      columns,
      keyField: 'id',
      selection: 'multiple',
      selectedKeys: [8],
      preferencesKey: 'work',
      isRowSelectable: item => item.id !== 2,
      onselectionchange: changed,
      onrowclick: row,
    },
  })
  flushSync()
  const all = node<HTMLInputElement>('thead input')
  expect(node<HTMLInputElement>('tbody tr:nth-child(2) input').disabled).toBe(true)
  click('tbody input')
  expect(row).not.toHaveBeenCalled()
  expect(all.indeterminate).toBe(true)
  click('thead input')
  expect(changed).toHaveBeenLastCalledWith([8, 1, 3])
  click('th[aria-sort] button')
  expect(all.checked).toBe(true)
  expect(JSON.parse(localStorage.getItem('hai-ui:table:work')!)).toEqual({
    sort: { key: 'id', dir: 'asc' },
  })
  click('thead input')
  expect(changed).toHaveBeenLastCalledWith([8])
})

it('单选切换记录，并把选择列计入占位宽度', async () => {
  const changed = vi.fn()
  const props = {
    data,
    columns,
    keyField: 'id',
    selection: 'single' as const,
    onselectionchange: changed,
  }
  const Table = DataTable<typeof data[number]>
  instance = mount(Table, { target, props })
  flushSync()
  click('tbody input[type=radio]')
  click('tbody tr:nth-child(2) input')
  expect(changed).toHaveBeenLastCalledWith([2])
  expect(node<HTMLInputElement>('tbody input').checked).toBe(false)
  await unmount(instance)
  instance = mount(Table, {
    target,
    props: { ...props, data: [] },
  })
  flushSync()
  expect(node<HTMLTableCellElement>('td').colSpan).toBe(2)
})

it('查询摘要和批量操作独立于查询表单，清空选择不重置查询', () => {
  const clear = vi.fn()
  const query = vi.fn()
  instance = mount(TableToolbar, {
    target,
    props: {
      filterSummary: content,
      resultCount: 11,
      selectedCount: 2,
      onclearselection: clear,
      batchActions: content,
      onsearch: query,
    },
  })
  flushSync()
  expect(target.textContent).toContain('11')
  expect(target.textContent).toContain('已选 2')
  expect(target.textContent?.match(/Demo/g)).toHaveLength(2)
  click('button[aria-label="清空选择"]')
  expect(clear).toHaveBeenCalledOnce()
  expect(query).not.toHaveBeenCalled()
})

it('步骤条分开标识正在运行与查阅的步骤，禁用项不可激活', () => {
  const change = vi.fn()
  instance = mount(Steps, {
    target,
    props: {
      items: [
        { title: 'A', status: 'failed' },
        { title: 'B' },
        { title: 'C', disabled: true },
      ],
      current: 1,
      selected: 0,
      clickable: true,
      onchange: change,
    },
  })
  flushSync()
  expect(node('[aria-current=step]').textContent).toContain('B')
  expect(node('[aria-pressed=true]').textContent).toContain('失败')
  click('button:disabled')
  expect(change).not.toHaveBeenCalled()
})

it('多选摘要折叠后能清空，支持指标卡操作和菜单辅助文案', async () => {
  const change = vi.fn()
  instance = mount(Combobox, {
    target,
    props: {
      options: data.map(({ id }) => ({
        value: String(id),
        label: `Row${id}`,
      })),
      value: ['1', '2', '3'],
      multiple: true,
      maxVisibleTags: 1,
      onchange: change,
    },
  })
  flushSync()
  expect(target.textContent).toContain('+2')
  expect(target.textContent).not.toContain('Row2')
  click('button[aria-label="清空选择"]')
  expect(change).toHaveBeenCalledWith([])
  await unmount(instance)
  instance = mount(MetricCard, {
    target,
    props: { title: 'Count', value: 0, actions: content },
  })
  flushSync()
  expect(target.textContent).toContain('Demo')
  await unmount(instance)
  instance = mount(Dropdown, {
    target,
    props: {
      trigger: 'manual',
      items: [
        { key: 'items', label: 'Rows', suffix: '12' },
      ],
    },
  })
  flushSync()
  expect(target.textContent).toContain('12')
})

it('轻浮层支持原生按钮、可命名面板和末端对齐', async () => {
  instance = mount(Popover, {
    target,
    props: {
      nativeTrigger: true,
      align: 'end',
      panelClass: 'compact',
      ariaLabel: 'Versions',
      triggerContent: content,
      children: content,
    },
  })
  flushSync()
  click('button[aria-expanded=false]')
  await tick()
  expect(node('[role=dialog][aria-label=Versions]').classList.contains('compact')).toBe(true)
})

it('目录节点支持图标类名和片段，点击内容图标只选中，不展开目录', () => {
  const select = vi.fn()
  instance = mount(TreeView, {
    target,
    props: {
      nodes: [
        {
          id: 'project',
          label: 'Project',
          icon: 'project-icon',
          children: [
            {
              id: 'draft',
              label: 'Draft',
              description: 'New',
              icon: content,
            },
          ],
        },
      ],
      onselect: select,
    },
  })
  flushSync()
  expect(node('.project-icon').closest('[aria-hidden=true]')).toBeTruthy()
  click('.project-icon')
  expect(select).toHaveBeenCalledWith('project')
  expect(node('[role=treeitem]').getAttribute('aria-expanded')).toBe('false')
  click('[data-tree-toggle]')
  const child = node('[aria-level="2"]')
  expect(child.querySelector('[data-tree-icon]')?.textContent).toBe('Demo')
  expect(child.textContent).toContain('Draft')
  expect(child.textContent).toContain('New')
  expect(select).toHaveBeenCalledOnce()
})

it('目录查找保留祖先，展开和选中独立，方向键进入子级', async () => {
  const select = vi.fn()
  instance = mount(TreeView, {
    target,
    props: {
      'data-testid': 'review-tree',
      'nodes': [
        {
          id: 'a',
          label: 'Root',
          children: [
            { id: 'b', label: 'Leaf' },
          ],
        },
        { id: 'z', label: 'Other' },
      ],
      'searchable': true,
      'onselect': select,
    },
  })
  flushSync()
  expect(node('[data-testid="review-tree"]')).toBe(target.firstElementChild)
  const arrow = () => flushSync(() => node('[role=treeitem]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  arrow()
  arrow()
  await tick()
  expect(document.activeElement?.textContent).toContain('Leaf')
  expect(select).not.toHaveBeenCalled()
  const filter = node<HTMLInputElement>('input[type=search]')
  filter.value = 'Leaf'
  flushSync(() => filter.dispatchEvent(new Event('input', { bubbles: true })))
  expect(target.textContent).toContain('Root')
  expect(target.textContent).not.toContain('Other')
  click('[data-tree-toggle]')
  expect(target.textContent).not.toContain('Leaf')
  expect(select).not.toHaveBeenCalled()
  filter.value = ''
  flushSync(() => filter.dispatchEvent(new Event('input', { bubbles: true })))
  expect(target.textContent).toContain('Leaf')
  click('[role=treeitem]')
  expect(select).toHaveBeenCalledWith('a')
})

it('日志过滤保留条目来源和纯文本，跳到最近错误可恢复筛选', async () => {
  instance = mount(LogViewer, {
    target,
    props: {
      'data-count': 0,
      'entries': [
        { id: '1', level: 'info', message: '<b>safe</b>' },
        {
          id: '2',
          level: 'error',
          message: 'Failed',
          source: 'worker',
        },
      ],
    },
  })
  flushSync()
  expect(target.firstElementChild?.getAttribute('data-count')).toBe('0')
  expect(target.textContent).toContain('<b>safe</b>')
  const filter = node<HTMLInputElement>('input[type=search]')
  filter.value = 'absent'
  flushSync(() => filter.dispatchEvent(new Event('input', { bubbles: true })))
  expect(target.textContent).not.toContain('Failed')
  click('button[aria-label="定位最近错误"]')
  await tick()
  expect(document.activeElement?.textContent).toContain('Failed')
  expect(target.textContent).toContain('worker')
})

it('主从视图清空当前项后卸载旧详情，列表保持挂载', () => {
  const active = fromStore(writable(true))
  instance = mount(MasterDetail, {
    target,
    props: {
      get 'data-active'() { return active.current },
      get 'active'() { return active.current },
      'list': content,
      'detail': content,
    },
  })
  flushSync()
  expect(target.firstElementChild?.getAttribute('data-active')).toBe('true')
  const list = node('[data-master-list]')
  expect(target.textContent?.match(/Demo/g)).toHaveLength(2)
  flushSync(() => {
    active.current = false
  })
  expect(target.firstElementChild?.getAttribute('data-active')).toBe('false')
  expect(node('[data-master-list]')).toBe(list)
  expect(target.textContent?.match(/Demo/g)).toHaveLength(1)
})

it('暂停跟随后追加日志保留阅读位置，继续时定位到最新记录', () => {
  const row = (id: string) => ({ id, message: id, level: 'info' as const })
  const source = fromStore(writable([
    row('1'),
  ]))
  instance = mount(LogViewer, {
    target,
    props: {
      get entries() { return source.current },
    },
  })
  flushSync()
  const view = node('[role=region]')
  Object.defineProperty(view, 'scrollHeight', {
    get: () => source.current.length * 100,
  })
  flushSync(() => {
    source.current = [
      ...source.current,
      row('2'),
    ]
  })
  expect(view.scrollTop).toBe(200)
  view.scrollTop = 50
  flushSync(() => view.dispatchEvent(new Event('scroll')))
  flushSync(() => {
    source.current = [
      ...source.current,
      row('3'),
    ]
  })
  expect(view.scrollTop).toBe(50)
  click('[aria-pressed=false]')
  expect(view.scrollTop).toBe(300)
})

it('多选自定义摘要接收完整选项，清空后隐藏', () => {
  const options = [
    { value: 'a', label: 'A' },
    { value: 'b', label: 'B' },
  ]
  const summary = createRawSnippet<[typeof options]>(get => ({
    render: () => `<strong>${get().map(option => option.label).join(' / ')}</strong>`,
  }))
  instance = mount(Combobox, {
    target,
    props: {
      options,
      value: ['a', 'b'],
      multiple: true,
      maxVisibleTags: 1,
      summary,
    },
  })
  flushSync()
  expect(node('strong').textContent).toBe('A / B')
  click('button[aria-label="清空选择"]')
  expect(target.querySelector('strong')).toBeNull()
})
