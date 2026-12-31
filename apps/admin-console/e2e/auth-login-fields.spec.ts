/** 真实表单与 Cookie 认证链路不展示或提交未实现的持久会话选项。 */
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { registerAndLogin, registerViaApi, uniqueUser, waitForHydration } from './helpers'

test('密码登录仅提交标识符和密码，真实会话可用', async ({ page, request }) => {
  const user = uniqueUser('fields')
  const registered = await registerViaApi(request, user)
  expect(registered.ok()).toBe(true)
  await page.goto('/auth/login')
  await waitForHydration(page)
  await expect(page.locator('.login-form input[type="checkbox"]')).toHaveCount(0)
  await page.locator('#login-username').fill(user.username)
  await page.locator('input[type="password"]').fill(user.password)
  const submitted = page.waitForRequest(value => new URL(value.url()).pathname === '/api/auth/login' && value.method() === 'POST')
  await page.locator('button[type="submit"]').click()
  const body: unknown = (await submitted).postDataJSON()
  expect(body).toEqual({ identifier: user.username, password: user.password })
  await expect(page).toHaveURL(/\/admin/)
  const current = await page.request.get('/api/auth/profile')
  expect(current.ok()).toBe(true)
  expect((await current.json()).success).toBe(true)
})

async function loginByEmailCode(page: Page, email: string) {
  await page.goto('/auth/login')
  await waitForHydration(page)
  await page.getByRole('button', { name: '邮件验证码', exact: true }).click()
  await expect(page.locator('.login-form input[type="checkbox"]')).toHaveCount(0)
  await page.locator('#login-username').fill(email)
  await page.getByRole('button', { name: '发送验证码', exact: true }).click()
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  const notification = await page.request.get(`http://127.0.0.1:12580/messages?to=${encodeURIComponent(email)}`)
  const messages = await notification.json() as { template: string, vars: Record<string, string> }[]
  const code = messages.filter(value => value.template === 'otp_email').at(-1)?.vars.code
  expect(code).toMatch(/^\d{6}$/)
  await page.locator('#login-code').fill(code ?? '')
  const submitted = page.waitForRequest(value => new URL(value.url()).pathname === '/api/auth/login/otp' && value.method() === 'POST')
  await page.locator('button[type="submit"]').click()
  const body: unknown = (await submitted).postDataJSON()
  expect(body).toEqual({ identifier: email, code })
  await expect(page).toHaveURL(/\/admin/)
}

test('邮件验证码登录仍发送实际代码并建立真实会话', async ({ page, request }) => {
  const user = uniqueUser('otpfield')
  expect((await registerViaApi(request, user)).ok()).toBe(true)
  await loginByEmailCode(page, user.email)
  const profile = await page.request.get('/api/auth/profile')
  expect((await profile.json()).data.user.username).toBe(user.username)
})

test('邮件验证码首登使用独立用户名，随后只改显示名即可保存', async ({ page }) => {
  const { email } = uniqueUser('firstotp')
  await loginByEmailCode(page, email)
  await page.goto('/admin/profile')
  await waitForHydration(page)
  const form = page.locator('.user-profile')
  await expect(form.locator('input[name=username]')).toHaveValue(/^\w{3,20}$/)
  await expect(form.locator('input[name=email]')).toHaveValue(email)
  // 表单保持打开，另一个请求先修改用户名。只改显示名不能写回旧用户名。
  const { username } = uniqueUser('renamed')
  const renamed = await page.request.put('/api/auth/profile', {
    data: { username },
  })
  expect(renamed.ok()).toBe(true)
  await form.locator('input[name=displayName]').fill('First OTP')
  const [saved] = await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/auth/profile') && response.request().method() === 'PUT'),
    form.locator('button[type=submit]').click(),
  ])
  expect(saved.ok()).toBe(true)
  expect((await saved.json()).data.user).toMatchObject({ username, email, display_name: 'First OTP' })
  await expect(form.locator('input[name=username]')).toHaveValue(username)
})

test('注册邮箱冲突定位到邮箱输入框并保留追踪编号', async ({ page, request }) => {
  const user = uniqueUser('taken')
  expect((await registerViaApi(request, user)).ok()).toBe(true)
  await page.goto('/auth/register')
  await waitForHydration(page)
  await page.locator('#register-username').fill(uniqueUser('new').username)
  await page.locator('#register-email').fill(user.email)
  await page.locator('#register-password').fill(user.password)
  await page.locator('#register-confirm-password').fill(user.password)
  const [response] = await Promise.all([
    page.waitForResponse(value => value.url().endsWith('/api/auth/register') && value.request().method() === 'POST'),
    page.locator('button[type=submit]').click(),
  ])
  expect(response.status()).toBe(409)
  const { error } = await response.json()
  expect(error.ext.field).toBe('email')
  expect(error.traceId).toBeTruthy()
  await expect(page.locator('#register-email')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('.register-form')).toContainText('邮箱已注册')
  await expect(page.locator('.register-form')).toContainText(error.traceId)
})

test('独立 Gallery LoginForm 无持久会话选择框且可正常提交', async ({ page, request }) => {
  await registerAndLogin(page, request, 'gallery')
  await page.goto('/admin/ui-gallery/scenes')
  await waitForHydration(page)
  await expect(page.locator('.hai-toast-item')).toHaveCount(0)
  const form = page.locator('.login-form')
  await expect(form).toBeVisible()
  await expect(form.locator('input[type="checkbox"]')).toHaveCount(0)
  await expect(form.locator('a[href="/forgot-password"]')).toBeVisible()
  await form.locator('#login-username').fill('gallery-user')
  await form.locator('input[type="password"]').fill('ExamplePassword123')
  await form.locator('button[type="submit"]').click()
  await expect(page.locator('.hai-toast-item[data-variant=success]')).toContainText('登录演示：gallery-user')
})
