import type { HaiResult } from '@h-ai/core'
import type { ExternalProvider } from '../iam-config.js'
import type { AuthnOperations } from './iam-authn-types.js'
import { createHash } from 'node:crypto'
import { core } from '@h-ai/core'
import { credential } from '@h-ai/credential'
import * as oidc from 'openid-client'
import { z } from 'zod'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'
import { createTicketOperations } from '../ticket/iam-ticket-functions.js'

/**
 * 只保留 OAuth2 分支，端点经过服务端 URL 规则校验。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function needsIdToken(provider: OAuthProvider) {
 *   return provider.scope.split(/\s+/u).includes('openid')
 * }
 * ```
 */
type OAuthProvider = Extract<ExternalProvider, { kind: 'oauth2' }>
const rejected = () => core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))
const grantSchema = z.object({
  stamp: z.string(),
  nonce: z.string(),
  pkce: z.string(),
  expectedUserId: z.string().optional(),
})
const tickets = createTicketOperations()

/** 端点均来自服务端配置，回调中的参数不能更改授权服务器或回调地址。 */
function configure(p: OAuthProvider, clientId: string, secret?: string) {
  const client = new oidc.Configuration({
    issuer: p.issuer,
    authorization_endpoint: p.authorizationEndpoint,
    token_endpoint: p.tokenEndpoint,
    userinfo_endpoint: p.userInfoEndpoint,
    jwks_uri: p.jwksUri,
  }, clientId, secret, secret
    ? p.clientAuth === 'basic'
      ? oidc.ClientSecretBasic(secret)
      : oidc.ClientSecretPost(secret)
    : oidc.None())
  // Schema 仅允许本机测试地址使用 HTTP。
  if ([
    p.issuer,
    p.tokenEndpoint,
    p.userInfoEndpoint,
    p.jwksUri,
  ].some(url => url?.startsWith('http:'))) {
    oidc.allowInsecureRequests(client)
  }
  if (p.scope.split(/\s+/u).includes('openid'))
    oidc.enableNonRepudiationChecks(client)
  client.timeout = 10
  return client
}

/** 私有客户端按令牌端点取凭证，公开客户端只用客户端标识与 PKCE。 */
async function configured<T>(p: OAuthProvider, work: (client: oidc.Configuration, version: number) => Promise<HaiResult<T>>): Promise<HaiResult<T>> {
  try {
    if (p.credentialRef) {
      return await credential.use({
        id: p.credentialRef,
        service: 'oauth2',
        target: p.tokenEndpoint,
        purpose: 'login',
      }, async (value, version) => {
        if (value.type !== 'clientSecret')
          return rejected()
        return work(configure(p, value.clientId, value.clientSecret), version)
      })
    }
    return p.clientId
      ? await work(configure(p, p.clientId), 0)
      : rejected()
  }
  catch {
    core.logger.warn('OAuth authorization failed', { module: 'iam', errorCode: HaiIamError.INVALID_CREDENTIALS.code })
    return rejected()
  }
}

/**
 * 配置和密钥代次一并锁定。浏览器校验值只经同源 POST 传递，不进入授权 URL。
 * @example 模块内部上下文
 * ```ts
 * async function start(provider: OAuthProvider, stamp: string) {
 *   const result = await startOAuth('git', provider, stamp)
 *   // 返回给当前浏览器，校验值保留在该标签页。
 *   return result.success ? result.data : result
 * }
 * ```
 */
export function startOAuth(id: string, p: OAuthProvider, stamp: string, expectedUserId?: string) {
  return configured(p, async (client, version) => {
    const verifier = oidc.randomState()
    // PKCE 校验值和 OIDC nonce 只存在服务端一次性记录，浏览器只保存独立的校验值。
    const pkce = oidc.randomPKCECodeVerifier()
    const nonce = oidc.randomNonce()
    const state = await tickets.issue({
      purpose: purpose(verifier),
      subjectId: id,
      ttlMs: 300_000,
      grant: {
        stamp: `${stamp}:${version}`,
        pkce,
        nonce,
        expectedUserId,
      },
    })
    if (!state.success)
      return state
    const url = oidc.buildAuthorizationUrl(client, {
      redirect_uri: p.redirectUri,
      scope: p.scope,
      state: state.data.ticket,
      response_type: 'code',
      code_challenge: await oidc.calculatePKCECodeChallenge(pkce),
      code_challenge_method: 'S256',
      ...p.scope.split(/\s+/u).includes('openid')
        ? { nonce }
        : {},
    })
    return core.ok({ url: url.href, verifier })
  })
}

/** 状态参数会出现在 URL 中，额外校验当前浏览器持有的随机值，防止跨浏览器误用。 */
function purpose(verifier: string) {
  return `iam:oauth:${createHash('sha256').update(verifier).digest('hex')}`
}

/**
 * 一次消费原始授权上下文，检查回调和用户信息所属主体。
 * @example 模块内部上下文
 * ```ts
 * async function callback(...args: Parameters<typeof finishOAuth>) {
 *   const result = await finishOAuth(...args)
 *   return result.success ? result.data.subject : result
 * }
 * ```
 */
export async function finishOAuth(input: Parameters<AuthnOperations['loginWithOAuth2']>[0], resolve: (id: string) => Promise<HaiResult<{ provider: ExternalProvider, stamp: string, issuer: string }>>) {
  if (!input.verifier || !input.code)
    return rejected()
  const state = await tickets.consume(input.state, {
    purpose: purpose(input.verifier),
  })
  if (!state.success)
    return state
  const grant = grantSchema.safeParse(state.data.grant)
  if (!grant.success)
    return rejected()
  const id = state.data.subjectId
  const row = await resolve(id)
  if (!row.success)
    return row
  const { provider: p, stamp, issuer } = row.data
  if (p.kind !== 'oauth2' || (input.iss !== undefined && input.iss !== p.issuer))
    return rejected()
  return configured(p, async (client, version) => {
    // 配置字段或凭证版本任一改变都终止本次流程，避免将授权码交给新配置的端点。
    if (grant.data.stamp !== `${stamp}:${version}`)
      return rejected()
    const url = new URL(p.redirectUri)
    url.searchParams.set('code', input.code)
    url.searchParams.set('state', input.state)
    if (input.iss)
      url.searchParams.set('iss', input.iss)
    const openid = p.scope.split(/\s+/u).includes('openid')
    const tokens = await oidc.authorizationCodeGrant(client, url, {
      expectedState: input.state,
      pkceCodeVerifier: grant.data.pkce,
      expectedNonce: openid ? grant.data.nonce : undefined,
      idTokenExpected: openid,
    })
    let profile: Record<string, unknown>
    // OIDC 始终使用 ID Token 中的 sub。补充用户资料时由客户端库核对 UserInfo 的主体。
    if (openid) {
      const claims = tokens.claims()
      if (!claims?.sub)
        return rejected()
      profile = p.userInfoEndpoint
        ? {
            ...claims,
            ...await oidc.fetchUserInfo(client, tokens.access_token, claims.sub),
          }
        : claims
    }
    else {
      if (!p.userInfoEndpoint)
        return rejected()
      // 普通 OAuth2 仅读取配置指定的接口，令牌不进入本地会话、绑定记录或响应。
      const response = await oidc.fetchProtectedResource(client, tokens.access_token, new URL(p.userInfoEndpoint), 'GET', undefined, new Headers({ Accept: 'application/json' }))
      if (!response.ok)
        return rejected()
      const parsed = z.record(z.string(), z.unknown()).safeParse(await response.json())
      if (!parsed.success)
        return rejected()
      profile = parsed.data
    }
    const subject = profile[openid ? 'sub' : p.subjectAttribute]
    const username = profile[p.usernameAttribute]
    if ((typeof subject !== 'string' && !Number.isSafeInteger(subject)) || typeof username !== 'string')
      return rejected()
    return core.ok({
      id,
      issuer,
      stamp,
      kind: p.kind,
      subject: String(subject),
      username,
      expectedUserId: grant.data.expectedUserId,
      displayName: typeof profile.name === 'string'
        ? profile.name
        : undefined,
    })
  })
}
