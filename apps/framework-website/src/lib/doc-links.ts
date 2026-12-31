import type { DocNode } from './docs-types.js'

const localePrefixes = { 'zh-CN': '', 'en-US': 'en', 'ja-JP': 'ja' } as const
export type DocLocale = keyof typeof localePrefixes
export interface DocChapter {
  /** 章节标识不包含语言目录。 */
  slug: string
  locale: DocLocale
}

export const docLocales = ['zh-CN', 'en-US', 'ja-JP'] as const
export const docLocaleStrategy = 'custom-docs-locale'

function localeForPrefix(prefix: string): DocLocale | undefined {
  return docLocales.find(locale => localePrefixes[locale] === prefix)
}

export function docFileLocale(file: string): DocLocale {
  return localeForPrefix(/\.(en|ja)\.md$/.exec(file)?.[1] ?? '') ?? 'zh-CN'
}

export function localizedDocSlug(chapter: string, locale: DocLocale): string {
  return [localePrefixes[locale], chapter].filter(Boolean).join('/')
}

/** 同一章的 Markdown 源文件共享章节标识，保留原中文路径。 */
export function docSlug(file: string, locale = docFileLocale(file)): string {
  const chapter = file.replace(/\.(en|ja)\.md$/, '.md').replace(/(^|\/)README\.md$/, '$1').replace(/\.md$/, '').replace(/\/$/, '')
  // 已发布的英日文工作流对应中文的「从创建到首次交付」。
  return localizedDocSlug(chapter === 'getting-started/workflow'
    ? 'getting-started'
    : chapter, locale)
}

/** 文档源保留原相对路径，发布时把设计规范移到与组件并列的栏目。 */
export function chapterRoute(chapter: string, locale: DocLocale) {
  if (chapter === 'design' || chapter.startsWith('design/')) {
    return {
      area: 'design',
      slug: localizedDocSlug(chapter.slice('design/'.length), locale),
    } as const
  }
  return {
    area: 'docs',
    slug: localizedDocSlug(chapter, locale),
  } as const
}

export function docLink(file: string, base: string, locale = docFileLocale(file)): string {
  const { area, slug } = chapterRoute(docSlug(file, 'zh-CN'), locale)
  return `${base}/${area}/${slug
    ? `${slug}/`
    : ''}`
}

export function parseDocSlug(path: string): DocChapter {
  const slug = path.replace(/\/$/, '')
  const [prefix, ...segments] = slug.split('/')
  const locale = localeForPrefix(prefix)
  if (locale && locale !== 'zh-CN') {
    return {
      slug: segments.join('/'),
      locale,
    }
  }
  return { slug, locale: 'zh-CN' }
}

export function docChapter(pathname: string, base: string, area: 'docs' | 'design' | 'ui' = 'docs'): DocChapter | undefined {
  const prefix = `${base}/${area}`
  if (pathname === prefix)
    return parseDocSlug('')
  if (pathname.startsWith(`${prefix}/`))
    return parseDocSlug(pathname.slice(prefix.length + 1))
}

export function siteLocale(pathname: string, base: string) {
  return (docChapter(pathname, base) ?? docChapter(pathname, base, 'design') ?? docChapter(pathname, base, 'ui'))?.locale
}

export function docTitle(node: DocNode, locale: DocLocale): string {
  return node.titles?.[locale] ?? node.title
}

export function searchIndexLink(base: string, locale: DocLocale): string {
  return locale === 'zh-CN'
    ? `${base}/search-index.json`
    : `${docLink('README.md', base, locale)}search-index.json`
}
