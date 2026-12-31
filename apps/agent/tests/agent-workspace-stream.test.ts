import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readResponseFragments } from '#lib/server/response-replay.js'
import { workspaceCursor, workspaceStream } from '#lib/server/workspace-stream.js'
import { view } from '#lib/server/workspace.js'
import { settingsSchema, workspaceEventSchema } from '#lib/workspace.js'

vi.mock('#lib/server/response-replay.js', () => ({
  readResponseFragments: vi.fn(),
}))

vi.mock('#lib/server/workspace.js', () => ({
  view: vi.fn(),
}))

it.each(['approval', 'elicitation'])('%s 事件使用 UTC 截止时间，拒绝毫秒数', (type) => {
  const deadline = '1970-01-01T00:00:00.000Z'
  expect(workspaceEventSchema.parse({ type, deadline }).deadline).toBe(deadline)
  expect(workspaceEventSchema.safeParse({ type, deadline: 0 }).success).toBe(false)
})

const receipt = 'a'.repeat(64)
const otherReceipt = 'b'.repeat(64)
const generation = '6e000000-0000-4000-8000-000000000001'
const scope = { tenantId: 'agent', userId: 'user' }
function snapshot(status: 'running' | 'succeeded', sequence?: number) {
  return {
    executionToken: undefined,
    cursorExpired: undefined,
    task: {
      id: 'task',
      title: '',
      settings: settingsSchema.parse({}),
      archived: false,
      startedAt: 1,
      generation: 0,
      carry: false,
    },
    generation: status === 'running'
      ? generation
      : undefined,
    turns: [
      {
        id: 'turn',
        task: 'task',
        text: 'Run',
        status,
        receipt,
        startedAt: 1,
      },
    ],
    events: sequence === undefined
      ? []
      : [
          {
            sequence,
            createdAt: new Date(1).toISOString(),
            data: { type: 'text' as const, text: 'Ready' },
          },
        ],
  }
}

describe('workspace event stream', () => {
  beforeEach(() => vi.resetAllMocks())

  it('进入处理前已取消的请求不占用订阅，最后一个读者关闭后重新加载快照', async () => {
    const open = (signal: AbortSignal) => workspaceStream(scope, 'cancelled', { sequence: 0, fragment: 0 }, signal)
    vi.mocked(view).mockResolvedValue(snapshot('succeeded'))
    await expect(open(AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
    expect(view).not.toHaveBeenCalled()
    const responses = await Promise.all([
      open(new AbortController().signal),
      open(new AbortController().signal),
    ])
    await Promise.all(responses.map(response => response.text()))
    expect(view).toHaveBeenCalledOnce()
    const fresh = await open(new AbortController().signal)
    await fresh.text()
    expect(view).toHaveBeenCalledTimes(2)
  })

  it('continues from the received event ID and sends the terminal snapshot', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running', 7)).mockResolvedValueOnce(snapshot('succeeded'))
    const response = await workspaceStream(scope, 'task', workspaceCursor(`${receipt}:${generation}:1:0`, `${receipt}:${generation}:6:0`), new AbortController().signal)
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    const messages = await response.text()
    expect(messages).toContain(`id: ${receipt}:${generation}:7:0\nevent: workspace`)
    expect(messages).toContain('"status":"succeeded"')
    expect(view).toHaveBeenNthCalledWith(1, scope, 'task', 6, 0, true)
    expect(view).toHaveBeenNthCalledWith(2, scope, 'task', 7, 0, true)
  })

  it('同一回执重新执行后从首条重读并重置片段', async () => {
    const executionToken = 'c'.repeat(32)
    vi.mocked(view).mockResolvedValueOnce({
      ...snapshot('running'),
      executionToken,
    }).mockResolvedValueOnce({
      ...snapshot('running', 1),
      executionToken,
    }).mockResolvedValueOnce(snapshot('succeeded')).mockResolvedValueOnce(snapshot('succeeded'))
    const response = await workspaceStream(scope, 'task', workspaceCursor(undefined, `${receipt}:${generation}:${'d'.repeat(32)}:8:5`), new AbortController().signal)
    expect(await response.text()).toContain(`id: ${receipt}:${generation}:${executionToken}:1:0`)
    expect(view).toHaveBeenNthCalledWith(2, scope, 'task', 0, 0, true)
  })

  it('resets the sequence when the newest turn has a different receipt', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running')).mockResolvedValueOnce(snapshot('running', 1)).mockResolvedValueOnce(snapshot('succeeded'))
    const response = await workspaceStream(scope, 'task', workspaceCursor(`${otherReceipt}:-:12:0`, 'invalid'), new AbortController().signal)
    expect(await response.text()).toContain(`id: ${receipt}:${generation}:1:0\nevent: workspace`)
    expect(view).toHaveBeenNthCalledWith(1, scope, 'task', 12, 0, true)
    expect(view).toHaveBeenNthCalledWith(2, scope, 'task', 0, 0, true)
  })
  it('从同一执行代次的 Redis 片段游标续读且不重复发送任务快照', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running')).mockResolvedValueOnce(snapshot('succeeded'))
    vi.mocked(readResponseFragments).mockResolvedValueOnce([
      { sequence: 4, text: 'Next' },
    ])
    const response = await workspaceStream(scope, 'task', workspaceCursor(undefined, `${receipt}:${generation}:2:3`), new AbortController().signal)
    const messages = await response.text()
    expect(messages).toContain(`id: ${receipt}:${generation}:2:4\nevent: fragments`)
    expect(messages).toContain('"text":"Next"')
    expect(readResponseFragments).toHaveBeenNthCalledWith(1, receipt, generation, 3)
    expect(messages.match(/event: workspace/gu)).toHaveLength(2)
  })

  it('游标过期时发送一次重置，随后仍返回已归档终态', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running')).mockResolvedValueOnce(snapshot('succeeded'))
    vi.mocked(readResponseFragments).mockResolvedValue(null)
    const response = await workspaceStream(scope, 'task', workspaceCursor(undefined, `${receipt}:${generation}:3:2`), new AbortController().signal)
    const messages = await response.text()
    expect(messages).toContain(`id: ${receipt}:${generation}:3:0\nevent: fragments`)
    expect(messages).toContain('"reset":true')
    expect(messages).toContain('"status":"succeeded"')
    expect(readResponseFragments).toHaveBeenCalledOnce()
  })
})
