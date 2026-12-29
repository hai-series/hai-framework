import { Buffer } from 'node:buffer'
import { THEMES } from '@h-ai/ui/theme'
import { expect, test } from '@playwright/test'

test.describe('h5-app core flows', () => {
  test('主题选择器色样与浏览器加载的主色和底色一致', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: /^(选择主题|Select theme|テーマを選択)$/i }).click()
    const choices = page.locator('[data-theme-option]')
    await expect(choices).toHaveCount(THEMES.length)
    const colors = await choices.evaluateAll((buttons) => {
      const probe = document.createElement('div')
      const ctx = document.createElement('canvas').getContext('2d')!
      document.body.append(probe)
      function readColor(key: string) {
        const value = getComputedStyle(probe).getPropertyValue(key)
        if (!CSS.supports('color', value))
          throw new Error(`Missing ${key} for ${probe.dataset.theme}`)
        ctx.fillStyle = value
        ctx.fillRect(0, 0, 1, 1)
        const rgb = ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)
        return `#${Array.from(rgb, channel => channel.toString(16).padStart(2, '0')).join('')}`
      }
      const result = buttons.map((button) => {
        const id = button.getAttribute('data-theme-option')!
        probe.dataset.theme = id
        return {
          id,
          primaryColor: readColor('--color-primary'),
          bgColor: readColor('--color-base-100'),
        }
      })
      probe.remove()
      return result
    })
    expect(colors).toEqual(THEMES.map(({ id, primaryColor, bgColor }) => ({ id, primaryColor, bgColor })))
  })

  test('theme menu stays clickable above the category bar on mobile', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    const themeSelector = page.getByRole('button', { name: /^(选择主题|Select theme|テーマを選択)$/i })
    const liquidGlass = page.getByRole('button', { name: /^(液态玻璃|Liquid glass|リキッドガラス)$/i })
    await themeSelector.click()
    await liquidGlass.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'liquid-glass')
    await themeSelector.click()
    await expect(liquidGlass).toHaveAttribute('aria-pressed', 'true')
    await page.screenshot({
      path: testInfo.outputPath('h5-theme-liquid-glass-mobile.png'),
      animations: 'disabled',
    })
  })

  test('bottom tabs navigate between pages', async ({ page }) => {
    await page.goto('/')
    const bottomNav = page.getByRole('navigation')

    await bottomNav.getByRole('button', { name: /识图|Vision/ }).click()
    await expect(page).toHaveURL(/\/discover$/)

    const cartTab = bottomNav.getByRole('button', { name: /购物车|Cart|カート/ })
    await expect(cartTab).toBeVisible()
    await cartTab.click()
    await expect(page).toHaveURL(/\/cart$/)

    await bottomNav.getByRole('button', { name: /我的|Profile/ }).click()
    await expect(page).toHaveURL(/\/profile$/)

    await bottomNav.getByRole('button', { name: /首页|Home/ }).click()
    await expect(page).toHaveURL(/\/$/)
    for (const width of [390, 1440, 1920, 2560, 3840]) {
      await page.setViewportSize({ width, height: 960 })
      const availableWidth = await page.evaluate(() => document.documentElement.clientWidth)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      expect((await page.locator('.hai-mobile-shell').boundingBox())!.width).toBeGreaterThan(availableWidth - 2)
      expect((await bottomNav.boundingBox())!.width).toBeGreaterThan(availableWidth - 2)
    }
  })

  test('cart updates the total and removes items by touch', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/cart')
    // 底部导航在 onMount 后启用，等页面绑定点击事件再操作服务端已渲染的数量按钮。
    await expect(page.getByRole('navigation').getByRole('button', { name: /购物车|Cart|カート/ })).toBeEnabled()
    await expect(page.getByRole('button', { name: /去结算|Checkout|購入手続きへ/ })).toHaveCount(0)

    const total = page.getByText(/^(合计|合計|Total)/)
    await expect(total).toContainText('¥557')
    await page.getByRole('button', { name: /增加数量|Increase quantity|数量を増やす/ }).first().click()
    await expect(total).toContainText('¥856')
    await page.getByRole('button', { name: /减少数量|Decrease quantity|数量を減らす/ }).first().click()
    await expect(total).toContainText('¥557')

    await page.getByRole('row').first().evaluate((row) => {
      const start = new Touch({ identifier: 1, target: row, clientX: 200 })
      const end = new Touch({ identifier: 1, target: row, clientX: 60 })
      row.dispatchEvent(new TouchEvent('touchstart', {
        bubbles: true,
        touches: [start],
      }))
      row.dispatchEvent(new TouchEvent('touchmove', {
        bubbles: true,
        touches: [end],
      }))
      row.dispatchEvent(new TouchEvent('touchend', { bubbles: true }))
    })
    await expect(page.getByRole('button', { name: /^(收藏|Collect|お気に入りに追加)$/ })).toHaveCount(0)
    const swipeDelete = page.getByRole('button', { name: /^(删除|Delete|削除)$/ }).first()
    await expect(swipeDelete).toBeInViewport()
    await page.screenshot({
      path: testInfo.outputPath('cart-swipe-delete.png'),
      animations: 'disabled',
    })
    await swipeDelete.click()
    await expect(total).toContainText('¥258')

    await page.getByRole('button', { name: /移除商品|Remove item|商品を削除/ }).click()
    await expect(page.getByText(/购物车是空的|Your cart is empty|カートは空です/)).toBeVisible()
  })

  test('paraglide locale cookie renders english copy', async ({ context, page, baseURL }) => {
    if (!baseURL)
      throw new Error('baseURL is required for locale cookie test')

    await context.addCookies([
      {
        name: 'PARAGLIDE_LOCALE',
        value: 'en-US',
        url: baseURL,
      },
    ])

    await page.goto('/')
    await expect(page.getByPlaceholder('Search products')).toBeVisible()

    await page.goto('/profile')
    await expect(page.getByText('Not logged in')).toBeVisible()
  })

  test('discover page shows no-file validation and history api works', async ({ page }) => {
    const uniqueSuffix = Date.now()
    const registerRes = await page.request.post('/api/auth/register', {
      data: {
        username: `h5e2e${uniqueSuffix}`,
        email: `h5e2e_${uniqueSuffix}@test.local`,
        password: 'test123456',
      },
    })

    expect(registerRes.ok()).toBeTruthy()

    // history 仅在客户端 onMount 后请求；等待它可确保 Svelte 已完成 hydration，
    // 避免 SSR 按钮尚未绑定 onclick 时过早点击。
    const initialHistoryResponse = page.waitForResponse(response =>
      response.request().method() === 'GET'
      && response.url().endsWith('/api/vision/history'))

    await page.goto('/discover')
    await initialHistoryResponse

    await page.getByRole('button', { name: /开始识别|Analyze/ }).click()

    const errorAlert = page.locator('.hai-toast-item[data-variant=error]')
    await expect(errorAlert).toBeVisible()
    await expect(errorAlert).toContainText(/请先选择或拍摄一张图片|Please select or capture an image first/)

    const historyRes = await page.request.get('/api/vision/history')
    expect(historyRes.ok()).toBeTruthy()

    const historyBody = await historyRes.json() as {
      success: boolean
      data?: unknown[]
    }

    expect(historyBody.success).toBe(true)
    expect(Array.isArray(historyBody.data)).toBe(true)
  })
})

test('识图按当前图片展示结果，历史失败可独立恢复', async ({ page }) => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  let failed = false
  await page.route('**/api/vision/history', route => route.fulfill(failed
    ? {
        status: 503,
        json: { success: false },
      }
    : {
        json: {
          success: true,
          data: [
            {
              id: 'known',
              analysis: 'Known score',
              confidence: 0,
              tags: [],
              createdAt: 0,
            },
            {
              id: 'unknown',
              analysis: 'No score',
              confidence: null,
              tags: [],
              createdAt: 1,
            },
          ],
        },
      }))
  await page.route('**/api/vision/recognize', route => route.fulfill({
    json: {
      success: true,
      data: {
        analysis: {
          summary: 'Image A',
          details: [],
          tags: [],
          confidence: null,
        },
      },
    },
  }))
  await page.goto('/discover')
  await expect(page.getByRole('navigation').getByRole('button').first()).toBeEnabled()
  const [picker] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /从相册选择|Choose from|Select photo/i }).click({
      position: { x: 4, y: 8 },
    }),
  ])
  await picker.setFiles({ name: 'first.png', mimeType: 'image/png', buffer: pixel })
  failed = true
  await page.getByRole('button', { name: /开始识别|Analyze/ }).click()
  await expect(page.getByText('Image A')).toBeVisible()
  const retry = page.getByRole('button', { name: /重新加载历史记录|Reload history/ })
  await expect(retry).toBeVisible()
  await expect(page.getByText(/未提供|Not provided/)).toBeVisible()
  await expect(page.getByText(/0%/)).toHaveCount(0)
  failed = false
  await retry.click()
  await expect(retry).toHaveCount(0)
  await expect(page.locator('#history').getByText('0%', { exact: true })).toBeVisible()
  await expect(page.locator('#history').getByText(/未提供|Not provided/)).toBeVisible()
  await page.locator('input[type=file]').last().setInputFiles({ name: 'second.png', mimeType: 'image/png', buffer: pixel })
  await expect(page.getByText('Image A')).toHaveCount(0)
})

test('换图后迟到的识别响应不覆盖新图失败，键盘能重新选择同一文件', async ({ page }) => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const image = { name: 'sample.png', mimeType: 'image/png', buffer: pixel }
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  await page.route('**/api/vision/history', route => route.fulfill({
    json: { success: true, data: [] },
  }))
  await page.route('**/api/vision/recognize', async (route) => {
    calls++
    if (calls === 1) {
      await pending
      await route.fulfill({
        json: {
          success: true,
          data: {
            analysis: {
              summary: 'Previous image',
              details: [],
              tags: [],
              confidence: 0.9,
            },
          },
        },
      })
      return
    }
    await route.fulfill({
      status: 503,
      json: { success: false },
    })
  })
  const ready = page.waitForResponse('**/api/vision/history')
  await page.goto('/discover')
  await ready
  const album = page.getByRole('button', { name: /从相册选择|Choose from|Select photo/i })
  const analyze = page.getByRole('button', { name: /开始识别|Analyze/ })
  let opened = 0
  page.on('filechooser', () => {
    opened++
  })
  try {
    for (const key of ['Enter', 'Space']) {
      const picker = page.waitForEvent('filechooser')
      await album.press(key)
      await (await picker).setFiles(image)
      const request = page.waitForRequest('**/api/vision/recognize')
      await analyze.click()
      await request
    }
    await expect(page.getByRole('alert')).toBeVisible()
    const late = page.waitForResponse(response => response.url().endsWith('/api/vision/recognize') && response.ok())
    release()
    await (await late).finished()
    await expect(page.getByText('Previous image')).toHaveCount(0)
    await expect(page.getByRole('alert')).toBeVisible()
    expect(opened).toBe(2)
    expect(calls).toBe(2)
  }
  finally {
    release()
  }
})

test('退出失败保留身份，刷新后可重试，成功后资料接口返回未登录', async ({ page }) => {
  const username = `demo${Date.now()}`
  const password = `Test-${crypto.randomUUID()}`
  const registration = await page.request.post('/api/auth/register', {
    data: { username, password, email: `${username}@example.com` },
  })
  expect(registration.ok()).toBe(true)
  const login = await page.request.post('/api/auth/login', {
    data: { identifier: username, password },
  })
  expect(login.ok()).toBe(true)
  await page.goto('/profile')
  const logout = page.getByRole('button', { name: /退出登录|Sign out|Log out/i })
  const name = page.getByText(username, { exact: true })
  await expect(name).toBeVisible()
  await page.route('**/api/auth/logout', route => route.fulfill({
    status: 503,
    json: { success: false },
  }), { times: 1 })
  await logout.click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(name).toBeVisible()
  expect((await page.request.get('/api/user/profile')).status()).toBe(200)
  await page.reload()
  await expect(name).toBeVisible()
  await page.route('**/api/auth/logout', route => route.abort('failed'), { times: 1 })
  await logout.click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(name).toBeVisible()
  await logout.click()
  await expect(name).toHaveCount(0)
  expect((await page.request.get('/api/user/profile')).status()).toBe(401)
  await page.reload()
  await expect(page.getByRole('link', { name: /登录|Sign in|Log in/i })).toBeVisible()
  await expect(name).toHaveCount(0)
})

test('宽屏商品演示可加载全部记录、筛选并跨页保留购物车', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/')
  await expect(page.getByRole('navigation').getByRole('button').first()).toBeEnabled()
  await page.getByRole('button', { name: /加载更多|Load more/i }).click()
  const rows = page.getByRole('feed').locator('h3')
  await expect(rows).toHaveCount(6)
  await page.locator('#product-search').fill('no-match')
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: /清除搜索|Clear search/i }).click()
  await page.getByRole('feed').getByRole('button').first().click()
  await page.getByRole('navigation').getByRole('button', { name: /购物车|Cart/ }).click()
  await expect(page.getByText('¥856')).toBeVisible()
})
