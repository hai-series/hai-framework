import type { LogRecord } from '@h-ai/core'
import type { FileHandle } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { mkdtemp, readdir, readFile, realpath, rm, unlink, writeFile } from 'node:fs/promises'
import * as fileSystem from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { core } from '@h-ai/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HaiStorageError, storage } from '../src/index.js'

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...original,
    unlink: vi.fn(original.unlink),
  }
})

let root: string
beforeEach(async () => {
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  vi.mocked(unlink).mockReset().mockImplementation(original.unlink)
  // 与 Provider 使用同一真实路径，避免 Windows 8.3 别名让故障注入漏掉目标文件。
  root = await realpath(await mkdtemp(join(tmpdir(), 'hai-storage-metadata-')))
  expect((await storage.init({ type: 'local', root })).success).toBe(true)
})
afterEach(async () => {
  await storage.close()
  await rm(root, { recursive: true, force: true })
})

it('unknown filesystem failures retain the full IO error definition and a safe public message', async () => {
  expect((await storage.file.put('report.txt', 'content')).success).toBe(true)
  const failed = vi.spyOn(fileSystem, 'stat').mockRejectedValueOnce(Object.assign(new Error('Fixture private filesystem diagnostic'), { code: 'EIO' }))
  try {
    const result = await storage.file.head('report.txt')
    expect(result).toMatchObject({ success: false, error: HaiStorageError.IO_ERROR })
    if (!result.success)
      expect(result.error.message).not.toContain('Fixture private filesystem diagnostic')
  }
  finally {
    failed.mockRestore()
  }
})

it('metadata preparation failure does not publish or overwrite content', async () => {
  await writeFile(join(root, 'report.txt'), 'existing content')
  await writeFile(join(root, '.hai-storage-meta'), 'blocked metadata directory')
  const result = await storage.file.put('report.txt', 'new content', {
    metadata: { owner: 'new' },
  })
  expect(result.success).toBe(false)
  expect(await readFile(join(root, 'report.txt'), 'utf8')).toBe('existing content')
  expect((await storage.file.put('new.txt', 'new', { ifNoneMatch: '*' })).success).toBe(false)
  expect(await storage.file.exists('new.txt')).toEqual({ success: true, data: false })
})

it.each(['put', 'copy'] as const)('%s snapshots metadata before asynchronous work and isolates its receipt', async (operation) => {
  const options = {
    contentType: 'text/plain',
    metadata: { writer: 'original' },
  }
  const expected = {
    contentType: 'text/plain',
    metadata: { writer: 'original' },
  }
  if (operation === 'copy')
    expect((await storage.file.put('source.txt', 'data')).success).toBe(true)
  const pending = operation === 'put'
    ? storage.file.put('target.txt', 'data', options)
    : storage.file.copy('source.txt', 'target.txt', options)
  options.contentType = 'application/json'
  options.metadata.writer = 'during'
  const result = await pending
  options.metadata.writer = 'after'
  expect(result).toMatchObject({ success: true, data: expected })
  expect(await storage.file.head('target.txt')).toMatchObject({ success: true, data: expected })
})

it('requires the current generation record and writes an explicit empty record on put', async () => {
  await writeFile(join(root, 'report.txt'), 'existing content')
  expect(await storage.file.head('report.txt')).toMatchObject({
    success: false,
    error: { code: HaiStorageError.OPERATION_FAILED.code },
  })
  expect((await storage.file.put('report.txt', 'new')).success).toBe(true)
  expect(await storage.file.head('report.txt')).toMatchObject({
    success: true,
    data: { contentType: 'text/plain', metadata: undefined },
  })
})

it.each(['{"secret":"metadata-secret-sentinel",', '{"metadata":{"secret":123}}', 'null'])('invalid records fail safely without returning their contents: %s', async (record) => {
  expect((await storage.file.put('report.txt', 'content')).success).toBe(true)
  const [name] = await readdir(join(root, '.hai-storage-meta'))
  await writeFile(join(root, '.hai-storage-meta', name!), record)
  const result = await storage.file.head('report.txt')
  expect(result).toMatchObject({
    success: false,
    error: { code: HaiStorageError.OPERATION_FAILED.code },
  })
  expect(JSON.stringify(result)).not.toContain('metadata-secret-sentinel')
})

it.each(['file.upload.tmp/child.txt', '.hai-storage-meta/child.txt'])('rejects internal metadata namespaces in every path segment: %s', async (key) => {
  for (const result of [await storage.file.put(key, 'blocked'), await storage.file.get(key), await storage.dir.delete(key)]) {
    expect(result.success).toBe(false)
    if (!result.success)
      expect(result.error.code).toBe(HaiStorageError.INVALID_PATH.code)
  }
})

it.each([false, true])('concurrent writes keep content and metadata together without rolling back another writer (conditional=%s)', async (conditional) => {
  let release: () => void = () => {}
  let started: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const writingStarted = new Promise<void>((resolve) => {
    started = resolve
  })
  async function* delayed() {
    started()
    await pending
    yield new TextEncoder().encode('first')
  }
  const first = storage.file.put('shared.txt', delayed(), {
    metadata: { writer: 'first' },
    ...(conditional
      ? { ifNoneMatch: '*' as const }
      : {}),
  })
  await writingStarted
  try {
    expect((await storage.file.put('shared.txt', 'second', {
      metadata: { writer: 'second' },
    })).success).toBe(true)
  }
  finally {
    release()
  }
  const result = await first
  expect(result.success).toBe(!conditional)
  if (!result.success)
    expect(result.error.code).toBe(HaiStorageError.ALREADY_EXISTS.code)
  const expected = conditional ? 'second' : 'first'
  const content = await storage.file.get('shared.txt')
  expect(content.success).toBe(true)
  if (content.success)
    expect(content.data.toString()).toBe(expected)
  expect(await storage.file.head('shared.txt')).toMatchObject({
    success: true,
    data: {
      metadata: { writer: expected },
    },
  })
  expect(await storage.dir.list()).toMatchObject({
    success: true,
    data: {
      files: [
        { key: 'shared.txt' },
      ],
    },
  })
  expect(await readdir(join(root, '.hai-storage-meta'))).toHaveLength(1)
  expect((await storage.file.delete('shared.txt')).success).toBe(true)
  expect(await readdir(join(root, '.hai-storage-meta'))).toEqual([])
})

it('retains only the published metadata after a burst of overwrites', async () => {
  const writes = await Promise.all(Array.from({ length: 24 }, (_, index) => {
    const writer = String(index)
    return storage.file.put('reports/shared.txt', writer, {
      metadata: { writer },
    })
  }))
  for (const result of writes)
    expect(result.success).toBe(true)

  const content = await storage.file.get('reports/shared.txt')
  expect(content.success).toBe(true)
  if (!content.success)
    return
  expect(await storage.file.head('reports/shared.txt')).toMatchObject({
    success: true,
    data: {
      metadata: {
        writer: content.data.toString(),
      },
    },
  })
  const directory = join(root, 'reports', '.hai-storage-meta')
  expect(await readdir(directory)).toHaveLength(1)
  expect((await storage.dir.delete('reports/')).success).toBe(true)
  expect(await readdir(directory)).toEqual([])
})

it.each(['copy', 'abort', 'delete failure'] as const)('a concurrent batch deletion protects the destination until unlink completes (%s)', async (operation) => {
  const target = 'reports/shared.txt'
  const directory = join(root, 'reports', '.hai-storage-meta')
  expect((await storage.file.put(target, 'old')).success).toBe(true)
  expect((await storage.file.put('source.txt', 'new', {
    metadata: { owner: 'new' },
  })).success).toBe(true)

  // 在删除已读取旧版本、尚未移除正文时，允许同一路径的写入准备完毕。
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const deleting = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  vi.mocked(unlink).mockImplementation(async (path) => {
    if (String(path) === join(root, target)) {
      deleting.resolve()
      await release.promise
      if (operation === 'delete failure')
        throw Object.assign(new Error('Fixture deletion denied'), { code: 'EACCES' })
    }
    return original.unlink(path)
  })
  const removal = storage.file.deleteMany([target])
  await expect(Promise.race([
    deleting.promise.then(() => 'deleting'),
    removal.then(() => 'finished'),
  ])).resolves.toBe('deleting')

  const controller = new AbortController()
  const writing = operation === 'abort'
    ? storage.file.put(target, 'cancelled', { signal: controller.signal })
    : storage.file.copy('source.txt', target)
  try {
    await vi.waitFor(async () => expect(await readdir(directory)).toHaveLength(2))
    expect((await storage.file.put('independent.txt', 'ok')).success).toBe(true)
    expect(await readFile(join(root, target), 'utf8')).toBe('old')
    if (operation === 'abort')
      controller.abort()
  }
  finally {
    release.resolve()
    await Promise.all([removal, writing])
  }
  if (operation === 'delete failure') {
    expect(await removal).toMatchObject({
      success: false,
      error: { code: HaiStorageError.OPERATION_FAILED.code },
    })
  }
  else {
    expect((await removal).success).toBe(true)
  }
  if (operation !== 'abort') {
    expect((await writing).success).toBe(true)
    expect(await storage.file.get(target)).toEqual({
      success: true,
      data: Buffer.from('new'),
    })
    expect(await storage.file.head(target)).toMatchObject({
      success: true,
      data: {
        metadata: { owner: 'new' },
      },
    })
    expect(await readdir(directory)).toHaveLength(1)
  }
  else {
    expect(await writing).toMatchObject({
      success: false,
      error: { code: HaiStorageError.IO_ERROR.code, cause: controller.signal.reason },
    })
    expect(await storage.file.exists(target)).toEqual({ success: true, data: false })
    expect(await readdir(directory)).toEqual([])
  }
  expect((await storage.file.put(target, 'retry')).success).toBe(true)
  expect(await readdir(directory)).toHaveLength(1)
})

it('copies metadata and bytes from the same source version during an overwrite', async () => {
  expect(await storage.file.put('source.txt', 'first', {
    contentType: 'text/plain',
    metadata: { writer: 'first' },
  })).toMatchObject({ success: true })

  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const metadataRead = Promise.withResolvers<void>()
  const continueCopy = Promise.withResolvers<void>()
  const read = vi.spyOn(fileSystem, 'readFile').mockImplementationOnce(async (...args) => {
    const record = await original.readFile(...args)
    metadataRead.resolve()
    await continueCopy.promise
    return record
  })

  const copying = storage.file.copy('source.txt', 'copy.txt')
  try {
    await expect(Promise.race([
      metadataRead.promise.then(() => 'metadata-read'),
      copying.then(() => 'finished'),
    ])).resolves.toBe('metadata-read')
    expect(await storage.file.put('source.txt', '{"writer":"second"}', {
      contentType: 'application/json',
      metadata: { writer: 'second' },
    })).toMatchObject({ success: true })
  }
  finally {
    continueCopy.resolve()
    read.mockRestore()
    await copying
  }

  expect(await copying).toMatchObject({
    success: true,
    data: { key: 'copy.txt', size: 5 },
  })
  expect(await storage.file.get('copy.txt')).toEqual({
    success: true,
    data: Buffer.from('first'),
  })
  expect(await storage.file.head('copy.txt')).toMatchObject({
    success: true,
    data: {
      contentType: 'text/plain',
      metadata: { writer: 'first' },
    },
  })
})

it('reads the opened generation after a concurrent overwrite replaces the key', async () => {
  expect((await storage.file.put('shared.txt', 'first', {
    contentType: 'text/plain',
    metadata: { writer: 'first' },
  })).success).toBe(true)

  const opened = await storage.file.getStreamWithMetadata('shared.txt')
  if (!opened.success)
    throw new Error(opened.error.message)
  try {
    expect((await readdir(root)).some(name => name.endsWith('.upload.tmp'))).toBe(false)
    expect((await storage.file.put('shared.txt', '{"writer":"second"}', {
      contentType: 'application/json',
      metadata: { writer: 'second' },
    })).success).toBe(true)
    const chunks: Uint8Array[] = []
    for await (const chunk of opened.data.stream)
      chunks.push(chunk)
    expect(Buffer.concat(chunks)).toEqual(Buffer.from('first'))
    expect(opened.data.metadata).toMatchObject({
      size: 5,
      contentType: 'text/plain',
      metadata: { writer: 'first' },
    })
  }
  finally {
    await opened.data.close()
  }
})

it('keeps an actively consumed ordinary stream on its original bytes during an overwrite', async () => {
  const original = Buffer.alloc(256 * 1024, 'a')
  expect((await storage.file.put('shared.bin', original)).success).toBe(true)
  const opened = await storage.file.getStream('shared.bin', { rangeStart: 1, rangeEnd: original.length - 2 })
  if (!opened.success)
    throw new Error(opened.error.message)
  const iterator = opened.data[Symbol.asyncIterator]()
  const chunks: Uint8Array[] = []
  try {
    const first = await iterator.next()
    expect(first.done).toBe(false)
    if (!first.done)
      chunks.push(first.value)
    expect((await storage.file.put('shared.bin', 'replacement')).success).toBe(true)
    for (let next = await iterator.next(); !next.done; next = await iterator.next())
      chunks.push(next.value)
    expect(Buffer.concat(chunks)).toEqual(original.subarray(1, -1))
    expect(await storage.file.get('shared.bin')).toEqual({
      success: true,
      data: Buffer.from('replacement'),
    })
  }
  finally {
    await iterator.return?.()
  }
})

it.each(['return', 'abort'] as const)('releases an active ordinary stream when the consumer chooses %s', async (operation) => {
  expect((await storage.file.put('report.bin', Buffer.alloc(256 * 1024))).success).toBe(true)
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const handles: FileHandle[] = []
  const open = vi.spyOn(fileSystem, 'open').mockImplementationOnce(async (...args) => {
    const handle = await original.open(...args)
    handles.push(handle)
    return handle
  })
  const controller = new AbortController()
  const opened = await storage.file.getStream('report.bin', { signal: controller.signal })
  if (!opened.success)
    throw new Error(opened.error.message)
  const iterator = opened.data[Symbol.asyncIterator]()
  try {
    expect((await iterator.next()).done).toBe(false)
    expect(handles).toHaveLength(1)
    if (operation === 'abort') {
      controller.abort()
      await expect(iterator.next()).rejects.toMatchObject({ name: 'AbortError' })
    }
    else {
      await iterator.return?.()
    }
    expect(handles[0]?.fd).toBe(-1)
    expect((await readdir(root)).some(name => name.endsWith('.upload.tmp'))).toBe(false)
  }
  finally {
    await iterator.return?.()
    open.mockRestore()
  }
})

it.each(['close', 'abort'] as const)('releases an opened file before the first read (%s)', async (operation) => {
  expect((await storage.file.put('report.txt', 'content')).success).toBe(true)
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const handles: FileHandle[] = []
  const open = vi.spyOn(fileSystem, 'open').mockImplementationOnce(async (...args) => {
    const handle = await original.open(...args)
    handles.push(handle)
    return handle
  })
  const controller = new AbortController()
  try {
    const opened = await storage.file.getStreamWithMetadata('report.txt', { signal: controller.signal })
    if (!opened.success)
      throw new Error(opened.error.message)
    try {
      expect(handles).toHaveLength(1)
      expect(handles[0]?.fd).toBeGreaterThanOrEqual(0)
      if (operation === 'abort') {
        controller.abort()
        await expect(opened.data.stream[Symbol.asyncIterator]().next()).rejects.toMatchObject({ name: 'AbortError' })
      }
      else {
        await opened.data.close()
      }
      expect(handles[0]?.fd).toBe(-1)
    }
    finally {
      await opened.data.close()
    }
  }
  finally {
    open.mockRestore()
  }
})

it('keeps Windows metadata when the destination inherits an earlier creation time', async () => {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const stat = vi.spyOn(fileSystem, 'stat')
  try {
    // 即使在非 Windows 上也模拟 NTFS 同名文件重新发布后的创建时间变化。
    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })
    const key = 'report.txt'
    const metadata = { owner: 'new' }
    expect((await storage.file.put(key, 'new', { metadata })).success).toBe(true)
    const published = await fileSystem.stat(join(root, key), { bigint: true })
    published.birthtimeNs -= 1_000_000_000n
    stat.mockResolvedValue(published)
    expect(await storage.file.head(key)).toMatchObject({
      success: true,
      data: { metadata },
    })
    expect((await storage.file.delete(key)).success).toBe(true)
    expect(await readdir(join(root, '.hai-storage-meta'))).toEqual([])
  }
  finally {
    stat.mockRestore()
    Object.defineProperty(process, 'platform', platform)
  }
})

it.skipIf(process.platform !== 'win32')('rejects a replaced read link on Windows without deleting the replacement', async () => {
  expect((await storage.file.put('report.txt', 'content')).success).toBe(true)
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  let replacement = ''
  const link = vi.spyOn(fileSystem, 'link').mockImplementationOnce(async (source, target) => {
    await original.link(source, target)
    replacement = String(target)
    await original.unlink(target)
    await original.writeFile(target, 'replacement')
  })
  try {
    const result = await storage.file.getStreamWithMetadata('report.txt')
    expect(result).toMatchObject({
      success: false,
      error: { code: HaiStorageError.INVALID_PATH.code },
    })
    expect(await readFile(replacement, 'utf8')).toBe('replacement')
    expect(await readFile(join(root, 'report.txt'), 'utf8')).toBe('content')
  }
  finally {
    link.mockRestore()
  }
})

it.skipIf(process.platform !== 'win32').each(['open', 'unlink'] as const)('cleans the Windows read link and handle when %s fails', async (operation) => {
  expect((await storage.file.put('report.txt', 'content')).success).toBe(true)
  const before = (await readdir(root, { recursive: true })).sort()
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const handles: FileHandle[] = []
  const failure = Object.assign(new Error('Fixture read preparation denied'), { code: 'EACCES' })
  const open = vi.spyOn(fileSystem, 'open').mockImplementationOnce(async (...args) => {
    if (operation === 'open')
      throw failure
    const handle = await original.open(...args)
    handles.push(handle)
    return handle
  })
  if (operation === 'unlink')
    vi.mocked(unlink).mockRejectedValueOnce(failure)
  try {
    expect(await storage.file.getStreamWithMetadata('report.txt')).toMatchObject({
      success: false,
      error: { code: HaiStorageError.PERMISSION_DENIED.code },
    })
    expect(handles.every(handle => handle.fd === -1)).toBe(true)
    expect((await readdir(root, { recursive: true })).sort()).toEqual(before)
    expect(await readFile(join(root, 'report.txt'), 'utf8')).toBe('content')
  }
  finally {
    open.mockRestore()
  }
})

it('closes the source when its generation metadata is missing', async () => {
  await writeFile(join(root, 'report.txt'), 'legacy content')
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const handles: FileHandle[] = []
  const open = vi.spyOn(fileSystem, 'open').mockImplementationOnce(async (...args) => {
    const handle = await original.open(...args)
    handles.push(handle)
    return handle
  })
  try {
    expect(await storage.file.getStreamWithMetadata('report.txt')).toMatchObject({
      success: false,
      error: { code: HaiStorageError.OPERATION_FAILED.code },
    })
    expect(handles).toHaveLength(1)
    expect(handles[0]?.fd).toBe(-1)
  }
  finally {
    open.mockRestore()
  }
})

it('cancelled preparation preserves the previous generation and removes only the current temporary files', async () => {
  expect((await storage.file.put('report.txt', 'previous', {
    metadata: { writer: 'previous' },
  })).success).toBe(true)
  const before = (await readdir(root, { recursive: true })).sort()
  const controller = new AbortController()
  async function* cancelled() {
    controller.abort()
    yield new TextEncoder().encode('cancelled')
  }
  const result = await storage.file.put('report.txt', cancelled(), {
    signal: controller.signal,
    metadata: { writer: 'cancelled' },
  })
  expect(result.success).toBe(false)
  expect(await readFile(join(root, 'report.txt'), 'utf8')).toBe('previous')
  expect(await storage.file.head('report.txt')).toMatchObject({
    success: true,
    data: {
      metadata: { writer: 'previous' },
    },
  })
  expect((await readdir(root, { recursive: true })).sort()).toEqual(before)
})

it.each(['overwrite', 'delete'] as const)('a failed metadata cleanup preserves the committed result and logs a safe warning (%s)', async (operation) => {
  expect((await storage.file.put('report.txt', 'old', {
    metadata: { writer: 'old' },
  })).success).toBe(true)
  const oldRecords = await readdir(join(root, '.hai-storage-meta'))
  expect(oldRecords).toHaveLength(1)
  const oldRecord = join(root, '.hai-storage-meta', oldRecords[0]!)
  const original = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  vi.mocked(unlink).mockImplementation(async (path) => {
    if (String(path) === oldRecord)
      throw Object.assign(new Error('Fixture cleanup denied'), { code: 'EACCES' })
    return original.unlink(path)
  })
  const warnings: LogRecord[] = []
  const traceId = core.tracing.createTraceId()
  const stop = core.logger.observe((record) => {
    if (record.level === 'warn' && record.context.module === 'storage')
      warnings.push(record)
  })
  try {
    await core.context.run({ traceId }, async () => {
      const result = operation === 'delete'
        ? await storage.file.delete('report.txt')
        : await storage.file.put('report.txt', 'new', {
            metadata: { writer: 'new' },
          })
      expect(result.success).toBe(true)
    })
  }
  finally {
    stop()
  }
  expect(warnings).toMatchObject([
    {
      context: { traceId, code: HaiStorageError.IO_ERROR.code, causeCode: 'EACCES' },
    },
  ])
  expect(JSON.stringify(warnings)).not.toMatch(/report\.txt|Fixture cleanup denied|\.meta\.json/)
  expect(await readdir(join(root, '.hai-storage-meta'))).toContain(oldRecords[0])
  if (operation === 'delete') {
    expect(await storage.file.exists('report.txt')).toEqual({ success: true, data: false })
    return
  }
  expect(await readFile(join(root, 'report.txt'), 'utf8')).toBe('new')
  expect(await storage.file.head('report.txt')).toMatchObject({
    success: true,
    data: {
      metadata: { writer: 'new' },
    },
  })
})
