import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  clientInit: vi.fn(async () => ({ success: true, data: undefined })),
  clientClose: vi.fn(async () => undefined),
  cryptoInit: vi.fn(async () => ({ success: true, data: undefined })),
  cryptoClose: vi.fn(async () => undefined),
  isNativePlatform: vi.fn<() => boolean>(),
  secureStorage: vi.fn(() => ({ kind: 'secure' })),
  cookieStorage: vi.fn(() => ({ kind: 'cookie' })),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: mocks.isNativePlatform },
}))
vi.mock('@h-ai/capacitor', () => ({
  capacitor: { createTokenStorage: mocks.secureStorage },
}))
vi.mock('@h-ai/api-client', () => ({
  apiClient: {
    create: () => ({ init: mocks.clientInit, close: mocks.clientClose }),
    tokenStorage: { httpOnlyCookie: mocks.cookieStorage },
  },
}))
vi.mock('@h-ai/crypto', async (importOriginal) => {
  const { crypto } = await importOriginal<typeof import('@h-ai/crypto')>()
  return {
    crypto: { ...crypto, init: mocks.cryptoInit, close: mocks.cryptoClose },
  }
})
vi.mock('../src/lib/navigation.js', () => ({
  navigateToLogin: vi.fn(),
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
})

describe('mobile API bootstrap', () => {
  it.each([
    {
      native: true,
      storage: 'secure',
      headers: { 'x-hai-token-transport': 'body' },
    },
    { native: false, storage: 'cookie', headers: {} },
  ])('按平台选择 $storage 存储，只读取一次平台', async ({ native, storage, headers }) => {
    mocks.isNativePlatform.mockReturnValue(native)
    const { initApi, closeApi } = await import('../src/lib/api.js')

    await initApi()
    expect(mocks.isNativePlatform).toHaveBeenCalledOnce()
    expect(mocks.clientInit).toHaveBeenCalledWith(expect.objectContaining({
      headers,
      auth: expect.objectContaining({
        terminalType: native ? 'app' : 'web',
        storage: { kind: storage },
      }),
      transport: expect.objectContaining({ keyExchangePath: '/api/v1/_hai/key-exchange' }),
    }))
    await closeApi()
  })

  it('装配安全存储失败后释放加密资源，并可重新初始化', async () => {
    const failure = new Error('Secure token storage could not be created')
    mocks.isNativePlatform.mockReturnValue(true)
    mocks.secureStorage.mockImplementationOnce(() => {
      throw failure
    })
    const { initApi, closeApi } = await import('../src/lib/api.js')

    await expect(initApi()).rejects.toBe(failure)
    expect(mocks.clientInit).not.toHaveBeenCalled()
    expect(mocks.cryptoClose).toHaveBeenCalledOnce()
    expect(mocks.cookieStorage).not.toHaveBeenCalled()

    await initApi()
    expect(mocks.clientInit).toHaveBeenCalledOnce()
    await closeApi()
  })

  it('加密清理失败保留启动异常，日志只记录清理错误类型', async () => {
    const failure = new Error('API client could not be initialized')
    mocks.isNativePlatform.mockReturnValue(false)
    mocks.clientInit.mockRejectedValueOnce(failure)
    mocks.cryptoClose.mockRejectedValueOnce(new Error('Internal cleanup details'))
    const { initApi } = await import('../src/lib/api.js')
    const { core } = await import('@h-ai/core')
    const diagnostic = vi.spyOn(core.logger, 'error').mockImplementation(() => undefined)

    try {
      await expect(initApi()).rejects.toBe(failure)
      expect(diagnostic).toHaveBeenCalledWith('Mobile API transport cleanup failed', {
        module: 'mobile-app',
        scope: 'api',
        errorType: 'Error',
      })
    }
    finally {
      diagnostic.mockRestore()
    }
  })
})
