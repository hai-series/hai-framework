import { expect, test } from '@playwright/test'
import { loginOnPage, transportAdmin, waitForHydration } from './helpers'

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`空列表和短列表的分页紧随表格，长列表滚动时分页固定在底部 (${viewport.width})`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport)
    await loginOnPage(page, 'admin', transportAdmin.password)

    for (const state of ['few', 'empty', 'overflow']) {
      const route = state === 'overflow'
        ? '/admin/iam/permissions?pageSize=100'
        : `/admin/iam/users${state === 'empty'
          ? '?search=pagination-no-matching-user'
          : '?search=admin'}`
      await page.goto(route)
      await waitForHydration(page)
      const pagination = page.locator('.hai-crud-pagination')
      const navigation = pagination.locator('.hai-pagination__navigation')
      await expect(navigation).toBeVisible()
      const cards = viewport.width === 390 && state !== 'overflow'
      const scroll = page.locator(cards ? '.hai-crud-cards' : '.hai-crud-scroll')
      const list = cards
        ? scroll.locator(':scope > div')
        : scroll.locator('table')
      await expect(list).toBeVisible()
      if (state === 'empty') {
        await expect(list.getByText('没有符合当前条件的记录')).toBeVisible()
      }
      else {
        expect(await list.locator(cards ? 'article' : 'tbody tr').count()).toBeGreaterThan(0)
      }

      // 用实际几何位置验证可用高度传递，避免只验证样式类。
      const bounds = await pagination.evaluate((element) => {
        const main = element.closest('main')!
        const rect = element.getBoundingClientRect()
        return {
          paginationTop: rect.top,
          paginationBottom: rect.bottom,
          contentBottom: main.getBoundingClientRect().bottom - Number.parseFloat(getComputedStyle(main).paddingBottom),
          mainScrollHeight: main.scrollHeight,
          mainHeight: main.clientHeight,
          pageWidth: document.documentElement.scrollWidth,
        }
      })
      expect(bounds.paginationBottom).toBeLessThanOrEqual(bounds.contentBottom + 2)
      expect(bounds.mainScrollHeight).toBeLessThanOrEqual(bounds.mainHeight + 2)
      expect(bounds.pageWidth).toBeLessThanOrEqual(viewport.width)

      if (state === 'overflow') {
        expect(Math.abs(bounds.contentBottom - bounds.paginationBottom)).toBeLessThanOrEqual(2)
        const dimensions = await scroll.evaluate(element => ({ height: element.clientHeight, content: element.scrollHeight }))
        expect(dimensions.content).toBeGreaterThan(dimensions.height)
        const before = await navigation.boundingBox()
        await scroll.evaluate(element => element.scrollTo(0, element.scrollHeight))
        await expect(list.locator('tbody tr').last()).toBeInViewport()
        expect((await navigation.boundingBox())!.y).toBe(before!.y)
      }
      else {
        const listBottom = await list.evaluate(element => element.getBoundingClientRect().bottom)
        expect(Math.abs(bounds.paginationTop - listBottom)).toBeLessThanOrEqual(2)
        if (cards && state === 'few') {
          // 网格包含底部留白，单独检查末张名片与分页分隔线的实际距离。
          const cardBottom = await list.locator('article').last().evaluate(element => element.getBoundingClientRect().bottom)
          expect(bounds.paginationTop - cardBottom).toBeGreaterThanOrEqual(12)
        }
      }
      await page.screenshot({
        path: testInfo.outputPath(`pagination-${state}-${viewport.width}.png`),
        fullPage: true,
      })
    }
  })
}
