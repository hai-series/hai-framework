import { Buffer } from 'node:buffer'
import { expect, test } from '@playwright/test'
import { loginOnPage, registerAndLogin, registerViaApi, uniqueUser, waitForHydration } from './helpers'

test.describe('Profile UI', () => {
  test('重复用户名和邮箱返回具体字段，不暴露数据库错误', async ({ page, request }) => {
    const existing = uniqueUser('exists')
    expect((await registerViaApi(request, existing)).ok()).toBeTruthy()
    await registerAndLogin(page, request, 'profile')
    for (const field of ['username', 'email'] as const) {
      const response = await request.put('/api/auth/profile', {
        data: { [field]: existing[field] },
      })
      expect(response.status()).toBe(409)
      const body = await response.json()
      expect(body.error.ext).toMatchObject({ field })
      expect(body.error.message).not.toContain('UNIQUE constraint failed')
      expect(body.error.traceId).toBeTruthy()
    }
  })

  test('通过 UI 表单修改显示名称并保存', async ({ page, request }) => {
    await registerAndLogin(page, request, 'profile')
    await page.goto('/admin/profile')
    await page.waitForLoadState('domcontentloaded')
    await waitForHydration(page)

    const displayName = `UIEdit_${Date.now().toString(36)}`
    const displayNameInput = page.locator('input[name="displayName"]')
    await expect(displayNameInput).toBeVisible()

    await displayNameInput.fill(displayName)

    // 点击保存按钮
    const saveBtn = page.getByRole('button', { name: /save|保存/i }).first()
    await saveBtn.click()

    // 应显示保存成功提示
    await expect(page.locator('.hai-toast-item[data-variant="success"]')).toBeVisible({ timeout: 10_000 })
    await page.goto('/admin')
    await expect(page.locator('.user-menu-container').getByText(displayName, { exact: true })).toBeVisible()
  })

  test('通过 UI 修改邮箱后要求重新登录，并保留新邮箱', async ({ page, request }) => {
    const user = await registerAndLogin(page, request, 'profile')
    await page.goto('/admin/profile')
    await page.waitForLoadState('domcontentloaded')
    await waitForHydration(page)

    const newEmail = `uiedit_${Date.now()}@test.local`
    const emailInput = page.locator('input[name="email"]')
    await expect(emailInput).toBeVisible()

    await emailInput.fill(newEmail)

    const saveBtn = page.getByRole('button', { name: /save|保存/i }).first()
    const [saved] = await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/auth/profile') && response.request().method() === 'PUT'),
      saveBtn.click(),
    ])
    expect(saved.ok()).toBe(true)
    await expect(page).toHaveURL(/\/auth\/login\?/, { timeout: 10_000 })
    expect(new URL(page.url()).searchParams.get('returnUrl')).toBe('/admin/profile')

    await loginOnPage(page, user.username, user.password)
    await page.goto('/admin/profile')
    await expect(page.locator('.user-profile input[name="email"]')).toHaveValue(newEmail)
  })

  test('未修改的邮箱保持原值，显式清空邮箱和手机号后重新登录仍为空', async ({ page, request }) => {
    const user = await registerAndLogin(page, request, 'contacts')
    const profile = page.locator('.user-profile')
    const email = profile.locator('input[name=email]')
    const phone = profile.locator('input[name=phone]')
    await page.goto('/admin/profile')
    await waitForHydration(page)
    await expect(email).toHaveValue(user.email)

    for (const value of ['+12025550136', '']) {
      await phone.fill(value)
      if (!value)
        await email.fill('')
      const [saved] = await Promise.all([
        page.waitForResponse(response => response.url().endsWith('/api/auth/profile') && response.request().method() === 'PUT'),
        profile.locator('button[type=submit]').click(),
      ])
      expect(saved.ok()).toBe(true)
      const expectedEmail = value ? user.email : ''
      expect(await saved.json()).toMatchObject({
        success: true,
        data: {
          user: { email: expectedEmail, phone: value },
        },
      })
      await expect(page).toHaveURL(/\/auth\/login\?/)
      await loginOnPage(page, user.username, user.password)
      await page.goto('/admin/profile')
      await waitForHydration(page)
      await expect(phone).toHaveValue(value)
      await expect(email).toHaveValue(expectedEmail)
    }
  })

  test('通过 UI 表单修改密码', async ({ page, request }) => {
    const user = await registerAndLogin(page, request, 'profile')
    await page.goto('/admin/profile')
    await page.waitForLoadState('domcontentloaded')
    await waitForHydration(page)

    const newPassword = 'NewUIPass789!'
    await page.getByTestId('admin-secondary').locator('a[href$="#password"]').click()
    const passwordCard = page.locator('[data-testid="profile-password-card"]')
    await expect(passwordCard).toBeVisible()

    // 找到密码区域的 3 个密码输入框
    const pwdInputs = passwordCard.locator('input[type="password"]')
    await expect(pwdInputs.first()).toBeVisible()

    // 旧密码、新密码、确认密码
    await pwdInputs.nth(0).fill(user.password)
    await pwdInputs.nth(1).fill(newPassword)
    await pwdInputs.nth(2).fill(newPassword)

    // 点击提交按钮
    const submitBtn = passwordCard.getByRole('button', { name: /修改|提交|save|保存|change/i })
    await submitBtn.click()

    // 改密成功后接口要求重新登录；等待页面跳转完成，再验证新旧密码，避免与上下文关闭竞态。
    await page.waitForURL('**/auth/login**', { timeout: 10_000, waitUntil: 'load' })
    await waitForHydration(page)
    const oldLogin = await request.post('/api/auth/login', {
      data: { identifier: user.username, password: user.password },
    })
    expect(oldLogin.status()).toBe(401)
    const newLogin = await request.post('/api/auth/login', {
      data: { identifier: user.username, password: newPassword },
    })
    expect(newLogin.ok()).toBe(true)
    expect((await newLogin.json()).success).toBe(true)
  })

  test('密码不一致时提交按钮禁用', async ({ page, request }) => {
    await registerAndLogin(page, request, 'profile')
    await page.goto('/admin/profile')
    await page.waitForLoadState('domcontentloaded')
    await waitForHydration(page)

    await page.getByTestId('admin-secondary').locator('a[href$="#password"]').click()
    const passwordCard = page.locator('[data-testid="profile-password-card"]')
    const pwdInputs = passwordCard.locator('input[type="password"]')
    await expect(pwdInputs.first()).toBeVisible()

    // 旧密码正确，新密码与确认不一致
    await pwdInputs.nth(0).fill('Test1234!@')
    await pwdInputs.nth(1).fill('NewPass111!')
    await pwdInputs.nth(2).fill('DifferentPass222!')

    // 提交按钮应为禁用状态（客户端验证密码不一致）
    const submitBtn = passwordCard.getByRole('button', { name: /修改|提交|save|保存|change/i })
    await expect(submitBtn).toBeDisabled()

    // 应显示密码不一致提示
    await expect(passwordCard.getByText(/不一致/)).toBeVisible()
  })

  for (const [extension, content] of [
    ['png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5n0q8AAAAASUVORK5CYII='],
    ['gif', 'R0lGODlhAQABAIAAABufwxufwywAAAAAAQABAAACAUwAOw=='],
  ] as const) {
    test(`通过文件选择框上传头像并在刷新后保留 ${extension}`, async ({ page, request }) => {
      await registerAndLogin(page, request, 'profile')
      await page.goto('/admin/profile')
      await waitForHydration(page)
      await expect(page.locator('.user-profile input[name="username"]')).toBeVisible()

      const summaryAvatar = page.locator('.user-menu-container .avatar img')
      const formAvatar = page.locator('.user-profile .avatar img')

      await expect(summaryAvatar).toHaveCount(0)
      await expect(formAvatar).toHaveCount(0)

      // 限定资料表单，避免误选全局反馈组件的附件入口。
      const fileInput = page.locator('.user-profile input[type="file"][accept*="image"]')
      await expect(fileInput).toHaveCount(1)
      await expect(fileInput).toHaveAttribute('accept', /image\/gif/u)
      await expect(page.getByText(/WebP.*GIF/u)).toBeVisible()

      const uploadResponsePromise = page.waitForResponse(response =>
        response.url().includes('/api/auth/profile/avatar')
        && response.request().method() === 'POST',
      )
      // 走真实 UI 上传链路（apiFetch + 解密 + 持久化）。
      await fileInput.setInputFiles({
        name: `avatar.${extension}`,
        mimeType: `image/${extension}`,
        buffer: Buffer.from(content, 'base64'),
      })

      const uploadResponse = await uploadResponsePromise
      expect(uploadResponse.ok(), `avatar upload status=${uploadResponse.status()}`).toBeTruthy()

      await expect(page.locator('.hai-toast-item[data-variant="success"]')).toBeVisible({ timeout: 10_000 })
      await expect(summaryAvatar).toHaveCount(1)
      await expect(formAvatar).toHaveCount(1)

      const summarySrc = await summaryAvatar.first().getAttribute('src')
      const formSrc = await formAvatar.first().getAttribute('src')
      expect(summarySrc).toBeTruthy()
      expect(formSrc).toBe(summarySrc)
      expect(String(summarySrc)).toMatch(/^https?:\/\//)

      const meResponse = await page.request.get('/api/auth/profile')
      const meBody = await meResponse.json()
      expect(meResponse.ok()).toBeTruthy()
      expect(meBody.success).toBeTruthy()
      const meUser = meBody.data?.user
      expect(meUser?.avatar).toBe(summarySrc)

      const avatarAssetResponse = await page.request.get(String(summarySrc))
      expect(avatarAssetResponse.ok()).toBeTruthy()
      expect(avatarAssetResponse.headers()['content-type']).toBe(`image/${extension}`)

      await page.reload()
      await expect(summaryAvatar).toHaveCount(1)
      await expect(formAvatar).toHaveCount(1)
      await expect(summaryAvatar.first()).toHaveAttribute('src', String(summarySrc))
      await expect(formAvatar.first()).toHaveAttribute('src', String(summarySrc))
      await expect.poll(() => summaryAvatar.first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      const [replacement] = await Promise.all([
        page.waitForResponse(response => response.url().endsWith('/api/auth/profile/avatar') && response.request().method() === 'POST'),
        fileInput.setInputFiles({
          name: `replacement.${extension}`,
          mimeType: `image/${extension}`,
          buffer: Buffer.from(content, 'base64'),
        }),
      ])
      expect(replacement.ok()).toBe(true)
      await expect(formAvatar).not.toHaveAttribute('src', String(summarySrc))
      const nextSrc = await formAvatar.getAttribute('src')
      expect(nextSrc).toBeTruthy()
      expect((await page.request.get(String(nextSrc))).status()).toBe(200)
      expect((await page.request.get(String(summarySrc))).status()).toBe(404)
    })
  }
})
