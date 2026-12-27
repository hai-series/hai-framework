import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { expect, it, vi } from 'vitest'
import * as data from '#lib/server/data.js'
import { startTurnFinalizer } from '#lib/server/workspace.js'
import { acquireRedisContainer } from '../../../packages/cache/tests/helpers/redis-container.js'
import { GET } from '../src/routes/api/runner/ready/+server.js'

it.each([1, 2, 4])('同一批待处理记录在 %i 个副本只扫描一次，退出后可立即接管', async (count) => {
  const initialized = await cache.init({ type: 'memory' })
  expect(initialized.success).toBe(true)
  const scan = vi.spyOn(data, 'pendingTurns').mockResolvedValue([])
  const stops = Array.from({ length: count }, () => startTurnFinalizer())
  try {
    await vi.waitFor(() => expect(scan).toHaveBeenCalledTimes(1))
    await Promise.all(stops.map(stop => stop()))
    const replacement = startTurnFinalizer()
    stops.push(replacement)
    await vi.waitFor(() => expect(scan).toHaveBeenCalledTimes(2))
  }
  finally {
    await Promise.all(stops.map(stop => stop()))
    scan.mockRestore()
    await cache.close()
  }
})

it('真实 Redis 丢失旧扫描者后只接管一次，缓存不可用时探针拒绝接流', async () => {
  const lease = await acquireRedisContainer()
  const scan = vi.spyOn(data, 'pendingTurns').mockResolvedValue([])
  const stops: Array<() => Promise<void>> = []
  try {
    vi.spyOn(core.config, 'get').mockImplementation(name => name === 'runner'
      ? { nodeId: 'worker-ready', executor: false }
      : {})
    expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
    expect((await cache.init({ type: 'redis', host: lease.host, port: lease.port })).success).toBe(true)
    expect((await GET()).status).toBe(200)
    // 模拟退出进程遗留的 Redis 锁，不调用 release。
    const acquired = await cache.lock.acquire('hai:agent:turn-finalizer', { ttl: 1 })
    expect(acquired.success && acquired.data).toBeTruthy()
    stops.push(startTurnFinalizer(), startTurnFinalizer())
    await new Promise(resolve => setTimeout(resolve, 200))
    expect(scan).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(scan).toHaveBeenCalledTimes(1), { timeout: 4000 })
    await Promise.all(stops.map(stop => stop()))
    expect((await cache.close()).success).toBe(true)
    expect((await GET()).status).toBe(503)
  }
  finally {
    await Promise.all(stops.map(stop => stop()))
    vi.restoreAllMocks()
    await cache.close()
    await reldb.close()
    await lease.release()
  }
}, 120000)
