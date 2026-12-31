/** 无定时器的内存限流：生命周期、容量、惰性回收与外部存储所有权。 */
import type { RequestEvent } from '@sveltejs/kit'
import type { MiddlewareContext } from '../src/kit-types.js'
import { core, HaiCommonError } from '@h-ai/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { kit } from '../src/kit-main.js'

function context(key = '127.0.0.1'): MiddlewareContext {
  return {
    event: {
      getClientAddress: () => key,
    } as RequestEvent,
    requestId: 'memory-lifecycle',
  }
}

describe('memory rate limit lifecycle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('限流与存储故障返回统一错误和追踪编号，不公开内部故障详情', async () => {
    const limited = kit.middleware.rateLimit({
      windowMs: 1000,
      maxRequests: 1,
      store: core.access.createMemoryRateLimitStore(),
    })
    const next = vi.fn(async () => new Response())
    await limited(context(), next)
    const denied = await limited(context(), next)
    expect(denied.headers.get('Retry-After')).toBe('1')
    expect(denied.headers.get('X-Trace-Id')).toMatch(/^[a-f0-9]{32}$/)
    expect(await denied.json()).toMatchObject({
      error: {
        code: HaiCommonError.RATE_LIMIT_EXCEEDED.code,
        httpStatus: 429,
        traceId: denied.headers.get('X-Trace-Id'),
      },
    })
    const unavailable = kit.middleware.rateLimit({
      windowMs: 1000,
      maxRequests: 1,
      store: {
        scope: 'shared',
        increment() { throw new Error('private database address') },
      },
    })
    const failure = await unavailable(context(), next)
    expect(failure.status).toBe(503)
    const body = await failure.json()
    expect(body.error).toMatchObject({
      code: HaiCommonError.SERVICE_UNAVAILABLE.code,
      httpStatus: 503,
      traceId: failure.headers.get('X-Trace-Id'),
    })
    expect(JSON.stringify(body)).not.toContain('private database')
    expect(next).toHaveBeenCalledOnce()
  })

  it('重复创建和使用不产生计时器，丢弃引用即可回收', async () => {
    const timers = vi.getTimerCount()
    for (let index = 0; index < 100; index++) {
      const middleware = kit.middleware.rateLimit({
        windowMs: 1000,
        maxRequests: 1,
        store: core.access.createMemoryRateLimitStore(),
      })
      expect((await middleware(context(), async () => new Response())).status).toBe(200)
    }
    expect(vi.getTimerCount()).toBe(timers)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(vi.getTimerCount()).toBe(timers)
  })

  it('容量满时拒绝新 key，保留已有有效计数，过期后按请求回收空间', async () => {
    const store = core.access.createMemoryRateLimitStore()
    for (let index = 0; index < 10_000; index++)
      store.increment(`2001:db8::${index.toString(16)}`, 1000)
    const middleware = kit.middleware.rateLimit({ windowMs: 1000, maxRequests: 1, store })
    const next = vi.fn(async () => new Response())
    expect((await middleware(context('2001:db8:1::1'), next)).status).toBe(503)
    expect(next).not.toHaveBeenCalled()
    expect((await middleware(context('2001:db8::270f'), next)).status).toBe(429)
    await vi.advanceTimersByTimeAsync(1000)
    for (let index = 0; index < 200; index++)
      expect((await middleware(context(`2001:db8:2::${index.toString(16)}`), next)).status).toBe(200)
    expect(store.increment('2001:db8::270f', 1000).count).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('窗口快照不泄漏内部可变状态，活动窗口不被惰性清理提前删除', () => {
    const store = core.access.createMemoryRateLimitStore()
    const original = store.increment('client', 1000)
    original.count = 0
    original.resetAt = 0
    vi.advanceTimersByTime(999)
    expect(store.increment('client', 1000)).toMatchObject({ count: 2, resetAt: Date.now() + 1 })
    vi.advanceTimersByTime(1)
    expect(store.increment('client', 1000).count).toBe(1)
  })

  it('外部注入 store 的关闭与资源生命周期仍由调用者管理', async () => {
    const external = {
      scope: 'shared' as const,
      increment: vi.fn(() => ({ count: 1, resetAt: Date.now() + 1000 })),
      close: vi.fn(),
      stopCleanup: vi.fn(),
    }
    for (let index = 0; index < 100; index++) {
      const middleware = kit.middleware.rateLimit({ windowMs: 1000, maxRequests: 1, store: external })
      await middleware(context(), async () => new Response())
    }
    expect(external.close).not.toHaveBeenCalled()
    expect(external.stopCleanup).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})
