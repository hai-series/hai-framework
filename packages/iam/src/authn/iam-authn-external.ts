import type { HaiResult } from '@h-ai/core'
import type { AuthzOperations } from '../authz/iam-authz-types.js'
import type { IamConfig } from '../iam-config.js'
import type { AuthResult } from '../session/iam-session-types.js'
import type { UserRepository } from '../user/iam-user-repository-user.js'
import type { StoredUser } from '../user/iam-user-types.js'
import type { AuthenticatedUser, AuthnOperations, AuthRequestContext, ExternalLoginResult, ProviderOperations } from './iam-authn-types.js'
import type { LdapClientFactory } from './ldap/iam-authn-ldap-strategy.js'
import type { PasswordStrategyResult } from './password/iam-authn-password-strategy.js'
import { createHash, randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { credential } from '@h-ai/credential'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import { z } from 'zod'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'
import { createTicketOperations } from '../ticket/iam-ticket-functions.js'
import { lockIamUser } from '../user/iam-user-repository-user.js'
import { isUserActive, toUser } from '../user/iam-user-utils.js'
import { createLoginAccessCheck } from './iam-authn-access.js'
import { verifyIamCaptcha } from './iam-authn-captcha.js'
import { EXTERNAL_IDENTITY_TABLE, insertIdentity, linkedUserId } from './iam-authn-external-repository.js'
import { finishOAuth, startOAuth } from './iam-authn-oauth2.js'
import { checkAccountLock, resetLoginFailures } from './iam-authn-utils.js'
import { loadLdapClientFactory } from './ldap/iam-authn-ldap-client.js'
import { verifyDirectory } from './ldap/iam-authn-ldap-strategy.js'

const reject = () => core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))
const failure = () => core.err(HaiIamError.REPOSITORY_ERROR, iamM('iam_externalRepositoryFailed'))
const proofSchema = z.object({
  id: z.string(),
  kind: z.enum(['ldap', 'oauth2']),
  issuer: z.string(),
  subject: z.string().min(1).max(255),
  username: z.string().trim().min(1).max(255),
  stamp: z.string(),
  credentialVersion: z.string(),
})
/**
 * 提供方验证通过的身份快照。仅保留本地建号和验证需要的字段。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function findAccount(value: Identity) {
 *   return linkedUserId(value.id, value.issuer, value.subject)
 * }
 * ```
 */
type Identity = Omit<z.infer<typeof proofSchema>, 'credentialVersion'> & { displayName?: string, expectedUserId?: string }
const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const purpose = 'iam:external-bind'
const tickets = createTicketOperations()

/**
 * 两种外部登录共享身份事务和单次验证。账号名只用于查重。
 * @example 模块内部上下文
 * ```ts
 * function login(options: Parameters<typeof createExternalLogin>[0], username: string, password: string) {
 *   const auth = createExternalLogin(options)
 *   return auth.loginWithLdap({ providerId: 'staff', username, password })
 * }
 * ```
 */
export function createExternalLogin(deps: {
  config: IamConfig
  providers: ProviderOperations
  ldapFactory?: LdapClientFactory
  userRepository: UserRepository
  passwordStrategy: PasswordStrategyResult
  getRegistrationRole: () => Promise<HaiResult<string | null>>
  assignRole: AuthzOperations['assignRole']
  complete: (user: AuthenticatedUser, id: string, context?: AuthRequestContext) => Promise<HaiResult<AuthResult>>
}): Pick<AuthnOperations, 'startOAuth2' | 'loginWithOAuth2' | 'loginWithLdap' | 'bindExternal'> {
  const { config, userRepository: users, passwordStrategy } = deps
  const checkAccess = createLoginAccessCheck(config.loginAccess)
  /** 每次发起和回调都重新查询。省略 ID 仅在该类型只有一个可用提供方时可确定目标。 */
  async function resolve(id?: string, kind?: 'ldap' | 'oauth2') {
    const result = await deps.providers.list()
    if (!result.success)
      return result
    const matches = result.data.filter(row => row.provider.enabled && (!kind || kind === row.provider.kind) && (id === undefined || id === row.id))
    if (matches.length !== 1) {
      return core.err(HaiIamError.LOGIN_DISABLED, iamM('iam_loginDisabled', {
        params: { type: kind ?? 'external' },
      }))
    }
    const { id: providerId, provider: p } = matches[0]
    // issuer 只标识外部账号所在的目录或授权服务。改名、轮换凭证仍能找到原绑定。
    // stamp 覆盖完整配置，用于检测发起授权或绑定后、提交前发生的配置变化。
    const issuer = digest(p.kind === 'ldap'
      ? [p.kind, p.url, p.identityAttribute]
      : [
          p.kind,
          p.issuer,
          p.authorizationEndpoint,
          p.tokenEndpoint,
          p.userInfoEndpoint,
          p.jwksUri,
          p.subjectAttribute,
        ])
    return core.ok({
      id: providerId,
      provider: p,
      issuer,
      stamp: digest(p),
    })
  }

  /** 提供方 ID、身份域摘要和稳定主体共同决定绑定，重命名不影响查找。 */
  async function bound(id: string, issuer: string, subject: string) {
    const link = await linkedUserId(id, issuer, subject)
    if (!link.success)
      return link
    return link.data
      ? users.findById(link.data)
      : core.ok(null)
  }

  /** 首次登录时在同一个事务写入本地账号、绑定和默认角色，失败时不留下半成品。 */
  async function enroll(identity: Identity): Promise<HaiResult<StoredUser>> {
    const { id, kind, issuer, subject, username, displayName } = identity
    // 哈希工作和角色查询放在事务前，避免持有 SQLite 写锁等待另一个数据库连接。
    const role = await deps.getRegistrationRole()
    if (!role.success)
      return role
    // 随机值只用来占用本地密码位置，不返回给用户，也绝不复用外部登录时提交的密码。
    const hash = await passwordStrategy.hashPassword(randomBytes(36).toString('base64url'))
    if (!hash.success)
      return hash
    return reldb.tx.wrapResult(async (tx) => {
      const saved = await users.create({
        username,
        displayName: displayName?.slice(0, 255),
        accountStatus: config.register.defaultAccountStatus,
        passwordHash: hash.data,
        localPasswordPending: true,
      }, tx)
      if (!saved.success)
        return saved
      const user = await users.findByUsername(username, tx)
      if (!user.success)
        return user
      if (!user.data)
        return failure()
      const linked = await insertIdentity(tx, id, kind, issuer, subject, user.data.id)
      if (!linked.success)
        return linked
      if (role.data) {
        const assigned = await deps.assignRole(user.data.id, role.data, tx)
        if (!assigned.success)
          return assigned
      }
      return core.ok(user.data)
    })
  }

  /** 挑战绑定到本次鉴别的主体及同名用户的凭据代次，改密或重置后失效。 */
  async function requestBinding(identity: Identity, current: StoredUser): Promise<HaiResult<ExternalLoginResult>> {
    const { id, issuer, subject, kind, stamp } = identity
    const ticket = await tickets.issue({
      purpose,
      subjectId: current.id,
      ttlMs: 300_000,
      grant: {
        id,
        issuer,
        subject,
        kind,
        username: current.username,
        stamp,
        credentialVersion: current.credentialVersion ?? '',
      },
    })
    if (!ticket.success)
      return ticket
    return core.ok({ bindingRequired: true as const, username: current.username, ...ticket.data })
  }

  /** 确定用户后才进入普通会话签发流程。恢复会话不能借外部登录创建或切换到其他账号。 */
  async function login(identity: Identity, context?: AuthRequestContext, verified?: StoredUser | null): Promise<HaiResult<ExternalLoginResult>> {
    const { id, issuer, subject, username, expectedUserId } = identity
    if (!subject.trim() || subject.length > 255 || !username.trim() || username.length > 255 || username !== username.trim())
      return reject()
    const linked = verified === undefined
      ? await bound(id, issuer, subject)
      : core.ok(verified)
    if (!linked.success)
      return linked
    let user = linked.data
    if (expectedUserId && user?.id !== expectedUserId)
      return reject()
    if (!user) {
      // 同名只触发已有账号验证，不导入外部邮箱或修改本地联系方式，避免更改找回密码的接收人。
      const found = await users.findByUsername(username)
      if (!found.success)
        return found
      if (found.data) {
        const current = found.data
        if (!isUserActive(current))
          return reject()
        // LDAP 读取绑定后还要等待目录校验。此时另一请求可能已为同一主体完成建号。
        // 用一次查询区分未绑定、同一主体和冲突主体，避免仅凭同名放行或重复签发绑定挑战。
        const existing = await reldb.sql.get<{ matches: number }>(
          `SELECT CASE WHEN issuer=? AND subject=? THEN 1 ELSE 0 END AS matches
           FROM ${EXTERNAL_IDENTITY_TABLE} WHERE user_id=? AND provider_id=?`,
          [issuer, subject, current.id, id],
        )
        if (!existing.success)
          return failure()
        if (!existing.data)
          return requestBinding(identity, current)
        if (existing.data.matches !== 1)
          return reject()
        user = current
      }
      else {
        const created = await enroll(identity)
        if (created.success) {
          user = created.data
        }
        else if (created.error.code === HaiReldbError.DUPLICATE_ENTRY.code) {
          // 并发首登只接受另一事务已经提交的同一主体绑定。唯一键冲突本身不构成身份证明。
          const retry = await bound(id, issuer, subject)
          if (!retry.success)
            return retry
          user = retry.data
        }
        else {
          return failure()
        }
      }
    }
    if (!user || !isUserActive(user))
      return reject()
    const lock = await checkAccountLock(user, config.security)
    if (!lock.success)
      return reject()
    const reset = await resetLoginFailures(users, user, config.security)
    if (!reset.success)
      return reset
    return deps.complete({
      ...toUser(user),
      credentialVersion: user.credentialVersion ?? '',
    }, id, context)
  }
  return {
    async loginWithLdap(input, context) {
      const captcha = await verifyIamCaptcha(config.captcha, 'login', input.captcha)
      if (!captcha.success)
        return captcha
      const check = checkAccess(context)
      if (!check.success)
        return check
      const row = await resolve(input.providerId, 'ldap')
      if (!row.success)
        return row
      const { id, issuer, provider: p, stamp } = row.data
      if (p.kind !== 'ldap')
        return reject()
      const result = await credential.use({
        id: p.credentialRef,
        service: 'ldap',
        target: p.url,
        purpose: 'login',
      }, async (value) => {
        if (value.type !== 'password')
          return reject()
        return verifyDirectory({
          ldapConfig: p,
          serviceAccount: value,
          ldapClientFactory: deps.ldapFactory ?? await loadLdapClientFactory(),
          username: input.username,
          password: input.password,
          failurePolicy: config.security,
          boundUser: subject => bound(id, issuer, subject),
        })
      })
      if (!result.success) {
        return result.error.code === HaiIamError.ACCOUNT_UNAVAILABLE.code || result.error.code === HaiIamError.USER_LOCKED.code
          ? reject()
          : result
      }
      const { storedUser, ...identity } = result.data
      return login({
        ...identity,
        id,
        issuer,
        kind: p.kind,
        stamp,
        expectedUserId: input.expectedUserId,
      }, context, storedUser)
    },
    async startOAuth2(input, context) {
      const captcha = await verifyIamCaptcha(config.captcha, 'login', input.captcha)
      if (!captcha.success)
        return captcha
      const check = checkAccess(context)
      if (!check.success)
        return check
      const row = await resolve(input.providerId, 'oauth2')
      if (!row.success)
        return row
      const { id, provider, stamp } = row.data
      return provider.kind === 'oauth2'
        ? startOAuth(id, provider, stamp, input.expectedUserId)
        : reject()
    },
    async loginWithOAuth2(input, context) {
      const check = checkAccess(context)
      if (!check.success)
        return check
      const identity = await finishOAuth(input, resolve)
      if (!identity.success)
        return identity
      return login(identity.data, context)
    },
    async bindExternal(input, context) {
      const check = checkAccess(context)
      if (!check.success)
        return check
      // 先原子消费再校验密码。口令错误也必须重新完成外部验证，不能反复使用同一挑战。
      const ticket = await tickets.consume(input.ticket, { purpose })
      if (!ticket.success)
        return ticket
      const proof = proofSchema.safeParse(ticket.data.grant)
      if (!proof.success)
        return reject()
      const { id, issuer, subject, kind, username, credentialVersion, stamp } = proof.data
      const row = await resolve(id, kind)
      if (!row.success || row.data.stamp !== stamp)
        return reject()
      const userId = ticket.data.subjectId
      // 只校验票据指定账号，复用本地锁定、失败计数和密码策略。
      const verified = await passwordStrategy.authenticateUser(userId, input.password)
      if (!verified.success || verified.data.credentialVersion !== credentialVersion || verified.data.username !== username)
        return reject()
      const saved = await reldb.tx.wrapResult(async (tx) => {
        // 鉴别与写入之间可能发生改名、停用或重置密码，锁住同一用户并再次检查后才允许插入。
        const lock = await lockIamUser(tx, userId)
        if (!lock.success)
          return lock
        const current = await users.findById(userId, tx)
        if (!current.success)
          return current
        if (!current.data || !isUserActive(current.data) || current.data.username !== username || (current.data.credentialVersion ?? '') !== credentialVersion)
          return reject()
        const written = await insertIdentity(tx, id, kind, issuer, subject, userId)
        return written.success
          ? core.ok(undefined)
          : reject()
      })
      return saved.success
        ? deps.complete(verified.data, id, context)
        : saved
    },
  }
}
