import { CrudEditPanel, CrudPage, ui } from '@h-ai/ui'
// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { uiM } from '../src/lib/messages.js'

const dialogMethods = new Map(['close', 'showModal'].map(name => [
  name,
  Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name),
]))
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true
    },
  })
})
afterEach(() => {
  ui.toast.clear()
  vi.unstubAllGlobals()
  for (const [name, descriptor] of dialogMethods) {
    if (descriptor)
      Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else
      Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})

it.each(['create', 'edit'] as const)('表单 %s 只提交声明的可写字段，保留空值与日期范围且不修改原始记录', async (mode) => {
  const target = document.body.appendChild(document.createElement('div'))
  const formData = {
    id: 'record',
    name: 'Updated',
    active: false,
    count: 0,
    note: null,
    period: '',
    from: '2026-10-01',
    until: '2026-10-30',
    avatar: '/avatar.png',
    roleNames: ['System administrator'],
    created_at: 1,
  }
  const original = structuredClone(formData)
  const onsubmit = vi.fn(async () => {})
  const component = mount(CrudEditPanel, {
    target,
    props: {
      open: true,
      mode,
      formData,
      onsubmit,
      fields: [
        {
          id: 'id',
          label: 'ID',
          type: 'text',
          readonly: true,
        },
        { id: 'name', label: 'Name', type: 'text' },
        { id: 'active', label: 'Active', type: 'boolean' },
        { id: 'count', label: 'Count', type: 'number' },
        { id: 'note', label: 'Note', type: 'text' },
        { id: 'password', label: 'Password', type: 'password' },
        {
          id: 'period',
          label: 'Period',
          type: 'date-range',
          startKey: 'from',
          endKey: 'until',
        },
      ],
    },
  })
  try {
    flushSync()
    const form = document.querySelector('form')!
    expect(form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))).toBe(false)
    await vi.waitFor(() => expect(onsubmit).toHaveBeenCalledOnce())
    expect(onsubmit).toHaveBeenCalledWith({
      ...(mode === 'create'
        ? { id: 'record' }
        : {}),
      name: 'Updated',
      active: false,
      count: 0,
      note: null,
      period: '',
      from: '2026-10-01',
      until: '2026-10-30',
    })
    expect(formData).toEqual(original)
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('编辑只检查改动字段的格式，仍检查其他字段的联动规则', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const item = { id: 'record', username: 'first@example.org', name: 'Before' }
  const data = {
    items: [item],
    total: 1,
    page: 1,
    pageSize: 20,
  }
  const update = vi.fn(async () => item)
  const crud = ui.defineCrud({
    name: 'members',
    label: 'Members',
    fields: [
      {
        id: 'username',
        label: 'Username',
        validation: { required: true, pattern: '\\w{3,20}' },
      },
      { id: 'name', label: 'Name' },
      {
        id: 'expiry',
        label: 'Expiry',
        validation: {
          validate: (value, fields) => fields.name === 'Temporary' && !value
            ? 'Missing expiry'
            : undefined,
        },
      },
    ],
    api: {
      list: async () => data,
      update,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      permissions: { update: true },
      nav: {
        navigate: vi.fn(),
      },
    },
  })
  try {
    flushSync()
    target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('crud_edit')}"]`)!.click()
    flushSync()
    const username = document.querySelector<HTMLInputElement>('input[name=username]')!
    const name = document.querySelector<HTMLInputElement>('input[name=name]')!
    const submit = (login: string, display: string) => {
      username.value = login
      username.dispatchEvent(new Event('input', { bubbles: true }))
      name.value = display
      name.dispatchEvent(new Event('input', { bubbles: true }))
      flushSync()
      name.form!.requestSubmit()
      flushSync()
    }
    submit('x', 'After')
    expect(username.getAttribute('aria-invalid')).toBe('true')
    submit(item.username, 'Temporary')
    expect(name.form!.querySelector('input[name=expiry]')?.getAttribute('aria-invalid')).toBe('true')
    expect(update).not.toHaveBeenCalled()
    submit(item.username, 'After')
    await vi.waitFor(() => expect(update).toHaveBeenCalledExactlyOnceWith(item.id, { name: 'After' }))
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it.each([true, false])('编辑按打开时的快照判断，只提交变化项，无变化跳过更新，清空邮箱 %s', async (clearEmail) => {
  const target = document.body.appendChild(document.createElement('div'))
  const item = {
    id: 'record',
    name: 'Before',
    email: 'old@example.com',
    roles: ['a', 'b'],
    expires: '2099-02-21T10:30:42.555Z',
  }
  const data = {
    items: [item],
    total: 1,
    page: 1,
    pageSize: 20,
  }
  const update = vi.fn(async () => item)
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      { id: 'name', label: 'Name' },
      { id: 'email', type: 'email', label: 'Email' },
      { id: 'expires', type: 'datetime', label: 'Expiry' },
      {
        id: 'roles',
        type: 'multi-select',
        label: 'Roles',
        options: [
          { label: 'A', value: 'a' },
          { label: 'B', value: 'b' },
        ],
      },
    ],
    api: {
      list: async () => data,
      update,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      permissions: { create: false, update: true, delete: false },
      nav: {
        navigate: vi.fn(),
        refresh: vi.fn(),
      },
    },
  })
  try {
    flushSync()
    target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('crud_edit')}"]`)!.click()
    flushSync()
    const name = document.querySelector<HTMLInputElement>('input[name="name"]')!
    const drawer = name.closest('[role="dialog"]')!
    expect(drawer.getAttribute('aria-modal')).toBe('true')
    const email = document.querySelector<HTMLInputElement>('input[name="email"]')!
    const expires = document.querySelector<HTMLInputElement>('input[name="expires"]')!
    const original = expires.value
    const change = (input: HTMLInputElement, value: string) => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
      flushSync()
    }
    change(name, 'Draft')
    change(name, 'Before')
    change(expires, '2099-01-01T13:00')
    change(expires, original)
    const first = name.form!.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    first.click()
    flushSync()
    first.click()
    flushSync()
    // 列表更新不应改变当前草稿的比较基准。
    item.name = 'Changed elsewhere'
    if (clearEmail)
      change(email, '')
    name.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    if (!clearEmail) {
      flushSync()
      await vi.waitFor(() => expect(drawer.hasAttribute('aria-modal')).toBe(false))
      expect(update).not.toHaveBeenCalled()
      return
    }
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce())
    expect(update).toHaveBeenCalledWith('record', { email: '' })
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('cRUD 删除失败没有回调时仍 Toast 提示，保留确认框以重试并显示成功结果', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const remove = vi.fn().mockRejectedValueOnce(new Error('Private SQL details (traceId: 0123456789abcdef0123456789abcdef)')).mockResolvedValueOnce(undefined)
  const item = { id: 'record', name: 'Original record' }
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      { id: 'name', label: 'Name' },
    ],
    api: {
      list: async () => ({
        items: [item],
        total: 1,
        page: 1,
        pageSize: 20,
      }),
      remove,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data: {
        items: [item],
        total: 1,
        page: 1,
        pageSize: 20,
      },
      permissions: { create: false, update: false, delete: true },
      nav: {
        navigate: vi.fn(),
        refresh: vi.fn(),
      },
    },
  })
  try {
    flushSync()
    target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('crud_delete')}"]`)!.click()
    flushSync()
    const confirm = [
      ...document.querySelectorAll<HTMLButtonElement>('dialog button'),
    ].find(button => button.textContent?.trim() === uiM('crud_delete'))!
    confirm.click()
    await vi.waitFor(() => expect(ui.toast.items.at(-1)).toMatchObject({
      message: uiM('crud_delete_failed'),
      traceId: '0123456789abcdef0123456789abcdef',
    }))
    expect(remove).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).not.toContain('Private SQL')
    expect(confirm.closest('dialog')?.open).toBe(true)
    expect(confirm.disabled).toBe(false)
    ui.toast.clear()
    confirm.click()
    await vi.waitFor(() => expect(ui.toast.items.at(-1)?.message).toBe(uiM('crud_delete_success')))
    expect(remove).toHaveBeenCalledTimes(2)
  }
  finally {
    await unmount(component)
    target.remove()
  }
})

it('取消等待检查的删除后，旧检查结果无法删除新记录', async () => {
  const target = document.body.appendChild(document.createElement('div'))
  const firstCheck = Promise.withResolvers<boolean>()
  const onbeforedelete = vi.fn()
    .mockImplementationOnce(() => firstCheck.promise)
    .mockResolvedValue(true)
  const remove = vi.fn(async () => {})
  const items = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ]
  const data = {
    items,
    total: 2,
    page: 1,
    pageSize: 10,
  }
  const crud = ui.defineCrud({
    name: 'records',
    label: 'Records',
    fields: [
      { id: 'name', label: 'Name' },
    ],
    api: {
      list: async () => data,
      remove,
    },
  })
  const component = mount(CrudPage, {
    target,
    props: {
      crud,
      data,
      permissions: { create: false, update: false, delete: true },
      nav: {
        pathname: '/records',
        navigate: vi.fn(),
        refresh: vi.fn(),
      },
      onbeforedelete,
    },
  })
  try {
    flushSync()
    const triggers = target.querySelectorAll<HTMLButtonElement>(`[aria-label="${uiM('crud_delete')}"]`)
    const dialogButton = (label: string) => [
      ...document.querySelectorAll<HTMLButtonElement>('dialog[open] button'),
    ].find(button => button.textContent?.trim() === label)!

    flushSync(() => triggers[0].click())
    flushSync(() => dialogButton(uiM('crud_delete')).click())
    expect(onbeforedelete).toHaveBeenCalledOnce()
    flushSync(() => dialogButton(uiM('crud_cancel')).click())
    flushSync(() => triggers[1].click())
    firstCheck.resolve(true)
    await firstCheck.promise
    await Promise.resolve()
    flushSync()

    expect(remove).not.toHaveBeenCalled()
    flushSync(() => dialogButton(uiM('crud_delete')).click())
    await vi.waitFor(() => expect(remove).toHaveBeenCalledExactlyOnceWith('b'))
    expect(onbeforedelete).toHaveBeenNthCalledWith(2, items[1])
  }
  finally {
    firstCheck.resolve(false)
    await unmount(component)
    target.remove()
  }
})
