/** 本机配置文件的内部 I/O 边界；元数据检查与读取绑定同一句柄，写入只替换目录项。 */
import type { BigIntStats } from 'node:fs'
import { Buffer, constants as bufferConstants } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { closeSync, constants, fchmodSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'

/**
 * 本机文件读取策略，仅供部署模块内部复用已有大小和权限约束。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const options: ReadOptions = { maxBytes: 65536, private: true }
 * ```
 */
interface ReadOptions {
  /** 内容大小上限；省略时使用 Node Buffer 可分配上限。 */
  maxBytes?: number
  /** 在支持 POSIX 权限的平台上限制所有者和组/其他用户的访问。 */
  private?: boolean
}

function regular(metadata: BigIntStats, options: ReadOptions = {}): void {
  if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.nlink !== 1n
    || metadata.size < 0n || metadata.size > BigInt(options.maxBytes ?? bufferConstants.MAX_LENGTH - 1)
    || (options.private && process.platform !== 'win32'
      && ((metadata.mode & 0o077n) !== 0n || (process.getuid?.() !== 0 && metadata.uid !== BigInt(process.getuid?.() ?? -1))))) {
    throw new Error('Unsafe local file metadata')
  }
}

function sameFile(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino
}

/**
 * 读取单一普通文件；现有上限检查不能被替换或增长后的文件绕过。
 * @example 模块内部上下文
 * ```ts
 * const bytes = readLocalFile('/workspace/project/private.json', { maxBytes: 65536, private: true })
 * ```
 */
export function readLocalFile(path: string, options: ReadOptions = {}): Buffer {
  const before = lstatSync(path, { bigint: true })
  regular(before, options)
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = fstatSync(fd, { bigint: true })
    regular(opened, options)
    if (!sameFile(before, opened))
      throw new Error('Local file changed before opening')
    // 最多读取已检查大小加一个字节，增长不能触发无界分配或无界读取。
    const size = Number(opened.size)
    const bytes = Buffer.alloc(size + 1)
    let length = 0
    while (length < bytes.length) {
      const read = readSync(fd, bytes, length, bytes.length - length, null)
      if (!read)
        break
      length += read
    }
    const after = fstatSync(fd, { bigint: true })
    regular(after, options)
    if (!sameFile(opened, after) || length !== size || opened.size !== after.size
      || opened.mtimeNs !== after.mtimeNs || opened.ctimeNs !== after.ctimeNs) {
      throw new Error('Local file changed while reading')
    }
    return bytes.subarray(0, length)
  }
  finally {
    closeSync(fd)
  }
}

function existingFile(path: string): BigIntStats | undefined {
  try {
    const metadata = lstatSync(path, { bigint: true })
    regular(metadata)
    return metadata
  }
  catch (error) {
    if (missing(error))
      return undefined
    throw error
  }
}

/**
 * 待原子发布的一份本地文件。
 * @example 模块内部上下文
 * ```ts
 * const write: LocalFileWrite = { path: '/workspace/shop/.env.prod.local', content: 'HAI_DB_HOST=db\n', privateFile: true }
 * ```
 */
interface LocalFileWrite {
  path: string
  content: string
  privateFile?: boolean
}

function sameDataVersion(left: BigIntStats, right: BigIntStats): boolean {
  return sameFile(left, right) && left.mtimeNs === right.mtimeNs && left.size === right.size && left.mode === right.mode
}

function sameVersion(left?: BigIntStats, right?: BigIntStats): boolean {
  if (!left || !right)
    return left === right
  return sameDataVersion(left, right) && left.ctimeNs === right.ctimeNs
}

function missing(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
}

function stagingPath(path: string, ignored: boolean): string {
  const name = basename(path)
  const nonce = randomUUID()
  return join(dirname(path), ignored && name.startsWith('.env.')
    ? `${name.replace(/\.local$/, '')}.${nonce}.local`
    : `.${name}.${nonce}.tmp`)
}

function discardOwned(path: string, owned: BigIntStats, remove: (path: string) => void): boolean {
  try {
    if (!sameFile(lstatSync(path, { bigint: true }), owned))
      return false
    remove(path)
    return true
  }
  catch (error) {
    return missing(error)
  }
}

function stagingFailure(error: unknown, cleaned: boolean): never {
  if (!cleaned)
    throw new AggregateError([error], 'Local file preparation cleanup incomplete')
  throw error
}

function stageFile(path: string, content: string | Buffer, mode: number) {
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600)
  let owned: BigIntStats | undefined
  try {
    try {
      owned = fstatSync(fd, { bigint: true })
      writeFileSync(fd, content)
      fchmodSync(fd, mode)
      fsyncSync(fd)
      owned = fstatSync(fd, { bigint: true })
    }
    finally {
      closeSync(fd)
    }
  }
  catch (error) {
    stagingFailure(error, owned !== undefined && discardOwned(path, owned, unlinkSync))
  }
  const staged = owned!
  return {
    verify() {
      const candidate = existingFile(path)
      if (!candidate || !sameVersion(staged, candidate))
        throw new Error('Local temporary file changed after staging')
      return candidate
    },
    dispose: () => discardOwned(path, staged, unlinkSync),
  }
}

function prepareBackup(path: string, previous: BigIntStats) {
  const content = readLocalFile(path)
  if (!sameVersion(previous, existingFile(path)))
    throw new Error('Local destination changed while preparing rollback')
  // 备份保持原权限，但在同一文件系统的 0700 目录中准备，以免公开暂存中的旧私有值。
  const directory = stagingPath(path, true)
  mkdirSync(directory, { mode: 0o700 })
  const owned = lstatSync(directory, { bigint: true })
  const file = join(directory, 'original')
  const verifyDirectory = () => {
    const current = lstatSync(directory, { bigint: true })
    if (!current.isDirectory() || !sameFile(current, owned))
      throw new Error('Local backup directory changed')
  }
  try {
    const original = stageFile(file, content, Number(previous.mode & 0o777n))
    return {
      restore() {
        verifyDirectory()
        original.verify()
        renameSync(file, path)
      },
      dispose() {
        try {
          verifyDirectory()
        }
        catch (error) {
          return missing(error)
        }
        return original.dispose() && discardOwned(directory, owned, rmdirSync)
      },
    }
  }
  catch (error) {
    stagingFailure(error, discardOwned(directory, owned, rmdirSync))
  }
}

function prepareWrite({ path, content, privateFile }: LocalFileWrite, replaceable: boolean) {
  const previous = existingFile(path)
  const mode = privateFile
    ? 0o600
    : previous
      ? Number(previous.mode & 0o777n)
      : 0o644
  const backup = replaceable && previous
    ? prepareBackup(path, previous)
    : undefined
  const temporary = stagingPath(path, privateFile === true && basename(path).endsWith('.local'))
  try {
    const staged = stageFile(temporary, content, mode)
    let installed: BigIntStats | undefined
    let keepBackup = false
    return {
      publish() {
        if (!sameVersion(previous, existingFile(path)))
          throw new Error('Local destination changed after staging')
        const candidate = staged.verify()
        renameSync(temporary, path)
        if (replaceable) {
          installed = candidate
          // rename 可能更新 ctime，先核对 inode 和数据版本，再记录发布后的版本。
          const current = existingFile(path)
          if (!current || !sameDataVersion(installed, current))
            throw new Error('Local destination changed during publication')
          installed = current
        }
      },
      rollback() {
        if (!installed)
          return
        try {
          if (!sameVersion(installed, existingFile(path)))
            throw new Error('Local destination changed before rollback')
          if (backup)
            backup.restore()
          else
            unlinkSync(path)
        }
        catch (error) {
          keepBackup = true
          throw error
        }
      },
      dispose() {
        const cleaned = staged.dispose()
        const backupCleaned = !keepBackup && backup?.dispose() !== false
        return cleaned && backupCleaned
      },
    }
  }
  catch (error) {
    stagingFailure(error, backup?.dispose() !== false)
  }
}

/**
 * 按顺序发布已准备的文件，后续失败时逆序恢复。保护文件可先发布，使私有暂存也受忽略规则保护。
 * @param files - 要准备并依次发布的文件。
 * @param protection - 在准备其他文件前发布的保护文件。其他文件清理完成后才恢复它。
 * @example 模块内部上下文
 * ```ts
 * writeLocalFiles([{ path: '/workspace/project/.env.prod.local', content: 'HAI_DB_HOST=db\n', privateFile: true }])
 * ```
 */
export function writeLocalFiles(files: readonly LocalFileWrite[], protection?: LocalFileWrite): void {
  const prepared: ReturnType<typeof prepareWrite>[] = []
  let guard: ReturnType<typeof prepareWrite> | undefined
  try {
    if (protection) {
      guard = prepareWrite(protection, true)
      guard.publish()
    }
    for (const [index, file] of files.entries())
      prepared.push(prepareWrite(file, index < files.length - 1))
    for (const file of prepared)
      file.publish()
  }
  catch (error) {
    const failures: unknown[] = []
    for (const file of prepared.reverse()) {
      try {
        file.rollback()
      }
      catch (rollbackError) {
        failures.push(rollbackError)
      }
      if (!file.dispose())
        failures.push(new Error('Local file rollback cleanup incomplete'))
    }
    prepared.length = 0
    if (!failures.length && !(error instanceof AggregateError)) {
      try {
        guard?.rollback()
      }
      catch (rollbackError) {
        failures.push(rollbackError)
      }
    }
    if (failures.length)
      throw new AggregateError([error, ...failures], 'Local file rollback incomplete')
    throw error
  }
  finally {
    for (const file of prepared)
      file.dispose()
    guard?.dispose()
  }
}

/**
 * 独占临时文件写入后原子发布；不更新既有硬链接共享的 inode，不清理未知资源。
 * @example 模块内部上下文
 * ```ts
 * writeLocalFile('/workspace/project/.env.prod.local', 'HAI_DB_PASSWORD=example\n', true)
 * ```
 */
export function writeLocalFile(path: string, content: string, privateFile = false): void {
  writeLocalFiles([
    { path, content, privateFile },
  ])
}
