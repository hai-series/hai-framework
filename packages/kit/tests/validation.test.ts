/**
 * =============================================================================
 * @h-ai/kit - Validation 测试
 * =============================================================================
 */

import { HaiErrorSchema } from '@h-ai/api-contract'
import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { setAllModulesLocale } from '../src/kit-i18n.js'
import { validateForm, validateFormOrFail, validateParams, validateParamsOrFail, validateQuery, validateQueryOrFail } from '../src/kit-validation.js'

afterEach(() => {
  setAllModulesLocale('zh-CN')
})

describe('validateForm', () => {
  it('异步校验支持成功与字段错误，规则自身抛错不误报正文错误', async () => {
    const request = () => new Request('https://test.invalid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"name":"Lisa"}',
    })
    expect(await validateForm(request(), z.object({
      name: z.string().refine(async () => true),
    }))).toMatchObject({
      valid: true,
      data: { name: 'Lisa' },
    })
    expect(await validateForm(request(), z.object({
      name: z.string().refine(async () => false, 'taken'),
    }))).toMatchObject({
      valid: false,
      errors: [
        { field: 'name', message: 'taken' },
      ],
    })
    const unavailable = new Error('unavailable')
    await expect(validateForm(request(), z.object({
      name: z.string().refine(async () => { throw unavailable }),
    }))).rejects.toBe(unavailable)
  })

  it.each([
    ['zh-CN', '提交的数据包含当前操作不支持的内容，请刷新页面后重试。'],
    ['en-US', 'The submitted data contains unsupported fields. Refresh the page and try again.'],
    ['ja-JP', '送信データにこの操作で使用できない項目が含まれています。ページを更新して再度お試しください。'],
  ] as const)('严格表单的未知字段提示遵循 %s，不暴露内部字段名', async (locale, message) => {
    setAllModulesLocale(locale)
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Name', internalField: true }),
    })
    const result = await validateForm(request, z.strictObject({
      name: z.string(),
    }))
    expect(result).toEqual({
      valid: false,
      errors: [
        { field: '_', message },
      ],
    })
  })

  const userSchema = z.object({
    name: z.string().min(1),
    email: z.string().email(),
    age: z.coerce.number().min(0).optional(),
  })

  it('应该验证 JSON 请求体', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'John', email: 'john@example.com' }),
    })

    const result = await validateForm(request, userSchema)

    expect(result.valid).toBe(true)
    expect(result.data).toEqual({ name: 'John', email: 'john@example.com' })
    expect(result.errors).toEqual([])
  })

  it('应该返回验证错误', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', email: 'invalid' }),
    })

    const result = await validateForm(request, userSchema)

    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    // 空字符串会触发 min(1) 错误，无效邮箱会触发 email 错误
  })

  it('应该将 Zod 默认英文错误本地化', async () => {
    setAllModulesLocale('zh-CN')
    const schema = z.object({
      password: z.string().min(8),
    })
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: '123' }),
    })

    const result = await validateForm(request, schema)

    expect(result.valid).toBe(false)
    expect(result.errors[0]).toEqual({
      field: 'password',
      message: '至少输入 8 个字符',
    })
  })

  it('应该保留 Schema 自定义错误消息', async () => {
    setAllModulesLocale('zh-CN')
    const schema = z.object({
      username: z.string().min(3, '用户名太短'),
    })
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'a' }),
    })

    const result = await validateForm(request, schema)

    expect(result.valid).toBe(false)
    expect(result.errors[0]).toEqual({
      field: 'username',
      message: '用户名太短',
    })
  })

  it('应该把 schema 级全局错误映射到 _ 字段', async () => {
    setAllModulesLocale('zh-CN')
    const schema = z.object({
      start: z.coerce.number(),
      end: z.coerce.number(),
    }).refine(data => data.start < data.end, {
      message: '开始时间必须早于结束时间',
    })

    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start: 10, end: 3 }),
    })

    const result = await validateForm(request, schema)

    expect(result.valid).toBe(false)
    expect(result.errors[0]).toEqual({
      field: '_',
      message: '开始时间必须早于结束时间',
    })
  })

  it('应该验证 FormData', async () => {
    const formData = new FormData()
    formData.append('name', 'John')
    formData.append('email', 'john@example.com')
    formData.append('age', '25')

    const request = new Request('http://localhost', {
      method: 'POST',
      body: formData,
    })

    const result = await validateForm(request, userSchema)

    expect(result.valid).toBe(true)
    expect(result.data?.name).toBe('John')
    expect(result.data?.age).toBe(25)
  })

  it('应该处理不支持的 content-type', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'plain text',
    })

    const result = await validateForm(request, userSchema)

    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0].field).toBe('_')
  })
})

describe('validateQuery', () => {
  const querySchema = z.object({
    page: z.coerce.number().min(1).default(1),
    limit: z.coerce.number().min(1).max(100).default(10),
    search: z.string().optional(),
  })

  it('应该验证查询参数', () => {
    const url = new URL('http://localhost?page=2&limit=20&search=test')

    const result = validateQuery(url, querySchema)

    expect(result.valid).toBe(true)
    expect(result.data).toEqual({ page: 2, limit: 20, search: 'test' })
  })

  it('应该使用默认值', () => {
    const url = new URL('http://localhost')

    const result = validateQuery(url, querySchema)

    expect(result.valid).toBe(true)
    expect(result.data?.page).toBe(1)
    expect(result.data?.limit).toBe(10)
  })

  it('应该返回验证错误', () => {
    // 使用一个更严格的 schema 来确保产生错误
    const strictSchema = z.object({
      page: z.coerce.number().min(1),
      limit: z.coerce.number().min(1).max(100),
    })
    const url = new URL('http://localhost?page=0&limit=200')

    const result = validateQuery(url, strictSchema)

    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })
})

describe('validateParams', () => {
  const paramsSchema = z.object({
    id: z.string().uuid(),
    slug: z.string().min(1),
  })

  it('应该验证路径参数', () => {
    const params = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      slug: 'hello-world',
    }

    const result = validateParams(params, paramsSchema)

    expect(result.valid).toBe(true)
    expect(result.data).toEqual(params)
  })

  it('应该返回验证错误', () => {
    const params = {
      id: 'not-a-uuid',
      slug: '',
    }

    const result = validateParams(params, paramsSchema)

    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })
})

// =============================================================================
// OrFail 变体
// =============================================================================

describe('validateFormOrFail', () => {
  it('允许校验器有意将成功结果转换为 undefined', async () => {
    const request = new Request('https://test.invalid', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    const schema = z.object({}).transform(async () => undefined)
    await expect(validateFormOrFail(request, schema)).resolves.toBeUndefined()
  })

  const schema = z.object({
    name: z.string().min(1),
    email: z.string().email(),
  })

  it('校验通过时返回数据', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'John', email: 'john@example.com' }),
    })

    const data = await validateFormOrFail(request, schema)
    expect(data).toEqual({ name: 'John', email: 'john@example.com' })
  })

  it('校验失败时 throw 400 Response', async () => {
    const request = new Request('http://localhost', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', email: 'invalid' }),
    })

    try {
      await validateFormOrFail(request, schema)
      expect.fail('Should have thrown')
    }
    catch (error) {
      expect(error).toBeInstanceOf(Response)
      expect((error as Response).status).toBe(400)
      if (error instanceof Response) {
        const body = await error.json()
        expect(HaiErrorSchema.parse(body.error).cause).toEqual([
          {
            field: 'name',
            message: expect.any(String),
          },
          {
            field: 'email',
            message: expect.any(String),
          },
        ])
      }
    }
  })
})

describe('validateQueryOrFail', () => {
  const schema = z.object({
    page: z.coerce.number().min(1),
    limit: z.coerce.number().min(1).max(100),
  })

  it('校验通过时返回数据', () => {
    const url = new URL('http://localhost?page=2&limit=50')
    const data = validateQueryOrFail(url, schema)
    expect(data).toEqual({ page: 2, limit: 50 })
  })

  it('校验失败时 throw 400 Response', () => {
    const url = new URL('http://localhost?page=0&limit=200')

    expect(() => validateQueryOrFail(url, schema)).toThrow()
    try {
      validateQueryOrFail(url, schema)
    }
    catch (error) {
      expect(error).toBeInstanceOf(Response)
      expect((error as Response).status).toBe(400)
    }
  })
})

describe('validateParamsOrFail', () => {
  const schema = z.object({
    id: z.string().uuid(),
  })

  it('校验通过时返回数据', () => {
    const params = { id: '550e8400-e29b-41d4-a716-446655440000' }
    const data = validateParamsOrFail(params, schema)
    expect(data).toEqual(params)
  })

  it('校验失败时 throw 400 Response', () => {
    const params = { id: 'not-a-uuid' }

    expect(() => validateParamsOrFail(params, schema)).toThrow()
    try {
      validateParamsOrFail(params, schema)
    }
    catch (error) {
      expect(error).toBeInstanceOf(Response)
      expect((error as Response).status).toBe(400)
    }
  })
})
