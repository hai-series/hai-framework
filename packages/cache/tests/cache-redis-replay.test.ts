import { expect, it } from 'vitest'
import { cache, RedisConfigSchema } from '../src/index.js'
import { acquireRedisContainer } from './helpers/redis-container.js'

it('使用 Redis 续读有界正文，识别裁剪、过期和重复写入', async () => {
  const lease = await acquireRedisContainer()
  const replay = cache.createRedisReplay(RedisConfigSchema.parse({
    type: 'redis',
    host: lease.host,
    port: lease.port,
    keyPrefix: 'agent-test:',
  }), { ttlMs: 1200, maxLength: 2 })
  const key = 'hai:cache:replay:turn'
  try {
    await expect.poll(() => replay.read(key, 0, 2).catch(() => undefined)).toEqual([])
    expect(await replay.append(key, 1, '首段')).toBe(true)
    expect(await replay.append(key, 1, '不能覆盖')).toBe(true)
    expect(await replay.append(key, 3, '缺少第二段')).toBe(false)
    expect(await replay.append(key, 2, '续段')).toBe(true)
    expect(await replay.read(key, 0, 1)).toEqual([
      { sequence: 1, text: '首段' },
    ])
    expect(await replay.read(key, 1, 2)).toEqual([
      { sequence: 2, text: '续段' },
    ])
    expect(await replay.read(key, 9, 2)).toBeNull()
    expect(await replay.append(key, 3, '第三段')).toBe(true)
    expect(await replay.read(key, 0, 2)).toBeNull()
    expect(await replay.read(key, 1, 2)).toEqual([
      { sequence: 2, text: '续段' },
      { sequence: 3, text: '第三段' },
    ])
    await expect.poll(() => replay.read(key, 3, 2), { timeout: 3500 }).toBeNull()
    expect(await replay.append(key, 4, '续写已过期流')).toBe(false)
  }
  finally {
    replay.close()
    await lease.release()
  }
}, 120_000)
