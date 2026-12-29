import { resolve } from '$app/paths'
import { ui } from '@h-ai/ui/components/scenes/ai/index'
import { error } from '@sveltejs/kit'
import { docLocales, docSlug, parseDocSlug } from '#lib/doc-links.js'
import { designExamples } from '#lib/server/design-examples.js'
import { getDocumentPage, routeDocuments } from '#lib/server/docs.js'
import { uiCatalog } from '#lib/server/ui-catalog.js'

// Vite 配置固定 paths.relative=false，HTTP 前缀不会随 SSR 页面深度改变。
const base = resolve('/').replace(/\/$/, '')

export async function entries() {
  const documents = (await routeDocuments()).flatMap(file => docLocales.map(locale => docSlug(file, locale)))
  return documents.map(slug => ({ slug }))
}

export async function load({ params }: { params: { slug?: string } }) {
  const chapter = parseDocSlug((params.slug ?? '').replace(/\/$/, ''))
  const document = await getDocumentPage(chapter, base)
  if (!document)
    error(404, 'Documentation page not found')
  // 原图鉴使用不带连字符的小写锚点，保留外部引用与收藏夹。
  const componentLinks = chapter.slug === 'function/ui'
    ? Object.fromEntries(uiCatalog(chapter.locale).map(item => [`#component-${item.name.toLowerCase()}`, item.slug]))
    : undefined
  // 与 MarkdownRenderer 使用同一消毒、高亮与代码复制标记，仅在预渲染阶段解析。
  const sanitize = (html: string) => ui.parseMarkdown(html, { allowHtmlTags: true })
  const sections = document.sections.map(({ id, html }, index) => {
    const anchor = document.sections[index - 1]?.id
    if (chapter.slug.startsWith('design') && anchor && html.startsWith('<h2 ')) {
      const examples = designExamples(chapter.slug, anchor, document.sourceLocale, html)
      if (examples) {
        const start = html.indexOf('</h2>') + '</h2>'.length
        return {
          id,
          sanitized: sanitize(html.slice(0, start)),
          lab: {
            anchor,
            examples,
            reference: sanitize(html.slice(start)),
          },
        }
      }
    }
    return {
      id,
      sanitized: sanitize(html),
    }
  })
  return {
    document: { ...document, sections },
    componentLinks,
  }
}
