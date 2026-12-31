import { describe, expect, it, vi } from 'vitest'
import { getDocumentPage, searchIndex } from '../src/lib/server/docs.js'

// 用单独的两页手册验证缺译和部分译文，不依赖线上文档缺少哪一种语言。
const fixtures = new Map([
  ['README.md', '# 目录'],
  ['README.ja.md', '# 目次'],
  ['missing.md', '# 示例\n\n[返回](README.md)'],
  ['partial.md', '# 范例'],
  ['partial.ja.md', '# 例\n\n<!-- translation: partial -->'],
])

vi.mock('node:fs/promises', () => ({
  open: vi.fn(),
  readdir: async (directory: string) => directory.endsWith('images')
    ? []
    : [
        ...fixtures.keys(),
      ].map(name => ({
        name,
        isFile: () => true,
        isDirectory: () => false,
      })),
  readFile: async (path: string) => path.endsWith('navigation.json')
    ? JSON.stringify({
        locales: {
          'ja-JP': { title: '目次' },
        },
        design: [],
        sections: [
          {
            id: 'missing',
            title: '示例',
            titles: { 'ja-JP': 'サンプル' },
            path: 'missing.md',
          },
          { id: 'partial', title: '范例', path: 'partial.md' },
        ],
      })
    : fixtures.get(path.split(/[\\/]/).at(-1) ?? ''),
}))

describe('翻译状态', () => {
  it('缺译时读取中文并保留日文链接，部分译文保留标记', async () => {
    const fallback = await getDocumentPage({ slug: 'missing', locale: 'ja-JP' }, '')
    expect(fallback?.locale).toBe('ja-JP')
    expect(fallback?.sourceLocale).toBe('zh-CN')
    expect(fallback?.sections.map(part => part.html).join('')).toContain('href="/docs/ja/"')
    expect((await getDocumentPage({ slug: 'partial', locale: 'ja-JP' }, ''))?.partialTranslation).toBe(true)
    const entries = await searchIndex('', 'ja-JP')
    expect(entries.find(entry => entry.href === '/docs/ja/missing/')).toMatchObject({
      title: 'サンプル',
      sourceLocale: 'zh-CN',
    })
    expect(entries.find(entry => entry.href === '/docs/ja/partial/')?.partialTranslation).toBe(true)
  })
})
