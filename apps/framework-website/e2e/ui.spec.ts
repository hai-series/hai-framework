import { Buffer } from 'node:buffer'
import { expect, test } from '@playwright/test'

test('UI 一级菜单、参数、事件、配置与多语言链接使用同一组件', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await page.locator('.main-nav').getByRole('link', { name: 'UI 组件' }).click()
  await page.getByPlaceholder('搜索组件或用途').fill('Button')
  await page.locator('aside').getByRole('link', { name: '按钮 Button', exact: true }).click()
  const example = page.locator('[data-preview="Button"]').getByRole('button')
  await expect(example).toHaveClass(/btn-primary/)
  await page.getByLabel('variant', { exact: true }).selectOption('success')
  await expect(example).toHaveClass(/btn-success/)
  await page.getByLabel('children', { exact: true }).fill('Try')
  await expect(example).toHaveText('Try')
  await example.click()
  await page.getByRole('button', { name: '复制代码' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('variant={"success"}')
  await page.getByRole('button', { name: /操作记录/ }).click()
  await expect(page.getByText(/^\d+ · onclick$/)).toBeVisible()
  await page.getByLabel('disabled', { exact: true }).check()
  await expect(example).toBeDisabled()
  await page.getByRole('button', { name: '重置' }).click()
  await expect(example).toBeEnabled()
  await page.getByRole('link', { name: '完整配置' }).click()
  await expect(page.locator('#api')).toContainText('Snippet')
  await page.getByRole('button', { name: /语言|language|言語/i }).click()
  await page.getByRole('button', { name: /English/ }).click()
  await expect(page).toHaveURL(/\/ui\/en\/button\/#api$/)
  await page.reload()
  await expect(page.locator('#api')).toContainText('Full configuration')
  await page.locator('.search-trigger').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('searchbox').fill('DataTable')
  await dialog.getByRole('link', { name: /UI · DataTable/ }).click()
  await expect(page).toHaveURL(/\/ui\/en\/data-table\/$/)
  await expect(page.locator('[data-preview] table')).toContainText('Yuki')
})

test('组件目录显示本地名称和代码名，桌面和手机均可按当前语言筛选', async ({ page }) => {
  for (const [locale, label] of [
    ['', '分栏面板'],
    ['en/', 'Split pane'],
    ['ja/', '分割ペイン'],
  ]) {
    await page.goto(`/ui/${locale}`)
    const nav = page.locator('aside')
    await expect(nav.getByRole('link', { name: `${label} SplitPane`, exact: true })).toBeVisible()
    await expect(page.locator('.content').getByRole('link', { name: `${label} SplitPane` })).toBeVisible()
    if (locale === 'en/')
      await expect(nav.getByRole('link', { name: 'Avatar', exact: true })).toBeVisible()
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('.mobile-menu').click()
    expect(await nav.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    await nav.getByRole('searchbox').fill(label)
    await nav.getByRole('link', { name: `${label} SplitPane`, exact: true }).click()
    await expect(page).toHaveURL(`/ui/${locale}split-pane/`)
    await page.setViewportSize({ width: 1280, height: 900 })
  }
})

test('预览和完整配置按组件解释参数，三种语言共用代码名', async ({ page }) => {
  for (const [locale, width, children, title, wrap] of [
    ['', '首栏宽度', '右栏内容', '工作区标题', '自动换行'],
    [
      'en/',
      'First pane width',
      'Second pane content',
      'Workspace title',
      'Word wrap',
    ],
    [
      'ja/',
      '先頭ペインの幅',
      '第2ペインの内容',
      'ワークスペースのタイトル',
      '折り返し',
    ],
  ]) {
    await page.goto(`/ui/${locale}split-pane/`)
    const control = (key: string) => page.locator('.control').filter({
      has: page.getByLabel(key, { exact: true }),
    })
    await expect(control('width')).toContainText(width)
    await expect(control('width').getByRole('spinbutton')).toHaveAccessibleDescription(new RegExp(width))
    await expect(control('children')).toContainText(children)
    await expect(page.locator('#api tr').filter({ hasText: 'bind:width' })).toContainText(width)
    await page.goto(`/ui/${locale}code-workspace/`)
    await expect(control('label')).toContainText(title)
    await expect(control('options.wordWrap')).toContainText(wrap)
    const options = page.locator('#api tr').filter({ hasText: 'CodeWorkspaceDisplay' })
    await options.locator('summary').click()
    await expect(options).toContainText(wrap)
    await page.setViewportSize({ width: 375, height: 812 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    await page.setViewportSize({ width: 1280, height: 900 })
  }
})

test('分栏支持指针、键盘、分别收起两侧和恢复草稿', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/ui/layouts/#auth')
  const demo = page.locator('[data-layout-example="auth"]')
  const bar = demo.getByRole('separator')
  await expect(bar).toBeVisible()
  const username = demo.locator('#login-username')
  await username.fill('layout-draft')
  const before = Number(await bar.getAttribute('aria-valuenow'))
  const pos = (await bar.boundingBox())!
  await page.mouse.move(pos.x + pos.width / 2, pos.y + 100)
  await page.mouse.down()
  await page.mouse.move(pos.x + pos.width / 2 - 45, pos.y + 100, { steps: 4 })
  await page.mouse.up()
  await expect(bar).toHaveAttribute('aria-valuenow', String(before - 45))
  await bar.press('ArrowRight')
  await expect(bar).toHaveAttribute('aria-valuenow', String(before - 37))
  for (const side of ['first', 'second']) {
    const button = demo.locator(`[data-toggle-pane="${side}"]`)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(bar).toBeHidden()
    await button.click()
    await expect(username).toHaveValue('layout-draft')
    await expect(bar).toHaveAttribute('aria-valuenow', String(before - 37))
  }
  await bar.dblclick({
    position: { x: 4, y: 100 },
  })
  await expect(bar).toHaveAttribute('aria-valuenow', String(before))
  // 在同一帧内缩窄容器，覆盖 ResizeObserver 更新前仍保留桌面分栏的情况。
  expect(await demo.evaluate((element) => {
    element.style.width = '390px'
    const overflow = element.scrollWidth - element.clientWidth
    element.style.removeProperty('width')
    return overflow
  })).toBeLessThanOrEqual(1)
  await demo.getByRole('button', { name: '注册', exact: true }).click()
  await expect(demo.locator('input[type="password"]')).toHaveCount(2)
  await demo.getByRole('button', { name: '找回密码', exact: true }).click()
  await expect(demo.locator('input[type="email"]')).toBeVisible()
  await demo.getByRole('button', { name: '重置密码', exact: true }).click()
  await expect(demo.locator('input[type="password"]')).toHaveCount(2)
  await page.locator('#admin').click()
  await page.locator('[data-layout-example="admin"]').getByRole('button', { name: '设置' }).click()
  await expect(page.locator('[data-layout-example="admin"]').getByRole('button', { name: '通知' })).toBeVisible()
})

test('设置页切换长短表单时分隔线始终抵达底部，窄屏时隐藏', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/ui/layouts/#settings')
  const demo = page.locator('[data-layout-example="settings"]')
  const bar = demo.getByRole('separator')
  await expect(bar).toBeVisible()
  for (const name of ['我的账户', '外观', '通知']) {
    await demo.getByRole('button', { name, exact: true }).click()
    const gap = await demo.evaluate((frame) => {
      const divider = frame.querySelector('[role="separator"]')!
      return frame.getBoundingClientRect().bottom - divider.getBoundingClientRect().bottom
    })
    // 只保留预览外框的一像素边线。
    expect(Math.abs(gap), name).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(bar).toBeHidden()
  await expect(demo.getByRole('button', { name: '保存' })).toBeVisible()
})

test('窄屏保留列表与返回位置，App 详情隐藏导航，示例不撑宽页面', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ui/layouts/#inbox')
  const item = page.locator('[data-master-list] button').first()
  await item.click()
  await expect(item).toBeHidden()
  await page.getByRole('button', { name: '返回列表' }).click()
  await expect(item).toBeFocused()
  await page.locator('#mobile').click()
  const phone = page.locator('[data-layout-example="mobile"]')
  await phone.getByRole('button', { name: '设计评审' }).click()
  await expect(phone.getByText('我的账户')).toBeHidden()
  await phone.getByRole('button', { name: '返回' }).click()
  await expect(phone.getByText('我的账户')).toBeVisible()
  for (const section of ['auth', 'admin', 'settings', 'portal']) {
    await page.locator(`#${section}`).click()
    await expect(page.locator(`[data-layout-example="${section}"] > :not(.skeleton)`).first()).toBeVisible()
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  }
})

test('旧书签进入新组件页，分栏操作更新配置，弹窗可以重复打开', async ({ page }) => {
  await page.goto('/docs/ja/function/ui/#component-datatable')
  await expect(page).toHaveURL('/ui/ja/data-table/')
  await expect(page.locator('[data-preview="DataTable"] table')).toBeVisible()
  await page.goto('/ui/split-pane/')
  const divider = page.locator('[data-preview] [role="separator"]')
  await divider.press('ArrowRight')
  await expect(page.getByLabel('width', { exact: true })).toHaveValue('248')
  await page.locator('[data-toggle-pane="second"]').click()
  await expect(page.getByLabel('collapsed', { exact: true })).toHaveValue('second')
  await expect(page.locator('.content pre')).toContainText('collapsed={"second"}')
  await page.goto('/ui/modal/')
  const dialog = page.getByRole('dialog')
  for (let count = 0; count < 2; count++) {
    await page.getByRole('button', { name: '打开示例' }).click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
})

test('布局内可进入组件配置，消息操作使用当前输入并且只展示一次', async ({ page }) => {
  await page.goto('/ui/en/layouts/#settings')
  await page.locator('.content').getByRole('link', { name: 'SettingsLayout' }).click()
  await expect(page).toHaveURL('/ui/en/settings-layout/')
  await page.goto('/ui/toast-container/')
  await page.getByLabel('message', { exact: true }).fill('Preview update')
  await expect(page.locator('.content pre')).toContainText('ui.toast.success("Preview update")')
  await page.getByRole('button', { name: '打开示例' }).click()
  await expect(page.getByText('Preview update', { exact: true })).toHaveCount(1)
})

test('列表详情的内容可编辑，选择和返回同步到参数和代码', async ({ page }) => {
  await page.goto('/ui/master-detail/')
  await page.getByRole('button', { name: '手机', exact: true }).click()
  await page.getByLabel('detail', { exact: true }).fill('Selected item')
  await page.locator('[data-preview] [data-master-list] button').click()
  await expect(page.getByLabel('active', { exact: true })).toBeChecked()
  await expect(page.locator('[data-preview] [data-master-detail]')).toContainText('Selected item')
  await expect(page.locator('.content pre')).toContainText('Selected item')
  await page.getByRole('button', { name: '返回列表' }).click()
  await expect(page.getByLabel('active', { exact: true })).not.toBeChecked()
})

test('Progress 本地演示预览、重新确认和分批完成，不访问凭证接口', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/credentials'))
      requests.push(request.method())
  })
  await page.goto('/ui/progress/')
  const demo = page.locator('[data-preview="Progress"]')
  await demo.getByRole('button', { name: '预览重加密' }).click()
  await expect(demo).toContainText('v1 → v2')
  await demo.getByRole('button', { name: '取消' }).click()
  await demo.getByRole('button', { name: '预览重加密' }).click()
  await demo.getByRole('button', { name: '确认重加密' }).click()
  await expect(demo.getByRole('progressbar')).toHaveAttribute('max', '230')
  await expect(demo.getByRole('progressbar')).toHaveAttribute('value', '230')
  await demo.getByRole('button', { name: '重置演示' }).click()
  await expect(demo.getByRole('progressbar')).toHaveAttribute('value', '66')
  expect(requests).toEqual([])
})

test('TableToolbar 凭证示例区分筛选草稿、已提交查询和当前页', async ({ page }) => {
  await page.goto('/ui/table-toolbar/')
  const demo = page.locator('[data-preview="TableToolbar"]')
  const table = demo.getByRole('table')
  await expect(table).toContainText('office')
  await demo.getByRole('button', { name: '下一页' }).click()
  await expect(table).toContainText('reports-ci')
  await demo.getByRole('button', { name: /展开筛选/ }).click()
  await demo.getByLabel('服务类型', { exact: true }).selectOption('postgresql')
  const input = demo.getByPlaceholder('搜索凭证 ID')
  await input.fill('reports')
  await expect(table).toContainText('reports-ci')
  await input.press('Enter')
  await expect(table).toContainText('reports-backup')
  await expect(table).not.toContainText('reports-ci')
  await expect(demo.getByRole('button', { name: '下一页' })).toBeDisabled()
  await demo.getByRole('button', { name: '重置' }).click()
  await expect(input).toHaveValue('')
  await expect(table).toContainText('office')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('AuthPanel 本地演示切换 LDAP 目录、取消和确认绑定，只记录事件名', async ({ page }) => {
  await page.goto('/ui/auth-panel/')
  const demo = page.locator('[data-preview="AuthPanel"]')
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST')
      requests.push(request.url())
  })
  const password = 'fictional-demo-input'
  async function startLink() {
    await demo.getByRole('button', { name: '企业账号', exact: true }).click()
    const input = demo.locator('input[type="password"]')
    await input.fill(password)
    await demo.getByLabel('企业目录').selectOption('partners')
    await expect(input).toHaveValue('')
    await demo.locator('#login-username').fill('alex')
    await input.fill(password)
    await input.press('Enter')
    await expect(demo.locator('#bind-password')).toBeVisible()
  }
  await startLink()
  await demo.locator('#bind-password').fill(password)
  await demo.getByRole('button', { name: '取消' }).click()
  await expect(demo.locator('#login-username')).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await startLink()
  const local = demo.locator('#bind-password')
  await expect(local).toHaveValue('')
  await local.fill(password)
  await local.press('Enter')
  await expect(demo.locator('#login-username')).toBeVisible()
  await page.getByRole('button', { name: /操作记录/ }).click()
  await expect(page.getByText(/^\d+ · bindExternal$/)).toHaveCount(1)
  await expect(page.getByText(/^\d+ · onauthenticated$/)).toHaveCount(1)
  await expect(page.locator('body')).not.toContainText(password)
  expect(requests).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('原型目录展示只读表单，切换不存在的页面时移除旧内容', async ({ page }) => {
  await page.goto('/ui/prototype-preview/')
  const preview = page.locator('[data-preview="PrototypePreview"]')
  await expect(preview.locator('input')).toBeDisabled()
  await expect(preview.locator('button')).toBeDisabled()
  await page.getByLabel('pageId', { exact: true }).fill('missing')
  await expect(preview.locator('input')).toHaveCount(0)
  await page.getByLabel('pageId', { exact: true }).fill('form')
  await expect(preview.locator('input')).toBeDisabled()
})

test('自定义主题可跨组件恢复，离开 UI 目录时还原全站样式', async ({ page }) => {
  await page.goto('/ui/')
  await page.getByRole('button', { name: '自定义主题' }).click()
  const input = page.getByLabel('HEX', { exact: true })
  await input.fill('#176')
  await input.blur()
  await expect(input).toHaveValue('#117766')
  await page.getByRole('button', { name: '直角', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.locator('aside').getByRole('link', { name: '按钮 Button', exact: true }).click()
  const demo = page.locator('[data-preview="Button"] button')
  await expect(demo).toHaveCSS('background-color', 'rgb(17, 119, 102)')
  await expect(demo).toHaveCSS('border-radius', '0px')
  await page.reload()
  await expect(demo).toHaveCSS('background-color', 'rgb(17, 119, 102)')
  await page.locator('.main-nav').getByRole('link', { name: '首页' }).click()
  await expect(page.locator('.ui-shell')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.style.getPropertyValue('--color-primary'))).toBe('')
  await page.setViewportSize({ width: 375, height: 810 })
  await page.goto('/ui/button/')
  await page.getByRole('button', { name: '自定义主题' }).click()
  await input.fill('invalid')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(demo).toHaveCSS('background-color', 'rgb(17, 119, 102)')
  await page.getByRole('button', { name: '恢复默认主题' }).click()
  await page.reload()
  await expect(demo).not.toHaveCSS('background-color', 'rgb(17, 119, 102)')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})

test('四类分栏的手柄可换位置或隐藏，固定宽度时仍能收起并恢复', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  for (const slug of [
    'split-pane',
    'master-detail',
    'auth-shell',
    'settings-layout',
  ]) {
    await page.goto(`/ui/${slug}/`)
    const demo = page.locator('[data-preview]')
    const bar = demo.getByRole('separator')
    const handle = demo.locator('[data-toggle-pane="first"]')
    await expect(bar).toHaveAttribute('tabindex', '0')
    const position = page.getByLabel('handlePosition', { exact: true })
    await position.selectOption('top')
    const top = await handle.evaluate(node => node.getBoundingClientRect().top - node.closest('[data-handle-position]')!.getBoundingClientRect().top)
    await position.selectOption('bottom')
    expect(await handle.evaluate(node => node.getBoundingClientRect().top - node.closest('[data-handle-position]')!.getBoundingClientRect().top)).toBeGreaterThan(top)
    await page.getByLabel('resizable', { exact: true }).uncheck()
    await expect(bar).not.toHaveAttribute('tabindex')
    await bar.scrollIntoViewIfNeeded()
    const fixed = (await bar.boundingBox())!
    await page.mouse.move(fixed.x + fixed.width / 2, fixed.y + 8)
    await page.mouse.down()
    await page.mouse.move(fixed.x + 48, fixed.y + 8, { steps: 3 })
    await page.mouse.up()
    expect((await bar.boundingBox())!.x).toBe(fixed.x)
    await handle.click()
    await expect(bar).toBeHidden()
    await position.selectOption('hidden')
    await handle.click()
    await expect(handle).toBeHidden()
    await expect(bar).toBeVisible()
    await expect(page.locator('.content pre')).toContainText('resizable={false}')
    await expect(page.locator('.content pre')).toContainText('handlePosition={"hidden"}')
    await page.getByLabel('resizable', { exact: true }).check()
    await expect(bar).toHaveAttribute('tabindex', '0')
  }
})

test('代码工作区可从完整配置调显示选项、搜索多个文件、定位批注和复制当前配置', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/code-workspace/#api')
  const demo = page.locator('[data-code-workspace]')
  await expect(demo.locator('.crumb-file')).toHaveText('paging.ts')
  await page.getByRole('button', { name: '调节 options', exact: true }).click()
  await expect(page.getByLabel('options.lineNumbers', { exact: true })).toBeFocused()
  await page.getByLabel('options.breadcrumbs', { exact: true }).uncheck()
  await expect(demo.locator('.crumbs')).toHaveCount(0)
  await page.getByLabel('theme', { exact: true }).selectOption('hc-dark')
  await expect(demo.locator('.settings-menu select')).toHaveValue('hc-dark')
  await demo.getByText('搜内容', { exact: true }).click()
  await demo.getByLabel('搜索工作区内容').fill('pageSize')
  await demo.locator('.result.match').filter({ hasText: '"pageSize"' }).click()
  await expect(demo.getByRole('tab', { selected: true })).toHaveText('settings.json')
  await page.getByLabel('options.wordWrap', { exact: true }).check()
  await expect(demo.getByRole('tab')).toHaveCount(2)
  await page.getByRole('button', { name: '演示 inspector', exact: true }).click()
  await expect(page.locator('.presets').getByText('批注定位')).toHaveAttribute('aria-pressed', 'true')
  await expect(demo.locator('.right')).toContainText('pageSize')
  await expect(page.getByLabel('options.lineNumbers', { exact: true })).toHaveValue('relative')
  await page.getByRole('button', { name: '复制代码' }).click()
  const code = await page.evaluate(() => navigator.clipboard.readText())
  expect(code).toContain('theme={"github-dark"}')
  expect(code).toContain('"lineNumbers":"relative"')
  expect(code).toContain('search({ mode, query })')
  expect(code).toContain('{#snippet inspector')
  await page.locator('.presets').getByText('专注阅读').click()
  await expect(demo.locator('.crumbs')).toHaveCount(0)
  await expect(page.locator('.content pre')).not.toContainText('{#snippet inspector')
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(demo.locator('.crumb-file')).toHaveText('paging.ts')
})

test('配置区可跳转到折叠参数，场景切换同步多系列、日期和布尔类型', async ({ page }) => {
  await page.goto('/ui/chart/#api')
  await page.getByRole('button', { name: '调节 data', exact: true }).click()
  await expect(page.getByLabel('data', { exact: true })).toBeFocused()
  await page.locator('.presets').getByText('多系列对比').click()
  await expect(page.locator('.content pre')).toContainText('series={[')
  await page.locator('.presets').getByText('环形图').click()
  await expect(page.locator('.content pre')).not.toContainText('series={[')
  await page.goto('/ui/calendar/')
  await page.locator('.presets').getByText('限制日期范围').click()
  await expect(page.getByLabel('minValue', { exact: true })).toHaveValue('2026-05-04')
  await expect(page.locator('.content pre')).toContainText('parseDate("2026-05-12")')
  await page.goto('/ui/card/')
  await page.getByLabel('shadow', { exact: true }).selectOption('false')
  await expect(page.locator('.content pre')).toContainText('shadow={false}')
})

test('文档编辑、配置选项和本地化的场景名称同步到当前用法', async ({ page }) => {
  for (const [locale, edit, label, document, outline, numbered] of [
    [
      '',
      '可视化编辑',
      '允许编辑',
      '文档',
      '编号大纲',
      '大纲编号',
    ],
    [
      'en/',
      'Visual editing',
      'Editable',
      'Document',
      'Numbered outline',
      'Outline numbering',
    ],
    [
      'ja/',
      'ビジュアル編集',
      '編集可能',
      'ドキュメント',
      '番号付きの目次',
      '見出し番号',
    ],
  ]) {
    await page.goto(`/ui/${locale}ai-document-editor/`)
    const demo = page.locator('[data-preview=AiDocumentEditor]')
    const article = demo.locator('article')
    const presets = page.locator('.presets')
    const editable = page.locator('input[aria-label="editable"]')
    await expect(article).toHaveAttribute('contenteditable', 'false')
    await expect(editable).toBeVisible()
    await expect(editable).toHaveAccessibleDescription(new RegExp(label))
    await presets.getByText(edit, { exact: true }).click()
    await expect(editable).toBeChecked()
    await expect(article).toHaveAttribute('contenteditable', 'true')
    await expect(page.locator('select[aria-label="sourceKind"] option:checked')).toHaveText(document)
    const paragraph = article.locator('p').first()
    await paragraph.click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' edit 123')
    await page.keyboard.press('Tab')
    await expect(page.locator('textarea[aria-label=content]')).toHaveValue(/^# .*edit 123.*\n\n## /s)
    await expect(page.locator('.content pre').last()).toContainText('edit 123')
    await expect(page.locator('.content pre').last()).toContainText('onpreviewinput')
    await presets.getByText(outline, { exact: true }).click()
    await expect(editable).not.toBeChecked()
    await expect(page.locator('input[aria-label=showOutlineNumbering]')).toHaveAccessibleDescription(new RegExp(numbered))
    await expect(demo.locator('aside nav button')).toHaveCount(3)
    await expect(article).not.toContainText('edit 123')
    await presets.getByText('TypeScript', { exact: true }).click()
    await expect(article).toContainText('pageSize')
    await expect(page.locator('select[aria-label=sourceKind]')).toHaveValue('code')
  }
})

test('文档工作区可以切换源码和保存本页草稿，重置清空修改', async ({ page }) => {
  await page.goto('/ui/artifact-workspace/')
  const demo = page.locator('[data-preview=ArtifactWorkspace]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('本页编辑与保存').click()
  await demo.getByRole('button', { name: '源码', exact: true }).click()
  await demo.locator('textarea').fill('# 本地草稿\n\n修改内容')
  await demo.getByRole('button', { name: '保存版本' }).click()
  await expect(demo).toContainText('版本 2')
  await demo.getByRole('button', { name: '预览', exact: true }).click()
  await expect(demo.locator('article')).toContainText('本地草稿')
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await expect(demo.locator('article')).not.toContainText('本地草稿')
  await expect(demo).toContainText('版本 1')
})

test('配置表定位接入示例，日期值和布尔值保持原始类型', async ({ page }) => {
  await page.goto('/ui/calendar/')
  await page.locator('[data-preview=Calendar]').waitFor()
  await page.getByRole('button', { name: '演示 isDateUnavailable' }).click()
  await expect(page.locator('.content pre')).toContainText('isWeekend')
  await page.getByLabel('weekStartsOn', { exact: true }).selectOption({ label: '星期日' })
  await expect(page.locator('.content pre')).toContainText('weekStartsOn={0}')
  await page.goto('/ui/bare-button/')
  await page.getByRole('button', { name: '调节 ariaExpanded', exact: true }).click()
  const expanded = page.getByLabel('ariaExpanded', { exact: true })
  await expanded.selectOption('true')
  await expect(page.locator('.content pre')).toContainText('ariaExpanded\n')
  await expanded.selectOption('"true"')
  await expect(page.locator('.content pre')).toContainText('ariaExpanded={"true"}')
  await page.goto('/ui/file-upload/')
  await page.getByRole('button', { name: '查看 uploadHandler 的接入示例' }).click()
  await expect(page.locator('.content pre')).toContainText('uploadHandler={')
  await expect(page.getByRole('combobox', { name: '参数接入' })).toHaveValue('uploadHandler')
})

test('宿主场景能启动导览，模拟提交完成后可退出弹窗', async ({ page }) => {
  await page.goto('/ui/help-center/')
  await page.locator('[data-preview=HelpCenter]').waitFor()
  await page.locator('.presets').getByText('开始导览').click()
  await page.getByTestId('guide-tour-demo').click()
  await expect(page.locator('.driver-popover-title')).toHaveText('项目空间')
  await page.locator('.driver-popover-close-btn').click()
  await expect(page.locator('.driver-popover')).toHaveCount(0)
  await page.goto('/ui/confirm/')
  await page.locator('[data-preview=Confirm]').waitFor()
  await page.locator('.presets').getByText('提交中').click()
  const dialog = page.getByRole('dialog')
  const cancel = dialog.getByRole('button', { name: '取消' })
  await expect(cancel).toBeDisabled()
  await expect(cancel).toBeEnabled()
  await cancel.click()
  await expect(dialog).not.toBeVisible()
})

test('头像、分隔符、步进和字段名示例与可复制用法同步', async ({ page }) => {
  const scene = (name: string) => page.locator('.presets').getByRole('button', { name, exact: true }).click()
  const code = page.locator('.content pre').last()
  await page.goto('/ui/avatar/')
  await scene('头像占位文字')
  const avatar = page.locator('[data-preview=Avatar] .avatar > div')
  await expect(avatar).toHaveText('YK')
  await expect(avatar).not.toHaveCSS('box-shadow', 'none')
  await expect(code).toContainText('ring')
  await page.goto('/ui/breadcrumb/')
  await scene('分隔符')
  await expect(page.locator('[data-preview=Breadcrumb] li').nth(1)).toContainText('/')
  await expect(code).toContainText('separator={"/"}')
  await page.goto('/ui/progress/')
  await scene('进度步长')
  const bar = page.locator('[data-preview=Progress]')
  await expect(bar.locator('progress')).toHaveJSProperty('value', 60)
  await expect(bar).toContainText('60%')
  await expect(code).toContainText('step={10}')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await scene('进度动画')
  const stripes = bar.locator('progress + span')
  await expect(stripes).not.toHaveCSS('animation-name', 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(stripes).toHaveCSS('animation-name', 'none')
  await page.goto('/ui/form-field/')
  await scene('字段名')
  await expect(page.locator('[data-preview=FormField] input')).toHaveAttribute('name', 'displayName')
  await expect(code).toContainText('name={"displayName"}')
})

test('文档状态随语言切换，历史按钮触发宿主事件', async ({ page }) => {
  for (const [locale, scene, saved, versions] of [
    ['', '文档状态', '已保存', '版本记录'],
    [
      'en/',
      'Document status',
      'Saved',
      'Version history',
    ],
    ['ja/', '文書の状態', '保存済み', 'バージョン履歴'],
  ]) {
    await page.goto(`/ui/${locale}ai-document-editor/`)
    await page.locator('.presets').getByText(scene).click()
    const header = page.locator('[data-preview=AiDocumentEditor] header')
    await expect(header.getByRole('status')).toHaveText(saved)
    await expect(page.locator('.content pre').last()).toContainText('{onhistory}')
    await header.getByRole('button', { name: versions }).click()
    await page.getByRole('button', { name: /操作记录|Events|操作履歴/ }).click()
    const events = page.getByText(/^\d+ · onhistory$/)
    await expect(events).toHaveCount(1)
    await expect(events).toBeVisible()
  }
})

test('头像地址示例只记录回调，文件留在本地', async ({ page }) => {
  const uploads: string[] = []
  await page.route('**/api/profile/avatar', async (route) => {
    uploads.push(route.request().url())
    await route.abort()
  })
  await page.goto('/ui/user-profile/')
  await page.locator('.presets').getByText('头像上传地址').click()
  const preview = page.locator('[data-preview=UserProfile]')
  await expect(page.locator('.content pre').last()).toContainText('avatarUploadUrl={"/api/profile/avatar"}')
  await preview.locator('input[type=file]').setInputFiles({
    name: 'avatar.png',
    mimeType: 'image/png',
    buffer: Buffer.from('demo'),
  })
  await page.getByRole('button', { name: /操作记录/ }).click()
  await expect(page.getByText(/^1 · onavatarchange$/)).toBeVisible()
  expect(uploads).toEqual([])
})

test('Range 纠正无效步长后恢复刻度并保留演示', async ({ page }) => {
  await page.goto('/ui/range/')
  await page.locator('.presets').getByText('显示刻度', { exact: true }).click()
  const slider = page.locator('[data-preview="Range"] input[type=range]')
  const step = page.getByRole('spinbutton', { name: 'step', exact: true, includeHidden: true })
  if (!await step.isVisible())
    await page.locator('details:has(input[aria-label=step]) summary').first().click()
  await expect(slider).toHaveAttribute('step', '10')
  await step.fill('0')
  await expect(step).toHaveAttribute('aria-invalid', 'true')
  await expect(slider).toBeVisible()
  await step.fill('5')
  await expect(slider).toHaveAttribute('step', '5')
  await expect(page.locator('[data-preview="Range"] span')).toHaveCount(21)
  await expect(page.locator('.canvas [role=alert]')).toHaveCount(0)
})

test('窄屏长标签完整换行，触摸设备可操作文件列表', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
  })
  try {
    await page.goto('/ui/tag-input/')
    const tags = page.locator('[data-preview=TagInput]')
    const draft = tags.locator('input[type=text]')
    const value = `Report-${'0123456789'.repeat(8)}`
    await draft.fill(value)
    await draft.press('Enter')
    const tag = tags.locator('.badge').filter({ hasText: value })
    await expect(tag).toBeVisible()
    expect(await tag.evaluate(node => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
    expect(await tags.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    await tag.getByRole('button').tap()
    await expect(tag).toHaveCount(0)

    await page.goto('/ui/file-list/')
    const list = page.locator('[data-preview=FileList]')
    const actions = list.getByRole('button')
    await expect(actions).toHaveCount(3)
    for (const action of await actions.all()) {
      const box = await action.boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(44)
      expect(box?.height).toBeGreaterThanOrEqual(44)
    }
    expect(await list.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
  }
  finally {
    await page.close()
  }
})
