import type { HomeView, TaskView } from '../src/lib/client.js'
import type { AgentTurn } from '../src/lib/workspace.js'
import { expect, test } from '@playwright/test'
import { chartActivity, chartSnapshot } from '../src/lib/genui.js'
import { sendSchema } from '../src/lib/workspace.js'
import { drainWorkspaceRoutes, fetchTaskSnapshot, fulfillTaskView, guardRoute, viewAfter } from './workspace-events.js'

test.afterEach(drainWorkspaceRoutes)

test('固定数据下用同一个聊天组件显示实时图表并恢复归档快照', async ({ page, context }, testInfo) => {
  const receipt = 'genui-browser-fixture'
  const activity = chartSnapshot(receipt, {
    turnRef: 'A'.repeat(22),
    title: '示例出库件数',
    unit: '件',
    illustrative: true,
    points: [
      { label: '周一', value: 20 },
      { label: '周二', value: 30 },
      { label: '周三', value: 24 },
    ],
  })
  let turn: AgentTurn | undefined
  let concluded = false
  await context.addCookies([
    { name: 'PARAGLIDE_LOCALE', value: 'zh-CN', url: testInfo.project.use.baseURL! },
  ])
  await page.route(url => url.pathname === '/api/workspace', guardRoute(async (route) => {
    const request = route.request()
    const query = new URL(request.url()).searchParams
    if (request.method() === 'GET' && !query.size) {
      const response = await route.fetch()
      const home = await response.json() as HomeView
      home.agents = [
        {
          id: 'fixture',
          name: 'Fixture',
          adapter: 'fixture',
          modes: ['task'],
          models: [],
        },
      ]
      return route.fulfill({ response, json: home })
    }
    if (request.method() === 'POST') {
      const parsed = sendSchema.safeParse(request.postDataJSON())
      if (parsed.success) {
        const command = parsed.data
        turn = {
          id: command.turn,
          task: command.task,
          text: command.text,
          status: 'running',
          receipt,
          startedAt: Date.now(),
        }
        return route.fulfill({ json: turn })
      }
    }
    if (request.method() === 'GET' && query.has('task')) {
      const response = await fetchTaskSnapshot(route)
      const view = await response.json() as TaskView
      view.task.settings.agentId = 'fixture'
      if (!turn || query.get('task') !== turn.task)
        return fulfillTaskView(route, response, view)
      view.turns = concluded
        ? [
            {
              ...turn,
              status: 'succeeded',
              responseMessages: [
                { id: `${receipt}:text:1`, role: 'assistant', content: '周二的出库量最高。' },
                {
                  id: activity.messageId,
                  role: 'activity',
                  activityType: chartActivity,
                  content: activity.content,
                },
                { id: `${receipt}:text:3`, role: 'assistant', content: '建议提前为高峰备货。' },
              ],
            },
          ]
        : [turn]
      view.events = concluded || viewAfter(route) >= 3
        ? []
        : [
            {
              sequence: 1,
              createdAt: new Date(1).toISOString(),
              data: { type: 'text', text: '周二的出库量最高。' },
            },
            {
              sequence: 2,
              createdAt: new Date(2).toISOString(),
              data: { type: 'chart', chart: activity, textOffset: '周二的出库量最高。'.length },
            },
            {
              sequence: 3,
              createdAt: new Date(3).toISOString(),
              data: { type: 'text', text: '建议提前为高峰备货。' },
            },
          ]
      return fulfillTaskView(route, response, view)
    }
    return route.continue()
  }))
  await page.goto('/')
  await page.getByLabel('用户名', { exact: true }).fill(`genui-fixture-${Date.now()}`)
  await page.getByLabel('密码', { exact: true }).fill('Reliable-Passphrase-42')
  await page.getByRole('button', { name: '创建账号', exact: true }).click()
  await page.getByRole('button', { name: '新建任务', exact: true }).click()
  await page.getByRole('textbox', { name: '消息', exact: true }).fill('请比较这组出库件数。')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  const figure = page.getByRole('figure', { name: '示例出库件数' })
  await expect(figure).toHaveCount(1)
  await expect(figure.locator('.hai-chart svg').first()).toBeVisible()
  const answer = page.locator('.agent-answer')
  await expect(answer.locator(':scope > *').first()).toContainText('周二的出库量最高。')
  await expect(answer.locator(':scope > *').last()).toContainText('建议提前为高峰备货。')
  await figure.locator('.lc-tooltip-rect').nth(1).hover()
  await expect(page.locator('.lc-tooltip-header')).toHaveText('周二')
  await expect(page.locator('.lc-tooltip-item-value')).toHaveText('30 件')
  await page.getByRole('button', { name: '折线图', exact: true }).hover()
  await page.screenshot({
    path: testInfo.outputPath('generic-fixture-chart.png'),
    animations: 'disabled',
  })
  await figure.getByRole('button', { name: '折线图' }).press('Enter')
  await expect(figure).toHaveAttribute('data-chart-type', 'line')
  concluded = true
  await expect(page.locator('[data-turn-status="succeeded"]')).toBeVisible()
  await page.reload()
  await expect(figure).toHaveCount(1)
  await expect(figure).toHaveAttribute('data-chart-type', 'bar')
  await expect(answer).toContainText('建议提前为高峰备货。')
})
