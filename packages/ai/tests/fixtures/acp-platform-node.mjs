import process from 'node:process'
import { ai } from '@h-ai/ai'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner as frameworkRunner } from '@h-ai/runner'
import { vecdb } from '@h-ai/vecdb'

const runner = frameworkRunner.create()
const sessions = new Map()
let shutdown
const alice = () => ai.acp.scoped({ tenantId: 'studio', userId: 'alice' })
const bob = () => ai.acp.scoped({ tenantId: 'studio', userId: 'bob' })
const request = {
  agentId: 'fixture',
  execution: { mode: 'task' },
}

function take(result) {
  if (!result?.success)
    throw new Error(result?.error.code ?? 'Missing lifecycle result')
  return result.data
}

// 测试宿主独立提交，主键使用执行实例和源序号。重投比较整个持久信封。
const progress = 'fixture.progress'
const scope = { tenantId: 'studio', userId: 'alice' }
let offlineUntil = 0
let recoveredAfter = 0
let textCalls = 0
const sink = {
  id: 'fixture.archive',
  kinds: [progress],
  async publish(event) {
    if (event.type === 'approval' && Date.now() < offlineUntil)
      return 'retry'
    const payload = JSON.stringify(event)
    const key = [event.executionToken, event.sequence]
    take(await reldb.sql.execute(`INSERT INTO fixture_events (token, seq, job, payload)
      VALUES (?, ?, ?, ?) ON CONFLICT (token, seq) DO NOTHING`, [...key, event.executionId, payload]))
    const saved = take(await reldb.sql.get('SELECT payload FROM fixture_events WHERE token = ? AND seq = ?', key))
    if (saved.payload !== payload)
      return 'conflict'
    if (event.type === 'approval' && offlineUntil) {
      recoveredAfter = Date.now() - offlineUntil
      offlineUntil = 0
    }
    return 'committed'
  },
  async read({ executionToken, after, through, limit }) {
    const rows = take(await reldb.sql.query(`SELECT payload FROM fixture_events
      WHERE token = ? AND seq > ? AND seq <= ? ORDER BY seq LIMIT ?`, [executionToken, after, through, limit]))
    return {
      items: rows.map(row => JSON.parse(row.payload)),
      minRetainedSequence: 1,
    }
  },
}
const methods = {
  async init({ database, vectorDirectory, engine, nodeId, executor, image, script, mode }) {
    take(await reldb.init(database))
    take(await vecdb.init({ type: 'lancedb', path: vectorDirectory }))
    take(await reldb.sql.execute(`CREATE TABLE IF NOT EXISTS fixture_events (
      token TEXT, seq BIGINT, job TEXT, payload TEXT NOT NULL, PRIMARY KEY (token, seq))`))
    take(await runner.init({
      eventStorage: { mode },
      engine,
      nodeId,
      executor,
      environments: [
        {
          id: 'fixture',
          image,
          resources: {
            cpu: 0.5,
            memoryMiB: 128,
            pids: 32,
            scratchMiB: 16,
          },
        },
      ],
    }, { eventSink: sink }))
    if (executor) {
      take(runner.register(progress, async (_, context) => {
        const start = performance.now()
        for (const type of [
          'text',
          'tool',
          'approval',
          'approval-resolved',
          'tool',
          'artifact',
        ]) {
          take(await context.emit({
            type,
            data: 'x'.repeat(4096),
          }))
        }
        return { elapsed: performance.now() - start }
      }))
    }
    take(await ai.init({
      acp: {
        agents: [
          {
            id: 'fixture',
            name: 'Fixture',
            mode: 'embedded',
            adapter: 'fixture',
            environmentIds: ['fixture'],
          },
        ],
      },
    }, {
      runner,
      acpAdapters: {
        fixture: {
          configure: () => ({
            command: 'node',
            args: ['/state/fixture.mjs'],
            env: {},
            files: { 'fixture.mjs': script },
          }),
        },
      },
      acpPolicy: {
        interactiveElicitation: true,
        ...(mode === 'external' && {
          publishText: async () => { textCalls++ },
        }),
        resolvePermission: (_scope, _session, tool) => tool.kind === 'read'
          ? { key: 'read:fixture', summary: 'Read fixture' }
          : undefined,
      },
    }))
    return { isExecutor: runner.isExecutor }
  },
  async submitJob() {
    return take(await runner.submit({ scope, kind: progress, input: null })).id
  },
  async job({ id }) {
    const execution = take(await runner.get(scope, id))
    return {
      output: execution.output,
      types: take(await runner.events(scope, id)).map(row => row.data.type),
    }
  },
  async measure({ id }) {
    const counts = take(await reldb.sql.get(`SELECT
      (SELECT COUNT(*) FROM hai_runner_events WHERE execution_id = ?) AS internal,
      (SELECT COALESCE(SUM(octet_length(event_json::text)),0) FROM hai_runner_events WHERE execution_id = ?) AS local_bytes,
      (SELECT COUNT(*) FROM fixture_events WHERE job = ?) AS archived,
      (SELECT COALESCE(SUM(octet_length(payload)),0) FROM fixture_events WHERE job = ?) AS archive_bytes,
      (SELECT COUNT(*) FROM hai_runner_event_delivery WHERE id = ? AND pending_json IS NOT NULL) AS pending`, [id, id, id, id, id]))
    return {
      ...Object.fromEntries(Object.entries(counts).map(([k, value]) => [
        k,
        Number(value),
      ])),
      textCalls,
      recoveredAfter,
    }
  },
  async disconnect() {
    offlineUntil = Date.now() + 30_000
  },
  async submitTurn({ sessionId, idempotencyKey, prompt = 'approval', limits }) {
    return take(await sessions.get(sessionId).submit({ prompt, idempotencyKey, limits })).taskId
  },
  async hasPrivateAnswer() {
    const leaked = take(await reldb.sql.get('SELECT 1 AS found FROM fixture_events WHERE payload LIKE ? LIMIT 1', ['%synthetic-input%']))
    return !!leaked
  },
  async status({ taskId }) {
    return take(await alice().tasks.eventStatus(taskId))
  },
  async run() {
    return alice().run({ ...request, prompt: 'cross-node', idempotencyKey: 'stable' })
  },
  async open(input) {
    const options = input?.ruleId
      ? {
          ...request,
          permissions: {
            approval: 'never',
            ruleIds: [input.ruleId],
          },
        }
      : request
    const session = take(await alice().sessions.create(options))
    sessions.set(session.id, session)
    return session.id
  },
  async prompt({ sessionId, prompt }, notify) {
    const session = sessions.get(sessionId) ?? take(await alice().sessions.get(sessionId))
    return session.prompt(prompt, { onEvent: notify })
  },
  async submitWithLostReceipt({ sessionId, idempotencyKey }) {
    const session = take(await alice().sessions.get(sessionId))
    const execute = reldb.sql.execute
    try {
      reldb.sql.execute = (sql, params) => sql.startsWith('INSERT INTO hai_ai_acp_managed_receipts ')
        ? Promise.resolve(core.err('fixture:receipt-unavailable', 'Fixture receipt storage unavailable'))
        : execute(sql, params)
      return await session.submit({ prompt: 'recover this result', idempotencyKey })
    }
    finally {
      reldb.sql.execute = execute
    }
  },
  async findSubmission({ sessionId, idempotencyKey, other }) {
    const scoped = other === 'tenant'
      ? ai.acp.scoped({ tenantId: 'other-studio', userId: 'alice' })
      : other
        ? bob()
        : alice()
    return scoped.tasks.findSubmission(sessionId, idempotencyKey)
  },
  async events({ taskId, cursor }) {
    return alice().tasks.events(taskId, cursor)
  },
  async get({ taskId }) {
    return alice().tasks.get(taskId)
  },
  async unauthorized({ taskId }) {
    return bob().tasks.get(taskId)
  },
  async cancel({ taskId }) {
    return alice().tasks.cancel(taskId)
  },
  async approve({ approvalId, decision = 'always-allow' }) {
    return alice().approvals.respond(approvalId, decision)
  },
  async answerPrivate({ id }) {
    return alice().elicitations.respond(id, {
      action: 'accept',
      content: { choice: 'synthetic-input' },
    })
  },
  async rules({ other } = {}) {
    return (other
      ? bob()
      : alice()).approvals.rules()
  },
  async revoke({ ruleId, other }) {
    return (other
      ? bob()
      : alice()).approvals.revoke(ruleId)
  },
  async end({ sessionId }) {
    const session = take(await alice().sessions.get(sessionId))
    return take(await session.close())
  },
  close() {
    shutdown ??= (async () => {
      try {
        await ai.close()
      }
      finally {
        try {
          take(await runner.close())
        }
        finally {
          const results = [await vecdb.close(), await reldb.close()]
          results.forEach(take)
        }
      }
    })()
    return shutdown
  },
}

process.on('message', async ({ id, method, input }) => {
  try {
    const output = await methods[method](input, event => process.send?.({ id, event }))
    process.send?.({ id, output })
  }
  catch (error) {
    process.send?.({
      id,
      error: error instanceof Error
        ? `${method}: ${error.message}`
        : 'fixture failed',
    })
  }
})

process.on('disconnect', () => {
  void methods.close().then(() => process.exit(0), () => process.exit(1))
})
