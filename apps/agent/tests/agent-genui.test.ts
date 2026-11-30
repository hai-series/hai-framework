import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { chartInputSchema } from '#lib/genui.js'
import { findTask, initWorkspace, insertTask, owner, reserveTurn, turnById, writeTurn } from '#lib/server/data.js'
import { invokeChart, openChartTurn } from '#lib/server/genui.js'
import { action, view } from '#lib/server/workspace.js'
import { sendSchema, settingsSchema } from '#lib/workspace.js'

const { scoped } = vi.hoisted(() => ({
  scoped: vi.fn(),
}))
vi.mock('@h-ai/ai', async (load) => {
  const source = await load<typeof import('@h-ai/ai')>()
  return {
    ...source,
    ai: {
      acp: { scoped },
    },
  }
})

const scope = { tenantId: 'agent', userId: 'alice' }
const user = owner(scope)
const chartId = 'execution-1:chart'
const activity = {
  type: 'ACTIVITY_SNAPSHOT',
  messageId: chartId,
  activityType: 'a2ui-surface',
  replace: true,
  content: {
    a2ui_operations: [
      {
        version: '1.0',
        createSurface: {
          surfaceId: chartId,
          catalogId: 'https://framework.hai-infra.com/catalogs/a2ui/1.0/hai-chart.json',
          components: [
            {
              component: 'Chart',
              id: 'root',
              title: 'Trend',
              unit: 'number',
              illustrative: true,
              data: { '@path': '/series' },
            },
          ],
          dataModel: {
            series: [
              { label: 'Mon', value: 8 },
              { label: 'Tue', value: 12 },
            ],
          },
        },
      },
    ],
  },
}

beforeEach(async () => {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  expect((await initWorkspace()).success).toBe(true)
})

afterEach(async () => {
  scoped.mockReset()
  vi.restoreAllMocks()
  await reldb.close()
})

async function runningTurn() {
  const task = await insertTask(user, randomUUID(), settingsSchema.parse({
    agentId: 'fixture',
    mode: 'task',
    tools: ['render_chart'],
  }))
  const { turn } = await reserveTurn(user, sendSchema.parse({
    type: 'send',
    task: task.id,
    turn: randomUUID(),
    text: 'Show a trend.',
  }))
  await writeTurn(user, turn, { status: 'running', receipt: 'execution-1' })
  return { task, turn }
}

it('归档超过五页的正文时保留图表位置和完整文字，从历史重开无需 Runner', async () => {
  const { task, turn } = await runningTurn()
  const rows = [
    {
      sequence: 1,
      data: { type: 'text', text: 'Before.' },
    },
    ...Array.from({ length: 500 }, (_, index) => ({
      sequence: index + 2,
      data: { type: 'thought', text: 'Working' },
    })),
    {
      sequence: 502,
      data: { type: 'tool-display', tool: 'render_chart', content: activity },
    },
    {
      sequence: 503,
      data: { type: 'text', text: 'After.' },
    },
  ]
  const events = vi.fn(async (_receipt: string, cursor: number, limit: number) => core.ok(rows
    .filter(row => row.sequence > cursor)
    .slice(0, limit)
    .map(row => ({ ...row, createdAt: 1 }))))
  scoped.mockReturnValue({
    tasks: {
      get: async () => core.ok({
        status: 'succeeded',
        output: { text: 'After.' },
      }),
      events,
    },
  })
  const result = await view(scope, task.id)
  expect(result.turns?.at(-1)).toMatchObject({
    id: turn.id,
    status: 'succeeded',
    output: { text: 'Before.\n\nAfter.' },
    responseMessages: [
      { id: 'execution-1:text:1', role: 'assistant', content: 'Before.' },
      {
        id: chartId,
        role: 'activity',
        activityType: 'a2ui-surface',
        content: activity.content,
      },
      { id: 'execution-1:text:503', role: 'assistant', content: 'After.' },
    ],
  })
  expect(events).toHaveBeenCalledTimes(6)
  scoped.mockReset()
  expect((await view(scope, task.id)).turns?.at(-1)).toEqual(result.turns?.at(-1))
  expect(scoped).not.toHaveBeenCalled()
})

it('事件分页短暂失败时保留待结算轮次，不用空正文覆盖历史', async () => {
  const { task, turn } = await runningTurn()
  scoped.mockReturnValue({
    tasks: {
      get: async () => core.ok({
        status: 'succeeded',
        output: { text: 'After.' },
      }),
      events: async () => core.err({ code: 'fixture:offline', message: 'Unavailable', httpStatus: 503 }),
    },
  })
  await expect(view(scope, task.id)).rejects.toMatchObject({ status: 503 })
  expect((await turnById(user, turn.id)).status).toBe('running')
})

it('结构化回复保留 ACP 校验后的最终正文和 JSON', async () => {
  const { task } = await runningTurn()
  const output = {
    text: '{"count":3}',
    json: { count: 3 },
  }
  scoped.mockReturnValue({
    tasks: {
      get: async () => core.ok({ status: 'succeeded', output }),
      events: async () => core.ok([
        {
          sequence: 1,
          createdAt: 1,
          data: { type: 'text', text: 'Earlier agent message.' },
        },
        {
          sequence: 2,
          createdAt: 1,
          data: { type: 'text', text: output.text },
        },
      ]),
    },
  })
  const result = (await view(scope, task.id)).turns?.at(-1)
  expect(result?.output).toMatchObject(output)
  expect(result?.responseMessages).toBeUndefined()
})

it('同一调用并发重试只投递一次，其他主体、旧轮次和已取消请求均被拒绝', async () => {
  vi.spyOn(core.config, 'get').mockReturnValue({
    toolUrl: 'http://127.0.0.1:31801/mcp',
    workbench: {
      selection: {
        tools: ['render_chart'],
      },
    },
  })
  const controller = new AbortController()
  const publish = vi.fn(async () => {})
  const descriptor = {
    scope,
    sessionId: 'display-test',
    executionId: 'run-1',
    toolIds: ['render_chart'],
    signal: controller.signal,
    publish,
  }
  const current = openChartTurn(descriptor)!
  const context = { scope, sessionId: descriptor.sessionId }
  const request = {
    name: 'render_chart',
    idempotencyKey: 'mcp-request-1',
    input: {
      turnRef: /arguments only: ([\w-]{22})/u.exec(current.prompt)![1],
      title: 'Dispatch volume',
      unit: '件',
      points: [
        { label: 'Monday', value: 20 },
        { label: 'Tuesday', value: 30 },
      ],
      illustrative: true,
    },
  }
  const authorize = vi.fn(async () => true)
  try {
    expect((await invokeChart(request, {
      ...context,
      scope: { ...scope, userId: 'bob' },
    }, authorize)).success).toBe(false)
    expect(publish).not.toHaveBeenCalled()
    expect(await Promise.all([
      invokeChart(request, context, authorize),
      invokeChart(request, context, authorize),
    ]))
      .toEqual([
        { success: true, data: 'Chart displayed in the current reply.' },
        { success: true, data: 'Chart displayed in the current reply.' },
      ])
    expect(publish).toHaveBeenCalledOnce()
    expect(current.redact?.(request.input.turnRef)).not.toBe(request.input.turnRef)
    expect((await invokeChart({ ...request, idempotencyKey: 'different-request' }, context, authorize)).success).toBe(false)
    controller.abort()
    expect((await invokeChart(request, context, authorize)).success).toBe(false)
  }
  finally {
    current.close()
  }
  const next = openChartTurn({ ...descriptor, executionId: 'run-2', signal: new AbortController().signal })!
  try {
    expect((await invokeChart(request, context, authorize)).success).toBe(false)
    expect(publish).toHaveBeenCalledOnce()
  }
  finally {
    next.close()
  }
})

it('拒绝非数值、重复标签和模型指定的额外展示参数', () => {
  const valid = {
    turnRef: 'A'.repeat(22),
    title: 'Daily balances',
    points: [
      { label: 'Monday', value: -2 },
      { label: 'Tuesday', value: 3 },
    ],
    illustrative: true,
  }
  expect(chartInputSchema.safeParse(valid).success).toBe(true)
  expect(chartInputSchema.safeParse({
    ...valid,
    points: [
      { label: 'Monday', value: Infinity },
      { label: 'Tuesday', value: 3 },
    ],
  }).success).toBe(false)
  expect(chartInputSchema.safeParse({
    ...valid,
    points: [
      { label: 'Monday', value: 1 },
      { label: 'Monday ', value: 2 },
    ],
  }).success).toBe(false)
  expect(chartInputSchema.safeParse({ ...valid, html: '<script>0</script>' }).success).toBe(false)
})

it('保存图表设置时在写事务外完成目录鉴权，写入仍核对任务归属', async () => {
  const task = await insertTask(user, randomUUID(), settingsSchema.parse({ agentId: 'fixture' }))
  const plan = vi.fn(async () => {
    await expect(findTask(user, task.id)).resolves.toMatchObject({ id: task.id })
    return core.ok({ resolvedMode: 'task' })
  })
  scoped.mockReturnValue({ plan })
  const settings = {
    ...task.settings,
    mode: 'task' as const,
    tools: ['render_chart'],
  }
  await expect(action({ ...scope, userId: 'bob' }, {
    type: 'settings',
    id: task.id,
    settings,
    carry: true,
  }))
    .rejects
    .toMatchObject({ status: 404 })
  expect(plan).not.toHaveBeenCalled()
  await expect(action(scope, {
    type: 'settings',
    id: task.id,
    settings,
    carry: true,
  })).resolves.toMatchObject({ settings })
  expect(plan).toHaveBeenCalledOnce()
})
