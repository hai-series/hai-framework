import { resolve } from '$app/paths'
import { error } from '@sveltejs/kit'
import { docLocales, docSlug, parseDocSlug } from '#lib/doc-links.js'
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
  return { document, componentLinks }
}
