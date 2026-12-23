import { compile } from 'svelte/compiler'
import { describe, expect, it } from 'vitest'
import { editable, exampleCode, exampleText, exampleValues } from '../src/lib/components/ui/examples.js'
import { docLocales, siteLocale } from '../src/lib/doc-links.js'
import { searchIndex } from '../src/lib/server/docs.js'
import { uiApi } from '../src/lib/server/ui-api.js'
import { uiCatalog } from '../src/lib/server/ui-catalog.js'

describe('官网 UI 组件目录', () => {
  it.each(docLocales)('%s 的名称与公开组件逐个对应，每个地址都进入搜索', async (locale) => {
    const entries = uiCatalog(locale)
    expect(entries.map(entry => entry.name).sort()).toEqual([
      ...uiApi().keys(),
    ].sort())
    expect(new Set(entries.map(item => item.slug)).size).toBe(entries.length)
    const links = (await searchIndex('', locale)).filter(link => link.href.startsWith('/ui/'))
    expect(links).toHaveLength(entries.length)
    for (const item of links)
      expect(siteLocale(item.href, '')).toBe(locale)
  })
  it('所有组件的当前用法均可通过 Svelte 编译，文本值不会变成标签', () => {
    for (const [name, api] of uiApi()) {
      const controls = editable(api.fields, exampleValues(name))
      const field = exampleText(name, api.fields)
      expect(field || controls.length, name).toBeTruthy()
      const content = field
        ? '<example>{value}</example>'
        : ''
      const code = exampleCode(name, api.fields, exampleValues(name), content)
      expect(code).not.toContain('<example>')
      expect(() => compile(code, { generate: false }), name).not.toThrow()
    }
  })
  it('从声明和实际解构读取选项、默认值、绑定、回调和插槽', () => {
    const button = uiApi().get('Button')?.fields
    expect(button).toContainEqual(expect.objectContaining({
      name: 'variant',
      choices: expect.arrayContaining(['primary']),
      initial: '\'default\'',
    }))
    expect(button).toContainEqual(expect.objectContaining({ name: 'onclick', kind: 'event' }))
    expect(button).toContainEqual(expect.objectContaining({ name: 'children', kind: 'snippet' }))
    expect(uiApi().get('SplitPane')?.fields).toContainEqual(expect.objectContaining({ name: 'collapsed', binding: true, initial: '\'none\'' }))
    expect(uiApi().get('DataTable')?.fields).toContainEqual(expect.objectContaining({ name: 'columns', required: true }))
  })
})
