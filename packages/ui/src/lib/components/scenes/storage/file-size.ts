/**
 * 上传提示和文件列表共用的字节大小显示，按 1024 换算并去除多余小数位。
 * @param bytes - 文件大小或上限（字节）。
 * @returns 包含数值和单位的文本。
 *
 * @example 模块内部上下文
 * ```ts
 * const label = formatSize(1536) // 1.5 KB
 * ```
 */
export function formatSize(bytes: number): string {
  if (bytes === 0)
    return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`
}
