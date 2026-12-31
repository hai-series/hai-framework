import type { ServProcedureHandler } from '../src/pipelines/serv-pipeline-types.js'
import type { ServContext } from '../src/serv-context.js'
import { audit } from '@h-ai/audit'
import { core, HaiCommonError } from '@h-ai/core'
import { describe, expect, it, vi } from 'vitest'
import { mapHaiError } from '../src/pipelines/serv-pipeline-helper.js'

const logger = core.logger.child({ module: 'serv-test' })

function makeContext(): ServContext {
  return {
    requestId: 'req-1',
    traceId: '0123456789abcdef0123456789abcdef',
    locale: 'zh-CN',
    request: new Request('https://test.local'),
    logger,
  }
}

function callHandler<TInput, TOutput>(
  handler: ServProcedureHandler<TInput, TOutput>,
  input: TInput,
) {
  const options = {
    input,
    context: makeContext(),
    path: ['test'],
    procedure: undefined,
    signal: undefined,
    lastEventId: undefined,
    errors: {},
  } as Parameters<typeof handler>[0]

  return handler(options)
}

describe('pipeline.orpc', () => {
  it.each([
    undefined,
    200,
    399,
    600,
    1.5,
    Number.NaN,
    401,
    403,
    500,
  ])('审计使用归一化的失败状态 %s', async (httpStatus) => {
    const initialized = vi.spyOn(audit, 'isInitialized', 'get').mockReturnValue(true)
    const capture = vi.spyOn(audit, 'capture').mockResolvedValue(core.err(HaiCommonError.INTERNAL_ERROR))
    const log = vi.spyOn(logger, 'error').mockImplementation(() => {})
    const debug = vi.spyOn(logger, 'debug').mockImplementation(() => {})
    try {
      const handler = mapHaiError<unknown, never>(async () => ({
        success: false,
        error: { code: 'test:failure', message: 'Private failure', httpStatus },
      }))
      const result = await callHandler(handler, undefined)
      expect(result.success).toBe(false)
      if (result.success)
        return
      const status = httpStatus === 401 || httpStatus === 403
        ? httpStatus
        : 500
      expect(result.error.httpStatus).toBe(status)
      if (status >= 500) {
        expect(log).toHaveBeenCalledWith('Procedure failed', expect.objectContaining({ status, traceId: '0123456789abcdef0123456789abcdef' }))
        expect(debug).not.toHaveBeenCalled()
      }
      else {
        expect(log.mock.calls.filter(([message]) => message === 'Procedure failed')).toHaveLength(0)
        expect(debug).toHaveBeenCalledWith('Procedure failed', { status, traceId: '0123456789abcdef0123456789abcdef', errorCode: 'test:failure' })
      }
      expect(capture).toHaveBeenCalledWith(expect.objectContaining({
        outcome: status === 401 || status === 403
          ? 'denied'
          : 'failure',
        details: expect.objectContaining({ status }),
      }), expect.anything())
    }
    finally {
      initialized.mockRestore()
      capture.mockRestore()
      log.mockRestore()
      debug.mockRestore()
    }
  })

  it('未选用审计时业务正常执行且不调用未初始化的采集器', async () => {
    expect(audit.isInitialized).toBe(false)
    const capture = vi.spyOn(audit, 'capture')
    try {
      expect(await callHandler(mapHaiError(async () => core.ok('business')), undefined)).toEqual(core.ok('business'))
      expect(capture).not.toHaveBeenCalled()
    }
    finally { capture.mockRestore() }
  })
  it('mapHaiError converts thrown errors into HaiResult', async () => {
    const handler = mapHaiError<unknown, never>(async () => {
      throw new Error('boom')
    })

    const result = await callHandler(handler, undefined)
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toContain('common')
      expect(result.error.message).toBe('内部错误 (traceId: 0123456789abcdef0123456789abcdef)')
    }
  })
})
