import type { Page } from '@playwright/test'
import type { HomeView, TaskView } from '../src/lib/client.js'
import type { AgentTask, AgentTurn, WorkspaceAction, WorkspaceEntry, WorkspacePage } from '../src/lib/workspace.js'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { expectWorkbenchWidth } from './workbench-flow.js'
import { fetchTaskSnapshot, fulfillTaskView, guardRoute, viewAfter } from './workspace-events.js'

const title = '发布说明核对'
const agent = {
  id: 'release-review',
  name: '发布评审助手',
  adapter: 'generic',
  models: ['review-model'],
  modes: ['task'],
}
const confirmation = 'https://release.example.invalid/verify'

async function installAcpFixture(page: Page) {
  const approvalId = randomUUID()
  const formId = randomUUID()
  const linkId = randomUUID()
  const patchId = randomUUID()
  const calls: WorkspaceAction[] = []
  const turns: AgentTurn[] = []
  let events: WorkspaceEntry[] = []
  let fast = false
  const config = (): WorkspaceEntry => ({
    type: 'config',
    editable: true,
    revision: fast ? 2 : 1,
    options: [
      {
        type: 'select',
        id: 'model',
        name: '当前模型',
        category: 'model',
        currentValue: 'review-model',
        options: [
          { value: 'review-model', name: 'Review Model' },
        ],
      },
      {
        type: 'select',
        id: 'thought',
        name: '推理级别',
        category: 'thought_level',
        currentValue: 'balanced',
        options: [
          { value: 'balanced', name: '均衡' },
          { value: 'deep', name: '深入' },
        ],
      },
      {
        type: 'boolean',
        id: 'speed',
        name: '快速模式',
        category: 'speed',
        currentValue: fast,
      },
    ],
  })
  const commands = {
    type: 'commands',
    commands: [
      { name: 'review', description: '复核当前发布说明', inputHint: '说明范围' },
    ],
  }

  // 登录、创建任务和历史列表走实际服务。仅替换 ACP 回执与事件，避免外部模型影响截图和断言。
  await page.route(url => url.pathname === '/api/workspace', guardRoute(async (route) => {
    const request = route.request()
    const query = new URL(request.url()).searchParams
    if (request.method() === 'GET') {
      if (query.get('preview') === patchId) {
        return route.fulfill({
          json: {
            title: 'workspace.patch',
            patch: '@@ -1 +1 @@\n-发布说明草稿\n+已核对的发布说明',
            files: ['RELEASE.md'],
            project: 'release',
            partial: true,
          },
        })
      }
      if (query.has('task')) {
        const response = await fetchTaskSnapshot(route)
        const view = await response.json() as TaskView
        view.task.title = title
        view.task.settings.agentId = agent.id
        view.turns = query.get('latest') === '1' || query.get('stream') === '1'
          ? turns.slice(-1)
          : turns
        const after = viewAfter(route)
        const live = turns.at(-1)?.status === 'running'
        view.events = live
          ? events.map((data, index) => ({
              sequence: index + 1,
              createdAt: index + 1,
              data,
            })).filter(row => row.sequence > after)
          : []
        return fulfillTaskView(route, response, view)
      }
      if (query.get('pane') === 'tasks') {
        const response = await route.fetch()
        const list = await response.json() as WorkspacePage<AgentTask>
        list.items = list.items.map(item => ({ ...item, title }))
        return route.fulfill({ response, json: list })
      }
      if (!query.size) {
        const response = await route.fetch()
        const home = await response.json() as HomeView
        return route.fulfill({
          response,
          json: {
            ...home,
            agents: [agent],
          },
        })
      }
    }
    if (request.method() !== 'POST' || !request.headers()['content-type']?.includes('application/json'))
      return route.continue()
    const action = request.postDataJSON() as WorkspaceAction
    switch (action.type) {
      case 'send': {
        const turn: AgentTurn = {
          id: action.turn,
          task: action.task,
          text: action.text,
          status: 'running',
          receipt: randomUUID(),
          startedAt: Date.now(),
        }
        events = [
          config(),
          commands,
          {
            type: 'plan',
            entries: [
              { content: '核对现有发布说明', status: 'completed' },
              { content: '验证补丁与格式', status: 'in_progress' },
            ],
          },
          {
            type: 'tool',
            id: 'edit-draft',
            title: '更新发布说明',
            kind: 'edit',
            status: 'in_progress',
          },
        ]
        if (!turns.length) {
          events.push(
            { type: 'thought', text: '先核对说明中的变更项，再检查文档格式。' },
            { type: 'text', text: '已核对变更清单，等待确认后生成补丁。' },
            { type: 'approval', approvalId, summary: '在当前任务工作区生成 RELEASE.md 补丁' },
          )
        }
        turns.push(turn)
        calls.push(action)
        return route.fulfill({ json: turn })
      }
      case 'approval':
        calls.push(action)
        events.push(
          { type: 'approval-resolved', approvalId, status: 'approved' },
          {
            type: 'tool',
            id: 'edit-draft',
            status: 'completed',
            content: [
              {
                type: 'diff',
                path: 'RELEASE.md',
                oldText: '# Release\nDraft notes\n',
                newText: '# Release\nReviewed notes\n',
              },
            ],
          },
          {
            type: 'tool',
            id: 'check-format',
            title: '检查文档格式',
            kind: 'execute',
            status: 'completed',
            content: [
              { type: 'terminal', terminalId: 'format-log' },
            ],
          },
          {
            type: 'terminal',
            terminalId: 'format-log',
            output: 'markdownlint RELEASE.md\n1 file checked, 0 issues',
            exitCode: 0,
          },
          {
            type: 'elicitation',
            id: formId,
            mode: 'form',
            message: '请选择发布说明的标题和输出格式。',
            schema: {
              type: 'object',
              required: ['title', 'format'],
              properties: {
                privateNote: {
                  type: 'string',
                  title: '内部备注',
                  writeOnly: true,
                  default: 'ignored',
                },
                title: { type: 'string', title: '发布标题', minLength: 2 },
                format: {
                  type: 'string',
                  title: '格式',
                  enum: ['Markdown', 'Plain text'],
                },
              },
            },
          },
        )
        return route.fulfill({ json: null })
      case 'acp-elicitation': {
        calls.push(action)
        events.push({ type: 'elicitation-resolved', id: action.id })
        if (action.id === formId) {
          events.push({
            type: 'elicitation',
            id: linkId,
            mode: 'url',
            message: '请在浏览器的新页面确认发布记录。',
            url: confirmation,
          })
        }
        if (action.id === linkId) {
          events.push({
            type: 'plan',
            entries: [
              { content: '核对现有发布说明', status: 'completed' },
              { content: '验证补丁与格式', status: 'completed' },
            ],
          })
          const turn = turns.at(-1)!
          turn.status = 'succeeded'
          turn.output = { text: '发布说明核对完毕。补丁和格式检查结果已准备好。', stopReason: 'end_turn' }
          turn.eventSummary = [
            ...events.filter(event => [
              'tool',
              'plan',
              'thought',
              'config',
              'commands',
              'terminal',
            ].includes(event.type)),
            { type: 'artifact', id: patchId, name: 'workspace.patch' },
          ]
        }
        return route.fulfill({ json: null })
      }
      case 'acp-config': {
        calls.push(action)
        fast = action.value === true
        const turn = turns.at(-1)!
        turn.eventSummary = [
          ...(turn.eventSummary ?? []).filter(event => event.type !== 'config'),
          config(),
        ]
        return route.fulfill({
          json: config(),
        })
      }
      case 'cancel': {
        calls.push(action)
        const turn = turns.at(-1)!
        turn.status = 'cancelled'
        turn.output = { stopReason: 'cancelled' }
        turn.eventSummary = events
        return route.fulfill({ json: 'cancelled' })
      }
      default:
        return route.continue()
    }
  }))
  return { calls, approvalId, formId, linkId }
}

test.afterEach(async ({ page }) => {
  // 结束拦截前等待正在处理的工作区轮询，避免中断的请求计入下一个用例。
  await page.unrouteAll({ behavior: 'wait' })
})

test('验收 ACP 工作台控件、回执与窄屏结果面板', async ({ page, context }, testInfo) => {
  test.setTimeout(75_000)
  await page.setViewportSize({ width: 1440, height: 1040 })
  await context.addCookies([
    { name: 'PARAGLIDE_LOCALE', value: 'zh-CN', url: testInfo.project.use.baseURL! },
  ])
  await context.route(confirmation, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>发布记录</h1>' }))
  const fixture = await installAcpFixture(page)
  await page.goto('/')
  await page.getByLabel('用户名', { exact: true }).fill(`release-review-${Date.now()}`)
  await page.getByLabel('密码', { exact: true }).fill('Reliable-Passphrase-42')
  await page.getByRole('button', { name: '创建账号', exact: true }).click()
  await page.getByRole('button', { name: '新建任务', exact: true }).click()
  const composer = page.getByRole('textbox', { name: '消息', exact: true })
  await composer.fill('请核对发布说明并生成补丁。')
  await page.getByRole('button', { name: '发送', exact: true }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveAttribute('aria-current', 'true')
  await expect(page.getByText('已核对变更清单，等待确认后生成补丁。')).toBeVisible()
  await expect(page.getByText('验证补丁与格式', { exact: true })).toBeVisible()
  const thought = page.getByText('先核对说明中的变更项，再检查文档格式。')
  await expect(thought).toBeHidden()
  const thoughtToggle = page.getByText('智能体的思考', { exact: true })
  await thoughtToggle.focus()
  await page.keyboard.press('Enter')
  await expect(thought).toBeVisible()
  await expect(page.getByRole('button', { name: '停止任务', exact: true })).toBeEnabled()
  await page.screenshot({
    path: testInfo.outputPath('01-approval.png'),
    animations: 'disabled',
  })
  await page.getByRole('button', { name: '仅允许这次', exact: true }).click()
  await expect(page.getByRole('button', { name: '仅允许这次', exact: true })).toBeHidden()
  expect(fixture.calls).toContainEqual({ type: 'approval', id: fixture.approvalId, decision: 'allow-once' })

  const results = page.getByRole('complementary', { name: '结果面板', exact: true })
  await results.getByText('更新发布说明', { exact: true }).click()
  await results.getByText('检查文档格式', { exact: true }).click()
  await expect(results.getByText('RELEASE.md', { exact: true })).toBeVisible()
  await expect(results.getByText('1 file checked, 0 issues', { exact: false })).toBeVisible()
  await expect(results.getByText('退出代码 0', { exact: true })).toBeVisible()
  await expect(page.getByText('已批准', { exact: true })).toBeVisible()
  const masked = page.getByLabel('内部备注')
  await expect(masked).toHaveAttribute('type', 'password')
  await expect(masked).toHaveAttribute('autocomplete', 'new-password')
  await expect(masked).toHaveValue('')
  const titleField = page.getByRole('textbox', { name: '发布标题', exact: true })
  await titleField.fill('十一月发布说明')
  await page.getByRole('combobox', { name: '格式', exact: true }).selectOption({ label: 'Markdown' })
  await page.screenshot({
    path: testInfo.outputPath('02-form-and-results.png'),
    animations: 'disabled',
  })
  await page.getByRole('button', { name: '提交', exact: true }).click()
  const link = page.getByRole('link', { name: '打开请求页面', exact: true })
  await expect(link).toHaveAttribute('href', confirmation)
  expect(fixture.calls).toContainEqual({
    type: 'acp-elicitation',
    id: fixture.formId,
    response: {
      action: 'accept',
      content: { title: '十一月发布说明', format: 'Markdown' },
    },
  })

  await expect(link).toHaveAttribute('rel', /noopener/)
  await expect(page.getByText(confirmation, { exact: true })).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('03-url-request.png'),
    animations: 'disabled',
  })
  const popup = context.waitForEvent('page')
  await link.click()
  const confirmationPage = await popup
  await expect(confirmationPage.getByRole('heading', { name: '发布记录' })).toBeVisible()
  await confirmationPage.close()
  await expect(page.getByText('发布说明核对完毕。补丁和格式检查结果已准备好。')).toBeVisible()
  expect(fixture.calls).toContainEqual({
    type: 'acp-elicitation',
    id: fixture.linkId,
    response: { action: 'accept' },
  })
  const nativeSettings = page.getByText('ACP 会话配置', { exact: true })
  await expect(page.getByLabel('当前模型', { exact: true })).toBeHidden()
  await nativeSettings.press('Enter')
  await expect(page.getByLabel('当前模型', { exact: true })).toBeDisabled()
  await page.getByRole('checkbox', { name: '快速模式', exact: true }).check()
  await expect(page.getByRole('checkbox', { name: '快速模式', exact: true })).toBeChecked()
  expect(fixture.calls).toContainEqual(expect.objectContaining({ type: 'acp-config', id: 'speed', value: true }))
  await expectWorkbenchWidth(page)

  await results.getByRole('button', { name: '产物', exact: true }).click()
  await results.getByRole('button', { name: '预览', exact: true }).click()
  await expect(results.getByText('文件预览已截断', { exact: true })).toBeVisible()
  await results.getByRole('button', { name: '工具', exact: true }).click()
  const commandMenu = page.getByText('斜杠命令', { exact: true })
  await commandMenu.focus()
  await page.keyboard.press('Enter')
  await page.screenshot({
    path: testInfo.outputPath('04-session-options.png'),
    animations: 'disabled',
  })
  const review = page.getByRole('button', { name: /复核当前发布说明/ })
  await review.focus()
  await page.keyboard.press('Enter')
  await expect(composer).toHaveValue('/review ')
  await expect(composer).toBeFocused()
  await composer.press('Control+Enter')
  await expect(page.getByRole('button', { name: '停止任务', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '停止任务', exact: true }).click()
  await expect(page.getByText('已取消', { exact: true }).first()).toBeVisible()
  expect(fixture.calls.filter(action => action.type === 'cancel')).toHaveLength(1)

  await page.setViewportSize({ width: 390, height: 844 })
  const openResults = page.getByRole('button', { name: '打开结果面板', exact: true })
  await openResults.press('Enter')
  const drawer = page.getByRole('dialog', { name: '结果面板', exact: true })
  await expect(drawer).toBeInViewport()
  await expect(drawer.getByRole('button', { name: '关闭', exact: true })).toBeFocused()
  await drawer.getByText('检查文档格式', { exact: true }).click()
  await expect(drawer.getByText('退出代码 0', { exact: true })).toBeInViewport({ ratio: 1 })
  await expectWorkbenchWidth(page)
  await page.screenshot({
    path: testInfo.outputPath('05-mobile-results.png'),
    animations: 'disabled',
  })
  await page.keyboard.press('Escape')
  await expect(drawer).toBeHidden()
  await expect(openResults).toBeFocused()
  for (const width of [1280, 1920, 2560, 3840]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(results).toBeVisible()
    await expectWorkbenchWidth(page)
  }
  await page.setViewportSize({ width: 1440, height: 1040 })
  await page.getByRole('button', { name: '选择主题', exact: true }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await results.getByText('检查文档格式', { exact: true }).click()
  await expect(results.getByText('退出代码 0', { exact: true })).toBeVisible()
  await page.screenshot({
    path: testInfo.outputPath('06-dark-workspace.png'),
    animations: 'disabled',
  })
})
