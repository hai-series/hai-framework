/** 在独立 Docker 网络中切换 PostgreSQL 同步备库，模拟已隔离旧主的发布控制器。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { eventually, network, route, value } from './cluster-fixture.mjs'

const image = 'postgres:16.15-alpine'
const sql = (node, statement) => node.exec('psql', '-U', 'postgres', '-d', 'postgres', '-XAt', '-v', 'ON_ERROR_STOP=1', '-c', statement)

async function standby(create, source, alias, password) {
  const replica = await create(alias, image, {
    env: { PGDATA: '/tmp/standby', PGPASSWORD: password, SOURCE: source },
    options: [
      '--user',
      'postgres',
      '--entrypoint',
      'sh',
    ],
    port: 5432,
    command: ['-ec', 'pg_basebackup -h "$SOURCE" -U postgres -D "$PGDATA" -R -X stream && exec postgres'],
  })
  await eventually(async () => await sql(replica, 'SELECT pg_is_in_recovery()').catch(() => '') === 't', 'standby')
  return replica
}

const synchronous = node => eventually(async () => await sql(node, 'SELECT count(*) FROM pg_stat_replication WHERE sync_state = \'sync\' AND state = \'streaming\'') === '1', 'synchronous replication')

async function replicatedPair(t) {
  const create = await network(t)
  const password = randomBytes(24).toString('hex')
  const primary = await create('primary', image, {
    env: { POSTGRES_PASSWORD: password },
    command: ['postgres', '-c', 'synchronous_commit=remote_apply'],
    port: 5432,
  })
  await eventually(async () => primary.exec('pg_isready', '-h', '127.0.0.1', '-U', 'postgres').then(() => true, () => false), 'primary')
  await primary.exec('sh', '-ec', 'echo "host replication postgres samenet scram-sha-256" >> "$PGDATA/pg_hba.conf"')
  await sql(primary, 'SELECT pg_reload_conf()')
  const replica = await standby(create, 'primary', 'replica', password)
  await sql(primary, 'ALTER SYSTEM SET synchronous_standby_names = \'*\'')
  await sql(primary, 'SELECT pg_reload_conf()')
  await synchronous(primary)
  return { create, primary, replica, password }
}

test('主库宕机后只保留已确认事务，原连接池可在新主继续写入并恢复同步副本', { timeout: 160000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const { create, primary, replica, password } = await replicatedPair(t)
  const entry = await route(t, primary)
  const pending = []
  try {
    value(await reldb.init({
      type: 'postgresql',
      host: '127.0.0.1',
      port: entry.port,
      user: 'postgres',
      database: 'postgres',
      password,
      pool: {
        min: 1,
        max: 4,
        acquireTimeout: 1500,
        statementTimeout: 5000,
      },
    }))
    value(await reldb.sql.execute('CREATE TABLE receipts (id INTEGER PRIMARY KEY)'))
    value(await reldb.sql.execute('INSERT INTO receipts VALUES (1)'))
    assert.equal(await sql(replica, 'SELECT count(*) FROM receipts'), '1')
    const tx = value(await reldb.tx.begin())
    pending.push(tx)
    value(await tx.execute('INSERT INTO receipts VALUES (2)'))
    const start = Date.now()
    await primary.crash()
    entry.reset()
    assert.equal((await tx.commit()).success, false)
    pending.pop()
    assert.equal((await reldb.sql.get('SELECT 1')).success, false)
    await replica.exec('pg_ctl', '-D', '/tmp/standby', '-w', 'promote')
    assert.equal(await sql(replica, 'SELECT pg_is_in_recovery()'), 'f')
    entry.reset(replica)
    const rows = () => reldb.sql.query('SELECT id FROM receipts ORDER BY id')
    await eventually(async () => (await rows()).success, 'pool reconnection', 12000)
    assert.deepEqual(value(await rows()), [
      { id: 1 },
    ])
    value(await reldb.sql.execute('INSERT INTO receipts VALUES (1), (3) ON CONFLICT DO NOTHING'))
    assert.deepEqual(value(await rows()), [
      { id: 1 },
      { id: 3 },
    ])
    t.diagnostic(`故障至新主读写及幂等核对 ${Date.now() - start} ms`)
    // 被隔离的旧主不能直接重启。由新主的备份创建替代副本。
    const replacement = await standby(create, 'replica', 'replacement', password)
    await sql(replica, 'ALTER SYSTEM SET synchronous_standby_names = \'*\'')
    await sql(replica, 'SELECT pg_reload_conf()')
    await synchronous(replica)
    value(await reldb.sql.execute('INSERT INTO receipts VALUES (4)'))
    await eventually(async () => await sql(replacement, 'SELECT string_agg(id::text, \',\' ORDER BY id) FROM receipts') === '1,3,4', 'replacement catch-up')
    t.diagnostic(`故障至新副本恢复同步 ${Date.now() - start} ms`)
  }
  finally {
    for (const tx of pending)
      await tx.rollback()
    await reldb.close()
  }
})

// 分钟级演练只在独立部署验收中运行。使用 PostgreSQL 默认池配置，所有连接都指向本轮新建的实例。
test('长事务持行锁跨过一分钟，六个等待者超时，另一事务的语句中止后不能误报提交', { timeout: 120000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const create = await network(t)
  const password = randomBytes(24).toString('hex')
  const db = await create('primary', image, {
    env: { POSTGRES_PASSWORD: password },
    port: 5432,
  })
  await eventually(() => db.exec('pg_isready', '-h', '127.0.0.1', '-U', 'postgres').then(() => true, () => false), 'database')
  value(await reldb.init({
    type: 'postgresql',
    host: '127.0.0.1',
    port: db.port,
    user: 'postgres',
    database: 'postgres',
    password,
  }))
  try {
    value(await reldb.sql.execute('CREATE TABLE counters (id integer PRIMARY KEY, n integer NOT NULL)'))
    value(await reldb.sql.execute('INSERT INTO counters VALUES (1, 0), (2, 0), (3, 0)'))
    const read = async () => value(await reldb.sql.query('SELECT n FROM counters ORDER BY id')).map(row => row.n)
    const holder = value(await reldb.tx.begin())
    try {
      value(await holder.execute('UPDATE counters SET n = 1 WHERE id = 1'))
      const start = performance.now()
      const other = value(await reldb.tx.begin())
      try {
        value(await other.execute('UPDATE counters SET n = 2 WHERE id = 2'))
        const statement = other.query('SELECT pg_sleep(65)')
        const contenders = Array.from({ length: 6 }, () => reldb.sql.execute('UPDATE counters SET n = 99 WHERE id = 1'))
        await eventually(async () => {
          const row = value(await reldb.sql.get(`SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND cardinality(pg_blocking_pids(pid)) > 0`))
          return row.n === contenders.length
        }, 'six blocked writers', 8000)
        value(await reldb.sql.execute('UPDATE counters SET n = 3 WHERE id = 3'))
        assert.deepEqual(await read(), [0, 0, 3])
        for (const result of await Promise.all(contenders)) {
          assert.equal(result.success, false)
          assert.equal(result.error.cause.code, '55P03')
        }
        t.diagnostic(`六个行锁等待全部结束 ${Math.round(performance.now() - start)} ms`)
        const interrupted = await statement
        assert.equal(interrupted.success, false)
        assert.equal(interrupted.error.cause.code, '57014')
        assert.equal((await other.commit()).success, false)
      }
      finally {
        await other.rollback()
      }
      assert.deepEqual(await read(), [0, 0, 3])
      value(await holder.execute('UPDATE counters SET n = n + 1 WHERE id = 1'))
      assert.ok(performance.now() - start >= 60000)
      value(await holder.commit())
      t.diagnostic(`长事务提交 ${Math.round(performance.now() - start)} ms`)
    }
    finally {
      await holder.rollback()
    }
    assert.deepEqual(await read(), [2, 0, 3])
    value(await reldb.sql.execute('UPDATE counters SET n = n + 1'))
    assert.deepEqual(await read(), [3, 1, 4])
  }
  finally {
    await reldb.close()
  }
})

// 等两个处理器都写完业务数据，再暂停备库回放。此后唯一能写这两行的操作是各自的后台续租。
test('同步备库延迟超过默认锁超时时，两个 Worker 的事件等待本次续租提交且不重放', { timeout: 120000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const { primary, replica, password } = await replicatedPair(t)
  const scope = { tenantId: 'replication', userId: 'worker-owner' }
  const requests = ['east', 'west'].map(nodeId => ({
    scope,
    kind: 'sync.v1',
    nodeId,
    idempotencyKey: nodeId,
    input: nodeId,
  }))
  const workers = requests.map(() => runner.create())
  const start = Promise.withResolvers()
  const ready = new Set()
  const sent = []
  value(await reldb.init({
    type: 'postgresql',
    host: '127.0.0.1',
    port: primary.port,
    user: 'postgres',
    database: 'postgres',
    password,
  }))
  try {
    await sql(primary, 'CREATE EXTENSION pgrowlocks')
    await sql(primary, 'CREATE TABLE effects (id text, node_id text)')
    for (const [i, worker] of workers.entries()) {
      const { nodeId, kind } = requests[i]
      value(await worker.init({ nodeId, leaseMs: 60000 }))
      value(worker.register(kind, async (input, ctx) => {
        value(await reldb.sql.execute('INSERT INTO effects VALUES (?, ?)', [ctx.id, nodeId]))
        ready.add(ctx.id)
        await start.promise
        const result = await ctx.emit({ nodeId })
        sent.push(result.success)
        value(result)
        return input
      }))
    }
    const submit = () => Promise.all(requests.map(async request => value(await workers[0].submit(request)).id))
    const ids = await submit()
    await eventually(() => ids.every(id => ready.has(id)), 'both handlers ready')
    assert.equal(await sql(replica, 'SELECT count(*) FROM effects'), '2')
    await sql(replica, 'SELECT pg_wal_replay_pause()')
    try {
      await eventually(async () => await sql(primary, `SELECT count(DISTINCT e.id)
        FROM pgrowlocks('hai_runner_executions') l
        JOIN hai_runner_executions e ON e.ctid = l.locked_row
        JOIN pg_stat_activity a ON a.pid = ANY(l.pids)
        WHERE e.state = 'running' AND a.wait_event = 'SyncRep' AND a.query = 'COMMIT'`) === '2', 'two pending lease commits', 10000)
      start.resolve()
      await sql(primary, 'SELECT pg_sleep(11)')
      assert.deepEqual(sent, [])
    }
    finally {
      await sql(replica, 'SELECT pg_wal_replay_resume()')
    }
    await eventually(() => sent.length === 2, 'event writes', 10000)
    assert.deepEqual(sent, [true, true])
    for (const [i, id] of ids.entries()) {
      const nodeId = requests[i].nodeId
      await eventually(async () => value(await workers[1].get(scope, id)).status === 'succeeded', 'completed task', 10000)
      const events = value(await workers[1].events(scope, id))
      assert.deepEqual(events.map(event => [event.sequence, event.data]), [
        [
          1,
          { nodeId },
        ],
      ])
    }
    assert.deepEqual(await submit(), ids)
    assert.equal(await sql(replica, 'SELECT count(*) FROM hai_runner_executions WHERE state = \'succeeded\' AND event_sequence = 1'), '2')
    assert.equal(await sql(replica, 'SELECT count(*) FROM effects'), '2')
    assert.equal(await sql(replica, `SELECT count(DISTINCT e.id) FROM effects e
      JOIN hai_runner_executions r ON e.id = r.id AND e.node_id = r.owner_node`), '2')
  }
  finally {
    start.resolve()
    await Promise.all(workers.map(worker => worker.close()))
    await reldb.close()
  }
})
