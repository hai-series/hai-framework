import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workspaceCursor, workspaceStream } from '#lib/server/workspace-stream.js'
import { view } from '#lib/server/workspace.js'
import { settingsSchema } from '#lib/workspace.js'

vi.mock('#lib/server/workspace.js', () => ({
  view: vi.fn(),
}))

const receipt = 'a'.repeat(64)
const otherReceipt = 'b'.repeat(64)
const scope = { tenantId: 'agent', userId: 'user' }
function snapshot(status: 'running' | 'succeeded', sequence?: number) {
  return {
    task: {
      id: 'task',
      title: '',
      settings: settingsSchema.parse({}),
      archived: false,
      startedAt: 1,
      generation: 0,
      carry: false,
    },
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
            createdAt: 1,
            data: { type: 'text' as const, text: 'Ready' },
          },
        ],
  }
}

describe('workspace event stream', () => {
  beforeEach(() => vi.resetAllMocks())

  it('continues from the received event ID and sends the terminal snapshot', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running', 7)).mockResolvedValueOnce(snapshot('succeeded'))
    const response = await workspaceStream(scope, 'task', workspaceCursor(1, receipt, `${receipt}:6`), new AbortController().signal)
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8')
    const messages = await response.text()
    expect(messages).toContain(`id: ${receipt}:7\nevent: workspace`)
    expect(messages).toContain('"status":"succeeded"')
    expect(view).toHaveBeenNthCalledWith(1, scope, 'task', 6, 0, true)
    expect(view).toHaveBeenNthCalledWith(2, scope, 'task', 7, 0, true)
  })

  it('resets the sequence when the newest turn has a different receipt', async () => {
    vi.mocked(view).mockResolvedValueOnce(snapshot('running')).mockResolvedValueOnce(snapshot('running', 1)).mockResolvedValueOnce(snapshot('succeeded'))
    const response = await workspaceStream(scope, 'task', workspaceCursor(12, otherReceipt, 'invalid'), new AbortController().signal)
    expect(await response.text()).toContain(`id: ${receipt}:1\nevent: workspace`)
    expect(view).toHaveBeenNthCalledWith(1, scope, 'task', 12, 0, true)
    expect(view).toHaveBeenNthCalledWith(2, scope, 'task', 0, 0, true)
  })
})
