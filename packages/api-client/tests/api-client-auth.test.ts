/**
 * @h-ai/api-client — Token 管理测试
 */

import { describe, expect, it, vi } from 'vitest'
import { createTokenManager } from '../src/api-client-auth.js'
import { apiClient } from '../src/index.js'

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((accept) => {
    resolve = accept
  })
  return { promise, resolve }
}

function tokenPair(name: string) {
  return {
    accessToken: `${name}-access`,
    refreshToken: `${name}-refresh`,
    expiresIn: 3600,
    tokenType: 'Bearer' as const,
  }
}

describe('apiClient.tokenStorage.memory', () => {
  it('存取 Token', async () => {
    const storage = apiClient.tokenStorage.memory()

    await storage.setAccessToken('access-123')
    await storage.setRefreshToken('refresh-456')

    expect(await storage.getAccessToken()).toBe('access-123')
    expect(await storage.getRefreshToken()).toBe('refresh-456')
  })

  it('clear 清空所有 Token', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setAccessToken('a')
    await storage.setRefreshToken('r')

    await storage.clear()

    expect(await storage.getAccessToken()).toBeNull()
    expect(await storage.getRefreshToken()).toBeNull()
  })
})

describe('createTokenManager', () => {
  it('读取刷新凭据超时也能解除去重，迟到的读取不能发起请求', async () => {
    vi.useFakeTimers()
    const read = deferred<string>()
    try {
      const storage = apiClient.tokenStorage.memory()
      await storage.setRefreshToken('original')
      vi.spyOn(storage, 'getRefreshToken').mockReturnValueOnce(read.promise)
      const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
        success: true,
        data: tokenPair('next'),
      }))
      const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', request, undefined, 20)
      const completed = vi.fn()
      const pending = manager.refresh().then(completed)
      await vi.advanceTimersByTimeAsync(21)
      expect(completed).toHaveBeenCalledWith(null)
      expect(await manager.refresh()).toEqual(tokenPair('next'))
      read.resolve('old')
      await pending
      await vi.advanceTimersByTimeAsync(0)
      expect(request).toHaveBeenCalledTimes(1)
    }
    finally {
      read.resolve('old')
      vi.useRealTimers()
    }
  })

  it.each(['fetch', 'json'])('刷新 %s 忽略取消时仍按时释放等待者且拒收迟到结果', async (stage) => {
    vi.useFakeTimers()
    const late = deferred<void>()
    try {
      const storage = apiClient.tokenStorage.memory()
      await storage.setRefreshToken('original')
      const request = vi.fn<typeof fetch>().mockImplementationOnce(async () => {
        const response = Response.json({
          success: true,
          data: tokenPair('late'),
        })
        if (stage === 'fetch') {
          await late.promise
        }
        else {
          vi.spyOn(response, 'json').mockImplementation(async () => {
            await late.promise
            return {
              success: true,
              data: tokenPair('late'),
            }
          })
        }
        return response
      }).mockResolvedValueOnce(Response.json({
        success: true,
        data: tokenPair('next'),
      }))
      const failed = vi.fn()
      const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', request, failed, 20)
      const completed = vi.fn()
      const pending = Promise.all([
        manager.refresh(),
        manager.refresh(),
      ]).then(completed)
      await vi.advanceTimersByTimeAsync(21)
      expect(request).toHaveBeenCalledTimes(1)
      expect(completed).toHaveBeenCalledWith([null, null])
      expect(await storage.getRefreshToken()).toBe('original')
      expect(failed).not.toHaveBeenCalled()
      expect(await manager.refresh()).toEqual(tokenPair('next'))
      late.resolve()
      await pending
      await vi.advanceTimersByTimeAsync(0)
      expect(await storage.getRefreshToken()).toBe('next-refresh')
    }
    finally {
      late.resolve()
      vi.useRealTimers()
    }
  })

  it('替换账号时未提供 refreshToken 不保留旧账号的刷新凭据', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-account-refresh')
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', vi.fn())

    await manager.setTokens({ accessToken: 'new-account-access', expiresIn: 3600, tokenType: 'Bearer' })

    expect(await storage.getAccessToken()).toBe('new-account-access')
    expect(await storage.getRefreshToken()).toBeNull()
  })

  it('退出后丢弃在途刷新结果并取消请求', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-refresh')
    const response = deferred<Response>()
    const mockFetch = vi.fn<typeof fetch>().mockReturnValue(response.promise)
    const onRefreshed = vi.fn()
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)
    manager.onTokenRefreshed(onRefreshed)

    const pending = manager.refresh()
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledOnce())
    await manager.clear()
    expect(mockFetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
    // 自定义 fetch 即使忽略取消，迟到响应也不能恢复会话。
    response.resolve(Response.json({
      data: tokenPair('old'),
    }))

    expect(await pending).toBeNull()
    expect(await storage.getAccessToken()).toBeNull()
    expect(await storage.getRefreshToken()).toBeNull()
    expect(onRefreshed).not.toHaveBeenCalled()
    expect(onFailed).not.toHaveBeenCalled()
  })

  it.each([200, 401])('切换账号后忽略旧刷新响应（HTTP %s）', async (status) => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-refresh')
    const response = deferred<Response>()
    const mockFetch = vi.fn<typeof fetch>().mockReturnValue(response.promise)
    const onRefreshed = vi.fn()
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)
    manager.onTokenRefreshed(onRefreshed)

    const pending = manager.refresh()
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledOnce())
    await manager.setTokens(tokenPair('new-account'))
    response.resolve(status === 200
      ? Response.json({
          data: tokenPair('old'),
        })
      : new Response(null, { status }))

    expect(await pending).toBeNull()
    expect(await storage.getAccessToken()).toBe('new-account-access')
    expect(await storage.getRefreshToken()).toBe('new-account-refresh')
    expect(onRefreshed).not.toHaveBeenCalled()
    expect(onFailed).not.toHaveBeenCalled()
  })

  it.each(['clear', 'setTokens'] as const)('刷新已经开始异步写入时，后续 %s 仍是最终状态', async (operation) => {
    const memory = apiClient.tokenStorage.memory()
    await memory.setRefreshToken('old-refresh')
    const writeStarted = deferred<void>()
    const releaseWrite = deferred<void>()
    const storage = {
      ...memory,
      async setAccessToken(token: string) {
        if (token === 'old-access') {
          writeStarted.resolve()
          await releaseWrite.promise
        }
        await memory.setAccessToken(token)
      },
    }
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      data: tokenPair('old'),
    }))
    const onRefreshed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)
    manager.onTokenRefreshed(onRefreshed)

    const pending = manager.refresh()
    await writeStarted.promise
    const mutation = operation === 'clear'
      ? manager.clear()
      : manager.setTokens(tokenPair('new-account'))
    releaseWrite.resolve()
    await mutation

    expect(await pending).toBeNull()
    expect(await memory.getAccessToken()).toBe(operation === 'clear'
      ? null
      : 'new-account-access')
    expect(await memory.getRefreshToken()).toBe(operation === 'clear'
      ? null
      : 'new-account-refresh')
    expect(onRefreshed).not.toHaveBeenCalled()
  })

  it('旧刷新结束时不会清除新账号刷新请求的去重状态', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-refresh')
    const oldResponse = deferred<Response>()
    const newResponse = deferred<Response>()
    const mockFetch = vi.fn<typeof fetch>()
      .mockReturnValueOnce(oldResponse.promise)
      .mockReturnValueOnce(newResponse.promise)
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)

    const oldRefresh = manager.refresh()
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1))
    await manager.setTokens(tokenPair('new-account'))
    const newRefresh = manager.refresh()
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2))
    oldResponse.resolve(Response.json({
      data: tokenPair('old'),
    }))
    expect(await oldRefresh).toBeNull()
    const duplicateRefresh = manager.refresh()
    newResponse.resolve(Response.json({
      data: tokenPair('new-refreshed'),
    }))

    expect(await newRefresh).toEqual(tokenPair('new-refreshed'))
    expect(await duplicateRefresh).toEqual(tokenPair('new-refreshed'))
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('refresh 成功后更新存储并通知回调', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-refresh')

    const newTokens = {
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresIn: 3600,
      tokenType: 'Bearer' as const,
    }

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: newTokens }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const callback = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)
    manager.onTokenRefreshed(callback)

    const result = await manager.refresh()

    expect(result).toEqual(newTokens)
    expect(await storage.getAccessToken()).toBe('new-access')
    expect(await storage.getRefreshToken()).toBe('new-refresh')
    expect(callback).toHaveBeenCalledWith(newTokens)
  })

  it('refresh 支持 HaiResult tokens 包装格式', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('old-refresh')

    const newTokens = {
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresIn: 3600,
      tokenType: 'Bearer' as const,
    }

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        success: true,
        data: { tokens: newTokens },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)
    const result = await manager.refresh()

    expect(result).toEqual(newTokens)
    expect(await storage.getAccessToken()).toBe('new-access')
    expect(await storage.getRefreshToken()).toBe('new-refresh')
  })

  it('无 refreshToken 时刷新失败', async () => {
    const storage = apiClient.tokenStorage.memory()
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', vi.fn(), onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).toHaveBeenCalled()
  })

  it('refresh 接口 401 时清空存储并触发失败回调', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('expired-token')

    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).toHaveBeenCalled()
    expect(await storage.getRefreshToken()).toBeNull()
  })

  it.each([
    { status: 429 },
    { status: 408 },
    { status: 409 },
    { status: 200, bodyStatus: 429 },
  ])('刷新受阻（HTTP $status，业务状态 $bodyStatus）时保留凭据供下一次轮换', async ({ status, bodyStatus }) => {
    const storage = apiClient.tokenStorage.memory()
    const current = tokenPair('current')
    const rotated = tokenPair('rotated')
    const failure = bodyStatus === undefined
      ? new Response(null, { status })
      : Response.json({
          success: false,
          error: { code: 'hai:iam:023', message: 'Busy', httpStatus: bodyStatus },
        }, { status })
    const fetch = vi.fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(Response.json({
        success: true,
        data: { tokens: rotated },
      }))
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', fetch, onFailed)
    await manager.setTokens(current)

    expect(await manager.refresh()).toBeNull()
    expect(manager.sessionInvalid).toBe(false)
    expect(onFailed).not.toHaveBeenCalled()
    expect(await storage.getAccessToken()).toBe(current.accessToken)
    expect(await storage.getRefreshToken()).toBe(current.refreshToken)

    expect(await manager.refresh()).toEqual(rotated)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(await storage.getAccessToken()).toBe(rotated.accessToken)
    expect(await storage.getRefreshToken()).toBe(rotated.refreshToken)
  })

  it('hTTP 200 的刷新失败包络明确报告 401 时清理凭据', async () => {
    const storage = apiClient.tokenStorage.memory()
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(Response.json({
      success: false,
      error: { code: 'hai:iam:105', message: 'Expired', httpStatus: 401 },
    }))
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', fetch, onFailed)
    await manager.setTokens(tokenPair('expired'))

    expect(await manager.refresh()).toBeNull()
    expect(manager.sessionInvalid).toBe(true)
    expect(onFailed).toHaveBeenCalledOnce()
    expect(await storage.getAccessToken()).toBeNull()
    expect(await storage.getRefreshToken()).toBeNull()
  })

  it('并发 refresh 去重', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('rt')

    const newTokens = {
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 3600,
      tokenType: 'Bearer' as const,
    }

    let callCount = 0
    const mockFetch = vi.fn().mockImplementation(() => {
      callCount++
      return Promise.resolve(
        new Response(JSON.stringify({ data: newTokens }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
    })

    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)

    // 并发 3 次 refresh
    const [r1, r2, r3] = await Promise.all([
      manager.refresh(),
      manager.refresh(),
      manager.refresh(),
    ])

    // fetch 应只调用一次
    expect(callCount).toBe(1)
    expect(r1).toEqual(newTokens)
    expect(r2).toEqual(newTokens)
    expect(r3).toEqual(newTokens)
  })

  it('onTokenRefreshed 返回取消订阅函数', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('rt')

    const newTokens = {
      accessToken: 'a',
      refreshToken: 'r',
      expiresIn: 3600,
      tokenType: 'Bearer' as const,
    }

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: newTokens }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const callback = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)
    const unsubscribe = manager.onTokenRefreshed(callback)

    await manager.refresh()
    expect(callback).toHaveBeenCalledTimes(1)

    // 取消订阅后不再收到通知
    unsubscribe()
    await storage.setRefreshToken('rt2')
    await manager.refresh()
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('refresh 响应缺少必要字段时返回 null', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('rt')

    // 响应缺少 refreshToken
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        data: { accessToken: 'a' },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).toHaveBeenCalled()
    expect(await storage.getRefreshToken()).toBeNull()
  })

  it('refresh 响应 accessToken 为空字符串时返回 null', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('rt')

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        data: { accessToken: '', refreshToken: 'r' },
      }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).toHaveBeenCalled()
  })

  it('refresh 接口 5xx 时保留 Token 等待重试', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('keep-me')

    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).not.toHaveBeenCalled()
    // 5xx 视为服务端临时故障，必须保留 Token 让下一次请求重试
    expect(await storage.getRefreshToken()).toBe('keep-me')
  })

  it('refresh 网络异常时保留 Token 不清空', async () => {
    const storage = apiClient.tokenStorage.memory()
    await storage.setRefreshToken('keep-me-too')

    const mockFetch = vi.fn().mockRejectedValue(new Error('network down'))
    const onFailed = vi.fn()
    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch, onFailed)

    const result = await manager.refresh()

    expect(result).toBeNull()
    expect(onFailed).not.toHaveBeenCalled()
    expect(await storage.getRefreshToken()).toBe('keep-me-too')
  })
})

describe('apiClient.tokenStorage.httpOnlyCookie', () => {
  it('access token 可读写（内存存储）', async () => {
    const storage = apiClient.tokenStorage.httpOnlyCookie()
    expect(await storage.getAccessToken()).toBeNull()

    await storage.setAccessToken('access-abc')
    expect(await storage.getAccessToken()).toBe('access-abc')
  })

  it('getRefreshToken 返回哨兵值而非 null（确保 doRefresh 不会短路跳过）', async () => {
    const storage = apiClient.tokenStorage.httpOnlyCookie()
    const rt = await storage.getRefreshToken()
    // 非 null/空，确保 TokenManager 能进入 doRefresh 逻辑
    expect(rt).toBeTruthy()
  })

  it('setRefreshToken 是 no-op（由服务端 Set-Cookie 管理）', async () => {
    const storage = apiClient.tokenStorage.httpOnlyCookie()
    // 不抛异常即可；JS 端无法写入 httpOnly cookie
    await expect(storage.setRefreshToken('ignored')).resolves.toBeUndefined()
    // 读取仍返回哨兵，不受 setRefreshToken 影响
    expect(await storage.getRefreshToken()).toBeTruthy()
  })

  it('clear 清空内存 access token，不影响 httpOnly cookie', async () => {
    const storage = apiClient.tokenStorage.httpOnlyCookie()
    await storage.setAccessToken('access-abc')
    await storage.clear()
    // access token 已清空（内存）
    expect(await storage.getAccessToken()).toBeNull()
    // getRefreshToken 仍返回哨兵（httpOnly cookie 由服务端管理，clear 不清除）
    expect(await storage.getRefreshToken()).toBeTruthy()
  })

  it('与 TokenManager 协作：refresh 请求不在 body 中携带 refreshToken，且接受服务端擦除后的响应', async () => {
    const storage = apiClient.tokenStorage.httpOnlyCookie()
    const newTokens = {
      accessToken: 'new-access',
      expiresIn: 3600,
      tokenType: 'Bearer' as const,
    }
    let capturedRequest: Request | undefined
    const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedRequest = new Request(input, init)
      return new Response(JSON.stringify({ data: newTokens }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    const manager = createTokenManager(storage, 'https://api.test.com/auth/refresh', mockFetch)
    const result = await manager.refresh()

    // refresh 成功，access token 写入内存存储
    expect(result?.accessToken).toBe('new-access')
    expect(result?.refreshToken).toBeTruthy()
    expect(await storage.getAccessToken()).toBe('new-access')

    // 请求体为空（不携带 refreshToken，依赖浏览器自动发送 httpOnly cookie）
    expect(capturedRequest?.body).toBeNull()
    expect(capturedRequest?.headers.has('Content-Type')).toBe(false)
    // 跨域时需 credentials: 'include' 以确保浏览器发送 Cookie
    expect(capturedRequest?.credentials).toBe('include')
  })
})

describe('凭据提交与订阅隔离', () => {
  it.each(['login', 'refresh'])('%s 第二步写入失败时不使用残留凭据', async (mode) => {
    const storage = apiClient.tokenStorage.memory()
    const tokens = tokenPair('next')
    const fetch = vi.fn(async () => Response.json({ data: tokens }))
    const manager = createTokenManager(storage, 'https://app.test/refresh', fetch)
    await manager.setTokens(tokenPair('previous'))
    vi.spyOn(storage, 'setRefreshToken').mockRejectedValueOnce(new Error('write failed'))
    if (mode === 'login')
      await expect(manager.setTokens(tokens)).rejects.toThrow('write failed')
    else
      expect(await manager.refresh()).toBeNull()
    expect(await manager.readAccessToken(manager.generation)).toBeNull()
    expect(await storage.getRefreshToken()).toBeNull()
    expect(await manager.setTokens(tokenPair('later'))).toBe(true)
    expect(await manager.readAccessToken(manager.generation)).toBe('later-access')
  })

  it('清理失败时禁止从存储再读出未提交的新令牌', async () => {
    const storage = apiClient.tokenStorage.memory()
    const manager = createTokenManager(storage, 'https://app.test/refresh', vi.fn())
    vi.spyOn(storage, 'setRefreshToken').mockRejectedValueOnce(new Error('write failed'))
    vi.spyOn(storage, 'clear').mockResolvedValueOnce().mockRejectedValueOnce(new Error('clear failed'))
    await expect(manager.setTokens(tokenPair('next'))).rejects.toThrow()
    expect(await manager.readAccessToken(manager.generation)).toBeNull()
    await manager.setTokens(tokenPair('later'))
    expect(await manager.readAccessToken(manager.generation)).toBe('later-access')
  })

  it.each(['unsubscribe', 'throw'])('订阅者 %s 不影响令牌及其余回调', async (mode) => {
    const storage = apiClient.tokenStorage.memory()
    const tokens = tokenPair('next')
    const manager = createTokenManager(storage, 'https://app.test/refresh', async () => Response.json({ data: tokens }))
    await manager.setTokens(tokenPair('previous'))
    const received = vi.fn()
    const off = manager.onTokenRefreshed(() => {
      if (mode === 'throw')
        throw new Error('listener')
      off()
    })
    manager.onTokenRefreshed(received)
    expect(await manager.refresh()).toEqual(tokens)
    expect(await manager.refresh()).toEqual(tokens)
    expect(received).toHaveBeenCalledTimes(2)
  })
})
