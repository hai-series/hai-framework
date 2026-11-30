import type { Page, TestInfo } from '@playwright/test'
import type { HomeView, TaskView } from '../src/lib/client.js'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { expect, test } from '@playwright/test'
import { z } from 'zod'
import { chartContentSchema } from '../src/lib/genui.js'

test.skip(process.env.HAI_GENUI_WEATHER_LIVE !== '1', 'Requires an isolated live DeepSeek Harness and authorized data egress')
test.use({ actionTimeout: 12_000 })

const weatherReceipt = z.union([
  z.object({
    current: z.object({
      time: z.number(),
      temperature_2m: z.number(),
    }),
    hourly: z.object({
      time: z.array(z.number()),
      temperature_2m: z.array(z.number()),
    }),
  }).transform(data => ({
    provider: 'Open-Meteo',
    current: data.current.time,
    value: data.current.temperature_2m,
    samples: data.hourly.time.map((time, index) => ({ time, value: data.hourly.temperature_2m[index] })),
  })),
  z.object({
    properties: z.object({
      meta: z.object({
        updated_at: z.iso.datetime(),
      }),
      timeseries: z.array(z.object({
        time: z.iso.datetime(),
        data: z.object({
          instant: z.object({
            details: z.object({
              air_temperature: z.number(),
            }),
          }),
        }),
      })).min(2),
    }),
  }).transform(({ properties }) => ({
    provider: 'MET Norway',
    updatedAt: properties.meta.updated_at,
    current: Date.parse(properties.timeseries[0].time) / 1000,
    value: properties.timeseries[0].data.instant.details.air_temperature,
    samples: properties.timeseries.map(point => ({ time: Date.parse(point.time) / 1000, value: point.data.instant.details.air_temperature })),
  })),
])

async function openConversation(page: Page, testInfo: TestInfo, dataTool?: string) {
  await page.setViewportSize({ width: 1440, height: 1040 })
  await page.context().addCookies([
    { name: 'PARAGLIDE_LOCALE', value: 'zh-CN', url: testInfo.project.use.baseURL! },
  ])
  await page.goto('/')
  await page.getByLabel('用户名', { exact: true }).fill(`genui-${Date.now()}-${testInfo.retry}`)
  await page.getByLabel('密码', { exact: true }).fill('Reliable-Passphrase-42')
  await page.getByRole('button', { name: '创建账号', exact: true }).click()
  await page.getByRole('button', { name: '新建任务', exact: true }).click()
  const home = await (await page.request.get('/api/workspace')).json() as HomeView
  const agent = home.agents.find(item => item.adapter === 'deepseek-harness' && item.modes.includes('task'))
  expect(agent, 'The workspace must expose a real DeepSeek Harness in isolated task mode').toBeDefined()
  expect(home.tools.some(tool => tool.id === 'render_chart'), 'The executor MCP broker must expose the chart tool').toBe(true)
  await page.getByRole('button', { name: '任务设置', exact: true }).click()
  await page.getByRole('combobox', { name: /智能体/u }).selectOption(agent!.id)
  await page.getByRole('combobox', { name: /执行方式/u }).selectOption('task')
  await page.getByRole('checkbox', { name: '对话图表', exact: true }).check()
  if (dataTool)
    await page.getByRole('checkbox', { name: dataTool, exact: true }).check()
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  await page.getByText('技能', { exact: true }).click()
  await page.getByRole('checkbox', { name: '数据可视化', exact: true }).check()
  await page.getByText('技能', { exact: true }).click()
  const task = await page.evaluate(() => sessionStorage.getItem('agent-active-task'))
  expect(task).toBeTruthy()
  return task!
}

async function submitConversation(page: Page, task: string, prompt: string) {
  const status = page.locator('[data-turn-status]')
  const expectedTurns = await status.count() + 1
  await page.getByRole('textbox', { name: '消息', exact: true }).fill(prompt)
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await expect(status).toHaveCount(expectedTurns)
  await expect(status.last()).toHaveAttribute('data-turn-status', /^(?:succeeded|failed|unknown|cancelled)$/u, { timeout: 115_000 })
  const response = await page.request.get('/api/workspace', {
    params: { task },
  })
  expect(response.ok()).toBe(true)
  const view = await response.json() as TaskView
  const turn = view.turns.at(-1)!
  expect(turn.status, JSON.stringify({ output: turn.output, events: turn.eventSummary }, null, 2)).toBe('succeeded')
  expect(turn.plan?.resolvedMode).toBe('task')
  return { turn, title: view.task.title }
}

async function runConversation(page: Page, task: string, prompt: string) {
  const { turn, title } = await submitConversation(page, task, prompt)
  const messages = turn.responseMessages ?? []
  expect(messages.map(message => message.role)).toEqual(['assistant', 'activity', 'assistant'])
  const chart = messages.find(message => message.role === 'activity')!
  expect(chart.id).toBe(`${turn.receipt}:chart`)
  const surface = chartContentSchema.parse(chart.content).a2ui_operations[0].createSurface
  const figure = page.getByRole('figure', { name: surface.components[0].title })
  await expect(figure).toHaveCount(1)
  await expect(figure.locator('.hai-chart svg').first()).toBeVisible()
  await figure.scrollIntoViewIfNeeded()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return {
    figure,
    priorText: messages[0].role === 'assistant'
      ? messages[0].content
      : '',
    surface,
    turn,
    title,
  }
}

test('真实 DeepSeek Harness 用柱线图和表格展示非天气数据', async ({ page }, testInfo) => {
  test.setTimeout(150_000)
  const task = await openConversation(page, testInfo)
  await page.setViewportSize({ width: 1440, height: 1150 })
  const { figure, surface } = await runConversation(page, task, '这是示例仓库的三天出库件数：周一 20 件、周二 30 件、周三 24 件。先简述变化，用柱状图显示，然后用 Markdown 表格列出日期和出库件数，最后给一句建议。注明是示例数据，数据来源写“仓库出库登记样例”。')
  expect(surface.components[0]).toMatchObject({ unit: '件', illustrative: true })
  expect(surface.dataModel.series.map(point => point.value)).toEqual([20, 30, 24])
  const detail = page.locator('.agent-answer').getByRole('table')
  await expect(detail.getByRole('row')).toHaveCount(4)
  for (const value of ['20', '30', '24']) {
    await expect(detail.getByRole('cell', {
      name: new RegExp(`^${value}(?:\\s*件)?$`, 'u'),
    })).toHaveCount(1)
  }
  await page.screenshot({
    path: testInfo.outputPath('04-business-data.png'),
    animations: 'disabled',
  })
  await figure.getByRole('button', { name: '折线图', exact: true }).press('Enter')
  await expect(figure).toHaveAttribute('data-chart-type', 'line')
  await expect(figure.locator('.hai-chart svg').first()).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('05-business-line-table.png'),
    animations: 'disabled',
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(figure).toHaveCount(1)
  await expect(figure).toHaveAttribute('data-chart-type', 'bar')
  await expect(detail.getByRole('row')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('真实天气来源、对话混排、柱线切换与窄屏历史', async ({ page, context }, testInfo) => {
  test.setTimeout(180_000)
  const evidence = process.env.HAI_GENUI_WEATHER_EVIDENCE
  expect(evidence, 'Configure a receipt for this run’s authorized live weather fetch').toBeTruthy()
  const task = await openConversation(page, testInfo, process.env.HAI_GENUI_AUTHORIZED_DATA_TOOL)
  const { figure, priorText, surface, turn, title } = await runConversation(page, task, '我现在在中国上海市，接下来三天会变冷吗？说一下现在的天气，用一张图把当前和未来 72 小时的气温放在一起。图上注明数据来源和查询时间，最后给一句出门建议。')
  const receipt = weatherReceipt.parse(JSON.parse(await readFile(evidence!, 'utf8')))
  const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' })
  const samples = [
    { time: receipt.current, value: receipt.value },
  ]
  for (let hour = 6; hour <= 72; hour += 6) {
    const start = receipt.current + (hour - 6) * 3600
    const end = receipt.current + hour * 3600
    const point = receipt.samples.findLast(({ time }) => time > start && time <= end)
    expect(point).toBeDefined()
    samples.push(point!)
  }
  expect(surface.components[0]).toMatchObject({ unit: '°C', initialType: 'line', illustrative: false })
  expect(surface.components[0].source).toContain(receipt.provider)
  expect(surface.dataModel.series.map(point => point.value)).toEqual(samples.map(point => point.value))
  expect(surface.dataModel.series[0].label).toContain('当前')
  for (const [index, sample] of samples.slice(1).entries())
    expect(surface.dataModel.series[index + 1].label).toContain(localTime.format(sample.time * 1000))
  expect(priorText).toContain('上海')
  expect(priorText).toMatch(new RegExp(`${String(receipt.value).replace('.', '\\.')}(?:\\.0)?\\s*(?:°C|℃|度)`, 'u'))
  const desktopParts = page.locator('.agent-answer').locator('> *')
  const [introduction, , interpretation] = await desktopParts.allTextContents()
  await expect(figure).toHaveAttribute('data-chart-type', 'line')
  await page.screenshot({
    path: testInfo.outputPath('01-weather-desktop.png'),
    animations: 'disabled',
  })
  let requests = 0
  const count = (method: string, url: string) => {
    if (method === 'POST' && new URL(url).pathname === '/api/workspace')
      requests++
  }
  context.on('request', request => count(request.method(), request.url()))
  await figure.getByRole('button', { name: '柱状图' }).press('Enter')
  await expect(figure).toHaveAttribute('data-chart-type', 'bar')
  const tooltipPoint = surface.dataModel.series[2]
  await figure.locator('.lc-tooltip-rect').nth(2).hover()
  await expect(page.locator('.lc-tooltip-header')).toHaveText(tooltipPoint.label)
  await expect(page.locator('.lc-tooltip-item-value')).toHaveText(`${tooltipPoint.value} °C`)
  await page.screenshot({
    path: testInfo.outputPath('02-weather-bar.png'),
    animations: 'disabled',
  })

  const mobile = await context.newPage()
  await mobile.setViewportSize({ width: 390, height: 844 })
  await mobile.goto('/')
  await mobile.getByRole('button', { name: '打开任务导航', exact: true }).click()
  await mobile.getByRole('complementary', { name: '任务历史', exact: true })
    .getByRole('button', { name: title, exact: true })
    .click()
  const restored = mobile.getByRole('figure', { name: surface.components[0].title })
  await expect(restored).toHaveCount(1)
  await expect(restored).toHaveAttribute('data-chart-type', 'line')
  await expect(restored.locator('.hai-chart svg').first()).toBeVisible()
  await expect(restored).toContainText(surface.components[0].source!)
  const answerParts = mobile.locator('.agent-answer').locator('> *')
  await expect(answerParts.nth(0)).toHaveText(introduction)
  await expect(answerParts.nth(1)).toHaveAttribute('data-chart-type', 'line')
  await expect(answerParts.nth(2)).toHaveText(interpretation)
  expect(await mobile.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  await restored.scrollIntoViewIfNeeded()
  const lastLabel = restored.locator('.hai-chart svg').getByText(surface.dataModel.series.at(-1)!.label, { exact: true })
  const bounds = await restored.boundingBox()
  const labelBounds = await lastLabel.boundingBox()
  expect(bounds && labelBounds && labelBounds.x + labelBounds.width <= bounds.x + bounds.width).toBe(true)
  await mobile.screenshot({
    path: testInfo.outputPath('03-weather-mobile-history.png'),
    animations: 'disabled',
  })
  expect(requests).toBe(0)
  await testInfo.attach('weather-turn', {
    contentType: 'application/json',
    body: JSON.stringify({
      city: '上海',
      timezone: 'Asia/Shanghai',
      roles: turn.responseMessages?.map(message => message.role),
      source: surface.components[0].source,
      updatedAt: 'updatedAt' in receipt
        ? receipt.updatedAt
        : undefined,
      samples: samples.map((sample, index) => ({ ...sample, label: surface.dataModel.series[index].label })),
    }, null, 2),
  })
})

test('缺少地点时先追问，经授权的数据源失败时保留文字说明', async ({ page }, testInfo) => {
  test.skip(process.env.HAI_GENUI_WEATHER_SOURCE_UNAVAILABLE !== '1', 'Requires the approved data service to return a controlled failure')
  test.setTimeout(180_000)
  const dataTool = process.env.HAI_GENUI_AUTHORIZED_DATA_TOOL
  expect(dataTool).toBeTruthy()
  const task = await openConversation(page, testInfo, dataTool)
  const { turn: clarification } = await submitConversation(page, task, '我过几天要出门，会变冷吗？帮我看一下现在和未来三天的气温，画一张趋势图。')
  expect(clarification.output?.text).toMatch(/城市|所在地|位置/u)
  expect(clarification.eventSummary?.some(event => event.type === 'tool')).toBe(false)
  const { turn: unavailable } = await submitConversation(page, task, '我在中国上海市，请查询当地数据再画图。')
  expect(unavailable.output?.text).toMatch(/失败|错误|暂时|无法|不可用|未能|没能|取不到/u)
  expect(unavailable.eventSummary?.some(event => event.type === 'tool' && event.title?.includes(dataTool!))).toBe(true)
  await expect(page.locator('.agent-answer figure')).toHaveCount(0)
})
