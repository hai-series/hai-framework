/**
 * @h-ai/iam — 用户相关类型定义
 *
 * 包含： - 用户基础类型（User、StoredUser） - 注册选项（RegisterOptions） - 协议展示类型（AgreementDisplay） - 用户操作接口（UserOperations）
 * @module iam-user-types
 */

import type { HaiResult, PaginatedResult, PaginationOptionsInput } from '@h-ai/core'
import type { Role } from '../authz/iam-authz-types.js'

// ─── 用户查询选项 ───

/**
 * 用户列表允许的服务端排序字段。
 * @example
 * ```ts
 * import type { UserSortField } from '@h-ai/iam'
 * const value: UserSortField = 'username'
 * ```
 */
export type UserSortField = 'username' | 'email' | 'displayName' | 'accountStatus' | 'createdAt'

/**
 * 用户列表排序方向。
 * @example
 * ```ts
 * import type { UserSortDirection } from '@h-ai/iam'
 * const value: UserSortDirection = 'asc'
 * ```
 */
export type UserSortDirection = 'asc' | 'desc'

/**
 * 用户列表查询选项
 * @example
 * ```ts
 * import type { ListUsersOptions } from '@h-ai/iam'
 * const value: ListUsersOptions = { page: 1, pageSize: 20, authSource: 'ldap', roleCode: 'user', include: ['roles', 'authSource'] }
 * ```
 */
export interface ListUsersOptions extends PaginationOptionsInput {
  /** 角色 code 精确筛选，在数据库分页前执行。 */
  roleCode?: string
  /** 搜索关键字（模糊匹配用户名、邮箱、手机号、显示名称） */
  search?: string
  /** 按账号生命周期过滤，不传则返回全部。 */
  accountStatus?: User['accountStatus']
  /** 按当前 LDAP 绑定关系在分页前筛选，省略时包含全部用户。 */
  authSource?: 'local' | 'ldap' | 'oauth2'
  /** 服务端排序字段；未指定时保持按创建时间倒序的历史行为。 */
  sortBy?: UserSortField
  /** 服务端排序方向；仅在指定 sortBy 时生效，默认 desc。 */
  sortDirection?: UserSortDirection
  /** 按需返回角色和认证来源。 */
  include?: ('roles' | 'authSource')[]
}

// ─── 用户类型 ───

/**
 * 用户基础信息
 * @example
 * ```ts
 * import type { User } from '@h-ai/iam'
 * const value: User = { id: 'user-1', username: 'alice', accountStatus: 'active', createdAt: new Date(), updatedAt: new Date() }
 * ```
 */
export interface User {
  /** 用户 ID */
  id: string
  /** 用户名 */
  username: string
  /** 邮箱 */
  email?: string
  /** 手机号 */
  phone?: string
  /** 显示名称 */
  displayName?: string
  /** 头像 URL */
  avatarUrl?: string
  /** 账号类型；未设置时为长期账号。 */
  accountType?: 'permanent' | 'temporary'
  /** 唯一账号生命周期：active 可鉴别，dormant/closed 均拒绝；创建默认 active。 */
  accountStatus: 'active' | 'dormant' | 'closed'
  /** 临时账号到期时间；长期账号可为 null，临时账号必须设置。 */
  accountExpiresAt?: Date | null
  /** 最近成功登录时间，失败尝试不更新。 */
  lastLoginAt?: Date | null
  /** 初始凭据尚未更换；此时不能签发或使用普通业务会话。 */
  mustChangePassword?: boolean
  /** 外部首登生成了随机摘要，尚未自行设置本地密码。 */
  localPasswordPending?: boolean
  /** 是否邮箱验证 */
  emailVerified?: boolean
  /** 是否手机验证 */
  phoneVerified?: boolean
  /** 创建时间 */
  createdAt: Date
  /** 更新时间 */
  updatedAt: Date
  /** 扩展属性 */
  metadata?: Record<string, unknown>
  /** 仅 listUsers 显式展开时返回。返回去重后的绑定类型，无绑定为 local，与最近登录方式无关。 */
  authSources?: ('local' | 'ldap' | 'oauth2')[]
  /** 用户角色列表（仅在 include: ['roles'] 时返回） */
  roles?: Role[]
}

/**
 * 一次提交用户资料和目标角色集合。
 * @example
 * ```ts
 * import type { UpdateUserWithRolesInput } from '@h-ai/iam'
 * const changes: UpdateUserWithRolesInput = {
 *   profile: { displayName: 'Alice', accountStatus: 'active' },
 *   roleIds: ['role-editor'],
 * }
 * ```
 */
export interface UpdateUserWithRolesInput {
  /** 管理员重置的新密码。省略时保留现有密码，提供时与资料及角色一起提交。 */
  resetPassword?: string
  /** 局部资料更新，省略字段保留旧值。长期账号可传 null 显式清除到期时间。 */
  profile?: Partial<Omit<User, 'avatarUrl'>>
  /** 最终角色 ID 集合，省略时保留原分配，空数组清除分配。 */
  roleIds?: string[]
}

// ─── 协议展示类型 ───

/**
 * 用户协议/隐私协议展示配置
 * @example
 * ```ts
 * import type { AgreementDisplay } from '@h-ai/iam'
 * const value: AgreementDisplay = { userAgreementUrl: 'https://app.example.com/terms', showOnRegister: true, showOnLogin: false }
 * ```
 */
export interface AgreementDisplay {
  /** 用户协议 Markdown 正文，显示优先于 URL。 */
  userAgreementMarkdown?: string
  /** 隐私协议 Markdown 正文，显示优先于 URL。 */
  privacyPolicyMarkdown?: string
  /** 用户协议 URL */
  userAgreementUrl?: string
  /** 隐私协议 URL */
  privacyPolicyUrl?: string
  /** 注册时展示协议 */
  showOnRegister: boolean
  /** 登录时展示协议 */
  showOnLogin: boolean
}

/**
 * 内部存储用户（包含密码哈希等敏感信息）
 * @example
 * ```ts
 * import type { StoredUser } from '@h-ai/iam'
 * // 服务端存储类型；不得直接序列化给浏览器。
 * function credentialVersion(row: StoredUser): string {
 *   return row.credentialVersion ?? ''
 * }
 * ```
 */
export interface StoredUser extends User {
  /** 密码凭据代际；密码提交时原子推进，旧会话及迟到认证不得复用。 */
  credentialVersion?: string
  /** 密码重置操作的独立代际；发布/尝试推进，不影响现有登录。 */
  resetVersion?: string
  /** 当前重置令牌的 SM3 摘要，仅内部存储。 */
  resetHash?: string
  /** 重置令牌的 Unix 毫秒过期时间，由数据库时钟核验。 */
  resetExpiresAt?: number
  /** 当前重置令牌已使用的尝试次数。 */
  resetAttempts?: number
  /** 密码哈希 */
  passwordHash?: string
  /** 密码更新时间 */
  passwordUpdatedAt?: Date
  /** Redis 登录锁定状态的代际；确认密码重置时随新密码提交。 */
  loginLockoutVersion: string
}

// ─── 注册类型 ───

/**
 * 用户注册选项
 * @example
 * ```ts
 * import type { RegisterOptions } from '@h-ai/iam'
 * const value: RegisterOptions = { username: 'alice', email: 'alice@example.com', password: 'ExampleOnly123!' }
 * ```
 */
export interface RegisterOptions {
  /** 可选交互挑战证明；管理端 createUser/inviteUser 不使用。 */
  captcha?: string
  /** 服务端管理入口可指定临时账号；公开注册接口不应允许修改生命周期字段。 */
  accountType?: 'permanent' | 'temporary'
  /** 管理入口指定初始状态；公开注册 Schema 不接受此字段。 */
  accountStatus?: 'active' | 'dormant' | 'closed'
  /** 临时账号的到期时间。 */
  accountExpiresAt?: Date
  /** 用户名 */
  username: string
  /** 邮箱 */
  email?: string
  /** 手机号 */
  phone?: string
  /** 密码 */
  password: string
  /** 显示名称 */
  displayName?: string
  /** 扩展属性 */
  metadata?: Record<string, unknown>
}

/**
 * 注册结果
 * @example
 * ```ts
 * import { type RegisterResult, iam } from '@h-ai/iam'
 * const result = await iam.user.register({ username: 'alice', password: 'ExampleOnly123!' })
 * if (result.success) {
 *   const registered: RegisterResult = result.data
 *   registered.user.id
 * }
 * ```
 */
export interface RegisterResult {
  /** 用户信息 */
  user: User
  /** 协议展示信息（可选） */
  agreements?: AgreementDisplay
}

// ─── 当前用户更新类型 ───

/**
 * 当前登录用户可自行修改的字段白名单
 *
 * 仅允许修改个人资料相关字段，禁止修改安全字段（accountStatus、emailVerified、roles 等）。
 * @example
 * ```ts
 * import type { UpdateCurrentUserInput } from '@h-ai/iam'
 * const value: UpdateCurrentUserInput = { displayName: 'Alice', metadata: { theme: 'dark' } }
 * ```
 */
export interface UpdateCurrentUserInput {
  /** 用户名 */
  username?: string
  /** 邮箱 */
  email?: string
  /** 显示名称 */
  displayName?: string
  /** 手机号 */
  phone?: string
  /** 按 JSON Merge Patch 合并扩展属性，省略的键保留，值为 null 的键删除。 */
  metadata?: Record<string, unknown>
}

// ─── 用户操作接口 ───

/**
 * 用户子功能接口
 * @example
 * ```ts
 * import { type UserOperations, iam } from '@h-ai/iam'
 * // 应用已完成 RelDB、Cache、Crypto 和 IAM 初始化。
 * const operations: UserOperations = iam.user
 * const result = await operations.listUsers({ page: 1, pageSize: 20, include: ['roles'] })
 * if (!result.success) {
 *   result.error.code // 调用方将失败交给统一错误边界。
 * }
 * else {
 *   result.data
 * }
 * ```
 */
export interface UserOperations {
  /** 仅在空库引导系统管理员，返回是否由本次创建。 */
  bootstrapAdministrator: (options: { password: string, displayName?: string, email?: string }) => Promise<HaiResult<boolean>>
  /** 限定管理写入代次，要求操作者保有 admin 角色和指定的显式授权。可选的租约核验在登记、写前与提交前执行。 */
  runAdminMutation: <T>(actor: string, permission: string, work: () => Promise<HaiResult<T>>, confirmLease?: () => Promise<boolean>) => Promise<HaiResult<T>>
  /**
   * 创建独立随机初始凭据并发送短期单次邀请；不返回或通知原始初始密码。
   * initialCredentials.enabled、passwordReset 与通知通道必须就绪；接收人使用现有重置页面设密。
   * 投递未知时保留已创建账号并返回失败；核对后可通过重置通知流程恢复。
   * @param options - 可信管理端输入，必须包含通知通道对应的邮箱/手机号。
   * @param management - 可选角色分配参数。
   * @param management.roleIds - 与账号同一事务提交的角色 ID；省略沿用默认角色，空数组表示不分配。
   * @returns 创建结果或失败；不能把通知结果未知当作未创建账号。
   */
  inviteUser: (options: Omit<RegisterOptions, 'password'>, management?: { roleIds?: string[] }) => Promise<HaiResult<RegisterResult>>

  /** 批量查询最多 1000 个用户 ID，去重并保持输入顺序，忽略不存在的 ID；可批量包含角色。 */
  getUsers: (userIds: readonly string[], options?: { include?: ('roles')[] }) => Promise<HaiResult<User[]>>
  /**
   * 管理端创建账户，不受自助注册开关限制；调用端必须执行管理员授权。
   * @param options - 新账号资料和初始密码。
   * @param management - 可选角色分配参数。
   * @param management.roleIds - 与账号同一事务提交的角色 ID；省略沿用默认角色，空数组表示不分配。
   */
  createUser: (options: RegisterOptions, management?: { roleIds?: string[] }) => Promise<HaiResult<RegisterResult>>
  /**
   * 注册用户
   *
   * 校验注册开关、密码强度、用户名/邮箱唯一性后，
   * 在事务中创建用户并分配默认角色。
   *
   * @param options - 注册选项（用户名、密码、邮箱等）
   * @returns 成功返回用户信息及可选的协议展示；失败返回对应错误码
   */
  register: (options: RegisterOptions) => Promise<HaiResult<RegisterResult>>

  /**
   * 获取当前用户
   *
   * 通过访问令牌验证会话后查询用户信息。
   *
   * @param accessToken - 访问令牌
   * @returns 成功返回用户信息；令牌无效/过期返回错误
   */
  getCurrentUser: (accessToken: string) => Promise<HaiResult<User>>

  /**
   * 更新当前登录用户信息（通过 accessToken 识别用户）
   *
   * 仅允许修改白名单字段（username、email、displayName、phone、metadata），
   * 禁止修改安全字段（accountStatus、emailVerified 等）。修改用户名、邮箱或手机号时自动校验唯一性。
   *
   * @param accessToken - 访问令牌
   * @param data - 要更新的字段（仅白名单字段）
   * @returns 成功返回更新后的用户信息
   */
  updateCurrentUser: (accessToken: string, data: UpdateCurrentUserInput) => Promise<HaiResult<User>>

  /**
   * 获取用户信息
   *
   * @param userId - 用户 ID
   * @param options - 查询选项（可选 include: ['roles'] 同时返回角色列表）
   * @param options.include - 指定需要额外展开的关联字段；传入 ['roles'] 时同时返回角色列表
   * @returns 成功返回用户信息或 null（用户不存在时）
   */
  getUser: (userId: string, options?: { include?: ('roles')[] }) => Promise<HaiResult<User | null>>

  /**
   * 获取用户列表（分页 + 搜索 + 过滤）
   *
   * @param options - 分页、排序、搜索、账号状态、角色、认证来源筛选及关联数据
   * @returns 成功返回分页用户列表
   */
  listUsers: (options?: ListUsersOptions) => Promise<HaiResult<PaginatedResult<User>>>
  /**
   * 依据 accounts.dormantAfterDays 原子休眠长期未登录的账号，返回数量；0天时不执行。
   * IAM 开启自动扫描时定时调用；外露管理接口须自行验证管理员权限。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const scanned = await iam.user.scanInactiveAccounts()
   * if (!scanned.success) throw new Error(scanned.error.message)
   * ```
   */
  scanInactiveAccounts: () => Promise<HaiResult<number>>

  /**
   * 更新用户信息
   *
   * 空更新时直接返回当前用户信息。metadata 按键合并，null 删除键。头像通过 replaceAvatar 更新。
   *
   * @param userId - 用户 ID
   * @param data - 要更新的字段（displayName、email 等）
   * @returns 成功返回更新后的用户信息；用户不存在返回 USER_NOT_FOUND
   */
  updateUser: (userId: string, data: Partial<Omit<User, 'avatarUrl'>>) => Promise<HaiResult<User>>

  /**
   * 在账号事务内换头像，提交成功后返回本次实际替换的旧地址。
   * 调用方负责鉴权，为每次上传分配独立地址，并只清理本账号托管的旧文件。
   * @param userId - 已获授权的目标账号 ID。
   * @param avatarUrl - 新头像地址。
   * @param options - 本人上传时传入会话信息。管理操作由调用方鉴权。
   * @param options.accessToken - 本人的访问令牌，校验会话、目标账号及行锁内的凭据版本。
   * @returns 首次设置或地址未变时没有可清理的旧地址。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const result = await iam.user.replaceAvatar('user-1', '/assets/avatars/user-1/new.png')
   * if (result.success) {
   *   const previous = result.data.previousAvatarUrl
   * }
   * ```
   */
  replaceAvatar: (userId: string, avatarUrl: string, options?: { accessToken: string }) => Promise<HaiResult<{ previousAvatarUrl?: string }>>

  /**
   * 在同一数据库事务中保存账号资料、生命周期和角色。
   *
   * @param userId - 已由应用核验操作权限的目标账号 ID。
   * @param input - 局部资料和可选的目标角色集合。
   * @returns 成功返回提交时的用户资料。任何业务失败都回滚本次数据库写入。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * // IAM 已初始化，调用方已验证可管理 user-1 和 role-editor。
   * const updated = await iam.user.updateUserWithRoles('user-1', {
   *   profile: { displayName: 'Alice' },
   *   roleIds: ['role-editor'],
   * })
   * if (!updated.success) throw new Error(updated.error.message)
   * const name = updated.data.displayName
   * ```
   */
  updateUserWithRoles: (userId: string, input: UpdateUserWithRolesInput) => Promise<HaiResult<User>>

  /**
   * 删除用户
   *
   * 在同一事务中删除账号、角色关联和该账号的全部 API Key。提交后清理会话。
   *
   * @param userId - 用户 ID
   * @returns 成功时返回原头像地址，未设置头像时地址为空。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const removed = await iam.user.deleteUser('user-1')
   * if (removed.success) {
   *   const previous = removed.data.previousAvatarUrl
   * }
   * ```
   */
  deleteUser: (userId: string) => Promise<HaiResult<{ previousAvatarUrl?: string }>>

  /**
   * 管理员重置用户密码
   *
   * 无需旧密码，直接设置新密码（仅限管理员操作）。
   *
   * @param userId - 用户 ID
   * @param newPassword - 新密码
   * @returns 成功返回 ok；用户不存在返回 USER_NOT_FOUND，复杂度不足返回 PASSWORD_POLICY_VIOLATION，策略禁止当前密码复用时返回 PASSWORD_REUSE_NOT_ALLOWED。
   */
  adminResetPassword: (userId: string, newPassword: string) => Promise<HaiResult<void>>
  /**
   * 使用原凭据完成首次或过期改密，不需要先获得普通会话。
   * 仍执行账号状态、旧密码校验、失败锁定及新密码策略；成功后需重新登录。
   * 不存在、无本地口令或受限账号统一返回 INVALID_CREDENTIALS，不以正确密码继续探测受限账号。
   * 复杂度不足返回 PASSWORD_POLICY_VIOLATION，复用当前密码返回 PASSWORD_REUSE_NOT_ALLOWED。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const changed = await iam.user.renewPassword({ identifier: 'alice', password: 'Temporary123!', newPassword: 'ChosenPassword456!' })
   * if (!changed.success) throw new Error(changed.error.message)
   * ```
   */
  renewPassword: (input: { identifier: string, password: string, newPassword: string, captcha?: string }) => Promise<HaiResult<void>>

  /**
   * 修改密码
   *
   * 验证旧密码 → 校验新密码强度 → 哈希并更新。
   *
   * @param userId - 用户 ID
   * @param oldPassword - 旧密码
   * @param newPassword - 新密码
   * @returns 成功返回 ok；旧密码错误返回 INVALID_CREDENTIALS，复杂度不足返回 PASSWORD_POLICY_VIOLATION，策略禁止当前密码复用时返回 PASSWORD_REUSE_NOT_ALLOWED。
   */
  changePassword: (userId: string, oldPassword: string, newPassword: string) => Promise<HaiResult<void>>

  /**
   * 当前登录用户修改密码
   *
   * 通过访问令牌识别用户 → 验证旧密码 → 校验新密码强度 → 哈希并更新 → 清除该用户所有会话。
   *
   * @param accessToken - 当前用户的访问令牌
   * @param oldPassword - 旧密码
   * @param newPassword - 新密码
   * @returns 成功返回 ok；旧密码错误返回 INVALID_CREDENTIALS，复杂度不足返回 PASSWORD_POLICY_VIOLATION，策略禁止当前密码复用时返回 PASSWORD_REUSE_NOT_ALLOWED。
   */
  changeCurrentUserPassword: (
    accessToken: string,
    oldPassword: string,
    newPassword: string,
  ) => Promise<HaiResult<void>>

  /**
   * 请求密码重置
   *
   * 查找用户 → 条件发布重置令牌（用户数据库行、SM3 摘要及 resetVersion）→ 通知业务层。
   * 即使用户不存在也返回 ok（防止用户枚举攻击）。
   *
   * @param identifier - 用户标识（邮箱）
   * @returns 用户不存在返回 ok；发布冲突、存储故障或投递未知返回失败，通知不自动重发。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const requested = await iam.user.requestPasswordReset('alice@example.com')
   * if (!requested.success)
   *   requested.error.code // 投递未知不能当作成功或由调用端擅自重发通知。
   * ```
   */
  requestPasswordReset: (identifier: string, options?: { captcha?: string }) => Promise<HaiResult<void>>

  /**
   * 确认密码重置
   *
   * 条件计次并取得代际 → 验证密码策略 → 最终 SQL 同时校验代际/有效期/状态并改密、消费令牌。
   * 凭据代际已在数据库推进，后续缓存清理失败也不能重新授权旧会话。
   *
   * @param token - 重置令牌（明文，由 requestPasswordReset 生成并由业务层发送给用户）
   * @param newPassword - 新密码
   * @returns 成功返回 ok；令牌无效/过期返回 RESET_TOKEN_INVALID，尝试超限返回 RESET_TOKEN_MAX_ATTEMPTS，复杂度不足返回 PASSWORD_POLICY_VIOLATION，策略禁止当前密码复用时返回 PASSWORD_REUSE_NOT_ALLOWED。
   * @example
   * ```ts
   * import { iam } from '@h-ai/iam'
   * const result = await iam.user.confirmPasswordReset('token-from-recovery-link', 'ExampleOnly123!')
   * if (!result.success)
   *   result.error.code
   * ```
   */
  confirmPasswordReset: (token: string, newPassword: string) => Promise<HaiResult<void>>

  /**
   * 验证密码强度（同步方法）
   *
   * 根据密码策略校验长度、大小写、数字、特殊字符等要求。
   *
   * @param password - 待校验的密码
   * @returns 通过返回 ok；不合规返回 PASSWORD_POLICY_VIOLATION
   */
  validatePassword: (password: string) => HaiResult<void>
}
