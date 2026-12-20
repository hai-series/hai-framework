import type { ApiClientConfig } from '@h-ai/api-client'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { apiClient } from '@h-ai/api-client'
import { apiContract } from '@h-ai/api-contract'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { iam } from '@h-ai/iam'
import { reldb } from '@h-ai/reldb'
import { serv, ServConfigSchema } from '@h-ai/serv'
import Handlebars from 'handlebars'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { skillExample } from './skill-example.js'
import { execute, isolateConfig } from './skill-runtime.js'

const baseUrl = 'http://localhost:3000/api/v1'
const web = 'http://localhost:5173'
const mobile = 'capacitor://localhost'

async function createServer() {
  const configDir = await mkdtemp(path.join(tmpdir(), 'hai-skill-cors-'))
  try {
    for (const name of ['core', 'serv']) {
      const template = await readFile(new URL(`../templates/apps/api/apps/{{projectName}}-serv/config/_${name}.yml.hbs`, import.meta.url), 'utf8')
      const yaml = Handlebars.compile(template)({
        projectName: 'example',
        defaultLocale: 'zh-CN',
        features: { iam: true, cache: true },
      })
      await writeFile(path.join(configDir, `_${name}.yml`), yaml)
    }
    core.init({
      configDir,
      configSchemas: { serv: ServConfigSchema },
    })
    const config = core.config.validate('serv', ServConfigSchema)
    if (!config.success)
      throw new Error(config.error.message)
    const mount = vi.fn(serv.toFetch)
    await execute(`${skillExample('serv', 'nativeTokenTransport:')}\nmount(app)`, {
      core,
      iam,
      serv,
      validation: config,
      contract: apiContract.create({ iam: apiContract.iam }),
      procedures: {
        iam: serv.createIamProcedures({ iam }),
      },
      mount,
    }, {
      '@h-ai/cache': { cache },
    })
    expect(mount).toHaveBeenCalledOnce()
    return mount.mock.results[0].value
  }
  finally {
    await rm(configDir, { recursive: true, force: true })
  }
}

beforeEach(async () => {
  isolateConfig()
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  expect((await cache.init({ type: 'memory' })).success).toBe(true)
  expect((await iam.init({})).success).toBe(true)
})

afterEach(async () => {
  try {
    await apiClient.close()
    for (const module of [iam, cache, reldb]) {
      if (module.isInitialized)
        await module.close()
    }
  }
  finally {
    core.config.clear()
    vi.unstubAllEnvs()
  }
})

async function createAccount() {
  const identifier = `u_${core.id.generate().slice(0, 10)}`
  const password = `${core.id.generate()}Aa1!`
  expect((await iam.user.createUser({ username: identifier, password })).success).toBe(true)
  return { identifier, password }
}

it.each([false, true])('移动端示例和 Serv 通过跨域预检、登录、重启刷新和退出，原生环境 %s', async (native) => {
  const send = await createServer()
  const origin = native ? mobile : web
  const storage = apiClient.tokenStorage.memory()
  const createTokenStorage = vi.fn(() => storage)
  let cookie = ''
  const checks: Array<{ names: string[], allowed: string[], method: boolean, origin: boolean, credentials: boolean, status: number }> = []
  const loginHeaders: Array<{ name: string | null, terminal: string | null, marker: string | null }> = []
  const refresh: Array<{ cookie: boolean, body: boolean }> = []
  const cookieChanges: string[] = []

  // Node Fetch 没有浏览器的预检和 Cookie 容器。只补这两项与 Origin，业务头和请求体全部由真实客户端生成。
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const pathname = new URL(request.url).pathname
    if (pathname.endsWith('/auth/login')) {
      loginHeaders.push({
        name: request.headers.get('x-request-client'),
        terminal: request.headers.get('x-hai-terminal'),
        marker: request.headers.get('x-hai-token-transport'),
      })
    }
    // 默认 Accept 和 Accept-Language 属于浏览器免预检头。
    const names = [
      ...request.headers.keys(),
    ].filter(name => !['accept', 'accept-language'].includes(name))
    const preflight = await send(request.url, {
      method: 'OPTIONS',
      headers: {
        'origin': origin,
        'access-control-request-method': request.method,
        'access-control-request-headers': names.join(', '),
      },
    })
    const list = (key: string) => (preflight.headers.get(key) ?? '').toLowerCase().split(/,\s*/)
    request.headers.set('origin', origin)
    if (pathname.endsWith('/auth/refresh')) {
      if (request.credentials === 'include' && cookie)
        request.headers.set('cookie', cookie)
      const body = await request.clone().text()
      refresh.push({
        cookie: request.headers.has('cookie'),
        body: body.includes('"refreshToken"'),
      })
    }
    const response = await send(request)
    checks.push({
      names,
      allowed: list('access-control-allow-headers'),
      method: list('access-control-allow-methods').includes(request.method.toLowerCase()),
      origin: [preflight, response].every(r => r.headers.get('access-control-allow-origin') === origin),
      credentials: [preflight, response].every(r => r.headers.get('access-control-allow-credentials') === 'true'),
      status: preflight.status,
    })
    for (const header of response.headers.getSetCookie()) {
      if (!header.startsWith('hai_refresh_token='))
        continue
      const cleared = header.includes('Max-Age=0')
      cookieChanges.push(cleared ? 'cleared' : 'set')
      const attributes = header.toLowerCase().split(/;\s*/)
      if (request.credentials === 'include' && attributes.includes('httponly') && attributes.includes('samesite=strict')) {
        cookie = cleared
          ? ''
          : header.split(';')[0]
      }
    }
    return response
  }
  const start = async () => {
    const result = await execute(`${skillExample('capacitor', 'function initApi(')}\nreturn initApi(baseUrl)`, { baseUrl }, {
      '@h-ai/api-client': {
        apiClient: {
          init: (options: ApiClientConfig) => apiClient.init({ ...options, fetch }),
        },
      },
      '@h-ai/capacitor': {
        capacitor: {
          isNative: () => native,
          createTokenStorage,
        },
      },
    })
    expect(result).toMatchObject({ success: true })
  }
  const account = await createAccount()
  await start()
  const login = await apiClient.createAuthActions(apiClient).login(account)
  if (!login.success)
    throw new Error(String(login.error.code))
  expect(loginHeaders).toEqual([
    {
      name: 'hai-mobile-app',
      terminal: native ? 'app' : 'web',
      marker: native ? 'body' : null,
    },
  ])
  expect(Boolean(login.data.tokens.refreshToken)).toBe(native)
  expect(Boolean(cookie)).toBe(!native)
  expect(Boolean(await storage.getRefreshToken())).toBe(native)
  const first = native
    ? await storage.getRefreshToken()
    : cookie
  await apiClient.close()
  // 浏览器重启后内存访问凭据已丢失，模拟原生存储里的访问凭据也已过期。
  if (native)
    await storage.setAccessToken('expired')
  await start()
  expect((await apiClient.iam.auth.currentUser()).success).toBe(true)
  expect(refresh).toEqual([
    { cookie: !native, body: native },
  ])
  const rotated = native
    ? await storage.getRefreshToken()
    : cookie
  expect(Boolean(rotated && rotated !== first)).toBe(true)
  expect(createTokenStorage).toHaveBeenCalledTimes(native ? 2 : 0)
  const logout = await apiClient.iam.auth.logout({}, {
    context: {
      reauthentication: core.id.generate(),
    },
  })
  expect(logout.success).toBe(true)
  await apiClient.auth.clear()
  expect(await storage.getRefreshToken() === null).toBe(true)
  expect(await storage.getAccessToken() === null).toBe(true)
  expect(cookieChanges).toEqual(native
    ? []
    : ['set', 'set', 'cleared'])
  expect(Boolean(cookie)).toBe(false)
  expect((await apiClient.iam.auth.currentUser()).success).toBe(false)

  const actual = new Set(checks.flatMap(check => check.names))
  for (const name of [
    'authorization',
    'x-request-client',
    'x-hai-terminal',
    'x-hai-reauthentication',
  ])
    expect(actual.has(name), name).toBe(true)
  expect(actual.has('x-hai-token-transport')).toBe(native)
  for (const check of checks) {
    expect(check).toMatchObject({
      status: 204,
      method: true,
      origin: true,
      credentials: true,
    })
    expect(check.allowed).toEqual(expect.arrayContaining(check.names))
  }
})

it('仅原生来源、客户端名和正文标记同时匹配时允许原生刷新', async () => {
  const send = await createServer()
  const account = await createAccount()
  for (const [origin, name, marker] of [
    ['', 'hai-mobile-app', 'body'],
    [web, 'hai-mobile-app', 'body'],
    [mobile, 'web', 'body'],
    [mobile, 'hai-mobile-app', ''],
  ]) {
    const headers = new Headers({ 'content-type': 'application/json', 'x-request-client': name })
    if (origin)
      headers.set('origin', origin)
    if (marker)
      headers.set('x-hai-token-transport', marker)
    const response = await send(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers,
      body: JSON.stringify(account),
    })
    expect(response.status).toBe(200)
    expect(response.headers.has('set-cookie')).toBe(true)
    expect((await response.text()).includes('"refreshToken"')).toBe(false)
  }
})

it('共用跨域示例拒绝缺少 Cookie 凭据支持的配置', async () => {
  vi.stubEnv('HAI_SERV_CORS_CREDENTIALS', 'false')
  await expect(createServer()).rejects.toThrow(/credentials/i)
})

it('未经配置的 Web 来源无法通过预检', async () => {
  const send = await createServer()
  const response = await send(`${baseUrl}/auth/login`, {
    method: 'OPTIONS',
    headers: {
      'origin': 'https://other.example.test',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,x-request-client',
    },
  })
  expect(response.headers.has('access-control-allow-origin')).toBe(false)
})
