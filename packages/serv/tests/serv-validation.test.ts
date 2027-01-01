import type { ServContext } from '../src/serv-context.js'
import { apiContract } from '@h-ai/api-contract'
import { implement, ORPCError } from '@orpc/server'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { serv } from '../src/serv-main.js'
import { localizeZodError, validateInputOrFail } from '../src/serv-validation.js'

describe('serv-validation', () => {
  it('契约校验保留自定义消息，业务 BAD_REQUEST 中的 issues 不触发表单转换', async () => {
    const contract = {
      submit: apiContract.route({ method: 'POST', path: '/submit' })
        .input(z.object({
          name: z.string().min(2, '名称太短'),
        })),
    }
    const router = implement(contract).$context<ServContext>()
    const data = {
      issues: [
        {
          path: ['name'],
          message: '名称已存在',
        },
      ],
    }
    const app = serv.createApp({
      contract,
      procedures: {
        submit: router.submit.handler(() => {
          throw new ORPCError('BAD_REQUEST', { message: '提交失败', data })
        }),
      },
      http: { openapi: false, docs: false },
    })
    const submit = (name: string) => app.request('/api/v1/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-hai-locale': 'en-US' },
      body: JSON.stringify({ name }),
    })
    const invalid = await submit('A')
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({
      success: false,
      error: {
        cause: [
          { field: 'name', message: '名称太短' },
        ],
      },
    })
    const conflict = await submit('Alice')
    expect(conflict.status).toBe(400)
    expect(await conflict.json()).toMatchObject({ code: 'BAD_REQUEST', message: '提交失败', data })
  })

  it.each([
    ['zh-CN', '提交的数据包含当前操作不支持的内容，请刷新页面后重试。'],
    ['en-US', 'The submitted data contains unsupported fields. Refresh the page and try again.'],
    ['ja-JP', '送信データにこの操作で使用できない項目が含まれています。ページを更新して再度お試しください。'],
  ] as const)('严格 schema 的未知字段提示遵循 %s，不暴露内部字段名', (locale, message) => {
    const result = z.strictObject({
      name: z.string(),
    }).safeParse({ name: 'Name', internalField: true })
    if (result.success)
      throw new Error('Expected strict schema rejection')
    expect(localizeZodError(result.error, locale)).toEqual([
      { field: '_', message },
    ])
  })
  it('resolveRequestLocale 应该优先使用 x-hai-locale', () => {
    const locale = serv.resolveRequestLocale({
      'x-hai-locale': 'en-US',
      'accept-language': 'zh-CN,zh;q=0.9',
    })

    expect(locale).toBe('en-US')
  })

  it('resolveRequestLocale 应该把简写 en 规范化为 en-US', () => {
    const locale = serv.resolveRequestLocale({
      'accept-language': 'en,en;q=0.9',
    })

    expect(locale).toBe('en-US')
  })

  it.each([
    { 'aCCePt-LanGuAge': 'fr-FR, zh;q=0, ja;q=0.8' },
    new Headers({ 'Accept-Language': 'fr-FR, zh;q=0, ja;q=0.8' }),
  ])('跳过不支持或被排除的首选语言', (headers) => {
    expect(serv.resolveRequestLocale(headers)).toBe('ja-JP')
  })

  it('普通对象中的显式请求语言也按请求头大小写无关规则匹配', () => {
    expect(serv.resolveRequestLocale({ 'X-Hai-Locale': 'en-US', 'Accept-Language': 'ja' })).toBe('en-US')
  })

  it('localizeZodError 应该本地化 Zod 默认英文错误', () => {
    const result = z.object({
      email: z.string().email(),
    }).safeParse({ email: 'bad' })

    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(localizeZodError(result.error, 'zh-CN')).toEqual([
      { field: 'email', message: '请输入有效的邮箱地址' },
    ])
  })

  it('没有业务消息的 refine 使用请求 locale，不保留 Zod 默认英文', () => {
    const result = z.object({
      key: z.string().refine(() => false),
    }).safeParse({ key: '../private' })
    if (result.success)
      throw new Error('Expected default refinement failure')
    expect(localizeZodError(result.error, 'zh-CN')).toEqual([
      { field: 'key', message: '输入格式无效' },
    ])
    expect(localizeZodError(result.error, 'en-US')).toEqual([
      { field: 'key', message: 'Invalid input format' },
    ])
  })

  it('validateInputOrFail 应该保留 schema 自定义错误消息', () => {
    const result = validateInputOrFail(
      z.object({
        name: z.string().min(3, '名字太短'),
      }),
      { name: 'a' },
      'zh-CN',
    )

    expect(result.success).toBe(false)
    if (result.success)
      return

    expect(result.error.message).toBe('数据验证失败')
    expect(result.error.cause).toEqual([
      { field: 'name', message: '名字太短' },
    ])
  })
})
