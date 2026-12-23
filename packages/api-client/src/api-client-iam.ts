/** 认证表单动作：统一选择登录方式及安全 Token 存储。 */
import type { apiContract, IamLoginInput, IamRegisterInput } from '@h-ai/api-contract'

import type { HaiResult } from '@h-ai/core'
import type { ApiClient, TokenPair } from './api-client-types.js'
import { core } from '@h-ai/core'
import { apiClientM } from './api-client-i18n.js'
import { HaiApiClientError } from './api-client-types.js'

// 仅持有本机 DOM 监听器；业务会话真值仍由服务端撤销与超时决定。
const pageExitBindings = new WeakMap<object, Set<() => void>>()
/**
 * 真实客户端通过本地凭据提交门面绑定认证动作，不增加公开成员。
 * @example 模块内部上下文
 * ```ts
 * const auth = {}
 * const begin = iamAuthCommits.get(auth)
 * void begin
 * ```
 */
export const iamAuthCommits = new WeakMap<object, () => (tokens: TokenPair) => Promise<boolean>>()

/**
 * 客户端关闭时清理本实例安装的页面监听器，不清理其它实例。
 * @example 模块内部上下文
 * ```ts
 * clearIamPageExitBindings({}) // 没有绑定时幂等。
 * ```
 */
export function clearIamPageExitBindings(auth: object): void {
  for (const stop of pageExitBindings.get(auth) ?? [])
    stop()
  pageExitBindings.delete(auth)
}

/**
 * 认证表单登录输入；默认 password，ldap 使用 identifier/password，email/sms 使用 identifier/code。
 * method/code 为客户端表单辅助字段，按所选方式映射到标准 IAM procedure。
 *
 * @example
 * ```ts
 * import type { IamAuthLoginInput } from '@h-ai/api-client'
 * const input: IamAuthLoginInput = { identifier: 'alice@example.com', password: '', method: 'email', code: '123456' }
 * ```
 */
export type IamAuthLoginInput = IamLoginInput & { method?: 'password' | 'ldap' | 'email' | 'sms', code?: string, providerId?: string }

/**
 * 将含标准 IAM 契约的客户端绑定为认证表单动作；包用户通过 apiClient.createAuthActions 调用。
 * 登录/注册成功后等待凭据保存；已废弃的认证动作返回 HaiResult 失败，存储失败拒绝 Promise。
 * 调用方必须先 init 并启用 auth；未启用 auth 时客户端 setTokens 不会建立 Token 管理器。
 * @param client - 具有标准 IAM procedure 与 setTokens 能力的已初始化客户端。
 * @param client.iam - 标准 IAM 契约的领域分组。
 * @param client.iam.auth - 公开配置、登录、注册、验证码和密码重置 procedure。
 * @param client.auth - 认证成功后的凭据写入能力（setTokens）。
 * @returns publicConfig、按方式登录、注册、验证码和密码重置动作。
 *
 * @example
 * ```ts
 * import { apiClient } from '@h-ai/api-client'
 * const initialized = await apiClient.init({ baseUrl: 'https://api.example.com/api/v1', auth: {} })
 * if (!initialized.success) throw new Error(initialized.error.message)
 * try {
 *   const actions = apiClient.createAuthActions(apiClient)
 *   // 运行时凭据来自已验证的表单；此处只请求公开配置，不提交示例密码。
 *   const config = await actions.publicConfig()
 *   if (!config.success) throw new Error(config.error.message)
 * }
 * finally { await apiClient.close() }
 * ```
 */
export function createIamAuthActions(client: {
  iam: { auth: Pick<ApiClient<{ iam: typeof apiContract.iam }>['iam']['auth'], 'publicConfig' | 'createCaptcha' | 'closeSession' | 'login' | 'loginWithLdap' | 'startOAuth2' | 'loginWithOAuth2' | 'bindExternal' | 'loginWithOtp' | 'register' | 'sendOtp' | 'requestPasswordReset' | 'confirmPasswordReset' | 'renewPassword' | 'reauthenticate'> }
  auth: Pick<ApiClient<{ iam: typeof apiContract.iam }>['auth'], 'setTokens'>
}) {
  function beginAuthentication() {
    return iamAuthCommits.get(client.auth)?.() ?? (async (tokens: TokenPair) => {
      await client.auth.setTokens(tokens)
      return true
    })
  }

  /**
   * 认证成功后等待凭据保存；失败 HaiResult 不写存储，写入失败向调用方拒绝。
   * @param result - 标准 IAM 登录/注册结果，成功数据含 TokenPair。
   * @param commit - 在认证动作开始时绑定的凭据提交操作。
   * @returns 原始结果，或身份变更后废弃此次认证的失败。
   *
   * @example 模块内部上下文
   * ```ts
   * const failure = { success: false as const, error: { code: 'test:denied', message: 'Denied', httpStatus: 401 } }
   * const result = await save(failure, beginAuthentication())
   * if (!result.success) { const message = result.error.message }
   * ```
   */
  async function save<T extends { tokens: TokenPair } | { bindingRequired: true }>(result: HaiResult<T>, commit: ReturnType<typeof beginAuthentication>): Promise<HaiResult<T>> {
    if (result.success && 'tokens' in result.data && !await commit(result.data.tokens))
      return core.err(HaiApiClientError.UNAUTHORIZED, apiClientM('apiClient_authChanged'))
    return result
  }
  return {
    bindPageExit(options: { enabled?: boolean } = {}) {
      if (!options.enabled || typeof window === 'undefined')
        return () => {}
      const target = window
      let sent = false
      const onPageHide = (event: PageTransitionEvent) => {
        if (event.persisted || sent)
          return
        sent = true
        // 不清理 Cookie/本地存储，避免迟到响应覆盖下一文档刚建立的新身份。
        void client.iam.auth.closeSession({}, {
          context: { keepalive: true, autoRefresh: false },
        }).then((result) => {
          if (!result.success)
            core.logger.warn('Page exit session revocation failed', { errorCode: result.error.code })
        }).catch(() => core.logger.warn('Page exit session request did not complete'))
      }
      target.addEventListener('pagehide', onPageHide)
      const bindings = pageExitBindings.get(client.auth) ?? new Set<() => void>()
      const stop = () => {
        target.removeEventListener('pagehide', onPageHide)
        bindings.delete(stop)
        if (!bindings.size)
          pageExitBindings.delete(client.auth)
      }
      bindings.add(stop)
      pageExitBindings.set(client.auth, bindings)
      return stop
    },
    publicConfig: () => client.iam.auth.publicConfig(),
    createCaptcha: (input: Parameters<typeof client.iam.auth.createCaptcha>[0]) => client.iam.auth.createCaptcha(input),
    startOAuth2: (input: Parameters<typeof client.iam.auth.startOAuth2>[0]) => client.iam.auth.startOAuth2(input),
    loginWithOAuth2: async (input: Parameters<typeof client.iam.auth.loginWithOAuth2>[0]) => {
      const commit = beginAuthentication()
      return save(await client.iam.auth.loginWithOAuth2(input), commit)
    },
    bindExternal: async (input: Parameters<typeof client.iam.auth.bindExternal>[0]) => {
      const commit = beginAuthentication()
      return save(await client.iam.auth.bindExternal(input), commit)
    },
    login: async (input: IamAuthLoginInput) => {
      const commit = beginAuthentication()
      const result = input.method === 'ldap'
        ? await client.iam.auth.loginWithLdap({
            username: input.identifier,
            providerId: input.providerId,
            password: input.password,
            captcha: input.captcha,
            expectedUserId: input.expectedUserId,
          })
        : input.method === 'email' || input.method === 'sms'
          ? await client.iam.auth.loginWithOtp({
              identifier: input.identifier,
              code: input.code ?? '',
              captcha: input.captcha,
              expectedUserId: input.expectedUserId,
            })
          : await client.iam.auth.login({
              identifier: input.identifier,
              password: input.password,
              captcha: input.captcha,
              expectedUserId: input.expectedUserId,
            })
      return save(result, commit)
    },
    register: async (input: IamRegisterInput) => {
      const commit = beginAuthentication()
      return save(await client.iam.auth.register(input), commit)
    },
    sendOtp: (identifier: string, options?: { captcha?: string }) => client.iam.auth.sendOtp({ identifier, ...options }),
    requestPasswordReset: (identifier: string, options?: { captcha?: string }) => client.iam.auth.requestPasswordReset({ identifier, ...options }),
    confirmPasswordReset: (token: string, newPassword: string) => client.iam.auth.confirmPasswordReset({ token, newPassword }),
    renewPassword: (input: { identifier: string, password: string, newPassword: string, captcha?: string }) => client.iam.auth.renewPassword(input),
    reauthenticate: (password: string, operation: string) => client.iam.auth.reauthenticate({ password, operation }),
  }
}
