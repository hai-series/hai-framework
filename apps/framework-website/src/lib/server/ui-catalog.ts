import type { DocLocale } from '../doc-links.js'
import type { UiEntry } from '../ui-catalog.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { uiSlug } from '../ui-catalog.js'

const cache = new Map<DocLocale, (UiEntry & { example: string, image?: string })[]>()

/** Markdown 是用途和接入示例的唯一来源。代码块按文本显示，浏览器只运行编译好的组件。 */
export function uiCatalog(locale: DocLocale) {
  const cached = cache.get(locale)
  if (cached)
    return cached
  const suffix = locale === 'zh-CN'
    ? ''
    : `.${locale.slice(0, 2)}`
  const source = readFileSync(resolve(`../../docs/usage/examples/ui${suffix}.md`), 'utf8')
  const entries = parseUiCatalog(source)
  cache.set(locale, entries)
  return entries
}

/** 标题和代码围栏按统一的行尾解析，兼容 Git 自动换行及混合来源文档。 */
export function parseUiCatalog(source: string) {
  return source.replace(/\r\n?/g, '\n').split(/^### /m).slice(1).flatMap((section) => {
    const [header, ...parts] = section.split(/^#### /m)
    const group = header.split('\n')[0].trim()
    return parts.map((part) => {
      const [name, description] = part.trim().split(/\n\s*\n/)
      const example = /```svelte\n([\s\S]*?)```/.exec(part)?.[1]?.trim() ?? ''
      const image = /\(\.\.\/images\/([\w.-]+\.png)\)/.exec(part)?.[1]
      return {
        group,
        name,
        slug: uiSlug(name),
        description: description.replace(/`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'),
        example,
        image,
      }
    })
  })
}

export function uiIndex(locale: DocLocale): UiEntry[] {
  return uiCatalog(locale).map(({ name, slug, group, description }) => ({ name, slug, group, description }))
}
