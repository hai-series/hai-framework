import type { RunnerEvent, RunnerExecution, RunnerJson } from '@h-ai/runner'
import type { ChildProcess } from 'node:child_process'
import { execFile, fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { postgresEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'

const engine = (process.env.HAI_ACP_E2E_ENGINE ?? process.env.HAI_TEST_CONTAINER_ENGINE) === 'docker'
  ? 'docker'
  : 'podman'
const image = process.env.HAI_ACP_MANAGED_TEST_IMAGE
const shell = promisify(execFile)
const childFixture = fileURLToPath(new URL('./fixtures/acp-platform-node.mjs', import.meta.url))
let sequence = 0

interface Reply<T> {
  id: number
  output?: T
  error?: string
  event?: RunnerJson
}

function call<T = unknown>(
  child: ChildProcess,
  method: string,
  input?: unknown,
  onEvent?: (event: RunnerJson) => void,
): Promise<T> {
  const id = ++sequence
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => fail(new Error(`ACP test node timeout: ${method}`)), 20_000)
    const exited = () => fail(new Error(`ACP test node exited during ${method}`))
    function release() {
      clearTimeout(timer)
      child.off('message', receive)
      child.off('exit', exited)
    }
    function fail(error: Error) {
      release()
      reject(error)
    }
    function receive(message: Reply<T>) {
      if (message.id !== id)
        return
      if (message.event !== undefined) {
        onEvent?.(message.event)
        return
      }
      if (message.error) {
        fail(new Error(message.error))
        return
      }
      release()
      resolve(message.output as T)
    }
    child.on('message', receive)
    child.once('exit', exited)
    child.send({ id, method, input }, (error) => {
      if (error)
        fail(error)
    })
  })
}

async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null)
    return
  const exit = once(child, 'exit')
  try {
    if (child.connected) {
      await call(child, 'close')
      child.disconnect()
    }
  }
  finally {
    // 只终止当前测试拥有的子进程，保留正常关闭错误供断言。
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    try {
      await exit
    }
    finally {
      clearTimeout(timer)
    }
  }
}

describe.skipIf(!image)('independent ACP API and executor processes', () => {
  it.each(['internal', 'external'] as const)('resumes and cancels across nodes and persists scoped approval rules in PostgreSQL (%s)', async (mode) => {
    const directory = await mkdtemp(join(tmpdir(), 'hai-acp-distributed-'))
    const children: ChildProcess[] = []
    let release: (() => Promise<void>) | undefined
    try {
      const { config, release: releaseDatabase } = await postgresEnv()
      release = releaseDatabase
      const [{ stdout }, script] = await Promise.all([
        shell(engine, [
          'image',
          'inspect',
          '--format',
          '{{.Id}}',
          image!,
        ]),
        readFile(new URL('./fixtures/acp-multiplex.mjs', import.meta.url), 'utf8'),
      ])
      const imageId = stdout.trim().replace(/^(?:sha256:)?/u, 'sha256:')
      const start = async (nodeId: string, executor: boolean) => {
        const child = fork(childFixture, [], {
          execArgv: [],
          stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        })
        children.push(child)
        expect(await call(child, 'init', {
          database: config,
          mode,
          vectorDirectory: join(directory, nodeId),
          engine,
          nodeId,
          executor,
          image: imageId,
          script,
        })).toEqual({ isExecutor: executor })
        return child
      }
      const executor = await start('executor', true)
      const left = await start('api-left', false)
      const right = await start('api-right', false)
      const id = await call<string>(left, 'submitJob')
      const job = () => call<{ output?: { elapsed: number }, types: string[] }>(right, 'job', { id })
      await expect.poll(job).toMatchObject({
        output: {
          elapsed: expect.any(Number),
        },
        types: [
          'text',
          'tool',
          'approval',
          'approval-resolved',
          'tool',
          'artifact',
        ],
      })
      const measure = await call<Record<string, number>>(executor, 'measure', { id })
      expect(measure).toMatchObject({
        internal: mode === 'internal'
          ? 6
          : 0,
        archived: mode === 'external'
          ? 6
          : 0,
        pending: 0,
      })
      process.stdout.write(`Runner storage ${mode} ${JSON.stringify({
        ...measure,
        ...((await job()).output),
      })}\n`)
      if (mode === 'external') {
        // 宿主离线期间没有浏览器读取，API 只依据执行身份和连续确认位置恢复。
        const approvalSession = await call<string>(left, 'open')
        await call(executor, 'disconnect')
        const taskId = await call<string>(left, 'submitTurn', { sessionId: approvalSession, idempotencyKey: 'approval-once' })
        await expect.poll(() => call(right, 'status', { taskId }), { timeout: 8000 })
          .toMatchObject({ pending: true, latestSequence: 2 })
        await expect.poll(() => call(right, 'status', { taskId }), { timeout: 42000, interval: 500 })
          .toMatchObject({ pending: false, latestSequence: 3 })
        const replay = await call<{ data: { data: { type: string, approvalId?: string } }[] }>(right, 'events', { taskId, cursor: 0 })
        const approvals = replay.data.filter(item => item.data.type === 'approval')
        expect(approvals).toHaveLength(1)
        expect(await call(right, 'approve', { approvalId: approvals[0]!.data.approvalId, decision: 'allow-once' })).toMatchObject({ success: true })
        await expect.poll(() => call(right, 'status', { taskId })).toMatchObject({ state: 'succeeded' })
        expect(await call(right, 'events', { taskId, cursor: 3 })).toMatchObject({
          data: expect.arrayContaining([
            expect.objectContaining({
              data: expect.objectContaining({ type: 'approval-resolved', status: 'approved' }),
            }),
          ]),
        })
        const delivery = await call<Record<string, number>>(executor, 'measure', { id: taskId })
        expect(delivery).toMatchObject({ pending: 0, internal: 0, textCalls: 0 })
        expect(delivery.recoveredAfter).toBeGreaterThanOrEqual(0)
        process.stdout.write(`ACP recovery after 30s offline ${JSON.stringify(delivery)}\n`)
        for (const status of ['denied', 'expired']) {
          const taskId = await call<string>(left, 'submitTurn', {
            sessionId: approvalSession,
            idempotencyKey: status,
            ...(status === 'expired' && {
              limits: { approvalTimeoutMs: 400 },
            }),
          })
          const events = () => call<{ data: { data: { type: string, approvalId?: string, status?: string } }[] }>(right, 'events', { taskId })
          const approval = async () => (await events()).data.find(item => item.data.type === 'approval')?.data.approvalId
          await expect.poll(approval).toBeDefined()
          const approvalId = await approval()
          if (status === 'denied')
            expect(await call(right, 'approve', { approvalId, decision: 'deny' })).toMatchObject({ success: true })
          await expect.poll(async () => (await events()).data.find(item => item.data.type === 'approval-resolved')?.data.status).toBe(status)
          expect(await call(right, 'approve', { approvalId, decision: 'allow-once' })).toMatchObject({ success: false })
          await expect.poll(() => call(right, 'status', { taskId })).toMatchObject({ state: 'succeeded' })
        }
        const timeline = await call<string>(left, 'submitTurn', {
          sessionId: approvalSession,
          idempotencyKey: 'timeline',
          prompt: 'timeline',
        })
        await expect.poll(() => call(right, 'status', { taskId: timeline })).toMatchObject({ state: 'succeeded' })
        const history = await call<{ data: { data: { type: string } }[] }>(right, 'events', { taskId: timeline })
        expect(history.data.map(event => event.data.type).slice(-6)).toEqual([
          'thought',
          'plan',
          'tool',
          'tool',
          'text',
          'usage',
        ])
        expect(JSON.stringify(history)).not.toContain('fixture-secret')
        expect(await call(executor, 'measure', { id: timeline })).toMatchObject({ internal: 0, pending: 0, textCalls: 0 })
        await call(left, 'end', { sessionId: approvalSession })
      }
      const first = await call<{ success: true, data: { taskId: string } }>(left, 'run')
      expect(first).toMatchObject({
        success: true,
        data: {
          output: { text: 'cross-node' },
        },
      })
      expect(await call(right, 'run')).toMatchObject({
        success: true,
        data: { taskId: first.data.taskId },
      })

      const sessionId = await call<string>(left, 'open')
      const submission = { sessionId, idempotencyKey: 'lost-receipt' }
      expect(await call(right, 'findSubmission', submission)).toEqual({ success: true, data: null })
      expect(await call(left, 'submitWithLostReceipt', submission)).toMatchObject({ success: false })
      await stop(left)
      const recovered = await call<{ success: true, data: { taskId: string } }>(right, 'findSubmission', submission)
      expect(recovered).toMatchObject({
        success: true,
        data: {
          taskId: expect.any(String),
        },
      })
      const recoveredId = recovered.data.taskId
      await expect.poll(() => call(right, 'get', { taskId: recoveredId })).toMatchObject({
        success: true,
        data: {
          status: 'succeeded',
          output: { text: 'recover this result' },
        },
      })
      expect(await call(right, 'findSubmission', submission)).toMatchObject({
        success: true,
        data: { taskId: recoveredId },
      })
      for (const other of ['user', 'tenant']) {
        expect(await call(right, 'findSubmission', { ...submission, other })).toMatchObject({ success: false })
      }
      let taskId: string | undefined
      const observedEvents = new Set<string>()
      const pending = call(right, 'prompt', { sessionId, prompt: 'approval' }, (event) => {
        if (!event || typeof event !== 'object' || Array.isArray(event))
          return
        if (event.type === 'accepted' && typeof event.taskId === 'string')
          taskId = event.taskId
        if (typeof event.type === 'string')
          observedEvents.add(event.type)
      })
      void pending.catch(() => {})
      await expect.poll(() => [...observedEvents], { timeout: 7000 })
        .toEqual(expect.arrayContaining(['commands', 'config', 'approval']))
      expect(taskId).toBeDefined()
      const reconnect = await start('api-reconnect', false)
      expect(await call(reconnect, 'unauthorized', { taskId })).toMatchObject({ success: false })
      expect(await call(reconnect, 'get', { taskId })).toMatchObject({
        success: true,
        data: {
          owner: { nodeId: 'executor' },
          status: 'running',
        },
      } satisfies { success: true, data: Partial<RunnerExecution> })
      const history = await call<{ success: true, data: RunnerEvent[] }>(reconnect, 'events', { taskId, cursor: 0 })
      // 配置展示和审批独立入库，读端仍须按日志序号重放完整事件。
      expect(history.success).toBe(true)
      expect(history.data.map(event => event.data)).toEqual(expect.arrayContaining([
        expect.objectContaining({
          type: 'commands',
          commands: [
            expect.objectContaining({ name: 'test' }),
          ],
        }),
        expect.objectContaining({
          type: 'config',
          options: [
            expect.objectContaining({ id: 'speed', editable: false }),
          ],
        }),
        expect.objectContaining({ type: 'approval', sessionId }),
      ]))
      expect(history.data.map(event => event.sequence)).toEqual([1, 2, 3])
      expect(await call(reconnect, 'events', { taskId, cursor: history.data.at(-1)!.sequence }))
        .toMatchObject({ success: true, data: [] })
      expect(await call(reconnect, 'cancel', { taskId })).toMatchObject({ success: true })
      expect(await pending).toMatchObject({ success: false })
      expect(await call(reconnect, 'get', { taskId })).toMatchObject({
        success: true,
        data: { status: 'cancelled' },
      })
      await call(reconnect, 'end', { sessionId })

      const review = await call<string>(right, 'open')
      let privateId: string | undefined
      const privateForm = call(right, 'prompt', { sessionId: review, prompt: 'private-form' }, (event) => {
        if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && typeof event.id === 'string')
          privateId = event.id
      })
      void privateForm.catch(() => {})
      await expect.poll(() => privateId).toBeDefined()
      expect(await call(reconnect, 'answerPrivate', { id: privateId })).toMatchObject({
        success: false,
        error: { code: 'hai:ai:085' },
      })
      expect(await call(executor, 'answerPrivate', { id: privateId })).toMatchObject({ success: true })
      expect(await privateForm).toMatchObject({
        success: true,
        data: {
          output: { text: 'received' },
        },
      })
      expect(await call(executor, 'hasPrivateAnswer')).toBe(false)
      let approvalId: string | undefined
      const permission = call(right, 'prompt', { sessionId: review, prompt: 'approval' }, (event) => {
        if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'approval' && typeof event.approvalId === 'string')
          approvalId = event.approvalId
      })
      void permission.catch(() => {})
      await expect.poll(() => approvalId).toBeDefined()
      expect(await call(reconnect, 'approve', { approvalId })).toMatchObject({ success: true })
      expect(await permission).toMatchObject({
        success: true,
        data: {
          output: { text: 'once' },
        },
      })
      await call(right, 'end', { sessionId: review })
      await stop(right)
      const listed = await call<{ success: boolean, data: Array<{ id: string }> }>(reconnect, 'rules')
      expect(listed).toMatchObject({
        success: true,
        data: [
          { summary: 'Read fixture' },
        ],
      })
      const ruleId = listed.data[0]!.id
      expect(await call(reconnect, 'rules', { other: true })).toEqual({ success: true, data: [] })
      expect(await call(reconnect, 'revoke', { ruleId, other: true })).toMatchObject({ success: false })
      const authorized = await call<string>(reconnect, 'open', { ruleId })
      expect(await call(reconnect, 'prompt', { sessionId: authorized, prompt: 'approval' })).toMatchObject({
        success: true,
        data: {
          output: { text: 'once' },
        },
      })
      expect(await call(executor, 'revoke', { ruleId })).toMatchObject({ success: true })
      expect(await call(reconnect, 'rules')).toEqual({ success: true, data: [] })
      expect(await call(reconnect, 'prompt', { sessionId: authorized, prompt: 'approval' })).toMatchObject({ success: false })
      await call(reconnect, 'end', { sessionId: authorized })
      const beforeRestart = await call<string>(reconnect, 'open')
      let abandoned: string | undefined
      const interrupted = call(reconnect, 'prompt', { sessionId: beforeRestart, prompt: 'private-form' }, (event) => {
        if (event && typeof event === 'object' && !Array.isArray(event) && event.type === 'elicitation' && typeof event.id === 'string')
          abandoned = event.id
      })
      void interrupted.catch(() => {})
      await expect.poll(() => abandoned).toBeDefined()
      await stop(executor)
      const replacement = await start('executor', true)
      expect(await call(replacement, 'answerPrivate', { id: abandoned })).toMatchObject({
        success: false,
        error: { code: 'hai:ai:085' },
      })
      await interrupted
      await stop(replacement)
    }
    finally {
      try {
        const closed = await Promise.allSettled(children.map(stop))
        expect(closed.filter(result => result.status === 'rejected')).toEqual([])
      }
      finally {
        try {
          await release?.()
        }
        finally {
          await rm(directory, { recursive: true, force: true })
        }
      }
    }
  }, 120_000)
})
