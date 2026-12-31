import { Buffer } from 'node:buffer'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { core, HaiCommonError } from '@h-ai/core'
import { storage } from '@h-ai/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { removeManagedAvatar } from '../src/lib/server/avatar.js'
import { POST } from '../src/routes/api/auth/profile/avatar/+server.js'
import { GET } from '../src/routes/api/storage/[...key]/+server.js'
import { createRequestEvent } from './fixtures/request-event.js'

const account = vi.hoisted(() => ({
  update: vi.fn(),
  read: vi.fn(),
}))
vi.mock('@h-ai/iam', () => ({
  iam: {
    user: {
      getCurrentUser: async () => core.ok({ id: 'member' }),
      replaceAvatar: account.update,
      getUser: account.read,
    },
  },
}))

let root: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'hai-avatar-'))
  expect((await storage.init({ type: 'local', root })).success).toBe(true)
  account.update.mockResolvedValue(core.ok({}))
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
  await storage.close()
  await rm(root, { recursive: true, force: true })
})

function upload(content: string, type = 'image/gif') {
  const data = new FormData()
  data.set('file', new File([
    new Uint8Array(Buffer.from(content, 'base64')),
  ], 'fixture', { type }))
  return POST(createRequestEvent({
    request: new Request('https://app.test/api/auth/profile/avatar', { method: 'POST', body: data }),
    locals: { accessToken: 'test-token', locale: 'zh-CN' },
  }))
}

const gif = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
it('本地 GIF 一次上传并绑定，读取元数据与正文使用同一对象', async () => {
  expect((await upload(gif, 'image/png')).status).toBe(400)
  const response = await upload(gif)
  expect(response.status).toBe(200)
  const avatar = (await response.json()).data.avatar
  expect(account.update).toHaveBeenCalledWith('member', avatar, { accessToken: 'test-token' })
  const head = vi.spyOn(storage.file, 'head')
  const key = new URL(avatar).pathname.slice('/api/storage/'.length)
  const read = await GET(createRequestEvent({
    params: { key },
  }))
  expect(read.status).toBe(200)
  expect(read.headers.get('content-type')).toBe('image/gif')
  expect(Buffer.from(await read.arrayBuffer()).toString('base64')).toBe(gif)
  expect(head).not.toHaveBeenCalled()
})

it('换图只删除事务返回的旧文件，临时失败后重试，当前头像仍可读取', async () => {
  const first = (await (await upload(gif)).json()).data.avatar
  account.update.mockResolvedValueOnce(core.ok({ previousAvatarUrl: first }))
  const remove = vi.spyOn(storage.file, 'delete').mockResolvedValueOnce(core.err(HaiCommonError.INTERNAL_ERROR))
  const current = (await (await upload(gif)).json()).data.avatar
  expect(remove).toHaveBeenCalledTimes(2)
  for (const [address, expected] of [
    [first, 404],
    [current, 200],
  ] as const) {
    const key = new URL(address).pathname.slice('/api/storage/'.length)
    expect((await GET(createRequestEvent({
      params: { key },
    }))).status).toBe(expected)
  }
})

it('只清理本账号在当前应用或已配置公开存储上的规范头像地址', async () => {
  const remove = vi.spyOn(storage.file, 'delete')
  const origin = 'https://app.test'
  const key = 'avatars/member/old.png'
  const hosted = `https://objects.test/prefix/${key}`
  vi.spyOn(storage.presign, 'publicUrl').mockImplementation(candidate => `https://objects.test/prefix/${candidate}`)
  for (const url of [
    undefined,
    'not-a-url',
    'https://app.test/api/storage/avatars/another/file.gif',
    'https://app.test/api/storage/avatars/member/private.txt',
    `https://external.test/api/storage/${key}`,
    `${origin}/api/storage/avatars/member/../member/old.png`,
  ])
    await removeManagedAvatar('member', url, origin)
  expect(remove).not.toHaveBeenCalled()
  await removeManagedAvatar('member', hosted, origin)
  expect(remove).toHaveBeenCalledExactlyOnceWith(key)
})

it('旧文件持续清理失败时保持上传成功，记录错误码和追踪编号并隐藏地址', async () => {
  const previousAvatarUrl = 'https://app.test/api/storage/avatars/member/private-avatar.png'
  account.update.mockResolvedValueOnce(core.ok({ previousAvatarUrl }))
  const failed = core.err(HaiCommonError.INTERNAL_ERROR, 'Private object path')
  if (failed.success)
    throw new Error('Expected a storage failure')
  const remove = vi.spyOn(storage.file, 'delete').mockResolvedValue(failed)
  const warn = vi.spyOn(core.logger, 'warn')
  expect((await upload(gif)).status).toBe(200)
  expect(remove).toHaveBeenCalledTimes(2)
  expect(warn).toHaveBeenCalledWith('Failed to remove unbound avatar', {
    userId: 'member',
    errorCode: failed.error.code,
    traceId: failed.error.traceId,
  })
  expect(JSON.stringify(warn.mock.calls)).not.toContain('private-avatar.png')
})

it.each(['committed', 'rollback', 'unavailable'])('头像更新失败时先核对实际引用 %s', async (scenario) => {
  const failure = core.err(HaiCommonError.INTERNAL_ERROR)
  let firstKey = ''
  account.update.mockImplementationOnce(async (_id: string, avatarUrl: string) => {
    firstKey = new URL(avatarUrl).pathname.slice('/api/storage/'.length)
    account.read.mockResolvedValueOnce(scenario === 'unavailable'
      ? failure
      : core.ok({
          id: 'member',
          avatarUrl: scenario === 'committed'
            ? avatarUrl
            : undefined,
        }))
    return failure
  })
  const remove = vi.spyOn(storage.file, 'delete')
  expect((await upload(gif)).status).toBe(500)
  expect(account.read).toHaveBeenCalledWith('member')
  const rolledBack = scenario === 'rollback'
  expect(remove).toHaveBeenCalledTimes(rolledBack
    ? 1
    : 0)

  const retry = await upload(gif)
  expect(retry.status).toBe(200)
  const retryKey = new URL((await retry.json()).data.avatar).pathname.slice('/api/storage/'.length)
  expect(firstKey.startsWith('avatars/member/')).toBe(true)
  expect(retryKey).not.toBe(firstKey)
  const current = await GET(createRequestEvent({
    params: { key: retryKey },
  }))
  expect(current.status).toBe(200)
  expect(Buffer.from(await current.arrayBuffer()).toString('base64')).toBe(gif)
  // 真实读取首次写入的对象，防止把发起删除误判为清理成功。
  const first = await GET(createRequestEvent({
    params: { key: firstKey },
  }))
  expect(first.status).toBe(rolledBack
    ? 404
    : 200)
  if (!rolledBack)
    expect(Buffer.from(await first.arrayBuffer()).toString('base64')).toBe(gif)
})

// 2 × 2 的浏览器 Canvas 导出样本。逐一核对格式、绑定、下载与原始字节。
it.each([
  ['image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4AWIS6l71H4SZGKAAAAAA///W7TGJAAAABklEQVQDADrEBJFcNivhAAAAAElFTkSuQmCC'],
  ['image/jpeg', '/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABwj/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCEAMCV3//Z'],
  ['image/webp', 'UklGRhwCAABXRUJQVlA4WAoAAAAgAAAAAQAAAQAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDggLgAAANABAJ0BKgIAAgABQCYloAJ0ugH4AAOwAP7r3i/8bu3Mu1uf/Xo/no/no/zgAAA='],
] as const)('头像支持 %s，内容与下载头保持一致', async (type, bytes) => {
  const response = await upload(bytes, type)
  expect(response.status).toBe(200)
  const { data } = await response.json()
  const key = new URL(data.avatar).pathname.slice('/api/storage/'.length)
  const read = await GET(createRequestEvent({
    params: { key },
  }))
  expect(read.headers.get('content-type')).toBe(type)
  const content = Buffer.from(await read.arrayBuffer())
  expect(read.headers.get('content-length')).toBe(String(content.byteLength))
  expect(content.toString('base64')).toBe(bytes)
})

it('拒绝非图片、缺失对象及中止请求', async () => {
  expect((await upload(gif, 'text/plain')).status).toBe(400)
  const key = 'avatars/member/no-file.png'
  expect((await GET(createRequestEvent({
    params: { key },
  }))).status).toBe(404)
  const opened = vi.spyOn(storage.file, 'getStreamWithMetadata')
  const request = new Request(`https://app.test/api/storage/${key}`, {
    signal: AbortSignal.abort(),
  })
  const result = await GET(createRequestEvent({
    request,
    params: { key },
  }))
  expect(result.ok).toBe(false)
  expect(opened.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
})
