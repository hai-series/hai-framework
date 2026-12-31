/** 两个独立的 Runner 执行容器竞争同一队列；API 进程不参与执行。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { docker, eventually, network, value } from './cluster-fixture.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const scope = { tenantId: 'drill', userId: 'worker-owner' }
const workerFixture = 'examples/deployment/ha/worker-fixture.mjs'
const files = [
  'node_modules',
  workerFixture,
  'examples/deployment/ha/cluster-fixture.mjs',
  ...['core', 'reldb', 'runner'].flatMap(pkg => [`packages/${pkg}/dist`, `packages/${pkg}/package.json`]),
]

test('Worker 被强杀后同一副作用不重放，幸存节点接单，原节点重启后重新接单', { timeout: 120000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const directory = await mkdtemp(join(tmpdir(), 'hai-worker-drill-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const create = await network(t)
  const password = randomBytes(24).toString('hex')
  const db = await create('primary', 'postgres:16.15-alpine', {
    env: { POSTGRES_PASSWORD: password },
    port: 5432,
  })
  await eventually(() => db.exec('pg_isready', '-h', '127.0.0.1', '-U', 'postgres').then(() => true, () => false), 'database')
  const api = runner.create()
  try {
    value(await reldb.init({
      type: 'postgresql',
      host: '127.0.0.1',
      port: db.port,
      user: 'postgres',
      database: 'postgres',
      password,
    }))
    value(await reldb.sql.execute('CREATE TABLE starts (node_id text, generation text PRIMARY KEY, pid integer NOT NULL)'))
    // 不设唯一键，重复执行会在断言中显现，不能靠测试表去重。
    value(await reldb.sql.execute('CREATE TABLE attempts (id text, node_id text, generation text)'))
    value(await api.init({
      nodeId: 'api',
      executor: false,
      pollMs: 80,
      leaseMs: 3000,
    }))
    const workers = new Map()
    for (const nodeId of ['east', 'west']) {
      const identity = join(directory, nodeId)
      await writeFile(identity, randomBytes(16).toString('hex'), { mode: 0o644 })
      workers.set(nodeId, await create(nodeId, 'node:24.22.1-bookworm-slim', {
        env: { WORKER_ID: nodeId, POSTGRES_PASSWORD: password },
        options: [
          '--user',
          'node',
          '--read-only',
          '--tmpfs',
          '/tmp',
          '--cap-drop',
          'ALL',
          '--security-opt',
          'no-new-privileges',
          '--workdir',
          '/app',
          '--mount',
          `type=bind,src=${identity},dst=/etc/machine-id,readonly`,
          ...files.flatMap(path => ['--mount', `type=bind,src=${join(root, path)},dst=/app/${path},readonly`]),
        ],
        // 同时覆盖容器退出和容器内进程退出。只对测试注入的 SIGKILL 恢复一次。
        command: ['sh', '-c', `node ${workerFixture}; test "$?" = 137 && exec node ${workerFixture}`],
      }))
    }
    const attempts = async () => value(await reldb.sql.query('SELECT * FROM attempts'))
    const starts = async () => value(await reldb.sql.query('SELECT * FROM starts'))
    const state = async id => value(await api.get(scope, id))
    // 一旦写入失败或未知终态，继续轮询会掩盖真实失败原因。只保留执行标识和状态。
    const completed = async (id) => {
      const row = await state(id)
      if (row.status === 'queued' || row.status === 'running' || row.status === 'cancelling')
        return undefined
      assert.equal(row.status, 'succeeded', `Execution ${id} ended as ${row.status} (${row.failure ?? 'no reason'})`)
      return row.output
    }
    async function ready(total) {
      await eventually(async () => {
        for (const [nodeId, worker] of workers) {
          if (await docker([
            'inspect',
            '--format',
            '{{.State.Running}}',
            worker.id,
          ]) !== 'true') {
            throw new Error(`Worker ${nodeId} exited before registering`)
          }
        }
        return (await starts()).length === total
      }, 'worker registration')
    }
    await ready(2)
    const request = {
      scope,
      kind: 'recovery.v1',
      input: { hold: true },
      idempotencyKey: 'one-effect',
    }
    const [task, duplicate] = await Promise.all([
      api.submit(request),
      api.submit(request),
    ])
    const { id } = value(task)
    assert.equal(value(duplicate).id, id)
    await eventually(async () => (await attempts()).length > 0, 'first worker side effect')
    const [receipt] = await attempts()
    assert.equal(receipt.id, id)
    assert.equal((await state(id)).status, 'running')
    const victim = workers.get(receipt.node_id)
    const start = performance.now()
    await victim.crash()
    const submit = async (nodeId, reviewId) => {
      const job = value(await api.submit({
        scope,
        kind: reviewId ? 'review.v1' : request.kind,
        input: reviewId
          ? { id: reviewId }
          : { hold: false },
        nodeId,
      }))
      let output
      await eventually(async () => {
        output = await completed(job.id)
        return output !== undefined
      }, `worker result for ${job.id}`, 15000)
      return output
    }
    // 旧代次尚未核验时，由幸存节点处理并发流量。相同请求同时到达两次，副作用表不做去重。
    const burst = Array.from({ length: 12 }, (_, index) => ({
      ...request,
      input: { hold: false },
      idempotencyKey: `during-outage-${index}`,
    }))
    const [survivor, jobs] = await Promise.all([
      submit(),
      Promise.all(burst.map(async (job) => {
        const [a, b] = await Promise.all([
          api.submit(job),
          api.submit(job),
        ])
        assert.equal(value(a).id, value(b).id)
        return value(a).id
      })),
    ])
    assert.ok(workers.has(survivor.nodeId))
    assert.notEqual(survivor.nodeId, receipt.node_id)
    assert.equal(new Set(jobs).size, burst.length)
    await eventually(async () => {
      const outputs = await Promise.all(jobs.map(completed))
      return outputs.every(output => output?.nodeId === survivor.nodeId)
    }, 'surviving worker completed the burst', 15000)
    await eventually(async () => (await state(id)).status === 'unknown', 'lost owner detection', 15000)
    assert.equal((await state(id)).failure, 'owner-lost')
    assert.equal(value(await api.submit(request)).id, id)
    t.diagnostic(`故障至幸存节点完成新任务且旧任务标记结果未知 ${Math.round(performance.now() - start)} ms`)
    const restart = performance.now()
    // 模拟同名节点迁移至新宿主。内核可以复用已回收的命名空间编号，不能依赖它必然变化。
    await writeFile(join(directory, receipt.node_id), randomBytes(16).toString('hex'))
    await victim.start()
    await ready(3)
    const recovered = await submit(receipt.node_id)
    assert.equal(recovered.nodeId, receipt.node_id)
    assert.notEqual(recovered.generation, receipt.generation)
    assert.equal((await state(id)).status, 'unknown')
    // 跨宿主时，仅凭相同的节点 ID 不能释放旧任务资源。
    assert.equal((await submit(receipt.node_id, id)).accepted, false)
    assert.equal((await state(id)).reconciledAt, undefined)
    const all = await attempts()
    assert.deepEqual(all.filter(row => row.id === id), [receipt])
    for (const job of jobs) {
      assert.deepEqual(all.filter(row => row.id === job), [
        { id: job, node_id: survivor.nodeId, generation: survivor.generation },
      ])
    }
    assert.equal(all.length, 3 + jobs.length)
    t.diagnostic(`节点重启至完成定向任务及跨宿主拒绝核验 ${Math.round(performance.now() - restart)} ms`)

    // 原宿主仍在时验证相反路径。没有额外容器或外部服务，处理器只写过一次测试表。
    const interrupted = { ...request, nodeId: survivor.nodeId, idempotencyKey: 'process-restart' }
    const old = value(await api.submit(interrupted))
    await eventually(async () => (await attempts()).some(row => row.id === old.id), 'second worker side effect')
    const previous = (await starts()).find(row => row.generation === survivor.generation)
    assert.equal(previous.node_id, survivor.nodeId)
    assert.ok(Number.isSafeInteger(previous.pid) && previous.pid > 1)
    const begin = performance.now()
    await workers.get(previous.node_id).exec('sh', '-ec', 'kill -KILL "$1"', 'drill', String(previous.pid))
    await ready(4)
    await eventually(async () => (await state(old.id)).status === 'unknown', 'process lost', 15000)
    assert.equal((await submit(survivor.nodeId, old.id)).accepted, true)
    const reviewed = await state(old.id)
    assert.ok(reviewed.reconciledAt)
    assert.equal(reviewed.status, 'unknown')
    assert.equal(value(await api.submit(interrupted)).id, old.id)
    assert.equal((await attempts()).filter(row => row.id === old.id).length, 1)
    assert.notEqual((await submit(survivor.nodeId)).generation, survivor.generation)
    t.diagnostic(`同一宿主进程终止至核验资源并恢复接单 ${Math.round(performance.now() - begin)} ms`)
  }
  finally {
    await api.close()
    await reldb.close()
  }
})
