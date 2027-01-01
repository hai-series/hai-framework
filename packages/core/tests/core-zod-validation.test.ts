/**
 * =============================================================================
 * @h-ai/core - zodValidation 测试
 * =============================================================================
 */

import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { core } from '../src/index.js'

describe('core.zodValidation', () => {
  it('跳过非 issue 输入，支持 Zod 的 Symbol 字段路径', () => {
    expect(core.zodValidation.mapZodErrorToFormErrors({ issues: {} }, key => key)).toEqual([])
    const field = Symbol('field')
    const parsed = z.custom(() => false, {
      path: [field],
    }).safeParse('invalid')
    if (parsed.success)
      throw new Error('Expected custom schema rejection')
    expect(core.zodValidation.mapZodErrorToFormErrors({
      issues: [null, {}, ...parsed.error.issues],
    }, key => key)).toEqual([
      { field: 'Symbol(field)', message: 'validationInvalid' },
    ])
  })

  it('严格 schema 的未知字段使用安全消息键，保留显式自定义消息', () => {
    const result = z.strictObject({
      name: z.string(),
    }).safeParse({ name: 'Name', internalField: true })
    if (result.success)
      throw new Error('Expected strict schema rejection')
    expect(core.zodValidation.mapZodErrorToFormErrors(result.error, key => key)).toEqual([
      { field: '_', message: 'validationUnexpectedFields' },
    ])
    expect(core.zodValidation.mapZodErrorToFormErrors({
      issues: [
        { path: [], code: 'unrecognized_keys', message: '请使用当前版本表单提交' },
      ],
    }, key => key)).toEqual([
      { field: '_', message: '请使用当前版本表单提交' },
    ])
  })

  it('只读取 issues，保留显式英文消息并翻译默认的格式错误', () => {
    const parsed = z.object({
      code: z.string().min(4, 'Too small: use your order number'),
      date: z.iso.date(),
      name: z.string(),
      role: z.enum(['admin', 'reader']),
    }).safeParse({ code: '1', date: 'not-a-date', role: 'other' })
    if (parsed.success)
      throw new Error('Expected form rejection')
    expect(core.zodValidation.mapZodErrorToFormErrors(parsed.error, key => key)).toEqual([
      { field: 'code', message: 'Too small: use your order number' },
      { field: 'date', message: 'validationInvalid' },
      { field: 'name', message: 'validationRequired' },
      { field: 'role', message: 'validationEnum' },
    ])
    expect(core.zodValidation.mapZodErrorToFormErrors({ errors: parsed.error.issues }, key => key)).toEqual([])
  })

  it('接收已序列化的异常时保留自定义类型提示，忽略无法格式化的枚举值', () => {
    const message = 'Invalid input: expected string, received an unknown country code'
    const issues = [
      {
        code: 'invalid_type',
        expected: 'string',
        message,
        path: ['country'],
      },
      {
        code: 'invalid_value',
        values: [
          Object.create(null),
        ],
        message: 'Unknown region',
        path: ['region'],
      },
    ]
    expect(core.zodValidation.mapZodErrorToFormErrors({ issues }, key => key)).toEqual([
      { field: 'country', message },
      { field: 'region', message: 'Unknown region' },
    ])
  })

  it('应只暴露最小必要 API', () => {
    expect(Object.keys(core.zodValidation).sort()).toEqual([
      'createPrefixedZodMessageGetter',
      'mapZodErrorToFormErrors',
    ])
  })

  it('createPrefixedZodMessageGetter 应该自动派生带前缀的消息 key', () => {
    const calls: Array<{ key: string, params?: Record<string, string | number> }> = []

    const getMessage = core.zodValidation.createPrefixedZodMessageGetter<string>(
      'serv',
      (messageKey, params) => {
        calls.push({ key: messageKey, params })
        return `${messageKey}:${params?.min ?? ''}`
      },
    )

    expect(getMessage('validationStringMin', { min: 3 })).toBe('serv_validationStringMin:3')
    expect(calls).toEqual([
      {
        key: 'serv_validationStringMin',
        params: { min: 3 },
      },
    ])
  })

  it('mapZodErrorToFormErrors 应该保留自定义消息并把全局错误映射到 _ 字段', () => {
    const errors = core.zodValidation.mapZodErrorToFormErrors(
      {
        issues: [
          {
            path: [],
            message: '全局错误',
          },
        ],
      },
      () => '不应被使用',
    )

    expect(errors).toEqual([
      { field: '_', message: '全局错误' },
    ])
  })
})
