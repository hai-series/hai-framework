/** 在独立 Docker 网络中切换 PostgreSQL 同步备库，模拟已隔离旧主的发布控制器。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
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

test('主库宕机后只保留已确认事务，原连接池可在新主继续写入并恢复同步副本', { timeout: 160000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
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
    await sql(primary, 'ALTER SYSTEM SET synchronous_standby_names = \'*\'')
    await sql(primary, 'SELECT pg_reload_conf()')
    const synchronous = node => eventually(async () => await sql(node, 'SELECT count(*) FROM pg_stat_replication WHERE sync_state = \'sync\' AND state = \'streaming\'') === '1', 'synchronous replication')
    await synchronous(primary)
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
