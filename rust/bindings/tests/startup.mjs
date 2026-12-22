/** 从首次导入到三个服务端模块首次使用。每次采样由新的 Node 进程执行。 */
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import process from 'node:process'

function data(result) {
  assert.ok(result.success, result.error?.code)
  return result.data
}

async function main() {
  const start = performance.now()
  const { core } = await import('@h-ai/core')
  const { reldb } = await import('@h-ai/reldb')
  const { cache } = await import('@h-ai/cache')
  const loaded = performance.now()
  try {
    const limit = core.access.createMemoryRateLimitStore()
    assert.equal((await limit.increment('caller', 1000)).count, 1)
    data(await cache.init({ type: 'memory' }))
    data(await cache.kv.set('id', core.id.uuid()))
    assert.ok(core.id.isValidUUID(data(await cache.kv.get('id'))))
    data(await reldb.init({ type: 'sqlite', database: ':memory:' }))
    assert.deepEqual(data(await reldb.schemaColumns('missing')), [])
    assert.equal(data(await reldb.sql.get('SELECT ? AS id', [42])).id, 42)
    const ready = performance.now()
    process.stdout.write(`startup imports=${(loaded - start).toFixed(2)}ms firstUse=${(ready - loaded).toFixed(2)}ms total=${(ready - start).toFixed(2)}ms rss=${process.memoryUsage().rss}\n`)
  }
  finally {
    data(await cache.close())
    data(await reldb.close())
  }
}

void main()
