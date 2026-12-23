import type { HaiResult } from '@h-ai/core'
import { Buffer } from 'node:buffer'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { credential } from '@h-ai/credential'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { iam } from '../src/index.js'
import { initIam, sqliteMemoryEnv, TEST_PASSWORD } from './helpers/iam-test-suite.js'

function data<T>(result: HaiResult<T>) {
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}
describe('oAuth2 with PKCE', () => {
  const env = sqliteMemoryEnv()
  let url = ''
  let challenge = ''
  let username = 'oauth-member'
  let subject = 'Case-A'
  let calls = 0
  let nonce = ''
  let signWithTrustedKey = true
  // 受控 OIDC 签发端使用临时密钥。JWKS 只发布受信任公钥，客户端必须实际验证签名。
  const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
  function idToken() {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
    const iat = Math.floor(Date.now() / 1000)
    const claims = {
      sub: 'oidc-subject',
      preferred_username: 'oidc-member',
      iss: url,
      aud: 'test',
      nonce,
      iat,
      exp: iat + 60,
    }
    const input = `${encode({ alg: 'RS256', kid: 'fixture' })}.${encode(claims)}`
    const signature = sign('sha256', Buffer.from(input), signWithTrustedKey ? keys.privateKey : other.privateKey)
    return `${input}.${signature.toString('base64url')}`
  }
  const secret = randomBytes(32).toString('hex')
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/jwks') {
      res.end(JSON.stringify({
        keys: [
          {
            ...keys.publicKey.export({ format: 'jwk' }),
            kid: 'fixture',
            alg: 'RS256',
            use: 'sig',
          },
        ],
      }))
    }
    else if (req.url === '/token') {
      calls++
      let body = ''
      for await (const part of req)body += part
      const fields = new URLSearchParams(body)
      expect(fields.get('client_secret')).toBe(secret)
      expect(fields.get('code')).toBe('fixture-code')
      expect(createHash('sha256').update(fields.get('code_verifier') ?? '').digest('base64url')).toBe(challenge)
      res.end(JSON.stringify({
        access_token: 'fixture-access',
        token_type: 'Bearer',
        id_token: nonce
          ? idToken()
          : undefined,
      }))
    }
    else {
      expect(req.headers.authorization).toBe('Bearer fixture-access')
      res.end(JSON.stringify({ id: subject, login: username }))
    }
  })
  beforeAll(async () => {
    await env.setup()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('Missing fixture port')
    url = `http://127.0.0.1:${address.port}`
    data(await credential.init({
      activeKeyId: 'test',
      keys: {
        test: randomBytes(32).toString('base64'),
      },
    }))
    data(await credential.create({
      id: 'test',
      service: 'oauth2',
      target: `${url}/token`,
      purpose: 'login',
      name: 'CI',
      value: { type: 'clientSecret', clientId: 'test', clientSecret: secret },
    }))
    data(await credential.authorize('test', true))
    await initIam({
      externalProviders: {
        git: {
          kind: 'oauth2',
          label: 'Git',
          credentialRef: 'test',
          clientAuth: 'post',
          scope: 'read_user',
          issuer: url,
          authorizationEndpoint: `${url}/authorize`,
          tokenEndpoint: `${url}/token`,
          userInfoEndpoint: `${url}/me`,
          redirectUri: `${url}/login`,
          usernameAttribute: 'login',
          subjectAttribute: 'id',
        },
      },
    })
  })
  afterAll(async () => {
    server.close()
    await iam.close()
    await credential.close()
    await env.cleanup()
  })
  async function begin(providerId = 'git') {
    const start = data(await iam.auth.startOAuth2({ providerId }))
    const params = new URL(start.url).searchParams
    expect(params.get('code_challenge_method')).toBe('S256')
    expect(start.url).not.toContain(secret)
    nonce = params.get('nonce') ?? ''
    challenge = params.get('code_challenge')!
    return {
      code: 'fixture-code',
      state: params.get('state')!,
      verifier: start.verifier,
    }
  }
  it('覆盖、停用、删除恢复和回调一致性', async () => {
    const state = await begin()
    data(await iam.providers.save('git', { label: 'Company' }))
    expect(data(await iam.getPublicConfig()).externalProviders).toEqual([
      { id: 'git', label: 'Company', kind: 'oauth2' },
    ])
    expect((await iam.auth.loginWithOAuth2(state)).success).toBe(false)
    expect(calls).toBe(0)
    const beforeDisabling = await begin()
    data(await iam.providers.save('git', { enabled: false }))
    expect(data(await iam.getPublicConfig()).externalProviders).toEqual([])
    expect((await iam.auth.loginWithOAuth2(beforeDisabling)).success).toBe(false)
    expect(calls).toBe(0)
    expect((await iam.auth.startOAuth2({ providerId: 'git' })).success).toBe(false)
    data(await iam.providers.remove('git'))
    expect(data(await iam.getPublicConfig()).externalProviders[0].label).toBe('Git')
    expect((await iam.providers.save('git', { clientSecret: secret })).success).toBe(false)
    expect((await iam.providers.save('git', { issuer: 'invalid' })).success).toBe(false)
  })
  it('浏览器校验与一次性回调、自动建号、改名和冲突', async () => {
    const input = await begin()
    expect((await iam.auth.loginWithOAuth2({ ...input, verifier: 'different' })).success).toBe(false)
    const login = data(await iam.auth.loginWithOAuth2(input))
    if (!('user' in login))
      throw new Error('Missing user')
    expect(login.user.localPasswordPending).toBe(true)
    expect((await iam.auth.loginWithOAuth2(input)).success).toBe(false)
    username = 'renamed'
    expect(data(await iam.auth.loginWithOAuth2(await begin()))).toMatchObject({
      user: { id: login.user.id },
    })
    subject = 'case-a'
    username = login.user.username
    expect((await iam.auth.loginWithOAuth2(await begin())).success).toBe(false)
    expect(data(await iam.user.listUsers({ authSource: 'oauth2' })).total).toBe(1)
  })
  it('同名待绑定无令牌，验证错误后需要新挑战', async () => {
    username = 'oauth-local'
    const local = data(await iam.user.createUser({ username, password: TEST_PASSWORD })).user
    const pending = data(await iam.auth.loginWithOAuth2(await begin()))
    if (!('ticket' in pending))
      throw new Error('Missing proof')
    expect(pending).not.toHaveProperty('tokens')
    expect((await iam.auth.bindExternal({ ticket: pending.ticket, password: 'bad' })).success).toBe(false)
    expect((await iam.auth.bindExternal({ ticket: pending.ticket, password: TEST_PASSWORD })).success).toBe(false)
    const next = data(await iam.auth.loginWithOAuth2(await begin()))
    if (!('ticket' in next))
      throw new Error('Missing proof')
    expect(data(await iam.auth.bindExternal({ ticket: next.ticket, password: TEST_PASSWORD })).user.id).toBe(local.id)
  })
  it('oIDC 通过 JWKS 验证签名和 nonce，拒绝非受信任签发以及已消费的浏览器状态', async () => {
    data(await iam.providers.save('git', { scope: 'openid profile', jwksUri: `${url}/jwks`, usernameAttribute: 'preferred_username' }))
    // 使用独立的数据库提供方，只从 ID Token 取用户名，避免依赖普通 OAuth2 的资料接口。
    const file = data(await iam.providers.list())[0].provider
    if (file.kind !== 'oauth2')
      throw new Error('Missing provider')
    const settings = { ...file }
    delete settings.userInfoEndpoint
    data(await iam.providers.save('oidc', settings))
    data(await iam.providers.remove('git'))
    const input = await begin('oidc')
    expect(nonce).toBeTruthy()
    signWithTrustedKey = false
    expect((await iam.auth.loginWithOAuth2(input)).success).toBe(false)
    signWithTrustedKey = true
    expect((await iam.auth.loginWithOAuth2(input)).success).toBe(false)
    const changed = await begin('oidc')
    nonce = 'different-nonce'
    expect((await iam.auth.loginWithOAuth2(changed)).success).toBe(false)
    expect(data(await iam.auth.loginWithOAuth2(await begin('oidc')))).toMatchObject({
      user: { username: 'oidc-member' },
    })
  })
})
