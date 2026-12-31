import path from 'node:path'
import { core } from '@h-ai/core'
import { expect, test } from '@playwright/test'

const environment = core.config.loadEnvFiles({
  mode: 'test',
  envDir: path.resolve(import.meta.dirname, '..'),
})
if (!environment.success)
  throw new Error('The actual test environment could not be loaded')
const partnerPassword = environment.data.HAI_PARTNER_PASSWORD
if (!partnerPassword)
  throw new Error('Missing HAI_PARTNER_PASSWORD in the actual test configuration')
const partnerAdmin = {
  username: environment.data.HAI_PARTNER_USERNAME || 'partner-admin',
  password: partnerPassword,
}

interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: {
    code?: string
    message?: string
  }
}

test.describe('Corporate pages and partner flow', () => {
  test('手机菜单标识当前页面，Escape 关闭后焦点回到菜单按钮', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    const trigger = page.getByRole('button', { name: '菜单', exact: true })
    await trigger.press('Enter')
    await expect(trigger).toHaveAttribute('aria-expanded', 'true')
    const home = page.getByRole('link', { name: '首页', exact: true })
    await expect(home).toHaveAttribute('aria-current', 'page')
    await home.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await trigger.click()
    await page.getByRole('dialog', { name: '菜单' }).getByRole('link', { name: '服务', exact: true }).click()
    await expect(page).toHaveURL(/\/services$/)
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(page.locator('header nav a[aria-current="page"]')).toHaveAttribute('href', '/services')
  })

  test('failed logout keeps the administrator signed in for a successful retry', async ({ page, baseURL }, testInfo) => {
    const login = await page.request.post('/api/partners/admin/login', {
      headers: { Origin: new URL(baseURL!).origin },
      form: partnerAdmin,
    })
    expect(login.ok(), `Login returned HTTP ${login.status()}`).toBe(true)
    await page.goto('/partners/admin')
    await page.route('**/api/partners/admin/logout', route => route.fulfill({
      status: 500,
      json: {
        success: false,
        error: { code: 'INTERNAL_ERROR' },
      },
    }))
    const logout = page.getByRole('button', { name: /退出登录|Log Out|ログアウト/ })
    await logout.click()
    const notification = page.locator('.hai-toast-item[data-variant=error]')
    await expect(notification).toContainText('退出登录失败，请重试')
    await expect(page).toHaveURL(/\/partners\/admin$/)
    expect((await page.request.get('/api/partners/admin/records')).ok()).toBe(true)
    await page.screenshot({
      path: testInfo.outputPath('logout-failed-retry.png'),
      animations: 'disabled',
    })
    await page.unroute('**/api/partners/admin/logout')
    await logout.click()
    await expect(page).toHaveURL(/\/partners\/admin\/login$/)
    expect((await page.request.get('/api/partners/admin/records')).status()).toBe(401)
  })

  test('partner login uses safe Toast for both credential failures on narrow and wide screens', async ({ page }, testInfo) => {
    await page.route('**/api/partners/admin/login', route => route.fulfill({
      status: 401,
      json: {
        success: false,
        error: { code: 'AUTH_FAILED', message: 'Private credential field details', traceId: '7123456789abcdef0123456789abcdef' },
      },
    }))
    await page.goto('/partners/admin/login')
    await page.waitForLoadState('networkidle')
    for (const [username, width] of [
      ['missing-user', 390],
      ['partner-admin', 1440],
    ] as const) {
      await page.setViewportSize({ width, height: 960 })
      await page.locator('#admin-username').fill(username)
      await page.locator('#admin-password').fill('Incorrect-test-password!')
      await page.locator('button[type=submit]').click()
      const notification = page.locator('.hai-toast-item[data-variant=error]')
      await expect(notification.locator('.hai-toast-message')).toHaveText('用户名或密码不正确，或账号状态异常。')
      await expect(notification.locator('code')).toHaveCount(0)
      await expect(notification).not.toContainText('7123456789abcdef0123456789abcdef')
      await expect(notification).not.toContainText('AUTH_FAILED')
      await expect(notification).not.toContainText('Private')
      await expect(notification).toBeInViewport({ ratio: 1 })
      await expect(page.locator('form .alert-error')).toHaveCount(0)
      await expect(page.locator('#admin-username')).toHaveValue(username)
      await page.screenshot({
        path: testInfo.outputPath(`partner-login-toast-${width}.png`),
        fullPage: true,
      })
      const diagnostics = notification.getByRole('button', { name: '查看排查信息', exact: true })
      await expect(diagnostics).toHaveAttribute('aria-expanded', 'false')
      await diagnostics.click()
      await expect(diagnostics).toHaveAttribute('aria-expanded', 'true')
      await expect(notification.locator('code')).toHaveText('7123456789abcdef0123456789abcdef')
      await expect(notification.getByText('联系客户支持或开发人员时，请提供此编号，便于定位相关记录。', { exact: true })).toBeVisible()
      await expect(notification).not.toContainText('Private')
      await expect(notification).toBeInViewport({ ratio: 1 })
      await page.screenshot({
        path: testInfo.outputPath(`partner-login-diagnostics-${width}.png`),
        fullPage: true,
      })
      await notification.getByRole('button', { name: '关闭', exact: true }).click()
      await expect(notification).toHaveCount(0)
    }
  })

  test('contact delivery failure preserves input and success clears it', async ({ page }) => {
    let sent = false
    await page.route('**/api/contact', route => route.fulfill({
      json: {
        success: true,
        data: { sent },
      },
    }))
    await page.goto('/contact')
    // 等客户端将 Toast 层挂载到 body，再操作绑定了提交事件的表单。
    await expect(page.locator('body > .hai-toast-layer')).toBeAttached()
    await page.locator('#name').fill('Contact tester')
    await page.locator('#email').fill('contact@example.com')
    await page.locator('#message').fill('Please contact me about your services.')
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('.hai-toast-item[data-variant="error"]')).toBeVisible()
    await expect(page.locator('#name')).toHaveValue('Contact tester')
    await expect(page.locator('#email')).toHaveValue('contact@example.com')
    await expect(page.locator('#message')).toHaveValue('Please contact me about your services.')
    sent = true
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('.hai-toast-item[data-variant="success"]')).toBeVisible()
    await expect(page.locator('#name')).toHaveValue('')
    await expect(page.locator('#email')).toHaveValue('')
    await expect(page.locator('#message')).toHaveValue('')
  })

  test('contact queue acceptance shows pending delivery and clears input', async ({ page }) => {
    await page.route('**/api/contact', route => route.fulfill({
      json: {
        success: true,
        data: { sent: false, deferred: true },
      },
    }))
    await page.goto('/contact')
    await expect(page.locator('body > .hai-toast-layer')).toBeAttached()
    await page.locator('#name').fill('Contact tester')
    await page.locator('#email').fill('contact@example.com')
    await page.locator('#message').fill('Please contact me about your services.')
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('.hai-toast-item[data-variant="info"]')).toContainText('已排队')
    await expect(page.locator('#name')).toHaveValue('')
    await expect(page.locator('#email')).toHaveValue('')
    await expect(page.locator('#message')).toHaveValue('')
  })

  test('public pages render and support locale switch', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/海纳智企|Hai Enterprise/)

    await page.goto('/about')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/关于我们|About Us/)

    await page.goto('/services')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/我们的服务|Our Services/)

    await page.goto('/news')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/新闻动态|News/)

    await page.goto('/contact')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/联系我们|Contact Us/)

    await page.goto('/')
    // 首页的语言按钮由服务端先渲染，等根布局挂载后再触发客户端菜单。
    await expect(page.locator('body > .hai-toast-layer')).toBeAttached()
    await page.getByRole('button', { name: /语言|language|言語/i }).click()
    await page.getByRole('button', { name: /English/ }).click()
    await expect(page.getByRole('link', { name: 'About', exact: true }).first()).toBeVisible()
    await page.reload()
    await expect(page.getByRole('link', { name: 'About', exact: true }).first()).toBeVisible()
  })

  test('partner register and admin records flow works', async ({ page, baseURL }, testInfo) => {
    test.setTimeout(60_000)
    await page.goto('/partners')
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/合作登记|Partner Registration/)

    const companyName = `E2E Corp ${Date.now()}`
    const lead = {
      companyName,
      contactName: 'E2E Tester',
      email: 'e2e@example.com',
      phone: '13800138000',
      cooperationType: 'solution',
      budgetRange: '100k-500k',
      message: 'This is an end-to-end test partnership request with sufficient details.',
      source: 'e2e',
    }
    const registerRes = await page.request.post('/api/partners/register', { data: lead })
    expect(registerRes.status()).toBe(201)
    const registerBody = await registerRes.json() as ApiResponse<{ id: string }>
    expect(registerBody.success).toBe(true)
    expect(registerBody.data?.id).toBeTruthy()

    const unauthorized = await page.request.get('/api/partners/admin/records')
    expect([401, 403]).toContain(unauthorized.status())

    const loginRes = await page.request.post('/api/partners/admin/login', {
      headers: { Origin: new URL(baseURL!).origin },
      form: {
        username: partnerAdmin.username,
        password: partnerAdmin.password,
      },
    })
    expect(loginRes.ok(), `Login returned HTTP ${loginRes.status()}`).toBeTruthy()
    const loginBody = await loginRes.json() as ApiResponse<{ username: string, loggedIn: boolean, expiresIn: number }>
    expect(loginBody.success).toBe(true)
    expect(loginBody.data?.loggedIn).toBe(true)

    const sortedPath = `/api/partners/admin/records?page=1&pageSize=20&sortBy=company_name&sortDirection=asc&search=${encodeURIComponent(companyName)}`
    const readCompanyNames = async () => {
      const response = await page.request.get(sortedPath)
      const result = await response.json() as ApiResponse<{ items: Array<{ company_name: string }> }>
      expect(response.ok()).toBe(true)
      expect(result.success).toBe(true)
      return result.data?.items.map(item => item.company_name)
    }
    expect(await readCompanyNames()).toEqual([companyName])
    const secondCompany = `${companyName} Z`
    const another = await page.request.post('/api/partners/register', {
      data: { ...lead, companyName: secondCompany },
    })
    expect(another.status()).toBe(201)
    expect(await readCompanyNames()).toEqual([companyName, secondCompany])

    await page.goto('/partners/admin')
    await expect(page).toHaveURL(/\/partners\/admin/)
    await expect(page.locator('table')).toBeVisible()
    await expect(page.locator('table')).toContainText(companyName)

    const filters = page.getByTestId('partner-filters')
    const disclosure = filters.locator('button[aria-expanded][aria-controls]').first()
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
    await disclosure.click()
    const status = filters.getByRole('combobox', { name: /状态|Status|ステータス/ })
    await status.selectOption('pending')
    await disclosure.click()
    await expect(status).toBeHidden()
    await disclosure.click()
    await expect(status).toHaveValue('pending')
    await filters.getByRole('searchbox').fill(companyName)
    await filters.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/status=pending/)
    await expect(page.locator('table')).toContainText(companyName)
    await filters.getByRole('button', { name: /重置|Reset|リセット/, exact: true }).click()
    await expect.poll(() => new URL(page.url()).searchParams.has('status')).toBe(false)
    await expect.poll(() => new URL(page.url()).searchParams.has('search')).toBe(false)

    // 测试环境可能已有登记，只对本次创建的两条记录验证排序。
    await filters.getByRole('searchbox').fill(companyName)
    await filters.locator('button[type="submit"]').click()
    await expect(page.locator('tbody tr')).toHaveCount(2)
    const companyHeader = page.getByRole('columnheader', { name: /公司|Company/ })
    await companyHeader.getByRole('button').click()
    await expect(companyHeader).toHaveAttribute('aria-sort', 'ascending')
    await expect(page.locator('tbody tr').first()).toContainText(companyName)
    await companyHeader.getByRole('button').click()
    await expect(companyHeader).toHaveAttribute('aria-sort', 'descending')
    await expect(page.locator('tbody tr').first()).toContainText(secondCompany)
    const invalidSort = await page.request.get('/api/partners/admin/records?sortBy=company_name%3BDROP&sortDirection=asc')
    expect(invalidSort.status()).toBe(400)
    for (const width of [390, 1440, 1920, 2560, 3840]) {
      await page.setViewportSize({ width, height: 900 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await expect(page.locator('.hai-pagination__navigation')).toBeVisible()
      await page.screenshot({
        path: testInfo.outputPath(`partners-unified-${width}.png`),
        animations: 'disabled',
      })
    }
    const recordsRes = await page.request.get(`/api/partners/admin/records?page=1&pageSize=20&search=${encodeURIComponent(companyName)}`)
    expect(recordsRes.ok()).toBeTruthy()
    const body = await recordsRes.json() as ApiResponse<{ items: Array<{ company_name: string }> }>
    expect(body.success).toBe(true)
    expect((body.data?.items ?? []).some(item => item.company_name === companyName)).toBe(true)
  })
})
