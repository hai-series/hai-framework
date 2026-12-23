import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'
import { deploy } from '../src/index.js'

let root: string | undefined
afterEach(async () => {
  await deploy.close()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (root)
    rmSync(root, { recursive: true, force: true })
})

it('云开通保留同后端业务配置，以新连接替换旧认证并完整持久化', async () => {
  root = mkdtempSync(join(tmpdir(), 'hai-cloud-retained-'))
  mkdirSync(join(root, 'config'))
  mkdirSync(join(root, '.vercel/output'), { recursive: true })
  writeFileSync(join(root, '.vercel/output/config.json'), '{"version":3}')
  writeFileSync(join(root, 'package.json'), '{"name":"retained"}')
  const names = ['reldb', 'cache', 'storage', 'reach'].map(name => `@h-ai/${name}`)
  writeFileSync(join(root, 'pnpm-lock.yaml'), stringify({
    lockfileVersion: '9.0',
    importers: {
      '.': {
        dependencies: Object.fromEntries(names.map(name => [
          name,
          { version: '1' },
        ])),
      },
    },
    packages: Object.fromEntries(names.map(name => [`${name}@1`, {}])),
    snapshots: Object.fromEntries(names.map(name => [`${name}@1`, {}])),
  }))
  writeFileSync(join(root, '.env.test'), [
    'HAI_CORE_ENV=test',
    'HAI_DB_URL=postgresql://old-mode-db/hai',
    'HAI_CACHE_URL=redis://old-mode-cache:6379',
    'HAI_REACH_PROVIDERS_0_HOST=old-mode-smtp',
    'HAI_CUSTOM_DEPLOY_KEY=fixture-token',
    'HAI_NEON_MANAGEMENT_KEY=fixture-neon',
    'HAI_APP_SAME_VALUE=fixture-token',
  ].join('\n'))
  writeFileSync(join(root, 'hai.json'), JSON.stringify({
    deploy: {
      provider: { type: 'vercel', token: `\${HAI_CUSTOM_DEPLOY_KEY}` },
      services: {
        db: { provisioner: 'neon', apiKey: `\${HAI_NEON_MANAGEMENT_KEY}` },
      },
    },
  }))
  writeFileSync(join(root, 'config/_db.yml'), stringify({
    type: 'postgresql',
    database: 'old',
    host: 'old-db',
    password: 'old-password',
    pool: { max: 7 },
    operationLog: { write: true },
  }))
  writeFileSync(join(root, 'config/_cache.yml'), stringify({
    type: 'redis',
    url: 'redis://old-cache',
    sentinel: { masterName: 'old' },
    keyPrefix: 'business:',
    maxRetries: 8,
    retryDelay: 90,
  }))
  writeFileSync(join(root, 'config/_storage.yml'), stringify({
    type: 's3',
    bucket: 'old',
    region: 'old',
    prefix: 'tenant',
    publicEndpoint: 'https://files.example.test/portal/files',
    publicUrl: 'https://cdn.example.test',
    operationLog: { read: true },
  }))
  writeFileSync(join(root, 'config/_reach.yml'), stringify({
    providers: [
      {
        name: 'alerts',
        type: 'smtp',
        host: 'old-email',
        from: 'old@example.test',
        pass: 'old-password',
      },
      {
        name: 'sms',
        type: 'aliyun-sms',
        signName: 'old',
        endpoint: 'custom-sms.example.test',
      },
      {
        name: 'webhook',
        type: 'api',
        url: 'https://hooks.example.test',
        idempotent: true,
        redirect: 'error',
        requireHttps: true,
      },
    ],
  }))
  let deployed: Record<string, string> = {}
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, options?: RequestInit) => {
    const url = input instanceof Request
      ? input.url
      : String(input)
    const { hostname } = new URL(url)
    const create = options?.method === 'POST'
    if (hostname === 'console.neon.tech') {
      return Response.json(create
        ? {
            project: { id: 'new-neon' },
            connection_uris: [
              { connection_uri: 'postgresql://new-user:new-password@new-db/hai' },
            ],
          }
        : { projects: [] })
    }
    if (hostname === 'api.upstash.com') {
      return Response.json(create
        ? {
            database_id: 'new-upstash',
            endpoint: 'new-cache.example.test',
            port: 6379,
            password: 'new-password',
          }
        : [])
    }
    if (hostname === 'api.cloudflare.com') {
      return Response.json({
        success: true,
        result: create
          ? { name: 'retained-test-storage' }
          : { buckets: [] },
      })
    }
    if (url.endsWith('/env'))
      return Response.json({ envs: [] })
    if (url.includes('/env?')) {
      const entries: Array<{ key: string, value: string }> = JSON.parse(String(options?.body))
      deployed = Object.fromEntries(entries.map(entry => [entry.key, entry.value]))
      return Response.json({ failed: [] })
    }
    if (url.includes('/v2/user')) {
      return Response.json({
        user: { username: 'fixture' },
      })
    }
    if (url.includes('/v10/projects/'))
      return Response.json({ id: 'platform' })
    if (url.includes('/v13/deployments?'))
      return Response.json({ id: 'deployment', url: 'retained.example.test' })
    if (url.includes('/v13/deployments/'))
      return Response.json({ readyState: 'READY' })
    return Response.json({})
  }))
  expect(await deploy.init({
    environment: 'test',
    provider: { type: 'vercel', token: 'fixture-token' },
    services: {
      db: { provisioner: 'neon', apiKey: 'fixture-neon' },
      cache: { provisioner: 'upstash', email: 'fixture@example.test', apiKey: 'fixture-upstash' },
      storage: {
        provisioner: 'cloudflare-r2',
        accountId: 'new-r2',
        apiToken: 'fixture-cloudflare',
        accessKeyId: 'new-key',
        secretAccessKey: 'new-secret',
      },
      email: { provisioner: 'resend', apiKey: 'fixture-resend', from: 'new@example.test' },
      sms: {
        provisioner: 'aliyun',
        accessKeyId: 'new-key',
        accessKeySecret: 'new-secret',
        signName: 'new-sign',
      },
    },
  })).toMatchObject({ success: true })
  const result = await deploy.deployApp(root, {
    serviceModes: {
      db: 'default',
      cache: 'default',
      storage: 'default',
      email: 'default',
      sms: 'default',
      HAI_REACH_PROVIDERS_2: 'keep',
    },
  })
  expect(result).toMatchObject({ success: true })
  expect(deployed).not.toHaveProperty('HAI_CUSTOM_DEPLOY_KEY')
  expect(deployed).not.toHaveProperty('HAI_NEON_MANAGEMENT_KEY')
  expect(deployed).toHaveProperty('HAI_APP_SAME_VALUE', 'fixture-token')
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: root })
  expect(loaded.success).toBe(true)
  if (!loaded.success)
    return
  for (const values of [loaded.data.values, deployed]) {
    const resolved = (name: string) => {
      const result = deploy.loadDeploymentConfig(name, join(root!, 'config', `_${name}.yml`), values)
      expect(result.success).toBe(true)
      if (!result.success)
        throw new Error(result.error.message)
      return result.data
    }
    expect(resolved('db')).toMatchObject({
      pool: { max: 7 },
      operationLog: { write: true },
      database: 'hai',
      url: expect.stringContaining('@new-db'),
    })
    expect(resolved('db')).not.toHaveProperty('password')
    expect(resolved('cache')).toMatchObject({
      keyPrefix: 'business:',
      maxRetries: 8,
      retryDelay: 90,
      url: expect.stringContaining('@new-cache'),
    })
    expect(resolved('cache')).not.toHaveProperty('sentinel')
    expect(resolved('storage')).toMatchObject({
      prefix: 'tenant',
      publicEndpoint: 'https://files.example.test/portal/files',
      publicUrl: 'https://cdn.example.test',
      operationLog: { read: true },
      bucket: 'retained-test-storage',
      endpoint: 'https://new-r2.r2.cloudflarestorage.com',
    })
    expect(resolved('reach').providers).toEqual([
      expect.objectContaining({
        name: 'alerts',
        host: 'smtp.resend.com',
        from: 'new@example.test',
        pass: 'fixture-resend',
      }),
      expect.objectContaining({ name: 'sms', endpoint: 'custom-sms.example.test', signName: 'new-sign' }),
      expect.objectContaining({
        name: 'webhook',
        idempotent: true,
        redirect: 'error',
        requireHttps: true,
      }),
    ])
  }
})
