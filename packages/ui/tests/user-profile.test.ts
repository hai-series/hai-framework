// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte'
import { fromStore, writable } from 'svelte/store'
import { describe, expect, it, vi } from 'vitest'
import { UserProfile } from '../src/lib/components/scenes/iam/index.js'

describe('userProfile avatar policy', () => {
  it('历史用户名不阻塞局部保存，新输入仍须满足格式规则', async () => {
    const target = document.body.appendChild(document.createElement('div'))
    const onsubmit = vi.fn(() => true)
    const component = mount(UserProfile, {
      target,
      props: {
        user: { id: 'otp', username: 'before@example.org', displayName: 'Old' },
        editable: true,
        alwaysEditable: true,
        fields: ['username', 'displayName'],
        fieldConstraints: {
          username: { required: true, pattern: '\\w{3,20}' },
        },
        onsubmit,
      },
    })
    try {
      flushSync()
      const form = target.querySelector('form')!
      const name = form.querySelector<HTMLInputElement>('input[name=username]')!
      const display = form.querySelector<HTMLInputElement>('input[name=displayName]')!
      display.value = 'New'
      display.dispatchEvent(new Event('input', { bubbles: true }))
      name.value = 'x'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      flushSync()
      form.requestSubmit()
      expect(onsubmit).not.toHaveBeenCalled()
      name.value = 'before@example.org'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      flushSync()
      form.requestSubmit()
      expect(onsubmit).toHaveBeenCalledExactlyOnceWith({ displayName: 'New' })
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('头像刷新后首尾空白不能把旧显示名带回下一次提交', async () => {
    const target = document.body.appendChild(document.createElement('div'))
    const user = {
      id: 'member',
      username: 'member',
      displayName: 'Old',
      avatarUrl: '',
    }
    const source = writable(user)
    const current = fromStore(source)
    const onsubmit = vi.fn(() => true)
    const component = mount(UserProfile, {
      target,
      props: {
        get user() { return current.current },
        fields: ['username', 'displayName'],
        editable: true,
        alwaysEditable: true,
        onsubmit,
      },
    })
    try {
      flushSync()
      const form = target.querySelector('form')!
      for (const [field, value] of Object.entries({ username: 'updated', displayName: ' Old ' })) {
        const input = form.querySelector<HTMLInputElement>(`input[name=${field}]`)!
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      source.set({ ...user, avatarUrl: '/new.png', displayName: 'Latest' })
      flushSync()
      expect(form.querySelector<HTMLInputElement>('input[name=displayName]')?.value).toBe('Latest')
      form.requestSubmit()
      expect(onsubmit).toHaveBeenCalledExactlyOnceWith({ username: 'updated' })
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('刷新同一用户头像保留修改，并同步未修改的字段，切换账号清除草稿', async () => {
    const target = document.createElement('div')
    const original = {
      id: 'first',
      username: 'alice',
      displayName: 'Saved',
      phone: '123',
      avatarUrl: '',
    }
    const source = writable(original)
    const current = fromStore(source)
    const component = mount(UserProfile, {
      target,
      props: {
        get user() { return current.current },
        editable: true,
        alwaysEditable: true,
        fields: ['avatar', 'displayName', 'phone'],
      },
    })
    try {
      flushSync()
      const name = target.querySelector<HTMLInputElement>('input[name=displayName]')!
      name.value = 'Draft'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      source.set({ ...original, avatarUrl: '/new.png', phone: '456' })
      flushSync()
      expect(name.value).toBe('Draft')
      expect(target.querySelector<HTMLInputElement>('input[name=phone]')?.value).toBe('456')
      source.set({
        ...original,
        id: 'second',
        username: 'bob',
        displayName: 'Other',
      })
      flushSync()
      expect(name.value).toBe('Other')
    }
    finally {
      await unmount(component)
    }
  })

  it('保存被拒绝时保留编辑器与草稿，取消恢复服务端用户值', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(UserProfile, {
      target,
      props: {
        user: { username: 'original' },
        editable: true,
        fields: ['username'],
        onsubmit: () => false,
      },
    })
    try {
      flushSync()
      target.querySelector<HTMLButtonElement>('button')!.click()
      flushSync()
      const input = target.querySelector<HTMLInputElement>('input[name=username]')!
      input.value = 'unsaved'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      const submit = target.querySelector<HTMLButtonElement>('button[type=submit]')!
      target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      flushSync()
      await vi.waitFor(() => {
        flushSync()
        expect(submit.disabled).toBe(false)
      })
      expect(target.querySelector<HTMLInputElement>('input[name=username]')?.value).toBe('unsaved')
      target.querySelector<HTMLButtonElement>('button[type=button]')!.click()
      flushSync()
      expect(target.querySelector('input[name=username]')).toBeNull()
      expect(target.textContent).toContain('original')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
  it('未修改时直接关闭编辑，不触发提交', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const onsubmit = vi.fn(() => true)
    const component = mount(UserProfile, {
      target,
      props: {
        user: { username: 'saved' },
        editable: true,
        fields: ['username'],
        onsubmit,
      },
    })
    try {
      flushSync()
      target.querySelector<HTMLButtonElement>('button')!.click()
      flushSync()
      target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await vi.waitFor(() => {
        flushSync()
        expect(target.querySelector('input[name=username]')).toBeNull()
      })
      expect(onsubmit).not.toHaveBeenCalled()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
  it('只提交可见字段的修改和主动清空，成功后更新比较基准', async () => {
    const target = document.body.appendChild(document.createElement('div'))
    const onsubmit = vi.fn(() => true)
    const component = mount(UserProfile, {
      target,
      props: {
        user: {
          id: 'u',
          username: 'Ada',
          displayName: 'Original',
          email: 'old@example.com',
          phone: '123',
        },
        editable: true,
        alwaysEditable: true,
        fields: [
          'avatar',
          'username',
          'displayName',
          'email',
        ],
        onsubmit,
      },
    })
    try {
      flushSync()
      const form = target.querySelector('form')!
      for (const [name, value] of Object.entries({ displayName: ' New ', email: '' })) {
        const input = form.querySelector<HTMLInputElement>(`input[name=${name}]`)!
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await vi.waitFor(() => {
        flushSync()
        expect(form.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false)
        expect(form.querySelector<HTMLInputElement>('input[name=displayName]')!.value).toBe('New')
      })
      expect(onsubmit).toHaveBeenCalledWith({ displayName: 'New', email: '' })
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      expect(onsubmit).toHaveBeenCalledOnce()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })

  it('保存抛错时保留编辑器并恢复可重试状态', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(UserProfile, {
      target,
      props: {
        user: { username: 'saved' },
        editable: true,
        fields: ['username'],
        onsubmit: async () => { throw new Error('Fixture rejected') },
      },
    })
    try {
      flushSync()
      target.querySelector<HTMLButtonElement>('button')!.click()
      flushSync()
      const input = target.querySelector<HTMLInputElement>('input[name=username]')!
      input.value = 'changed'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await tick()
      await tick()
      flushSync()
      expect(target.querySelector('input[name=username]')).not.toBeNull()
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
  it('使用业务指定的头像提示与类型，未上传头像时显示用户姓名缩写', async () => {
    const target = document.createElement('div')
    document.body.append(target)
    const component = mount(UserProfile, {
      target,
      props: {
        user: { username: 'maya', displayName: 'Maya Lin' },
        editable: true,
        alwaysEditable: true,
        fields: ['avatar'],
        avatarAccept: 'image/png,image/jpeg,image/webp',
        avatarHint: 'PNG, JPEG or WebP, up to 512 KB',
      },
    })
    try {
      flushSync()
      expect(target.querySelector('input[type="file"]')?.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp')
      expect(target.textContent).toContain('PNG, JPEG or WebP, up to 512 KB')
      expect(target.textContent).not.toContain('2MB')
      expect(target.querySelector('.avatar')?.textContent).toContain('ML')
    }
    finally {
      await unmount(component)
      target.remove()
    }
  })
})

it.each([undefined, '/profile/photo'])('头像地址交给上传回调，保留原单参数调用 %s', async (avatarUploadUrl) => {
  const target = document.createElement('div')
  const onavatarchange = vi.fn()
  const component = mount(UserProfile, {
    target,
    props: {
      fields: ['avatar'],
      editable: true,
      alwaysEditable: true,
      avatarUploadUrl,
      onavatarchange,
    },
  })
  try {
    flushSync()
    const file = new File(['image'], 'test.png', { type: 'image/png' })
    const input = target.querySelector<HTMLInputElement>('input[type=file]')!
    Object.defineProperty(input, 'files', {
      value: [file],
    })
    input.dispatchEvent(new Event('change', { bubbles: true }))
    expect(onavatarchange.mock.calls).toEqual([
      avatarUploadUrl
        ? [file, avatarUploadUrl]
        : [file],
    ])
  }
  finally {
    await unmount(component)
  }
})
