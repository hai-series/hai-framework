/** 真实表单 → IAM → Reach HTTP 收件箱；截图中不包含凭据。 */
import type { Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { parseEnv } from 'node:util'
import { credential, CredentialConfigSchema } from '@h-ai/credential'
import { reldb } from '@h-ai/reldb'
import { expect, test } from '@playwright/test'
import { dutyAccounts, loginOnPage, waitForHydration } from './helpers'

const evidence = process.env.HAI_AUTH_EVIDENCE_DIR || path.resolve('test-results/auth-screenshots')
async function screenshot(page: Page, name: string) {
  await mkdir(evidence, { recursive: true })
  await page.screenshot({
    path: path.join(evidence, `${name}.png`),
    fullPage: true,
    animations: 'disabled',
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
async function open(page: Page, url = '/auth/login') {
  await page.goto(url)
  await waitForHydration(page)
}
async function notification(page: Page, to: string, template: string) {
  const response = await page.request.get(`http://127.0.0.1:12580/messages?to=${encodeURIComponent(to)}`)
  const messages = await response.json() as { template: string, vars: Record<string, string> }[]
  return messages.findLast(message => message.template === template)?.vars
}

test('外部认证配置热更新与 OAuth2 同名账号绑定', async ({ page }) => {
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  await open(page, '/admin/providers')
  const row = page.getByRole('row').filter({ hasText: 'GitLab' })
  await expect(row).toBeVisible()
  await screenshot(page, 'admin-providers')
  const query = page.getByPlaceholder('搜索登录页名称、提供方 ID 或地址…')
  await query.fill('staff')
  await query.press('Enter')
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: '重置' }).click()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '编辑' }).click()
  await expect(page.locator('#provider-id')).toHaveValue('git')
  await screenshot(page, 'admin-provider-edit')
  await page.setViewportSize({ width: 390, height: 844 })
  const save = page.getByRole('button', { name: '保存' })
  await expect(save).toBeInViewport({ ratio: 1 })
  await screenshot(page, 'admin-provider-edit-mobile')
  await page.locator('#provider-auth').scrollIntoViewIfNeeded()
  await expect(page.locator('#provider-auth')).toBeInViewport()
  await expect(save).toBeInViewport({ ratio: 1 })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.keyboard.press('Escape')
  await expect(page.locator('#provider-id')).toHaveCount(0)
  await row.getByRole('button', { name: '停用' }).click()
  await expect(row.getByText('数据库覆盖', { exact: false })).toBeVisible()
  const listing = await (await page.request.get('/api/iam/providers')).json() as {
    data: { id: string, updatedBy: string | null }[]
  }
  const actor = listing.data.find(item => item.id === 'git')?.updatedBy
  expect(actor).toBeTruthy()
  await row.getByRole('button', { name: '编辑' }).click()
  await expect(page.locator('#providers-edit')).toContainText(`更新人 ${actor}`)
  await page.keyboard.press('Escape')
  expect(JSON.stringify(await (await page.request.get('/api/auth/config')).json())).not.toContain('GitLab')
  await row.getByRole('button', { name: '启用', exact: true }).click()
  await expect(row.getByRole('button', { name: '停用' })).toBeVisible()
  await page.context().clearCookies()
  const local = { username: 'oauthui', email: 'oauthui@example.org', password: 'FixtureOAuthPass789' }
  expect((await page.request.post('/api/auth/register', {
    data: { ...local, confirmPassword: local.password },
  })).ok()).toBe(true)
  await page.context().clearCookies()
  await open(page)
  await page.getByRole('button', { name: '使用 GitLab 登录' }).click()
  await expect(page.locator('#bind-password')).toBeVisible()
  await expect(page).not.toHaveURL(/code=/)
  await screenshot(page, 'admin-external-binding')
  await page.locator('#bind-password').fill(local.password)
  await page.getByRole('button', { name: '绑定并登录' }).click()
  await expect(page).toHaveURL(/\/admin/)
  expect((await page.request.get('/api/credentials')).status()).toBe(403)
  expect((await page.request.get('/api/credentials/keys')).status()).toBe(403)
  expect((await page.request.post('/api/credentials/reencrypt', {
    data: { action: 'preview', fromKeyId: 'v1' },
  })).status()).toBe(403)
  await page.context().clearCookies()
  await open(page)
  await page.getByRole('button', { name: '使用 GitLab 登录' }).click()
  await expect(page).toHaveURL(/\/admin/)
})

test('企业账号登录后，用户列表按认证来源筛选并保留其他条件', async ({ page }) => {
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  await open(page, '/admin/credentials')
  await page.getByRole('button', { name: '创建' }).click()
  for (const [key, value] of Object.entries({
    id: 'staff-bind',
    name: 'OpenLDAP',
    service: 'ldap',
    purpose: 'login',
    target: 'ldap://127.0.0.1:12583',
    username: 'cn=admin,dc=example,dc=org',
    password: 'admin',
  })) {
    await page.locator(`#cred-${key}`).fill(value)
  }
  await page.getByRole('button', { name: '保存' }).click()
  await page.getByRole('button', { name: '授权使用' }).click()
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await expect(page.getByRole('cell', { name: '已授权' })).toBeVisible()
  await screenshot(page, 'admin-credentials')
  await page.setViewportSize({ width: 390, height: 844 })
  await screenshot(page, 'admin-credentials-mobile')
  await page.setViewportSize({ width: 1280, height: 720 })
  // 预定新版本并在生效前吊销，随后用当前有效版本完成真实登录。
  await page.getByRole('button', { name: '轮换' }).click()
  await page.locator('#cred-username').fill('cn=future,dc=example,dc=org')
  await page.locator('#cred-password').fill('FixtureFuturePassword')
  await page.locator('#cred-start').fill('2099-01-01T10:00')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.locator('#cred-start')).toHaveCount(0)
  await page.getByRole('button', { name: '凭证版本' }).click()
  const next = page.getByTestId('credential-version-2')
  await next.getByRole('button', { name: '吊销' }).click()
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await expect(next).toContainText('已吊销')
  await expect(next).toContainText(/更新人 [^—\s]/)
  const metadata = await (await page.request.get('/api/credentials')).text()
  expect(metadata).not.toContain('cn=future')
  expect(metadata).not.toContain('FixtureFuturePassword')
  await screenshot(page, 'admin-credential-versions')
  // 未到生效时间的已吊销版本不能改变当前版本的筛选结果。
  const filtered = await page.request.get('/api/credentials?keyword=staff&service=ldap&status=active&authorized=true')
  expect(await filtered.json()).toMatchObject({
    data: {
      page: 1,
      pageSize: 20,
      total: 1,
      items: [
        {
          id: 'staff-bind',
          references: ['staff'],
          versions: [
            { version: 2 },
            { version: 1 },
          ],
        },
      ],
    },
  })
  await open(page, '/admin/providers')
  await page.getByRole('row').filter({ hasText: 'LDAP' }).getByRole('button', { name: '编辑' }).click()
  await expect(page.locator('#credential-refs option[value="staff-bind"]')).toHaveCount(1)
  await page.locator('#provider-ref').fill('other')
  await expect(page.locator('#credential-refs option')).toHaveCount(0)
  await page.context().clearCookies()
  await open(page)
  await page.getByRole('button', { name: '企业账号', exact: true }).click()
  await screenshot(page, 'admin-ldap-desktop')
  await page.locator('#login-username').fill('ldapui')
  await page.locator('input[type="password"]').fill('LdapUiTest123')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
  await open(page, '/admin/iam/users?accountStatus=active&pageSize=100')
  if (await page.getByTestId('guide-later').isVisible())
    await page.getByTestId('guide-later').click()
  const table = page.getByRole('table')
  const ldapRow = table.getByRole('row').filter({ hasText: 'ldapui' })
  const localRow = table.getByRole('row').filter({ hasText: 'audit_admin' })
  await expect(table.getByRole('columnheader', { name: '认证来源' })).toBeVisible()
  await expect(ldapRow.getByRole('cell', { name: 'LDAP', exact: true })).toBeVisible()
  await expect(localRow.getByRole('cell', { name: '本地', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /展开筛选/ }).click()
  const source = page.getByLabel('认证来源', { exact: true })
  await source.selectOption('ldap')
  await page.getByRole('button', { name: /^查询/ }).click()
  await expect(page).toHaveURL(/authSource=ldap/)
  await expect(ldapRow).toBeVisible()
  await expect(localRow).toHaveCount(0)
  const applied = page.locator('[data-filter="authSource"]')
  await expect(applied).toContainText('认证来源 · LDAP')
  await screenshot(page, 'admin-users-ldap')
  await applied.click()
  await expect(page).toHaveURL(/accountStatus=active/)
  await expect(localRow).toBeVisible()
  await expect(applied).toHaveCount(0)

  const response = await page.request.get('/api/iam/users?authSource=ldap&search=ldapui')
  expect(response.ok()).toBe(true)
  expect(await response.json()).toMatchObject({
    data: {
      total: 1,
      users: [
        {
          username: 'ldapui',
          authSources: ['ldap'],
        },
      ],
    },
  })
  const local = await page.request.get('/api/iam/users?authSource=local&search=ldapui')
  expect(await local.json()).toMatchObject({
    data: { total: 0, users: [] },
  })
  expect((await page.request.get('/api/iam/users?authSource=invalid')).status()).toBe(400)
  await open(page, '/admin/profile#password')
  const form = page.getByTestId('profile-password-card')
  await expect(form.locator('input[type=password]')).toHaveCount(2)
  for (const input of await form.locator('input[type=password]').all()) await input.fill('LocalDirectoryPass345')
  await form.locator('button[type=submit]').click()
  await expect(page).toHaveURL(/\/auth\/login/)
  const localLogin = await page.request.post('/api/auth/login', {
    data: { identifier: 'ldapui', password: 'LocalDirectoryPass345' },
  })
  expect(localLogin.ok()).toBe(true)
})

test('邮件/短信登录、注册协议、密码重置与窄屏布局', async ({ page, context }) => {
  test.setTimeout(90_000)
  const suffix = Date.now()
  const email = `flow-${suffix}@example.com`
  const username = `flow${suffix}`
  const password = 'FlowPassword123'
  await open(page)
  await expect(page.getByRole('button', { name: '邮件验证码', exact: true })).toBeVisible()
  await screenshot(page, 'admin-login-desktop')
  await page.locator('a[href="/auth/register"]').click()
  await expect(page).toHaveURL(/\/auth\/register$/)
  await waitForHydration(page)
  await page.getByRole('button', { name: '用户协议', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '用户协议' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { name: '配置中的用户协议' })).toBeVisible()
  await expect(dialog.getByText('注册须知', { exact: true })).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  await screenshot(page, 'admin-agreement')
  await page.keyboard.press('Escape')
  await expect(dialog).not.toBeVisible()
  await page.getByRole('button', { name: '隐私政策', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '隐私政策' })).toBeVisible()
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Test agreement' })).toBeVisible()
  await screenshot(page, 'admin-privacy')
  await page.keyboard.press('Escape')
  await screenshot(page, 'admin-register')
  await page.locator('#register-username').fill(username)
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[type="password"]').nth(0).fill(password)
  await page.locator('input[type="password"]').nth(1).fill(password)
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
  await context.clearCookies()
  await open(page)
  await page.getByRole('button', { name: '邮件验证码', exact: true }).click()
  await screenshot(page, 'admin-email-code')
  await page.locator('#login-username').fill(email)
  await page.getByRole('button', { name: '发送验证码', exact: true }).click()
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  const sent = await notification(page, email, 'otp_email')
  expect(Boolean(sent?.code)).toBe(true)
  await page.locator('#login-code').fill(sent?.code ?? '')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
  await context.clearCookies()
  await open(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '短信验证码', exact: true }).click()
  await screenshot(page, 'admin-sms-mobile')
  const phone = `139${String(suffix).slice(-8)}`
  await page.locator('#login-username').fill(phone)
  await page.getByRole('button', { name: '发送验证码', exact: true }).click()
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  const sms = await notification(page, phone, 'otp_sms')
  expect(Boolean(sms?.code)).toBe(true)
  await page.locator('#login-code').fill(sms?.code ?? '')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
  await context.clearCookies()
  await open(page, '/auth/forgot-password')
  await screenshot(page, 'admin-forgot-mobile')
  await page.locator('input[type="email"]').fill(email)
  await page.locator('button[type="submit"]').click()
  await expect(page.getByRole('heading', { name: /重置通知已发送|Reset Instructions Sent/i })).toBeVisible()
  const reset = await notification(page, email, 'password_reset')
  expect(Boolean(reset?.token)).toBe(true)
  await page.getByRole('link', { name: '重置密码', exact: true }).click()
  await expect(page.locator('#reset-code')).toBeVisible()
  await screenshot(page, 'admin-reset-mobile')
  await page.locator('#reset-code').fill(reset?.token ?? '')
  await page.locator('input[type="password"]').nth(0).fill('ResetPassword456')
  await page.locator('input[type="password"]').nth(1).fill('ResetPassword456')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByRole('heading', { name: /重置成功|Password reset/i })).toBeVisible()
  // 使用新密码验证重置生效。
  await open(page)
  await page.locator('#login-username').fill(username)
  await page.locator('input[type="password"]').fill('ResetPassword456')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
  // 邮件链接模式同样有效，且不要求再次输入令牌。
  await context.clearCookies()
  await open(page, '/auth/forgot-password')
  await page.locator('input[type="email"]').fill(email)
  await page.locator('button[type="submit"]').click()
  await expect(page.getByRole('heading', { name: /重置通知已发送|Reset Instructions Sent/i })).toBeVisible()
  const linked = await notification(page, email, 'password_reset')
  expect(Boolean(linked?.token)).toBe(true)
  await open(page, `/auth/reset-password?token=${encodeURIComponent(linked?.token ?? '')}`)
  await expect(page.locator('#reset-code')).toHaveCount(0)
  await screenshot(page, 'admin-reset-link-mobile')
  await page.locator('input[type="password"]').nth(0).fill('LinkResetPassword789')
  await page.locator('input[type="password"]').nth(1).fill('LinkResetPassword789')
  await page.locator('button[type="submit"]').click()
  await expect(page.getByRole('heading', { name: /重置成功|Password reset/i })).toBeVisible()
  await page.getByRole('link', { name: /立即登录|Login Now/i }).click()
  await page.locator('#login-username').fill(username)
  await page.locator('input[type="password"]').fill('LinkResetPassword789')
  await page.locator('button[type="submit"]').click()
  await expect(page).toHaveURL(/\/admin/)
})

test('外部认证和凭证列表随可用内容区伸缩，收起侧栏立即回收空间', async ({ page }) => {
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  for (const section of ['providers', 'credentials']) {
    await open(page, `/admin/${section}`)
    const table = page.getByRole('table')
    await expect(table).toBeVisible()
    // 校验相对主区域的尺寸，允许主题边框和像素取整误差，不把截图宽度当成容器宽度。
    async function measure() {
      const measured = await table.evaluate((node) => {
        const main = node.closest('main')!
        const style = getComputedStyle(main)
        const usable = main.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight)
        return {
          usable,
          viewport: node.parentElement!.getBoundingClientRect().width,
          table: node.getBoundingClientRect().width,
          overflow: document.documentElement.scrollWidth - innerWidth,
        }
      })
      expect(measured.overflow).toBeLessThanOrEqual(0)
      expect(Math.abs(measured.usable - measured.viewport)).toBeLessThanOrEqual(3)
      expect(measured.table).toBeGreaterThanOrEqual(measured.viewport - 1)
      await expect(page.locator('.hai-pagination__navigation')).toBeInViewport()
      return measured.viewport
    }
    for (const width of [390, 1024, 1440, 1920, 2560, 3840]) {
      await page.setViewportSize({ width, height: 900 })
      await measure()
      if (width === 1920 || width === 390)
        await screenshot(page, `admin-${section}-${width}`)
    }
    await page.setViewportSize({ width: 1280, height: 720 })
    const expanded = await measure()
    const toggle = page.locator('aside > div:last-child button').first()
    await toggle.click()
    await expect.poll(() => table.locator('..').evaluate(node => node.clientWidth)).toBeGreaterThan(expanded + 100)
    await measure()
    await screenshot(page, `admin-${section}-collapsed`)
    await toggle.click()
    await expect.poll(() => table.locator('..').evaluate(node => node.clientWidth)).toBeLessThanOrEqual(expanded + 1)
  }
  for (const locale of ['en-US', 'ja-JP']) {
    await page.context().addCookies([
      { name: 'PARAGLIDE_LOCALE', value: locale, url: new URL(page.url()).origin },
    ])
    await open(page, '/admin/providers')
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await screenshot(page, `admin-providers-${locale}`)
  }
})

test('凭证分页与组合筛选保留已提交条件，重置后恢复列表', async ({ page }) => {
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  await open(page, '/admin/credentials')
  for (const id of ['paging-a', 'paging-b']) {
    await page.getByRole('button', { name: '创建' }).click()
    for (const [key, value] of Object.entries({
      id,
      name: id,
      service: 'postgresql',
      purpose: 'paging',
      target: 'db.example.org:5432/reports',
      username: 'reader',
      password: randomBytes(24).toString('hex'),
    })) {
      await page.locator(`#cred-${key}`).fill(value)
    }
    await page.getByRole('button', { name: '保存' }).click()
    await expect(page.getByRole('button', { name: id })).toBeVisible()
  }
  const response = await page.request.get('/api/credentials?page=2&pageSize=1&purpose=paging&authorized=false')
  expect(await response.json()).toMatchObject({
    data: {
      total: 2,
      page: 2,
      pageSize: 1,
      items: [
        { id: 'paging-b' },
      ],
    },
  })
  for (const query of [
    'pageSize=101',
    'status=unknown',
    'enabled=0',
    'keywordIds=paging-b',
  ]) {
    expect((await page.request.get(`/api/credentials?${query}`)).status()).toBe(400)
  }
  await open(page, '/admin/credentials?pageSize=1')
  await page.getByRole('button', { name: /展开筛选/ }).click()
  await page.getByLabel('服务类型', { exact: true }).fill('postgresql')
  await page.getByLabel('用途', { exact: true }).fill('paging')
  await page.getByLabel('凭证类型', { exact: true }).selectOption('password')
  await page.getByLabel('授权状态', { exact: true }).selectOption('false')
  await page.getByLabel('版本状态', { exact: true }).selectOption('active')
  await page.getByRole('button', { name: /^查询/ }).click()
  await expect(page).toHaveURL(/authorized=false/)
  const filteredUrl = new URL(page.url())
  expect(filteredUrl.pathname).toBe('/admin/credentials')
  expect(filteredUrl.searchParams.has('sortDirection')).toBe(false)
  expect(filteredUrl.searchParams.has('sortBy')).toBe(false)
  await expect(page.getByRole('button', { name: 'paging-a' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'paging-b' })).toHaveCount(0)
  await screenshot(page, 'credential-filters')
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page).toHaveURL(/page=2/)
  await expect(page.getByRole('button', { name: 'paging-b' })).toBeVisible()
  await page.reload()
  await waitForHydration(page)
  await expect(page.getByRole('button', { name: 'paging-b' })).toBeVisible()
  await page.getByRole('button', { name: '重置' }).click()
  await expect(page).not.toHaveURL(/authorized=|purpose=|page=2/)
})

test('版本抽屉跨过生效和过期时间后立即更新，过期不回退', async ({ page }) => {
  await loginOnPage(page, dutyAccounts.config.username, dutyAccounts.config.password)
  const id = 'scheduled-reports'
  const value = {
    type: 'token',
    token: randomBytes(24).toString('hex'),
  }
  const validFrom = Date.now() + 120_000
  for (const data of [
    {
      id,
      action: 'create',
      name: id,
      service: 'gitlab',
      target: 'https://git.example.org',
      purpose: 'read',
      value,
    },
    {
      id,
      action: 'rotate',
      validFrom,
      expiresAt: validFrom + 1000,
      value,
    },
  ]) {
    const saved = await page.request.put('/api/credentials', { data })
    expect(await saved.json()).toMatchObject({ success: true })
  }

  // 数据由服务端正常写入，仅推进浏览器时钟，在同一个抽屉内观察两次状态变化。
  await page.clock.install({
    time: new Date(validFrom - 60_000),
  })
  await open(page, `/admin/credentials?id=${id}`)
  await page.getByRole('button', { name: id }).click()
  const previous = page.getByTestId('credential-version-1')
  const next = page.getByTestId('credential-version-2')
  await expect(previous).toContainText('当前版本')
  await page.clock.pauseAt(new Date(validFrom - 1))
  await expect(next).toContainText('待生效')
  await page.clock.runFor(1)
  await expect(next).toContainText('当前版本')
  await expect(previous).toContainText('历史版本')
  await page.clock.runFor(1000)
  await expect(next).toContainText('已过期')
  await expect(previous).toContainText('历史版本')
})

// 只在临时测试库预置切换写入编号之前的历史版本，管理台服务端已经切到 v2。
async function seedKeyHistory(activeKeyId: string, count: number, rotations: number) {
  const env = parseEnv(await readFile(path.resolve(import.meta.dirname, '../.env.test'), 'utf8'))
  const database = env.HAI_DB_DATABASE
  if (!database || path.dirname(database) !== process.env.HAI_E2E_DATA_ROOT)
    throw new Error('Expected a managed test database')
  const ring = CredentialConfigSchema.parse({
    activeKeyId,
    keys: JSON.parse(env.HAI_CREDENTIAL_KEYS),
  })
  const ready = await reldb.init({ type: 'sqlite', database })
  if (!ready.success)
    throw new Error(ready.error.code)
  try {
    const started = await credential.init(ring)
    if (!started.success)
      throw new Error(started.error.code)
    for (let index = 0; index < count; index++) {
      const id = `legacy-${activeKeyId}-${index}`
      const value = {
        type: 'token' as const,
        token: randomBytes(24).toString('hex'),
      }
      const created = await credential.create({
        id,
        name: 'Key history',
        service: 'gitlab',
        target: 'https://git.example.org',
        purpose: 'maintenance',
        value,
      })
      if (!created.success)
        throw new Error(created.error.code)
      if (index < rotations) {
        const rotated = await credential.rotate({ id, value })
        if (!rotated.success)
          throw new Error(rotated.error.code)
      }
    }
  }
  finally {
    await credential.close()
    await reldb.close()
  }
}

async function confirmReencryption(page: Page) {
  await page.getByRole('button', { name: '开始重加密', exact: true }).click()
  await page.getByRole('button', { name: '确认重加密', exact: true }).click()
  await page.getByLabel('当前密码').fill(dutyAccounts.config.password)
  await page.getByRole('button', { name: '验证并继续' }).click()
}

test('加密密钥全库统计、预览、二次确认、批间停止和恢复', async ({ page }) => {
  test.setTimeout(60_000)
  const { username, password } = dutyAccounts.config
  await loginOnPage(page, username, password)
  // 使用系统减少动态效果的偏好，截图可直接核对提交后的进度条。
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, '/admin/credentials?service=ldap')
  const keys = page.getByRole('button', { name: '加密密钥', exact: true })
  await expect(keys).toBeVisible()
  await seedKeyHistory('v1', 120, 110)
  await keys.click()
  const source = page.getByTestId('credential-key-v1')
  await expect(source).toContainText('120')
  await expect(source).toContainText('230')
  await expect(page.getByTestId('credential-key-v2')).toContainText('当前写入')
  await expect(page.getByTestId('credential-key-v0')).toContainText('无引用')
  await screenshot(page, 'credential-keys')
  const preview = source.getByRole('button', { name: '预览重加密' })
  await preview.click()
  await expect(page.getByText('v1 → v2', { exact: true })).toBeVisible()
  await screenshot(page, 'credential-keys-preview')
  const start = page.getByRole('button', { name: '开始重加密', exact: true })
  await start.click()
  await page.getByRole('dialog').filter({ hasText: '确认重加密' }).getByRole('button', { name: '取消' }).click()
  await expect(source).toContainText('230')

  const endpoint = '/api/credentials/reencrypt'
  const response = await page.request.post(endpoint, {
    data: { action: 'preview', fromKeyId: 'v1' },
  })
  const plan = await response.json() as { data: { ticket: string } }
  // 预览票据不能用于续批，未通过已启用的再鉴别也不能启动。
  for (const action of ['continue', 'confirm']) {
    const rejected = await page.request.post(endpoint, {
      data: { action, ticket: plan.data.ticket },
    })
    expect(rejected.ok()).toBe(false)
  }
  // 首批已在服务端提交，延迟浏览器收到响应的时间，确保停止按钮作用在批次边界。
  const received = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  await page.route('**/api/credentials/reencrypt', async (route) => {
    const response = await route.fetch()
    received.resolve()
    await resume.promise
    await route.fulfill({ response })
  }, { times: 1 })
  try {
    await confirmReencryption(page)
    await received.promise
    await page.getByRole('button', { name: '本批结束后停止' }).click()
  }
  finally { resume.resolve() }
  await expect(source).toContainText('130')
  await expect(page.getByText('已停止', { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '100')
  await screenshot(page, 'credential-keys-stopped')
  await page.reload()
  await waitForHydration(page)
  await keys.click()
  await expect(source).toContainText('130')
  await page.setViewportSize({ width: 390, height: 844 })
  await preview.click()
  await expect(start).toBeInViewport()
  await screenshot(page, 'credential-keys-mobile')
  await confirmReencryption(page)
  await expect(source).toContainText('无引用')
  await expect(page.getByText('重加密完成', { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '130')
  await expect(page.getByRole('progressbar')).toHaveAttribute('max', '130')
  await screenshot(page, 'credential-keys-finished')
  await open(page, '/admin/credentials?id=legacy-v1-0')
  await page.getByRole('button', { name: 'Key history' }).click()
  await expect(page.getByTestId('credential-version-1')).toContainText('v2')
  await expect(page.getByTestId('credential-version-2')).toContainText('v2')
})

test('批次提交后断网，重新读取剩余引用，收起面板后继续完成', async ({ page }) => {
  const { username, password } = dutyAccounts.config
  await loginOnPage(page, username, password)
  await seedKeyHistory('v0', 60, 50)
  await open(page, '/admin/credentials')
  const keys = page.getByRole('button', { name: '加密密钥', exact: true })
  await keys.click()
  const source = page.getByTestId('credential-key-v0')
  const preview = source.getByRole('button', { name: '预览重加密' })
  await expect(source).toContainText('110 个版本')
  await preview.click()
  // 真实请求已提交，只丢弃响应。浏览器必须重新查库，不能将未知结果记成已处理或自动重试。
  await page.route('**/api/credentials/reencrypt', async (route) => {
    const response = await route.fetch()
    expect(response.ok()).toBe(true)
    await route.abort('failed')
  }, { times: 1 })
  await confirmReencryption(page)
  await expect(page.getByText('处理已中断', { exact: true })).toBeVisible()
  await expect(source).toContainText('10 个版本')
  await expect(page.getByRole('progressbar')).toHaveAttribute('value', '0')
  await preview.click()
  const resume = Promise.withResolvers<void>()
  await page.route('**/api/credentials/reencrypt', async (route) => {
    await resume.promise
    await route.continue()
  }, { times: 1 })
  try {
    await confirmReencryption(page)
    await page.getByRole('button', { name: '收起', exact: true }).click()
    await expect(page.getByRole('button', { name: /加密密钥.*0\/10/ })).toBeVisible()
  }
  finally { resume.resolve() }
  await expect(keys).toBeVisible()
  await keys.click()
  await expect(source).toContainText('无引用')
})
