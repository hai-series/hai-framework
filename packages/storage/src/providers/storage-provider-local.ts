/**
 * @h-ai/storage — Local Provider 实现
 *
 * 基于本地文件系统的存储 Provider。
 * @module storage-provider-local
 */

import type { HaiError, HaiResult } from '@h-ai/core'
import type { LocalConfig, StorageConfig } from '../storage-config.js'
import type { DirOperations, FileMetadata, FileOperations, ListResult, PresignOperations, StorageDeleteResult, StorageDeleteSummary } from '../storage-types.js'
import type { StorageProvider } from './storage-provider-types.js'
import { Buffer } from 'node:buffer'
import * as crypto from 'node:crypto'
import * as fs from 'node:fs'
import * as fsp from 'node:fs/promises'
import * as path from 'node:path'
import process from 'node:process'

import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { core } from '@h-ai/core'

import { deleteStoragePrefix, toStorageDeleteResult } from '../storage-delete.js'
import { storageM } from '../storage-i18n.js'
import { normalizeListOptions } from '../storage-list.js'
import { getMimeType as getMimeTypeByExtension } from '../storage-mime.js'
import { storageErrorContext } from '../storage-operation-log.js'
import { createStorageReadStream, toByteStream } from '../storage-stream.js'
import {

  HaiStorageError,

} from '../storage-types.js'

const logger = core.logger.child({ module: 'storage', scope: 'provider-local' })
const PATH_SEGMENT_SPLIT_REGEX = /[\\/]+/
const METADATA_DIRECTORY = '.hai-storage-meta'
const METADATA_READ_ATTEMPTS = 3
const pendingCommits = new Map<string, Promise<void>>()

// ─── 辅助函数 ───

/** 只串行同一目标的提交，上传流和临时文件准备仍可并行。 */
async function commitInOrder(filePath: string, commit: () => Promise<void>): Promise<void> {
  // 目标已解析为绝对路径。常用的大小写不敏感文件系统还要合并同一路径的不同拼写。
  const target = process.platform === 'win32' || process.platform === 'darwin'
    ? filePath.normalize().toLowerCase()
    : filePath
  const previous = pendingCommits.get(target) ?? Promise.resolve()
  // 上一项的失败只返回给它自己的调用方，后续提交仍须执行。
  const current = previous.then(commit, commit)
  pendingCommits.set(target, current)
  try {
    await current
  }
  finally {
    if (pendingCommits.get(target) === current)
      pendingCommits.delete(target)
  }
}

/**
 * 将 Node.js 文件系统错误转换为 StorageError
 *
 * 映射规则：
 * - ENOENT → NOT_FOUND
 * - EACCES / EPERM → PERMISSION_DENIED
 * - ENOSPC → QUOTA_EXCEEDED
 * - EISDIR → INVALID_PATH
 * - 其他 → IO_ERROR
 *
 * @param error - 原始错误对象
 * @param key - 相关文件键（可选，用于错误消息）
 * @returns 统一的 StorageError
 */
function toStorageError(error: unknown, key?: string): HaiError {
  const e = (error ?? {}) as NodeJS.ErrnoException

  if (e.code === 'EEXIST') {
    return {
      ...HaiStorageError.ALREADY_EXISTS,
      message: storageM('storage_fileAlreadyExists', {
        params: { key: key ?? '' },
      }),
      cause: error,
    }
  }

  if (e.code === 'ENOENT') {
    return {
      ...HaiStorageError.NOT_FOUND,
      message: storageM('storage_fileNotFound', {
        params: { key: key ?? '' },
      }),
      cause: error,
    }
  }

  if (e.code === 'EACCES' || e.code === 'EPERM') {
    return {
      ...HaiStorageError.PERMISSION_DENIED,
      message: storageM('storage_permissionDenied', {
        params: { key: key ?? '' },
      }),
      cause: error,
    }
  }

  if (e.code === 'ENOSPC') {
    return {
      ...HaiStorageError.QUOTA_EXCEEDED,
      message: storageM('storage_diskSpaceInsufficient'),
      cause: error,
    }
  }

  if (e.code === 'EISDIR') {
    return {
      ...HaiStorageError.INVALID_PATH,
      message: storageM('storage_pathIsDir', {
        params: { key: key ?? '' },
      }),
      cause: error,
    }
  }

  if (e.code === 'EINVAL') {
    return {
      ...HaiStorageError.INVALID_PATH,
      message: e.message || storageM('storage_pathTraversal'),
      cause: error,
    }
  }

  return {
    ...HaiStorageError.IO_ERROR,
    message: storageM('storage_ioError'),
    cause: error,
  }
}

/**
 * 根据文件扩展名获取 MIME 类型
 *
 * @param filePath - 文件路径或文件名
 * @returns MIME 类型字符串
 */
function getMimeType(filePath: string): string {
  return getMimeTypeByExtension(path.extname(filePath).slice(1))
}

/**
 * 根据文件 stat 信息计算 ETag
 *
 * 使用 "size-mtime" 格式，与 head 操作保持一致，无需读取文件内容。
 *
 * @param stat - 文件的 fs.Stats 对象
 * @returns 带双引号的 ETag 字符串，如 '"a-18f7ec3b4c0"'
 */
function calculateEtag(stat: fs.Stats | fs.BigIntStats): string {
  const modified = 'mtimeNs' in stat
    ? Number(stat.mtimeNs) / 1_000_000
    : stat.mtimeMs
  return `"${stat.size.toString(16)}-${modified.toString(16)}"`
}

/** 仅使用临时文件发布前后都稳定的字段。NTFS 可能让同名新文件继承旧文件的创建时间。 */
function metadataGeneration(stat: fs.BigIntStats): string {
  const identity = [stat.dev, stat.ino]
  if (process.platform !== 'win32')
    identity.push(stat.birthtimeNs)
  identity.push(stat.mtimeNs, stat.size)
  return crypto.createHash('sha256').update(identity.join(':')).digest('hex')
}

/** Windows 从临时硬链接打开后立即移除链接，使正文流不会阻止原键的原子覆盖。 */
async function openReadHandle(filePath: string): Promise<fsp.FileHandle> {
  const flags = fs.constants.O_RDONLY | fs.constants.O_NONBLOCK | fs.constants.O_NOFOLLOW
  if (process.platform !== 'win32')
    return fsp.open(filePath, flags)

  const source = await fsp.lstat(filePath, { bigint: true })
  if (source.isDirectory()) {
    throw Object.assign(new Error(storageM('storage_pathIsDir', {
      params: { key: '' },
    })), { code: 'EISDIR' })
  }
  if (!source.isFile())
    throw createInvalidPathError()

  const temporaryPath = path.join(path.dirname(filePath), `${crypto.randomUUID()}.upload.tmp`)
  // 临时名称可能在打开或清理前被替换，不能删除其他进程留下的文件。
  const removeReadLink = async () => {
    const current = await fsp.lstat(temporaryPath, { bigint: true })
    if (!current.isFile() || current.dev !== source.dev || current.ino !== source.ino || current.birthtimeNs !== source.birthtimeNs)
      throw createInvalidPathError()
    await fsp.unlink(temporaryPath)
  }
  let handle: fsp.FileHandle | undefined
  await fsp.link(filePath, temporaryPath)
  try {
    handle = await fsp.open(temporaryPath, flags)
    // Windows 没有 O_NOFOLLOW，必须与创建链接前的源文件版本比较。
    const opened = await handle.stat({ bigint: true })
    if (!opened.isFile() || opened.birthtimeNs !== source.birthtimeNs || metadataGeneration(source) !== metadataGeneration(opened))
      throw createInvalidPathError()
    await removeReadLink()
    return handle
  }
  catch (error) {
    await handle?.close().catch(cause => logger.warn('Local file read cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, cause)))
    await removeReadLink().catch(cause => logger.warn('Local read link cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, cause)))
    throw error
  }
}

/** 代际记录属于内部格式；损坏时不能把 JSON 片段回显给调用方。 */
function isMetadataRecord(value: unknown): value is { contentType?: string, metadata?: Record<string, string> } {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return false
  if ('contentType' in value && typeof value.contentType !== 'string')
    return false
  if ('metadata' in value) {
    const metadata = value.metadata
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)
      || Object.values(metadata).some(item => typeof item !== 'string')) {
      return false
    }
  }
  return true
}

/** 检查 key 的任何路径片段是否占用内部元数据或临时文件命名空间。 */
function isMetaFile(key: string): boolean {
  return key.toLowerCase().split(PATH_SEGMENT_SPLIT_REGEX).some(segment => segment === METADATA_DIRECTORY || segment.endsWith('.upload.tmp'))
}

/**
 * 创建非法路径错误（用于统一映射为 INVALID_PATH）
 */
function createInvalidPathError(): NodeJS.ErrnoException {
  const error = new Error(storageM('storage_pathTraversal')) as NodeJS.ErrnoException
  error.code = 'EINVAL'
  return error
}

/** 目标键或其父路径不存在时，读取不到该对象。 */
function isMissingPath(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/**
 * 判断路径片段中是否包含路径穿越标记（..）
 */
function hasPathTraversalSegment(key: string): boolean {
  const segments = key.split(PATH_SEGMENT_SPLIT_REGEX).filter(Boolean)
  return segments.includes('..')
}

/**
 * 安全的路径解析，防止路径穿越攻击
 *
 * 处理流程：
 * 1. 拒绝绝对路径、空字节、`..` 路径穿越片段
 * 2. resolve(root, key) 得到完整路径
 * 3. 校验完整路径必须位于 root 内部（或等于 root）
 *
 * @param root - 存储根目录绝对路径
 * @param key - 用户提供的文件键
 * @returns 安全的完整文件路径
 * @throws 当解析后路径超出 root 范围时抛出异常
 */
function safePath(root: string, key: string): string {
  // 拒绝绝对路径输入，防止 Windows 盘符绕过（如 D:\etc\passwd）
  if (path.isAbsolute(key)) {
    throw createInvalidPathError()
  }

  // 拒绝空字节与路径穿越片段
  if (key.includes('\0') || hasPathTraversalSegment(key)
    || (process.platform === 'win32' && key.split(PATH_SEGMENT_SPLIT_REGEX).some(segment => /[:. ]$/.test(segment) || segment.includes(':')))) {
    throw createInvalidPathError()
  }

  // 确保路径在 root 目录下
  const fullPath = path.resolve(root, key)
  const relativePath = path.relative(root, fullPath)
  if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    throw createInvalidPathError()
  }

  return fullPath
}

// ─── Local Provider 实现 ───

/**
 * 创建本地存储 Provider
 *
 * 基于本地文件系统实现的 StorageProvider。
 * connect 时会自动创建根目录；文件操作会自动创建中间目录。
 *
 * 已知限制：
 * - list 使用绑定查询范围的无状态游标；按 UTF-8 key 排序，每次仍需扫描并排序匹配目录
 * - presign.getUrl/putUrl 明确不支持，publicUrl 返回 null；HTTP 访问由应用鉴权接口提供
 * - publicUrl 始终返回 null
 *
 * @returns Local Provider 实例
 * @example 模块内部上下文
 * ```ts
 * const provider = createLocalProvider()
 * await provider.close() // 工厂尚未连接；connect 的失败结果由调用方处理。
 * ```
 */
export function createLocalProvider(): StorageProvider {
  let config: LocalConfig | null = null
  let connected = false

  // -------------------------------------------------------------------------
  // 辅助方法
  // -------------------------------------------------------------------------

  /** 获取当前 Local 配置，未初始化时抛异常 */
  function getConfig(): LocalConfig {
    if (!config) {
      throw new Error(storageM('storage_localNotInitialized'))
    }
    return config
  }

  /** 将对象键或前缀转为安全的绝对路径，只有目录操作允许匹配根目录本身。 */
  async function fullPath(key: string, allowRoot = false): Promise<string> {
    const root = getConfig().root
    const target = safePath(root, key)
    const relativePath = path.relative(root, target)
    if (!allowRoot && !relativePath)
      throw Object.assign(new Error('Local storage root is a directory'), { code: 'EISDIR' })

    // 逐段检查现有路径，拒绝目录 junction 和文件符号链接；不存在的后缀由本次操作创建。
    let current = root
    for (const segment of relativePath.split(path.sep).filter(Boolean)) {
      current = path.join(current, segment)
      try {
        if ((await fsp.lstat(current)).isSymbolicLink())
          throw createInvalidPathError()
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          break
        throw error
      }
    }
    return target
  }

  /** 代际记录不追加到用户文件名上，保留文件系统对长文件名的原有支持。 */
  function metadataKey(filePath: string, stat: fs.BigIntStats): string {
    return path.relative(getConfig().root, path.join(path.dirname(filePath), METADATA_DIRECTORY, `${metadataGeneration(stat)}.meta.json`))
  }

  /** 在真正替换或删除正文前确认旧版本，提交成功后只回收该版本的元数据。 */
  function commitChange(filePath: string, change: () => Promise<void>, newMetadataPath?: string): Promise<void> {
    return commitInOrder(filePath, async () => {
      let previousKey: string | undefined
      try {
        previousKey = metadataKey(filePath, await fsp.stat(filePath, { bigint: true }))
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
          throw error
        if (!newMetadataPath)
          return
      }

      await change()
      if (!previousKey)
        return

      // 正文已提交，清理失败不改变提交结果。
      try {
        const previousPath = await fullPath(previousKey)
        if (previousPath !== newMetadataPath)
          await fsp.unlink(previousPath)
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          logger.warn(newMetadataPath
            ? 'Obsolete local metadata cleanup failed'
            : 'Deleted object metadata cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, error))
        }
      }
    })
  }

  /** 读取指定代际的元数据。旧代际已被并发发布回收时返回 undefined，调用方可重新取得对象。 */
  async function readMetadata(key: string, filePath: string, stat: fs.BigIntStats): Promise<HaiResult<FileMetadata> | undefined> {
    if (stat.isDirectory()) {
      return core.err(HaiStorageError.INVALID_PATH, storageM('storage_pathIsDir', {
        params: { key },
      }))
    }

    let serializedMetadata: string
    try {
      const metaPath = await fullPath(metadataKey(filePath, stat))
      serializedMetadata = await fsp.readFile(metaPath, 'utf8')
    }
    catch (error) {
      if (!isMissingPath(error))
        throw error
      // 身份不变却缺少记录时，明确要求迁移或重新上传。
      if (metadataGeneration(await fsp.stat(filePath, { bigint: true })) !== metadataGeneration(stat))
        return undefined
      return core.err(HaiStorageError.OPERATION_FAILED, storageM('storage_metadataRequired'))
    }

    let customMetadata: unknown
    try {
      customMetadata = JSON.parse(serializedMetadata)
    }
    catch {
      return core.err(HaiStorageError.OPERATION_FAILED, storageM('storage_metadataInvalid'))
    }
    if (!isMetadataRecord(customMetadata))
      return core.err(HaiStorageError.OPERATION_FAILED, storageM('storage_metadataInvalid'))

    return core.ok({
      key,
      size: Number(stat.size),
      contentType: customMetadata.contentType || getMimeType(key),
      lastModified: stat.mtime,
      etag: calculateEtag(stat),
      metadata: customMetadata.metadata,
    })
  }

  // -------------------------------------------------------------------------
  // 文件操作实现
  // -------------------------------------------------------------------------

  const file: FileOperations = {
    async put(key, data, options = {}): Promise<HaiResult<FileMetadata>> {
      if (isMetaFile(key)) {
        return core.err(
          HaiStorageError.INVALID_PATH,
          storageM('storage_metaFileAccess', {
            params: { key },
          }),
        )
      }
      let temporaryPath: string | undefined
      let preparedMetadataPath: string | undefined
      try {
        // 写入和回执共用调用时的快照，取消信号仍监听原对象。
        const { contentType, ifNoneMatch, signal } = options
        const metadata = options.metadata
          ? { ...options.metadata }
          : undefined
        const filePath = await fullPath(key)
        const cfg = getConfig()

        // 确保目录存在
        const dir = path.dirname(filePath)
        await fsp.mkdir(dir, { recursive: true, mode: cfg.directoryMode })

        // 临时名称独立于对象名，避免合法的长文件名超出文件系统限制。
        const stagedPath = path.join(dir, `${crypto.randomUUID()}.upload.tmp`)
        const writable = fs.createWriteStream(stagedPath, { flags: 'wx', mode: cfg.fileMode })
        writable.once('open', () => {
          temporaryPath = stagedPath
        })
        await pipeline(
          Readable.from(toByteStream(data, signal), { objectMode: false }),
          writable,
          { signal },
        )
        signal?.throwIfAborted()

        // 先完整准备该内容身份的不可变元数据；只有主文件发布才让这一代对外可见。
        // 即使没有自定义字段也写入空记录，每次发布都必须有自己的代际记录。
        const stat = await fsp.stat(stagedPath, { bigint: true })
        const metaPath = await fullPath(metadataKey(filePath, stat))
        const serializedMetadata = JSON.stringify({ contentType, metadata })
        await fsp.mkdir(path.dirname(metaPath), { recursive: true, mode: cfg.directoryMode })
        const metadataFile = await fsp.open(metaPath, 'wx', cfg.fileMode)
        preparedMetadataPath = metaPath
        try {
          await metadataFile.writeFile(serializedMetadata)
        }
        finally {
          await metadataFile.close()
        }
        await commitChange(filePath, async () => {
          signal?.throwIfAborted()
          if (ifNoneMatch === '*')
            await fsp.link(stagedPath, filePath)
          else
            await fsp.rename(stagedPath, filePath)
          preparedMetadataPath = undefined
        }, metaPath)

        return core.ok({
          key,
          size: Number(stat.size),
          contentType: contentType || getMimeType(key),
          lastModified: stat.mtime,
          etag: calculateEtag(stat),
          metadata,
        })
      }
      catch (error) {
        return core.err(toStorageError(error, key))
      }
      finally {
        if (temporaryPath)
          await fsp.unlink(temporaryPath).catch(() => {})
        if (preparedMetadataPath)
          await fsp.unlink(preparedMetadataPath).catch(() => logger.warn('Unpublished local metadata cleanup failed'))
      }
    },

    async get(key, options = {}): Promise<HaiResult<Buffer>> {
      const streamed = await file.getStream(key, options)
      if (!streamed.success)
        return streamed
      try {
        const chunks: Uint8Array[] = []
        for await (const chunk of streamed.data)
          chunks.push(chunk)
        return core.ok(Buffer.concat(chunks))
      }
      catch (error) {
        return core.err(toStorageError(error, key))
      }
    },

    async getStream(key, options = {}) {
      if (isMetaFile(key)) {
        return core.err(
          HaiStorageError.INVALID_PATH,
          storageM('storage_metaFileAccess', {
            params: { key },
          }),
        )
      }
      try {
        const filePath = await fullPath(key)
        options.signal?.throwIfAborted()
        const stat = await fsp.stat(filePath)
        if (stat.isDirectory()) {
          return core.err(HaiStorageError.INVALID_PATH, storageM('storage_pathIsDir', {
            params: { key },
          }))
        }
        // 延迟打开，未消费的返回值不会占用文件句柄；迭代错误交由流消费者处理。
        async function* read(): AsyncIterable<Uint8Array> {
          options.signal?.throwIfAborted()
          const handle = await openReadHandle(filePath)
          try {
            const stream = handle.createReadStream({ start: options.rangeStart, end: options.rangeEnd, signal: options.signal })
            for await (const chunk of stream)
              yield chunk
          }
          finally {
            await handle.close().catch(error => logger.warn('Local file read cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, error)))
          }
        }
        return core.ok(read())
      }
      catch (error) {
        return core.err(toStorageError(error, key))
      }
    },

    async getStreamWithMetadata(key, { signal } = {}) {
      if (isMetaFile(key)) {
        return core.err(HaiStorageError.INVALID_PATH, storageM('storage_metaFileAccess', {
          params: { key },
        }))
      }
      try {
        signal?.throwIfAborted()
        const filePath = await fullPath(key)
        // 从已打开的文件句柄读取代际和正文，避免并发替换源键时混用不同版本。
        for (let attempt = 0; attempt < METADATA_READ_ATTEMPTS; attempt++) {
          signal?.throwIfAborted()
          const handle = await openReadHandle(filePath)
          let transferred = false
          try {
            const stat = await handle.stat({ bigint: true })
            if (!stat.isFile() && !stat.isDirectory())
              throw createInvalidPathError()
            const metadata = await readMetadata(key, filePath, stat)
            if (!metadata)
              continue
            if (!metadata.success)
              return metadata

            signal?.throwIfAborted()
            const body = handle.createReadStream()
            const read = createStorageReadStream(body, signal)
            transferred = true
            return core.ok({ metadata: metadata.data, ...read })
          }
          finally {
            if (!transferred)
              await handle.close().catch(error => logger.warn('Local file read cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, error)))
          }
        }
        return core.err(HaiStorageError.OPERATION_FAILED, storageM('storage_fileChanged'))
      }
      catch (error) {
        return core.err(toStorageError(error, key))
      }
    },

    async head(key): Promise<HaiResult<FileMetadata>> {
      if (isMetaFile(key)) {
        return core.err(
          HaiStorageError.INVALID_PATH,
          storageM('storage_metaFileAccess', {
            params: { key },
          }),
        )
      }
      try {
        const filePath = await fullPath(key)
        for (let attempt = 0; attempt < METADATA_READ_ATTEMPTS; attempt++) {
          const metadata = await readMetadata(key, filePath, await fsp.stat(filePath, { bigint: true }))
          if (metadata)
            return metadata
        }
        return core.err(HaiStorageError.OPERATION_FAILED, storageM('storage_fileChanged'))
      }
      catch (error) {
        return core.err(toStorageError(error, key))
      }
    },

    async exists(key): Promise<HaiResult<boolean>> {
      if (isMetaFile(key)) {
        return core.err(
          HaiStorageError.INVALID_PATH,
          storageM('storage_metaFileAccess', {
            params: { key },
          }),
        )
      }
      try {
        const filePath = await fullPath(key)
        return core.ok((await fsp.lstat(filePath)).isFile())
      }
      catch (error) {
        if (isMissingPath(error)) {
          return core.ok(false)
        }
        return core.err(toStorageError(error, key))
      }
    },

    async delete(key): Promise<HaiResult<void>> {
      if (isMetaFile(key)) {
        return core.err(
          HaiStorageError.INVALID_PATH,
          storageM('storage_metaFileAccess', {
            params: { key },
          }),
        )
      }
      try {
        const filePath = await fullPath(key)
        await commitChange(filePath, () => fsp.unlink(filePath))
        return core.ok(undefined)
      }
      catch (error) {
        // 如果文件不存在，视为删除成功
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          return core.ok(undefined)
        }
        return core.err(toStorageError(error, key))
      }
    },

    async deleteMany(keys): Promise<StorageDeleteResult> {
      const summary: StorageDeleteSummary = { deletedKeys: [], failures: [] }
      const uniqueKeys = [
        ...new Set(keys),
      ]
      // 有界并行；reject 也必须形成失败项，不能被 Promise.allSettled 静默丢弃。
      for (let offset = 0; offset < uniqueKeys.length; offset += 32) {
        const batch = uniqueKeys.slice(offset, offset + 32)
        const results = await Promise.allSettled(batch.map(key => file.delete(key)))
        for (const [index, result] of results.entries()) {
          const key = batch[index]
          if (result.status === 'rejected') {
            summary.failures.push({
              key,
              code: 'UnexpectedDeleteFailure',
              retryable: false,
              outcome: 'failed',
            })
          }
          else if (!result.value.success) {
            summary.failures.push({
              key,
              code: String(result.value.error.code),
              retryable: false,
              outcome: 'failed',
            })
          }
          else {
            summary.deletedKeys.push(key)
          }
        }
      }
      return toStorageDeleteResult(summary)
    },

    async copy(sourceKey, destKey, options = {}): Promise<HaiResult<FileMetadata>> {
      const { contentType } = options
      const metadata = options.metadata
        ? { ...options.metadata }
        : undefined
      const source = await file.getStreamWithMetadata(sourceKey)
      if (!source.success)
        return source
      try {
        return await file.put(destKey, source.data.stream, {
          contentType: contentType ?? source.data.metadata.contentType,
          metadata: metadata ?? source.data.metadata.metadata,
        })
      }
      catch (error) {
        return core.err(toStorageError(error, sourceKey))
      }
      finally {
        await source.data.close().catch(error => logger.warn('Local copy source cleanup failed', storageErrorContext(HaiStorageError.IO_ERROR.code, error)))
      }
    },
  }

  // -------------------------------------------------------------------------
  // 目录操作实现
  // -------------------------------------------------------------------------

  const dir: DirOperations = {
    async list(options = {}): Promise<HaiResult<ListResult>> {
      try {
        const cfg = getConfig()
        const page = normalizeListOptions(options)
        if (!page.success)
          return page
        const { prefix, delimiter, maxKeys, continuationToken: token } = page.data

        // 前缀只是 key 字符串，不能当作目录打开；从规范根目录遍历，子目录符号链接不会被跟随。
        safePath(cfg.root, prefix)
        const root = await fsp.realpath(cfg.root)
        const scope = crypto.createHash('sha256').update(JSON.stringify([root, prefix, delimiter])).digest('hex')
        let after = ''
        if (token !== undefined) {
          try {
            if (token.length > 262_144)
              throw new Error('Invalid cursor encoding')
            const bytes = Buffer.from(token, 'base64url')
            if (bytes.toString('base64url') !== token)
              throw new Error('Invalid cursor encoding')
            const decoded: unknown = JSON.parse(bytes.toString('utf8'))
            if (!Array.isArray(decoded) || decoded.length !== 3 || decoded[0] !== 1 || decoded[1] !== scope
              || typeof decoded[2] !== 'string' || decoded[2].length === 0 || !decoded[2].startsWith(prefix)) {
              throw new Error('Invalid cursor scope')
            }
            after = decoded[2]
          }
          catch {
            return core.err(HaiStorageError.INVALID_LIST_OPTIONS, storageM('storage_listCursorInvalid'))
          }
        }
        const files: FileMetadata[] = []
        const commonPrefixes: string[] = []
        const compare = (left: string, right: string) => Buffer.compare(Buffer.from(left), Buffer.from(right))

        let previous = ''
        function commonPrefix(key: string): string {
          const index = delimiter
            ? key.indexOf(delimiter, prefix.length)
            : -1
          return index < 0
            ? ''
            : key.slice(0, index + delimiter.length)
        }

        // 按 name + '/' 排序目录，再深度遍历，可保持完整文件 key 的字节序（a.txt 在 a/x 之前）。
        async function* readDir(dirPath: string, directoryKey: string): AsyncGenerator<{ key: string, filePath: string }> {
          // 游标落在子树内部时必须继续向下查找；完全在游标之前的子树无需打开。
          if (after && !after.startsWith(directoryKey) && compare(directoryKey, after) < 0)
            return
          const group = commonPrefix(directoryKey)
          if (group && (group === previous || compare(group, after) <= 0))
            return
          const entries = await fsp.readdir(dirPath, { withFileTypes: true })
          entries.sort((left, right) => compare(left.name + (left.isDirectory()
            ? '/'
            : ''), right.name + (right.isDirectory()
            ? '/'
            : '')))
          for (const entry of entries) {
            if (isMetaFile(entry.name))
              continue
            const key = directoryKey + entry.name
            const filePath = path.join(dirPath, entry.name)
            if (entry.isDirectory()) {
              const childPrefix = `${key}/`
              if (prefix.startsWith(childPrefix) || childPrefix.startsWith(prefix)) {
                yield* readDir(filePath, childPrefix)
              }
            }
            else if (entry.isFile() && key.startsWith(prefix)) {
              yield { key, filePath }
            }
            // 至少找到一个实际文件后才能折叠目录，避免把空目录或符号链接返回给调用方。
            if (group && previous === group)
              return
          }
        }

        let last = ''
        let count = 0
        let isTruncated = false
        for await (const entry of readDir(root, '')) {
          const group = commonPrefix(entry.key)
          const logicalKey = group || entry.key
          if (logicalKey === previous)
            continue
          previous = logicalKey
          if (compare(logicalKey, after) <= 0)
            continue
          // 多读取一个逻辑条目证明存在下一页；恰好一页时不伪造 continuation。
          if (count === maxKeys) {
            isTruncated = true
            break
          }
          if (group) {
            commonPrefixes.push(logicalKey)
          }
          else {
            const stat = await fsp.stat(entry.filePath)
            files.push({
              key: entry.key,
              size: stat.size,
              contentType: getMimeType(entry.key),
              lastModified: stat.mtime,
            })
          }
          count++
          last = logicalKey
        }
        return core.ok({
          files,
          commonPrefixes,
          isTruncated,
          ...(isTruncated
            ? {
                nextContinuationToken: Buffer.from(JSON.stringify([1, scope, last])).toString('base64url'),
              }
            : {}),
        })
      }
      catch (error) {
        return core.err(toStorageError(error))
      }
    },

    async delete(prefix): Promise<HaiResult<void>> {
      if (isMetaFile(prefix)) {
        return core.err(HaiStorageError.INVALID_PATH, storageM('storage_metaFileAccess', {
          params: { key: prefix },
        }))
      }
      try {
        // 保留路径与符号链接校验，实际匹配由列表操作按对象键前缀完成。
        await fullPath(prefix, true)
        return await deleteStoragePrefix(prefix, dir.list, file.deleteMany)
      }
      catch (error) {
        return core.err(toStorageError(error, prefix))
      }
    },
  }

  // -------------------------------------------------------------------------
  // 签名 URL 操作实现
  // -------------------------------------------------------------------------

  const presign: PresignOperations = {
    async getUrl(): Promise<HaiResult<string>> {
      return core.err(HaiStorageError.UNSUPPORTED_OPERATION, storageM('storage_localPresignUnsupported'))
    },

    async putUrl(): Promise<HaiResult<string>> {
      return core.err(HaiStorageError.UNSUPPORTED_OPERATION, storageM('storage_localPresignUnsupported'))
    },

    publicUrl(): string | null {
      // 本地存储不支持公开 URL
      return null
    },
  }

  // -------------------------------------------------------------------------
  // Provider 接口实现
  // -------------------------------------------------------------------------

  return {
    name: 'local',

    file,
    dir,
    presign,

    async connect(cfg: StorageConfig): Promise<HaiResult<void>> {
      if (cfg.type !== 'local') {
        return core.err(
          HaiStorageError.CONFIG_ERROR,
          storageM('storage_localConfigTypeError'),
        )
      }

      try {
        config = cfg
        logger.debug('Connecting local provider')

        // 确保根目录存在
        await fsp.mkdir(cfg.root, { recursive: true, mode: cfg.directoryMode })

        config = { ...cfg, root: await fsp.realpath(cfg.root) }
        connected = true
        logger.debug('Local provider connected')
        return core.ok(undefined)
      }
      catch (error) {
        config = null
        return core.err(toStorageError(error))
      }
    },

    async close(): Promise<void> {
      logger.debug('Local provider disconnected')
      config = null
      connected = false
    },

    isConnected(): boolean {
      return connected
    },
  }
}
