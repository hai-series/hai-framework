/** 测量真实公开接口，预热三轮后取十三轮的中位数。 */
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'

function data(result) {
  if (!result.success)
    throw new Error(result.error.code)
  return result.data
}

async function measure(name, count, run) {
  const times = []
  for (let round = 0; round < 16; round++) {
    const start = performance.now()
    const result = await run(count)
    const elapsed = performance.now() - start
    assert.ok(result > 0)
    if (round >= 3)
      times.push(elapsed * 1e6 / count)
  }
  times.sort((a, b) => a - b)
  process.stdout.write(`${name} ${Math.round(times[6])} ns/op\n`)
}

async function main() {
  const keys = Array.from({ length: 256 }, (_, i) => `pilot_key_${i}`)
  const ids = Array.from({ length: 256 }, () => core.id.uuid())
  try {
    data(await reldb.init({ type: 'sqlite', database: ':memory:' }))
    data(await cache.init({ type: 'memory' }))
    await measure('core.id.isValidUUID', 200_000, (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += Number(core.id.isValidUUID(ids[i & 255]))
      return sum
    })
    await measure('reldb.validateIdentifier', 200_000, (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += Number(reldb.validateIdentifier(keys[i & 255]).success)
      return sum
    })
    // 输入集合大于标识符缓存，单独测量绝大部分调用都要跨语言校验时的成本。
    const rotating = Array.from({ length: 4096 }, (_, i) => `pilot_key_${i}`)
    await measure('reldb.identifier(4096)', 200_000, (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += Number(reldb.validateIdentifier(rotating[i & 4095]).success)
      return sum
    })
    await measure('cache.kv.set(px)', 15_000, async (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += Number(data(await cache.kv.set(keys[i & 255], 42, { px: 60_000 })))
      return sum
    })
    await measure('cache.kv.get', 15_000, async (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += data(await cache.kv.get(keys[i & 255]))
      return sum
    })
    const sample = {
      id: 42,
      tags: ['admin', '中文'],
      active: true,
    }
    await measure('cache.kv.object', 6000, async (count) => {
      let sum = 0
      for (let i = 0; i < count; i++) {
        const key = keys[i & 255]
        data(await cache.kv.set(key, sample))
        sum += data(await cache.kv.get(key)).id
      }
      return sum
    })
    await measure('core.array.unique(256)', 1500, (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += core.array.unique(keys).length
      return sum
    })
    await measure('reldb.sql.get', 3_000, async (count) => {
      let sum = 0
      for (let i = 0; i < count; i++)
        sum += data(await reldb.sql.get('SELECT ? AS id', [42])).id
      return sum
    })
  }
  finally {
    data(await cache.close())
    data(await reldb.close())
  }
}

void main()
