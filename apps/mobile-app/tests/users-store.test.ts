import { HaiCommonError } from '@h-ai/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const list = vi.hoisted(() => vi.fn())

vi.mock('../src/lib/api.js', () => ({
  mobileApiClient: {
    iam: {
      users: { list },
    },
  },
}))

vi.mock('#lib/paraglide/messages.js', () => ({
  users_error_title: () => '用户列表读取失败',
}))

const success = {
  success: true,
  data: {
    total: 1,
    items: [
      { id: 'current' },
    ],
  },
}
const failure = {
  success: false,
  error: { code: 503, message: 'internal detail', traceId: '0123456789abcdef0123456789abcdef' },
}

beforeEach(() => {
  vi.resetModules()
  list.mockReset()
  // 单元测试只验证列表查询的状态变化，页面渲染由浏览器检查。
  vi.stubGlobal('$state', <T>(value: T) => value)
  vi.stubGlobal('$derived', <T>(value: T) => value)
})

afterEach(() => vi.unstubAllGlobals())

describe('用户列表失败与恢复', () => {
  it('首查失败、重试成功、刷新失败与真实空列表各有独立状态', async () => {
    const store = await import('../src/lib/stores/users-store.svelte.js')
    list.mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(success)
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce({
        success: true,
        data: { total: 0, items: [] },
      })
    await store.refreshUsers()
    expect(store.currentUsersError()).toContain('用户列表读取失败')
    expect(store.currentUsersError()).not.toContain('internal detail')
    expect(store.isUsersLoading()).toBe(false)
    await store.refreshUsers()
    expect(store.currentUsersError()).toBeNull()
    expect(store.currentUsers()).toEqual(success.data.items)
    await store.refreshUsers()
    expect(store.currentUsers()).toEqual([])
    expect(store.currentUsersTotal()).toBe(0)
    expect(store.currentUsersError()).toBeTruthy()
    await store.refreshUsers()
    expect(store.currentUsers()).toEqual([])
    expect(store.currentUsersError()).toBeNull()
  })

  it('无权限与服务失败分开提示', async () => {
    const store = await import('../src/lib/stores/users-store.svelte.js')
    list.mockResolvedValueOnce({
      success: false,
      error: { code: HaiCommonError.REQUEST_ACCESS_DENIED.code, message: 'internal detail', httpStatus: 403 },
    })
    await store.refreshUsers()
    expect(store.currentUsersError()).toBeTruthy()
    expect(store.currentUsersError()).not.toContain('用户列表读取失败')
    expect(store.currentUsersError()).not.toContain('internal detail')
    expect(store.currentUsers()).toEqual([])
  })

  it('旧请求失败不覆盖新结果', async () => {
    const store = await import('../src/lib/stores/users-store.svelte.js')
    let finish!: (result: typeof failure) => void
    const pending = new Promise<typeof failure>((resolve) => {
      finish = resolve
    })
    list.mockReturnValueOnce(pending).mockResolvedValueOnce(success)
    const old = store.refreshUsers()
    await store.refreshUsers()
    finish(failure)
    await old
    expect(store.currentUsers()).toEqual(success.data.items)
    expect(store.currentUsersError()).toBeNull()
    expect(store.isUsersLoading()).toBe(false)
  })
})
