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

it('主行展开与选择独立，排序后明细跟随主键，禁用行没有展开按钮', () => {
  const expanded = vi.fn()
  const row = vi.fn()
  const rowDetail = createRawSnippet<[typeof data[number]]>(item => ({
    render: () => `<p>${item().id}</p>`,
  }))
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      data,
      columns,
      keyField: 'id',
      rowDetail,
      selection: 'multiple',
      isRowExpandable: item => item.id !== 2,
      onexpandedchange: expanded,
      onrowclick: row,
    },
  })
  flushSync()
  expect(target.querySelectorAll('button[aria-expanded]')).toHaveLength(2)
  click('button[aria-label="展开 1 的明细"]')
  expect(expanded).toHaveBeenCalledWith([1])
  expect(node<HTMLTableCellElement>('.detail-row td').colSpan).toBe(3)
  expect(node('.detail-panel').textContent).toBe('1')
  expect(row).not.toHaveBeenCalled()
  expect(node<HTMLInputElement>('tbody input').checked).toBe(false)
  click('button[aria-label="展开 3 的明细"]')
  expect(expanded).toHaveBeenLastCalledWith([1, 3])
  expect(node('.striped td:last-child').textContent?.trim()).toBe('2')
  click('th[aria-sort] button')
  click('th[aria-sort] button')
  expect(node('.detail-panel').textContent).toBe('3')
  click('button[aria-label="收起 1 的明细"]')
  expect(expanded).toHaveBeenLastCalledWith([3])
})

it('按需显示跨页选择提示，去重、跳过禁选键并保留筛选结果以外的选择', () => {
  const changed = vi.fn()
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      data,
      columns,
      keyField: 'id',
      selection: 'multiple',
      selectedKeys: [8],
      allSelectableKeys: [1, 2, 3, 4, 4, '4'],
      isRowSelectable: item => item.id !== 2,
      onselectionchange: changed,
    },
  })
  flushSync()
  click('thead input')
  expect(changed).toHaveBeenLastCalledWith([8, 1, 3])
  expect(node('[role=status]').textContent).toContain('已选本页 2 条')
  expect(node('.selection-summary button').textContent).toContain('选择全部 4 条')
  click('.selection-summary button')
  expect(changed).toHaveBeenLastCalledWith([8, 1, 3, 4, '4'])
  expect(node('[role=status]').textContent).toContain('已选全部 4 条')
  click('.selection-summary button')
  expect(changed).toHaveBeenLastCalledWith([8, 4, '4'])
  click('.clear-scope')
  expect(target.querySelector('.selection-summary')).toBeNull()
  expect(changed).toHaveBeenLastCalledWith([8])
})

it('跨页选择缺少当前结果键时提示且禁用整页操作', () => {
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      data,
      columns,
      keyField: 'id',
      selection: 'multiple',
      selectionScope: 'all',
    },
  })
  flushSync()
  expect(node<HTMLInputElement>('thead input').disabled).toBe(true)
  expect(node('[role=status]').textContent).toContain('无法跨页全选')
})

it('跨页统计按筛选条件重查，结束旧请求，忽略迟到响应且不随翻页重复请求', async () => {
  const key = writable('a')
  const page = writable(data)
  const filter = fromStore(key)
  const rows = fromStore(page)
  const pending: { signal: AbortSignal, resolve: (sum: number) => void }[] = []
  const loadAggregates = vi.fn(({ signal }: { signal: AbortSignal }) =>
    new Promise<{ id: { sum: number } }>((resolve) => {
      pending.push({
        signal,
        resolve: sum => resolve({
          id: { sum },
        }),
      })
    }))
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      get data() { return rows.current },
      columns: [
        {
          key: 'id',
          label: 'ID',
          aggregate: ['sum', 'sum'],
        },
      ],
      keyField: 'id',
      selectionScope: 'all',
      get aggregateKey() { return filter.current },
      loadAggregates,
    },
  })
  flushSync()
  expect(loadAggregates).toHaveBeenCalledWith({
    columns: [
      {
        key: 'id',
        methods: ['sum'],
      },
    ],
    signal: pending[0]!.signal,
  })
  expect(node('tfoot').getAttribute('aria-busy')).toBe('true')
  expect(node('tfoot strong').textContent).toBe('—')
  flushSync(() => key.set('b'))
  expect(pending[0]!.signal.aborted).toBe(true)
  pending[1]!.resolve(84)
  await tick()
  pending[0]!.resolve(42)
  await tick()
  flushSync(() => page.set([
    { id: 5 },
  ]))
  expect(node('tfoot strong').textContent).toBe('84')
  expect(loadAggregates).toHaveBeenCalledTimes(2)
  await unmount(instance!)
  instance = undefined
  expect(pending[1]!.signal.aborted).toBe(true)
})

it('统计失败后可重试，零值、缺失值及未接入统计不回退到本页', async () => {
  const loadAggregates = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({
    id: { sum: 0, avg: null },
  })
  const Table = DataTable<typeof data[number]>
  const props = {
    data,
    keyField: 'id' as const,
    columns: [
      {
        key: 'id',
        label: 'ID',
        aggregate: ['sum', 'avg'] as const,
      },
    ],
    selectionScope: 'all' as const,
  }
  instance = mount(Table, {
    target,
    props: { ...props, loadAggregates },
  })
  flushSync()
  await tick()
  await vi.waitFor(() => expect(target.querySelector('.summary-state button')).toBeTruthy())
  click('.summary-state button')
  await vi.waitFor(() => expect(node('tfoot strong').textContent).toBe('0'))
  expect(Array.from(target.querySelectorAll('tfoot strong'), entry => entry.textContent)).toEqual(['0', '—'])
  await unmount(instance)
  instance = mount(Table, { target, props })
  flushSync()
  expect(node('tfoot strong').textContent).toBe('—')
  expect(node('tfoot').textContent).toContain('未接入全部统计')
})

it('切回本页会取消跨页请求，并在迟到响应抵达时保留本页统计', async () => {
  let finish: ((sum: number) => void) | undefined
  const loadAggregates = vi.fn(({ signal }: { signal: AbortSignal }) =>
    new Promise<{ id: { sum: number } }>((resolve) => {
      finish = sum => resolve({
        id: { sum },
      })
      expect(signal.aborted).toBe(false)
    }))
  instance = mount(DataTable<typeof data[number]>, {
    target,
    props: {
      data,
      columns: [
        { key: 'id', label: 'ID', aggregate: 'sum' },
      ],
      keyField: 'id',
      selection: 'multiple',
      allSelectableKeys: [1, 2, 3, 4],
      loadAggregates,
    },
  })
  flushSync()
  expect(loadAggregates).not.toHaveBeenCalled()
  click('thead input')
  click('.selection-summary button')
  expect(node('tfoot strong').textContent).toBe('—')
  click('.selection-summary button')
  expect(loadAggregates.mock.calls[0]![0].signal.aborted).toBe(true)
  finish?.(99)
  await tick()
  expect(node('tfoot strong').textContent).toBe('6')
})
