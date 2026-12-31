/** 移动/桌面浏览器共用真实 API service、加密客户端与通知 HTTP 收件箱。 */
import type { Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { expect, test } from '@playwright/test'

const evidence = process.env.HAI_AUTH_EVIDENCE_DIR || path.resolve('test-results/auth-screenshots')
async function screenshot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({
    path: path.join(evidence, `${name}.png`),
    fullPage: true,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
async function notification(page: Page, email: string, template: string) {
  const response = await page.request.get(`http://127.0.0.1:12580/messages?to=${encodeURIComponent(email)}`)
  const messages = await response.json() as { template: string, vars: Record<string, string> }[]
  return messages.findLast(message => message.template === template)?.vars
}

/** 重载清除内存 access token 后，通过真实刷新和用户查询确认 Cookie 会话恢复。 */
async function reloadAuthenticatedPage(page: Page, username: string) {
  const renewed = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/auth/refresh'))
  const current = page.waitForResponse(response => response.url().endsWith('/auth/me') && response.status() === 200)
  await page.reload()
  const [refresh] = await Promise.all([renewed, current])
  expect(refresh.status()).toBe(200)
  await expect(page.getByRole('main')).toContainText(username)
  await expect(page.locator('.login-form, .register-form')).toHaveCount(0)
}

for (const platform of ['mobile', 'desktop'] as const) {
  test(`${platform} 清空邮箱后重新登录，无邮箱账号可只改用户名`, async ({ page, baseURL }) => {
    const root = platform === 'mobile'
      ? `${baseURL}/auth`
      : 'http://localhost:5176/#'
    const profile = platform === 'mobile'
      ? `${baseURL}/profile`
      : `${root}/profile`
    const username = `u${Date.now()}`
    const email = `${username}@example.invalid`
    const password = `Example-${Date.now()}-Aa`
    await page.goto(`${root}/login`)
    await page.getByRole('link', { name: /立即注册|Register now/i }).click()
    const registration = page.locator('.register-form')
    await registration.locator('#register-username').fill(username)
    await registration.locator('input[name="email"]').fill(email)
    await registration.locator('input[type="password"]').nth(0).fill(password)
    await registration.locator('input[type="password"]').nth(1).fill(password)
    await registration.locator('button[type="submit"]').click()
    await expect(page).not.toHaveURL(/register/)

    const editor = page.locator('.user-profile')
    const address = editor.locator('input[name=email]')
    const name = editor.locator('input[name=username]')
    async function save() {
      const [response] = await Promise.all([
        page.waitForResponse(res => res.request().method() === 'PUT' && res.url().endsWith('/auth/me')),
        editor.locator('button[type=submit]').click(),
      ])
      expect(response.ok()).toBe(true)
    }
    await page.goto(profile)
    await expect(address).toHaveValue(email)
    await address.fill('')
    await save()
    // 联系方式变更应自动结束原会话，不靠手动刷新或跳转触发登录。
    await expect(page).toHaveURL(`${root}/login`)
    const login = page.locator('.login-form')
    await login.locator('#login-username').fill(username)
    await login.locator('input[type=password]').fill(password)
    await login.locator('button[type=submit]').click()
    await expect(page).not.toHaveURL(/login/)
    await page.goto(profile)
    await expect(address).toHaveValue('')
    const renamed = `${username}x`
    await name.fill(renamed)
    await save()
    await page.reload()
    await expect(name).toHaveValue(renamed)
    await expect(address).toHaveValue('')
  })

  test(`${platform} 注册、邮件验证码登录、密码重置与布局`, async ({ page, context, baseURL }) => {
    test.setTimeout(90_000)
    const url = platform === 'mobile'
      ? `${baseURL}/auth/login`
      : 'http://localhost:5176/#/login'
    if (platform === 'desktop')
      await page.setViewportSize({ width: 1280, height: 800 })
    const suffix = Date.now()
    const username = `${platform}${suffix}`
    const email = `${username}@example.com`
    await page.goto(url)
    await expect(page.locator('#login-username')).toBeVisible()
    await screenshot(page, `${platform}-login`)
    await page.getByRole('link', { name: /立即注册|Register now/i }).click()
    await expect(page).toHaveURL(platform === 'mobile'
      ? /\/auth\/register$/
      : /#\/register$/)
    const registration = page.locator('.register-form')
    await expect(registration.locator('#register-username')).toBeEditable()
    await screenshot(page, `${platform}-register`)
    // Markdown 来自 API 配置，优先于 URL；关闭弹窗后继续完成同一注册流程。
    await page.getByRole('button', { name: /^(用户协议|Terms of Service)$/i }).click()
    await expect(page.getByRole('dialog').getByRole('heading', { name: '移动与桌面配置协议' })).toBeVisible()
    await expect(page.locator('iframe')).toHaveCount(0)
    await screenshot(page, `${platform}-agreement`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await page.getByRole('button', { name: /隐私政策|Privacy Policy/i, exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('iframe')).toHaveAttribute('src', 'http://127.0.0.1:12580/privacy')
    await screenshot(page, `${platform}-privacy`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await registration.locator('#register-username').fill(username)
    await registration.locator('input[name="email"]').fill(email)
    await registration.locator('input[type="password"]').nth(0).fill('NativePassword123')
    await registration.locator('input[type="password"]').nth(1).fill('NativePassword123')
    await registration.locator('button[type="submit"]').click()
    await expect(page).not.toHaveURL(/register/)
    await reloadAuthenticatedPage(page, username)
    // 等首个回显请求真正发出后再重复按 Enter，避免依赖接口响应速度。
    const input = page.getByRole('main').getByRole('textbox', { name: /^(消息|Message|メッセージ)$/ })
    const message = `你好 ${username}`
    await input.fill(message)
    const composingPrevented = await input.evaluate(element => !element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    ))
    expect(composingPrevented).toBe(true)
    let sentCount = 0
    const held = Promise.withResolvers<void>()
    await page.route('**/app/echo', async (route) => {
      sentCount++
      await held.promise
      await route.continue()
    })
    try {
      await input.press('Enter')
      await expect.poll(() => sentCount).toBe(1)
      await input.press('Enter')
    }
    finally {
      held.resolve()
    }
    await expect(page.getByRole('main').getByText(message, { exact: true })).toBeVisible()
    expect(sentCount).toBe(1)
    await page.unroute('**/app/echo')
    // 后续场景使用新的匿名状态；页面重载不会撤销刷新 Cookie。
    await context.clearCookies()
    await page.reload()
    await page.goto(url)
    await expect(page.locator('#login-username')).toBeVisible()
    await page.getByRole('button', { name: /邮件验证码|Email code/i, exact: true }).click()
    await screenshot(page, `${platform}-email-code`)
    await page.locator('#login-username').fill(email)
    await page.getByRole('button', { name: /发送验证码|Send code/i, exact: true }).click()
    await expect(page.getByRole('button', { name: /秒后重发|Resend in/ })).toBeDisabled()
    const sent = await notification(page, email, 'otp_email')
    expect(Boolean(sent?.code)).toBe(true)
    await page.locator('#login-code').fill(sent?.code ?? '')
    await page.locator('button[type="submit"]').click()
    await expect(page).not.toHaveURL(/login/)
    for (const width of [390, 1440, 1920, 2560, 3840]) {
      await page.setViewportSize({ width, height: 960 })
      const availableWidth = await page.evaluate(() => document.documentElement.clientWidth)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect((await page.locator('main').boundingBox())!.width).toBeGreaterThan(availableWidth - (platform === 'desktop'
        ? 280
        : 2))
    }
    await context.clearCookies()
    await page.reload()
    await page.goto(url)
    await expect(page.locator('#login-username')).toBeVisible()
    await page.getByRole('button', { name: /忘记密码|Forgot password/i }).click()
    await screenshot(page, `${platform}-forgot`)
    await page.locator('input[type="email"]').fill(email)
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('.hai-toast-item[data-variant="success"]')).toBeVisible()
    const reset = await notification(page, email, 'password_reset')
    expect(Boolean(reset?.token)).toBe(true)
    await page.getByRole('button', { name: /已有重置令牌|I have a reset token/i }).click()
    await screenshot(page, `${platform}-reset`)
    await page.locator('#reset-code').fill(reset?.token ?? '')
    await page.locator('input[type="password"]').nth(0).fill('NewNativePassword456')
    await page.locator('input[type="password"]').nth(1).fill('NewNativePassword456')
    await page.locator('button[type="submit"]').click()
    await expect(page.locator('.hai-toast-item[data-variant="success"]')).toContainText(/密码已重置|Password.*reset/i)
    await page.getByRole('link', { name: /^(登录|Sign in|Login)$/i }).click()
    const loginForm = page.locator('.login-form')
    await expect(loginForm).toBeVisible()
    await loginForm.locator('#login-username').fill(username)
    await loginForm.locator('input[type="password"]').fill('NewNativePassword456')
    // 既校验真实登录请求，也校验认证后的导航，避免只等待 URL 掩盖输入丢失。
    const [loginResponse] = await Promise.all([
      page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/auth/login')),
      loginForm.locator('button[type="submit"]').click(),
    ])
    expect(loginResponse.status()).toBe(200)
    await expect(page).not.toHaveURL(/login/)
    for (const width of [390, 1440, 1920, 2560, 3840]) {
      await page.setViewportSize({ width, height: 960 })
      const availableWidth = await page.evaluate(() => document.documentElement.clientWidth)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect((await page.locator('main').boundingBox())!.width).toBeGreaterThan(availableWidth - (platform === 'desktop'
        ? 280
        : 2))
    }
    await reloadAuthenticatedPage(page, username)

    await page.setViewportSize(platform === 'desktop'
      ? { width: 1440, height: 900 }
      : { width: 390, height: 844 })
    if (platform === 'mobile')
      await page.getByRole('button', { name: /^(我的|Profile|プロフィール)$/i }).click()
    const themeSelector = page.getByRole('button', { name: /^(选择主题|Select theme|テーマを選択)$/i })
    const liquidGlass = page.getByRole('button', { name: /^(液态玻璃|Liquid glass|リキッドガラス)$/i })
    await themeSelector.click()
    await liquidGlass.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
    await reloadAuthenticatedPage(page, username)
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
    await screenshot(page, `${platform}-liquid-glass`)
    await themeSelector.click()
    await expect(liquidGlass).toHaveAttribute('aria-pressed', 'true')
  })
}
