/**
 * @h-ai/iam — LDAP 认证策略
 *
 * LDAP 目录认证方式
 * @module iam-authn-ldap-strategy
 */

import type { HaiResult } from '@h-ai/core'
import type { LdapConfig } from '../../iam-config.js'
import type { StoredUser } from '../../user/iam-user-types.js'
import type { LoginFailurePolicy } from '../iam-authn-utils.js'
import { core } from '@h-ai/core'
import { iamM } from '../../iam-i18n.js'
import { HaiIamError } from '../../iam-types.js'
import { isUserActive } from '../../user/iam-user-utils.js'
import { checkAccountLock, recordLoginFailure } from '../iam-authn-utils.js'
import { ldapEntryId } from './iam-authn-ldap-entry.js'

const logger = core.logger.child({ module: 'iam', scope: 'ldap-strategy' })

/**
 * 转义 LDAP 搜索过滤器中的特殊字符（RFC 4515）
 *
 * 防止 LDAP 注入攻击：将用户输入中的特殊字符转义为 `\xx` 形式。
 * 需转义字符：`*`、`(`、`)`、`\`、NUL（`\0`）。
 *
 * @param value - 用户输入值
 * @returns 转义后的安全字符串
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const escaped = escapeLdapFilterValue('alice*)(uid=*)')
 * const filter = `(uid=${escaped})` // 用户输入只作为值，不能扩展过滤表达式。
 * ```
 */
export function escapeLdapFilterValue(value: string): string {
  return value.replace(/[\\*()/\0]/g, (ch) => {
    const hex = ch.charCodeAt(0).toString(16).padStart(2, '0')
    return `\\${hex}`
  })
}

/**
 * LDAP 客户端接口
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function lookup(client: LdapClient) {
 *   const found = await client.search('ou=users,dc=example,dc=com', '(uid=alice)', ['uid', 'mail'])
 *   if (!found.success)
 *     return found
 *   return found.data.map(entry => entry.dn)
 * }
 * ```
 */
export interface LdapClient {
  /**
   * 绑定（认证）
   */
  bind: (dn: string, password: string) => Promise<HaiResult<void>>

  /**
   * 搜索用户
   */
  search: (base: string, filter: string, attributes: string[]) => Promise<HaiResult<LdapSearchEntry[]>>

  /**
   * 解除绑定
   */
  unbind: () => Promise<HaiResult<void>>
}

/**
 * LDAP 搜索结果条目
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const entry: LdapSearchEntry = { dn: 'uid=alice,ou=users,dc=example,dc=com', attributes: { uid: 'alice', mail: ['alice@example.com'] } }
 * const username = entry.attributes.uid
 * ```
 */
export interface LdapSearchEntry {
  /** DN */
  dn: string
  /** 属性 */
  attributes: Record<string, string | string[]>
}

/**
 * LDAP 客户端工厂只接收连接设置，服务账号在实际绑定时传入。
 * @example
 * ```ts
 * import type { LdapClientFactory, LdapConfig } from '@h-ai/iam'
 * async function check(factory: LdapClientFactory, config: LdapConfig, dn: string, password: string) {
 *   const opened = await factory(config)
 *   if (!opened.success)
 *     return opened
 *   const result = await opened.data.bind(dn, password)
 *   const closed = await opened.data.unbind()
 *   if (!closed.success)
 *     return closed
 *   return result
 * }
 * ```
 */
export type LdapClientFactory = (config: LdapConfig) => Promise<HaiResult<LdapClient>>

/**
 * 完成目录搜索和用户绑定后才返回可用于关联的稳定身份。
 * @example 模块内部上下文
 * ```ts
 * async function directorySubject(input: Parameters<typeof verifyDirectory>[0]) {
 *   const result = await verifyDirectory(input)
 *   return result.success ? result.data.subject : result
 * }
 * ```
 */
export async function verifyDirectory(input: {
  ldapConfig: LdapConfig
  /** 从凭证库按目录地址和登录用途临时解析的只读服务账号。 */
  serviceAccount: { username: string, password: string }
  ldapClientFactory: LdapClientFactory
  username: string
  password: string
  failurePolicy: LoginFailurePolicy
  boundUser: (subject: string) => Promise<HaiResult<StoredUser | null>>
}) {
  const { ldapConfig, ldapClientFactory, username, password, failurePolicy, boundUser } = input
  /**
   * 获取 LDAP 搜索结果中的属性值
   *
   * 支持单值和多值属性，多值时返回第一个。
   *
   * @param entry - LDAP 搜索结果条目
   * @param attr - 属性名
   * @returns 属性值，或 undefined
   */
  function getAttributeValue(entry: LdapSearchEntry, attr: string): string | undefined {
    const value = entry.attributes[attr]
    if (Array.isArray(value)) {
      return value[0]
    }
    return value
  }

  function rejected() {
    return core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))
  }

  if (!username.trim() || !password)
    return core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))

  // 创建 LDAP 客户端
  const clientResult = await ldapClientFactory(ldapConfig)
  if (!clientResult.success) {
    return core.err(
      HaiIamError.LDAP_CONNECTION_FAILED,
      iamM('iam_ldapConnectionFailed'),
      clientResult.error,
    )
  }

  const client = clientResult.data

  try {
    // 查询用的服务账号只在本次调用中使用，禁止缓存到客户端工厂的连接配置。
    const adminBindResult = await client.bind(input.serviceAccount.username, input.serviceAccount.password)
    if (!adminBindResult.success) {
      return core.err(
        HaiIamError.LDAP_BIND_FAILED,
        iamM('iam_ldapAdminBindFailed'),
        adminBindResult.error,
      )
    }

    // 搜索用户（转义用户输入，防止 LDAP 注入）
    const searchFilter = ldapConfig.searchFilter.replace('{{username}}', escapeLdapFilterValue(username))
    const searchResult = await client.search(
      ldapConfig.searchBase,
      searchFilter,
      [
        ...new Set([
          ldapConfig.usernameAttribute,
          ldapConfig.emailAttribute,
          ldapConfig.displayNameAttribute,
          ldapConfig.identityAttribute,
        ]),
      ],
    )

    if (!searchResult.success) {
      return core.err(
        HaiIamError.LDAP_SEARCH_FAILED,
        iamM('iam_ldapSearchFailed'),
        searchResult.error,
      )
    }

    const entries = searchResult.data
    if (entries.length !== 1)
      return rejected()

    const entry = entries[0]
    const identity = entry.attributes[ldapConfig.identityAttribute]
    const entryId = ldapEntryId(ldapConfig.identityAttribute, Array.isArray(identity)
      ? identity.length === 1
        ? identity[0]
        : undefined
      : identity)
    if (!entryId)
      return rejected()

    // 提取用户信息
    const ldapUsername = getAttributeValue(entry, ldapConfig.usernameAttribute)
    if (!ldapUsername)
      return rejected()
    const localUserResult = await boundUser(entryId)
    if (!localUserResult.success)
      return localUserResult
    const storedUser = localUserResult.data
    if (storedUser) {
      if (!isUserActive(storedUser)) {
        return core.err(
          HaiIamError.ACCOUNT_UNAVAILABLE,
          iamM('iam_accountUnavailable'),
        )
      }

      const lock = await checkAccountLock(storedUser, failurePolicy)
      if (!lock.success)
        return lock
    }

    // 用用户的 DN 进行绑定验证密码
    const userBindResult = await client.bind(entry.dn, password)
    if (!userBindResult.success) {
      if (storedUser) {
        const failureResult = await recordLoginFailure(storedUser, failurePolicy)
        if (!failureResult.success)
          return failureResult
      }
      logger.warn('LDAP user bind rejected', { userId: storedUser?.id })
      return rejected()
    }

    return core.ok({
      subject: entryId,
      username: ldapUsername,
      displayName: getAttributeValue(entry, ldapConfig.displayNameAttribute),
      storedUser,
    })
  }
  finally {
    // 确保解除绑定
    const closed = await client.unbind()
    if (!closed.success)
      logger.warn('Directory connection close failed', { errorCode: closed.error.code, traceId: closed.error.traceId })
  }
}
