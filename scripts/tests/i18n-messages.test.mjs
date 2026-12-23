import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../../', import.meta.url))

function messageFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if ([
      'node_modules',
      'dist',
      'build',
      'test-results',
      'tmp',
      '.svelte-kit',
      '.turbo',
    ].includes(entry.name) || entry.name.startsWith('.tmp-')) {
      return []
    }
    const filename = path.join(directory, entry.name)
    return entry.isDirectory()
      ? messageFiles(filename)
      : /^en-US\.json(?:\.hbs)?$/.test(entry.name)
        ? [filename]
        : []
  })
}

function readMessages(filename) {
  const text = readFileSync(filename, 'utf8').replaceAll('\r\n', '\n')
  // Handlebars 条件块在 JSON 对象外，文案对象仍须为有效 JSON。
  return JSON.parse(text.slice(text.indexOf('{\n'), text.lastIndexOf('\n}') + 2))
}

it('消息契约扫描排除生成工程、构建产物和浏览器证据目录', () => {
  const parent = path.resolve(tmpdir())
  const fixture = mkdtempSync(path.join(parent, 'hai-message-discovery-'))
  if (path.dirname(fixture) !== parent)
    throw new Error('Unexpected fixture cleanup path')
  try {
    for (const relative of [
      'src/messages',
      '.tmp-template-quality-123/messages',
      'build/messages',
      'test-results/messages',
    ]) {
      const directory = path.join(fixture, relative)
      mkdirSync(directory, { recursive: true })
      writeFileSync(path.join(directory, 'en-US.json'), '{}')
    }
    expect(messageFiles(fixture)).toEqual([
      path.join(fixture, 'src/messages/en-US.json'),
    ])
  }
  finally {
    rmSync(fixture, { recursive: true, force: true })
  }
})

function expectText(source, translated, key) {
  expect(typeof source, key).toBe('string')
  expect(typeof translated, key).toBe('string')
  expect(source.trim(), key).not.toBe('')
  expect(translated.trim(), key).not.toBe('')
  const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort()
  expect(placeholders(translated), key).toEqual(placeholders(source))
}

function expectMessage(source, translated, key) {
  if (!Array.isArray(source))
    return expectText(source, translated, key)

  // Paraglide 的分支消息还需核对选择条件，每个分支的插值分别检查。
  expect(source.length, key).toBeGreaterThan(0)
  expect(Array.isArray(translated), key).toBe(true)
  expect(translated, key).toHaveLength(source.length)
  for (const [index, { match, ...definition }] of source.entries()) {
    const { match: variants, ...target } = translated[index]
    expect(target, key).toEqual(definition)
    expect(Object.keys(variants).sort(), key).toEqual(Object.keys(match).sort())
    for (const [condition, text] of Object.entries(match)) {
      const branch = `${key} / ${condition}`
      // 空的兜底分支表示未命中，调用方会继续查找通用译文。
      if (text === '' && condition.endsWith('=*'))
        expect(variants[condition], branch).toBe('')
      else
        expectText(text, variants[condition], branch)
    }
  }
}

it('分支消息不能丢失选项、插值或具体译文', () => {
  const message = match => [
    {
      declarations: ['input key'],
      selectors: ['key'],
      match,
    },
  ]
  const source = message({ 'key=width': 'Width {unit}', 'key=*': '' })
  expectMessage(source, message({ 'key=width': '宽度 {unit}', 'key=*': '' }), 'label')
  for (const match of [
    { 'key=*': '' },
    { 'key=width': '宽度', 'key=*': '' },
    { 'key=width': '', 'key=*': '' },
  ]) {
    expect(() => expectMessage(source, message(match), 'label')).toThrow()
  }
})

describe.each(['packages', 'apps'])('%s 的三语消息契约', (directory) => {
  it.each(messageFiles(path.join(root, directory)))('%s 的键与插值保持一致', (filename) => {
    const source = readMessages(filename)
    for (const locale of ['zh-CN', 'ja-JP']) {
      const translated = readMessages(filename.replace('en-US.json', `${locale}.json`))
      expect(Object.keys(translated).sort()).toEqual(Object.keys(source).sort())
      for (const [key, message] of Object.entries(source))
        expectMessage(message, translated[key], key)
    }
  })
})
