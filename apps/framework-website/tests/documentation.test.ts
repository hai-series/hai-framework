import { describe, expect, it } from 'vitest'
import { docChapter, docLink, docLocales, docSlug, parseDocSlug } from '../src/lib/doc-links.js'
import { contentHref, getDocument, getDocumentPage, getNavigation, routeDocuments, searchIndex } from '../src/lib/server/docs.js'
import { searchDocuments } from '../src/lib/services/search.js'

describe('公开手册的静态阅读契约', () => {
  const base = ''

  it('配置示例标明 YAML 语言，校验元数据不作为语言名', async () => {
    const document = await getDocument('configuration/runtime.md', base)
    const html = document?.sections.map(section => section.html).join('\n') ?? ''
    expect(html).toContain('language-yaml')
    expect(html).not.toContain('language-yaml schema=')
  })
  it('正文流程图使用公开路径并预留尺寸，浏览器加载前不推动锚点', async () => {
    const document = await getDocument('configuration/runtime.md', base)
    const html = document?.sections.map(section => section.html).join('\n') ?? ''
    expect(html).toContain('src="/guide-images/configuration-sources.svg"')
    expect(html).toContain('width="1080" height="540"')
  })
  it('相对文档、图片、源码链接在根路径保持正确，私有路径不发布', () => {
    expect(docLink('configuration/README.md', base)).toBe('/docs/configuration/')
    expect(contentHref('../images/auth-login-split.png', 'configuration/runtime.md', base)).toBe('/guide-images/auth-login-split.png')
    expect(contentHref('../configuration/runtime.md#日志采集与隐私', 'development/frontend-backend.md', base)).toBe('/docs/configuration/runtime/#%E6%97%A5%E5%BF%97%E9%87%87%E9%9B%86%E4%B8%8E%E9%9A%90%E7%A7%81')
    expect(contentHref('../../../packages/core/README.md', 'configuration/runtime.md', base)).toBe('https://github.com/hai-series/hai-framework/blob/main/packages/core/README.md')
    expect(contentHref('C:/private/report.md', 'README.md', base)).toBe('#')
    expect(contentHref('../../tmp/private.md', 'README.md', base)).toBe('#')
  })

  it.each(docLocales)('使用指南 %s 链接到公开的版本记录和迁移说明', async (locale) => {
    const page = await getDocumentPage({
      slug: docSlug('README.md'),
      locale,
    }, base)
    const html = page?.sections.map(section => section.html).join('\n') ?? ''
    expect(html).toContain('href="https://github.com/hai-series/hai-framework/blob/main/CHANGELOG.md"')
  })

  it('导航中的每个公开文档都存在，生成的标题和锚点不依赖服务器', async () => {
    const routes = await routeDocuments()
    expect(routes).toContain('configuration/README.md')
    expect(routes).toContain('operations/README.md')
    expect(routes).not.toContain('configuration.md')
    expect(routes).not.toContain('operations.md')
    expect(new Set(routes.map(file => docSlug(file))).size).toBe(routes.length)
    const navigation = await getNavigation()
    const reference = navigation.sections.find(section => section.id === 'reference')
    expect(reference?.children?.map(node => node.id)).toEqual([
      'function',
      'configuration',
      'data',
      'function-app-agent',
    ])
    const http = reference?.children?.find(node => node.id === 'configuration')?.children?.find(node => node.id === 'configuration-http')
    expect(http?.children?.map(node => node.path)).toContain('configuration/request-access.md')
    for (const file of routes) {
      const document = await getDocument(file, base)
      expect(document, file).toBeDefined()
      expect(document?.title).toBeTruthy()
      for (const heading of document?.headings ?? [])
        expect(document?.sections.some(part => part.id === heading.id), `${file}#${heading.id}`).toBe(true)
    }
    expect(await getDocument('../../package.json', base)).toBeUndefined()
  })

  it('三语页面的站内链接和锚点能在最终渲染的章节中找到', async () => {
    const targets = new Map<string, Set<string>>()
    const links: { source: string, target: string }[] = []
    for (const file of await routeDocuments()) {
      for (const locale of docLocales) {
        const source = docLink(file, base, locale)
        const document = await getDocumentPage({
          slug: docSlug(file),
          locale,
        }, base)
        if (!document)
          throw new Error(`Missing document: ${source}`)
        targets.set(source, new Set(document.sections.map(part => part.id).filter(id => id !== undefined)))
        for (const part of document.sections) {
          for (const match of part.html.matchAll(/href="((?:\/(?:docs|design)\/|#)[^"]*)"/g)) {
            const href = decodeURIComponent(match[1])
            links.push({
              source,
              target: href.startsWith('#')
                ? source + href
                : href,
            })
          }
        }
      }
    }
    const broken = links.filter(({ target }) => {
      const [page, anchor] = target.split('#')
      return !targets.has(page) || (anchor && !targets.get(page)?.has(anchor))
    })
    expect(broken).toEqual([])
  })

  it('全文包含配置正文，空查询不误命中，所有词同时匹配且标题优先', async () => {
    const entries = await searchIndex(base)
    expect(searchDocuments('', entries)).toEqual([])
    const results = searchDocuments('maxAge', entries)
    expect(results.some(result => result.href === '/docs/configuration/identity/#session-limits')).toBe(true)
    expect(searchDocuments('maxAge 非存在关键词xyz', entries)).toEqual([])
    expect(new Set(entries.map(entry => entry.href)).size).toBe(entries.length)
  })

  it('设计规范链接按栏目和语言生成，保留挂载目录和跨栏目锚点', () => {
    expect(parseDocSlug('getting-started/')).toEqual({ slug: 'getting-started', locale: 'zh-CN' })
    expect(parseDocSlug('workflows/')).toEqual({ slug: 'workflows', locale: 'zh-CN' })
    expect(docLink('design/README.md', '/preview')).toBe('/preview/design/')
    expect(docLink('design/README.ja.md', base)).toBe('/design/ja/')
    expect(contentHref('../design/layouts.md#work', 'function/ui.en.md', base)).toBe('/design/en/layouts/#work')
    expect(contentHref('../function/ui.md#forms', 'design/README.ja.md', base)).toBe('/docs/ja/function/ui/#forms')
    expect(docLink('design-system.md', base)).toBe('/docs/design-system/')
  })

  it('三语使用各自的章节地址，旧译文地址找不到文档', async () => {
    expect(docLink('function/core.md', base)).toBe('/docs/function/core/')
    expect(docLink('function/core.md', base, 'en-US')).toBe('/docs/en/function/core/')
    expect(docLink('function/core.ja.md', base)).toBe('/docs/ja/function/core/')
    expect(docLink('getting-started/workflow.en.md', base)).toBe('/docs/en/getting-started/')
    const chapter = docChapter('/docs/en/function/core/', base)
    expect(chapter).toEqual({ slug: 'function/core', locale: 'en-US' })
    const retiredChapter = docChapter('/docs/function/core.en/', base)
    expect(await getDocumentPage(retiredChapter!, base)).toBeUndefined()
    expect(docChapter('/docsmith/', base)).toBeUndefined()
    const translated = await getDocumentPage(chapter!, base)
    expect(translated?.sourceLocale).toBe('en-US')
    expect(translated?.sections.some(section => section.id === 'config-api')).toBe(true)
    expect(translated?.sections.map(section => section.html).join('')).toContain('href="/docs/function/core/"')
    expect(await getDocumentPage({ slug: 'missing', locale: 'en-US' }, base)).toBeUndefined()
  })

  it('合并章节的旧地址保留当前语言的入口，搜索只收录新章节', async () => {
    for (const locale of ['zh-CN', 'en-US', 'ja-JP'] as const) {
      const oldFile = 'development/acp-agent-compatibility.md'
      const replacement = docLink('development/ai-acp.md', base, locale)
      const oldHref = docLink(oldFile, base, locale)
      const bookmarks = await getDocumentPage({
        slug: docSlug(oldFile),
        locale,
      }, base)
      expect(bookmarks?.sourceLocale).toBe(locale)
      expect(bookmarks?.sections.some(part => part.html.includes(`${replacement}#agent-compatibility`))).toBe(true)
      const entries = await searchIndex(base, locale)
      expect(entries.find(entry => entry.href === replacement)?.sourceLocale).toBe(locale)
      expect(entries.some(entry => entry.href === oldHref)).toBe(false)
    }
  })

  it.each(['zh-CN', 'en-US', 'ja-JP'] as const)('%s 按完整标识符定位到实际小节', async (locale) => {
    const entries = await searchIndex(base, locale)
    expect(entries.some(entry => /\/docs\/(?:en\/|ja\/)?design\//.test(entry.href))).toBe(false)
    const workflow = `${docLink('design/workflows.md', base, locale)}#members`
    expect(searchDocuments('CRUD', entries).map(entry => entry.href)).toContain(workflow)
    expect(entries.every(entry => entry.sourceLocale === locale && !entry.partialTranslation)).toBe(true)
    expect(new Set(entries.map(entry => entry.href)).size).toBe(entries.length)
    for (const [term, file, anchor] of [
      ['hai_runner_nodes', 'data/runner.md', 'table-hai-runner-nodes'],
      ['hai_scheduler_logs', 'data/scheduler.md', 'table-hai-scheduler-logs'],
      ['HAI_CACHE_KEYPREFIX', 'configuration/cache.md', 'configuration-entry'],
      ['runner.nodes()', 'function/runner.md', 'drain'],
    ]) {
      const results = searchDocuments(term, entries)
      const href = `${docLink(file, base, locale)}#${anchor}`
      expect(results.map(result => result.href), term).toContain(href)
      if (term.startsWith('hai_'))
        expect(results[0].href).toBe(href)
      const page = await getDocumentPage({
        slug: docSlug(file),
        locale,
      }, base)
      expect(page?.sections.some(section => section.id === anchor), href).toBe(true)
    }
  })

  it('各模块手册列出 API，已完成译文在索引中不再标为部分', async () => {
    const { sections } = await getNavigation()
    const reference = sections.find(section => section.id === 'reference')
    const modules = reference?.children?.find(section => section.id === 'function')?.children ?? []
    expect(modules.map(module => module.path)).toContain('function/tools.md')
    expect(modules.map(module => module.path)).toContain('function/credential.md')
    expect(modules).toHaveLength(26)
    for (const module of modules) {
      expect(module.children?.map(child => child.path)).toEqual([
        module.path.replace('function/', 'configuration/'),
        module.path.replace('function/', 'data/'),
      ])
      const document = await getDocument(module.path, base)
      expect(document?.sections.some(section => section.id === 'api-reference'), module.path).toBe(true)
      expect(document?.sections.some(section => section.html.includes('<table>')), module.path).toBe(true)
      for (const locale of ['en-US', 'ja-JP'] as const) {
        for (const section of ['configuration', 'data', 'function']) {
          const slug = docSlug(module.path.replace('function/', `${section}/`))
          const translated = await getDocumentPage({ slug, locale }, base)
          expect(translated?.sourceLocale, `${locale}/${slug}`).toBe(locale)
          if (section === 'function')
            expect(translated?.sections.some(part => part.id === 'api-reference'), `${locale}/${slug}`).toBe(true)
        }
      }
    }
    const entries = await searchIndex(base, 'en-US')
    expect(entries.find(entry => entry.href.endsWith('/function/core/'))?.partialTranslation).toBe(false)
    expect(entries.find(entry => entry.href.endsWith('/function/datapipe/'))).toMatchObject({
      sourceLocale: 'en-US',
      partialTranslation: false,
    })
  })
})
