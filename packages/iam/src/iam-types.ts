/**
 * @h-ai/iam — 公共类型定义
 *
 * 包含：
 * - 错误类型（IamError）
 * - 函数接口（IamFunctions）
 * - 初始化配置（IamConfigInput）
 * - 子功能类型 re-export
 * @module iam-types
 */

import type { ErrorInfo, HaiResult } from '@h-ai/core'
import type { ReachFunctions } from '@h-ai/reach'
import type { ApiKeyOperations } from './authn/apikey/iam-authn-apikey-types.js'
import type { AuthnOperations, ProviderOperations } from './authn/iam-authn-types.js'
import type { LdapClientFactory } from './authn/ldap/iam-authn-ldap-strategy.js'
import type { AuthzOperations } from './authz/iam-authz-types.js'
import type { IamConfig, IamConfigSettingsInput } from './iam-config.js'
import type { IamPublicConfig } from './iam-public-config.js'
import type { SessionOperations } from './session/iam-session-types.js'
import type { TicketOperations } from './ticket/iam-ticket-types.js'
import type { User, UserOperations } from './user/iam-user-types.js'
import { core } from '@h-ai/core'

// ─── 错误定义（照 @h-ai/core 范式） ───

const IamErrorInfo = {
  AUTH_FAILED: '001:401',
  INVALID_CREDENTIALS: '002:401',
  USER_NOT_FOUND: '003:404',
  ACCOUNT_UNAVAILABLE: '004:403',
  USER_LOCKED: '005:403',
  USER_ALREADY_EXISTS: '006:409',
  PASSWORD_EXPIRED: '007:401',
  PASSWORD_POLICY_VIOLATION: '008:400',
  OTP_INVALID: '009:400',
  NOT_INITIALIZED: '010:500',
  OTP_RESEND_TOO_FAST: '011:429',
  LOGIN_DISABLED: '012:400',
  REGISTER_DISABLED: '013:403',
  STRATEGY_NOT_SUPPORTED: '014:400',
  APIKEY_INVALID: '015:401',
  APIKEY_EXPIRED: '016:401',
  APIKEY_DISABLED: '017:403',
  APIKEY_NOT_FOUND: '018:404',
  RESET_TOKEN_INVALID: '019:400',
  RESET_TOKEN_EXPIRED: '020:400',
  RESET_TOKEN_MAX_ATTEMPTS: '021:429',
  OTP_EXPIRED: '022:400',
  SECURITY_BUSY: '023:429',
  PASSWORD_RESET_DISABLED: '024:403',
  PASSWORD_CHANGE_REQUIRED: '025:401',
  LOGIN_ACCESS_DENIED: '026:403',
  REAUTHENTICATION_REQUIRED: '027:401',
  INVITATION_DELIVERY_UNKNOWN: '028:502',
  INVITATION_DISABLED: '029:403',
  CAPTCHA_REQUIRED: '030:400',
  CAPTCHA_INVALID: '031:400',
  CAPTCHA_DISABLED: '032:403',
  CAPTCHA_UNAVAILABLE: '033:503',
  PASSWORD_REUSE_NOT_ALLOWED: '034:400',

  SESSION_NOT_FOUND: '101:401',
  SESSION_EXPIRED: '102:401',
  SESSION_INVALID: '103:401',
  SESSION_CREATE_FAILED: '104:500',
  TOKEN_EXPIRED: '105:401',
  TOKEN_INVALID: '106:401',
  TOKEN_REFRESH_FAILED: '107:401',
  SESSION_LIMIT_EXCEEDED: '108:409',

  PERMISSION_DENIED: '201:403',
  ROLE_NOT_FOUND: '202:404',
  PERMISSION_NOT_FOUND: '203:404',
  ROLE_ALREADY_EXISTS: '204:409',
  PERMISSION_ALREADY_EXISTS: '205:409',

  LDAP_CONNECTION_FAILED: '301:500',
  LDAP_BIND_FAILED: '302:401',
  LDAP_SEARCH_FAILED: '303:500',

  TICKET_INVALID: '110:401',
  TICKET_EXPIRED: '111:401',
  TICKET_ISSUE_FAILED: '112:500',

  REPOSITORY_ERROR: '401:500',
  NOT_FOUND: '402:404',
  CONFLICT: '403:409',

  FORBIDDEN: '501:403',
  INVALID_ARGUMENT: '502:400',

  CONFIG_ERROR: '901:500',
  INTERNAL_ERROR: '999:500',
} as const satisfies ErrorInfo

/**
 * IAM 错误码及 HTTP 状态定义；调用方按 code 分支，底层原因只用于脱敏诊断。
 * @example
 * ```ts
 * import { HaiIamError, iam } from '@h-ai/iam'
 * const result = await iam.auth.verifyToken('token-from-authorization-header')
 * if (!result.success && result.error.code === HaiIamError.SESSION_INVALID.code) {
 *   // 由应用的认证边界转为重新登录响应，不泄露底层 cause。
 * }
 * ```
 */
export const HaiIamError = core.error.buildHaiErrorsDef('iam', IamErrorInfo)

// ─── 初始化配置 ───

/**
 * 自定义发送回调收到的认证通知上下文，可用签发编号识别同一次操作。
 * 回调抛错代表送达结果未知；IAM 不自动重发，也不回滚已经发布的凭据。
 * @example
 * ```ts
 * import type { IamNotificationContext } from '@h-ai/iam'
 * async function deliver(context: IamNotificationContext, enqueue: (key: string, expiresAt: Date) => Promise<void>) {
 *   // 接收端持久去重；回调失败代表送达未知，不能擅自生成新的幂等键重发。
 *   await enqueue(context.idempotencyKey, context.expiresAt)
 * }
 * ```
 */
export interface IamNotificationContext {
  /** 同一次凭据发布的稳定 ID，不包含验证码或明文令牌。 */
  readonly idempotencyKey: string
  /** 凭据过期时间；迟到通知不得延长其有效期。 */
  readonly expiresAt: Date
}

/**
 * IAM 初始化配置
 *
 * 包含 Zod 校验的设置字段和运行时依赖。
 * 传入 `iam.init()` 的唯一参数。
 * @example
 * ```ts
 * import type { IamConfigInput } from '@h-ai/iam'
 * const value: IamConfigInput = { login: { password: true, otp: false }, register: { enabled: false }, seedDefaultData: false }
 * ```
 */
export interface IamConfigInput extends IamConfigSettingsInput {
  /**
   * 可选、已初始化的触达模块；由应用安装并注入，IAM 不导入或关闭该模块。
   * 自动使用 otp_email、otp_sms、password_reset、password_reset_sms 模板；显式发送回调优先。
   * 内置验证码、密码重置和初始设密邀请均跳过 Reach 免打扰时段，尝试立即发送。
   */
  reach?: ReachFunctions
  /** LDAP 客户端工厂（可选）；启用 LDAP 且未注入时才加载应用安装的 ldapts。 */
  ldapClientFactory?: LdapClientFactory
  /**
   * 密码重置令牌回调（可选）
   *
   * 当用户请求密码重置时，框架生成令牌后通过此回调通知业务层，
   * 业务层负责将令牌通过邮件/短信等渠道发送给用户。
   * 也可传入已初始化的 reach 自动发送；两者均未配置时重置功能不可用。
   *
   * @param user - 请求重置的用户信息
   * @param token - 重置令牌（明文，需发送给用户）
   * @param context - 令牌有效期及接收端必须复用的幂等键；发送失败/超时视为结果未知。
   */
  onPasswordResetRequest?: (user: User, token: string, context: IamNotificationContext) => Promise<void>

  /**
   * OTP 邮件验证码发送回调（可选）
   *
   * 当用户请求 OTP 验证码时，框架生成验证码后通过此回调通知业务层，
   * 业务层负责将验证码通过邮件发送给用户。
   * 显式回调覆盖 Reach 的 otp_email 模板；两者均不可用时该登录入口关闭。
   * 投递失败须拒绝 Promise，异常由 IAM 转为业务结果，不要在回调中吞掉失败。
   *
   * @param email - 目标邮箱
   * @param code - 验证码
   */
  onOtpSendEmail?: (email: string, code: string, context: IamNotificationContext) => Promise<void>

  /**
   * OTP 短信验证码发送回调（可选）
   *
   * 当用户请求 OTP 验证码时，框架生成验证码后通过此回调通知业务层，
   * 业务层负责将验证码通过短信发送给用户。
   * 显式回调覆盖 Reach 的 otp_sms 模板；两者均不可用时该登录入口关闭。
   * 投递失败须拒绝 Promise，异常由 IAM 转为业务结果，不要在回调中吞掉失败。
   *
   * @param phone - 目标手机号
   * @param code - 验证码
   */
  onOtpSendSms?: (phone: string, code: string, context: IamNotificationContext) => Promise<void>
}

// ─── 函数接口 ───

/**
 * IAM 函数接口
 *
 * 统一聚合所有 IAM 功能。
 * @example
 * ```ts
 * import { type IamFunctions, iam } from '@h-ai/iam'
 * const service: IamFunctions = iam
 * // 应用先初始化 Cache、RelDB、Crypto；关闭时先停止接收请求。
 * const initialized = await service.init({ seedDefaultData: false })
 * if (initialized.success) {
 *   const users = await service.user.listUsers({ page: 1, pageSize: 20 })
 *   if (!users.success)
 *     users.error.code
 *   await service.close() // IAM 不关闭应用注入的依赖。
 * }
 * ```
 */
export interface IamFunctions {
  /**
   * 初始化 IAM 服务
   *
   * 已初始化时先关闭旧内部状态再重新初始化；并发初始化返回配置错误。
   * 内部按依赖顺序创建 session → authz → authn → user 子功能，
   * 并可选执行种子数据初始化。
   *
   * @param config - IAM 初始化配置（可选 session/password/LDAP 等策略配置）
   * @returns 成功返回 `ok(undefined)`；失败返回含错误码的 `err`
   *
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * // 共享 RelDB、Cache 已由应用初始化；IAM 会确保 Crypto 可用。
   * const result = await iam.init({ session: { maxAge: 86400 } })
   * if (!result.success)
   *   result.error.code // 交给应用统一错误边界，不能继续接收认证请求。
   * ```
   */
  init: (config: IamConfigInput) => Promise<HaiResult<void>>

  /**
   * 关闭 IAM 服务
   *
   * 释放所有内部子功能引用，将模块恢复到未初始化状态。
   * 关闭后访问 `iam.auth` 等属性将返回未初始化错误。
   */
  close: () => Promise<void>

  /** 当前脱敏后的配置快照（未初始化时为 null） */
  readonly config: IamConfig | null
  /** 安全的文件配置快照；含数据库敏感规则的有效配置使用 getPublicConfig()。 */
  readonly publicConfig: IamPublicConfig | null
  /**
   * 读取包含文件与当前RBAC数据库敏感操作并集的公开配置；数据库读取失败返回失败。
   * @returns 独立公开快照；未初始化或启用策略时数据库故障返回 HaiResult 失败。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const config = await iam.getPublicConfig()
   * if (config.success) config.data.reauthentication.operations
   * ```
   */
  getPublicConfig: () => Promise<HaiResult<IamPublicConfig>>
  /** 是否已初始化 */
  readonly isInitialized: boolean
  /** 注册功能是否启用（未初始化或未配置时默认启用） */
  readonly isRegisterEnabled: boolean
  /** 认证操作（登录、登出、令牌验证等） */
  readonly auth: AuthnOperations
  /** 外部认证配置管理，仅限受信任服务端。 */
  readonly providers: ProviderOperations
  /** 用户管理（注册、查询、更新、密码管理等） */
  readonly user: UserOperations
  /** 授权管理（角色/权限 CRUD、用户角色分配、权限检查） */
  readonly authz: AuthzOperations
  /** 会话管理（创建、查询、验证、删除会话） */
  readonly session: SessionOperations
  /** API Key 管理（创建、列表、吊销、验证），未启用 apikey 登录时返回未初始化代理 */
  readonly apiKey: ApiKeyOperations
  /** 一次性能力票据（签发 / 原子消费短期票据，用于 WebSocket 等无法携带 Bearer Token 的通道） */
  readonly ticket: TicketOperations
}

// ─── 子功能类型 re-export ───

export type { ApiKey, ApiKeyOperations, ApiKeySortDirection, ApiKeySortField, CreateApiKeyOptions, CreateApiKeyResult, ListApiKeysOptions, VerifiedApiKey } from './authn/apikey/iam-authn-apikey-types.js'
export type { ApiKeyCredentials, AuthnOperations, AuthRequestContext, AuthStrategy, CaptchaOperation, Credentials, ExternalLoginResult, IamCaptchaChallenge, LdapCredentials, OtpCredentials, PasswordCredentials, ProviderOperations } from './authn/iam-authn-types.js'
export type { LdapClientFactory } from './authn/ldap/iam-authn-ldap-strategy.js'
export type { AuthzOperations, Permission, PermissionQueryOptions, PermissionType, Role } from './authz/iam-authz-types.js'
export type { IamPublicConfig } from './iam-public-config.js'
export type { AuthResult, CreateSessionOptions, Session, SessionData, SessionFieldUpdates, SessionOperations, TokenPair } from './session/iam-session-types.js'
export type { ConsumedTicket, ConsumeTicketOptions, IssuedTicket, IssueTicketOptions, TicketGrant, TicketOperations } from './ticket/iam-ticket-types.js'
export type { AgreementDisplay, ListUsersOptions, RegisterOptions, RegisterResult, StoredUser, UpdateCurrentUserInput, UpdateUserWithRolesInput, User, UserOperations, UserSortDirection, UserSortField } from './user/iam-user-types.js'
