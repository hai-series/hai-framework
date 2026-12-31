/**
 * =============================================================================
 * @h-ai/core - 初始化测试（浏览器）
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { core, HaiCommonError } from '../src/core-index.browser.js'

describe('core.init (browser)', () => {
  it('init 应该可在浏览器环境调用', () => {
    expect(() => core.init({
      logging: { level: 'info' },
    })).not.toThrow()
  })

  it('init 不传参应正常执行', () => {
    expect(() => core.init()).not.toThrow()
  })

  it('init 带 logging 应该配置日志级别', () => {
    core.init({
      logging: { level: 'debug' },
    })
    expect(core.logger.getLevel()).toBe('debug')

    // 恢复
    core.logger.setLevel('info')
  })

  it('init 带 watchConfig 应该输出警告但不崩溃', () => {
    expect(() => core.init({ watchConfig: true })).not.toThrow()
  })

  it('browser config 应保持 API 形态并返回不支持错误', () => {
    expect(core.config.get('app')).toBeUndefined()
    expect(core.config.has('app')).toBe(false)
    expect(core.config.keys()).toEqual([])
    expect(core.config.isWatching('app')).toBe(false)

    const envResult = core.config.loadEnvFiles({ mode: 'dev' })
    expect(envResult.success).toBe(false)
    if (!envResult.success)
      expect(envResult.error.code).toBe(HaiCommonError.SERVICE_UNAVAILABLE.code)

    const loadResult = core.config.load('app', './config/app.yml')
    expect(loadResult.success).toBe(false)
    if (!loadResult.success)
      expect(loadResult.error.code).toBe(HaiCommonError.SERVICE_UNAVAILABLE.code)

    let watchErrorCode: string | number | undefined
    const unwatch = core.config.watch('app', (_cfg, error) => {
      watchErrorCode = error?.code
    })
    expect(watchErrorCode).toBe(HaiCommonError.SERVICE_UNAVAILABLE.code)
    expect(() => unwatch()).not.toThrow()
  })
})

it('没有浏览器 SDK 时同步嵌套的调用共用链路，异步任务之间保持隔离', async () => {
  const ids = await Promise.all(['first', 'second'].map(name => core.tracing.withSpan(name, {}, async () => {
    const outer = core.context.get()
    const headers = new Headers()
    await core.tracing.client('GET', headers, undefined, async () => {
      const current = core.context.get()
      expect(current.traceId).toBe(outer.traceId)
      expect(current.spanId).not.toBe(outer.spanId)
      expect(headers.get('traceparent')).toBe(current.traceparent)
      return new Response()
    })
    expect(core.context.get().traceId).toBeUndefined()
    return outer.traceId
  })))
  expect(ids[0]).not.toBe(ids[1])
})
