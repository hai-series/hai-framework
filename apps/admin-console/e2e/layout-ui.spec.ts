import { expect, test } from '@playwright/test'
import { dutyAccounts, expectFullWidth, loginOnPage, registerAndLogin } from './helpers'

test('侧栏导航、别名重定向和环境标记反映真实页面', async ({ page, request }, testInfo) => {
  await registerAndLogin(page, request, 'layout')
  await page.setViewportSize({ width: 1440, height: 900 })
  const sidebar = page.getByTestId('admin-primary')
  const secondary = page.getByTestId('admin-secondary')
  await expect(sidebar.locator('a[href="/admin"]').first()).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('app-environment-badge')).toHaveCount(0)
  const galleryAlias = await page.request.get('/admin/ui-gallery', { maxRedirects: 0 })
  expect(galleryAlias.status()).toBe(302)
  expect(galleryAlias.headers().location).toBe('/admin/ui-gallery/primitives')
  for (const [entry, links] of [
    [
      '/admin/iam/users',
      ['/admin/iam/users', '/admin/iam/roles', '/admin/iam/permissions'],
    ],
    [
      '/admin',
      ['/admin', '/admin/modules'],
    ],
    [
      '/admin/ui-gallery/primitives',
      ['/admin/ui-gallery/primitives', '/admin/ui-gallery/compounds'],
    ],
  ] as const) {
    await sidebar.locator(`a[href="${entry}"]`).click()
    await expect(page).toHaveURL(new RegExp(`${entry}$`))
    for (const target of links) {
      const link = secondary.locator(`a[href="${target}"]`)
      await link.click()
      await expect(page).toHaveURL(new RegExp(`${target}$`))
      await expect(link).toHaveAttribute('aria-current', 'page')
      await expect(page.locator('h1').first()).toBeVisible()
      if (target === '/admin/iam/users') {
        await expect(page.locator('table')).toBeVisible()
        await page.screenshot({
          path: testInfo.outputPath('iam-wide.png'),
          animations: 'disabled',
        })
      }
    }
  }
  await page.reload()
  await expect(secondary.locator('[aria-current=page]')).toHaveAttribute('href', '/admin/ui-gallery/compounds')
  for (const alias of ['/admin/iam', '/admin/users']) {
    await page.goto(alias)
    await expect(page).toHaveURL(/\/admin\/iam\/users/)
    await expect(page.locator('table')).toBeVisible()
  }
  await expect(sidebar.locator('a[href="/admin/settings"]')).toHaveCount(0)
  await page.request.post('/api/auth/logout')
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  await page.locator('aside a[href="/admin/settings"]').first().click()
  await expect(page).toHaveURL(/\/admin\/settings$/)
  await expect(page.locator('h1').first()).toBeVisible()
})

test('用户菜单可进入资料页并登出，原会话随后不能访问后台', async ({ page, request }) => {
  const user = await registerAndLogin(page, request, 'menu')
  const menu = page.locator('.user-menu-container')
  await expect(menu.getByText(user.username, { exact: true })).toBeVisible()
  const trigger = menu.locator(':scope > button')
  await trigger.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await menu.locator('a[href="/admin/profile"]').press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(menu.locator('a[href="/admin/profile"]')).toBeHidden()
  await trigger.click()
  await expect(menu.getByText(`@${user.username}`)).toBeVisible()
  await expect(menu.locator('a[href="/admin/settings"]')).toHaveCount(0)
  await menu.locator('a[href="/admin/profile"]').click()
  await expect(page.locator('.user-profile input[name="username"]')).toHaveValue(user.username)
  await menu.locator(':scope > button').click()
  await menu.locator('[class*="text-error"]').click()
  await expect(page).toHaveURL(/\/auth\/login/)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/auth\/login/)
})

test('两级导航跟随内容页，切换资料与密码时保留草稿，手机可从抽屉返回', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await registerAndLogin(page, request, 'layout')
  const primary = page.getByTestId('admin-primary')
  const secondary = page.getByTestId('admin-secondary')
  const profile = page.locator('.user-profile')
  const password = page.getByTestId('profile-password-card')
  await primary.locator('a[href="/admin/profile"]').click()
  await expect(profile).toBeVisible()
  await expect(password).toBeHidden()
  await expect(secondary.locator('[aria-current=page]')).toHaveAttribute('href', '/admin/profile')

  const dividers = page.getByRole('separator', { name: /.+/ })
  await expect(dividers).toHaveCount(2)
  await expect(dividers.locator('..').getByRole('button')).toHaveCount(0)
  await primary.getByRole('button', { name: '收起菜单' }).click()
  await expect(secondary).toBeVisible()
  await primary.getByRole('button', { name: '展开菜单' }).click()
  await expect(primary.getByRole('button', { name: '收起菜单' })).toBeVisible()
  await expectFullWidth(profile)
  const columns = await Promise.all([primary, secondary, profile].map(item => item.boundingBox()))
  expect(columns[0]!.x + columns[0]!.width).toBeLessThanOrEqual(columns[1]!.x)
  expect(columns[1]!.x + columns[1]!.width).toBeLessThanOrEqual(columns[2]!.x)
  await page.screenshot({
    path: testInfo.outputPath('profile-wide.png'),
    animations: 'disabled',
  })
  const name = profile.locator('input[name="displayName"]')
  await name.fill('Draft')
  await page.getByRole('button', { name: '收起二级菜单' }).click()
  await expect(secondary).toBeHidden()
  await expect(name).toHaveValue('Draft')
  const restore = page.locator('[data-toggle-pane="first"]:visible')
  await expect(restore).toBeFocused()
  await restore.press('Enter')
  await expect(page.getByRole('button', { name: '收起二级菜单' })).toBeFocused()
  await expect(secondary).toBeVisible()
  await secondary.locator('a[href$="#password"]').click()
  await expect(password).toBeVisible()
  await expect(profile).toBeHidden()
  await expect(secondary.locator('[aria-current=page]')).toHaveAttribute('href', '/admin/profile#password')
  await expectFullWidth(password.locator('.change-password-form'))
  await page.screenshot({
    path: testInfo.outputPath('password-wide.png'),
    animations: 'disabled',
  })
  await page.goBack()
  await expect(name).toHaveValue('Draft')
  await page.setViewportSize({ width: 1920, height: 960 })
  await primary.locator('button').last().click()
  await expectFullWidth(profile)
  await page.setViewportSize({ width: 768, height: 960 })
  await expectFullWidth(profile)
  await page.screenshot({
    path: testInfo.outputPath('profile-tablet.png'),
    animations: 'disabled',
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(secondary).toBeHidden()
  await expectFullWidth(profile)
  await page.screenshot({
    path: testInfo.outputPath('profile-mobile.png'),
    animations: 'disabled',
  })
  await page.getByTestId('admin-open-menu').click()
  const mobileLink = primary.locator('a[href$="#password"]')
  await expect(mobileLink).toBeInViewport()
  await page.screenshot({
    path: testInfo.outputPath('profile-nav-mobile.png'),
    animations: 'disabled',
  })
  await mobileLink.click()
  await expect(password).toBeVisible()
  await expect(primary).toHaveCount(0)
  await page.reload()
  await expect(password).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await page.screenshot({
    path: testInfo.outputPath('password-mobile.png'),
    animations: 'disabled',
  })
})
