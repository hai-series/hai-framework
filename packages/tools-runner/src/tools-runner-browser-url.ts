const browserUrlLimit = 2048
const dnsHostname = /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/u
const localDnsSuffix = /\.(?:localhost|local|internal|test|invalid)$/iu

/**
 * 与 Python parse_url 同步校验原始地址和 Unicode 字符数。
 * @example 模块内部上下文
 * ```ts
 * const valid = isBrowserUrl('https://example.com')
 * ```
 */
export function isBrowserUrl(value: string): boolean {
  if (value.slice(0, 8).toLowerCase() !== 'https://')
    return false
  let length = 0
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (++length > browserUrlLimit || code <= 32 || character === '\\' || (code >= 0xD800 && code <= 0xDFFF))
      return false
  }
  // 在 URL 解析器归一化前校验原始主机名，只允许省略端口或显式使用 HTTPS 默认端口。
  const authority = value.slice(8).split(/[/?#]/u, 1)[0]
  const host = authority.replace(/:0*443$/u, '')
  return host.length <= 253 && dnsHostname.test(host) && !localDnsSuffix.test(host)
}
