import type { Page, Route } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { guardRoute } from './workspace-events.js'

/** 用真实页面取得路由和所属帧，避免把页面生命周期简化为固定布尔值。 */
async function captureRoute(page: Page) {
  const captured = Promise.withResolvers<Route>()
  await page.route('**/guard-page', async (route) => {
    captured.resolve(route)
    await route.fulfill({ contentType: 'text/html', body: '<main>Ready</main>' })
  })
  await page.goto('/guard-page')
  return captured.promise
}

test('仅在原页面导航后容忍已释放响应，页面存活时暴露同一错误', async ({ page }) => {
  const route = await captureRoute(page)
  const response = await page.request.get('/')
  await response.dispose()
  await expect(guardRoute(() => response.body())(route)).rejects.toThrow('Response has been disposed')
  await expect(guardRoute(() => response.json())(route)).rejects.toThrow('Response has been disposed')
  await expect(guardRoute(async () => {
    await page.reload()
    return response.body()
  })(route)).resolves.toBeUndefined()
  await expect(guardRoute(async () => {
    await page.reload()
    return response.json()
  })(route)).resolves.toBeUndefined()
  await expect(guardRoute(async () => {
    await page.reload()
    throw new Error('Fixture database has been closed')
  })(route)).rejects.toThrow('Fixture database has been closed')
})

test('关闭页面期间只容忍路由释放错误', async ({ page }) => {
  const route = await captureRoute(page)
  await expect(guardRoute(async () => {
    await page.close()
    throw new Error('route.fetch: Target page, context or browser has been closed')
  })(route)).resolves.toBeUndefined()
})
