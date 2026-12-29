// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import TableToolbar from '../src/lib/components/compounds/TableToolbar.svelte'
import { CrudPage, ui } from '../src/lib/components/scenes/crud/index.js'

const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value() {
      this.open = false
    },
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
})

afterEach(() => {
  if (closeDescriptor)
    Object.defineProperty(HTMLDialogElement.prototype, 'close', closeDescriptor)
  else
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function input(element: HTMLInputElement, value: string) {
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
}

it('通用工具栏常驻查询和重置，展开筛选后一次提交，不自动查询', async () => {
  vi.useFakeTimers()
  const target = document.body.appendChild(document.createElement('div'))
  const onsearch = vi.fn()
  const component = mount(TableToolbar, {
    target,
    props: {
      onsearch,
      filterFields: [
        { id: 'appId', label: 'Application', type: 'text' },
      ],
    },
  })
  try {
    flushSync()
    const form = target.querySelector('form')!
    expect(form).not.toBeNull()
    expect([
      ...target.querySelectorAll('button'),
    ].some(button => button.textContent?.includes('重置'))).toBe(true)
    input(target.querySelector('input')!, 'needle')
    target.querySelector<HTMLButtonElement>('[aria-controls]')!.click()
    flushSync()
    input(target.querySelector<HTMLInputElement>('[placeholder="Application"]')!, 'web')
    vi.advanceTimersByTime(500)
    expect(onsearch).not.toHaveBeenCalled()
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(onsearch).toHaveBeenCalledExactlyOnceWith('needle')
    expect(target.querySelector('[role="dialog"]')).toBeNull()
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('cRUD 默认复用卡片内查询栏，服务端排序与翻页只使用已提交条件', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const navigate = vi.fn()
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      {
        id: 'name',
        label: 'Name',
        type: 'text',
        inList: true,
        filterable: true,
      },
    ],
    api: {
      list: async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      }),
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      sortableColumns: [
        { key: 'name', label: 'Name' },
      ],
      data: {
        items: [],
        total: 60,
        page: 2,
        pageSize: 20,
        filters: { search: 'applied' },
      },
      nav: { pathname: '/records', navigate },
    },
  })
  try {
    flushSync()
    const form = target.querySelector('form')!
    expect(form).not.toBeNull()
    expect(form.closest('.card')).toBeNull()
    expect(form.closest('.hai-crud-list')?.querySelector('table')).toBe(target.querySelector('table'))
    input(target.querySelector('input')!, 'draft')
    target.querySelector<HTMLButtonElement>('[aria-label="下一页"]')!.click()
    flushSync()
    expect(navigate).toHaveBeenLastCalledWith(expect.stringContaining('search=applied'))
    target.querySelector('th button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    flushSync()
    expect(navigate).toHaveBeenLastCalledWith(expect.stringContaining('search=applied'))
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(navigate).toHaveBeenLastCalledWith(expect.stringContaining('search=draft'))
  }
  finally {
    localStorage.removeItem('hai-ui:table:crud:records')
    await unmount(component)
    target.remove()
  }
})

it('cRUD 分页选择 20 条时，客户端控制器提交并显示 20 条', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const list = vi.fn(async (params: Record<string, unknown>) => ({
    items: [],
    total: 60,
    page: Number(params.page),
    pageSize: Number(params.pageSize),
  }))
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      { id: 'name', label: 'Name', inList: true },
    ],
    api: { list },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false, autoLoad: false })
  await controller.load()
  expect(controller.data.pageSize).toBe(10)
  const component = mount(CrudPage, {
    target,
    props: { crud, data: controller.data, nav: controller.nav },
  })
  try {
    flushSync()
    const sizeControl = target.querySelector<HTMLInputElement>('[role="combobox"][id$="-size"]')!
    flushSync(() => sizeControl.focus())
    const option = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find(item => item.textContent?.trim() === '20')!
    flushSync(() => option.click())
    await vi.waitFor(() => expect(controller.data.pageSize).toBe(20))
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 20 }), expect.anything())
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('表格按 CRUD 资源恢复服务端排序，查询重置只清除排序，显式条件优先并支持关闭记忆', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const navigate = vi.fn()
  const crud = ui.defineCrud({
    name: 'members',
    label: 'Members',
    searchable: true,
    fields: [
      { id: 'name', label: 'Name', inList: true },
      { id: 'role', label: 'Role', inList: true },
    ],
    api: {
      list: async () => ({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      }),
    },
  })
  const storageKey = 'hai-ui:table:crud:members'
  const saved = JSON.stringify({
    hidden: ['role'],
    sort: { key: 'name', dir: 'asc' },
  })
  localStorage.setItem(storageKey, saved)
  localStorage.setItem('hai-ui:table:custom', saved)
  function visit(tablePreferencesKey?: string, sortBy?: string) {
    const component = mount(CrudPage, {
      target,
      props: {
        crud,
        tablePreferencesKey,
        sortableColumns: [
          { key: 'name', label: 'Name' },
        ],
        data: {
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          filters: { search: 'Ada', sortBy, sortDirection: 'desc' },
        },
        nav: { pathname: '/members', navigate },
      },
    })
    flushSync()
    return component
  }
  let current = visit(undefined, 'name')
  try {
    expect(navigate).not.toHaveBeenCalled()
    expect(target.querySelector('th')?.getAttribute('aria-sort')).toBe('descending')
    await unmount(current)
    current = visit()
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining('search=Ada'))
    expect(navigate).toHaveBeenCalledWith(expect.stringContaining('sortBy=name&sortDirection=asc'))
    expect(target.querySelectorAll('th')).toHaveLength(2)
    const reset = [
      ...target.querySelectorAll('form button'),
    ].find(button => button.textContent?.includes('重置'))!
    flushSync(() => reset.click())
    expect(navigate).toHaveBeenLastCalledWith('/members')
    await unmount(current)
    navigate.mockClear()
    current = visit()
    expect(navigate).not.toHaveBeenCalled()
    expect(target.querySelectorAll('th')).toHaveLength(2)
    await unmount(current)
    current = visit('')
    expect(target.querySelector('[aria-label="列设置"]')).toBeNull()
    expect(target.querySelectorAll('th')).toHaveLength(3)
    await unmount(current)
    current = visit('custom')
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(target.querySelectorAll('th')).toHaveLength(2)
  }
  finally {
    await unmount(current)
    localStorage.removeItem(storageKey)
    localStorage.removeItem('hai-ui:table:custom')
    target.remove()
  }
})

it('cRUD 本页全选保留其他页键，清空选择不发查询', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const navigate = vi.fn()
  const onselectionchange = vi.fn()
  const data = {
    items: [
      { id: 'u1', name: 'Ada' },
      { id: 'u2', name: 'Lin' },
    ],
    total: 3,
    page: 1,
    pageSize: 2,
  }
  const crud = ui.defineCrud({
    name: 'members',
    label: 'Members',
    fields: [
      { id: 'name', label: 'Name', inList: true },
    ],
    api: {
      list: async () => data,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      nav: { pathname: '/members', navigate },
      selection: 'multiple',
      selectedKeys: ['u3'],
      onselectionchange,
      isRowSelectable: row => row.id !== 'u2',
      showResultCount: true,
    },
  })
  try {
    flushSync()
    flushSync(() => target.querySelector<HTMLInputElement>('thead input')!.click())
    expect(onselectionchange).toHaveBeenLastCalledWith(['u3', 'u1'])
    expect(target.textContent).toContain('已选 2 项')
    flushSync(() => target.querySelector<HTMLButtonElement>('[aria-label="清空选择"]')!.click())
    expect(onselectionchange).toHaveBeenLastCalledWith([])
    expect(target.querySelector<HTMLInputElement>('tbody input')!.checked).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('可搜索多选按重复键提交，保留 0、false 和包含逗号的选项，关闭操作不占位', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const navigate = vi.fn()
  const values = [0, false, 'x,y']
  const data = {
    items: [
      { id: 'u1', status: 0 },
    ],
    page: 2,
    total: 32,
    pageSize: 10,
    filters: { status: values },
  }
  const crud = ui.defineCrud({
    name: 'results',
    label: 'Results',
    fields: [
      {
        id: 'status',
        label: 'Status',
        type: 'select',
        filterable: true,
        filterMultiple: true,
        options: values.map(value => ({
          label: String(value),
          value,
        })),
      },
    ],
    api: {
      list: async () => data,
      create: async () => data.items[0]!,
      update: async () => data.items[0]!,
      remove: async () => {},
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      nav: { pathname: '/results', navigate },
      title: false,
      showCreate: false,
      showEdit: false,
      showDelete: false,
      rowClickDetail: false,
      filtersExpanded: true,
    },
  })
  const params = () => new URL(navigate.mock.calls.at(-1)![0], 'https://example.org').searchParams
  try {
    flushSync()
    expect(target.querySelector('h1, .action-cell, [aria-label="操作"]')).toBeNull()
    expect(target.textContent).not.toContain('新建')
    expect(target.querySelector('.hai-filter-bar__panel[hidden]')).toBeNull()
    expect(target.querySelector('[role="combobox"]')).not.toBeNull()
    target.querySelector<HTMLButtonElement>('[aria-label="下一页"]')!.click()
    expect(params().get('page')).toBe('3')
    expect(params().getAll('status')).toEqual(values.map(String))
    target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    expect(params().has('page')).toBe(false)
    expect(params().getAll('status')).toEqual(values.map(String))
    Array.from(target.querySelectorAll('form button')).find(button => button.textContent?.includes('重置'))!.click()
    flushSync()
    expect(params().getAll('status')).toEqual([])
    expect(target.querySelector('.selection-text')).toBeNull()
  }
  finally {
    localStorage.removeItem('hai-ui:table:crud:results')
    await unmount(component)
    target.remove()
  }
})

it('快捷筛选只改已提交的单个字段，保留重复参数、排序和每页条数并返回第一页', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const navigate = vi.fn()
  const data = {
    items: [
      { id: '1', status: 'active' },
    ],
    page: 2,
    pageSize: 10,
    total: 18,
    filters: {
      search: 'known',
      status: 'active',
      role: ['a', 'b'],
      sortBy: 'name',
      sortDirection: 'asc',
    },
  }
  const crud = ui.defineCrud({
    name: 'directory',
    label: 'People',
    fields: [
      { id: 'name', label: 'Name', type: 'text' },
    ],
    api: {
      list: async () => data,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      nav: { pathname: '/people', navigate },
      quickFilter: {
        key: 'status',
        label: 'State',
        options: [
          { value: '', label: 'All' },
          { value: 'active', label: 'Active' },
          { value: 'closed', label: 'Closed' },
        ],
      },
    },
  })
  try {
    flushSync()
    const filter = target.querySelector('[role="group"][aria-label="State"]')
    expect(filter?.querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe('Active')
    input(target.querySelector('input[type="search"]')!, 'draft')
    const buttons = filter!.querySelectorAll('button')
    buttons[2]!.click()
    expect(navigate).toHaveBeenCalledTimes(1)
    const url = new URL(navigate.mock.calls[0]![0], 'https://example.org')
    expect(url.pathname).toBe('/people')
    expect(url.searchParams.getAll('role')).toEqual(['a', 'b'])
    expect(Object.fromEntries(url.searchParams)).toEqual({
      search: 'known',
      role: 'b',
      status: 'closed',
      sortBy: 'name',
      sortDirection: 'asc',
      pageSize: '10',
    })
    buttons[0]!.click()
    expect(navigate.mock.calls[1]![0]).not.toContain('status=')
  }
  finally {
    await unmount(component)
    target.remove()
  }
})
