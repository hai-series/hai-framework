import type { DocChapter } from '../doc-links.js'
import type { DocumentPageData } from '../docs-types.js'
import { ui } from '@h-ai/ui/components/scenes/ai/index'
import { error } from '@sveltejs/kit'
import { chapterRoute } from '../doc-links.js'
import { designExamples } from './design-examples.js'
import { getDocumentPage } from './docs.js'
import { uiCatalog } from './ui-catalog.js'

export async function loadDocument(chapter: DocChapter, base: string): Promise<DocumentPageData> {
  const design = chapterRoute(chapter.slug, chapter.locale).area === 'design'
  const document = await getDocumentPage(chapter, base)
  if (!document)
    error(404, 'Documentation page not found')
  // 原图鉴使用不带连字符的小写锚点，保留外部引用与收藏夹。
  const componentLinks = chapter.slug === 'function/ui'
    ? Object.fromEntries(uiCatalog(chapter.locale).map(item => [`#component-${item.name.toLowerCase()}`, item.slug]))
    : undefined
  // 与 MarkdownRenderer 使用同一消毒、高亮与代码复制标记，仅在预渲染阶段解析。
  const sanitize = (html: string) => ui.parseMarkdown(html, { allowHtmlTags: true })
  const anchors = new Map<string, string>()
  const sections = document.sections.map(({ id, html }, index) => {
    const anchor = document.sections[index - 1]?.id
    if (design && anchor && html.startsWith('<h2 ')) {
      // 目录使用正文的稳定锚点，换语言后仍能定位同一个示例。
      if (id && document.sections[index - 1].html.startsWith('<a id=') && /^[a-z][a-z0-9-]+$/.test(anchor))
        anchors.set(id, anchor)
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
  const headings = document.headings.map(heading => ({ ...heading, id: anchors.get(heading.id) ?? heading.id }))
  return {
    document: { ...document, headings, sections },
    componentLinks,
    design,
  }
}
