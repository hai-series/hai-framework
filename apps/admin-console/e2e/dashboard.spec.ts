import { expect, test } from '@playwright/test'
import { dutyAccounts, loginOnPage, registerAndLogin } from './helpers'

test('匿名访问后台进入登录页', async ({ page }) => {
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/auth\/login/)
  await expect(page.locator('#login-username')).toBeVisible()
})

test('根路径进入仪表盘，统计入口不重复，按权限进入审计记录', async ({ page, request }) => {
  await registerAndLogin(page, request, 'dashboard')
  await page.goto('/')
  await expect(page).toHaveURL(/\/admin\/?$/)
  await expect(page.locator('h1')).toBeVisible()
  const values = page.locator('[data-testid^="dashboard-stat-"]')
  await expect(values).toHaveCount(3)
  await expect(values).toHaveText([/\d+/, /\d+/, /\d+/])
  await expect(page.getByRole('link', { name: '查看全部', exact: true })).toHaveCount(0)
  expect((await page.request.get('/admin/logs')).status()).toBe(403)
  for (const target of ['users', 'roles', 'permissions']) {
    await expect(page.getByTestId(`dashboard-stat-${target}`).getByRole('link', { name: /^打开/ })).toHaveAttribute('href', `/admin/iam/${target}`)
    await expect(page.locator(`main a[href="/admin/iam/${target}"]`)).toHaveCount(1)
  }
  await page.getByTestId('dashboard-stat-users').getByRole('link', { name: '打开用户管理' }).click()
  await expect(page).toHaveURL(/\/admin\/iam\/users/)
  await expect(page.locator('table')).toBeVisible()
  await page.request.post('/api/auth/logout')
  await loginOnPage(page, dutyAccounts.audit.username, dutyAccounts.audit.password)
  await expect(values).toHaveCount(1)
  const primary = page.getByTestId('admin-primary')
  await expect(primary.locator('a[href^="/admin/iam"]')).toHaveCount(0)
  await expect(primary.locator('a[href="/admin/logs"]')).toBeVisible()
  await expect(page.getByTestId('dashboard-stat-logs').getByRole('link')).toHaveAttribute('href', '/admin/logs')
  await expect(page.locator('main a[href^="/admin/iam/"]')).toHaveCount(0)
  await expect(values).toHaveText([/\d+/])
  expect((await page.request.get('/admin/logs?sortBy=DROP_TABLE')).status()).toBe(400)
  await expect(page.getByRole('link', { name: '查看全部', exact: true })).toHaveAttribute('href', '/admin/logs')
  await page.getByRole('link', { name: '查看全部', exact: true }).click()
  const secondary = page.getByTestId('admin-secondary')
  await expect(secondary.getByRole('link')).toHaveCount(1)
  await expect(secondary.locator('[aria-current=page]')).toHaveAttribute('href', '/admin/logs')
  await expect(page.locator('table')).toBeVisible()
})
