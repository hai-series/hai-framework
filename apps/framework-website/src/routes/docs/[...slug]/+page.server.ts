import { resolve } from '$app/paths'
import { chapterRoute, docLocales, docSlug, parseDocSlug } from '#lib/doc-links.js'
import { routeDocuments } from '#lib/server/docs.js'
import { loadDocument } from '#lib/server/document-page.js'

const base = resolve('/').replace(/\/$/, '')

export async function entries() {
  const documents = await routeDocuments()
  // 旧的三章各保留三语静态入口，新章节只在独立栏目发布。
  return documents.filter(file => !file.startsWith('design/') || ['design/README.md', 'design/layouts.md', 'design/interactions.md'].includes(file))
    .flatMap(file => docLocales.map(locale => ({
      slug: docSlug(file, locale),
    })))
}

export async function load({ params }: { params: { slug?: string } }) {
  const chapter = parseDocSlug(params.slug ?? '')
  const route = chapterRoute(chapter.slug, chapter.locale)
  if (route.area === 'design')
    return { legacy: route.slug }
  return { page: await loadDocument(chapter, base) }
}
