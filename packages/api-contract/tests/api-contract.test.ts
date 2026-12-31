import type { AnyContractRouter } from '@orpc/contract'
import { describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import {
  apiContract,
  HaiErrorSchema,
  IamCurrentUserSchema,
  IamLoginInputSchema,
  IamTokenPairSchema,
  PaginationQuerySchema,
  PaymentCreateOrderInputSchema,
} from '../src/index.js'

describe('@h-ai/api-contract', () => {
  it('公共错误可省略追踪号，提供时必须为非全零的 W3C 链路 ID', () => {
    const error = { code: 404, message: 'Order not found' }
    expect(HaiErrorSchema.safeParse(error).success).toBe(true)
    expect(HaiErrorSchema.safeParse({
      ...error,
      traceId: 'a'.repeat(32),
    }).success).toBe(true)
    for (const traceId of [
      '0'.repeat(32),
      'A'.repeat(32),
      'req-123',
      'a'.repeat(31),
    ]) {
      expect(HaiErrorSchema.safeParse({ ...error, traceId }).success).toBe(false)
    }
  })

  it('分页元数据拒绝负总数、零页码和非整数，允许空页', () => {
    const schema = apiContract.paginatedSchema(z.string())
    const empty = {
      items: [],
      page: 2,
      pageSize: 20,
      total: 0,
    }
    expect(schema.safeParse(empty).success).toBe(true)
    for (const invalid of [
      { page: 0 },
      { total: -1 },
      { total: 0.5 },
      { pageSize: 0 },
      { pageSize: 1.5 },
    ]) {
      expect(schema.safeParse({
        ...empty,
        ...invalid,
      }).success).toBe(false)
    }
  })

  it('apiContract.create 过滤未启用领域', () => {
    const contract = apiContract.create({
      ai: apiContract.ai,
      storage: false,
      payment: undefined,
    })

    expect('ai' in contract).toBe(true)
    expect('storage' in contract).toBe(false)
    expect('payment' in contract).toBe(false)
  })

  it('apiContract.create 启用 iam/storage/ai 三个领域', () => {
    const contract = apiContract.create({ iam: apiContract.iam, storage: apiContract.storage, ai: apiContract.ai })
    expect(contract.iam.auth.login).toBeDefined()
    expect(contract.storage.files.list).toBeDefined()
    expect(contract.ai.chats.createCompletion).toBeDefined()
    expect('payment' in contract).toBe(false)
  })

  it('apiContract.create 按条件启用领域，类型保留可选性及 oRPC router 兼容', () => {
    const compose = (enablePayment: boolean, ai: typeof apiContract.ai | undefined) => apiContract.create({
      iam: apiContract.iam,
      payment: enablePayment ? apiContract.payment : false,
      ai,
      storage: false,
      feedback: undefined,
    })
    const enabled = compose(true, apiContract.ai)
    const disabled = compose(false, undefined)

    expectTypeOf(enabled).toExtend<AnyContractRouter>()
    expectTypeOf(enabled.iam).toEqualTypeOf<typeof apiContract.iam>()
    expectTypeOf(enabled.payment).toEqualTypeOf<typeof apiContract.payment | undefined>()
    expectTypeOf(enabled.ai).toEqualTypeOf<typeof apiContract.ai | undefined>()
    expectTypeOf<Extract<'storage' | 'feedback', keyof typeof enabled>>().toEqualTypeOf<never>()
    expect(enabled.payment).toBe(apiContract.payment)
    expect(enabled.ai).toBe(apiContract.ai)
    expect(Object.keys(disabled)).toEqual(['iam'])
  })

  it('iam 登录输入和 token pair Schema 可校验', () => {
    expect(IamLoginInputSchema.safeParse({ identifier: 'alice', password: 'password123' }).success).toBe(true)
    expect(IamLoginInputSchema.safeParse({ identifier: '', password: 'password123' }).success).toBe(false)

    const tokenPair = IamTokenPairSchema.safeParse({
      accessToken: 'access',
      refreshToken: 'refresh',
      expiresIn: 3600,
      tokenType: 'Bearer',
    })
    expect(tokenPair.success).toBe(true)

    const cookieTokenPair = IamTokenPairSchema.safeParse({
      accessToken: 'access',
      expiresIn: 3600,
      tokenType: 'Bearer',
    })
    expect(cookieTokenPair.success).toBe(true)
  })

  it('iam currentUser 数据同时携带身份资料和服务端访问范围', () => {
    const result = IamCurrentUserSchema.safeParse({
      id: 'u1',
      username: 'alice',
      accountStatus: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      roles: ['admin'],
      permissions: ['user:list'],
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.roles).toEqual(['admin'])
      expect(result.data.permissions).toEqual(['user:list'])
    }

    expect(IamCurrentUserSchema.safeParse({
      id: 'u1',
      username: 'alice',
      accountStatus: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }).success).toBe(false)
  })

  it('storage 和 payment contract 使用明确 OpenAPI 路由', () => {
    expect(routeOf(apiContract.storage.presignedUrls.createDownload)).toEqual({
      method: 'POST',
      path: '/storage/presigned-urls/download',
    })
    expect(routeOf(apiContract.payment.orders.create)).toEqual({
      method: 'POST',
      path: '/payment/orders',
    })
  })

  it('apiContract.route 可定义自定义 contract 路由', () => {
    const custom = apiContract
      .route({
        method: 'POST',
        path: '/custom/ping',
        operationId: 'custom.ping',
        tags: ['custom'],
      })
      .output(apiContract.haiResultSchema(z.object({
        pong: z.boolean(),
      })))

    expect(routeOf(custom)).toEqual({ method: 'POST', path: '/custom/ping' })
    expect(apiContract.pathOf(custom)).toBe('/custom/ping')
  })

  it('payment 创建订单输入 Schema 可校验', () => {
    expect(PaymentCreateOrderInputSchema.safeParse({
      provider: 'wechat',
      userId: 'trusted-openid',
      amount: 100,
      description: '测试商品',
      tradeType: 'jsapi',
    }).success).toBe(true)

    expect(PaymentCreateOrderInputSchema.safeParse({
      provider: 'wechat',
      userId: 'trusted-openid',
      amount: 0,
      description: '测试商品',
      tradeType: 'jsapi',
    }).success).toBe(false)
  })

  it('apiContract.haiResultSchema 形成 success/error 区分联合', () => {
    const schema = apiContract.haiResultSchema(z.object({
      id: z.string(),
    }))

    expect(schema.safeParse({
      success: true,
      data: { id: 'u1' },
    }).success).toBe(true)
    expect(schema.safeParse({
      success: false,
      error: { code: 'iam:001:401', message: 'unauthorized' },
    }).success).toBe(true)

    expect(schema.safeParse({ success: true }).success).toBe(false)
    expect(schema.safeParse({ success: false }).success).toBe(false)
    expect(schema.safeParse({
      success: true,
      data: { id: 1 },
    }).success).toBe(false)
  })

  it('apiContract.voidResultSchema 接受 success+undefined data', () => {
    expect(apiContract.voidResultSchema.safeParse({ success: true, data: undefined }).success).toBe(true)
  })

  it('apiContract.paginatedSchema 校验列表结构与计数', () => {
    const schema = apiContract.paginatedSchema(z.object({
      id: z.string(),
    }))
    expect(schema.safeParse({
      items: [
        { id: 'a' },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    }).success).toBe(true)

    expect(schema.safeParse({
      items: [
        { id: 1 },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    }).success).toBe(false)
  })

  it('paginationQuerySchema 接受空对象并约束分页范围', () => {
    expect(PaginationQuerySchema.safeParse({}).success).toBe(true)
    expect(PaginationQuerySchema.safeParse({ page: 0 }).success).toBe(false)
    expect(PaginationQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false)
    expect(PaginationQuerySchema.safeParse({ page: '2', pageSize: '10' }).success).toBe(true)
  })

  it('storage / ai 关键路由暴露正确的 OpenAPI 方法', () => {
    expect(routeOf(apiContract.storage.files.delete)).toMatchObject({ method: 'DELETE' })
    expect(routeOf(apiContract.storage.files.list)).toMatchObject({ method: 'GET' })
    expect(routeOf(apiContract.ai.chats.createCompletion)).toMatchObject({
      method: 'POST',
      path: '/ai/chats/completions',
    })
  })
})

function routeOf(procedure: unknown): { method: string, path: string } {
  const contractProcedure = procedure as { '~orpc'?: { route?: { method?: string, path?: string } } }
  return {
    method: contractProcedure['~orpc']?.route?.method ?? '',
    path: contractProcedure['~orpc']?.route?.path ?? '',
  }
}
