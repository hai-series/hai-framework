import { linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { core } from '@h-ai/core'
import { afterEach, expect, it, vi } from 'vitest'
import { deploy, DEPLOY_MIDDLEWARE } from '../src/index.js'

const roots: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true })
})
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'hai-deploy-environment-'))
  roots.push(root)
  return root
}

it('拒绝通过既有硬链接把私密部署值写入其他文件', () => {
  const root = fixture()
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: root, requireFile: false })
  expect(loaded.success).toBe(true)
  if (!loaded.success)
    return
  const outside = join(fixture(), 'public.env')
  writeFileSync(outside, 'PUBLIC_VALUE=unchanged\n')
  linkSync(outside, join(root, '.env.test.local'))
  const saved = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB_PASSWORD: 'synthetic-private-value' }, { private: true })
  expect(saved.success).toBe(false)
  expect(readFileSync(outside, 'utf8')).toBe('PUBLIC_VALUE=unchanged\n')
})

it('保留连接要求目标公开或私有层显式提供 URL 或连接字段', () => {
  const root = fixture()
  const target = join(root, '.env.test')
  writeFileSync(target, 'HAI_DB_TYPE=postgresql\nHAI_DB_DATABASE=shop\n')
  const dbUrl = 'postgresql://db.example.test/shop'
  const requirement = {
    service: 'db' as const,
    backend: 'postgresql',
    source: '_db.yml',
    configName: 'db',
    configPath: [],
    envPrefix: 'HAI_DB',
    config: { type: 'postgresql', database: 'shop', url: dbUrl },
  }
  const backend = DEPLOY_MIDDLEWARE.db.find(item => item.backend === requirement.backend)!
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: root })
  expect(loaded.success).toBe(true)
  if (!loaded.success)
    return
  expect(deploy.canKeepMiddleware(requirement, backend, loaded.data)).toBe(false)

  writeFileSync(join(root, '.env.test.local'), `HAI_DB_URL=${dbUrl}\n`, { mode: 0o600 })
  expect(deploy.canKeepMiddleware(requirement, backend, loaded.data)).toBe(true)
})

it('loads only the named hai.json section and preserves deployment environment overrides', () => {
  const file = join(fixture(), 'hai.json')
  writeFileSync(file, JSON.stringify({
    build: {
      images: [
        { name: 'serv' },
      ],
    },
    deploy: {
      provider: {
        type: 'docker-ssh',
        expose: { hostPort: `\${APP_PORT:18080}` },
      },
      container: { s3Engine: 'rustfs' },
    },
  }))
  expect(deploy.loadDeploymentConfig('deploy', file, { APP_PORT: '8088', HAI_DEPLOY_CONTAINER_S3ENGINE: 'minio' })).toEqual({
    success: true,
    data: {
      provider: {
        type: 'docker-ssh',
        expose: { hostPort: 8088 },
      },
      container: { s3Engine: 'minio' },
    },
  })
  expect(deploy.loadDeploymentConfig('deploy', file, { HAI_DEPLOY_PROVIDER: '{"type":"vercel","token":"test: key#value$&"}' })).toMatchObject({
    success: true,
    data: {
      provider: { type: 'vercel', token: 'test: key#value$&' },
    },
  })
  expect(deploy.loadDeploymentConfig('deploy', file, { HAI_DEPLOY: '{"provider":{"type":"vercel","token":"test"}}' })).toMatchObject({
    success: true,
    data: {
      provider: { type: 'vercel', token: 'test' },
    },
  })
})

it('resolves extra_hosts interpolation and replaces the selected service mapping from an environment object', () => {
  const file = join(fixture(), 'hai.json')
  writeFileSync(file, JSON.stringify({
    deploy: {
      provider: {
        type: 'docker-ssh',
        expose: { hostPort: 8080 },
      },
      container: {
        compose: {
          services: {
            serv: {
              extra_hosts: { 'db.example.test': `\${PRIVATE_DB_IP}` },
            },
            web: {
              extra_hosts: { 'assets.example.test': '192.0.2.2' },
            },
          },
        },
      },
    },
  }))
  const load = (overrides: Record<string, string> = {}) => deploy.loadDeploymentConfig('deploy', file, { PRIVATE_DB_IP: '192.0.2.1', ...overrides })
  expect(load()).toMatchObject({
    success: true,
    data: {
      container: {
        compose: {
          services: {
            serv: {
              extra_hosts: { 'db.example.test': '192.0.2.1' },
            },
            web: {
              extra_hosts: { 'assets.example.test': '192.0.2.2' },
            },
          },
        },
      },
    },
  })
  const replaced = load({ HAI_DEPLOY_CONTAINER_COMPOSE_SERVICES_SERV_EXTRA_HOSTS: '{"new.example.test":"2001:db8::1"}' })
  expect(replaced.success).toBe(true)
  if (replaced.success) {
    expect(replaced.data.container).toEqual({
      compose: {
        services: {
          serv: {
            extra_hosts: { 'new.example.test': '2001:db8::1' },
          },
          web: {
            extra_hosts: { 'assets.example.test': '192.0.2.2' },
          },
        },
      },
    })
  }
})

it('rejects malformed JSON and missing or scalar project sections', () => {
  const file = join(fixture(), 'hai.json')
  for (const content of [
    '{"deploy":',
    '{}',
    '{"deploy":null}',
    '{"deploy":[]}',
    '{"deploy":"invalid"}',
  ]) {
    writeFileSync(file, content)
    expect(deploy.loadDeploymentConfig('deploy', file, {}).success).toBe(false)
  }
})

it('requires the selected mode file and rejects path traversal/reserved private files', () => {
  const envDir = fixture()
  for (const environment of [
    '../prod',
    'local',
    'LOCAL',
    'example',
    'Example',
    'prod',
  ])
    expect(deploy.loadDeploymentEnvironment({ environment, envDir }).success).toBe(false)
})

it('reports malformed YAML with its file and line and rejects non-object configuration', () => {
  const file = join(fixture(), '_deploy.yml')
  for (const content of ['provider:\n  type: [docker-ssh\n', '- provider\n', 'invalid\n']) {
    writeFileSync(file, content)
    const result = deploy.loadDeploymentConfig('deploy', file, {})
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.message).toContain(file)
      expect(result.error.message).toMatch(/\d/)
    }
  }
})

it('reports the file and invalid indexed variable when resolving deployment configuration', () => {
  const file = join(fixture(), '_reach.yml')
  writeFileSync(file, 'providers: []\n')
  const invalidKey = 'HAI_REACH_PROVIDERS_1_HEADERS'
  const result = deploy.loadDeploymentConfig('reach', file, { [invalidKey]: '{"Authorization":"fixture-secret"}' })
  expect(result.success).toBe(false)
  if (!result.success) {
    expect(result.error.message).toContain(file)
    expect(result.error.message).toContain(invalidKey)
    expect(result.error.message).not.toContain('fixture-secret')
  }
})

it('resolves object overrides and special characters without interpolating raw YAML syntax', () => {
  const root = fixture()
  const file = join(root, '_deploy.yml')
  writeFileSync(file, `provider:\n  type: vercel\n  token: \${HAI_DEPLOY_PROVIDER_TOKEN}\n`)
  const token = 'test: key#value$&'
  expect(deploy.loadDeploymentConfig('deploy', file, { HAI_DEPLOY_PROVIDER_TOKEN: token })).toMatchObject({
    success: true,
    data: {
      provider: { type: 'vercel', token },
    },
  })
  expect(deploy.loadDeploymentConfig('deploy', file, { HAI_DEPLOY_PROVIDER: '{"type":"docker-ssh","ssh":{"host":"host"}}' })).toMatchObject({
    success: true,
    data: {
      provider: {
        type: 'docker-ssh',
        ssh: { host: 'host' },
      },
    },
  })
})

it('loads a wildcard CORS fallback as a literal string while retaining numeric and boolean types', () => {
  const file = join(fixture(), '_serv.yml')
  writeFileSync(file, `cors:\n  origin: \${HAI_SERV_CORS_ORIGIN:*}\n  credentials: \${HAI_SERV_CORS_CREDENTIALS:true}\nserver:\n  port: \${HAI_SERV_SERVER_PORT:3000}\n`)
  expect(deploy.loadDeploymentConfig('serv', file, {})).toMatchObject({
    success: true,
    data: {
      cors: { origin: '*', credentials: true },
      server: { port: 3000 },
    },
  })
  expect(deploy.loadDeploymentConfig('serv', file, { HAI_SERV_CORS_ORIGIN: '*' })).toMatchObject({
    success: true,
    data: {
      cors: { origin: '*' },
    },
  })
})

it('uses process > local > selected environment > base, with an explicit deployment marker', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env'), 'HAI_DB_TYPE=sqlite\nHAI_CACHE_TYPE=memory\n')
  writeFileSync(join(envDir, '.env.test'), 'HAI_DB_TYPE=mysql\nHAI_CORE_ENV=production\n')
  writeFileSync(join(envDir, '.env.local'), 'HAI_DB_TYPE=postgresql\n')
  vi.stubEnv('HAI_CACHE_TYPE', 'redis')
  const result = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  expect(result.success).toBe(true)
  if (!result.success)
    return
  expect(result.data.values).toMatchObject({
    HAI_DB_TYPE: 'postgresql',
    HAI_CACHE_TYPE: 'redis',
    HAI_CORE_ENV: 'production',
    HAI_DEPLOY_ENVIRONMENT: 'test',
  })
  expect(result.data.targetValues).toEqual({ HAI_DB_TYPE: 'mysql', HAI_CORE_ENV: 'production' })
})

it('keeps secrets private, round-trips complex JSON values and preserves unrelated mode entries', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.prod'), '# Production\nPUBLIC_API_BASE=https://api.example.test\n')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir })
  expect(loaded.success).toBe(true)
  if (!loaded.success)
    return
  const password = 'test-\'"#$&-password'
  const db = JSON.stringify({
    type: 'postgresql',
    database: 'app',
    host: 'db',
    password,
  })
  const result = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB: db, HAI_DEPLOY_PROVIDER_TOKEN: 'test-token', HAI_STORAGE: '{"type":"s3","bucket":"files","secretAccessKey":"test-storage-secret"}' })
  expect(result.success).toBe(true)
  const publicFile = readFileSync(join(envDir, '.env.prod'), 'utf8')
  expect(publicFile).toContain('# Production')
  expect(publicFile).not.toContain(password)
  expect(publicFile).not.toContain('test-token')
  expect(publicFile).not.toContain('test-storage-secret')
  expect(publicFile).toContain('PUBLIC_API_BASE=https://api.example.test')
  const merged = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir })
  expect(merged.success).toBe(true)
  if (merged.success) {
    expect(merged.data.values).toMatchObject({
      HAI_DB_TYPE: 'postgresql',
      HAI_DB_DATABASE: 'app',
      HAI_DB_HOST: 'db',
      HAI_DB_PASSWORD: password,
    })
  }
  expect(readFileSync(join(envDir, '.gitignore'), 'utf8')).toContain('.env.local')
})

it('生成先合并模块再展开，子对象替换不残留旧字段，更细字段可以覆盖 false', () => {
  const root = fixture()
  writeFileSync(join(root, '.env.test'), '# Test\n')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: root })
  if (!loaded.success)
    throw new Error('Missing fixture')
  expect(deploy.saveDeploymentEnvironment(loaded.data, {
    HAI_SERV: {
      http: {
        docs: { path: '/old', requireAuth: true },
        access: { file: '/old-policy.yml' },
      },
    },
    HAI_SERV_HTTP: { access: false },
    HAI_SERV_HTTP_ACCESS_FILE: '/new-policy.yml',
  }).success).toBe(true)
  const generated = core.config.parseEnv(readFileSync(join(root, '.env.test'), 'utf8'))
  expect(generated.HAI_SERV).toBe('{}')
  expect(generated.HAI_SERV_HTTP).toBeUndefined()
  expect(generated.HAI_SERV_HTTP_ACCESS).toBeUndefined()
  expect(generated.HAI_SERV_HTTP_ACCESS_FILE).toBe('/new-policy.yml')
  const content = readFileSync(join(root, '.env.test'), 'utf8')
  expect(content.indexOf('HAI_SERV=')).toBeLessThan(content.indexOf('HAI_SERV_HTTP_ACCESS_FILE='))
  expect(Object.keys(generated).some(name => name.startsWith('HAI_SERV_HTTP_DOCS'))).toBe(false)
  const file = join(root, '_serv.yml')
  writeFileSync(file, 'http:\n  docs:\n    path: /yaml-docs\n    requireAuth: true\ntransport:\n  enabled: true\n')
  expect(deploy.loadDeploymentConfig('serv', file, generated)).toEqual({
    success: true,
    data: {
      http: {
        access: { file: '/new-policy.yml' },
      },
    },
  })
})

it('数组公共结构与私有索引凭据分别保存，不复制完整私有数组', () => {
  const root = fixture()
  writeFileSync(join(root, '.env.test'), '# Test\n')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: root })
  if (!loaded.success)
    throw new Error('Missing fixture')
  const providers = [
    {
      name: 'mail',
      type: 'smtp',
      host: 'smtp.test',
      port: 465,
      secure: true,
      from: 'noreply@test.test',
      pass: 'private-array-credential',
    },
  ]
  expect(deploy.saveDeploymentEnvironment(loaded.data, { HAI_REACH_PROVIDERS: providers }).success).toBe(true)
  const publicValues = core.config.parseEnv(readFileSync(join(root, '.env.test'), 'utf8'))
  const privateValues = core.config.parseEnv(readFileSync(join(root, '.env.test.local'), 'utf8'))
  expect(JSON.parse(publicValues.HAI_REACH_PROVIDERS!)[0]).not.toHaveProperty('pass')
  expect(privateValues).toEqual({ HAI_REACH_PROVIDERS_0_PASS: 'private-array-credential' })
  expect(readFileSync(join(root, '.env.test'), 'utf8')).not.toContain('private-array-credential')
})

it('keeps nested SMTP pass values out of the public environment file', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.test'), '# Test\n')
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!snapshot.success)
    throw new Error('Missing fixture')
  const connection = {
    name: 'mail',
    type: 'smtp',
    host: 'smtp.example.test',
    pass: 'test-smtp-private',
  }
  expect(deploy.saveDeploymentEnvironment(snapshot.data, {
    HAI_REACH_PROVIDERS_0: JSON.stringify(connection),
  }).success).toBe(true)
  expect(readFileSync(join(envDir, '.env.test'), 'utf8')).not.toContain('test-smtp-private')
  expect(readFileSync(join(envDir, '.env.test.local'), 'utf8')).toContain('test-smtp-private')
})

it('keeps HTTP API headers and access key identifiers private', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.test'), '# Test\n')
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!snapshot.success)
    throw new Error('Missing fixture')
  const config = {
    name: 'callback',
    type: 'api',
    url: 'https://notify.example.test',
    headers: { 'X-API-Key': 'test-private-header' },
  }
  expect(deploy.saveDeploymentEnvironment(snapshot.data, {
    HAI_REACH_PROVIDERS_0: JSON.stringify(config),
    HAI_DEPLOY_SERVICES_STORAGE_ACCESSKEYID: 'test-private-access-id',
  }).success).toBe(true)
  const publicFile = readFileSync(join(envDir, '.env.test'), 'utf8')
  expect(publicFile).not.toContain('test-private-header')
  expect(publicFile).not.toContain('test-private-access-id')
  expect(readFileSync(join(envDir, '.env.test.local'), 'utf8')).toContain('test-private-header')
})

it.each(['fields', 'provider', 'providers'] as const)('keeps arbitrary HTTP API authentication headers private for %s overrides', (source) => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.test'), '')
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  expect(snapshot.success).toBe(true)
  if (!snapshot.success)
    return
  const headers = { 'X-Client-Credential': 'fixture-private-custom-header' }
  const provider = {
    name: 'callback',
    type: 'api',
    url: 'https://notify.example.test',
    headers,
  }
  const values = source === 'fields'
    ? { HAI_REACH_PROVIDERS_0_HEADERS: headers }
    : source === 'provider'
      ? { HAI_REACH_PROVIDERS_0: provider }
      : {
          HAI_REACH_PROVIDERS: [provider],
        }
  expect(deploy.saveDeploymentEnvironment(snapshot.data, values).success).toBe(true)
  expect(readFileSync(join(envDir, '.env.test'), 'utf8')).not.toContain('fixture-private-custom-header')
  expect(readFileSync(join(envDir, '.env.test.local'), 'utf8')).toContain('fixture-private-custom-header')
})

it.each(['  ', '\t', '  export '])('moves indented dotenv secrets to the private file without retaining old public values (%j)', (prefix) => {
  const envDir = fixture()
  const name = 'HAI_REACH_PROVIDERS_0_GATEWAY_HEADERS'
  writeFileSync(join(envDir, '.env.test'), `${prefix}${name}='{\n"X-Custom":"fixture-old-private-header"\n}' # old value\nHAI_CORE_NAME=Preserved\n`)
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  expect(snapshot.success).toBe(true)
  if (!snapshot.success)
    return
  expect(deploy.saveDeploymentEnvironment(snapshot.data, {
    [name]: { 'X-Custom': 'fixture-new-private-header' },
  }).success).toBe(true)
  const publicFile = readFileSync(join(envDir, '.env.test'), 'utf8')
  expect(publicFile).not.toContain('fixture-old-private-header')
  expect(publicFile).not.toContain(name)
  expect(publicFile).toContain('HAI_CORE_NAME=Preserved')
  expect(readFileSync(join(envDir, '.env.test.local'), 'utf8')).toContain('fixture-new-private-header')
})

const gatewayPayload = 'fixture-private-gateway-body'
it.each([
  {
    source: 'fields',
    body: { client: gatewayPayload },
  },
  {
    source: 'provider',
    body: { client: gatewayPayload },
  },
  {
    source: 'providers',
    body: { client: gatewayPayload },
  },
  {
    source: 'providers',
    body: [gatewayPayload, null],
  },
  { source: 'providers', body: `{ "client": "${gatewayPayload}" }` },
])('keeps gateway body and arbitrary headers private for $source overrides %#', ({ source, body }) => {
  const envDir = fixture()
  const file = join(envDir, '_reach.yml')
  writeFileSync(join(envDir, '.env.test'), '# Test\n')
  writeFileSync(file, 'providers: [{ name: sms, type: aliyun-sms }]\n')
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!snapshot.success)
    throw new Error('Missing fixture')
  const gateway = {
    url: 'https://gateway.example.test/dx',
    headers: { 'X-Custom': 'fixture-private-gateway-header' },
    body,
  }
  const provider = { name: 'sms', type: 'aliyun-sms', gateway }
  const values = source === 'fields'
    ? { HAI_REACH_PROVIDERS_0_GATEWAY_URL: gateway.url, HAI_REACH_PROVIDERS_0_GATEWAY_HEADERS: gateway.headers, HAI_REACH_PROVIDERS_0_GATEWAY_BODY: gateway.body }
    : source === 'provider'
      ? { HAI_REACH_PROVIDERS_0: provider }
      : {
          HAI_REACH_PROVIDERS: [provider],
        }
  expect(deploy.saveDeploymentEnvironment(snapshot.data, values).success).toBe(true)
  const publicFile = readFileSync(join(envDir, '.env.test'), 'utf8')
  const privateFile = readFileSync(join(envDir, '.env.test.local'), 'utf8')
  for (const value of ['fixture-private-gateway-header', gatewayPayload]) {
    expect(publicFile).not.toContain(value)
    expect(privateFile).toContain(value)
  }
  const saved = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  expect(saved.success).toBe(true)
  if (saved.success) {
    expect(deploy.loadDeploymentConfig('reach', file, saved.data.values)).toMatchObject({
      success: true,
      data: {
        providers: [provider],
      },
    })
  }
})

it('stores machine-specific host, port and key paths privately and reloads them', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.prod'), '# Production\nHAI_DEPLOY_PROVIDER_TYPE=vercel\n')
  const snapshot = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir })
  if (!snapshot.success)
    throw new Error('Missing fixture')
  const provider = {
    type: 'docker-ssh',
    ssh: {
      host: 'deploy.internal',
      port: 2202,
      username: 'deploy',
      identityFile: 'C:/Users/test/.ssh/id_ed25519',
    },
    expose: { hostPort: 8080 },
  }
  expect(deploy.saveDeploymentEnvironment(snapshot.data, {
    HAI_DEPLOY_PROVIDER: JSON.stringify(provider),
  }, { private: true }).success).toBe(true)
  expect(readFileSync(join(envDir, '.env.prod'), 'utf8')).not.toContain('deploy.internal')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'prod', envDir })
  if (!loaded.success)
    throw new Error('Missing fixture')
  expect(loaded.data.values).toMatchObject({
    HAI_DEPLOY_PROVIDER_TYPE: provider.type,
    HAI_DEPLOY_PROVIDER_SSH_HOST: provider.ssh.host,
    HAI_DEPLOY_PROVIDER_SSH_PORT: String(provider.ssh.port),
  })
  const file = join(envDir, '_deploy.yml')
  writeFileSync(file, 'provider:\n  type: vercel\n  token: placeholder\n')
  expect(deploy.loadDeploymentConfig('deploy', file, loaded.data.values)).toMatchObject({
    success: true,
    data: { provider },
  })
})

it('shadows an old shared private object only in the selected mode without deleting shared values', () => {
  const envDir = fixture()
  writeFileSync(join(envDir, '.env.test'), 'HAI_DB_TYPE=postgresql\n')
  writeFileSync(join(envDir, '.env.local'), 'HAI_DB=\'{"type":"postgresql","database":"old","password":"old-password"}\'\nHAI_AI_LLM_APIKEY=test-key\n')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!loaded.success)
    throw new Error('Missing fixture')
  expect(deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB: '{"type":"sqlite","database":"./data/new.db"}' }).success).toBe(true)
  const local = parseEnv(readFileSync(join(envDir, '.env.local'), 'utf8'))
  expect(local.HAI_DB).toBe('{"type":"postgresql","database":"old","password":"old-password"}')
  expect(local.HAI_AI_LLM_APIKEY).toBe('test-key')
  const selected = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  expect(selected.success).toBe(true)
  if (selected.success)
    expect(selected.data.values).toMatchObject({ HAI_DB_TYPE: 'sqlite', HAI_DB_DATABASE: './data/new.db' })
})
