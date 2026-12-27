/**
 * @h-ai/iam — 用户子功能工厂
 *
 * 提供用户管理相关操作：注册、查询、更新、密码管理等。
 * @module iam-user-functions
 */

import type { HaiError, HaiResult, PaginatedResult } from '@h-ai/core'
import type { DmlWithTxOperations } from '@h-ai/reldb'
import type { PasswordStrategyResult } from '../authn/password/iam-authn-password-strategy.js'
import type { AuthzOperations } from '../authz/iam-authz-types.js'
import type { IamConfig, PasswordResetConfig, RegisterConfig, SecurityConfig } from '../iam-config.js'
import type { IamNotificationContext } from '../iam-types.js'
import type { SessionOperations } from '../session/iam-session-types.js'
import type { UserRepository } from './iam-user-repository-user.js'
import type {
  ListUsersOptions,
  RegisterOptions,
  RegisterResult,
  StoredUser,
  UpdateCurrentUserInput,
  User,
  UserOperations,
  UserSortField,
} from './iam-user-types.js'
import { core } from '@h-ai/core'
import { crypto, HaiCryptoError } from '@h-ai/crypto'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import { verifyIamCaptcha } from '../authn/iam-authn-captcha.js'

import { EXTERNAL_IDENTITY_TABLE } from '../authn/iam-authn-external-repository.js'
import { checkAccountLock, mapPasswordWorkError, recordLoginFailure, rejectMissingPasswordCredentials, resetLoginFailures } from '../authn/iam-authn-utils.js'
import { buildAgreementDisplay } from '../iam-agreement.js'
import { AgreementConfigSchema, PasswordResetConfigSchema, RegisterConfigSchema, SecurityConfigSchema } from '../iam-config.js'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'
import { generateToken } from '../session/iam-session-utils.js'
import { bootstrapComplete, recordBootstrap, reserveBootstrap, runAdminMutation } from './iam-user-administration.js'
import { createDbUserRepository, lockIamUser, updateIamUserProfile } from './iam-user-repository-user.js'
import { isUserActive, toUser, validateAccountPolicy } from './iam-user-utils.js'

const logger = core.logger.child({ module: 'iam', scope: 'user' })

/**
 * 用户列表排序字段到数据库列的受控映射。
 *
 * 排序列不能直接使用调用方传入的字符串拼接 SQL；该白名单同时保证 API 契约与存储列名解耦。
 */
const USER_SORT_COLUMNS: Record<UserSortField, string> = {
  /** 用户名列。 */
  username: 'username',
  /** 邮箱列。 */
  email: 'email',
  /** 用户显示名称列。 */
  displayName: 'display_name',
  /** 账号生命周期列。 */
  accountStatus: 'account_status',
  /** 用户创建时间列。 */
  createdAt: 'created_at',
}

// ─── 子功能依赖 ───

/**
 * 用户子功能依赖
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function assemble(deps: UserOperationsDeps) {
 *   const result = await createUserOperations(deps)
 *   if (!result.success)
 *     return result
 *   return result.data.getUser('user-1')
 * }
 * ```
 */
export interface UserOperationsDeps {
  config: IamConfig
  passwordStrategyResult: PasswordStrategyResult
  sessionFunctions: SessionOperations
  revokeCredentialSessions: (userId: string, credentialVersion: string) => Promise<HaiResult<number>>
  authzFunctions: AuthzOperations
  /** 密码重置令牌回调（由业务层注入） */
  onPasswordResetRequest?: (user: User, token: string, context: IamNotificationContext) => Promise<void>
}

/**
 * 创建用户子功能
 *
 * 内部创建用户存储，组装用户管理操作接口。
 * @param deps - 由 IAM 生命周期按依赖顺序创建的内部组件。
 * @returns 成功返回数据，失败返回业务或基础设施错误；调用方必须先判断 success。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function list(deps: UserOperationsDeps) {
 *   const result = await createUserOperations(deps)
 *   if (!result.success)
 *     return result
 *   return result.data.listUsers({ page: 1, pageSize: 20 })
 * }
 * ```
 */
export async function createUserOperations(deps: UserOperationsDeps): Promise<HaiResult<UserOperations>> {
  try {
    const userRepository = await createDbUserRepository()
    const functions = buildUserFunctions({ ...deps, userRepository })

    logger.info('User sub-feature initialized')
    return core.ok(functions)
  }
  catch (error) {
    logger.error('User sub-feature initialization failed', { error })
    return core.err(
      HaiIamError.CONFIG_ERROR,
      iamM('iam_initComponentFailed'),
      error,
    )
  }
}

// ─── 纯工具函数 ───

/**
 * 判断更新数据中是否包含有效字段
 *
 * @param data - 用户更新数据
 * @returns 包含至少一个非 undefined 字段返回 true
 */
function hasUpdateFields(data: Partial<User>): boolean {
  return Object.values(data).some(value => value !== undefined)
}

/**
 * 构建存储层错误响应
 *
 * @param messageKey - i18n 消息键
 * @param message - 原始错误消息
 * @returns 包含 REPOSITORY_ERROR 码的错误 HaiResult
 */
function mapRepositoryError(messageKey: Parameters<typeof iamM>[0], message: string) {
  return core.err(
    HaiIamError.REPOSITORY_ERROR,
    iamM(messageKey, {
      params: { message },
    }),
  )
}

/**
 * 将底层更新错误转换为领域层 IAM 错误。
 *
 * @param error 底层结构化错误
 * @returns 领域层错误结果
 */
function mapUpdateErrorAsDomainError(error: HaiError): HaiResult<never> {
  if (error.code === HaiReldbError.DUPLICATE_ENTRY.code) {
    return core.err(
      HaiIamError.USER_ALREADY_EXISTS,
      iamM('iam_userAlreadyExist'),
    )
  }

  return mapRepositoryError('iam_updateUserFailed', error.message)
}

/**
 * 更新用户前校验用户名和邮箱唯一性。
 *
 * @param userRepository - 用户仓库
 * @param current - 在同一事务中加锁的用户
 * @param data - 待更新用户字段
 * @param tx - 组合更新时与资料、角色使用同一个事务快照
 * @returns 唯一性校验结果
 */
async function validateUniqueFieldsForUpdate(
  userRepository: UserRepository,
  current: StoredUser,
  data: Partial<User>,
  tx: DmlWithTxOperations,
): Promise<HaiResult<void>> {
  if (data.username && data.username !== current.username) {
    const usernameExistsResult = await userRepository.existsByUsername(data.username, tx)
    if (!usernameExistsResult.success) {
      return mapRepositoryError('iam_queryUserFailed', usernameExistsResult.error.message) as HaiResult<void>
    }
    if (usernameExistsResult.data) {
      return core.err(
        HaiIamError.USER_ALREADY_EXISTS,
        iamM('iam_usernameAlreadyExist'),
      )
    }
  }

  if (data.email && data.email !== current.email) {
    const emailExistsResult = await userRepository.existsByEmail(data.email, tx)
    if (!emailExistsResult.success) {
      return mapRepositoryError('iam_queryUserFailed', emailExistsResult.error.message) as HaiResult<void>
    }
    if (emailExistsResult.data) {
      return core.err(
        HaiIamError.USER_ALREADY_EXISTS,
        iamM('iam_emailAlreadyUsed'),
      )
    }
  }

  return core.ok(undefined)
}

function checkAccountUpdate(current: StoredUser, data: Partial<User>) {
  // undefined 表示保留原值，null 才是显式清空到期时间。
  return validateAccountPolicy({
    accountType: data.accountType === undefined
      ? current.accountType
      : data.accountType,
    accountStatus: data.accountStatus === undefined
      ? current.accountStatus
      : data.accountStatus,
    accountExpiresAt: data.accountExpiresAt === undefined
      ? current.accountExpiresAt
      : data.accountExpiresAt,
  })
}

// ─── 内部实现 ───

/**
 * 子功能构建器共享上下文
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function currentUser(context: UserFnContext) {
 *   const stored = await context.userRepository.findByUsername('alice')
 *   if (!stored.success)
 *     return stored
 *   return stored.data ? toUser(stored.data) : null
 * }
 * ```
 */
interface UserFnContext {
  userRepository: UserRepository
  validatePassword: (password: string) => HaiResult<void>
  hashPassword: (password: string) => Promise<HaiResult<string>>
  sessionFunctions: SessionOperations
  revokeCredentialSessions: UserOperationsDeps['revokeCredentialSessions']
  authzFunctions: AuthzOperations
  config: IamConfig
  registerConfig: RegisterConfig
  agreementConfig: IamConfig['agreements']
  resetConfig: PasswordResetConfig
  loginConfig: SecurityConfig
  onPasswordResetRequest?: (user: User, token: string, context: IamNotificationContext) => Promise<void>
}

/** 注册和所有改密入口共用强度规则；首次/过期改密不得以相同密码清除限制。 */
async function validatePasswordReplacement(ctx: UserFnContext, user: StoredUser, password: string): Promise<HaiResult<void>> {
  const strength = ctx.validatePassword(password)
  if (!strength.success)
    return strength
  if (user.passwordHash && ((user.mustChangePassword && ctx.config.password?.requireInitialChange) || ctx.config.password?.preventSamePassword || (ctx.config.password?.expirationDays ?? 0) > 0)) {
    const same = await crypto.password.verifyAsync(password, user.passwordHash)
    if (!same.success) {
      return same.error.code === HaiCryptoError.PASSWORD_BUSY.code
        ? mapPasswordWorkError(same.error)
        : same
    }
    if (same.data)
      return core.err(HaiIamError.PASSWORD_REUSE_NOT_ALLOWED, iamM('iam_passwordMustDiffer'))
  }
  return core.ok(undefined)
}

// ─── 注册操作 ───

/**
 * 构建用户注册相关操作
 */
function buildRegistrationOps(ctx: UserFnContext): Pick<UserOperations, 'register' | 'createUser' | 'bootstrapAdministrator' | 'runAdminMutation' | 'validatePassword'> {
  const { userRepository, authzFunctions, config, registerConfig, agreementConfig } = ctx
  const { validatePassword, hashPassword } = ctx

  /**
   * 校验注册前置条件
   */
  async function validateRegisterPreconditions(options: RegisterOptions): Promise<HaiResult<void>> {
    const accountPolicy = validateAccountPolicy(options)
    if (!accountPolicy.success)
      return accountPolicy
    const validateResult = validatePassword(options.password)
    if (!validateResult.success)
      return validateResult

    const existsResult = await userRepository.existsByUsername(options.username)
    if (!existsResult.success)
      return existsResult
    if (existsResult.success && existsResult.data) {
      return core.err(
        HaiIamError.USER_ALREADY_EXISTS,
        iamM('iam_usernameAlreadyExist'),
      )
    }

    if (options.email) {
      const emailExistsResult = await userRepository.existsByEmail(options.email)
      if (!emailExistsResult.success)
        return emailExistsResult
      if (emailExistsResult.success && emailExistsResult.data) {
        return core.err(
          HaiIamError.USER_ALREADY_EXISTS,
          iamM('iam_emailAlreadyUsed'),
        )
      }
    }

    return core.ok(undefined)
  }

  async function createUser(options: RegisterOptions, managed: boolean, roleIds?: string[], bootstrap = false): Promise<HaiResult<RegisterResult>> {
    // 校验前置条件
    const preResult = await validateRegisterPreconditions(options)
    if (!preResult.success)
      return preResult as HaiResult<RegisterResult>

    // 哈希密码
    const hashResult = await hashPassword(options.password)
    if (!hashResult.success)
      return hashResult as HaiResult<RegisterResult>

    let defaultRoleId: string | undefined
    if (roleIds === undefined && config.rbac?.enabled && config.rbac.defaultRole) {
      const role = await authzFunctions.getRoleByCode(config.rbac.defaultRole)
      if (!role.success)
        return role
      if (!role.data)
        return core.err(HaiIamError.ROLE_NOT_FOUND, iamM('iam_roleNotExist'))
      defaultRoleId = role.data.id
    }

    const committed = await reldb.tx.wrapResult(async (tx) => {
      if (bootstrap) {
        const reserved = await reserveBootstrap(tx)
        if (!reserved.success)
          return reserved
      }
      const created = await userRepository.create({
        username: options.username,
        email: options.email,
        phone: options.phone,
        displayName: options.displayName,
        accountType: options.accountType ?? 'permanent',
        accountStatus: options.accountStatus ?? 'active',
        accountExpiresAt: options.accountExpiresAt,
        mustChangePassword: managed && config.password?.requireInitialChange === true,
        emailVerified: false,
        phoneVerified: false,
        passwordHash: hashResult.data,
        passwordUpdatedAt: new Date(),
        metadata: options.metadata,
      }, tx)
      if (!created.success)
        return mapUpdateErrorAsDomainError(created.error)

      const user = await userRepository.findByUsername(options.username, tx)
      if (!user.success)
        return user
      if (!user.data)
        return core.err(HaiIamError.USER_NOT_FOUND, iamM('iam_userNotExist'))

      if (roleIds !== undefined) {
        const assigned = await authzFunctions.syncRoles(user.data.id, roleIds, tx)
        if (!assigned.success)
          return assigned
      }
      else if (defaultRoleId !== undefined) {
        const assigned = await authzFunctions.assignRole(user.data.id, defaultRoleId, tx)
        if (!assigned.success)
          return assigned
      }

      if (bootstrap) {
        const recorded = await recordBootstrap(tx, user.data.id)
        if (!recorded.success)
          return recorded
      }
      return core.ok(user.data)
    })
    if (!committed.success) {
      return committed.error.code === HaiReldbError.TRANSACTION_FAILED.code
        ? mapRepositoryError('iam_createUserFailed', committed.error.message)
        : committed
    }

    logger.info('User registered', { userId: committed.data.id })
    return core.ok({
      user: toUser(committed.data),
      agreements: buildAgreementDisplay(agreementConfig, agreementConfig.showOnRegister),
    })
  }

  return {
    runAdminMutation,
    async bootstrapAdministrator(options) {
      const role = await authzFunctions.getRoleByCode('admin')
      if (!role.success)
        return role
      if (!role.data)
        return core.err(HaiIamError.ROLE_NOT_FOUND, iamM('iam_roleNotExist'))
      if (await bootstrapComplete())
        return core.ok(false)
      const result = await createUser({ ...options, username: 'admin' }, true, [role.data.id], true)
      if (result.success)
        return core.ok(true)
      if ((result.error.code === HaiIamError.USER_ALREADY_EXISTS.code || result.error.code === HaiIamError.CONFLICT.code) && await bootstrapComplete())
        return core.ok(false)
      return result
    },
    createUser: (options, management) => createUser(options, true, management?.roleIds),
    async register(options) {
      const captcha = await verifyIamCaptcha(ctx.config.captcha, 'register', options.captcha)
      if (!captcha.success)
        return captcha
      if (!registerConfig.enabled)
        return Promise.resolve(core.err(HaiIamError.REGISTER_DISABLED, iamM('iam_registerDisabled')))
      return createUser({ ...options, accountStatus: registerConfig.defaultAccountStatus }, false)
    },
    validatePassword(password: string): HaiResult<void> {
      return validatePassword(password)
    },
  }
}

// ─── 查询操作 ───

/**
 * 构建用户查询操作
 */
function buildUserQueryOps(ctx: UserFnContext): Pick<UserOperations, 'getCurrentUser' | 'getUser' | 'getUsers' | 'listUsers'> {
  const { userRepository, sessionFunctions, authzFunctions } = ctx

  return {
    async getUsers(userIds, options) {
      if (userIds.length > 1000 || userIds.some(id => typeof id !== 'string' || !id.trim()))
        return core.err(HaiIamError.INVALID_ARGUMENT, iamM('iam_batchUserIdsInvalid'))
      const ids = [
        ...new Set(userIds),
      ]
      const found = new Map<string, User>()
      // 小批次控制占位符数量，兼容数据库限制；不为每个用户发起查询。
      for (let offset = 0; offset < ids.length; offset += 500) {
        const batch = ids.slice(offset, offset + 500)
        const users = await userRepository.findAll({ where: `id IN (${batch.map(() => '?').join(', ')})`, params: batch })
        if (!users.success)
          return users
        for (const user of users.data)
          found.set(user.id, toUser(user))
      }
      const items = ids.flatMap(id => found.has(id)
        ? [
            found.get(id)!,
          ]
        : [])
      if (options?.include?.includes('roles') && items.length) {
        const roles = await authzFunctions.getUserRolesForMany(items.map(user => user.id))
        if (!roles.success)
          return roles
        for (const user of items)
          user.roles = roles.data.get(user.id) ?? []
      }
      return core.ok(items)
    },

    async getCurrentUser(accessToken: string): Promise<HaiResult<User>> {
      const verifyResult = await sessionFunctions.verifyToken(accessToken)
      if (!verifyResult.success) {
        return verifyResult as HaiResult<User>
      }

      const userResult = await userRepository.findById(verifyResult.data.userId)
      if (!userResult.success) {
        return mapRepositoryError('iam_queryUserFailed', userResult.error.message) as HaiResult<User>
      }

      if (!userResult.data) {
        return core.err(
          HaiIamError.USER_NOT_FOUND,
          iamM('iam_userNotExist'),
        )
      }

      return core.ok(toUser(userResult.data))
    },

    async getUser(userId: string, options?: { include?: ('roles')[] }): Promise<HaiResult<User | null>> {
      const userResult = await userRepository.findById(userId)
      if (!userResult.success) {
        return mapRepositoryError('iam_queryUserFailed', userResult.error.message) as HaiResult<User | null>
      }

      if (!userResult.data) {
        return core.ok(null)
      }

      const user = toUser(userResult.data)

      if (options?.include?.includes('roles')) {
        const rolesResult = await authzFunctions.getUserRoles(userId)
        if (!rolesResult.success)
          return rolesResult
        user.roles = rolesResult.data
      }

      return core.ok(user)
    },

    async listUsers(options?: ListUsersOptions): Promise<HaiResult<PaginatedResult<User>>> {
      const conditions: string[] = []
      const params: unknown[] = []

      if (options?.search) {
        // 转义 LIKE 通配符，防止用户输入 % 或 _ 产生非预期匹配
        const escaped = options.search.replace(/[!%_]/g, '!$&')
        const keyword = `%${escaped}%`
        conditions.push('(username LIKE ? ESCAPE \'!\' OR email LIKE ? ESCAPE \'!\' OR phone LIKE ? ESCAPE \'!\' OR display_name LIKE ? ESCAPE \'!\')')
        params.push(keyword, keyword, keyword, keyword)
      }

      if (options?.accountStatus !== undefined) {
        if (!['active', 'dormant', 'closed'].includes(options.accountStatus))
          return core.err(HaiIamError.INVALID_ARGUMENT, iamM('iam_accountPolicyInvalid'))
        conditions.push('account_status = ?')
        params.push(options.accountStatus)
      }

      const source = options?.authSource
      const includeSource = options?.include?.includes('authSource')
      if (source !== undefined && !['local', 'ldap', 'oauth2'].includes(source))
        return core.err(HaiIamError.INVALID_ARGUMENT, iamM('iam_authSourceInvalid'))
      if (source === 'local') {
        conditions.push(`id NOT IN (SELECT user_id FROM ${EXTERNAL_IDENTITY_TABLE})`)
      }
      else if (source) {
        conditions.push(`id IN (SELECT user_id FROM ${EXTERNAL_IDENTITY_TABLE} WHERE kind = ?)`)
        params.push(source)
      }

      if (options?.roleCode) {
        // 关系表属于 IAM 内部；应用只传角色 code，不接触表结构或先分页后过滤。
        conditions.push('EXISTS (SELECT 1 FROM hai_iam_user_roles ur JOIN hai_iam_roles r ON r.id = ur.role_id WHERE ur.user_id = hai_iam_users.id AND r.code = ?)')
        params.push(options.roleCode)
      }

      const where = conditions.length > 0
        ? conditions.join(' AND ')
        : undefined
      /** 未指定排序时保持既有的创建时间倒序，避免改变调用方历史结果。 */
      const sortColumn = options?.sortBy ? USER_SORT_COLUMNS[options.sortBy] : USER_SORT_COLUMNS.createdAt
      /** 仅接受声明的 asc；其余情况均为默认 desc，防止将外部输入拼入 SQL。 */
      const sortDirection = options?.sortBy && options.sortDirection === 'asc'
        ? 'ASC'
        : 'DESC'

      const usersResult = await userRepository.findPage({
        where,
        params: params.length > 0
          ? params
          : undefined,
        orderBy: `${sortColumn} ${sortDirection}`,
        pagination: options
          ? { page: options.page, pageSize: options.pageSize }
          : undefined,
      })
      if (!usersResult.success) {
        return mapRepositoryError('iam_queryUserListFailed', usersResult.error.message) as HaiResult<PaginatedResult<User>>
      }

      const items = usersResult.data.items.map(toUser)

      if (includeSource && items.length > 0) {
        // 按用户批量读取所有来源，即使已按其中一种来源筛选。
        const ids = items.map(u => u.id)
        const bindings = await reldb.sql.query<{ user_id: string, kind: 'ldap' | 'oauth2' }>(
          `SELECT DISTINCT user_id,kind FROM ${EXTERNAL_IDENTITY_TABLE} WHERE user_id IN (${ids.map(() => '?').join(', ')}) ORDER BY kind`,
          ids,
        )
        if (!bindings.success)
          return core.err(HaiIamError.REPOSITORY_ERROR, iamM('iam_externalRepositoryFailed'), bindings.error)
        const byUser = new Map<string, ('ldap' | 'oauth2')[]>()
        for (const row of bindings.data) {
          byUser.set(row.user_id, [
            ...byUser.get(row.user_id) ?? [],
            row.kind,
          ])
        }
        for (const user of items)
          user.authSources = byUser.get(user.id) ?? ['local']
      }

      if (options?.include?.includes('roles') && items.length > 0) {
        const userIds = items.map(u => u.id)
        const rolesMapResult = await authzFunctions.getUserRolesForMany(userIds)
        if (!rolesMapResult.success)
          return rolesMapResult
        for (const user of items)
          user.roles = rolesMapResult.data.get(user.id) ?? []
      }

      return core.ok({
        items,
        total: usersResult.data.total,
        page: usersResult.data.page,
        pageSize: usersResult.data.pageSize,
      })
    },
  }
}

// ─── 变更操作 ───

/**
 * 构建用户变更操作（更新、删除）
 */
function buildUserMutationOps(ctx: UserFnContext): Pick<UserOperations, 'updateCurrentUser' | 'updateUser' | 'updateUserWithRoles' | 'deleteUser'> {
  const { userRepository, sessionFunctions, authzFunctions, revokeCredentialSessions } = ctx

  async function updateAccount(
    userId: string,
    profile: Partial<User>,
    roleIds?: string[],
    expectedCredentialVersion?: string,
    resetPassword?: string,
  ): Promise<HaiResult<User>> {
    // 密码验证与哈希在锁外完成。事务内核对凭据版本，避免覆盖并发改密。
    let replacement: { version: string, hash: string } | undefined
    if (resetPassword !== undefined) {
      const snapshot = await userRepository.findById(userId)
      if (!snapshot.success)
        return snapshot
      if (!snapshot.data)
        return core.err(HaiIamError.USER_NOT_FOUND, iamM('iam_userNotExist'))
      const valid = await validatePasswordReplacement(ctx, snapshot.data, resetPassword)
      if (!valid.success)
        return valid
      const hashed = await ctx.hashPassword(resetPassword)
      if (!hashed.success)
        return hashed
      replacement = { version: snapshot.data.credentialVersion ?? '', hash: hashed.data }
    }
    const changesProfile = hasUpdateFields(profile)
    const committed = await reldb.tx.wrapResult(async (tx): Promise<HaiResult<{ user: User, revokedVersion?: string }>> => {
      const locked = await lockIamUser(tx, userId)
      if (!locked.success)
        return locked
      const current = await userRepository.findById(userId, tx)
      if (!current.success)
        return current
      if (!current.data)
        return core.err(HaiIamError.USER_NOT_FOUND, iamM('iam_userNotExist'))

      const credentialVersion = current.data.credentialVersion ?? ''
      if (expectedCredentialVersion !== undefined && expectedCredentialVersion !== credentialVersion)
        return core.err(HaiIamError.SESSION_INVALID, iamM('iam_sessionExpired'))

      const accountPolicy = checkAccountUpdate(current.data, profile)
      if (!accountPolicy.success)
        return accountPolicy
      let revokedVersion: string | undefined
      if (replacement) {
        if (credentialVersion !== replacement.version)
          return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))
        const written = await userRepository.setPassword({
          userId,
          expectedVersion: replacement.version,
          passwordHash: replacement.hash,
          mustChangePassword: ctx.config.password?.requireInitialChange === true,
        }, tx)
        if (!written.success)
          return written
        if (!written.data)
          return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))
        revokedVersion = credentialVersion
      }
      if (changesProfile) {
        const unique = await validateUniqueFieldsForUpdate(userRepository, current.data, profile, tx)
        if (!unique.success)
          return unique
        const updated = await updateIamUserProfile(userRepository, tx, current.data, profile, replacement !== undefined)
        if (!updated.success) {
          return updated.error.code === HaiReldbError.DUPLICATE_ENTRY.code
            ? mapUpdateErrorAsDomainError(updated.error)
            : updated
        }
        if (updated.data)
          revokedVersion = credentialVersion
      }
      if (roleIds !== undefined) {
        // 角色失败时，事务会同时回滚资料和凭据变更。
        const synced = await authzFunctions.syncRoles(userId, roleIds, tx)
        if (!synced.success)
          return synced
      }

      // 在提交前读取回复，避免已提交后因读失败向调用方报告写入失败。
      const updated = changesProfile || replacement
        ? await userRepository.findById(userId, tx)
        : current
      if (!updated.success)
        return updated
      if (!updated.data)
        return core.err(HaiIamError.USER_NOT_FOUND, iamM('iam_userNotExist'))
      return core.ok({
        user: toUser(updated.data),
        revokedVersion,
      })
    })
    if (!committed.success)
      return committed

    if (committed.data.revokedVersion !== undefined) {
      const revoked = await revokeCredentialSessions(userId, committed.data.revokedVersion)
      if (!revoked.success)
        logger.warn('Account credentials revoked; session cache cleanup failed', { userId, code: revoked.error.code })
    }
    else if (roleIds !== undefined) {
      const authorization = await authzFunctions.getUserAuthorization(userId)
      const refreshed = authorization.success
        ? await sessionFunctions.patchUserSessions(userId, authorization.data)
        : authorization
      if (!refreshed.success)
        logger.warn('User roles committed; session authorization refresh failed', { userId, code: refreshed.error.code })
    }
    return core.ok(committed.data.user)
  }

  return {
    async updateCurrentUser(accessToken: string, data: UpdateCurrentUserInput): Promise<HaiResult<User>> {
      const verified = await sessionFunctions.verifyToken(accessToken)
      if (!verified.success)
        return verified

      // 显式构造字段白名单，忽略调用方传入的账号状态、角色和验证标记。
      const { username, email, displayName, avatarUrl, phone, metadata } = data
      return updateAccount(verified.data.userId, {
        username,
        email,
        displayName,
        avatarUrl,
        phone,
        metadata,
      }, undefined, verified.data.credentialVersion)
    },

    updateUser: (userId, data) => updateAccount(userId, data),
    updateUserWithRoles: (userId, { profile = {}, roleIds, resetPassword }) => updateAccount(userId, profile, roleIds, undefined, resetPassword),

    async deleteUser(userId: string): Promise<HaiResult<void>> {
      logger.debug('Deleting user', { userId })

      const userResult = await userRepository.findById(userId)
      if (!userResult.success) {
        return mapRepositoryError('iam_queryUserFailed', userResult.error.message) as HaiResult<void>
      }
      if (!userResult.data) {
        return core.err(
          HaiIamError.USER_NOT_FOUND,
          iamM('iam_userNotExist'),
        )
      }

      const txResult = await reldb.tx.begin()
      if (!txResult.success) {
        return mapRepositoryError('iam_deleteUserFailed', txResult.error.message) as HaiResult<void>
      }
      const tx = txResult.data

      try {
        // 通过 authz 子模块清理用户角色关联
        const syncResult = await authzFunctions.syncRoles(userId, [], tx)
        if (!syncResult.success) {
          await tx.rollback()
          return mapRepositoryError('iam_deleteUserFailed', syncResult.error.message) as HaiResult<void>
        }

        // 删除用户记录
        const deleteResult = await userRepository.deleteById(userId, tx)
        if (!deleteResult.success) {
          await tx.rollback()
          return mapRepositoryError('iam_deleteUserFailed', deleteResult.error.message) as HaiResult<void>
        }

        const commitResult = await tx.commit()
        if (!commitResult.success) {
          return mapRepositoryError('iam_deleteUserFailed', commitResult.error.message) as HaiResult<void>
        }
      }
      catch (error) {
        await tx.rollback()
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_deleteUserFailed', {
            params: {
              message: String(error),
            },
          }),
          error,
        )
      }

      // 事务提交后：最佳努力清理会话
      await sessionFunctions.deleteByUserId(userId)

      logger.info('User deleted', { userId })
      return core.ok(undefined)
    },
  }
}

// ─── 密码变更操作 ───

/**
 * 构建密码变更操作（管理员重置、用户改密）
 */
function buildPasswordChangeOps(ctx: UserFnContext): Pick<UserOperations, 'adminResetPassword' | 'changePassword' | 'changeCurrentUserPassword'> {
  const { userRepository, sessionFunctions, revokeCredentialSessions } = ctx
  const { hashPassword } = ctx

  async function changeLocalPassword(userId: string, oldPassword: string, newPassword: string, proof?: { providerId: string, version: string }): Promise<HaiResult<void>> {
    // 获取用户
    const userResult = await userRepository.findById(userId)
    if (!userResult.success) {
      return mapRepositoryError('iam_queryUserFailed', userResult.error.message) as HaiResult<void>
    }
    if (!userResult.data) {
      return core.err(
        HaiIamError.USER_NOT_FOUND,
        iamM('iam_userNotExist'),
      )
    }

    const user = userResult.data

    // 受限期间不比较口令；公开 renewPassword 会掩码，已有会话的操作保留具体错误。
    if (!isUserActive(user))
      return core.err(HaiIamError.ACCOUNT_UNAVAILABLE, iamM('iam_accountUnavailable'))
    const unlocked = await checkAccountLock(user, ctx.loginConfig)
    if (!unlocked.success)
      return unlocked

    // 首次设密必须同时匹配当前账号、未变更的本地密码版本和仍然存在的外部绑定。
    if (user.localPasswordPending && proof && (user.credentialVersion ?? '') === proof.version) {
      const binding = await reldb.sql.get(`SELECT user_id FROM ${EXTERNAL_IDENTITY_TABLE} WHERE user_id = ? AND provider_id = ?`, [userId, proof.providerId])
      if (!binding.success || !binding.data)
        return rejectMissingPasswordCredentials()
    }
    else {
      // 验证旧密码
      if (!user.passwordHash)
        return rejectMissingPasswordCredentials()

      const verifyResult = await crypto.password.verifyAsync(oldPassword, user.passwordHash)
      if (!verifyResult.success)
        return mapPasswordWorkError(verifyResult.error)
      if (!verifyResult.data) {
        // 记录失败计数 / 触发锁定，防止通过 changePassword 端点暴力枚举旧密码
        const failureResult = await recordLoginFailure(user, ctx.loginConfig)
        if (!failureResult.success)
          return failureResult
        return core.err(
          HaiIamError.INVALID_CREDENTIALS,
          iamM('iam_originalPasswordWrong'),
        )
      }
    }
    // 成功验证旧密码后重置失败计数
    const resetResult = await resetLoginFailures(userRepository, user, ctx.loginConfig)
    if (!resetResult.success)
      return resetResult

    // 验证新密码强度
    const validateResult = await validatePasswordReplacement(ctx, user, newPassword)
    if (!validateResult.success)
      return validateResult

    // 哈希新密码
    const hashResult = await hashPassword(newPassword)
    if (!hashResult.success)
      return hashResult as HaiResult<void>

    // 更新密码
    const updateResult = await userRepository.setPassword({ userId, expectedVersion: user.credentialVersion ?? '', passwordHash: hashResult.data })
    if (!updateResult.success)
      return updateResult
    if (!updateResult.data)
      return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))

    // 新密码已可登录，清理不得撤销随后签发的新代会话。
    const revoked = await revokeCredentialSessions(userId, user.credentialVersion ?? '')
    if (!revoked.success)
      return revoked

    logger.info('Password changed', { userId })
    return core.ok(undefined)
  }

  return {
    async adminResetPassword(userId: string, newPassword: string): Promise<HaiResult<void>> {
      logger.debug('Admin resetting user password', { userId })

      const userResult = await userRepository.findById(userId)
      if (!userResult.success) {
        return mapRepositoryError('iam_queryUserFailed', userResult.error.message) as HaiResult<void>
      }
      if (!userResult.data) {
        return core.err(
          HaiIamError.USER_NOT_FOUND,
          iamM('iam_userNotExist'),
        )
      }

      const validateResult = await validatePasswordReplacement(ctx, userResult.data, newPassword)
      if (!validateResult.success)
        return validateResult

      const hashResult = await hashPassword(newPassword)
      if (!hashResult.success)
        return hashResult as HaiResult<void>

      const updateResult = await userRepository.setPassword({
        userId,
        expectedVersion: userResult.data.credentialVersion ?? '',
        passwordHash: hashResult.data,
        mustChangePassword: ctx.config.password?.requireInitialChange === true,
      })
      if (!updateResult.success)
        return updateResult
      if (!updateResult.data)
        return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))

      // 只清理被此次重置撤销的旧代会话。
      const revoked = await revokeCredentialSessions(userId, userResult.data.credentialVersion ?? '')
      if (!revoked.success)
        return revoked

      logger.info('Admin reset password', { userId })
      return core.ok(undefined)
    },

    changePassword: (userId, oldPassword, newPassword) => changeLocalPassword(userId, oldPassword, newPassword),

    /**
     * 通过访问令牌定位当前用户并执行改密。
     *
     * @param accessToken 访问令牌
     * @param oldPassword 原密码
     * @param newPassword 新密码
     * @returns 改密执行结果
     */
    async changeCurrentUserPassword(accessToken: string, oldPassword: string, newPassword: string): Promise<HaiResult<void>> {
      const verifyResult = await sessionFunctions.verifyToken(accessToken)
      if (!verifyResult.success) {
        return verifyResult as HaiResult<void>
      }

      const session = verifyResult.data
      // 会话刷新继承最初的开始时间，不延长首次设密的五分钟窗口。
      const age = Date.now() - session.startedAt.getTime()
      const proof = session.externalProviderId && age >= 0 && age < 300_000 && !session.apiKeyId
        ? { providerId: session.externalProviderId, version: session.credentialVersion }
        : undefined
      return changeLocalPassword(session.userId, oldPassword, newPassword, proof)
    },
  }
}

// ─── 密码重置操作 ───

/** 已确定用户的凭据通知发布；邀请与公开重置共用持久代际、到期及单次提交。 */
async function issuePasswordReset(ctx: UserFnContext, stored: StoredUser): Promise<HaiResult<void>> {
  const { userRepository, onPasswordResetRequest, resetConfig } = ctx
  if (!onPasswordResetRequest)
    return core.err(HaiIamError.PASSWORD_RESET_DISABLED, iamM('iam_passwordResetDisabled'))
  const user = toUser(stored)
  // 生成 256-bit 加密安全令牌（与 session token 强度一致）
  const token = generateToken()
  const expiresAt = new Date(Date.now() + resetConfig.tokenExpiresIn * 1000)

  // 保存新令牌并替换旧令牌，尝试次数与令牌拥有同一有效期。
  const tokenHash = crypto.hash.hash(token)
  if (!tokenHash.success)
    return tokenHash
  const saveResult = await userRepository.publishPasswordReset({ user: stored, tokenHash: tokenHash.data, expiresAt })
  if (!saveResult.success)
    return saveResult
  if (!saveResult.data)
    return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))

  // 通过回调通知业务层（如发送邮件）
  try {
    await onPasswordResetRequest(user, token, { expiresAt, idempotencyKey: `iam-reset:${tokenHash.data}` })
  }
  catch {
    logger.error('Password reset callback failed', { userId: user.id })
    return core.err(HaiIamError.INTERNAL_ERROR, iamM('iam_notificationDeliveryUnknown'))
  }

  logger.info('Password reset token generated', { userId: user.id })
  return core.ok(undefined)
}

/**
 * 构建密码重置操作（请求重置、确认重置）
 */
function buildPasswordResetOps(ctx: UserFnContext): Pick<UserOperations, 'requestPasswordReset' | 'confirmPasswordReset'> {
  const { userRepository, revokeCredentialSessions, onPasswordResetRequest } = ctx
  const { hashPassword } = ctx

  return {
    async requestPasswordReset(identifier: string, options?: { captcha?: string }): Promise<HaiResult<void>> {
      const captcha = await verifyIamCaptcha(ctx.config.captcha, 'passwordReset', options?.captcha)
      if (!captcha.success)
        return captcha
      logger.debug('Password reset requested')

      const resetConfig = ctx.resetConfig
      if (!resetConfig.enabled || !onPasswordResetRequest)
        return core.err(HaiIamError.PASSWORD_RESET_DISABLED, iamM('iam_passwordResetDisabled'))

      // 根据标识符查找用户
      const userResult = await userRepository.findByIdentifier(identifier)
      if (!userResult.success) {
        // 防止用户枚举：无论是否查找失败都返回 ok
        logger.warn('Failed to look up user for password reset', { reasonCode: userResult.error.code })
        return core.ok(undefined)
      }
      if (!userResult.data) {
        // 防止用户枚举：用户不存在也返回 ok
        logger.debug('User not found for password reset')
        return core.ok(undefined)
      }

      const user = toUser(userResult.data)
      if (!isUserActive(user))
        return core.ok(undefined)

      return issuePasswordReset(ctx, userResult.data)
    },

    async confirmPasswordReset(token: string, newPassword: string): Promise<HaiResult<void>> {
      logger.debug('Confirming password reset')

      const resetConfig = ctx.resetConfig
      if (!resetConfig.enabled)
        return core.err(HaiIamError.PASSWORD_RESET_DISABLED, iamM('iam_passwordResetDisabled'))

      const tokenHash = crypto.hash.hash(token)
      if (!tokenHash.success)
        return tokenHash
      // 每次有效令牌尝试先条件推进重置代际，弱密码也计次；新尝试使迟到提交失效。
      const claimed = await userRepository.claimPasswordReset(tokenHash.data, resetConfig.maxAttempts)
      if (!claimed.success)
        return claimed
      const validateResult = await validatePasswordReplacement(ctx, claimed.data, newPassword)
      if (!validateResult.success)
        return validateResult
      const hashResult = await hashPassword(newPassword)
      if (!hashResult.success)
        return hashResult
      const committed = await userRepository.commitPasswordReset({ user: claimed.data, tokenHash: tokenHash.data, passwordHash: hashResult.data })
      if (!committed.success)
        return committed
      if (!committed.data)
        return core.err(HaiIamError.RESET_TOKEN_INVALID, iamM('iam_resetTokenInvalid'))
      // 凭据代际已在数据库推进；缓存清理失败不能重新授权旧会话。
      const revoked = await revokeCredentialSessions(claimed.data.id, claimed.data.credentialVersion ?? '')
      if (!revoked.success)
        return revoked
      logger.info('Password reset confirmed', { userId: claimed.data.id })
      return core.ok(undefined)
    },
  }
}

// ─── 组装 ───

/**
 * 组装用户操作
 *
 * 将注册、查询、变更、密码管理四类子操作组合为统一的 UserOperations。
 */
function buildUserFunctions(deps: UserBuilderDeps): UserOperations {
  const { validatePassword, hashPassword } = deps.passwordStrategyResult

  const ctx: UserFnContext = {
    ...deps,
    validatePassword,
    hashPassword,
    registerConfig: RegisterConfigSchema.parse(deps.config.register ?? {}),
    agreementConfig: AgreementConfigSchema.parse(deps.config.agreements ?? {}),
    resetConfig: PasswordResetConfigSchema.parse(deps.config.passwordReset ?? {}),
    loginConfig: SecurityConfigSchema.parse(deps.config.security ?? {}),
  }

  const passwordChanges = buildPasswordChangeOps(ctx)
  const registration = buildRegistrationOps(ctx)
  return {
    ...registration,
    ...buildUserQueryOps(ctx),
    ...buildUserMutationOps(ctx),
    ...passwordChanges,
    ...buildPasswordResetOps(ctx),
    async inviteUser(options, management) {
      const destination = ctx.resetConfig.mode === 'phone'
        ? options.phone
        : options.email
      if (!deps.config.initialCredentials?.enabled || !ctx.resetConfig.enabled || !ctx.onPasswordResetRequest || !destination)
        return core.err(HaiIamError.INVITATION_DISABLED, iamM('iam_invitationDisabled'))
      const policy = deps.passwordStrategyResult.passwordConfig
      const length = Math.min(policy.maxLength, Math.max(32, policy.minLength))
      // 初始秘密只用于内部独立散列，从不返回、投递或写入业务元数据。
      const password = (`Aa1!${Array.from({
        length: Math.ceil(length / 32),
      }, () => generateToken()).join('')}`).slice(0, length)
      const created = await registration.createUser({ ...options, password }, management)
      if (!created.success)
        return created
      const stored = await deps.userRepository.findById(created.data.user.id)
      if (!stored.success || !stored.data)
        return core.err(HaiIamError.INVITATION_DELIVERY_UNKNOWN, iamM('iam_invitationDeliveryUnknown'))
      const delivered = await issuePasswordReset(ctx, stored.data)
      if (!delivered.success)
        return core.err(HaiIamError.INVITATION_DELIVERY_UNKNOWN, iamM('iam_invitationDeliveryUnknown'), delivered.error)
      return created
    },
    async renewPassword(input) {
      const captcha = await verifyIamCaptcha(deps.config.captcha, 'renewPassword', input.captcha)
      if (!captcha.success)
        return captcha
      const found = await deps.userRepository.findByIdentifier(input.identifier)
      if (!found.success)
        return found
      if (!found.data)
        return rejectMissingPasswordCredentials()
      const changed = await passwordChanges.changePassword(found.data.id, input.password, input.newPassword)
      // 公开改密接口不以错误文案区分不存在账号、无本地口令或错误原密码。
      if (!changed.success) {
        if ([HaiIamError.ACCOUNT_UNAVAILABLE.code, HaiIamError.USER_LOCKED.code, HaiIamError.USER_NOT_FOUND.code].includes(changed.error.code))
          return rejectMissingPasswordCredentials()
        if (changed.error.code === HaiIamError.INVALID_CREDENTIALS.code)
          return core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))
      }
      return changed
    },
    async scanInactiveAccounts() {
      const days = deps.config.accounts?.dormantAfterDays ?? 0
      if (days === 0)
        return core.ok(0)
      return deps.userRepository.suspendInactive(days)
    },
  }
}

/**
 * 用户操作构建依赖；只能由 IAM 生命周期完成可信依赖装配。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function build(deps: UserBuilderDeps) {
 *   return buildUserFunctions(deps)
 * }
 * ```
 */
interface UserBuilderDeps extends UserOperationsDeps {
  userRepository: UserRepository
}
