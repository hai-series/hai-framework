import { core, HaiCommonError } from '@h-ai/core'
import { describe, expect, it, vi } from 'vitest'
import { users } from '../src/lib/users.js'

const list = vi.hoisted(() => vi.fn())
vi.mock('../src/lib/api.js', () => ({
  desktopApiClient: {
    iam: {
      users: { list },
    },
  },
}))

describe('桌面端用户资源', () => {
  it('一次查询只读取服务端目标页，保留排序、搜索和总数', async () => {
    const page = {
      items: [
        { id: 'u2', username: 'Ada' },
      ],
      page: 2,
      pageSize: 20,
      total: 21,
    }
    list.mockResolvedValueOnce(core.ok(page))
    const query = {
      page: 2,
      pageSize: 20,
      search: ' Ada ',
      sortBy: 'accountStatus',
      sortDirection: 'desc',
    }
    await expect(users.api.list(query)).resolves.toEqual(page)
    expect(list).toHaveBeenCalledTimes(1)
    expect(list).toHaveBeenCalledWith({ ...query, search: 'Ada' })
  })

  it('越界排序不发往服务端，失败保留追踪依据但不直接展示内部原文', async () => {
    const failure = core.err(HaiCommonError.INTERNAL_ERROR, 'internal detail')
    list.mockResolvedValueOnce(failure)
    await expect(users.api.list({ page: 1, pageSize: 20, sortBy: 'secret' })).rejects.toMatchObject({
      message: expect.not.stringContaining('internal detail'),
      cause: expect.objectContaining({ code: HaiCommonError.INTERNAL_ERROR.code }),
    })
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: 'username', sortDirection: 'asc' }))
  })
})
