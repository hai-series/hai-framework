/** 复制到临时应用后只从已构建的公开包入口调用。 */
import assert from 'node:assert/strict'
import process from 'node:process'

async function main() {
  const { core } = await import('@h-ai/core')
  const { reldb } = await import('@h-ai/reldb')
  const { cache } = await import('@h-ai/cache')

  function data(result) {
    assert.equal(result.success, true, result.error?.code)
    return result.data
  }

  function error(result) {
    assert.equal(result.success, false)
    return result.error.code
  }

  assert.equal(error(await cache.kv.get('k')), 'hai:cache:010')
  assert.equal(error(await reldb.sql.get('SELECT 1')), 'hai:reldb:010')
  data(await reldb.init({ type: 'sqlite', database: ':memory:' }))
  try {
    data(await cache.init({ type: 'memory' }))
    const value = data(core.ok(42))
    const row = data(await reldb.sql.get('SELECT ? AS id', [value]))
    data(await reldb.sql.execute('CREATE TABLE items(id INTEGER PRIMARY KEY)'))
    const rejected = await reldb.tx.wrapResult(async (tx) => {
      data(await tx.execute('INSERT INTO items VALUES (?)', [value]))
      return reldb.validateIdentifier('1bad')
    })
    const remaining = data(await reldb.sql.query('SELECT id FROM items')).length
    const insert = {
      sql: 'INSERT INTO items VALUES (?)',
      params: [1],
    }
    const duplicate = await reldb.sql.batch([insert, insert])
    assert.equal(duplicate.success, false)
    assert.equal(duplicate.error.code, 'hai:reldb:007')
    assert.ok(duplicate.error.traceId)

    const options = { nx: true, ex: 60 }
    const writes = [
      data(await cache.kv.set('k', value, options)),
      data(await cache.kv.set('k', 7, options)),
    ]
    const invalidSet = error(await cache.kv.set('k', 99, { ...options, xx: true }))
    const stored = data(await cache.kv.get('k'))
    const swapped = data(await cache.kv.compareAndSwap('k', 42, 43))

    const report = {
      ok: value,
      shared: core.module.requiresSharedState({ NODE_ENV: 'production' }),
      identifiers: [
        core.id.isValidUUID('f47ac10b-58cc-4372-a567-0e02b2c3d479'),
        core.id.isValidNanoId('ab-_', 4),
        reldb.validateIdentifier('orders').success,
      ],
      id: row.id,
      transactionError: error(rejected),
      remaining,
      batchError: [duplicate.error.code, duplicate.error.httpStatus],
      emptyAfterBatch: data(await reldb.sql.get('SELECT id FROM items')) === null,
      writes,
      invalidSet,
      stored,
      swapped,
      ttl: data(await cache.kv.ttl('k')),
      values: data(await cache.kv.mget('k', 'missing')),
      final: data(await cache.kv.get('k')),
    }

    // 非法期限与过期时间点要与既有内存和 Redis 的预校验一致。
    const invalid = [
      { px: 1, ex: 1 },
      { pxat: 1, keepTtl: true },
      { exat: 1, pxat: null },
      { ex: '2' },
      { ex: Number.MAX_SAFE_INTEGER },
      { px: Number.MAX_SAFE_INTEGER },
      { px: 0.5 },
      { px: Number.NaN },
      { px: 0 },
      { px: -1 },
    ]
    for (const options of invalid) {
      assert.equal(error(await cache.kv.set('k', 0, options)), 'hai:cache:016')
      assert.equal(data(await cache.kv.get('k')), 43)
    }
    for (const options of [
      { exat: 1 },
      { pxat: 1 },
    ]) {
      assert.equal(data(await cache.kv.set('past', 0, options)), true)
      assert.equal(data(await cache.kv.ttl('past')), -2)
    }
    for (const options of [
      { ex: 60 },
      { px: 60_000 },
    ]) {
      assert.equal(data(await cache.kv.set('live', 1, options)), true)
      assert.ok(data(await cache.kv.ttl('live')) > 0)
    }
    assert.equal(core.id.isValidUUID('f47ac10b-58cc-5372-a567-0e02b2c3d479'), false)
    assert.equal(core.id.isValidNanoId(core.id.generate()), true)
    assert.equal(core.id.isValidNanoId('ab\uD800', 3), false)
    assert.equal(core.id.isValidNanoId('', 0), true)
    assert.equal(error(reldb.validateIdentifier('a'.repeat(129))), 'hai:reldb:013')
    assert.equal(error(reldb.validateIdentifier('a\u0000')), 'hai:reldb:013')
    process.stdout.write(`RESULT ${JSON.stringify(report)}\n`)
  }
  finally {
    data(await cache.close())
    data(await reldb.close())
  }
}

void main()
