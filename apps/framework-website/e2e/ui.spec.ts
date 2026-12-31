import type { Page } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { expect, test } from '@playwright/test'

async function chooseScenario(page: Page, label?: string) {
  const select = page.getByRole('combobox', { name: /^(演示场景|Examples|表示例)$/ })
  if (await select.isVisible()) {
    await select.selectOption(label
      ? { label }
      : { index: 0 })
    return
  }
  const group = page.locator('.presets')
  await (label
    ? group.getByRole('button', { name: label, exact: true })
    : group.getByRole('button').first()).click()
}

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
  // 模拟后台带层级的侧栏，按钮伸出分隔轨的两侧均可命中。
  await demo.locator('.hai-split > .pane').first().evaluate((pane) => {
    pane.style.position = 'relative'
    pane.style.zIndex = '50'
  })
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
    await expect.poll(() => button.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return [rect.left + 1, rect.right - 1].every(x => el.contains(document.elementFromPoint(x, rect.top + rect.height / 2)))
    })).toBe(true)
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
  await expect(page.locator('[data-layout-example="admin"]').getByTestId('layout-secondary')).toBeVisible()
})

test('后台按一级、二级和内容顺序分栏，无子菜单时内容扩展，窄屏用抽屉', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/ui/layouts/#admin')
  const demo = page.locator('[data-layout-example="admin"]')
  const primary = demo.getByTestId('layout-primary')
  const secondary = demo.getByTestId('layout-secondary')
  const content = demo.getByTestId('layout-content')
  await expect(secondary).toBeVisible()
  const dividers = demo.getByRole('separator', { name: /.+/ })
  await expect(dividers).toHaveCount(2)
  await expect(dividers.locator('..').getByRole('button')).toHaveCount(0)
  const left = (await primary.boundingBox())!
  const middle = (await secondary.boundingBox())!
  const right = (await content.boundingBox())!
  expect(left.x + left.width).toBeLessThanOrEqual(middle.x + 1)
  expect(middle.x + middle.width).toBeLessThanOrEqual(right.x + 1)
  await secondary.getByRole('button', { name: '通知' }).click()
  await expect(content.getByRole('checkbox')).toBeVisible()
  await primary.getByRole('button', { name: '团队成员' }).click()
  await expect(secondary).toHaveCount(0)
  await expect.poll(async () => (await content.boundingBox())!.width).toBeGreaterThan(right.width + 80)
  await expect(content.getByText('Lin', { exact: true })).toBeVisible()
  const search = content.getByRole('searchbox')
  await search.fill('Mina')
  await search.press('Enter')
  await expect(content.getByText('Lin', { exact: true })).toHaveCount(0)
  await expect(content.getByText('Mina', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  const toggle = demo.getByRole('button', { name: '打开面板' })
  await toggle.click()
  await page.getByTestId('layout-primary').getByRole('button', { name: '我的账户' }).click()
  await expect(content.getByRole('textbox')).toHaveValue('Yuki')
  await expect(toggle).toBeFocused()
  expect(await demo.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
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

function textContrast(elements: Element[]) {
  // 让浏览器解析相对颜色与透明度，再合成从页面到元素的各层背景。
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  function paint(color: string) {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1, 1)
  }
  function luminance() {
    const channels = Array.from(ctx.getImageData(0, 0, 1, 1).data, channel => channel / 255)
      .map(value => value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
  }
  return elements.map((element) => {
    const layers = []
    for (let parent: Element | null = element; parent; parent = parent.parentElement)
      layers.push(getComputedStyle(parent).backgroundColor)
    ctx.clearRect(0, 0, 1, 1)
    layers.reverse().forEach(paint)
    const background = luminance()
    const hint = element instanceof HTMLInputElement
    paint(getComputedStyle(element, hint ? '::placeholder' : null).color)
    const foreground = luminance()
    return {
      hint,
      ratio: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
    }
  })
}

test('主题切换后状态标签、输入提示和日志级别在实际背景上保持可读', async ({ page }) => {
  for (const slug of ['crud-page', 'tag', 'log-viewer']) {
    await page.goto(`/ui/${slug}/`)
    const demo = page.locator('[data-preview]')
    const labels = slug === 'log-viewer'
      ? demo.getByRole('region').getByText(/^(警告|信息|错误)$/)
      : demo.locator('.badge')
    await expect(labels.first()).toBeVisible()
    const fills = new Set<string>()
    for (const theme of ['light', 'dark']) {
      await page.getByRole('button', { name: '选择主题' }).click()
      await page.locator(`[data-theme-option="${theme}"]`).click()
      await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
      const samples = await labels.or(demo.locator('input:placeholder-shown')).evaluateAll(textContrast)
      if (slug === 'crud-page')
        expect(samples.some(sample => sample.hint)).toBe(true)
      for (const sample of samples)
        expect(sample.ratio, `${slug} / ${theme}`).toBeGreaterThanOrEqual(4.5)
      if (slug !== 'log-viewer')
        fills.add(await labels.first().evaluate(element => getComputedStyle(element).backgroundColor))
    }
    if (slug !== 'log-viewer')
      expect(fills.size).toBeGreaterThan(1)
  }
})

test('液态玻璃主题的登录主按钮在悬停和按下时保持可读', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const slug of ['auth-panel', 'login-form']) {
    await page.goto(`/ui/${slug}/`)
    await page.getByRole('button', { name: '选择主题' }).click()
    await page.locator('[data-theme-option="liquid-glass"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
    const login = page.locator('[data-preview]').getByRole('button', { name: '登录', exact: true })
    await login.hover()
    for (const state of ['hover', 'active']) {
      if (state === 'active')
        await page.mouse.down()
      await expect.poll(async () => (await login.evaluateAll(textContrast))[0]?.ratio, {
        message: `${slug} / ${state}`,
      }).toBeGreaterThanOrEqual(4.5)
    }
    await page.mouse.move(0, 0)
    await page.mouse.up()
  }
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
    await expect(page.locator('textarea[aria-label=content]')).toHaveValue(/edit 123/)
    await page.keyboard.press('Tab')
    await expect(page.locator('textarea[aria-label=content]')).toHaveValue(/^# .*edit 123.*\n\n## /s)
    await expect(page.locator('.content pre').last()).toContainText('edit 123')
    await expect(page.locator('.content pre').last()).toContainText('bind:content')
    await page.getByRole('button', { name: /操作记录|Events|操作履歴/ }).click()
    await expect(page.getByText(/^\d+ · onpreviewinput$/).first()).toBeVisible()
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

test('调度面板在桌面和手机避开边缘，星期可见，Esc 收起再打开', async ({ page }) => {
  for (const [width, lang] of [
    [1440, ''],
    [390, 'en/'],
    [320, 'ja/'],
  ] as const) {
    await page.setViewportSize({ width, height: 844 })
    for (const slug of ['cron-expression-builder', 'schedule-input']) {
      await page.goto(`/ui/${lang}${slug}/`)
      const preview = page.locator('[data-preview]')
      await expect(preview).toBeVisible()
      if (slug === 'schedule-input')
        await chooseScenario(page, 'Cron')
      const input = preview.locator('[data-cron-manual-input]')
      await input.click()
      const panel = page.locator('[data-cron-config-panel]')
      await expect(panel).toBeVisible()
      await expect(panel.locator('[data-cron-weekday]')).toHaveCount(7)
      expect(await panel.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight + 1
          && [
            el,
            ...el.querySelectorAll('[class*="-list"]'),
          ].every(row => row.scrollWidth <= row.clientWidth + 1)
      })).toBe(true)
      if (!lang)
        await expect(panel).toContainText('周一')
      await panel.locator('[data-cron-weekday="6"]').click()
      await expect(input).toHaveValue('0 9 * * 1,2,3,4,5,6')
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
      await expect(input).toBeFocused()
      await input.click()
      await panel.locator('[data-cron-mode="day"]').click()
      await expect(input).toHaveValue('0 9 * * *')
      await chooseScenario(page)
      await expect(panel).toHaveCount(0)
    }
  }
})

test('树节点图标独立于展开箭头，搜索与键盘选择仍有效', async ({ page }) => {
  await page.goto('/ui/tree-view/')
  const demo = page.locator('[data-preview=TreeView]')
  const nodes = demo.getByRole('treeitem')
  await expect(nodes).toHaveCount(4)
  const icon = nodes.first().locator('[data-tree-icon] > span')
  await expect(icon).toBeVisible()
  expect(await icon.evaluate(el => getComputedStyle(el).maskImage)).not.toBe('none')
  await icon.click()
  await expect(nodes.first()).toHaveAttribute('aria-selected', 'true')
  await expect(nodes.first()).toHaveAttribute('aria-expanded', 'true')
  await nodes.first().locator('[data-tree-toggle]').click()
  await expect(nodes).toHaveCount(1)
  await demo.getByRole('searchbox').fill('设计')
  await expect(nodes).toHaveCount(2)
  await nodes.first().press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(nodes.nth(1)).toHaveAttribute('aria-selected', 'true')
  await demo.getByRole('searchbox').fill('')
  await expect(nodes).toHaveCount(1)
})

test('正文输入第三个反引号立即进入代码块，支持撤销重做且不会转换粘贴', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write'])
  await page.goto('/ui/ai-document-editor/')
  await chooseScenario(page, '可视化编辑')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  const article = demo.locator('article')
  const source = page.getByLabel('content', { exact: true })
  const marker = '`'.repeat(3)
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(marker)
  await expect(article.locator('[data-document-fence]')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await page.evaluate(text => navigator.clipboard.writeText(text), marker)
  await page.keyboard.press('Control+v')
  await expect(article).toContainText(marker)
  await page.keyboard.press('Enter')
  await page.keyboard.type(marker.slice(0, 2))
  await expect(article.locator('[data-document-fence]')).toHaveCount(0)
  await page.keyboard.type(marker[2]!)
  const code = demo.getByRole('textbox', { name: '代码块源码' })
  await expect(code).toBeFocused()
  await expect(code).toHaveValue('')
  await expect.poll(() => source.inputValue()).toContain(`${marker}\n\n${marker}`)
  await page.keyboard.press('Control+z')
  await expect(article.locator('[data-document-fence]')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(article.locator('[data-document-fence]')).toHaveCount(1)
  await expect.poll(() => source.inputValue()).toContain(`${marker}\n\n${marker}`)
})

test('默认斜杠菜单直接展示表格、代码与图表，支持中文过滤和继续录入', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  await chooseScenario(page, '可视化编辑')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  const source = page.getByLabel('content', { exact: true })
  const menu = page.getByRole('listbox', { name: '斜杠命令' })
  for (const [keyword, label, field, text] of [
    [
      '代码',
      '插入代码块',
      '代码块源码',
      'const value = 42',
    ],
    [
      '图表',
      '插入 Mermaid 图',
      'Mermaid 图源码',
      'flowchart LR\n  A --> C',
    ],
  ]) {
    await demo.locator('article p').last().click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    const options = menu.getByRole('option')
    await expect(options.nth(0)).toHaveText('插入表格')
    await expect(options.nth(1)).toHaveText('插入代码块')
    await expect(options.nth(2)).toHaveText('插入 Mermaid 图')
    await page.keyboard.insertText(keyword)
    await expect(options).toHaveCount(1)
    await expect(options).toHaveText(label)
    await page.keyboard.press('Enter')
    await expect(menu).toBeHidden()
    const editor = demo.getByRole('textbox', { name: field })
    await expect(editor).toBeFocused()
    await editor.fill(text)
    await expect.poll(() => source.inputValue()).toContain(text)
    expect(await source.inputValue()).not.toContain(`/${keyword}`)
  }
  await expect(source).toHaveValue(/`{3}mermaid/)
})

test('文档行首空格转换标题、列表、引用和分隔线，支持撤销与连续输入，粘贴保留文字', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-write'])
  await page.goto('/ui/ai-document-editor/')
  await chooseScenario(page, '可视化编辑')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  const article = demo.locator('article')
  const source = page.getByLabel('content', { exact: true })
  for (const [marker, element, markdown] of [
    ['#', 'h1', '# Item'],
    ['###', 'h3', '### Item'],
    ['-', 'ul li', '- Item'],
    ['1.', 'ol li', '1. Item'],
    ['7.', 'ol[start="7"] li', '7. Item'],
    ['>', 'blockquote', '> Item'],
    ['---', 'hr + p', '---\n\nItem'],
  ]) {
    await source.fill('Intro')
    await article.locator('p').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type(marker)
    await expect(article.locator(element)).toHaveCount(0)
    await page.keyboard.press('Space')
    await expect(article.locator(element)).toHaveCount(1)
    await page.keyboard.press('Control+z')
    await expect(article.locator('p').last()).toHaveText(marker)
    await page.keyboard.press('Control+Shift+z')
    await expect(article.locator(element)).toHaveCount(1)
    await page.keyboard.type('Item')
    await expect(article.locator(element)).toHaveText('Item')
    await expect(source).toHaveValue(`Intro\n\n${markdown}`)
  }
  await source.fill('')
  await article.click()
  await page.evaluate(() => navigator.clipboard.writeText('# Paste'))
  await page.keyboard.press('Control+v')
  await page.keyboard.type(' here')
  await expect(article.locator('h1')).toHaveCount(0)
  await expect(article).toHaveText('# Paste here')
  await expect(source).toHaveValue('\\# Paste here')
})

test('斜杠插入图片会校验地址、保留取消时的输入并支持重做，标题可用简写筛选', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  await chooseScenario(page, '斜杠命令')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  const article = demo.locator('article')
  const source = page.getByLabel('content', { exact: true })
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/h3')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('本周进展')
  await expect(article.locator('h3')).toHaveText('本周进展')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('/图片')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '插入图片' })
  const address = dialog.getByLabel('图片地址')
  await expect(address).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(article).toBeFocused()
  await expect(article).toContainText('/图片')
  await page.keyboard.press('Backspace')
  await page.getByRole('option', { name: '插入图片' }).click()
  await address.fill('javascript:alert(1)')
  await address.press('Enter')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(article.locator('img')).toHaveCount(0)
  await address.fill('/hai.svg')
  await dialog.getByLabel('替代文字').fill('Hai [UI]')
  await dialog.getByRole('button', { name: '插入图片' }).click()
  const image = article.getByRole('img', { name: 'Hai [UI]' })
  await expect(image).toHaveAttribute('src', '/hai.svg')
  await expect.poll(() => image.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(source).toHaveValue(/!\[Hai \\\[UI\\\]\]\(<\/hai.svg>\)/)
  await page.keyboard.press('Control+z')
  await expect(article.locator('img')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(image).toBeVisible()
})

test('代码工作区内插入图片只显示替代文字，源码和重新打开的文档仍保留地址', async ({ page }) => {
  const requests: string[] = []
  await page.route('**/private-image.png', async (route) => {
    requests.push(route.request().url())
    await route.abort()
  })
  await page.goto('/ui/code-workspace/')
  await chooseScenario(page, '在工作区编辑 Markdown')
  const demo = page.locator('[data-code-workspace]')
  await demo.getByRole('button', { name: '查看文档' }).click()
  const article = demo.locator('article')
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/image')
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '插入图片' })
  await dialog.getByLabel('图片地址').fill('/private-image.png')
  await dialog.getByLabel('替代文字').fill('用户旅程图')
  await dialog.getByRole('button', { name: '插入图片' }).click()
  const placeholder = article.locator('.hai-md-image-placeholder')
  await expect(placeholder).toHaveText('用户旅程图')
  await page.keyboard.type('Next')
  await expect(article).toContainText('Next')
  await demo.getByRole('button', { name: '查看源码' }).click()
  await expect(demo.locator('.monaco-editor .view-lines')).toContainText('![用户旅程图](</private-image.png>)')
  await demo.getByRole('button', { name: '查看文档' }).click()
  await expect(placeholder).toHaveText('用户旅程图')
  await expect(article.locator('img')).toHaveCount(0)
  expect(requests).toEqual([])
})

test('文档斜杠命令可筛选、键盘选择、取消，插入后继续填写表格', async ({ page }, testInfo) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await page.locator('.presets').getByText('斜杠命令').click()
  const article = demo.locator('article')
  const source = page.locator('textarea[aria-label=content]')
  await expect(demo.locator('.hai-ai-doc-topbar')).toHaveCount(0)
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  const list = page.getByRole('listbox', { name: '斜杠命令' })
  await expect(demo.locator('.edit-bar button').first()).toHaveCSS('height', '36px')
  for (const name of ['复制全文', '下载'])
    await expect(demo.locator('.edit-bar').getByRole('button', { name })).toHaveCSS('height', '36px')
  await expect(list.getByRole('option').first()).toHaveCSS('height', '36px')
  await expect(list.getByRole('option')).toHaveCount(13)
  for (const name of ['插入图片', '一级标题', '三级标题', '引用', '插入分隔线'])
    await expect(list.getByRole('option', { name })).toHaveCount(1)
  await page.keyboard.press('ArrowDown')
  await expect(list.getByRole('option', { selected: true })).toHaveText('插入代码块')
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  await expect(source).toHaveValue(/\/$/)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('/table')
  await expect(list.getByRole('option')).toHaveText('插入表格')
  await page.keyboard.press('Enter')
  await expect(list).toBeHidden()
  await expect(article.locator('th')).toHaveCount(3)
  await page.keyboard.insertText('项目')
  await expect(source).toHaveValue(/\| 项目 \|/)
  await expect(source).not.toHaveValue(/\/table/)
  await page.keyboard.press('Escape')
  await page.keyboard.type('/')
  await expect(list).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('slash.png'),
  })
  await list.getByRole('option', { name: '插入代码块' }).click()
  const code = article.locator('textarea').last()
  await code.fill('/table')
  await expect(list).toBeHidden()
  await expect(source).toHaveValue(/\/table/)
})

test('文档小地图随统一尺寸调整，支持点击、拖动、键盘与关闭，表格同步缩放', async ({ page }) => {
  await page.setViewportSize({ width: 1480, height: 960 })
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await chooseScenario(page, '可视化编辑')
  const content = page.getByLabel('content', { exact: true })
  const source = [
    '# Index',
    '| Task | Status |\n| --- | --- |\n| A | OK |',
    ...Array.from({ length: 36 }, (_, i) => `## ${i}\n\nParagraph ${i}`),
  ].join('\n\n')
  await content.fill(source)
  const map = demo.getByRole('slider', { name: '小地图' })
  const cell = demo.locator('td').first()
  const paragraph = demo.locator('article p').first()
  const font = await paragraph.evaluate(element => getComputedStyle(element).fontSize)
  await expect(map).toHaveCSS('width', '56px')
  await expect(map.locator('path').first()).toHaveAttribute('d', /M.+h/)
  await expect(cell).toHaveCSS('font-size', '14px')
  const height = await cell.evaluate(element => element.clientHeight)
  await page.getByRole('button', { name: '调节 size', exact: true }).click()
  await page.getByLabel('size', { exact: true }).selectOption('lg')
  await expect(map).toHaveCSS('width', '80px')
  await expect(cell).toHaveCSS('font-size', '16px')
  expect(await cell.evaluate(element => element.clientHeight)).toBeGreaterThan(height)
  await expect(paragraph).toHaveCSS('font-size', font)
  for (const label of ['复制全文', '下载']) {
    await expect(demo.getByRole('button', { name: label, exact: true })).toHaveCSS('height', '48px')
  }
  await map.scrollIntoViewIfNeeded()
  const rect = (await map.boundingBox())!
  await map.click({
    position: { x: 8, y: rect.height - 4 },
  })
  await expect(map).toHaveAttribute('aria-valuenow', '100')
  await map.press('Home')
  await expect(map).toHaveAttribute('aria-valuenow', '0')
  await page.mouse.move(rect.x + 12, rect.y + 4)
  await page.mouse.down()
  await page.mouse.move(rect.x + 12, rect.y + rect.height * 0.6)
  await page.mouse.up()
  await expect.poll(async () => Number(await map.getAttribute('aria-valuenow'))).toBeGreaterThan(40)
  await page.getByRole('button', { name: '调节 minimap', exact: true }).click()
  await page.getByLabel('minimap', { exact: true }).uncheck()
  await expect(map).toHaveCount(0)
  await expect(content).toHaveValue(source)
})

test('内嵌格式栏在英文和日文下紧凑排列，换行后下载菜单仍在编辑器内', async ({ page }) => {
  for (const locale of ['en', 'ja']) {
    await page.setViewportSize({ width: 1560, height: 1080 })
    await page.goto(`/ui/${locale}/code-workspace/`)
    await page.locator('.presets').getByText(/Markdown/).click()
    const demo = page.locator('[data-code-workspace]')
    await demo.locator('.view-toggle').click()
    const download = demo.locator('.hai-ai-download-menu__trigger')
    const toolbar = demo.locator('.edit-bar')
    await expect(download).toBeVisible()
    await expect.poll(async () => (await toolbar.boundingBox())!.height).toBeLessThan(60)
    for (const width of [1560, 1440, 390]) {
      await page.setViewportSize({ width, height: 960 })
      await download.click()
      const menu = demo.locator('.hai-ai-download-menu__panel')
      await expect(menu).toBeVisible()
      await expect.poll(() => menu.evaluate((panel) => {
        const editor = panel.closest('.hai-ai-doc-pane')!.getBoundingClientRect()
        const bounds = panel.getBoundingClientRect()
        return bounds.left >= editor.left && bounds.right <= editor.right && bounds.bottom <= editor.bottom
      })).toBe(true)
      await download.click()
    }
  }
})

test('工作区小地图开关同时控制代码和内嵌文档', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/code-workspace/')
  await chooseScenario(page, '在工作区编辑 Markdown')
  const demo = page.locator('[data-code-workspace]')
  const codeMap = demo.locator('.monaco-editor .minimap')
  await expect(codeMap).toBeVisible()
  await expect(codeMap).toHaveCSS('width', '56px')
  const settings = demo.locator('summary')
  const toggle = demo.getByRole('checkbox', { name: '小地图' })
  await demo.getByRole('button', { name: '查看文档' }).click()
  await demo.locator('article p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('Markdown '.repeat(360))
  const map = demo.getByRole('slider', { name: '小地图' })
  await expect(map).toHaveCSS('width', '56px')
  await settings.click()
  await toggle.uncheck()
  await expect(map).toHaveCount(0)
  await settings.click()
  await demo.getByRole('button', { name: '查看源码' }).click()
  await expect(codeMap).toBeHidden()
  await settings.click()
  await toggle.check()
  await expect(codeMap).toBeVisible()
})

test('移动端纯文本小地图可滚动，右击选区外仍能复制原选区和点击位置', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 10; Mobile)',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  try {
    await page.goto('/ui/code-workspace/')
    const demo = page.locator('[data-code-workspace]')
    const area = demo.locator('textarea')
    const map = demo.getByRole('slider', { name: '小地图' })
    await expect(map).toBeVisible()
    await map.press('End')
    await expect(map).toHaveAttribute('aria-valuenow', '100')
    await map.press('Home')
    await area.evaluate((element) => {
      element.focus()
      element.setSelectionRange(0, 6)
    })
    const point = { x: 35, y: 62 }
    await area.click({ button: 'right', position: point })
    await page.getByRole('menuitem', { name: '复制选区' }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('export')
    await area.click({ button: 'right', position: point })
    await page.getByRole('menuitem', { name: '复制位置' }).click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^src\/paging\.ts:3:\d+$/)
  }
  finally {
    await page.close()
  }
})

test('操作尺寸可单独覆盖，代码字号不随菜单改变', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/code-workspace/')
  const demo = page.locator('[data-code-workspace]')
  const line = demo.locator('.view-lines .view-line').first()
  await expect(line).toBeVisible()
  // Monaco 在调整布局时替换可见行，在持久的行容器读取实际字号。
  const lines = demo.locator('.view-lines')
  await expect(lines).toHaveCSS('font-size', /px$/)
  const font = await lines.evaluate(element => getComputedStyle(element).fontSize)
  for (const [key, value] of [
    ['size', 'xs'],
    ['selectionMenuSize', 'lg'],
    ['contextMenuSize', 'md'],
  ] as const) {
    await page.getByRole('button', { name: `调节 ${key}`, exact: true }).click()
    await page.getByLabel(key, { exact: true }).selectOption(value)
  }
  await expect(demo.locator('.file-actions button').first()).toHaveCSS('height', '32px')
  await expect(lines).toHaveCSS('font-size', font)
  await expect(line).toHaveCSS('font-size', font)
  await line.dblclick({
    position: { x: 8, y: 8 },
  })
  const selection = demo.locator('.selection-tool').first()
  await expect(selection).toHaveCSS('height', '48px')
  await expect(selection.locator('[aria-hidden]')).toHaveCSS('width', '24px')
  await line.click({
    button: 'right',
    position: { x: 8, y: 8 },
  })
  await expect(page.getByRole('menuitem').first()).toHaveCSS('height', '40px')
})

test('代码工作区默认菜单保留选中文本和右击行列，支持文档草稿与源码定位', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/code-workspace/')
  const demo = page.locator('[data-code-workspace]')
  const editor = demo.locator('.monaco-editor')
  const lines = editor.locator('.view-lines .view-line')
  await lines.first().dblclick({
    position: { x: 8, y: 8 },
  })
  const actions = demo.getByRole('group', { name: '选区操作' })
  await expect(actions.getByRole('button')).toHaveCount(2)
  const menu = page.getByRole('menu', { name: '代码操作' })
  await lines.nth(2).click({
    button: 'right',
    position: { x: 18, y: 8 },
  })
  await expect(menu.getByRole('menuitem', { name: '复制选区' })).toBeVisible()
  await expect(actions).toBeHidden()
  await page.screenshot({
    path: testInfo.outputPath('context.png'),
  })
  await menu.getByRole('menuitem', { name: '复制选区' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('export')
  await lines.nth(2).click({
    button: 'right',
    position: { x: 18, y: 8 },
  })
  await menu.getByRole('menuitem', { name: '复制位置' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/^src\/paging\.ts:3:\d+$/)
  await lines.nth(2).click({
    position: { x: 18, y: 8 },
  })
  await page.keyboard.press('Shift+F10')
  await expect(menu.getByRole('menuitem', { name: '复制当前行' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await page.locator('.presets').getByText('在工作区编辑 Markdown').click()
  await demo.getByRole('button', { name: '查看文档' }).click()
  const article = demo.locator('article')
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/table')
  await expect(demo.locator('.hai-ai-doc-topbar')).toHaveCount(0)
  for (const label of ['复制全文', '下载', '加粗']) {
    const tool = demo.locator('.edit-bar').getByRole('button', { name: label, exact: true })
    await expect(tool).toHaveCSS('height', '36px')
    await expect(tool).toHaveCSS('width', '36px')
  }
  await expect(page.getByRole('option', { name: '插入表格' })).toHaveCSS('height', '36px')
  await page.getByRole('option', { name: '插入表格' }).click()
  await page.keyboard.insertText('DraftMarker')
  await expect(article.locator('th').first()).toHaveCSS('font-size', '14px')
  await demo.locator('.edit-bar').getByRole('button', { name: '复制全文' }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('DraftMarker')
  await demo.locator('.edit-bar').getByRole('button', { name: '下载' }).click()
  await expect(demo.locator('.hai-ai-download-menu__item').first()).toBeVisible()
  await demo.getByRole('treeitem', { name: 'settings.json' }).click()
  await demo.getByRole('tab', { name: /README\.md/ }).click()
  await expect(article.locator('th').first()).toHaveText('DraftMarker')
  await demo.getByText('搜内容', { exact: true }).click()
  await demo.getByLabel('搜索工作区内容').fill('DraftMarker')
  await demo.locator('.result.match').filter({ hasText: 'DraftMarker' }).click()
  await expect(article).toBeHidden()
  await expect(editor.locator('.view-lines')).toContainText('DraftMarker')
  await expect(demo.getByRole('tab')).toHaveCount(2)
})

test('文档实时标题与行内格式不丢光标，支持大纲和工具栏', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('可视化编辑').click()
  const article = demo.locator('article')
  const source = page.locator('textarea[aria-label=content]')
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('## dddd')
  await expect(article.getByRole('heading', { name: 'dddd', exact: true })).toBeVisible()
  await expect(source).toHaveValue(/## dddd/)
  await page.keyboard.press('Enter')
  await page.keyboard.type('**Ready** now')
  await expect(article.locator('strong')).toHaveText('Ready')
  await expect(source).toHaveValue(/\*\*Ready\*\* now/)
  await expect(article).toBeFocused()
  await page.keyboard.press('Shift+Control+ArrowLeft')
  await demo.getByRole('button', { name: '斜体', exact: true }).click()
  await expect(article.locator('em')).toContainText('now')
  await demo.getByRole('button', { name: '显示目录' }).click()
  await expect(demo.locator('aside')).toContainText('dddd')
})

test('文档插表后直接输入，增删行列、撤销和整表确认均更新源码', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('可视化编辑').click()
  const tool = (name: string) => demo.getByRole('button', { name, exact: true })
  const source = page.locator('textarea[aria-label=content]')
  await demo.locator('article p').first().click()
  await tool('插入表格').click()
  const picker = page.getByRole('dialog', { name: '插入表格' })
  await picker.getByRole('button', { name: '4 行 × 4 列' }).hover()
  await expect(picker.getByLabel(/总行数/)).toHaveValue('3')
  await picker.getByLabel('列数').fill('2')
  await picker.getByRole('button', { name: /插入表格/ }).click()
  const table = demo.locator('article table')
  await expect(table.locator('tr')).toHaveCount(3)
  await page.keyboard.insertText('阶段')
  await page.keyboard.press('Tab')
  await page.keyboard.insertText('状态')
  await page.keyboard.press('Tab')
  await page.keyboard.insertText('设计|开发')
  await expect(source).toHaveValue(/\| 阶段 \| 状态 \|/)
  await expect(source).toHaveValue(/设计\\\|开发/)
  await tool('下方插入行').click()
  await expect(table.locator('tr')).toHaveCount(4)
  await tool('右侧插入列').click()
  await expect(table.locator('th')).toHaveCount(3)
  await tool('删除列').click()
  await expect(table.locator('th')).toHaveCount(2)
  await tool('删除行').click()
  await expect(table.locator('tr')).toHaveCount(3)
  await tool('撤销').click()
  await expect(table.locator('tr')).toHaveCount(4)
  await tool('重做').click()
  await expect(table.locator('tr')).toHaveCount(3)
  await table.locator('td').first().click()
  await tool('删除表格').click()
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  await expect(table).toBeVisible()
  await tool('删除表格').click()
  await page.getByRole('dialog').getByRole('button', { name: '删除表格' }).click()
  await expect(table).toHaveCount(0)
  await expect(demo.locator('article')).toBeFocused()
  await expect(source).not.toHaveValue(/阶段/)
  await tool('撤销').click()
  await expect(table).toContainText('设计|开发')
})

test('手机可编辑已有表格，工作区切换源码和保存保留表格草稿', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await chooseScenario(page, '编辑表格')
  await demo.locator('td').first().click()
  await demo.getByRole('button', { name: '左侧插入列' }).click()
  await page.keyboard.insertText('ID')
  await demo.getByRole('button', { name: '上方插入行' }).click()
  await expect(demo.locator('th')).toHaveCount(3)
  await expect(demo.locator('tr')).toHaveCount(4)
  expect(await demo.evaluate(el => [
    el,
    ...el.querySelectorAll('[role=group]'),
  ].every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true)
  await page.goto('/ui/artifact-workspace/')
  const workspace = page.locator('[data-preview=ArtifactWorkspace]')
  await expect(workspace).toBeVisible()
  await chooseScenario(page, '本页编辑与保存')
  await workspace.getByRole('button', { name: '源码', exact: true }).click()
  await workspace.locator('textarea').fill('# 文档\n\n| 项目 | 状态 |\n| --- | --- |\n| 设计 | 完成 |')
  await workspace.getByRole('button', { name: '预览', exact: true }).click()
  await workspace.locator('td').first().click()
  await workspace.getByRole('button', { name: '下方插入行' }).click()
  await page.keyboard.insertText('复核')
  await workspace.getByRole('button', { name: '源码', exact: true }).click()
  await expect(workspace.locator('textarea')).toHaveValue(/复核/)
  await workspace.getByRole('button', { name: '保存版本' }).click()
  await expect(workspace).toContainText('版本 2')
  await workspace.getByRole('button', { name: '预览', exact: true }).click()
  await expect(workspace.locator('td').nth(2)).toHaveText('复核')
})

test('文档工具栏可从空白正文设置样式并插入链接，代码预览不出现编辑工具', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  const source = page.locator('textarea[aria-label=content]')
  const article = demo.locator('article')
  const presets = page.locator('.presets')
  await expect(article).toBeVisible()
  await expect(demo.getByRole('group', { name: '编辑工具' })).toHaveCount(0)
  await presets.getByText('可视化编辑').click()
  await source.fill('')
  await expect(article).toHaveText('')
  await article.click()
  await page.keyboard.insertText('Release')
  await demo.getByRole('combobox', { name: '标题' }).selectOption('heading2')
  await expect(article.locator('h2')).toHaveText('Release')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Website')
  await page.keyboard.press('Control+Shift+ArrowLeft')
  await demo.getByRole('button', { name: '链接', exact: true }).click()
  const link = page.getByRole('dialog', { name: '编辑链接' })
  await link.getByLabel('链接地址').fill('https://example.com/docs')
  await link.getByRole('button', { name: '应用链接' }).click()
  await expect(article.locator('a')).toHaveText('Website')
  await expect(source).toHaveValue(/## Release\s+\[Website\]\(<https:\/\/example.com\/docs>\)/)
  await page.keyboard.press('End')
  await demo.getByRole('button', { name: '无序列表' }).click()
  await expect(article.locator('ul li a')).toHaveText('Website')
  await demo.getByRole('button', { name: '有序列表' }).click()
  await expect(article.locator('ol li a')).toHaveText('Website')
  await demo.getByRole('button', { name: '引用', exact: true }).click()
  await expect(article.locator('blockquote a')).toHaveText('Website')
  await presets.getByText('TypeScript', { exact: true }).click()
  await expect(demo.getByRole('group', { name: '编辑工具' })).toHaveCount(0)
  await expect(article).toHaveAttribute('contenteditable', 'false')
})

test('文档表头和最后一列受保护，Tab 跨行，Esc 可以退出表格', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await chooseScenario(page, '可视化编辑')
  await demo.locator('article p').first().click()
  await demo.getByRole('button', { name: '插入表格', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '2 行 × 1 列' }).click()
  await expect(demo.locator('th')).toHaveCount(1)
  await demo.getByRole('button', { name: '删除行、列或表格' }).click()
  const menu = page.getByRole('dialog', { name: '删除行、列或表格' })
  await expect(menu.getByRole('button', { name: '删除行' })).toBeDisabled()
  await expect(menu.getByRole('button', { name: '删除列' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await demo.locator('th').click()
  await page.keyboard.press('Tab')
  await page.keyboard.insertText('测试')
  await expect(demo.locator('td')).toHaveText('测试')
  await page.keyboard.press('Shift+Tab')
  await expect(demo.locator('th')).toHaveAttribute('data-edit-cell', '')
  await page.keyboard.press('Escape')
  await expect(demo.getByRole('group', { name: '表格工具' })).toHaveCount(0)
  await expect(demo.locator('article')).toBeFocused()
})

test('文档连续输入可结束加粗，撤销重做后仍在原段落继续写', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('可视化编辑').click()
  const article = demo.locator('article')
  await article.locator('p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Control+b')
  await page.keyboard.type('Start')
  await page.keyboard.press('Control+b')
  await page.keyboard.type(' draft')
  const source = page.locator('textarea[aria-label=content]')
  await expect(source).toHaveValue(/\*\*Start\*\* draft/)
  await page.keyboard.press('Control+z')
  await expect(source).toHaveValue(/\*\*Start\*\*\n/)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.type(' here')
  await expect(source).toHaveValue(/\*\*Start\*\* draft here\n\n## 设计评审/)
  await expect(article.locator('strong')).toContainText('Start')
  await page.locator('input[aria-label=editable]').uncheck()
  await page.locator('input[aria-label=editable]').check()
  await expect(article.locator('p').nth(1)).toHaveText('Start draft here')
})

test('窄屏预览中的日期焦点、目录和短导航不会遮挡内容', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 788 })
  const demo = page.locator('[data-preview]').first()
  await page.goto('/ui/ja/date-picker/')
  await demo.scrollIntoViewIfNeeded()
  const trigger = demo.locator('[data-calendar-trigger]')
  const y = await page.evaluate(() => scrollY)
  await trigger.click()
  await expect(demo.locator('[data-bits-day][data-focused]')).toBeFocused()
  await expect(trigger).toBeInViewport()
  const calendar = demo.locator('[data-calendar-root]')
  await expect(calendar).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThan(3)
  await page.goto('/ui/ja/ai-document-editor/')
  await expect(demo.locator('article')).toBeVisible()
  await expect(demo.locator('aside')).toHaveCount(0)
  await demo.getByRole('button', { name: '目次を表示' }).click()
  await demo.locator('aside nav button').last().click()
  await expect(demo.locator('aside')).toHaveCount(0)
  for (const slug of ['tabs', 'breadcrumb']) {
    await page.goto(`/ui/ja/${slug}/`)
    await expect(demo).toBeVisible()
    expect(await demo.locator('[role=tablist],.breadcrumbs').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  }
})

test('文档表格边缘菜单锚定选中行列，可直接增删以及在末尾追加', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('编辑表格').click()
  const cells = demo.locator('td')
  await cells.first().click()
  const row = demo.getByRole('button', { name: '行操作', exact: true })
  const column = demo.getByRole('button', { name: '列操作', exact: true })
  await expect(row).toBeVisible()
  await expect(column).toBeVisible()
  const rect = (await cells.first().boundingBox())!
  expect((await row.boundingBox())!.x).toBeLessThan(rect.x)
  expect((await column.boundingBox())!.y).toBeLessThan(rect.y)
  const action = (name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
  await row.click()
  await action('上方插入行')
  await page.keyboard.insertText('初审')
  await expect(cells.first()).toHaveText('初审')
  await column.click()
  await action('右侧插入列')
  await expect(demo.locator('th')).toHaveCount(3)
  await column.click()
  await action('删除列')
  await row.click()
  await action('删除行')
  await expect(demo.locator('th')).toHaveCount(2)
  await expect(demo.locator('tr')).toHaveCount(3)
  await page.setViewportSize({ width: 390, height: 844 })
  await cells.first().click()
  await demo.getByRole('button', { name: '末尾添加行' }).click()
  await page.keyboard.insertText('发布')
  await expect(demo.locator('tr').last()).toContainText('发布')
  await demo.getByRole('button', { name: '末尾添加列' }).click()
  await page.keyboard.insertText('完成')
  await expect(cells.last()).toHaveText('完成')
  await expect(page.locator('textarea[aria-label=content]')).toHaveValue(/发布 \| {2}\| 完成/)
})

test('文档可视编辑已有代码和 Mermaid，错误保留原文，修正后实时出图', async ({ page }) => {
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('代码与图表').click()
  const source = page.locator('textarea[aria-label=content]')
  const fences = demo.locator('[data-document-fence]')
  await expect(fences).toHaveCount(2)
  const diagram = fences.first()
  await expect(diagram.locator('svg')).toBeVisible({ timeout: 10000 })
  await diagram.locator('[data-edit-source]').click()
  const text = diagram.getByRole('textbox')
  await text.fill('invalid graph')
  await expect(source).toHaveValue(/invalid graph/)
  await expect(diagram.getByRole('status')).toContainText('请检查 Mermaid')
  await text.fill('flowchart LR\nA --> Finished')
  await expect(diagram.locator('svg')).toContainText('Finished')
  await expect(text).toBeFocused()
  await text.press('Escape')
  await expect(text).toHaveCount(0)
  const code = fences.last()
  await code.locator('[data-edit-source]').click()
  await code.getByRole('combobox').selectOption('python')
  await code.getByRole('textbox').fill('print("abc")')
  await expect(source).toHaveValue(/python\nprint\("abc"\)/)
  await code.locator('[data-edit-source]').click()
  await expect(code.locator('.hai-hl span').first()).toBeVisible()
  expect(await code.locator('.hai-hl').evaluate(block =>
    Array.from(block.querySelectorAll('span')).some(span => getComputedStyle(span).color !== getComputedStyle(block).color))).toBe(true)
  await expect(diagram.locator('svg')).toContainText('Finished')
  await demo.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(source).toHaveValue(/python\nconst progress/)
  await demo.getByRole('button', { name: '重做', exact: true }).click()
  await expect(source).toHaveValue(/python\nprint\("abc"\)/)
})

test('文档工具栏能插入代码和图表，禁用远程图片时只编辑 Mermaid 源码', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await chooseScenario(page, '可视化编辑')
  const source = page.locator('textarea[aria-label=content]')
  const insert = async (name: string) => {
    await demo.getByRole('button', { name: '插入代码或图表' }).click()
    await page.getByRole('dialog').getByRole('button', { name }).click()
  }
  await demo.locator('article p').first().click()
  await insert('插入代码块')
  const code = demo.getByRole('textbox', { name: '代码块源码' })
  await expect(code).toBeFocused()
  await code.fill('const html = "<b>test</b>"')
  await expect(source).toHaveValue(/const html = "<b>test<\/b>"/)
  await demo.locator('article p').last().click()
  await insert('插入 Mermaid 图')
  const diagram = demo.getByRole('textbox', { name: 'Mermaid 图源码' })
  await expect(diagram).toBeFocused()
  await diagram.fill('graph TD\nA --> B')
  await expect(source).toHaveValue(/mermaid\ngraph TD/)
  await expect(demo.locator('[data-document-fence] svg')).toHaveCount(0)
  await expect(demo).toContainText('仅显示 Mermaid 源码')
})

test('文档触屏追加行列后边缘控件不挡住单元格', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 788 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    await page.goto('/ui/ai-document-editor/')
    const demo = page.locator('[data-preview=AiDocumentEditor]')
    await expect(demo).toBeVisible()
    await chooseScenario(page, '编辑表格')
    await demo.locator('td').first().tap()
    await demo.getByRole('button', { name: '行操作', exact: true }).tap()
    await page.getByRole('dialog').getByRole('button', { name: '下方插入行' }).tap()
    await demo.getByRole('button', { name: '末尾添加行' }).tap()
    await demo.getByRole('button', { name: '末尾添加列' }).tap()
    await page.keyboard.insertText('复核')
    await expect(demo.locator('td').last()).toHaveText('复核')
    await expect(demo.locator('tr')).toHaveCount(5)
    await expect(demo.locator('th')).toHaveCount(3)
    await expect.poll(() => demo.evaluate((el) => {
      const table = el.querySelector('.hai-md-table-wrap')!.getBoundingClientRect()
      const handles = el.querySelectorAll('.handle')
      return handles.length === 4 && Array.from(handles).every((handle) => {
        const button = handle.getBoundingClientRect()
        return button.right <= table.left || button.left >= table.right || button.bottom <= table.top || button.top >= table.bottom
      })
    })).toBe(true)
  }
  finally {
    await page.close()
  }
})

test('文档内编辑图源后撤销和重做保持光标，复制代码只含原文', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/ui/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('代码与图表').click()
  const fences = demo.locator('[data-document-fence]')
  await fences.first().locator('[data-edit-source]').click()
  const input = fences.first().getByRole('textbox')
  const offset = (await input.inputValue()).indexOf('设计评审')
  expect(offset).toBeGreaterThan(0)
  await input.evaluate((el: HTMLTextAreaElement, n) => el.setSelectionRange(n, n), offset)
  await page.keyboard.type('UI ')
  await page.keyboard.press('Control+z')
  await expect(input).toBeFocused()
  await expect(input).toHaveJSProperty('selectionStart', offset)
  await page.keyboard.press('Control+Shift+z')
  await expect(input).toBeFocused()
  await expect(input).toHaveJSProperty('selectionStart', offset + 3)
  await page.keyboard.insertText('新')
  await expect(input).toHaveValue(/UI 新设计评审/)
  await expect(fences.first().locator('svg')).toContainText('UI 新设计评审', { timeout: 10000 })
  await fences.last().getByRole('button', { name: '复制代码' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('const progress = (done: number, total: number) => done / total')
})

test('窄屏文档源码自动折行，长代码复制与回写仍为原文', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 320, height: 788 })
  await page.goto('/ui/en/ai-document-editor/')
  const demo = page.locator('[data-preview=AiDocumentEditor]')
  await expect(demo).toBeVisible()
  await chooseScenario(page, 'Code and diagrams')
  const fences = demo.locator('[data-document-fence]')
  const diagram = fences.first()
  await diagram.getByRole('button', { name: 'Edit source' }).click()
  const input = diagram.getByRole('textbox')
  expect(await input.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const bar = diagram.locator('.bar')
  expect(await bar.evaluate(el => el.clientHeight < 60 && el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  const code = fences.last()
  await code.getByRole('button', { name: 'Edit source' }).click()
  const value = `const token = "${'x'.repeat(100)}"`
  await code.getByRole('textbox').fill(value)
  await code.getByRole('button', { name: 'Done editing' }).click()
  expect(await code.locator('.hai-hl').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
  await code.getByRole('button', { name: 'Copy code' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value)
  expect(await page.locator('textarea[aria-label=content]').inputValue()).toContain(value)
})

test('数据表主从行各自排序和分页，子表操作保留在当前记录，展开不改变斑马纹', async ({ page }) => {
  await page.goto('/ui/data-table/')
  const demo = page.locator('[data-preview=DataTable]')
  await expect(demo).toBeVisible()
  const presets = page.locator('.presets')
  await presets.getByText('主从表').click()
  const tasks = demo.locator('.detail-panel').filter({ hasText: 'Yuki 的任务' })
  await expect(tasks).toBeVisible()
  await tasks.getByRole('button', { name: '标为完成' }).first().click()
  await expect(demo.locator('tbody > tr').first()).toContainText('1 / 4')
  await tasks.getByRole('button', { name: '下一页' }).click()
  await expect(tasks.locator('tbody')).toContainText('团队周报')
  await demo.getByRole('button', { name: '展开 1 的明细' }).click()
  const other = demo.locator('.detail-panel').filter({ hasText: 'Lin 的任务' })
  await expect(other.locator('tbody')).toContainText('设计评审')
  await expect(other.getByText('重新打开')).toHaveCount(0)
  await tasks.getByRole('button', { name: '工时' }).click()
  await expect(tasks.locator('tbody tr').first()).toContainText('团队成员')
  await tasks.getByRole('button', { name: '下一页' }).click()
  await expect(tasks.getByText('重新打开')).toBeVisible()
  await demo.getByRole('button', { name: '姓名' }).click()
  await expect(tasks.getByText('重新打开')).toBeVisible()
  await expect(other.locator('tbody')).toContainText('设计评审')
  await page.mouse.move(0, 0)
  const backgrounds = () => demo.locator('table').first().locator(':scope > tbody > .data-row > td:first-child').evaluateAll(cells =>
    cells.map(cell => getComputedStyle(cell).backgroundColor))
  for (const theme of ['light', 'dark']) {
    await page.locator('html').evaluate((el, theme) => el.setAttribute('data-theme', theme), theme)
    const colors = await backgrounds()
    expect(colors).toHaveLength(3)
    expect(colors[0]).toBe(colors[2])
    expect(colors[0]).not.toBe(colors[1])
  }
  await presets.getByText('无条纹').click()
  await page.mouse.move(0, 0)
  await expect.poll(async () => new Set(await backgrounds()).size).toBe(1)
})

test('数据表展开全部和收起全部按钮响应主题，可隐藏且保留单行操作', async ({ page }) => {
  await page.goto('/ui/data-table/')
  const demo = page.locator('[data-preview=DataTable]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('异步明细').click()
  await page.getByRole('checkbox', { name: 'defaultExpanded' }).uncheck()
  const toggle = demo.locator('.details-toggle')
  const panels = demo.locator('.detail-panel')
  const colors = new Set<string>()
  for (const theme of ['light', 'dark']) {
    await page.getByRole('button', { name: '选择主题' }).click()
    await page.locator(`[data-theme-option="${theme}"]`).click()
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme)
    await expect(toggle).toBeEnabled()
    await expect(toggle).toHaveText('展开全部')
    await page.mouse.move(0, 0)
    await toggle.hover()
    await expect(page.getByRole('tooltip')).toHaveText('展开本页全部明细')
    colors.add(await toggle.evaluate(el => getComputedStyle(el).color))
    await toggle.click()
    await expect(panels).toHaveCount(2)
    await expect(toggle).toHaveText('收起全部')
    await toggle.press('Enter')
    await expect(panels).toHaveCount(0)
  }
  expect(colors.size).toBe(2)
  await page.getByRole('checkbox', { name: 'showExpandAll' }).uncheck()
  await expect(toggle).toHaveCount(0)
  await demo.getByRole('button', { name: '展开 0 的明细' }).click()
  await expect(panels).toHaveCount(1)
})

test('数据表异步明细逐页展开，记住收起操作，分页尺寸跟随各级行距', async ({ page }) => {
  await page.goto('/ui/data-table/')
  const demo = page.locator('[data-preview=DataTable]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('异步明细').click()
  const panels = demo.locator('.detail-panel')
  await expect(panels).toHaveCount(2)
  const child = panels.first()
  const pager = demo.locator(':scope > [data-pagination-size]')
  await child.getByRole('button', { name: '下一页' }).click()
  await expect(child.locator('tbody')).toContainText('团队周报')
  await expect(panels.last()).toContainText('第 1 / 2 页')
  await expect(pager).toContainText('第 1 / 3 页')
  for (const [label, size, height] of [
    ['紧凑', 'xs', 32],
    ['标准', 'sm', 36],
    ['宽松', 'md', 40],
  ] as const) {
    await demo.getByRole('button', { name: /行距/ }).click()
    await page.getByRole('menuitem', { name: label }).click()
    const pagers = demo.locator(`[data-pagination-size=${size}]`)
    await expect(pagers).toHaveCount(3)
    expect(await pagers.evaluateAll(elements => elements.map(element => [
      element.querySelector('button')?.getBoundingClientRect().height,
      element.querySelector('[role="combobox"]')?.parentElement?.getBoundingClientRect().height,
      element.querySelector('input[type="number"]')?.parentElement?.getBoundingClientRect().height,
    ]))).toEqual(Array.from({ length: 3 }, () => [height, height, height]))
    await expect(child).toContainText('第 2 / 2 页')
    await expect(pager).toContainText('第 1 / 3 页')
  }
  await demo.getByRole('button', { name: '收起本页全部明细' }).click()
  await expect(panels).toHaveCount(0)
  await pager.getByRole('button', { name: '下一页' }).click()
  await expect(panels).toHaveCount(2)
  await expect(child).toContainText('Sam 的任务')
  await pager.getByRole('button', { name: '上一页' }).click()
  await expect(demo.getByRole('button', { name: '展开 0 的明细' })).toBeVisible()
  await expect(panels).toHaveCount(0)
  await demo.getByRole('button', { name: '展开本页全部明细' }).click()
  await expect(panels).toHaveCount(2)
  await child.getByRole('combobox').click()
  await page.getByRole('option', { name: '4', exact: true }).click()
  await expect(child.locator('tbody tr')).toHaveCount(4)
  await expect(panels.last().locator('tbody tr')).toHaveCount(2)
  await expect(pager).toContainText('第 1 / 3 页')
})

test('数据表跨页全选、仅取消本页、清空跨页与列统计', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ui/data-table/')
  const demo = page.locator('[data-preview=DataTable]')
  await expect(demo).toBeVisible()
  await chooseScenario(page, '跨页全选')
  await expect(demo.locator('.selection-summary')).toHaveCount(0)
  await expect(demo.locator('tfoot strong')).toHaveText(['3', '18', '6'])
  await demo.locator('thead input').check()
  await expect(demo.getByRole('status')).toContainText('已选本页 3 条')
  await demo.getByRole('button', { name: '选择全部 6 条' }).click()
  await expect(demo.getByRole('status')).toContainText('已选全部 6 条')
  await expect(demo.locator('tfoot strong')).toHaveText(['6', '84', '14'])
  await demo.getByRole('button', { name: '下一页' }).click()
  await expect(demo.locator('tbody input:checked')).toHaveCount(3)
  await demo.getByRole('button', { name: '取消本页选择' }).click()
  await expect(demo.locator('tbody input:checked')).toHaveCount(0)
  await expect(demo.getByRole('status')).toContainText('已选 3 项')
  await expect(demo.locator('tfoot strong')).toHaveText(['3', '66', '22'])
  await demo.getByRole('button', { name: '清空选择' }).click()
  await expect(demo.locator('.selection-summary')).toHaveCount(0)
  await demo.getByRole('button', { name: '全选范围' }).click()
  await page.getByRole('menuitem', { name: '选择全部 6 条' }).click()
  await expect(demo.locator('tbody input:checked')).toHaveCount(3)
  await demo.getByRole('button', { name: '全部统计' }).click()
  await page.getByRole('menuitem', { name: '本页统计' }).click()
  await expect(demo.locator('tfoot strong')).toHaveText(['3', '66', '22'])
  await expect(demo.getByRole('status')).toContainText('已选全部 6 条')
  await demo.locator('thead input').uncheck()
  await expect(demo.getByRole('status')).toContainText('已选 3 项')
  await chooseScenario(page, '列统计')
  await expect(demo.locator('tfoot strong')).toHaveText(['3', '18', '6', '82', '92'])
  await demo.getByRole('button', { name: '工时' }).click()
  await expect(demo.locator('tfoot strong')).toHaveText(['3', '18', '6', '82', '92'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('数据表窄屏可见子表、列统计和跨页范围，触摸操作保留名称', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 800 },
    hasTouch: true,
    isMobile: true,
  })
  try {
    await page.goto('/ui/en/data-table/')
    const demo = page.locator('[data-preview=DataTable]')
    await expect(demo).toBeVisible()
    for (const label of [
      'Row details',
      'Column summaries',
      'Select across pages',
      '10,000 rows',
    ]) {
      await chooseScenario(page, label)
      if (label === 'Row details') {
        const tasks = demo.locator('.detail-panel')
        await tasks.getByRole('button', { name: 'Mark done' }).first().tap()
        await expect(tasks.getByRole('button', { name: 'Reopen' })).toBeVisible()
        await expect(tasks.getByRole('button', { name: 'Hours' })).toBeInViewport()
      }
      expect(await demo.evaluate(el => [
        el,
        ...el.querySelectorAll('.overflow-x-auto'),
      ].every(child =>
        child.scrollWidth <= child.clientWidth + 1)), label).toBe(true)
    }
  }
  finally {
    await page.close()
  }
})

test('数据表大数据量只渲染当前页，三种密度可切换并在滚动时固定表头表尾', async ({ page }) => {
  await page.goto('/ui/data-table/')
  const demo = page.locator('[data-preview=DataTable]')
  await expect(demo).toBeVisible()
  await page.locator('.presets').getByText('一万条记录').click()
  const rows = demo.locator('tbody tr')
  await expect(rows).toHaveCount(25)
  const height = () => rows.first().evaluate(row => row.getBoundingClientRect().height)
  const compact = await height()
  await demo.getByRole('button', { name: /行距/ }).click()
  await page.getByRole('menuitem', { name: '标准' }).click()
  const normal = await height()
  expect(normal).toBeGreaterThan(compact)
  await demo.getByRole('button', { name: /行距/ }).press('Enter')
  await page.getByRole('menuitem', { name: '宽松' }).click()
  expect(await height()).toBeGreaterThan(normal)
  const scroller = demo.locator('.overflow-x-auto')
  const positions = () => scroller.evaluate(el => ['thead', 'tfoot'].map(tag => el.querySelector(tag)!.getBoundingClientRect().top))
  const before = await positions()
  await scroller.evaluate((el) => {
    el.scrollTop = 400
  })
  expect(await scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(300)
  expect(await positions()).toEqual(before)
  await demo.getByRole('button', { name: '下一页' }).click()
  await expect(rows.first().locator('td').first()).toHaveText('25')
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBe(0)
  await demo.getByRole('combobox').click()
  await page.getByRole('option', { name: '50', exact: true }).click()
  await expect(rows).toHaveCount(50)
  await expect(rows.first().locator('td').first()).toHaveText('0')
  await demo.getByRole('button', { name: '本页统计' }).click()
  await page.getByRole('menuitem', { name: '全部统计' }).click()
  await expect(demo.locator('tfoot strong').first()).toHaveText('10,000')
})

test('CRUD 操作组始终靠右，搜索多选、单独定制、归零和纯列表不留空位', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/crud-page/')
  const demo = page.locator('[data-preview="CrudPage"]')
  const choose = (name: string) => chooseScenario(page, name)
  const rows = demo.locator('tbody tr')
  const actions = demo.locator('.hai-filter-bar__actions')
  const checkBounds = async () => {
    await expect.poll(() => actions.evaluate((element) => {
      const parent = element.parentElement!
      const right = parent.getBoundingClientRect().right
      const bounds = element.getBoundingClientRect()
      if (Math.abs(bounds.right - right) > 1 || parent.scrollWidth > parent.clientWidth + 1)
        return false
      const controls = parent.querySelectorAll('.hai-control-surface, .hai-filter-bar__actions button, .hai-filter-bar__panel button[aria-pressed]')
      const rects = Array.from(controls, c => c.getBoundingClientRect()).filter(rect => rect.width > 0)
      return rects.every((rect, i) => rect.right <= right + 1 && !rects.slice(i + 1).some(other =>
        Math.min(rect.right, other.right) - Math.max(rect.left, other.left) > 1
        && Math.min(rect.bottom, other.bottom) - Math.max(rect.top, other.top) > 1))
    })).toBe(true)
  }
  await expect(rows).toHaveCount(6)
  await checkBounds()
  await choose('多选筛选')
  const input = demo.getByRole('combobox').first()
  await input.fill('启')
  await page.getByRole('option', { name: '已启用' }).click()
  await input.fill('待')
  await page.getByRole('option', { name: '待审核' }).click()
  await page.keyboard.press('Escape')
  await expect(rows).toHaveCount(6)
  for (const width of [1440, 1180, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 880 })
    await checkBounds()
  }
  await actions.getByRole('button', { name: /查询/ }).click()
  await expect(rows).toHaveCount(4)
  await expect(demo.locator('tbody')).not.toContainText('禁用')
  await actions.getByText('重置').click()
  await expect(rows).toHaveCount(6)
  await choose('自定义筛选')
  const disabled = demo.locator('.hai-filter-bar__panel').getByRole('button', { name: '禁用', exact: true, pressed: false })
  await disabled.click()
  await checkBounds()
  await actions.getByRole('button', { name: /查询/ }).click()
  await expect(rows).toHaveCount(2)
  await expect(demo.locator('.hai-filter-bar__panel').getByRole('button', { name: '禁用', pressed: true })).toBeVisible()
  await actions.getByText('重置').click()
  await expect(rows).toHaveCount(6)
  await expect(disabled).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 960 })
  await checkBounds()
  await choose('仅保留操作')
  await expect(demo.locator('h1')).toHaveCount(0)
  await checkBounds()
  const createButton = demo.getByRole('button', { name: '新建' })
  const create = await createButton.boundingBox()
  expect(Math.abs(create!.y - (await actions.boundingBox())!.y)).toBeLessThan(4)
  await choose('纯列表')
  await expect(demo.locator('h1, .hai-filter-bar, .action-cell')).toHaveCount(0)
  await expect(demo.locator('th')).toHaveCount(3)
  await expect(createButton).toHaveCount(0)
  await expect(demo.getByRole('button', { name: '列设置' })).toBeVisible()
})

test('CRUD 抽屉在短屏上固定操作区，行内错误不挡住保存，提交后能再次编辑', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/crud-page/')
  const demo = page.locator('[data-preview="CrudPage"]')
  await demo.getByRole('button', { name: '编辑', exact: true }).first().click()
  const drawer = page.getByRole('dialog')
  const name = drawer.locator('[name="name"]')
  await expect(name).toHaveValue('Yuki Tanaka')
  await page.setViewportSize({ width: 390, height: 340 })
  await name.fill('')
  const save = drawer.getByRole('button', { name: /保存/ })
  await save.click()
  await expect(drawer.locator('.field-message .text-error').first()).toBeVisible()
  await expect(name).toBeFocused()
  await expect(save).toBeInViewport()
  const zone = drawer.locator('.hai-drawer-body')
  const top = (await save.boundingBox())!.y
  expect(await zone.evaluate((body) => {
    body.scrollTop = body.scrollHeight
    return body.scrollTop > 0
  })).toBe(true)
  expect((await save.boundingBox())!.y).toBeCloseTo(top)
  await name.fill('Yuki Sun')
  await save.click()
  await expect(drawer).toBeHidden()
  await expect(demo.locator('tbody')).toContainText('Yuki Sun')
})

test('CRUD 三语页头和自定义筛选在临界宽度、深色及手机布局下不溢出', async ({ page }) => {
  for (const [locale, label] of [
    ['', '自定义筛选'],
    ['en/', 'Custom filter'],
    ['ja/', 'カスタム絞り込み'],
  ]) {
    await page.setViewportSize({ width: 904, height: 922 })
    await page.goto(`/ui/${locale}crud-page/`)
    const demo = page.locator('[data-preview=CrudPage]')
    await page.locator('.presets').getByText(label, { exact: true }).click()
    await page.locator('html').evaluate(el => el.setAttribute('data-theme', 'dark'))
    await demo.locator('button[aria-pressed]').first().click()
    await demo.locator('form button[type=submit]').click()
    await expect(demo.locator('tbody tr')).toHaveCount(2)
    for (const width of [904, 1280, 390, 320]) {
      await page.setViewportSize({ width, height: 922 })
      await expect.poll(() => demo.evaluate((element) => {
        const form = element.querySelector('form')!
        return document.documentElement.scrollWidth <= innerWidth
          && form.scrollWidth <= form.clientWidth + 1
          && element.scrollWidth <= element.clientWidth + 1
      })).toBe(true)
    }
  }
})

test('CRUD 首行操作提示越过固定表头并响应键盘，时间完整显示', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 990 })
  await page.goto('/ui/crud-page/')
  const demo = page.locator('[data-preview="CrudPage"]')
  await page.locator('.presets').getByText('时间列与操作提示', { exact: true }).click()
  const row = demo.locator('tbody tr').first()
  const edit = row.getByRole('button', { name: '编辑', exact: true })
  await edit.hover()
  const tip = page.getByRole('tooltip').filter({ hasText: '编辑' })
  await expect(tip).toBeInViewport()
  const bounds = await tip.boundingBox()
  expect(bounds).toBeTruthy()
  expect(await demo.locator('.action-cell button, .action-heading button').evaluateAll((buttons, box) =>
    buttons.every((button) => {
      const r = button.getBoundingClientRect()
      return !box || r.right <= box.x || r.left >= box.x + box.width || r.bottom <= box.y || r.top >= box.y + box.height
    }), bounds)).toBe(true)
  expect(await tip.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return el.matches(':popover-open') && r.left >= 0 && r.right <= innerWidth && r.top >= 0
  })).toBe(true)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await page.mouse.move(0, 0)
  await edit.focus()
  await expect(tip).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(tip).toHaveCount(0)
  await expect(page.getByRole('tooltip').filter({ hasText: '删除' })).toBeVisible()
  for (const width of [1440, 904, 390, 320]) {
    await page.setViewportSize({ width, height: 860 })
    const dates = row.locator('td').filter({ hasText: /2026-12-24/ })
    await expect(dates).toHaveCount(2)
    expect(await dates.evaluateAll(cells => cells.every((cell) => {
      const range = document.createRange()
      range.selectNodeContents(cell)
      const rect = range.getBoundingClientRect()
      return rect.height < 25 && rect.width <= cell.clientWidth
    }))).toBe(true)
  }
})

test('Pages 账号规则展示具体的用户名、邮箱与密码要求，修改后清除行内提示', async ({ page }) => {
  await page.goto('/ui/crud-edit-panel/')
  await page.locator('.presets').getByText('账号规则', { exact: true }).click()
  const drawer = page.getByRole('dialog')
  const password = drawer.locator('input[name="password"]')
  const username = drawer.locator('input[name="username"]')
  await username.fill('x!')
  await password.fill('123456')
  await password.press('Tab')
  await expect(drawer.locator('[data-field="password"] .field-message .text-error')).toContainText('8–128')
  await expect(drawer.locator('[data-field="username"] .field-message .text-error')).toContainText('3–20')
  await password.fill('12345678')
  await expect(drawer.locator('[data-field="password"] .text-error').last()).toContainText('小写')
  await password.fill('sample123')
  await username.fill('example_user')
  await expect(drawer.locator('.field-message .text-error')).toHaveCount(0)
})

test('独立筛选栏和 TableToolbar 的多选、插槽、查询、翻页和重置一致', async ({ page }) => {
  await page.goto('/ui/table-toolbar/')
  const presets = page.locator('.presets')
  const toolbar = page.locator('[data-preview=TableToolbar]')
  const table = toolbar.getByRole('table')
  await presets.getByText('多选筛选', { exact: true }).click()
  await expect(table).toContainText('reports-ci')
  await expect(table).not.toContainText('postgresql')
  await toolbar.getByRole('button', { name: '下一页' }).click()
  await expect(table).toContainText('staff')
  await toolbar.getByRole('button', { name: '重置' }).click()
  await expect(table).toContainText('postgresql')
  await presets.getByText('自定义筛选', { exact: true }).click()
  for (const service of ['gitlab', 'ldap'])
    await toolbar.getByRole('button', { name: service, exact: true }).click()
  await expect(table).toContainText('postgresql')
  await toolbar.getByRole('button', { name: /查询/ }).click()
  await expect(table).toContainText('reports-ci')
  await expect(table).not.toContainText('postgresql')
  await expect(page.locator('.content pre')).toContainText('snippet filterControl')
  await page.goto('/ui/crud-filter-bar/')
  await presets.getByText('自定义筛选', { exact: true }).click()
  const bar = page.locator('[data-preview=CrudFilterBar]')
  const active = bar.getByRole('button', { name: '已启用', exact: true })
  await active.click()
  await expect(active).toHaveAttribute('aria-pressed', 'true')
  await bar.getByRole('button', { name: '重置' }).click()
  await expect(active).toHaveAttribute('aria-pressed', 'false')
})

test('独立抽屉固定底栏、顶部消息和账号进度演示与复制代码一致', async ({ page }) => {
  await page.goto('/ui/drawer/')
  const presets = page.locator('.presets')
  const code = page.locator('.content pre')
  await presets.getByText('固定底栏', { exact: true }).click()
  await page.setViewportSize({ width: 390, height: 320 })
  const drawer = page.getByRole('dialog')
  const close = drawer.locator('.hai-drawer-actions button')
  await expect(close).toBeInViewport()
  await drawer.locator('.hai-drawer-body').evaluate(el => el.scrollTo(0, el.scrollHeight))
  await expect(close).toBeInViewport()
  await close.click()
  await expect(drawer).toBeHidden()
  await expect(code).toContainText('snippet footer()')
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/ui/toast-container/')
  await presets.getByText('顶部居中', { exact: true }).click()
  await page.getByRole('button', { name: '打开示例' }).click()
  await expect(page.locator('.hai-toast-position[data-position=top-center]')).toBeInViewport()
  await expect(code).toContainText('top-center')
  await page.goto('/ui/guide-host/')
  await presets.getByText('账号进度', { exact: true }).click()
  await expect(code).toContainText('loadProgress')
  await expect(code).toContainText('onProgressChange')
})

test('CRUD 全页列表无外框，分页跟随数据，新建和搜索同排，弹窗与抽屉保持对齐', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/crud-page/')
  const demo = page.locator('[data-preview=CrudPage]')
  const choose = (label: string) => page.locator('.presets').getByText(label, { exact: true }).click()
  await choose('全页列表')
  const list = demo.locator('.hai-crud-list')
  await expect(list).toHaveCSS('border-top-width', '0px')
  await expect(list).toHaveCSS('border-radius', '0px')
  await expect(demo.locator('.card, h1')).toHaveCount(0)
  const create = demo.getByRole('button', { name: '新建', exact: true })
  const box = (await create.boundingBox())!
  const search = (await demo.locator('input[type=search]').boundingBox())!
  expect(box.x + box.width).toBeLessThan(search.x)
  expect(Math.abs(box.y - search.y)).toBeLessThan(4)
  await list.evaluate(el => el.style.minHeight = '620px')
  const rows = (await demo.locator('table').boundingBox())!
  const pager = (await list.locator('.hai-crud-pagination').boundingBox())!
  expect(Math.abs(rows.y + rows.height - pager.y)).toBeLessThan(2)

  for (const [label, selector] of [
    ['弹窗新建与编辑', '.hai-modal__panel'],
    ['抽屉新建与编辑', '.hai-drawer-panel'],
  ]) {
    await choose(label)
    for (const action of ['新建', '编辑']) {
      await demo.getByRole('button', { name: action, exact: true }).first().click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toHaveClass(/hai-crud-editor/)
      await expect(page.locator(selector).filter({ visible: true })).toHaveCount(1)
      await expect(dialog.locator('h3')).toHaveText(`${action}团队成员`)
      await expect(dialog.locator('[name=name]')).toHaveValue(action === '新建'
        ? ''
        : 'Yuki Tanaka')
      // 在同一帧内检查两条左边线，避免两次读取跨越抽屉滑入动画。
      expect(await dialog.evaluate((panel) => {
        const heading = panel.querySelector('h3')!.getBoundingClientRect()
        const field = panel.querySelector('[data-field=name]')!.getBoundingClientRect()
        return Math.abs(heading.x - field.x)
      })).toBeLessThan(2)
      await page.setViewportSize({ width: 390, height: 420 })
      const submit = dialog.locator('[type=submit]')
      await expect(submit).toBeInViewport()
      await dialog.locator('[name=name]').fill('')
      await submit.click()
      await expect(dialog.locator('.field-message .text-error').first()).toBeVisible()
      await expect(submit).toBeInViewport()
      await dialog.getByRole('button', { name: '取消', exact: true }).click()
      await expect(dialog).toBeHidden()
      await page.setViewportSize({ width: 1440, height: 960 })
    }
  }
})

test('工作区入口和响应式成员示例可直接预览，切换名片沿用筛选和操作', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/ui/workspace-sidebar/')
  const primary = page.locator('[data-preview="WorkspaceSidebar"] nav')
  await expect(primary.locator('a[aria-current="page"]')).toBeVisible()
  await chooseScenario(page, '团队周报')
  await expect(primary).toContainText('团队周报')
  await page.goto('/ui/workspace-link/')
  const link = page.locator('[data-preview="WorkspaceLink"] a')
  await expect(link).toHaveAttribute('href', '#api')
  await link.press('Enter')
  await expect(page).toHaveURL(/workspace-link\/#api$/)

  await page.goto('/ui/crud-page/')
  const demo = page.locator('[data-preview="CrudPage"]')
  await chooseScenario(page, '快捷筛选与名片')
  const quick = demo.getByRole('group', { name: '状态', exact: true })
  await quick.getByRole('button', { name: '待审核' }).click()
  await expect(demo.locator('tbody tr')).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  const cards = demo.getByRole('article')
  await expect(cards).toHaveCount(2)
  await expect(cards.first().getByRole('heading')).toHaveText('Lin Chen')
  await expect(cards.first()).toContainText('lin@example.com')
  await expect(cards.first().locator('dt')).toHaveText('状态')
  await expect(cards.first().locator('dd')).toHaveText('待审核')
  await cards.first().getByRole('button', { name: '详情', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await demo.getByRole('button', { name: '表格视图' }).click()
  await expect(demo.locator('tbody tr')).toHaveCount(2)
  await quick.getByRole('button', { name: '全部显示' }).click()
  await expect(demo.locator('tbody tr')).toHaveCount(6)
})

test('CrudPage 自选名片字段场景保留时间列，复制代码包含 cardFields', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/ui/crud-page/#api')
  const field = page.getByRole('button', { name: '演示 cardFields' })
  await expect(page.getByRole('row').filter({ has: field })).toContainText('自选名片字段')
  await field.click()
  const demo = page.locator('[data-preview="CrudPage"]')
  await expect(demo.locator('thead')).toContainText('创建时间')
  await expect(demo.locator('thead')).toContainText('更新时间')
  await demo.getByRole('button', { name: '名片视图' }).click()
  const member = demo.getByRole('article').filter({ hasText: 'lin@example.com' })
  await expect(member.getByRole('heading')).toHaveText('Lin Chen')
  await expect(member).toContainText('lin@example.com')
  await expect(member.locator('dt')).toHaveText(['状态'])
  await page.getByRole('button', { name: '复制代码', exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('cardFields={["name","email","status"]}')
  const code = await page.evaluate(() => navigator.clipboard.readText())
  expect(code).toContain('responsiveCards')
  expect(code).not.toContain('#snippet card(')
})

test('工作区二级导航按数量、实际宽度和分组切换，保留任务并支持键盘及抽屉搜索', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 970 })
  await page.goto('/ui/workspace-navigation/')
  const demo = page.getByTestId('project-workspace')
  const menu = demo.getByRole('navigation', { name: '项目目录' })
  await chooseScenario(page, '1 项 · 直达')
  await expect(menu).toHaveCount(0)
  await chooseScenario(page, '3 项 · 自动')
  await expect(menu).toHaveAttribute('data-mode', 'horizontal')
  const tasks = demo.getByRole('checkbox')
  await tasks.last().check()
  const links = menu.getByRole('link')
  await links.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(links.nth(1)).toBeFocused()
  await expect(links.first()).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('Enter')
  await expect(links.nth(1)).toHaveAttribute('aria-current', 'page')
  await links.first().click()
  await expect(tasks.last()).toBeChecked()

  // 同一容器模拟更长的翻译，标签放不下时退回侧栏，释放宽度后恢复。
  const style = await page.addStyleTag({ content: '[data-testid="project-workspace"] { letter-spacing: 5rem }' })
  await expect(menu).toHaveAttribute('data-mode', 'vertical')
  await style.evaluate(node => node.remove())
  await expect(menu).toHaveAttribute('data-mode', 'horizontal')
  await expect(tasks.last()).toBeChecked()

  await chooseScenario(page, '8 项 · 自动')
  await expect(menu).toHaveAttribute('data-mode', 'vertical')
  const collapse = demo.getByRole('button', { name: '收起二级菜单' })
  await collapse.click()
  const expand = demo.locator('[data-toggle-pane="first"]')
  await expect(expand).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(collapse).toBeFocused()
  await expect(links).toHaveCount(8)
  await chooseScenario(page, '固定横向')
  await expect(menu).toHaveAttribute('data-mode', 'horizontal')
  await chooseScenario(page, '固定纵向')
  await expect(menu).toHaveAttribute('data-mode', 'vertical')
  await chooseScenario(page, '树形导航')
  await expect(menu).toHaveAttribute('data-mode', 'tree')
  await chooseScenario(page, '16 项 · 分组')
  await expect(menu).toHaveAttribute('data-mode', 'tree')
  await tasks.last().check()
  await page.setViewportSize({ width: 390, height: 844 })
  const open = demo.locator('header button[aria-haspopup="dialog"]')
  await open.click()
  const drawer = page.getByRole('dialog')
  await expect(drawer).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await expect(tasks.last()).toBeChecked()
  await open.click()
  await drawer.getByRole('searchbox').fill('订单')
  await expect(drawer.getByRole('link')).toHaveCount(1)
  await expect(drawer.getByText('运营工具')).toBeVisible()
  await drawer.getByRole('link', { name: '订单中心' }).click()
  await expect(drawer).toHaveCount(0)
  await expect(demo.getByText('订单中心').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
