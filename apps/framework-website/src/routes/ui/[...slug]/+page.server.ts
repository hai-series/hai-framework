import { error } from '@sveltejs/kit'
import { docLocales, localizedDocSlug, parseDocSlug } from '#lib/doc-links.js'
import { uiApi } from '#lib/server/ui-api.js'
import { uiCatalog, uiIndex } from '#lib/server/ui-catalog.js'

export function entries() {
  return docLocales.flatMap(locale => [
    '',
    'layouts',
    ...uiCatalog(locale).map(item => item.slug),
  ]
    .map(name => ({
      slug: localizedDocSlug(name, locale),
    })))
}

export function load({ params }: { params: { slug?: string } }) {
  const { slug, locale } = parseDocSlug((params.slug ?? '').replace(/\/$/, ''))
  const item = uiCatalog(locale).find(entry => entry.slug === slug)
  if (slug && slug !== 'layouts' && !item)
    error(404)
  const api = item && uiApi().get(item.name)
  if (item && !api)
    throw new Error(`UI catalog does not match public declarations: ${item?.name}`)
  return {
    slug,
    locale,
    item: item && api
      ? { ...item, entry: api.entry }
      : undefined,
    fields: api?.fields ?? [],
    index: uiIndex(locale),
  }
}
