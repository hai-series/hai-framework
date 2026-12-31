/**
 * @file src/lib/api.ts
 *
 * 初始化默认 `@h-ai/api-client` 统一入口。
 *
 * - `baseUrl` 优先使用 Tauri 启动时注入的 PUBLIC_API_BASE，浏览器开发使用 import.meta.env.PUBLIC_API_BASE，默认 `http://localhost:3000/api/v1`。
 * - transport 加密配置来自 `config/_crypto.yml`。
 * - Token 存储：原生端仅保存在内存中，生产应用应注入操作系统安全存储适配器；浏览器预览使用 httpOnly refresh Cookie。
 * - `onRefreshFailed`：触发跳转至 `/login`。
 */

import { apiClient } from '@h-ai/api-client'
import { apiServiceContract } from '@h-ai/api-service-contract'
import { crypto } from '@h-ai/crypto'
import { desktopCryptoConfig } from './crypto-config.js'
import { navigate } from './router.svelte.js'

const DEFAULT_API_BASE = 'http://localhost:3000/api/v1'

/** 桌面端统一 API client：绑定 api-service 的应用级 contract（含 `app.*` 自定义端点）。 */
export const desktopApiClient = apiClient.create(apiServiceContract)

let initialized = false
let cryptoTransportEnabled = false

function resolveApiTransport() {
  if (desktopCryptoConfig.transport === false)
    return undefined

  return {
    crypto,
    keyExchangePath: desktopCryptoConfig.transport.keyExchangePath,
  }
}

/** 幂等初始化 api 客户端；可在 `main.ts` 中 `await` 调用。 */
export async function initApi(onSessionExpired?: () => void): Promise<void> {
  if (initialized)
    return

  const runtime = (globalThis as typeof globalThis & { __HAI_PUBLIC_CONFIG__?: { apiBase?: string } }).__HAI_PUBLIC_CONFIG__
  const native = '__TAURI_INTERNALS__' in globalThis
  const baseUrl = runtime?.apiBase ?? import.meta.env.PUBLIC_API_BASE ?? DEFAULT_API_BASE
  const transport = resolveApiTransport()

  if (transport) {
    const cryptoResult = await crypto.init()
    if (!cryptoResult.success)
      throw new Error(cryptoResult.error.message, { cause: cryptoResult.error })
  }

  try {
    const initResult = await desktopApiClient.init({
      baseUrl,
      clientName: 'hai-desktop-app',
      headers: native
        ? { 'x-hai-token-transport': 'body' }
        : {},
      auth: {
        terminalType: native ? 'desktop' : 'web',
        storage: native
          ? apiClient.tokenStorage.memory()
          : apiClient.tokenStorage.httpOnlyCookie(),
        onRefreshFailed: () => {
          onSessionExpired?.()
          // refresh token 失效 → 强制回登录页
          navigate('/login')
        },
      },
      ...(transport
        ? { transport }
        : {}),
    })
    if (!initResult.success)
      throw new Error(initResult.error.message, { cause: initResult.error })
  }
  catch (error) {
    if (transport)
      await crypto.close()
    throw error
  }

  initialized = true
  cryptoTransportEnabled = transport !== undefined
}

/** 关闭 api 客户端（应用退出钩子使用）。 */
export async function closeApi(): Promise<void> {
  if (!initialized)
    return

  await desktopApiClient.close()
  if (cryptoTransportEnabled)
    await crypto.close()

  initialized = false
  cryptoTransportEnabled = false
}
