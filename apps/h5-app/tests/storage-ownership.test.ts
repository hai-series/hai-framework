import type { RequestEvent } from '@sveltejs/kit'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reldb } from '@h-ai/reldb'
import { storage } from '@h-ai/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as m from '#lib/paraglide/messages.js'
import { baseLocale } from '#lib/paraglide/runtime.js'
import { ensureVisionTable } from '../src/lib/server/vision-records.js'
import { POST as upload } from '../src/routes/api/upload/+server.js'
import { GET as download } from '../src/routes/api/upload/[...key]/+server.js'
import { GET as history } from '../src/routes/api/vision/history/+server.js'
import { POST as recognize } from '../src/routes/api/vision/recognize/+server.js'

// 只替换外部模型；会话边界、文件和数据库写入使用实际应用实现。
const model = vi.hoisted(() => ({ available: true, content: '' }))
vi.mock('@h-ai/ai', () => ({
  ai: {
    isInitialized: true,
    llm: {
      chat: async () => model.available
        ? {
            success: true,
            data: {
              choices: [
                {
                  message: { content: model.content },
                },
              ],
            },
          }
        : {
            success: false,
            error: { code: 'fixture', message: 'Model unavailable' },
          },
    },
  },
}))

let directory: string
beforeEach(async () => {
  model.available = true
  model.content = '{"summary":"fixture","tags":[],"confidence":1}'
  directory = await mkdtemp(join(tmpdir(), 'hai-h5-owned-files-'))
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  expect((await storage.init({ type: 'local', root: directory })).success).toBe(true)
  await ensureVisionTable()
})
afterEach(async () => {
  await storage.close()
  await reldb.close()
  await rm(directory, { recursive: true, force: true })
})

function event(userId?: string, key = ''): RequestEvent {
  // 端点只消费这些由 SvelteKit 提供的字段；会话为本地合成身份。
  return {
    params: { key },
    locals: {
      session: userId
        ? { userId, permissions: [] }
        : undefined,
    },
    request: new Request('https://app.test/api/upload'),
  } as RequestEvent
}

function input(userId?: string): RequestEvent {
  const form = new FormData()
  form.set('file', new File(['fixture-image'], 'photo.png', { type: 'image/png' }))
  return {
    ...event(userId),
    request: new Request('https://app.test/api/upload', { method: 'POST', body: form }),
  }
}

it.each(['模型失败', '插入失败', '已写入但回执异常'])('识图%s时仅保留有记录的图片', async (scenario) => {
  model.available = scenario !== '模型失败'
  if (scenario !== '模型失败') {
    // SQLite 的 FAIL 保留触发错误前的变更，模拟已有记录但调用方收到失败。
    const trigger = scenario === '插入失败'
      ? 'CREATE TRIGGER fail_write BEFORE INSERT ON vision_records BEGIN SELECT RAISE(ABORT, \'fixture\'); END'
      : 'CREATE TRIGGER fail_ack AFTER INSERT ON vision_records BEGIN SELECT RAISE(FAIL, \'fixture\'); END'
    expect((await reldb.ddl.raw(trigger)).success).toBe(true)
  }
  const response = await recognize(input('member-a'))
  expect(response.status).toBe(500)
  const images = (await readdir(directory, { recursive: true })).filter(key => key.endsWith('.png'))
  const persisted = scenario === '已写入但回执异常'
  expect(images).toHaveLength(persisted ? 1 : 0)
  expect(await reldb.sql.get('SELECT COUNT(*) AS total FROM vision_records')).toMatchObject({
    success: true,
    data: {
      total: persisted ? 1 : 0,
    },
  })
})

it('识图历史只接受驱动返回的整数毫秒，拒绝小数后缀和越界日期', async () => {
  expect((await reldb.ddl.raw('ALTER TABLE vision_records RENAME COLUMN created_at TO original_time')).success).toBe(true)
  expect((await reldb.ddl.addColumn('vision_records', 'created_at', { type: 'TEXT' })).success).toBe(true)
  const saved = await reldb.sql.execute(
    'INSERT INTO vision_records (id,user_id,storage_key,file_name,mime_type,analysis,tags_json,confidence,original_time,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    [
      'legacy',
      'member-a',
      'vision/member-a/example.png',
      'example.png',
      'image/png',
      'ok',
      '[]',
      1,
      1,
      '1798031226594',
    ],
  )
  expect(saved.success).toBe(true)
  const read = await history(event('member-a'))
  expect(await read.json()).toMatchObject({
    data: [
      { createdAt: 1798031226594 },
    ],
  })
  expect((await reldb.sql.execute('UPDATE vision_records SET created_at=?', ['1798031226594.0'])).success).toBe(true)
  expect((await history(event('member-a'))).status).toBe(500)
  expect((await reldb.sql.execute('UPDATE vision_records SET created_at=?', ['9007199254740993'])).success).toBe(true)
  expect((await history(event('member-a'))).status).toBe(500)
})

it('上传与识图写入绑定可信会话，不允许匿名制造文件或记录', async () => {
  expect((await upload(input())).status).toBe(401)
  expect((await recognize(input())).status).toBe(401)
  const uploaded = await upload(input('member-a'))
  expect(uploaded.status).toBe(200)
  expect(await uploaded.json()).toMatchObject({
    data: {
      key: expect.stringMatching(/^uploads\/member-a\/[\w-]+\.png$/),
    },
  })
  const recognized = await recognize(input('member-a'))
  expect(recognized.status).toBe(200)
  const body = await recognized.json() as { data: { id: string, key: string, imageUrl: string, createdAt: number } }
  expect(Number.isSafeInteger(body.data.createdAt)).toBe(true)
  const records = await history(event('member-a'))
  expect(await records.json()).toMatchObject({
    data: [
      { id: body.data.id, createdAt: body.data.createdAt },
    ],
  })
  expect(body.data.key).toMatch(/^vision\/member-a\/[\w-]+\.png$/)
  expect(body.data.imageUrl).toBe(`/api/upload/${body.data.key}`)
  expect(await reldb.sql.get('SELECT user_id FROM vision_records WHERE id=?', [body.data.id])).toMatchObject({
    success: true,
    data: { user_id: 'member-a' },
  })
})

it('识图历史只返回当前用户的数据，匿名和归属不明的旧记录均不可读', async () => {
  for (const [id, owner] of [
    ['mine', 'member-a'],
    ['other', 'member-b'],
    ['legacy', null],
  ]) {
    expect((await reldb.sql.execute('INSERT INTO vision_records (id,user_id,storage_key,file_name,mime_type,prompt,analysis,tags_json,confidence,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', [
      id,
      owner,
      `vision/${id}.png`,
      `${id}.png`,
      'image/png',
      id,
      id,
      '[]',
      1,
      '1',
    ])).success).toBe(true)
  }
  expect((await history(event())).status).toBe(401)
  const response = await history(event('member-a'))
  expect(response.status).toBe(200)
  expect(await response.json()).toMatchObject({
    data: [
      { id: 'mine' },
    ],
  })
})

it.each(['confidence', 'created_at'])('识图表 %s 物理定义不匹配时停止初始化', async (column) => {
  if (column === 'created_at')
    expect((await reldb.ddl.raw('DROP INDEX idx_vision_records_user_created')).success).toBe(true)
  expect((await reldb.ddl.dropColumn('vision_records', column)).success).toBe(true)
  const field = column === 'confidence'
    ? { type: 'REAL', notNull: true } as const
    : { type: 'TEXT', notNull: true } as const
  expect((await reldb.ddl.addColumn('vision_records', column, field)).success).toBe(true)
  await expect(ensureVisionTable()).rejects.toThrow(m.vision_schema_mismatch({}, { locale: baseLocale }))
})

it('历史保留真实零分并拒绝区间外的分数', async () => {
  model.content = '{"summary":"fixture","confidence":0}'
  expect((await recognize(input('member-a'))).status).toBe(200)
  expect(await (await history(event('member-a'))).json()).toMatchObject({
    data: [
      { confidence: 0 },
    ],
  })
  expect((await reldb.sql.execute('UPDATE vision_records SET confidence=?', [-1])).success).toBe(true)
  expect((await history(event('member-a'))).status).toBe(500)
})

it('识图表缺少所有者列时停止初始化，保留已有记录', async () => {
  expect((await reldb.sql.execute('DROP TABLE vision_records')).success).toBe(true)
  expect((await reldb.sql.execute('CREATE TABLE vision_records (id TEXT PRIMARY KEY,storage_key TEXT,file_name TEXT,mime_type TEXT,prompt TEXT,analysis TEXT,tags_json TEXT,confidence REAL,created_at TEXT)')).success).toBe(true)
  expect((await reldb.sql.execute('INSERT INTO vision_records VALUES (?,?,?,?,?,?,?,?,?)', [
    'legacy',
    'vision/legacy.png',
    'legacy.png',
    'image/png',
    'private',
    'kept',
    '[]',
    1,
    '1',
  ])).success).toBe(true)
  await expect(ensureVisionTable()).rejects.toThrow(m.vision_schema_mismatch({}, { locale: baseLocale }))
  expect(await reldb.schemaColumns('vision_records')).toMatchObject({
    success: true,
    data: expect.not.arrayContaining(['user_id']),
  })
  expect(await reldb.sql.get('SELECT analysis FROM vision_records WHERE id=?', ['legacy'])).toMatchObject({
    success: true,
    data: { analysis: 'kept' },
  })
})

it('文件读取只开放当前用户的规范图片键，私有对象和旧无归属键保持拒绝', async () => {
  for (const key of [
    'uploads/member-a/photo.png',
    'vision/member-a/photo.png',
    'uploads/member-b/photo.png',
    'uploads/legacy.png',
    'hai-private/secret.json',
  ])
    expect((await storage.file.put(key, 'fixture', { contentType: 'image/png' })).success).toBe(true)
  expect((await download(event(undefined, 'uploads/member-a/photo.png'))).status).toBe(401)
  for (const key of [
    'uploads/member-b/photo.png',
    'uploads/legacy.png',
    'hai-private/secret.json',
    'uploads/member-a/photo.png.',
  ])
    expect((await download(event('member-a', key))).status).toBe(404)
  for (const key of ['uploads/member-a/photo.png', 'vision/member-a/photo.png']) {
    const response = await download(event('member-a', key))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(await response.text()).toBe('fixture')
  }
})

it('识图没有内容时不上传也不写记录，缺少分数时在识别及历史中都保留空值', async () => {
  model.content = '   '
  expect((await recognize(input('member-a'))).status).toBe(500)
  expect(await reldb.sql.get('SELECT COUNT(*) AS total FROM vision_records')).toMatchObject({
    data: { total: 0 },
  })
  expect((await readdir(directory, { recursive: true })).filter(key => key.endsWith('.png'))).toHaveLength(0)
  model.content = '{"summary":"fixture"}'
  expect(await (await recognize(input('member-a'))).json()).toMatchObject({
    data: {
      analysis: { confidence: null },
    },
  })
  expect(await reldb.sql.get('SELECT confidence FROM vision_records')).toMatchObject({
    success: true,
    data: { confidence: null },
  })
  expect(await (await history(event('member-a'))).json()).toMatchObject({
    data: [
      { confidence: null },
    ],
  })
})

it('打开私有图片后同键被替换，响应头只描述已打开的对象', async () => {
  const key = 'vision/member-a/replaced.png'
  const open = storage.file.getStreamWithMetadata
  expect((await storage.file.put(key, 'original', { contentType: 'image/png' })).success).toBe(true)
  const read = vi.spyOn(storage.file, 'getStreamWithMetadata').mockImplementationOnce(async (key, options) => {
    const first = await open(key, options)
    expect((await storage.file.put(key, 'replacement-content', { contentType: 'image/jpeg' })).success).toBe(true)
    return first
  })
  try {
    const response = await download(event('member-a', key))
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('content-length')).toBe('8')
    expect(await response.text()).toBe('original')
    const latest = await download(event('member-a', key))
    expect(latest.headers.get('content-type')).toBe('image/jpeg')
    expect(await latest.text()).toBe('replacement-content')
  }
  finally {
    read.mockRestore()
  }
})
