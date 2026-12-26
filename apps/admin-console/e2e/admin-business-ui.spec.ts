import type { Page, TestInfo } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { dutyAccounts, loginOnPage, registerAndLogin, waitForHydration } from './helpers'

const mobile = { width: 390, height: 844 }
test.use({
  viewport: { width: 1440, height: 900 },
})

async function capture(page: Page, info: TestInfo, name: string) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({
    path: info.outputPath(`${name}.png`),
    animations: 'disabled',
  })
}

test('业务页面 · 用户列表仅展示已提交条件，单项移除保留排序与分页大小', async ({ page, request }, info) => {
  await registerAndLogin(page, request, 'members')
  await expect(page.getByTestId('dashboard-stat-users').getByRole('link', { name: /^已启用/ })).toBeVisible()
  await capture(page, info, 'dashboard')
  await page.setViewportSize(mobile)
  await capture(page, info, 'dashboard-mobile')
  await page.getByTestId('dashboard-stat-users').getByRole('link', { name: /^已启用/ }).click()
  await expect(page).toHaveURL(/\/admin\/iam\/users\?accountStatus=active/)
  await expect(page.getByTestId('applied-filters')).toContainText('激活')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/admin/iam/users?search=admin&accountStatus=active&sortBy=username&sortDirection=asc&pageSize=10&page=1')
  await waitForHydration(page)
  const filters = page.getByTestId('applied-filters')
  await expect(filters.getByRole('link')).toHaveCount(2)
  await expect(filters).toContainText('激活')
  await expect(page.locator('tbody')).toContainText('audit_admin')
  await expect(page.locator('tbody')).toContainText('长期账号')
  await expect(page.locator('tbody')).toContainText('激活')
  await capture(page, info, 'users')
  const input = page.locator('main input[type="search"]')
  await input.fill('draft')
  await expect(filters).toContainText('admin')
  await expect(filters).not.toContainText('draft')
  await filters.locator('[data-filter="search"]').click()
  await expect(filters.getByRole('link')).toHaveCount(1)
  await expect(input).toHaveValue('')
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    accountStatus: 'active',
    sortBy: 'username',
    sortDirection: 'asc',
    pageSize: '10',
  })
  await expect(page.locator('tbody')).toContainText('business_operator')
  await page.setViewportSize(mobile)
  await capture(page, info, 'users-mobile')
  await filters.getByRole('link').click()
  await expect(filters).toHaveCount(0)
})

test('业务页面 · 角色详情按资源和代码检索权限，窄屏返回树后可查看对应成员', async ({ page, request }, info) => {
  const account = await registerAndLogin(page, request, 'roles')
  await page.goto('/admin/iam/roles')
  await waitForHydration(page)
  await page.getByRole('row').filter({ hasText: '访客' }).getByRole('button', { name: '详情', exact: true }).click()
  await expect(page.getByTestId('role-inspect')).toContainText('0 个权限')
  await expect(page.getByRole('tree')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('role-inspect')).toBeHidden()
  await page.getByRole('row').filter({ hasText: '系统管理员' }).getByRole('button', { name: '详情', exact: true }).click()
  const panel = page.getByRole('dialog')
  const tree = panel.getByRole('tree')
  await expect(tree).toBeVisible()
  const userGroup = tree.getByRole('treeitem', { name: /^user\s*\d+$/ })
  await expect(userGroup).toBeVisible()
  await userGroup.click()
  const details = panel.locator('[data-master-detail]')
  await expect(details).toContainText('user:read')
  await expect(details).not.toContainText('role:read')
  await capture(page, info, 'roles')
  await panel.getByRole('searchbox').fill('user:read')
  const item = tree.getByRole('treeitem').filter({ hasText: 'user:read' })
  await item.press('Enter')
  await expect(details.locator('code')).toHaveText(['user:read'])
  await page.setViewportSize(mobile)
  const back = panel.getByRole('button', { name: '返回列表' })
  await expect(back).toBeVisible()
  await expect(panel).toBeInViewport({ ratio: 0.99 })
  await expect(tree).toBeHidden()
  await capture(page, info, 'roles-mobile')
  await back.click()
  await expect(item).toBeFocused()
  await expect(panel.getByRole('searchbox')).toHaveValue('user:read')
  await panel.getByRole('link', { name: '查看成员' }).click()
  await expect(page).toHaveURL(/\/admin\/iam\/users\?role=admin/)
  await expect(page.getByTestId('applied-filters')).toContainText('系统管理员')
  await expect(page.locator('tbody')).toContainText(account.username)
  await capture(page, info, 'members-mobile')
})

test('业务页面 · 权限匹配总数与本页分布分开显示，浮层可用键盘关闭', async ({ page, request }, info) => {
  await registerAndLogin(page, request, 'access')
  await page.goto('/admin/iam/permissions?pageSize=10')
  await waitForHydration(page)
  const cards = page.getByTestId('permission-metrics')
  await expect(cards).toContainText('匹配权限总数')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(10)
  const trigger = cards.getByRole('button', { name: '本页资源分布' })
  await trigger.press('Enter')
  const distribution = page.getByRole('dialog', { name: '本页资源分布' })
  await expect(distribution).toBeVisible()
  const counts = await distribution.locator('progress').evaluateAll(bars => bars.map(bar => bar.value))
  expect(counts.reduce((total, count) => total + count, 0)).toBe(10)
  await expect(distribution.getByRole('progressbar', { name: '未设置' })).toBeVisible()
  await capture(page, info, 'permissions')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await page.goto('/admin/iam/permissions?type=api')
  await waitForHydration(page)
  await expect(page.getByTestId('applied-filters')).toContainText('API')
  await page.setViewportSize(mobile)
  await cards.getByRole('button', { name: '本页操作类型分布' }).click()
  await expect(page.getByRole('dialog', { name: '本页操作类型分布' })).toBeVisible()
  await capture(page, info, 'permissions-mobile')
})

test('业务页面 · 权限与用户详情展示关联角色并可进入对应列表', async ({ page, request }, info) => {
  const user = await registerAndLogin(page, request, 'links')
  await page.goto('/admin/iam/permissions?pageSize=100')
  await waitForHydration(page)
  const row = page.getByRole('row').filter({ hasText: 'dashboard:view' })
  await row.getByRole('button', { name: '详情', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('link', { name: '系统管理员' })).toBeVisible()
  await expect(dialog.getByRole('link', { name: '审计管理员' })).toBeVisible()
  expect(await dialog.getByRole('link').count()).toBeGreaterThan(3)
  await capture(page, info, 'permission-roles')
  await dialog.getByRole('link', { name: '审计管理员' }).click()
  await expect(page.getByTestId('applied-filters')).toContainText('审计管理员')
  await expect(page.locator('tbody')).toContainText('审计管理员')
  await page.goto(`/admin/iam/users?search=${encodeURIComponent(user.username)}`)
  await waitForHydration(page)
  await page.getByRole('row').filter({ hasText: user.username }).getByRole('button', { name: '详情', exact: true }).click()
  await dialog.getByRole('link', { name: '系统管理员' }).click()
  await expect(page.getByTestId('applied-filters')).toContainText('系统管理员')
  await expect(page.locator('tbody')).toContainText('系统管理员')
})

test('业务页面 · 审计阅读器区分本页与所选，筛选只影响阅读内容，翻页清空选择', async ({ page }, info) => {
  await loginOnPage(page, dutyAccounts.audit.username, dutyAccounts.audit.password)
  await expect(page.getByTestId('dashboard-stat-logs')).toBeVisible()
  await expect(page.getByTestId('dashboard-stat-users')).toHaveCount(0)
  await page.goto('/admin/logs?category=system&pageSize=10')
  await waitForHydration(page)
  await expect(page.getByTestId('applied-filters')).toBeVisible()
  await page.getByRole('button', { name: '近7日活动统计' }).click()
  await expect(page.getByRole('dialog', { name: '近7日活动统计' }).getByRole('listitem').first()).toBeVisible()
  await capture(page, info, 'audit-stats')
  await page.keyboard.press('Escape')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(10)
  await rows.nth(0).getByRole('checkbox').check()
  await rows.nth(1).getByRole('checkbox').check()
  await expect(page.getByText('已选 2 项')).toBeVisible()
  await capture(page, info, 'audit')
  const selected = page.getByTestId('audit-read-selected')
  const reader = page.getByTestId('audit-reader')
  // 打开后直接用键盘退出，焦点应在滑入动画结束前就进入抽屉。
  await selected.click()
  await expect(reader).toBeAttached()
  await page.keyboard.press('Escape')
  await expect(reader).toHaveCount(0)
  await expect(selected).toBeFocused()
  await selected.click()
  const lines = reader.getByRole('region').locator(':scope > div')
  await expect(lines).toHaveCount(2)
  await expect(reader).not.toContainText('audit_admin')
  await expect(reader).not.toContainText('"method"')
  await reader.getByRole('searchbox').fill('no_result_in_logs')
  await expect(reader).toContainText('没有匹配的日志')
  await page.keyboard.press('Escape')
  await expect(reader).toHaveCount(0)
  await expect(rows).toHaveCount(10)
  await expect(page.getByText('已选 2 项')).toBeVisible()
  await page.getByTestId('audit-read-page').click()
  await expect(lines).toHaveCount(10)
  await expect(reader.getByRole('searchbox')).toHaveValue('')
  await capture(page, info, 'audit-reader')
  await page.locator('html').evaluate(el => el.setAttribute('data-theme', 'dark'))
  await capture(page, info, 'audit-dark')
  await page.setViewportSize(mobile)
  await capture(page, info, 'audit-reader-mobile')
  await page.keyboard.press('Escape')
  await expect(reader).toHaveCount(0)
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await expect(page).toHaveURL(/page=2/)
  await expect(selected).toHaveCount(0)
  await expect(page.locator('tbody input:checked')).toHaveCount(0)
})

test('业务页面 · 权限统计与筛选在英文和日文窄屏下使用对应语言', async ({ page, request }, info) => {
  await registerAndLogin(page, request, 'locales')
  await page.setViewportSize(mobile)
  for (const [locale, heading] of [
    ['en-US', 'Matching permissions'],
    ['ja-JP', '該当する権限の総数'],
  ] as const) {
    await page.context().addCookies([
      { name: 'PARAGLIDE_LOCALE', value: locale, url: new URL(page.url()).origin },
    ])
    await page.goto('/admin/iam/permissions?type=api')
    await waitForHydration(page)
    await expect(page.getByTestId('permission-metrics')).toContainText(heading)
    await expect(page.getByTestId('applied-filters')).toContainText('API')
    await capture(page, info, `permissions-${locale}`)
  }
})

test('侧栏分隔条的左右边缘均可点击，收起和恢复后不被侧栏覆盖', async ({ page, request }, info) => {
  await registerAndLogin(page, request, 'sidebar')
  await waitForHydration(page)
  const rail = page.locator('.hai-split > .rail:visible').first()
  const button = rail.locator('[data-toggle-pane="first"]')
  await expect(button).toBeVisible()
  const edgeVisible = () => button.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return [rect.left + 1, rect.right - 1].every(x => el.contains(document.elementFromPoint(x, rect.top + rect.height / 2)))
  })
  await expect.poll(edgeVisible).toBe(true)
  await capture(page, info, 'sidebar-expanded')
  const box = (await rail.boundingBox())!
  await page.screenshot({
    path: info.outputPath('sidebar-control.png'),
    clip: {
      x: 0,
      y: 56,
      width: box.x + box.width + 225,
      height: box.height - 72,
    },
    animations: 'disabled',
  })
  await button.click({
    position: { x: 1, y: 12 },
  })
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(edgeVisible).toBe(true)
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  await expect.poll(edgeVisible).toBe(true)
})

test('业务页面 · 排序只请求已提交条件，保留草稿并可从无匹配结果恢复', async ({ page, request }) => {
  await registerAndLogin(page, request, 'members')
  await page.goto('/admin/iam/users?search=audit')
  await waitForHydration(page)
  const queries: URL[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('/users/__data.json'))
      queries.push(url)
  })
  const input = page.locator('main input[type="search"]')
  await input.fill('draft_X')
  await page.locator('thead th').filter({ hasText: '用户名' }).locator('button').first().click()
  await expect(page).toHaveURL(/sortBy=username/)
  await expect(input).toHaveValue('draft_X')
  expect(queries.map(url => url.searchParams.get('search'))).toEqual(['audit'])
  await input.fill('no-matching-account-704')
  await input.press('Enter')
  await expect(page.getByText('没有符合当前条件的记录')).toBeVisible()
  await page.getByRole('button', { name: '清除筛选条件' }).click()
  await expect(page.locator('tbody')).toContainText('business_operator')
  expect(queries.map(url => url.searchParams.get('search'))).toEqual(['audit', 'no-matching-account-704', null])
  await page.setViewportSize(mobile)
  await expect(page.locator('tbody tr').first().getByRole('button', { name: '编辑', exact: true })).toBeInViewport()
})

test('业务页面 · 键盘展开折叠分组，移动菜单关闭后恢复焦点', async ({ page, request }) => {
  await registerAndLogin(page, request, 'members')
  await page.getByRole('button', { name: '收起菜单', exact: true }).click()
  const group = page.getByTestId('admin-primary').getByRole('link', { name: '身份与访问', exact: true })
  await group.press('Enter')
  await expect(group).toHaveAttribute('aria-current', 'true')
  const users = page.getByTestId('admin-secondary').getByRole('link', { name: '用户管理', exact: true })
  await expect(users).toHaveAttribute('aria-current', 'page')
  await page.setViewportSize(mobile)
  const open = page.getByRole('button', { name: '打开', exact: true })
  await expect(group).toHaveCount(0)
  await open.press('Enter')
  const menu = page.getByRole('dialog', { name: '展开菜单' })
  await expect(menu).toBeVisible()
  for (const key of ['Shift+Tab', 'Tab', 'Tab']) {
    await page.keyboard.press(key)
    await expect.poll(() => menu.evaluate(element => element.contains(document.activeElement))).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(open).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(users).toHaveAttribute('aria-current', 'page')
})
