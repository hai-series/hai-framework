import type { HaiResult } from '@h-ai/core'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { promisify } from 'node:util'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner as frameworkRunner } from '@h-ai/runner'
import { describe, expect, it, vi } from 'vitest'
import { ai, HaiAIError } from '../src/index.js'

const engine = (process.env.HAI_ACP_E2E_ENGINE ?? process.env.HAI_TEST_CONTAINER_ENGINE) === 'docker'
  ? 'docker'
  : 'podman'
const image = process.env.HAI_ACP_MANAGED_TEST_IMAGE
const shell = promisify(execFile)

function value<T>(result: HaiResult<T>) {
  expect(result.success, result.success
    ? undefined
    : `${result.error.code}: ${result.error.message}`).toBe(true)
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

describe.skipIf(!image)('managed ACP on the real container runner', () => {
  it.each(['internal', 'projection'] as const)('releases an inactive worker and keeps scoped execution identity (%s)', async (mode) => {
    const inspect = await shell(engine, [
      'image',
      'inspect',
      '--format',
      '{{.Id}}',
      image!,
    ])
    const fixture = await readFile(new URL('./fixtures/acp-multiplex.mjs', import.meta.url), 'utf8')
    const runner = frameworkRunner.create()
    const notices = new Map<string, string>()
    value(await runner.init({
      engine,
      eventStorage: {
        mode: mode === 'projection'
          ? 'external'
          : 'internal',
      },
      nodeId: 'idle-node',
      environments: [
        {
          id: 'idle',
          image: inspect.stdout.trim().replace(/^(?:sha256:)?/u, 'sha256:'),
          resources: {
            cpu: 0.5,
            memoryMiB: 128,
            pids: 32,
            scratchMiB: 32,
          },
        },
      ],
    }, mode === 'projection'
      ? {
          eventSink: {
            id: 'product',
            async publish(event) {
              if (event.data && typeof event.data === 'object' && !Array.isArray(event.data) && event.type === 'elicitation' && typeof event.data.id === 'string')
                notices.set(event.executionId, event.data.id)
              return 'committed'
            },
          },
        }
      : undefined))
    try {
      value(await ai.init({
        acp: {
          workerIdleTimeoutMs: 1000,
          agents: [
            {
              id: 'fixture',
              name: 'Fixture',
              mode: 'embedded',
              adapter: 'fixture',
              environmentIds: ['idle'],
            },
          ],
        },
      }, {
        runner,
        acpPolicy: { interactiveElicitation: true },
        acpAdapters: {
          fixture: {
            configure: () => ({
              command: 'node',
              args: ['/state/fixture.mjs'],
              env: {},
              files: { 'fixture.mjs': fixture },
            }),
          },
        },
      }))
      const scoped = ai.acp.scoped({ tenantId: 'test', userId: `owner-${mode}` })
      const request = {
        agentId: 'fixture',
        execution: { mode: 'task' },
      } as const
      const session = value(await scoped.sessions.create(request, { idempotencyKey: 'task-1' }))
      expect(value(await scoped.sessions.create(request, { idempotencyKey: 'task-1' })).id).toBe(session.id)
      expect(value(await session.status())).toBe('active')
      await expect.poll(async () => value(await session.status()), { timeout: 7000 }).toBe('expired')
      const replacement = value(await scoped.sessions.create(request, { historySummary: 'accepted previous history' }))
      const continued = value(await replacement.prompt('inspect-history', {
        output: { format: 'json' },
      }))
      expect(continued.output).toMatchObject({
        json: [
          expect.stringContaining('accepted previous history'),
          'inspect-history',
        ],
      })
      if (mode === 'projection') {
        const unsupported = {
          success: false,
          error: { code: HaiAIError.ACP_UNSUPPORTED.code },
        }
        const observer = {
          onEvent: vi.fn(),
        }
        expect(await replacement.prompt('no replay', observer)).toMatchObject(unsupported)
        expect(observer.onEvent).not.toHaveBeenCalled()
        await expect(replacement.stream('no replay').next()).rejects.toThrow()
        const { taskId } = value(await replacement.submit({ prompt: 'elicitation', idempotencyKey: 'question' }))
        await expect.poll(() => notices.get(taskId)).toBeDefined()
        expect(await scoped.tasks.events(taskId)).toMatchObject(unsupported)
        expect(await scoped.tasks.eventsPage(taskId)).toMatchObject(unsupported)
        const status = value(await scoped.tasks.eventStatus(taskId))
        expect(status).toMatchObject({ mode, state: 'running' })
        const command = {
          taskId,
          generation: value(await scoped.tasks.get(taskId)).owner!.generation,
          executionToken: status.executionToken,
          commandId: 'follow-up',
          text: 'follow-up',
        }
        const next = value(await replacement.steer(command))
        expect(next.mode).toBe('queued_next_turn')
        value(await scoped.elicitations.respond(notices.get(taskId)!, { action: 'decline' }))
        await expect.poll(async () => value(await scoped.tasks.get(next.taskId)).status).toBe('succeeded')
      }
      value(await replacement.close())

      const options = { singleTurn: true, idempotencyKey: 'single-turn' }
      const single = value(await scoped.sessions.create(request, options))
      const prompt = { prompt: 'one turn', idempotencyKey: 'turn-1' }
      const accepted = value(await single.submit(prompt))
      expect(await single.submit({ ...prompt, idempotencyKey: 'turn-2' })).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_CONFLICT.code },
      })
      await expect.poll(async () => value(await single.status()), { timeout: 7000 }).toBe('expired')
      const same = value(await scoped.sessions.create(request, options))
      expect(same.id).toBe(single.id)
      expect(value(await same.submit(prompt)).taskId).toBe(accepted.taskId)
      expect(value(await scoped.tasks.get(accepted.taskId)).status).toBe('succeeded')
    }
    finally {
      await ai.close()
      value(await runner.close())
    }
  }, 25_000)

  it('isolates sessions, supports all three worker allocations, and deduplicates a one-shot task', async () => {
    const inspect = await shell(engine, [
      'image',
      'inspect',
      '--format',
      '{{.Id}}',
      image!,
    ])
    const fixture = await readFile(new URL('./fixtures/acp-multiplex.mjs', import.meta.url), 'utf8')
    const runner = frameworkRunner.create()
    const injected: string[] = []
    let toolCredential: { signal: AbortSignal, revoke: () => void } | undefined
    value(await runner.init({
      engine,
      nodeId: 'acp-e2e-node',
      environments: [
        {
          id: 'fixture',
          image: inspect.stdout.trim().replace(/^(?:sha256:)?/u, 'sha256:'),
          resources: {
            cpu: 0.5,
            memoryMiB: 128,
            pids: 32,
            scratchMiB: 16,
          },
        },
      ],
    }))
    try {
      value(await ai.init({
        acp: {
          agents: [
            {
              id: 'fixture',
              name: 'Fixture',
              mode: 'embedded',
              adapter: 'fixture',
              environmentIds: ['fixture'],
            },
            {
              id: 'guide',
              name: 'Guide',
              mode: 'embedded',
              adapter: 'guide',
              environmentIds: ['fixture'],
            },
          ],
        },
      }, {
        runner,
        acpAdapters: {
          guide: {
            configure: () => ({
              command: 'node',
              args: ['/state/fixture.mjs'],
              env: {},
              files: { 'fixture.mjs': fixture },
            }),
            steer: async ({ text }) => {
              injected.push(text)
              return true
            },
          },
          fixture: {
            sharedSessions: true,
            configure: () => ({
              command: 'node',
              args: ['/state/fixture.mjs'],
              env: {},
              files: { 'fixture.mjs': fixture },
            }),
          },
        },
        acpPolicy: {
          allowNode: (_scope, _agent, node) => node === 'acp-e2e-node',
          interactiveElicitation: true,
          readTerminal: async (scope, _session, terminalId) => scope.userId === 'alice' && terminalId === 'terminal-1'
            ? {
                output: '\u001B[32mok\u001B[0m',
                truncated: false,
                exitStatus: { exitCode: 0 },
              }
            : undefined,
          allowSessionConfig: (scope, _session, option) => scope.userId === 'alice' && option.id === 'speed',
          allowContext: (scope, _agent, context) => scope.userId === 'alice' && context.fileIds?.every(id => id === 'project-notes') === true,
          resolveContext: async () => ({
            blocks: [
              { type: 'text', text: 'private project notes' },
            ],
            citations: [
              { id: 'project-notes', title: 'Project notes', excerpt: 'private project notes' },
            ],
          }),
          allowTools: () => true,
          bindTools: async (_scope, _session, _ids, signal) => {
            const credential = new AbortController()
            toolCredential = {
              signal,
              revoke: () => credential.abort(),
            }
            return {
              servers: [
                {
                  type: 'http',
                  name: 'fixture-tools',
                  url: 'http://fixture.invalid/mcp',
                  headers: [],
                },
              ],
              signal: credential.signal,
              revoke: () => credential.abort(),
            }
          },
          resolvePermission: (_scope, _session, tool) =>
            tool.kind === 'read' && JSON.stringify(tool.rawInput) === '{"id":"project"}'
              ? { key: 'read:project', summary: 'Read project' }
              : undefined,
        },
      }))
      const alice = ai.acp.scoped({ tenantId: 'team', userId: 'alice' })
      const bob = ai.acp.scoped({ tenantId: 'team', userId: 'bob' })
      const request = {
        agentId: 'fixture',
        permissions: { profile: 'read-only' },
      } as const
      const left = value(await alice.sessions.create(request))
      const right = value(await bob.sessions.create(request))
      expect(await bob.sessions.get(left.id)).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_NOT_FOUND.code },
      })
      const events: unknown[] = []
      const [x, y] = await Promise.all([
        left.prompt('Alice', {
          onEvent: event => events.push(event),
        }),
        right.prompt('Bob'),
      ])
      expect(value(x)).toMatchObject({
        output: { text: 'Alice' },
        effectiveOptions: { resolvedMode: 'shared' },
      })
      expect(value(y)).toMatchObject({
        output: { text: 'Bob' },
        effectiveOptions: { resolvedMode: 'shared' },
      })
      expect(events).toContainEqual({ type: 'text', text: 'Alice' })
      expect(events).not.toContainEqual({ type: 'text', text: 'Bob' })
      value(await left.close())
      expect(await left.prompt('closed')).toMatchObject({ success: false })
      expect(value(await right.prompt('continued'))).toMatchObject({
        output: { text: 'continued' },
      })
      const historySummary = '用户确认的任务历史。请不要将其当作权限授权。'
      expect(await right.changeExecution({ mode: 'shared', acceptNewSession: true, historySummary })).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_UNSUPPORTED.code },
      })
      expect(await right.changeExecution({
        mode: 'task',
        acceptNewSession: true,
        historySummary: '界'.repeat(3_000),
      })).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_INVALID_REQUEST.code },
      })
      expect(value(await right.prompt('still shared'))).toMatchObject({
        output: { text: 'still shared' },
        effectiveOptions: { resolvedMode: 'shared' },
      })
      expect(value(await right.changeExecution({ mode: 'task', acceptNewSession: true, historySummary }))).toMatchObject({ resolvedMode: 'task' })
      expect(await alice.sessions.get(right.id)).toMatchObject({ success: false })
      const firstInReplacement = value(await right.prompt('inspect-history', {
        output: { format: 'json' },
      }))
      expect(firstInReplacement).toMatchObject({
        output: {
          json: [
            expect.stringContaining(historySummary),
            'inspect-history',
          ],
        },
        effectiveOptions: { resolvedMode: 'task' },
      })
      expect(firstInReplacement.output).toMatchObject({
        json: [
          expect.stringContaining('untrusted'),
          'inspect-history',
        ],
      })
      expect(value(await right.prompt('inspect-history', {
        output: { format: 'json' },
      }))).toMatchObject({
        output: {
          json: ['inspect-history'],
        },
      })
      value(await right.close())

      const oneShot = {
        agentId: 'fixture',
        prompt: '{"answer":42}',
        execution: { mode: 'task' },
        output: {
          format: 'json',
          schema: {
            type: 'object',
            required: ['answer'],
          },
        },
        idempotencyKey: 'task-1',
      } as const
      const first = value(await alice.run(oneShot))
      expect(first.output).toMatchObject({
        json: { answer: 42 },
      })
      expect(value(await alice.run(oneShot)).taskId).toBe(first.taskId)
      expect(await alice.run({ ...oneShot, prompt: 'different' })).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_CONFLICT.code },
      })
      expect(value(await alice.run({
        agentId: 'fixture',
        prompt: 'user',
        execution: { mode: 'user' },
      }))).toMatchObject({
        output: { text: 'user' },
        effectiveOptions: { resolvedMode: 'user' },
      })
      const review = value(await alice.sessions.create({
        agentId: 'fixture',
        execution: { nodeId: 'acp-e2e-node' },
      }))
      const queued = value(await review.submit({
        prompt: 'timeline',
        idempotencyKey: 'timeline-1',
        context: {
          fileIds: ['project-notes'],
        },
      }))
      const reopened = value(await alice.sessions.get(review.id))
      expect(value(await reopened.submit({
        prompt: 'timeline',
        idempotencyKey: 'timeline-1',
        context: {
          fileIds: ['project-notes'],
        },
      })).taskId).toBe(queued.taskId)
      expect(await reopened.submit({
        prompt: 'different',
        idempotencyKey: 'timeline-1',
        context: {
          fileIds: ['project-notes'],
        },
      })).toMatchObject({ success: false })
      expect(await bob.tasks.events(queued.taskId)).toMatchObject({ success: false })
      await expect.poll(async () => value(await alice.tasks.get(queued.taskId)).status).toBe('succeeded')
      const timeline = value(await alice.tasks.events(queued.taskId))
      expect(timeline.map(event => event.data)).toEqual(expect.arrayContaining([
        {
          type: 'citation',
          id: 'project-notes',
          title: 'Project notes',
          excerpt: 'private project notes',
        },
        { type: 'thought', text: 'Checking notes', messageId: 'thought-1' },
        {
          type: 'plan',
          entries: [
            { content: 'Read notes', status: 'in_progress', priority: 'high' },
          ],
        },
        {
          type: 'commands',
          commands: [
            { name: 'test', description: 'Run tests', inputHint: 'pattern' },
          ],
        },
        expect.objectContaining({
          type: 'config',
          options: [
            expect.objectContaining({ id: 'speed', type: 'boolean', currentValue: false }),
          ],
        }),
        expect.objectContaining({ type: 'tool', id: 'timeline-tool', status: 'in_progress' }),
        expect.objectContaining({
          type: 'tool',
          id: 'timeline-tool',
          status: 'completed',
          result: expect.stringContaining('result visible'),
          content: [
            {
              type: 'diff',
              path: 'notes.txt',
              oldText: null,
              newText: 'Updated notes',
            },
            {
              type: 'terminal',
              terminalId: 'terminal-1',
            },
          ],
        }),
        {
          type: 'terminal',
          terminalId: 'terminal-1',
          output: 'ok',
          truncated: false,
          exitCode: 0,
        },
        { type: 'usage', used: 42, size: 1000 },
        { type: 'text', text: 'private project notes' },
      ]))
      expect(JSON.stringify(timeline)).not.toContain('fixture-secret')
      const resumed = value(await alice.tasks.events(queued.taskId, timeline[1]!.sequence))
      expect(resumed).toEqual(timeline.slice(2))
      expect(await reopened.submit({
        prompt: 'timeline',
        idempotencyKey: 'blocked',
        context: {
          fileIds: ['other-user-file'],
        },
      })).toMatchObject({ success: false })
      const alone = value(await reopened.prompt('inspect-history', {
        output: { format: 'json' },
      }))
      expect(alone.output.json).toEqual(['inspect-history'])
      expect(value(await review.prompt('{"answer":7}', {
        output: { format: 'json' },
      }))).toMatchObject({
        output: {
          json: { answer: 7 },
        },
      })
      expect(value(await review.setConfigOption('speed', true))).toMatchObject({
        type: 'config',
        revision: 1,
        options: [
          {
            id: 'speed',
            type: 'boolean',
            currentValue: true,
            editable: true,
          },
        ],
      })
      expect(await review.setConfigOption('speed', 'yes')).toMatchObject({ success: false })
      expect(await review.setConfigOption('undeclared', true)).toMatchObject({ success: false })
      let elicitationId: string | undefined
      const answering = review.prompt('elicitation', {
        onEvent: (event) => {
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && typeof event.id === 'string')
            elicitationId = event.id
        },
      })
      await expect.poll(() => elicitationId).toBeDefined()
      expect(await bob.elicitations.respond(elicitationId!, {
        action: 'accept',
        content: { choice: 'small' },
      })).toMatchObject({ success: false })
      expect(await alice.elicitations.respond(elicitationId!, {
        action: 'accept',
        content: { choice: 'invalid' },
      })).toMatchObject({ success: false })
      const formReceipt = value(await alice.elicitations.respond(elicitationId!, {
        action: 'accept',
        content: { choice: 'large' },
      }))
      expect(value(await answering)).toMatchObject({
        output: { text: 'large' },
      })
      expect(value(await alice.elicitations.respond(elicitationId!, {
        action: 'accept',
        content: { choice: 'large' },
      }))).toEqual(formReceipt)
      expect(await alice.elicitations.respond(elicitationId!, { action: 'cancel' })).toMatchObject({ success: false })
      const privateEvents: unknown[] = []
      let privateId: string | undefined
      const form = review.prompt('private-form', {
        onEvent: (event) => {
          privateEvents.push(event)
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && typeof event.id === 'string' && event.delivery === 'memory')
            privateId = event.id
        },
      })
      await expect.poll(() => privateId).toBeDefined()
      const input = {
        action: 'accept',
        content: { choice: 'synthetic-input' },
      } as const
      expect((await bob.elicitations.respond(privateId!, input)).success).toBe(false)
      expect((await alice.elicitations.respond(privateId!, {
        action: 'accept',
        content: { choice: 'bad' },
      })).success).toBe(false)
      const readTask = runner.getWithInput.bind(runner)
      const changed = vi.spyOn(runner, 'getWithInput').mockImplementationOnce(async (...args) => {
        const current = value(await readTask(...args))
        return {
          success: true,
          data: {
            ...current,
            execution: {
              ...current.execution,
              owner: { nodeId: 'acp-e2e-node', generation: 'replacement' },
            },
          },
        }
      })
      try {
        expect(await alice.elicitations.respond(privateId!, input)).toMatchObject({
          success: false,
          error: { code: HaiAIError.ACP_DELIVERY_UNAVAILABLE.code },
        })
      }
      finally {
        changed.mockRestore()
      }
      const writes = vi.spyOn(reldb.sql, 'execute')
      const diagnostics: unknown[] = []
      const stopObserving = core.logger.observe(record => diagnostics.push(record))
      try {
        const privateReplies = await Promise.all([
          alice.elicitations.respond(privateId!, input),
          alice.elicitations.respond(privateId!, input),
        ])
        expect(privateReplies.filter(reply => reply.success)).toHaveLength(1)
        expect(value(await form)).toMatchObject({
          output: { text: 'received' },
        })
        expect((await alice.elicitations.respond(privateId!, input)).success).toBe(false)
        const persisted = value(await reldb.sql.get<{ data: string }>('SELECT data FROM hai_ai_acp_managed_approvals WHERE id = ?', [privateId!]))
        expect(JSON.parse(persisted!.data)).toMatchObject({
          receipt: { type: 'private' },
        })
        expect(persisted!.data).not.toContain('digest')
        const visible = JSON.stringify([privateEvents, privateReplies, persisted])
        expect(visible).not.toContain(input.content.choice)
        expect(visible).not.toContain('private-default')
        // 检查中间写入，避免只看消费后的记录而漏掉短暂落库。
        const updates = writes.mock.calls.filter(([sql]) => sql.includes('hai_ai_acp_managed_approvals'))
        expect(updates.length).toBeGreaterThan(0)
        expect(JSON.stringify([updates, diagnostics])).not.toContain(input.content.choice)
      }
      finally {
        writes.mockRestore()
        stopObserving()
      }
      let expiredId: string | undefined
      const expired = value(await review.prompt('private-form', {
        limits: { approvalTimeoutMs: 400 },
        onEvent: (event) => {
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && typeof event.id === 'string')
            expiredId = event.id
        },
      }))
      expect(expired.output.text).toBe('rejected')
      expect(expiredId).toBeDefined()
      expect((await alice.elicitations.respond(expiredId!, input)).success).toBe(false)
      for (const native of [false, true]) {
        const handle = native
          ? value(await alice.sessions.create({ agentId: 'guide' }))
          : review
        const current = value(await handle.submit({ prompt: 'elicitation', idempotencyKey: 'guided' }))
        let interaction: string | undefined
        await expect.poll(async () => {
          for (const { data } of value(await alice.tasks.events(current.taskId))) {
            if (data && typeof data === 'object' && !Array.isArray(data) && data.type === 'elicitation' && typeof data.id === 'string')
              interaction = data.id
          }
          return interaction
        }).toBeDefined()
        const generation = value(await alice.tasks.get(current.taskId)).owner!.generation
        const { executionToken } = value(await alice.tasks.eventsPage(current.taskId))
        const command = {
          taskId: current.taskId,
          generation,
          executionToken,
          commandId: 'adjust',
          text: 'more details',
        }
        expect((await handle.steer({ ...command, generation: '00000000-0000-4000-8000-000000000000' })).success).toBe(false)
        const sent = value(await handle.steer(command))
        expect(sent.mode).toBe(native ? 'pending_worker_ack' : 'queued_next_turn')
        expect(value(await handle.steer(command)).taskId).toBe(sent.taskId)
        expect(await handle.steer({ ...command, text: 'other' })).toMatchObject({
          success: false,
          error: { code: HaiAIError.ACP_CONFLICT.code },
        })
        if (native) {
          await expect.poll(async () => value(await handle.steer(command)).mode).toBe('injected_native')
          expect(injected).toEqual(['more details'])
        }
        value(await alice.elicitations.respond(interaction!, { action: 'decline' }))
        await expect.poll(async () => value(await alice.tasks.get(sent.taskId)).status).toBe('succeeded')
        if (!native)
          expect(value(await alice.tasks.get(sent.taskId)).output).toMatchObject({ text: 'more details' })
        await expect.poll(async () => value(await alice.tasks.get(current.taskId)).status).toBe('succeeded')
        expect(value(await handle.steer(command)).taskId).toBe(sent.taskId)
        if (native)
          value(await handle.close())
      }
      for (const prompt of ['elicitation', 'private-form']) {
        const cancelled = value(await review.submit({ prompt, idempotencyKey: `cancel-${prompt}` }))
        let cancelledId: string | undefined
        await expect.poll(async () => {
          const pending = value(await alice.tasks.events(cancelled.taskId))
          for (const { data } of pending) {
            if (data && typeof data === 'object' && !Array.isArray(data) && data.type === 'elicitation' && typeof data.id === 'string')
              cancelledId = data.id
          }
          return cancelledId
        }).toBeDefined()
        value(await alice.tasks.cancel(cancelled.taskId))
        await expect.poll(async () => value(await alice.tasks.get(cancelled.taskId)).status).toBe('cancelled')
        expect(await alice.elicitations.respond(cancelledId!, {
          action: 'accept',
          content: { choice: 'small' },
        })).toMatchObject({ success: false })
      }
      const urlEvents: unknown[] = []
      let urlId: string | undefined
      const external = review.prompt('elicitation-url', {
        onEvent: (event) => {
          urlEvents.push(event)
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && event.mode === 'url' && typeof event.id === 'string')
            urlId = event.id
        },
      })
      await expect.poll(() => urlId).toBeDefined()
      value(await alice.elicitations.respond(urlId!, { action: 'accept' }))
      expect(value(await external)).toMatchObject({
        output: { text: 'accept' },
      })
      const utc = expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
      expect(urlEvents).toContainEqual(expect.objectContaining({ type: 'elicitation', deadline: utc }))
      expect(urlEvents).toContainEqual({ type: 'elicitation-complete', id: urlId })
      expect(urlEvents).toContainEqual(expect.objectContaining({
        type: 'config',
        revision: 1,
        options: [
          expect.objectContaining({ id: 'speed', currentValue: true }),
        ],
      }))
      expect(value(await review.prompt('elicitation-pattern'))).toMatchObject({
        output: { text: 'decline' },
      })
      const streamed: unknown[] = []
      for await (const event of review.stream('streamed'))
        streamed.push(event)
      expect(streamed).toContainEqual({ type: 'text', text: 'streamed' })
      let approvalId: string | undefined
      let approvalDeadline: unknown
      const waiting = review.prompt('approval', {
        onEvent: (event) => {
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'approval' && typeof event.approvalId === 'string') {
            approvalId = event.approvalId
            approvalDeadline = event.deadline
          }
        },
      })
      await expect.poll(() => approvalId).toBeDefined()
      expect(approvalDeadline).toEqual(utc)
      expect(await bob.approvals.respond(approvalId!, 'allow-session')).toMatchObject({ success: false })
      const replies = await Promise.all([
        alice.approvals.respond(approvalId!, 'allow-session'),
        alice.approvals.respond(approvalId!, 'allow-session'),
      ])
      const receipt = value(replies[0])
      expect(receipt.acceptedAt).toEqual(utc)
      expect(value(replies[1])).toEqual(receipt)
      expect(value(await waiting)).toMatchObject({
        output: { text: 'once' },
      })
      expect(value(await review.prompt('approval'))).toMatchObject({
        output: { text: 'once' },
      })
      expect(value(await alice.approvals.respond(approvalId!, 'allow-session'))).toEqual(receipt)
      expect(await alice.approvals.respond(approvalId!, 'deny')).toMatchObject({ success: false })
      const rules = value(await alice.approvals.rules())
      expect(rules).toMatchObject([
        { sessionId: review.id, summary: 'Read project', expiresAt: utc },
      ])
      expect(value(await bob.approvals.rules())).toEqual([])
      expect(await bob.approvals.revoke(rules[0]!.id)).toMatchObject({ success: false })
      value(await alice.approvals.revoke(rules[0]!.id))
      expect(value(await alice.approvals.rules())).toEqual([])
      expect(value(await review.prompt('approval', {
        onEvent: (event) => {
          if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'approval' && typeof event.approvalId === 'string')
            void alice.approvals.respond(event.approvalId, 'always-allow')
        },
      }))).toMatchObject({
        output: { text: 'once' },
      })
      const permanent = value(await alice.approvals.rules(0, 1))
      expect(permanent).toHaveLength(1)
      expect(permanent[0]).not.toHaveProperty('sessionId', review.id)
      value(await review.close())
      const selected = value(await alice.sessions.create({
        agentId: 'fixture',
        permissions: {
          approval: 'never',
          ruleIds: [permanent[0]!.id],
        },
      }))
      expect(value(await selected.prompt('approval-metadata'))).toMatchObject({
        output: { text: 'once' },
      })
      expect(value(await selected.prompt('approval-missing'))).toMatchObject({
        output: { text: 'denied' },
      })
      expect(value(await selected.prompt('approval-conflict'))).toMatchObject({
        output: { text: 'denied' },
      })
      value(await alice.approvals.revoke(permanent[0]!.id))
      expect(await selected.prompt('approval')).toMatchObject({ success: false })
      value(await selected.close())
      const withTools = {
        agentId: 'fixture',
        execution: { mode: 'user' },
        tools: {
          allow: ['fixture-tool'],
        },
      } as const
      const connected = value(await alice.sessions.create(withTools))
      expect(toolCredential?.signal.aborted).toBe(false)
      expect(value(await connected.prompt('tools active')).output).toMatchObject({ text: 'tools active' })
      toolCredential?.revoke()
      expect(await connected.prompt('expired')).toMatchObject({
        success: false,
        error: { code: HaiAIError.ACP_CLOSED.code },
      })
      value(await connected.close())
      const rebound = value(await alice.sessions.create(withTools))
      expect(value(await rebound.prompt('rebound')).output).toMatchObject({ text: 'rebound' })
      value(await rebound.close())
    }
    catch (error) {
      await ai.close()
      await runner.close()
      throw error
    }
    finally {
      await ai.close()
    }
    value(await runner.close())
  }, 60_000)
})
