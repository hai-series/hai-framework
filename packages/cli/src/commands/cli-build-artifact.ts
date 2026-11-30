/** 构建批次与原生归档名称；内部身份保持简短，目录补齐工程和目标。 */
import { randomBytes } from 'node:crypto'
import { closeSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { core } from '@h-ai/core'

/**
 * 使用与部署一致的构建机本地时间，随机后缀允许同一秒重复构建。
 * @example 模块内部上下文
 * ```ts
 * const buildId = createBuildId('0.1.0')
 * ```
 */
export function createBuildId(version: string): string {
  return `${core.time.formatDate(new Date(), 'YYYYMMDD-HHmmss')}-${randomBytes(3).toString('hex')}-${version}`
}

/**
 * latest 指向这个相对目录名；清单中的 buildId 不包含工程和目标前缀。
 * @example 模块内部上下文
 * ```ts
 * const directory = buildBatchName('todo', 'image', '20261105-171924-62e4f1-0.1.0')
 * ```
 */
export function buildBatchName(project: string, target: string, buildId: string): string {
  return `build-${project}-${target}-${buildId}`
}

/**
 * 发布完整批次并切换最新构建指针；切换失败时只回收本次发布的文件。
 * @param staging - 本次构建专用的暂存目录，和批次目录位于同一文件系统。
 * @param batch - 本次构建的唯一批次目录。
 * @example 模块内部上下文
 * ```ts
 * publishBuildBatch('/workspace/shop/.hai/build/docker/.building-123abc', '/workspace/shop/.hai/build/docker/build-shop-image-20261105-171924-62e4f1-0.1.0')
 * ```
 */
export function publishBuildBatch(staging: string, batch: string): void {
  const pointer = `${staging}-latest`
  let ownsPointer = false
  let ownsBatch = false
  try {
    const fd = openSync(pointer, 'wx')
    ownsPointer = true
    try {
      writeFileSync(fd, `${basename(batch)}\n`)
    }
    finally {
      closeSync(fd)
    }
    renameSync(staging, batch)
    ownsBatch = true
    renameSync(pointer, join(dirname(batch), 'latest'))
  }
  catch (error) {
    for (const path of [
      ownsPointer ? pointer : undefined,
      ownsBatch ? batch : undefined,
    ]) {
      if (!path)
        continue
      try {
        rmSync(path, { recursive: true, force: true })
      }
      catch { /* 清理失败不能覆盖批次发布的原始错误。 */ }
    }
    throw error
  }
}

/**
 * Android 保留 ABI/flavor 等输出差异；其他平台保留原生包格式。
 * @example 模块内部上下文
 * ```ts
 * const apk = nativePackageFile('todo', 'android', true, '0.1.0', 'debug/app-debug.apk')
 * ```
 */
export function nativePackageFile(project: string, platform: string, debug: boolean, version: string, file: string, arch?: string): string {
  const extension = extname(file)
  const variant = debug ? 'debug' : 'release'
  const qualifier = platform === 'android'
    ? basename(file, extension).replace(/^app(?:-|$)/, '').replace(/(?:^|-)(?:debug|release)(?:-unsigned)?$/, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')
    : ''
  const target = [platform, arch, qualifier, variant].filter(Boolean).join('-')
  const installer = platform === 'windows' && extension.toLowerCase() === '.exe'
    ? '-setup'
    : ''
  return `${project}-${target}-${version}${installer}${extension}`
}
