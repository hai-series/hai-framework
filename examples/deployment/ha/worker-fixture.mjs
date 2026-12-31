/** 仅在演练用的无特权容器中运行，每次启动都向独立的回执表写入新代次。 */
import { randomUUID } from 'node:crypto'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { value } from './cluster-fixture.mjs'

async function run() {
  core.init({
    logging: { level: 'fatal' },
  })
  const nodeId = process.env.WORKER_ID
  const generation = randomUUID()
  value(await reldb.init({
    type: 'postgresql',
    host: 'primary',
    database: 'postgres',
    user: 'postgres',
    password: process.env.POSTGRES_PASSWORD,
  }))
  const worker = runner.create()
  // 未能核验的旧代次继续占一个名额，重启后仅可使用剩余名额。
  value(await worker.init({
    nodeId,
    maxRunning: 2,
    pollMs: 80,
    leaseMs: 3000,
  }))
  value(worker.register('recovery.v1', async (input, context) => {
    value(await reldb.sql.execute('INSERT INTO attempts VALUES (?, ?, ?)', [context.id, nodeId, generation]))
    // 在可观察的副作用与任务终态之间留出故障注入窗口。
    if (input.hold)
      await new Promise(resolve => context.signal.addEventListener('abort', resolve, { once: true }))
    return { nodeId, generation }
  }))
  // 仅供本地演练。测试进程在确认旧进程已终止且没有外部资源后才提交这项核验。
  value(worker.register('review.v1', async (input, context) => {
    const checked = await worker.reconcileUnknown(context.scope, input.id, {
      operatorId: 'drill',
      reason: 'Drill process terminated after the recorded insert',
      hostResourcesStopped: true,
    })
    return { accepted: checked.success }
  }))
  value(await reldb.sql.execute('INSERT INTO starts VALUES (?, ?, ?)', [nodeId, generation, process.pid]))
}

run().catch((error) => {
  process.stderr.write(`Worker initialization failed: ${error.message}\n`)
  process.exit(1)
})
