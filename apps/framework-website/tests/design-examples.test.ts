import { compile } from 'svelte/compiler'
import { describe, expect, it } from 'vitest'
import { docLocales } from '../src/lib/doc-links.js'
import { designExamples } from '../src/lib/server/design-examples.js'
import { getDocumentPage } from '../src/lib/server/docs.js'

describe('设计规范的实操示例', () => {
  it.each(docLocales)('%s 的各章均可复制两份独立的本地化 Svelte 组件', async (locale) => {
    const seen = new Set<string>()
    for (const [slug, count] of [
      ['design', 12],
      ['design/workflows', 4],
      ['design/layouts', 16],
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
        if (name === 'MemberCrud') {
          expect(code).toContain('responsiveCards')
          expect(code).not.toContain('#snippet card(')
        }
        if (name === 'MemberCards') {
          expect(code).toContain('cardFields=')
          expect(code).not.toContain('#snippet card(')
          expect(counterCode).toContain('inList: false')
        }
        if (name === 'Members')
          expect(code).toContain('#snippet card(member, actions, openDetail)')
        for (const source of [code, counterCode]) {
          expect(source, name).not.toMatch(/#lib\/|\bm\.\w+\(|from ['"]\./)
          expect(source, name).toContain('@h-ai/ui')
          expect(() => compile(source, { filename: `${name}.svelte`, generate: 'client' }), name).not.toThrow()
        }
        seen.add(name)
      }
    }
    expect(seen.size).toBe(56)
  }, 15000)
})
