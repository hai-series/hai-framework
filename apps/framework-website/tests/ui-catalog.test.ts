import { compile } from 'svelte/compiler'
import { beforeAll, describe, expect, it } from 'vitest'
import { createProject } from '../src/lib/components/ui/code-project.js'
import { editable, exampleCode, exampleText, exampleValues, parameterExample } from '../src/lib/components/ui/examples.js'
import { scenarios } from '../src/lib/components/ui/scenarios.js'
import { docLocales, siteLocale } from '../src/lib/doc-links.js'
import { searchIndex } from '../src/lib/server/docs.js'
import { uiApi } from '../src/lib/server/ui-api.js'
import { parseUiCatalog, uiCatalog } from '../src/lib/server/ui-catalog.js'
import { memberPath, optionLabel, parameterText } from '../src/lib/ui-catalog.js'

describe('官网 UI 组件目录', () => {
  it('不同平台的行尾不改变组件名、地址和示例', () => {
    const lines = [
      '### Group',
      '',
      '#### Avatar',
      '',
      'Example',
      '',
      '```svelte',
      '<Avatar />',
      '```',
    ]
    for (const sep of ['\n', '\r\n', '\r']) {
      const [item] = parseUiCatalog(lines.join(sep))
      expect(item).toMatchObject({ name: 'Avatar', slug: 'avatar', example: '<Avatar />' })
    }
    const mixed = lines.join('\r\n').replace('Avatar\r\n', 'Avatar\n')
    expect(parseUiCatalog(mixed)).toEqual(parseUiCatalog(lines.join('\n')))
  })

  let publicNames: string[]
  beforeAll(() => {
    // 解析整包声明是三种语言共用的准备工作，单独计时。
    publicNames = Array.from(uiApi().keys()).sort()
  })

  it.each(docLocales)('%s 的名称与公开组件逐个对应，每个地址都进入搜索', async (locale) => {
    const entries = uiCatalog(locale)
    expect(entries.map(entry => entry.name).sort()).toEqual(publicNames)
    expect(new Set(entries.map(item => item.slug)).size).toBe(entries.length)
    const links = (await searchIndex('', locale)).filter(link => link.href.startsWith('/ui/'))
    expect(links).toHaveLength(entries.length)
    for (const item of links) {
      expect(siteLocale(item.href, '')).toBe(locale)
      if (locale !== 'en-US')
        expect(item.title, item.href).toMatch(/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u)
    }
    const avatar = links.find(link => link.href.endsWith('/avatar/'))
    expect(avatar?.title).toBe({
      'zh-CN': 'UI · Avatar · 头像',
      'en-US': 'UI · Avatar',
      'ja-JP': 'UI · Avatar · アバター',
    }[locale])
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
  it.each(docLocales)('%s 的控件、完整配置和子字段均有名称及说明', (locale) => {
    const missing: string[] = []
    for (const [name, { fields }] of uiApi()) {
      const paths = new Set(fields.map(field => field.name))
      for (const field of fields) {
        for (const member of field.fields ?? [])
          paths.add(memberPath(field.name, member))
      }
      for (const control of editable(fields, exampleValues(name)))
        paths.add(control.name)
      const text = exampleText(name, fields)
      if (text)
        paths.add(text.key)
      for (const path of paths) {
        const { label, description } = parameterText(name, path, locale)
        if (!label.trim() || !description.trim() || label === path || description === label || description === path
          || (locale !== 'en-US' && !/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(description))) {
          missing.push(`${name}.${path}`)
        }
      }
    }
    expect(missing).toEqual([])
    expect(parameterText('SplitPane', 'width', locale).description).not.toBe(parameterText('Modal', 'width', locale).description)
    expect(uiApi().get('Input')?.fields.find(field => field.name === 'inputRef')?.fields ?? []).toHaveLength(0)
  })
  it.each(docLocales)('%s 枚举选项的译名与代码值分开', (locale) => {
    for (const [name, { fields }] of uiApi()) {
      const controls = editable(fields, exampleValues(name))
      for (const field of [
        ...fields,
        ...controls,
      ]) {
        for (const value of field.choices ?? []) {
          const label = optionLabel(field.name, value, locale)
          expect(label, `${name}.${field.name}=${String(value)}`).toBeTruthy()
          if (typeof value === 'string' && !/^SM[234]$/.test(value) && locale !== 'en-US')
            expect(label, `${name}.${field.name}=${value}`).toMatch(/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u)
        }
      }
    }
    expect(optionLabel('weekStartsOn', 1, locale)).toBe({ 'zh-CN': '星期一', 'en-US': 'Monday', 'ja-JP': '月曜日' }[locale])
    expect(optionLabel('collapsed', 'none', locale)).not.toBe(optionLabel('icon', 'none', locale))
  })
  it('行为、绑定和插槽均可单独复制接入示例', () => {
    for (const [name, { fields }] of uiApi()) {
      const controls = editable(fields, exampleValues(name))
      for (const field of fields) {
        if (controls.some(item => item.name === field.name))
          continue
        const code = parameterExample(name, field, '<demo>')
        expect(code).toContain(field.name)
        expect(code).not.toContain('<demo>')
        expect(() => compile(code, { generate: false }), `${name}.${field.name}`).not.toThrow()
      }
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
  it('各场景只使用公开参数，示例代码可编译，布尔值和数字保持原类型', () => {
    for (const [name, { fields }] of uiApi()) {
      const base = exampleValues(name)
      const presets = scenarios(name, fields, base)
      expect(presets.length, name).toBeGreaterThanOrEqual(2)
      expect(new Set(presets.map(item => item.label.trim())).size, name).toBe(presets.length)
      const origin = exampleText(name, fields)?.value ?? ''
      const examples = new Set([
        exampleCode(name, fields, base, origin),
      ])
      for (const preset of presets) {
        const context = `${name} / ${preset.label}`
        expect(preset.label.trim(), name).toBeTruthy()
        for (const [key, value] of Object.entries(preset.props)) {
          const field = fields.find(field => field.name === key)
          expect(field, `${context} / ${key}`).toBeDefined()
          if (field?.choices)
            expect(field.choices, context).toContain(value)
        }
        const code = exampleCode(name, fields, {
          ...base,
          ...preset.props,
        }, preset.content ?? origin, preset.mode)
        expect(examples.has(code), context).toBe(false)
        examples.add(code)
        expect(() => compile(code, { generate: false }), context).not.toThrow()
      }
    }
  })
  it('演示数据源按文件名和内容搜索，返回可定位到原文的范围', async () => {
    const { source, target } = createProject('note')
    const signal = new AbortController().signal
    const files = await source.search!({ mode: 'files', query: 'INDEX.TS' }, signal)
    expect(files.hits[0].ancestors?.[0].name).toBe('src')
    const content = await source.search!({ mode: 'content', query: 'pageSize' }, signal)
    expect(content.hits[0]).toMatchObject(target)
    expect(new Set(content.hits.map(hit => hit.node.id)).size).toBe(3)
    for (const hit of content.hits) {
      const file = await source.readFile(hit.node, signal)
      const range = hit.range!
      expect(file.text.split('\n')[range.startLine - 1].slice(range.startColumn - 1, range.endColumn - 1)).toBe('pageSize')
    }
  })
})

it('演示区可调编辑器显示选项、卡片阴影和表单提示，不开放宿主行为', () => {
  const keys = (name: string) => editable(uiApi().get(name)!.fields, exampleValues(name)).map(field => field.name)
  expect(keys('CodeWorkspace')).toEqual(expect.arrayContaining([
    'theme',
    'options.lineNumbers',
    'options.wordWrap',
    'options.minimap',
    'options.breadcrumbs',
  ]))
  for (const name of ['AiDocumentEditor', 'CodeWorkspace']) {
    expect(keys(name)).toEqual(expect.arrayContaining([
      'size',
      'toolbarSize',
      'contextMenuSize',
      'selectionMenuSize',
    ]))
  }
  expect(keys('AiDocumentEditor')).toContain('minimap')
  expect(keys('Card')).toContain('shadow')
  expect(keys('Input')).toContain('error')
  expect(keys('Calendar')).toContain('minValue')
  expect(keys('AiDocumentEditor')).not.toContain('allowUnsafeCodePreview')
  expect(keys('AiDocumentEditor').slice(0, 7)).toEqual(expect.arrayContaining([
    'editable',
    'showOutline',
    'showToolbar',
    'showOutlineNumbering',
    'fontSize',
    'sourceKind',
  ]))
  expect(keys('Progress')).toEqual(expect.arrayContaining(['step', 'striped', 'animated']))
  expect(keys('Avatar')).toEqual(expect.arrayContaining(['placeholder', 'ring']))
  expect(keys('Breadcrumb')).toContain('separator')
  expect(keys('FormField')).toContain('name')
  expect(keys('AiDocumentEditor')).toEqual(expect.arrayContaining([
    'eyebrow',
    'metaText',
    'statusText',
    'saveState',
    'versionActionLabel',
  ]))
  expect(keys('UserProfile')).not.toContain('avatarUploadUrl')
  expect(keys('FeedbackModal')).not.toContain('captureKey')
  expect(keys('DataTable')).not.toContain('preferencesKey')
  expect(keys('AuthPanel')).not.toContain('actions')
})
