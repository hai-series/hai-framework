import { expect, test } from '@playwright/test'

test('示例能力清单失败时不显示可运行，重试成功后恢复', async ({ page }) => {
  await page.route('**/api/demos', route => route.fulfill({
    status: 503,
    json: { success: false },
  }))
  await page.goto('/?section=models')
  const retry = page.getByRole('button', { name: /重试|Retry|再試行/ })
  await expect(retry).toBeVisible()
  await expect(page.getByTestId('demo-run')).toHaveCount(0)
  await page.unroute('**/api/demos')
  await retry.click()
  await expect(page.getByTestId('demo-run')).toBeVisible()
})
