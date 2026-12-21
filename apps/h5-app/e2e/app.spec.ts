import { expect, test } from '@playwright/test'

test.describe('h5-app core flows', () => {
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
