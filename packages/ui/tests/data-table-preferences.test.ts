// @vitest-environment jsdom
import type { ComponentProps } from 'svelte'
import { flushSync, mount, unmount } from 'svelte'
import { fromStore, writable } from 'svelte/store'
import { afterEach, expect, it, vi } from 'vitest'
import { DataTable, ui } from '../src/lib/index.js'

const data = [
  {
    id: 1,
    name: 'Beta',
    role: 'Manager',
    score: 20,
  },
  {
    id: 2,
    name: 'Alpha',
    role: 'Editor',
    score: 10,
  },
]
const columns = [
  { key: 'name', label: '姓名', sortable: true },
  { key: 'role', label: '角色' },
  { key: 'score', label: '分数', sortable: true },
]
const Table = DataTable<typeof data[number]>
const target = document.body
const storageKey = 'hai-ui:table:people'
let component: ReturnType<typeof Table> | undefined

async function show(props: Partial<ComponentProps<typeof Table>> = {}) {
  if (component)
    await unmount(component)
  component = mount(Table, {
    target,
    props: {
      keyField: 'id',
      data,
      columns,
      preferencesKey: 'people',
      ...props,
    },
  })
  flushSync()
}

afterEach(async () => {
  if (component)
    await unmount(component)
  component = undefined
  vi.unstubAllGlobals()
  localStorage.clear()
})

function click(selector: string) {
  const element = target.querySelector<HTMLElement>(selector)
  expect(element, selector).not.toBeNull()
  flushSync(() => element!.click())
}

function texts(selector: string) {
  return [
    ...target.querySelectorAll(selector),
  ].map(node => node.textContent?.trim())
}

const settings = 'button[aria-label="列设置"]'
const checkboxes = '[role="dialog"] input[type="checkbox"]'

it('首个服务端请求只恢复允许的排序，清除后保留手动列设置', async () => {
  await show()
  click('th:first-child button')
  click(settings)
  click('button[aria-label="上移分数"]')
  click('[role="dialog"] li:last-child input')
  expect(ui.readTableSort(' people ', ['name', 'score'])).toEqual({ key: 'name', dir: 'asc' })
  expect(ui.readTableSort('people', ['score'])).toBeUndefined()
  expect(ui.readTableSort('orders', ['name'])).toBeUndefined()
  expect(ui.clearTableSort(' people ')).toBe(true)
  expect(ui.readTableSort('people', ['name'])).toBeUndefined()
  await show()
  expect(texts('th')).toEqual(['姓名', '分数'])
  expect(target.querySelector('[aria-sort="ascending"]')).toBeNull()
  click(settings)
  expect(texts('[role="dialog"] li').map(text => text?.trim())).toEqual(['姓名', '分数', '角色'])
})

it('预读忽略损坏的偏好，存储不可用时清除安全失败', () => {
  localStorage.setItem(storageKey, '{')
  expect(ui.readTableSort('people', ['name'])).toBeUndefined()
  localStorage.setItem(storageKey, JSON.stringify({
    sort: { key: 'name', dir: 'bad' },
  }))
  expect(ui.readTableSort('people', ['name'])).toBeUndefined()
  expect(ui.clearTableSort('  ')).toBe(false)
  vi.stubGlobal('localStorage', undefined)
  expect(ui.readTableSort('people', ['name'])).toBeUndefined()
  expect(ui.clearTableSort('people')).toBe(false)
})

it('列设置为非模态浮层，隐藏末列后可从新表头按钮直接收起', async () => {
  await show()
  click(settings)
  const panel = target.querySelector('[role="dialog"]')
  expect(panel).not.toBeNull()
  expect(panel?.getAttribute('aria-modal')).not.toBe('true')
  expect(texts('[role="dialog"] button')).not.toContain('完成')
  click('[role="dialog"] li:last-child input')
  expect(texts('th')).toEqual(['姓名', '角色'])
  expect(target.querySelector('[role="dialog"]')).toBe(panel)
  expect(target.querySelector(settings)?.getAttribute('aria-expanded')).toBe('true')
  click(settings)
  expect(target.querySelector('[role="dialog"]')).toBeNull()
  expect(target.querySelector(settings)?.getAttribute('aria-expanded')).toBe('false')
})

it('同表重开恢复排序、列顺序和显隐，恢复默认列保留排序', async () => {
  await show()
  click('th:first-child button')
  click(settings)
  click('button[aria-label="上移分数"]')
  click('button[aria-label="上移分数"]')
  click('[role="dialog"] li:last-child input')
  expect(texts('th')).toEqual(['分数', '姓名'])
  expect(texts('tbody tr:first-child td')).toEqual(['10', 'Alpha'])
  expect(data[0].name).toBe('Beta')
  const saved = localStorage.getItem(storageKey)
  expect(saved).toBeTruthy()
  expect(saved).not.toMatch(/Alpha|Editor|姓名/)

  await show()
  expect(texts('th')).toEqual(['分数', '姓名'])
  expect(texts('tbody tr:first-child td')).toEqual(['10', 'Alpha'])
  expect(target.querySelector('th[aria-sort="ascending"]')?.textContent?.trim()).toBe('姓名')
  click(settings)
  click(checkboxes)
  expect(target.querySelectorAll<HTMLInputElement>(checkboxes)[1].disabled).toBe(true)
  const reset = [
    ...target.querySelectorAll('button'),
  ].find(button => button.textContent?.trim() === '恢复默认列')!
  flushSync(() => reset.click())
  await show()
  expect(texts('th')).toEqual(['姓名', '角色', '分数'])
  expect(texts('tbody tr:first-child td')).toEqual(['Alpha', 'Editor', '10'])
})

it('切换表格键时隔离偏好，无键时仍按原行为在内存中排序', async () => {
  const key = fromStore(writable('people'))
  component = mount(Table, {
    target,
    props: {
      data,
      columns,
      keyField: 'id',
      get preferencesKey() { return key.current },
    },
  })
  flushSync()
  click('th:first-child button')
  flushSync(() => {
    key.current = 'other'
  })
  expect(texts('tbody td:first-child')).toEqual(['Beta', 'Alpha'])
  flushSync(() => {
    key.current = 'people'
  })
  expect(texts('tbody td:first-child')).toEqual(['Alpha', 'Beta'])
  await show({ preferencesKey: undefined })
  expect(target.querySelector(settings)).toBeNull()
  click('th:first-child button')
  expect(texts('tbody td:first-child')).toEqual(['Alpha', 'Beta'])
  expect(localStorage.length).toBe(1)
})

it('服务端排序仅恢复一次，显式排序优先，且不重排当前行', async () => {
  const onsort = vi.fn()
  await show({ onsort })
  click('th:first-child button')
  expect(onsort).toHaveBeenCalledExactlyOnceWith('name', 'asc')
  onsort.mockClear()
  await show({ onsort, sortKey: 'score', sortDir: 'desc' })
  expect(onsort).not.toHaveBeenCalled()
  expect(target.querySelector('th[aria-sort="descending"]')?.textContent?.trim()).toBe('分数')
  await show({ onsort })
  expect(onsort).toHaveBeenCalledExactlyOnceWith('name', 'asc')
  expect(texts('tbody td:first-child')).toEqual(['Beta', 'Alpha'])
  click(settings)
  click(checkboxes)
  expect(onsort).toHaveBeenCalledTimes(1)
})

it('只恢复有效列和允许的排序，增删列后占位宽度与可见列一致', async () => {
  const onsort = vi.fn()
  localStorage.setItem(storageKey, JSON.stringify({
    order: ['score', 'removed', 'score', 'name'],
    hidden: ['removed', 'name'],
    sort: { key: 'role', dir: 'asc' },
  }))
  await show({ onsort, data: [] })
  expect(texts('th')).toEqual(['分数', '角色'])
  expect(target.querySelector('td')?.colSpan).toBe(2)
  expect(onsort).not.toHaveBeenCalled()
  await show({
    loading: true,
    columns: [columns[0]],
  })
  expect(texts('th')).toEqual(['姓名'])
  expect(target.querySelector('td')?.colSpan).toBe(1)
})

it('缓存损坏或读写被阻止时仍能在本次使用列设置和排序', async () => {
  localStorage.setItem(storageKey, '{')
  await show()
  expect(texts('th')).toEqual(['姓名', '角色', '分数'])
  vi.stubGlobal('localStorage', {
    getItem() { throw new DOMException('blocked') },
    setItem() { throw new DOMException('blocked') },
  })
  await show()
  click('th:first-child button')
  click(settings)
  click('button[aria-label="下移姓名"]')
  expect(texts('tbody tr:first-child td')).toEqual(['Editor', 'Alpha', '10'])
})

it('本页统计读取原值，隐藏和重排列时跟随字段，显式关闭斑马纹', async () => {
  await show({
    striped: false,
    columns: [
      { key: 'name', label: '姓名', aggregate: 'count' },
      {
        key: 'score',
        label: '分数',
        aggregate: ['sum', 'avg', 'min', 'max'],
        render: row => String(row.score * 10),
      },
    ],
  })
  expect(texts('tfoot strong')).toEqual(['2', '30', '15', '10', '20'])
  expect(texts('.striped')).toEqual([])
  click(settings)
  click('button[aria-label="上移分数"]')
  expect(texts('tfoot strong')).toEqual(['30', '15', '10', '20', '2'])
  click(checkboxes)
  expect(texts('tfoot strong')).toEqual(['2'])
})
