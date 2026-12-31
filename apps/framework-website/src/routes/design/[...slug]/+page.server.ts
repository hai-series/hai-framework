import { resolve } from '$app/paths'
import { chapterRoute, docLocales, docSlug, parseDocSlug } from '#lib/doc-links.js'
import { getNavigation } from '#lib/server/docs.js'
import { loadDocument } from '#lib/server/document-page.js'

const base = resolve('/').replace(/\/$/, '')

export async function entries() {
  const { design } = await getNavigation()
  return design.flatMap(node => docLocales.map(locale => ({ slug: chapterRoute(docSlug(node.path, 'zh-CN'), locale).slug })))
}

export async function load({ params }: { params: { slug?: string } }) {
  const { slug, locale } = parseDocSlug(params.slug ?? '')
  return { page: await loadDocument({
    slug: slug
      ? `design/${slug}`
      : 'design',
    locale,
  }, base) }
}
