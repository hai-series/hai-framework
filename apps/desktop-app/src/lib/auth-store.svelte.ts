/**
 * @file src/lib/auth-store.svelte.ts
 *
 * Runes-based 认证状态：封装登录 / 注册 / 登出 / 拉取当前用户，
 * 统一处理 `HaiResult` 失败并对外暴露 `currentUser` / `isAuthenticated` / `loading` 三个响应式查询。
 */

import type { IamLoginInput, IamRegisterInput } from '@h-ai/api-contract'
import { HaiErrorSchema } from '@h-ai/api-contract'
import { ui } from '@h-ai/ui/i18n'
import { desktopApiClient } from './api.js'
import { authMessage } from './auth-messages.js'

type LoginSuccessResult = Extract<
  Awaited<ReturnType<typeof desktopApiClient.iam.auth.login>>,
  { success: true }
>

type RegisterSuccessResult = Extract<
  Awaited<ReturnType<typeof desktopApiClient.iam.auth.register>>,
  { success: true }
>

export type IamUser = LoginSuccessResult['data']['user']

let user = $state<IamUser | null>(null)
let loading = $state(false)
let initialized = $state(false)
let roles = $state<string[]>([])
let permissions = $state<string[]>([])

// 身份切换后，之前发出的读写请求都不能再改写当前用户。
let sessionVersion = 0

export function invalidateSession(): void {
  sessionVersion++
  user = null
  clearAccessScope()
  initialized = true
  loading = false
}

export function currentSessionVersion(): number {
  return sessionVersion
}

function resolveHaiResultFailure(
  result: unknown,
  fallback: string,
): { success: true } | { success: false, message: string } {
  if (!result || typeof result !== 'object')
    return { success: false, message: fallback }

  const maybeResult = result as {
    success?: unknown
    error?: {
      code?: unknown
      message?: unknown
    }
  }

  if (maybeResult.success === true)
    return { success: true }

  if (maybeResult.success !== false)
    return { success: false, message: fallback }

  const error = HaiErrorSchema.safeParse(maybeResult.error)
  return {
    success: false,
    message: error.success
      ? ui.authErrorMessage(error.data)
      : fallback,
  }
}

function isSuccessResult<TData>(result: unknown): result is { success: true, data: TData } {
  if (!result || typeof result !== 'object')
    return false

  const maybeResult = result as { success?: unknown, data?: unknown }
  return maybeResult.success === true && 'data' in maybeResult
}

function setAccessScope(nextRoles: readonly string[], nextPermissions: readonly string[]): void {
  roles = [...nextRoles]
  permissions = [...nextPermissions]
}

function clearAccessScope(): void {
  roles = []
  permissions = []
}

function matchesPermission(required: string, granted: string): boolean {
  if (granted === '*' || granted === required)
    return true
  if (!granted.endsWith(':*'))
    return false
  return required.startsWith(granted.slice(0, -1))
}

/** 当前已登录用户（未登录则为 `null`）。响应式。 */
export function currentUser(): IamUser | null {
  return user
}

/** 是否已登录。响应式。 */
export function isAuthenticated(): boolean {
  return user !== null
}

/** 是否正在进行认证请求。响应式。 */
export function isLoading(): boolean {
  return loading
}

/** 是否已尝试过自动登录（初次拉取 currentUser）。 */
export function isInitialized(): boolean {
  return initialized
}

/** 当前角色代码列表。响应式。 */
export function currentRoles(): string[] {
  return roles
}

/** 当前权限代码列表。响应式。 */
export function currentPermissions(): string[] {
  return permissions
}

/** 是否拥有指定权限（支持 `*` / `user:*` 通配符）。 */
export function hasPermission(permission: string): boolean {
  return permissions.some(granted => matchesPermission(permission, granted))
}

/**
 * 用密码登录。
 *
 * @returns 错误码（成功为 null）；可用于 UI 直接展示错误。
 */
export async function login(input: IamLoginInput): Promise<string | null> {
  const version = ++sessionVersion
  loading = true
  try {
    const result = await desktopApiClient.iam.auth.login(input)
    if (version !== sessionVersion)
      return authMessage('auth_login_request_failed')
    const failure = resolveHaiResultFailure(result, authMessage('auth_login_response_invalid'))
    if (!failure.success)
      return failure.message

    if (!isSuccessResult<LoginSuccessResult['data']>(result))
      return authMessage('auth_login_response_invalid')

    const nextRoles = Array.isArray(result.data.roles)
      ? result.data.roles
      : []
    const nextPermissions = Array.isArray(result.data.permissions)
      ? result.data.permissions
      : []
    await desktopApiClient.auth.setTokens(result.data.tokens)
    if (version !== sessionVersion)
      return authMessage('auth_login_request_failed')
    user = result.data.user
    setAccessScope(nextRoles, nextPermissions)
    return null
  }
  catch {
    return authMessage('auth_login_request_failed')
  }
  finally {
    if (version === sessionVersion)
      loading = false
  }
}

/** 注册并自动登录。 */
export async function register(input: IamRegisterInput): Promise<string | null> {
  const version = ++sessionVersion
  loading = true
  try {
    const result = await desktopApiClient.iam.auth.register(input)
    if (version !== sessionVersion)
      return authMessage('auth_register_request_failed')
    const failure = resolveHaiResultFailure(result, authMessage('auth_register_response_invalid'))
    if (!failure.success)
      return failure.message

    if (!isSuccessResult<RegisterSuccessResult['data']>(result))
      return authMessage('auth_register_response_invalid')

    const nextRoles = Array.isArray(result.data.roles)
      ? result.data.roles
      : []
    const nextPermissions = Array.isArray(result.data.permissions)
      ? result.data.permissions
      : []
    await desktopApiClient.auth.setTokens(result.data.tokens)
    if (version !== sessionVersion)
      return authMessage('auth_register_request_failed')
    user = result.data.user
    setAccessScope(nextRoles, nextPermissions)
    return null
  }
  catch {
    return authMessage('auth_register_request_failed')
  }
  finally {
    if (version === sessionVersion)
      loading = false
  }
}

/** 登出当前会话并清理本地状态；返回可展示的失败说明，null 表示服务端撤销和本地清理均确认成功。 */
export async function logout(): Promise<string | null> {
  const version = ++sessionVersion
  loading = true
  let error: string | null = null
  try {
    const result = await desktopApiClient.iam.auth.logout({})
    const failure = resolveHaiResultFailure(result, authMessage('logoutUnconfirmed'))
    if (!failure.success)
      error = authMessage('logoutUnconfirmed')
  }
  catch {
    error = authMessage('logoutUnconfirmed')
  }
  try {
    if (version === sessionVersion)
      await desktopApiClient.auth.clear()
  }
  catch {
    error = authMessage('logoutLocalClearFailed')
  }
  finally {
    if (version === sessionVersion)
      invalidateSession()
  }
  return error
}

/** 拉取当前用户与服务端重新校验后的角色/权限。 */
export async function refreshCurrentUser(): Promise<void> {
  const version = sessionVersion
  loading = true
  try {
    const result = await desktopApiClient.iam.auth.currentUser()
    if (version !== sessionVersion)
      return
    if (result.success) {
      const { roles: nextRoles, permissions: nextPermissions, ...currentUser } = result.data
      user = currentUser
      setAccessScope(nextRoles, nextPermissions)
    }
    // 会话失效由刷新回调处理，暂时性网络失败不应抹除已有身份。
  }
  catch {
    // 启动时没有已确认的身份，保持未登录；运行中的账号可以重试。
  }
  finally {
    if (version === sessionVersion) {
      loading = false
      initialized = true
    }
  }
}
