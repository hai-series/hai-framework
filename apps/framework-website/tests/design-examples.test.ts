import { compile } from 'svelte/compiler'
import { describe, expect, it } from 'vitest'
import { docLocales } from '../src/lib/doc-links.js'
import { designExamples } from '../src/lib/server/design-examples.js'
import { getDocumentPage } from '../src/lib/server/docs.js'

describe('设计规范的实操示例', () => {
  it.each(docLocales)('%s 的三章均可复制两份独立的本地化 Svelte 组件', async (locale) => {
    const seen = new Set<string>()
    for (const [slug, count] of [
      ['design', 12],
      ['design/layouts', 15],
      ['design/interactions', 24],
    ] as const) {
      const document = await getDocumentPage({ slug, locale }, '')
      expect(document).toBeDefined()
      const examples = document!.sections.flatMap(({ html }, index, sections) =>
        designExamples(slug, sections[index - 1]?.id, locale, html) ?? [])
      expect(examples).toHaveLength(count)
      for (const { name, title, problem, fix, result, code, counterCode } of examples) {
        expect(title.trim(), name).not.toBe('')
        expect(problem.trim(), name).not.toBe('')
        expect(fix.trim(), name).not.toBe('')
        expect(result.trim(), name).not.toBe('')
        expect(counterCode, name).not.toEqual(code)
        for (const source of [code, counterCode]) {
          expect(source, name).not.toMatch(/#lib\/|\bm\.\w+\(|from ['"]\./)
          expect(source, name).toContain('@h-ai/ui')
          expect(() => compile(source, { filename: `${name}.svelte`, generate: 'client' }), name).not.toThrow()
        }
        seen.add(name)
      }
    }
    expect(seen.size).toBe(51)
  }, 15000)
})
