import { expect, test } from '@playwright/test'

test('官网在根路径呈现，模板预览、导航、全文搜索与深链刷新可用', async ({ page, request }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://framework.hai-infra.com/')
  const brands = page.getByRole('link', { name: 'Hai Framework · 首页', exact: true })
  await expect(brands).toHaveCount(2)
  for (const brand of await brands.all()) {
    await expect(brand).toHaveAttribute('href', '/')
    const wordmark = brand.getByRole('img', { name: 'Hai' })
    await expect(wordmark).toHaveAttribute('src', '/hai.svg')
    await wordmark.evaluate(image => (image as HTMLImageElement).decode())
  }
  const icon = new URL('/favicon.svg', page.url()).href
  await expect(page.locator('link[rel="icon"]')).toHaveJSProperty('href', icon)
  expect((await request.get(icon)).headers()['content-type']).toContain('image/svg+xml')
  const hero = page.getByRole('region', { name: /构建 AI 全栈应用/ })
  await expect(hero.getByRole('heading', { level: 1 })).toBeVisible()
  const imagePath = '/guide-images/runtime-agent.zh-CN.png'
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `https://framework.hai-infra.com${imagePath}`)
  expect((await request.get(imagePath)).headers()['content-type']).toContain('image/png')
  const commands = [
    'pnpm dlx @h-ai/cli@latest create my-app --type fullstack --frontends web --defaults',
    'cd my-app',
    'pnpm dev',
  ]
  const terminal = hero.locator('.terminal-commands')
  await expect(terminal.locator('code')).toHaveText(commands)
  // 禁用剪贴板时也能直接选中三条命令，不能混入提示符或缩进。
  await terminal.selectText()
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(commands.join('\n'))
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await hero.getByRole('button', { name: '复制代码' }).click()
  await expect(hero.getByRole('button', { name: '已复制' })).toBeVisible()
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(commands.join('\n'))
  await expect(hero.getByRole('link', { name: '创建应用' })).toHaveAttribute('href', /\/docs\/getting-started\/?$/)
  await expect(hero.getByRole('link', { name: '浏览文档' })).toHaveAttribute('href', /\/docs\/?$/)
  await expect(hero.getByRole('link', { name: '接入一个包' })).toHaveAttribute('href', '/docs/getting-started/package/')
  const paths = page.getByRole('navigation', { name: '文档章节' }).getByRole('link')
  const chapters = [
    'overview',
    'getting-started/tutorial',
    'development',
    'reference',
    'operations',
    'governance',
  ]
  await expect(paths).toHaveCount(chapters.length)
  for (const [index, chapter] of chapters.entries()) {
    const href = `/docs/${chapter}/`
    await expect(paths.nth(index)).toHaveAttribute('href', href)
    expect((await request.get(href)).status()).toBe(200)
  }
  const stories = page.getByRole('region', { name: '框架核心能力' })
  await expect(stories.getByRole('article')).toHaveCount(3)
  for (const story of await stories.getByRole('article').all()) {
    const image = story.locator('img')
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveJSProperty('complete', true)
    expect(await image.evaluate(element => element.naturalWidth)).toBeGreaterThan(0)
    await expect(story.getByRole('link', { name: /查看原图/ })).toHaveAttribute('href', (await image.getAttribute('src'))!)
    const guides = story.locator('a[href^="/docs/"]')
    await expect(guides.first()).toBeVisible()
    for (const link of await guides.all())
      expect((await request.get((await link.getAttribute('href'))!)).status()).toBe(200)
  }
  const previews = page.locator('[data-template-preview]')
  await expect(previews).toHaveCount(4)
  for (const preview of await previews.all()) {
    const screenshot = preview.locator('img')
    await screenshot.scrollIntoViewIfNeeded()
    await expect(screenshot).toHaveJSProperty('complete', true)
    expect(await screenshot.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    const href = await preview.getByRole('link').getAttribute('href')
    const target = new URL(href!, page.url())
    expect(target.origin).toBe(new URL(page.url()).origin)
    expect(target.pathname).toMatch(/^\/(?:guide-images|template-previews)\//)
    expect((await request.get(target.href)).status()).toBe(200)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: testInfo.outputPath('website-home-overview.png'),
    fullPage: true,
  })
  await page.locator('#template-previews').evaluate(element => element.scrollIntoView({ block: 'start' }))
  await page.screenshot({
    path: testInfo.outputPath('website-templates-desktop.png'),
    fullPage: false,
  })
  const originalPage = page.waitForEvent('popup')
  await previews.first().getByRole('link').click()
  const original = await originalPage
  await expect(original).toHaveURL('/template-previews/fullstack-users.png')
  await original.close()
  await page.getByRole('button', { name: '搜索文档', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('maxAge')
  await expect(dialog.locator('.search-results a').first()).toBeVisible()
  await dialog.locator('.search-results a').filter({ hasText: '登录、密码' }).first().click()
  await expect(page).toHaveURL(url => url.pathname === '/docs/configuration/identity/')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('登录、密码')
  const sidebar = page.locator('.documentation-sidebar')
  await expect(sidebar.locator('.doc-chapter[open]')).toHaveCount(1)
  await expect(sidebar.locator('[data-doc-section="reference"]')).toHaveAttribute('open')
  await expect(sidebar.locator('[data-doc-section="configuration"]')).toHaveAttribute('open')
  await expect(sidebar.locator('[data-doc-section="function"]')).not.toHaveAttribute('open')
  await expect(sidebar.getByRole('link', { name: '身份、会话与安全策略' })).toHaveAttribute('aria-current', 'page')
  const onThisPage = page.getByRole('navigation', { name: '本页内容' })
  await onThisPage.getByRole('link', { name: '会话有效期与终端配额' }).click()
  await expect(page.locator('#会话有效期与终端配额')).toBeInViewport()
  await expect(page.locator('.site-header')).toBeInViewport()
  const image = page.locator('article img').first()
  await image.scrollIntoViewIfNeeded()
  await expect(image).toHaveJSProperty('complete', true)
  expect(await image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await page.screenshot({
    path: testInfo.outputPath('website-documentation.png'),
    fullPage: false,
  })
  await sidebar.locator('[data-doc-section="configuration"] > summary').click()
  await page.getByRole('button', { name: '搜索文档', exact: true }).click()
  await dialog.getByRole('searchbox').fill('maxAge')
  await dialog.locator('.search-results a').filter({ hasText: '登录、密码' }).first().click()
  await expect(sidebar.locator('[data-doc-section="configuration"]')).toHaveAttribute('open')
  await sidebar.locator('[data-doc-section="operations"] > summary').click()
  await sidebar.getByRole('link', { name: '发布、验收与回退' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('发布、验收与回退')
  await expect(sidebar.locator('.doc-chapter[open]')).toHaveCount(1)
  await expect(sidebar.locator('[data-doc-section="operations"]')).toHaveAttribute('open')
  await sidebar.locator('[data-doc-section="getting-started"] > summary').click()
  await sidebar.getByRole('link', { name: '创建应用并登录', exact: true }).click()
  await expect(page).toHaveURL('/docs/getting-started/')
  await expect(sidebar.getByRole('link', { name: '创建应用并登录', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.locator('article a[href$="/getting-started/tutorial/"]').click()
  await expect(page).toHaveURL('/docs/getting-started/tutorial/')
  await expect(sidebar.locator('[data-doc-section="tutorials"]')).toHaveAttribute('open')
  expect(errors).toEqual([])
})

test('三语首页和深色主题可切换并保留选择', async ({ page }, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: /语言|language|言語/i }).click()
  await page.getByRole('button', { name: /English/ }).click()
  await expect(page.getByRole('link', { name: 'Quick start', exact: true })).toHaveAttribute('href', /\/docs\/en\/getting-started\/?$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Build full-stack AI apps')
  await expect(page.getByRole('link', { name: 'Order console tutorial' })).toHaveAttribute('href', '/docs/en/getting-started/tutorial/')
  await expect(page.getByRole('link', { name: 'Run Hai Agent' })).toHaveAttribute('href', '/docs/en/function/agent/#quick-start')
  await expect(page.locator('#ai-agent img')).toHaveAttribute('src', '/guide-images/runtime-agent.en-US.png')
  await expect(page.getByRole('heading', { name: 'Application template previews' })).toBeAttached()
  await expect(page.getByRole('link', { name: 'Create an app', exact: true })).toHaveAttribute('href', /\/docs\/en\/getting-started\/?$/)
  await page.getByRole('button', { name: 'Select theme' }).click()
  await page.locator('[data-theme-option="dark"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('link', { name: 'Quick start', exact: true })).toBeVisible()
  await expect(page.locator('#ai-agent img')).toHaveAttribute('src', '/guide-images/runtime-agent.en-US.png')
  await expect(page.locator('#fullstack figure a')).toHaveAttribute('href', '/guide-images/fullstack-order.en-US.png')
  await expect(page.getByRole('link', { name: 'Permission flow' })).toHaveAttribute('href', '/guide-images/order-flow.en-US.svg')
  await page.screenshot({
    path: testInfo.outputPath('website-home-dark-en.png'),
    fullPage: false,
  })
  await page.getByRole('button', { name: /语言|language|言語/i }).click()
  await page.getByRole('button', { name: /日本語/ }).click()
  await expect(page.getByRole('link', { name: 'クイックスタート', exact: true })).toHaveAttribute('href', /\/docs\/ja\/getting-started\/?$/)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI フルスタック開発')
  await expect(page.getByRole('link', { name: '技術リファレンス' })).toHaveAttribute('href', '/docs/ja/reference/')
  await expect(page.locator('#clients img')).toHaveAttribute('src', '/guide-images/terminals.ja-JP.png')
  await expect(page.getByRole('heading', { name: 'アプリテンプレートのプレビュー' })).toBeAttached()
  await expect(page.getByRole('link', { name: 'アプリを作成', exact: true })).toHaveAttribute('href', /\/docs\/ja\/getting-started\/?$/)
  await page.reload()
  await expect(page.getByRole('link', { name: 'クイックスタート', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('AI フルスタック開発')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja-JP')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('#clients img')).toHaveAttribute('src', '/guide-images/terminals.ja-JP.png')
  await expect(page.locator('#clients figure a')).toHaveAttribute('href', '/guide-images/terminals.ja-JP.png')
  await page.screenshot({
    path: testInfo.outputPath('website-home-dark-ja.png'),
    fullPage: false,
  })
  await page.getByRole('link', { name: 'ネイティブアプリをビルド' }).click()
  await expect(page).toHaveURL('/docs/ja/getting-started/build/#native-builds')
  await expect(page.getByRole('heading', { name: 'ネイティブビルドとオフラインの前提' })).toBeInViewport()
})

test('液态玻璃主题刷新后保留，文档搜索浮层可用', async ({ page }, testInfo) => {
  await page.goto('/')
  const themeSelector = page.getByRole('button', { name: '选择主题' })
  await themeSelector.click()
  await page.getByRole('button', { name: '液态玻璃' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
  await expect(themeSelector).toBeEnabled()
  await page.screenshot({
    path: testInfo.outputPath('website-home-liquid-glass.png'),
  })

  await page.goto('/docs/configuration/runtime/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({
    path: testInfo.outputPath('website-docs-liquid-glass.png'),
  })
  await page.getByRole('button', { name: '搜索文档', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('maxAge')
  await expect(dialog.locator('.search-results a').first()).toBeVisible()
  await expect(page.locator('[data-site-search] .hai-modal__backdrop')).toHaveCSS('backdrop-filter', 'blur(9px)')
  await page.screenshot({
    path: testInfo.outputPath('website-search-liquid-glass.png'),
  })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await themeSelector.click()
  await expect(page.getByRole('button', { name: '液态玻璃' })).toHaveAttribute('aria-pressed', 'true')
  await page.screenshot({
    path: testInfo.outputPath('website-theme-liquid-glass-mobile.png'),
    animations: 'disabled',
  })
})

test('OpenTelemetry 手册三语深链、窄屏、搜索及存储说明可访问', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [prefix, locale] of [
    ['', 'zh-CN'],
    ['en/', 'en-US'],
    ['ja/', 'ja-JP'],
  ]) {
    const base = `/docs/${prefix}`
    await page.goto(`${base}operations/tracing/#settings`)
    const article = page.locator('article')
    await expect(article).toHaveAttribute('lang', locale)
    await expect(article).toContainText('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT')
    await expect(article.locator('#settings')).toHaveCount(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const ai = await request.get(`${base}function/ai/`)
    expect(await ai.text()).toContain('schema-setup')
    const runner = await request.get(`${base}data/runner/`)
    expect(await runner.text()).toContain('1970-01-01T00:00:00.000Z')
    const search = await request.get(prefix
      ? `${base}search-index.json`
      : '/search-index.json')
    expect(await search.text()).toContain('operations/tracing')
  }
})

test('文档切换保留章节与共享锚点，目录和搜索使用当前语言', async ({ page, request }) => {
  const docs = '/docs'
  const english = await request.get(`${docs}/en/function/core/`)
  expect(await english.text()).toContain('lang="en-US"')
  const retired = await request.get(`${docs}/function/core.en/`)
  expect(retired.status()).toBe(404)
  await page.goto(`${docs}/function/core/#config-api`)
  const picker = page.getByRole('button', { name: /语言|language|言語/i })
  await picker.click()
  await page.getByRole('button', { name: /English/ }).click()
  await expect(page).toHaveURL(`${docs}/en/function/core/#config-api`)
  await expect(page.locator('article')).toHaveAttribute('lang', 'en-US')
  await expect(page.locator('.document-translation-note')).toHaveCount(0)
  const sidebar = page.locator('.documentation-sidebar')
  await expect(sidebar.locator('[data-doc-section="reference"] > summary')).toHaveText('Technical reference')
  await expect(sidebar.locator('[data-doc-section="function"] > summary')).toHaveText('Browse packages')
  await expect(sidebar.locator('[data-doc-section="function-module-core"]').getByRole('link', { name: 'Setup and API' })).toHaveAttribute('aria-current', 'page')
  await picker.click()
  await page.getByRole('button', { name: /日本語/ }).click()
  await expect(page).toHaveURL(`${docs}/ja/function/core/#config-api`)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja-JP')
  await expect(page.locator('article')).toHaveAttribute('lang', 'ja-JP')
  await expect(sidebar.locator('[data-doc-section="reference"] > summary')).toHaveText('技術リファレンス')
  await expect(sidebar.locator('[data-doc-section="function"] > summary')).toHaveText('パッケージ別')
  const searchIndex = page.waitForResponse(response => response.url().endsWith('/docs/ja/search-index.json'))
  await page.locator('.search-trigger').click()
  expect((await searchIndex).ok()).toBe(true)
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('hai_runner_nodes')
  const result = dialog.locator('.search-results a').first()
  await expect(result).toHaveAttribute('href', /\/ja\/data\/runner\/?#table-hai-runner-nodes$/)
  await result.click()
  await expect(page).toHaveURL(`${docs}/ja/data/runner/#table-hai-runner-nodes`)
  await expect(page.getByRole('heading', { name: 'hai_runner_nodes', exact: true })).toBeInViewport()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'hai_runner_nodes', exact: true })).toBeInViewport()
  await expect(page.locator('.documentation-sidebar [aria-current="page"]')).toBeInViewport()
  await expect(page.locator('article')).toHaveAttribute('lang', 'ja-JP')
  await expect(page.locator('.document-translation-note')).toHaveCount(0)
  await picker.click()
  await page.getByRole('button', { name: /简体中文/ }).click()
  await expect(page).toHaveURL(`${docs}/data/runner/#table-hai-runner-nodes`)
  await page.setViewportSize({ width: 390, height: 844 })
  const mobile = page.locator('.mobile-doc-navigation')
  await mobile.locator(':scope > summary').click()
  const runner = mobile.locator('[data-doc-section="function-module-runner"]')
  await expect(runner).toHaveAttribute('open')
  await expect(runner.locator('[aria-current="page"]')).toBeInViewport()
  await runner.getByRole('link', { name: '接入和 API' }).click()
  await expect(page).toHaveURL(`${docs}/function/runner/`)
  await expect(mobile).not.toHaveAttribute('open')
  await mobile.locator(':scope > summary').click()
  await runner.getByRole('link', { name: '配置', exact: true }).click()
  await expect(page).toHaveURL(`${docs}/configuration/runner/`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  for (const path of ['configuration/runtime', 'function/reldb']) {
    await page.goto(`${docs}/ja/${path}/`)
    await expect(page.locator('article')).toHaveAttribute('lang', 'ja-JP')
    await expect(page.locator('.document-translation-note')).toHaveCount(0)
  }
})

test('从手册首页接入 Cache，能从最小示例继续查找 Redis 配置', async ({ page }) => {
  await page.goto('/docs/')
  const article = page.locator('article')
  await article.getByRole('link', { name: '接入一个包', exact: true }).first().click()
  await expect(page).toHaveURL('/docs/getting-started/package/')
  await article.getByRole('link', { name: '最小示例' }).click()
  await expect(page).toHaveURL('/docs/function/cache/#quick-start')
  await expect(article.getByRole('heading', { name: '快速开始', exact: true })).toBeInViewport()
  await expect(article.locator('pre').filter({ hasText: 'cache miss' }).first()).toContainText('Alice')
  await article.getByRole('link', { name: 'Redis 配置', exact: true }).first().click()
  await expect(page).toHaveURL('/docs/configuration/cache/')
  await expect(article).toContainText('keyPrefix')
})

test('IAM 三份手册切换语言时保留章节并在窄屏可读', async ({ page }) => {
  const chapters = [
    { section: 'configuration', anchor: 'configuration-fields' },
    { section: 'function', anchor: 'api-reference' },
    { section: 'data', anchor: 'cache-iam-otp' },
  ]
  for (const { section, anchor } of chapters) {
    await page.goto(`/docs/ja/${section}/iam/#${anchor}`)
    const article = page.locator('article')
    const target = article.locator(`#${anchor}`)
    await expect(article).toHaveAttribute('lang', 'ja-JP')
    await expect(target).toHaveCount(1)
    await expect(page.locator('.document-translation-note')).toHaveCount(0)

    const picker = page.getByRole('button', { name: /语言|language|言語/i })
    await picker.click()
    await page.getByRole('button', { name: /English/ }).click()
    await expect(page).toHaveURL(`/docs/en/${section}/iam/#${anchor}`)
    await expect(article).toHaveAttribute('lang', 'en-US')
    await expect(target).toHaveCount(1)
    await expect(page.locator('.document-translation-note')).toHaveCount(0)

    await picker.click()
    await page.getByRole('button', { name: /简体中文/ }).click()
    await expect(page).toHaveURL(`/docs/${section}/iam/#${anchor}`)
    await expect(article).toHaveAttribute('lang', 'zh-CN')
    await expect(target).toHaveCount(1)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  for (const { section } of chapters) {
    await page.goto(`/docs/${section}/iam/`)
    await expect(page.locator('article').getByRole('heading', { level: 1 })).toContainText('@h-ai/iam')
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width).toBeLessThanOrEqual(390)
  }

  await page.goto('/docs/function/iam/')
  for (const diagramName of ['function-iam-login.svg', 'function-iam-refresh.svg']) {
    const diagram = page.locator(`article img[src$="${diagramName}"]`)
    await expect.poll(() => diagram.evaluate((element) => {
      const image = element as HTMLImageElement
      image.scrollIntoView({ block: 'center' })
      return image.complete && image.naturalWidth > 0 && image.width <= 390
    })).toBe(true)
  }
})

test('分组配置目录、接口配置代码与账号操作图在桌面和手机可读', async ({ page }, testInfo) => {
  await page.goto('/docs/configuration/http/')
  const sidebar = page.locator('.documentation-sidebar')
  const policyLink = sidebar.getByRole('link', { name: '请求来源、时段与接口加密', exact: true })
  await expect(policyLink).toBeVisible()
  await policyLink.click()
  await expect(page).toHaveURL('/docs/configuration/request-access/')
  await expect(policyLink).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('article code').filter({ hasText: 'days: [1], start:' }).first()).toHaveText('days: [1], start: \'22:00\', end: \'02:00\'')
  await expect(sidebar.locator('[data-doc-section="configuration"]')).toHaveAttribute('open')
  const encryption = page.getByRole('heading', { level: 3, name: /^2\.4 外部接口/ })
  await page.getByRole('navigation', { name: '本页内容' }).getByRole('link', { name: /^2\.4 外部接口/ }).click()
  await expect(encryption).toBeInViewport()
  await page.reload()
  await expect(encryption).toBeInViewport()
  const policyCode = page.locator('article .hai-md-code-block').filter({
    has: page.locator('code.language-yaml'),
  }).first()
  await expect(policyCode.locator('code span[style*="color:"]').first()).toBeAttached()
  await expect(page.locator('article img[src*="request-access-"]')).toHaveCount(0)
  await encryption.scrollIntoViewIfNeeded()
  await page.screenshot({
    path: testInfo.outputPath('website-request-access-desktop.png'),
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText('文档目录', { exact: true }).click()
  const mobile = page.locator('.mobile-doc-navigation')
  await expect(mobile.getByRole('link', { name: '请求来源、时段与接口加密', exact: true })).toHaveAttribute('aria-current', 'page')
  await mobile.getByRole('link', { name: '身份、会话与安全策略', exact: true }).click()
  await expect(mobile).not.toHaveAttribute('open')
  const accountImages = page.locator('article img[src*="account-"]')
  await expect(accountImages).toHaveCount(5)
  for (const image of await accountImages.all()) {
    await image.scrollIntoViewIfNeeded()
    await expect(image).toHaveJSProperty('complete', true)
    expect(await image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.getByRole('heading', { name: '系统管理员统一管理账号', exact: true }).scrollIntoViewIfNeeded()
  await page.screenshot({
    path: testInfo.outputPath('website-account-guide-mobile.png'),
  })
})

test('代码示例高亮，复制保留空行和缩进，深色主题和窄屏可读', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/docs/configuration/runtime/')
  const yaml = page.locator('.hai-md-code-block').filter({
    has: page.locator('code.language-yaml'),
  }).first()
  await yaml.scrollIntoViewIfNeeded()
  const original = await yaml.locator('code').textContent()
  expect(original).toContain('logging:')
  const token = yaml.locator('code span[style*="color:"]').first()
  await expect(token).toBeAttached()
  expect(await token.evaluate(element => getComputedStyle(element).color)).not.toBe(await yaml.locator('code').evaluate(element => getComputedStyle(element).color))
  await yaml.locator('[data-copy-code]').click()
  // Windows 剪贴板会把换行转为 CRLF；只统一行尾，其余代码与缩进逐字核对。
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(original?.replaceAll('\r\n', '\n'))
  await page.screenshot({
    path: testInfo.outputPath('website-yaml-highlight.png'),
  })
  await page.getByRole('button', { name: '选择主题' }).click()
  await page.locator('[data-theme-option="dark"]').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await yaml.scrollIntoViewIfNeeded()
  await page.screenshot({
    path: testInfo.outputPath('website-yaml-highlight-dark.png'),
  })
  await page.goto('/docs/configuration/delivery/')
  const powershell = page.locator('code.language-powershell').first()
  await powershell.scrollIntoViewIfNeeded()
  await expect(powershell.locator('span[style*="color:"]').first()).toBeAttached()
  await page.setViewportSize({ width: 390, height: 844 })
  await powershell.scrollIntoViewIfNeeded()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.screenshot({
    path: testInfo.outputPath('website-command-highlight-mobile.png'),
  })

  await page.goto('/docs/function/core/')
  const typescript = page.locator('article .hai-md-code-block').filter({
    has: page.locator('code.language-ts'),
    hasText: 'const runtime = core.module.createRuntime([',
  })
  await expect(typescript.locator('code span[style*="color:"]').first()).toBeAttached()
  const source = await typescript.locator('code').textContent()
  expect(source).toContain('\n\ntry {\n  // ')
  await typescript.locator('[data-copy-code]').click()
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n')).toBe(source)
})

test('配置流程图可加载、保留比例，手机端可以打开原图阅读', async ({ page }) => {
  await page.goto('/docs/configuration/data/')
  const diagram = page.locator('article img[src$="storage-private-download.svg"]')
  // Markdown 水合可能换掉预渲染节点，每次检查都定位当前图片并触发懒加载。
  await expect.poll(() => diagram.evaluate((element) => {
    const image = element as HTMLImageElement
    image.scrollIntoView({ block: 'center' })
    return { complete: image.complete, width: image.naturalWidth }
  })).toEqual({ complete: true, width: 1080 })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(diagram).toBeVisible()
  expect(await diagram.evaluate(element => element.getBoundingClientRect().width)).toBeLessThanOrEqual(390)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await diagram.locator('..').click()
  await expect(page).toHaveURL('/guide-images/storage-private-download.svg')
})

test('浏览器默认字号放大到 200% 后首页和三语手册可阅读，键盘搜索关闭后焦点返回', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  // 改浏览器首选字号才能同时触发媒体查询，给根元素写样式无法覆盖这个场景。
  const session = await page.context().newCDPSession(page)
  await session.send('Page.setFontSizes', {
    fontSizes: { standard: 32 },
  })
  for (const prefix of ['', 'en/', 'ja/']) {
    await page.goto(`/docs/${prefix}governance/verification/#production-release`)
    await expect(page.locator('html')).toHaveCSS('font-size', '32px')
    await expect(page.locator('article #production-release')).toBeAttached()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    // 服务端先输出按钮，顶栏完成挂载、解除 inert 后才能接收键盘输入。
    const search = page.locator('.header-actions:not([inert]) .search-trigger')
    await expect(search).toBeInViewport({ ratio: 1 })
    await search.press('Enter')
    await expect(page.getByRole('searchbox')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(search).toBeFocused()
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: /语言|language|言語/i }).click()
  await page.getByRole('button', { name: /English/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Build full-stack AI apps')
  await expect(page.locator('html')).toHaveCSS('font-size', '32px')
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 320, height: 844 })
  await expect(page.locator('.site-footer .brand img')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
})

test('390像素官网预览和文档可操作，不出现整页横向溢出', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/docs/configuration/delivery/')
  await page.getByText('文档目录', { exact: true }).click()
  await page.locator('.mobile-doc-navigation').getByRole('link', { name: '数据库、缓存、文件与文本' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('数据库、缓存')
  await expect(page.locator('.mobile-doc-navigation')).not.toHaveAttribute('open')
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }))
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1)
  await page.screenshot({
    path: testInfo.outputPath('website-mobile.png'),
    fullPage: false,
  })
  await page.goto('/')
  for (const screenshot of await page.locator('main img').all()) {
    await screenshot.scrollIntoViewIfNeeded()
    await expect(screenshot).toHaveJSProperty('complete', true)
    expect(await screenshot.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: testInfo.outputPath('website-home-mobile-overview.png'),
    fullPage: true,
  })
  await page.locator('#template-previews').evaluate(element => element.scrollIntoView({ block: 'start' }))
  await page.screenshot({
    path: testInfo.outputPath('website-templates-mobile.png'),
    fullPage: false,
  })
  await page.getByRole('link', { name: '浏览文档' }).click()
  await expect(page).toHaveURL('/docs/')
  const manual = page.locator('article')
  await expect(manual.getByRole('img')).toHaveAttribute('src', '/guide-images/terminals.zh-CN.png')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await manual.getByRole('link', { name: '查询订单金额' }).click()
  await expect(page).toHaveURL('/docs/getting-started/acp-tools/#order-chat')
  await expect(manual.getByRole('heading', { name: '让模型调用同一个工具' })).toBeInViewport()
})

test('搜索索引故障只提示一次，明确重试后恢复', async ({ page }) => {
  let requests = 0
  await page.route('**/search-index.json', async (route) => {
    requests++
    if (requests === 1)
      await route.fulfill({ status: 503, body: '' })
    else
      await route.continue()
  })
  await page.goto('/')
  await page.getByRole('button', { name: '搜索文档', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(page.getByRole('alert')).toContainText('文档搜索暂时不可用')
  await page.waitForTimeout(500)
  expect(requests).toBe(1)
  await dialog.getByRole('button', { name: '重新加载' }).click()
  await dialog.getByRole('searchbox').fill('maxAge')
  await expect(dialog.locator('.search-results a').first()).toBeVisible()
  expect(requests).toBe(2)
})

test('设计规范的三语章节、布局与交互实例在窄屏可读，图片可解码', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const article = page.locator('article')
  for (const locale of ['', 'en/', 'ja/']) {
    const root = `/design/${locale}`
    await page.goto(root)
    for (const id of [
      'layout',
      'visual',
      'examples',
      'navigation',
      'lists',
      'forms',
      'feedback',
      'review',
    ])
      await expect(article.locator(`#${id}`)).toBeAttached()
    await expect(article.getByRole('link', { name: /Fluent 2/ }).first()).toBeAttached()
    for (const slug of ['layouts', 'interactions']) {
      const target = `${root}${slug}/`
      await article.locator(`a[href="${target}"]`).first().click()
      await expect(page).toHaveURL(target)
      const count = slug === 'layouts'
        ? 16
        : 24
      await expect(article.locator(`tbody a[href^="/ui/${locale}"]`)).toHaveCount(count)
      for (const summary of await article.locator('details.design-reference > summary').all())
        await summary.click()
      const images = article.locator('.design-reference img')
      await expect(images.first()).toBeAttached()
      for (const image of await images.all()) {
        await image.scrollIntoViewIfNeeded()
        await image.evaluate(node => node.decode())
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await page.goto(root)
    }
  }
})
