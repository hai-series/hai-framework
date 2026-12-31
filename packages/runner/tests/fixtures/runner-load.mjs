// 仅连接本脚本新建的临时 PostgreSQL，通过公共接口驱动负载。
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

function value(result) {
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

const samples = {}
function sample(key, start) {
  ;(samples[key] ??= []).push(performance.now() - start)
}

// 在驱动边界采样连接获取和协调行 SQL 的耗时，含网络往返。
const { Pool, Client } = createRequire(import.meta.resolve('@h-ai/reldb'))('pg')
const connect = Pool.prototype.connect
Pool.prototype.connect = function (callback) {
  const start = performance.now()
  if (callback) {
    return connect.call(this, (...args) => {
      sample('pool', start)
      callback(...args)
    })
  }
  return connect.call(this).finally(() => sample('pool', start))
}
const query = Client.prototype.query
Client.prototype.query = function (...args) {
  const start = performance.now()
  const result = query.apply(this, args)
  const sql = args[0]?.text ?? args[0]
  if (!result?.then || typeof sql !== 'string')
    return result
  if (/^SELECT id FROM hai_runner_gate .* FOR /u.test(sql)) {
    return result.then((response) => {
      sample(response.rowCount ? 'gate' : 'skipped', start)
      if (sql.includes('FOR KEY SHARE'))
        sample(response.rowCount ? 'settlement' : 'settlementBusy', start)
      return response
    })
  }
  return result
}
async function timed(key, operation) {
  const start = performance.now()
  const result = value(await operation)
  sample(key, start)
  return result
}
const kind = 'bench'
const retentionMs = 3600000
async function work() {
  const [{ database, config }] = await once(process, 'message')
  value(await reldb.init(database))
  value(await runner.init(config))
  const started = []
  let failures = 0
  const stop = core.logger.observe((record) => {
    if (record.message === 'Managed execution final state could not be committed' || record.message === 'Runner event persistence failed')
      failures++
  })
  const before = process.cpuUsage()
  value(runner.register(kind, async (input, context) => {
    started.push(input)
    await timed('emit', context.emit({ input }))
    await delay(input % 10 === 1
      ? 370
      : 35)
    if (!context.signal.aborted)
      await timed('emit', context.emit({ done: true }))
    return input
  }))
  process.send('ready')
  await once(process, 'message')
  value(await runner.close())
  value(await reldb.close())
  stop()
  process.send({
    failures,
    samples,
    started,
    cpu: process.cpuUsage(before),
  })
  process.disconnect()
}
function summary(values) {
  values.sort((a, b) => a - b)
  return [
    values.length,
    ...[0.5, 0.95, 0.99].map(x => Number(values[Math.ceil(x * values.length) - 1].toFixed(2))),
  ]
}

async function run(count, total) {
  // 仅主进程加载容器库，减少高并发时的内存占用。
  const { GenericContainer, Wait } = await import('testcontainers')
  const password = randomUUID()
  const container = await new GenericContainer('docker.io/library/postgres:16.15-alpine')
    .withEnvironment({ POSTGRES_PASSWORD: password })
    .withCommand(['postgres', '-c', 'max_connections=330'])
    .withExposedPorts(5432)
    .withWaitStrategy(Wait.forLogMessage('database system is ready to accept connections', 2))
    .start()
  const database = {
    type: 'postgresql',
    host: container.getHost(),
    port: container.getMappedPort(5432),
    database: 'postgres',
    user: 'postgres',
    password,
    pool: { max: 2 },
  }
  const workers = []
  const limit = count === 1
    ? 4
    : 12
  const perScope = count === 1
    ? 1
    : 2
  const sql = async (statement, params) => value(await reldb.sql.query(statement, params))
  try {
    value(await reldb.init({
      ...database,
      pool: { max: 10 },
    }))
    value(await runner.init({ nodeId: 'submitter', executor: false, retentionMs }))
    for (let offset = 0; offset < count; offset += 5) {
      await Promise.all(Array.from({
        length: Math.min(5, count - offset),
      }, async (_, i) => {
        const child = fork(new URL(import.meta.url), ['worker'], {
          execArgv: ['--max-old-space-size=96'],
        })
        workers.push(child)
        const ready = once(child, 'message', {
          signal: AbortSignal.timeout(60000),
        })
        child.send({
          database,
          config: {
            nodeId: `w${offset + i}`,
            pollMs: 20,
            leaseMs: 10000,
            retentionMs,
            maxRunning: 4,
            maxRunningPerScope: perScope,
          },
        })
        assert.equal((await ready)[0], 'ready')
      }))
    }
    const seed = { tenantId: 'seed', userId: 'old' }
    for (let i = 0; i < 132; i++)
      await timed('seed', runner.submit({ scope: seed, kind: 'old', input: null }))
    await sql('UPDATE hai_runner_executions SET state=\'cancelled\',updated_at=\'1970-01-01T00:00:00.000Z\' WHERE kind=\'old\' AND id IN (SELECT id FROM hai_runner_executions ORDER BY created_at,id LIMIT 130)')
    await sql('UPDATE hai_runner_executions SET queue_until=\'1970-01-01T00:00:00.000Z\' WHERE kind=\'old\' AND state=\'queued\'')
    for (const key of Object.keys(samples))
      delete samples[key]
    const started = performance.now()
    const pending = Array.from({ length: total }, (_, i) => i)
    const submitted = new Map()
    const submit = async () => {
      while (pending.length) {
        const i = pending.shift()
        const scope = { tenantId: 'team', userId: `s${i % 8}` }
        const request = {
          kind,
          input: i,
          scope,
          idempotencyKey: `job${i}`,
          concurrency: { key: 'shared', limit },
        }
        const task = await timed('submit', runner.submit(request))
        assert.ok(!submitted.has(task.id))
        submitted.set(task.id, i)
        if (i % 9 === 0)
          assert.equal((await timed('retry', runner.submit(request))).id, task.id)
        if (i % 13 === 0)
          await timed('cancel', runner.cancel(scope, task.id))
      }
    }
    let peak = 0
    let locks = 0
    let queueAge = 0
    let finished = 0
    let prunedMs
    const monitor = async () => {
      while (true) {
        const [state] = await sql(`WITH active AS (SELECT *,COUNT(*) OVER(PARTITION BY scope_key) AS per_scope, COUNT(*) OVER(PARTITION BY owner_node) AS per_owner FROM hai_runner_executions WHERE state IN ('running','cancelling'))
          SELECT COUNT(*) AS active, MAX(per_scope) AS scoped, MAX(per_owner) AS owned,
          (SELECT COUNT(*) FROM pg_stat_activity WHERE wait_event_type='Lock') AS locks,
          (SELECT COUNT(*) FROM hai_runner_executions WHERE kind='bench' AND state IN ('succeeded','cancelled')) AS finished,
          (SELECT COUNT(*) FROM hai_runner_executions WHERE kind='old' AND state='cancelled') AS remaining,
          (SELECT MAX(EXTRACT(EPOCH FROM clock_timestamp()-created_at::timestamptz)*1000) FROM hai_runner_executions WHERE state='queued' AND kind='bench') AS age FROM active`)
        peak = Math.max(peak, Number(state.active))
        locks = Math.max(locks, Number(state.locks))
        queueAge = Math.max(queueAge, Number(state.age))
        if (!Number(state.remaining))
          prunedMs ??= Math.round(performance.now() - started)
        assert.ok(peak <= limit && Number(state.scoped) <= perScope && Number(state.owned) <= 4)
        finished = Number(state.finished)
        if (finished === total && prunedMs !== undefined)
          break
        assert.ok(performance.now() - started < 150000, `Timeout after ${finished} jobs`)
        await delay(20)
      }
    }
    await Promise.all([
      monitor(),
      ...Array.from({ length: 6 }, submit),
    ])
    const seconds = (performance.now() - started) / 1000
    // 在压测计时结束后从另一侧核对真正落库的事件。仅检查序号连续会漏掉整段丢失或串到其他任务的事件。
    const durations = await sql(`SELECT q.id, q.state, EXTRACT(EPOCH FROM q.updated_at::timestamptz-q.created_at::timestamptz)*1000 AS elapsed, q.event_sequence,
      q.result_json::jsonb AS result,
      (SELECT jsonb_agg(e.event_json::jsonb -> 'value' ORDER BY e.sequence_number)
       FROM hai_runner_events e WHERE e.execution_id = q.id) AS events
      FROM hai_runner_executions q WHERE q.kind='bench'`)
    assert.equal(durations.length, total)
    for (const row of durations) {
      assert.ok(submitted.has(row.id))
      const input = submitted.get(row.id)
      const events = [
        { input },
        { done: true },
      ]
      if (row.state === 'succeeded') {
        assert.deepEqual(row.result, { value: input })
        assert.deepEqual(row.events, events)
      }
      else {
        assert.equal(row.state, 'cancelled')
        assert.equal(input % 13, 0)
        assert.deepEqual(row.events ?? [], events.slice(0, Number(row.event_sequence)))
      }
    }
    const broken = await sql('SELECT id FROM hai_runner_executions q LEFT JOIN (SELECT execution_id, COUNT(*) AS n, COUNT(DISTINCT sequence_number) AS unique_n, MIN(sequence_number) AS low, MAX(sequence_number) AS high FROM hai_runner_events GROUP BY execution_id) e ON q.id=e.execution_id WHERE event_sequence<>COALESCE(n,0) OR n<>unique_n OR low<>1 OR high<>n')
    assert.equal(broken.length, 0)
    const [io] = await sql('SELECT blks_read,blks_hit,tup_inserted,tup_deleted FROM pg_stat_database WHERE datname=current_database()')
    const reports = await Promise.all(workers.map(async (child) => {
      const report = once(child, 'message', {
        signal: AbortSignal.timeout(30000),
      })
      child.send('stop')
      return (await report)[0]
    }))
    assert.equal(reports.reduce((sum, report) => sum + report.failures, 0), 0, 'Unexpected persistence failure')
    const starts = reports.flatMap(report => report.started)
    const unique = new Set(starts)
    assert.equal(unique.size, starts.length)
    for (const input of starts)
      assert.ok(Number.isInteger(input) && input >= 0 && input < total)
    for (const row of durations) {
      if (row.state === 'succeeded' || Number(row.event_sequence) > 0)
        assert.ok(unique.has(submitted.get(row.id)))
    }
    for (const report of reports) {
      for (const [key, values] of Object.entries(report.samples)) {
        samples[key] = [
          ...(samples[key] ?? []),
          ...values,
        ]
      }
    }
    samples.elapsed = durations.map(row => Number(row.elapsed))
    const cpuMs = Math.round(reports.reduce((sum, r) => sum + r.cpu.user + r.cpu.system, 0) / 1000)
    process.stdout.write(`${JSON.stringify({
      count,
      total,
      limit,
      perScope,
      peak,
      locks,
      queueAge,
      prunedMs,
      cpuMs,
      io,
      throughput: Number((total / seconds).toFixed(2)),
      samples: Object.fromEntries(Object.entries(samples).map(([k, v]) => [
        k,
        summary(v),
      ])),
    })}\n`)
  }
  finally {
    for (const child of workers) {
      if (child.connected)
        child.kill()
    }
    await runner.close()
    await reldb.close()
    await container.stop()
  }
}
const task = process.argv[2] === 'worker'
  ? work()
  : run(Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 160))
task.catch((error) => {
  process.stderr.write(`${error.stack}\n`)
  process.exitCode = 1
  if (process.connected)
    process.disconnect()
})
