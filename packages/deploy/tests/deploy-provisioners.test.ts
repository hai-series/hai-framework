/**
 * =============================================================================
 * @h-ai/deploy - Provisioner 测试
 * =============================================================================
 *
 * 所有 5 个 provisioner 的统一测试。
 * 通过 mock fetch 验证认证和开通逻辑。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HaiDeployError } from '../src/deploy-types.js'
import { createAliyunProvisioner } from '../src/provisioners/deploy-provisioner-aliyun.js'
import { createNeonProvisioner } from '../src/provisioners/deploy-provisioner-neon.js'
import { createR2Provisioner } from '../src/provisioners/deploy-provisioner-r2.js'
import { createResendProvisioner } from '../src/provisioners/deploy-provisioner-resend.js'
import { createUpstashProvisioner } from '../src/provisioners/deploy-provisioner-upstash.js'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

function mockJsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  } as Response
}

beforeEach(() => {
  mockFetch.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

// =============================================================================
// Neon
// =============================================================================

describe('neon provisioner', () => {
  it('should have correct name and serviceType', () => {
    const neon = createNeonProvisioner()
    expect(neon.name).toBe('neon')
    expect(neon.serviceType).toBe('db')
  })

  it('should authenticate with valid token', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ projects: [] }))
    const neon = createNeonProvisioner()
    const result = await neon.authenticate({ token: 'neon_valid' })
    expect(result.success).toBe(true)
  })

  it('should authenticate with camelCase apiKey from config', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ projects: [] }))
    const neon = createNeonProvisioner()
    const result = await neon.authenticate({ apiKey: 'neon_camel' })
    expect(result.success).toBe(true)
  })

  it('should fail authenticate without token', async () => {
    const neon = createNeonProvisioner()
    const result = await neon.authenticate({})
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiDeployError.AUTH_FAILED.code)
    }
  })

  it('should provision database', async () => {
    // authenticate
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ projects: [] }))
    const neon = createNeonProvisioner()
    await neon.authenticate({ token: 'neon_valid' })

    // provision: list existing -> create
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ projects: [] }))
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      connection_uris: [
        { connection_uri: 'postgres://user:pass@host/db' },
      ],
      project: { id: 'neon_prj_1' },
    }))

    const result = await neon.provision('my-app')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.serviceType).toBe('db')
      expect(result.data.provisionerName).toBe('neon')
      expect(JSON.parse(result.data.envVars.HAI_DB).url).toBe('postgres://user:pass@host/db')
    }
  })

  it('should reuse existing Neon project by name', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ projects: [] }))
    const neon = createNeonProvisioner()
    await neon.authenticate({ token: 'neon_valid' })

    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      projects: [
        { id: 'neon_prj_existing', name: 'my-app-db' },
      ],
    }))
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      uri: 'postgres://existing:pass@host/neondb',
    }))

    const result = await neon.provision('my-app')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.resourceInfo).toBe('neon-project:neon_prj_existing')
      expect(JSON.parse(result.data.envVars.HAI_DB).url).toBe('postgres://existing:pass@host/neondb')
    }
  })

  it('follows Neon project pagination without creating a duplicate', async () => {
    const neon = createNeonProvisioner()
    mockFetch.mockResolvedValueOnce(Response.json({ projects: [] }))
    expect((await neon.authenticate({ apiKey: 'fixture-key' })).success).toBe(true)
    mockFetch.mockResolvedValueOnce(Response.json({
      projects: [],
      pagination: { cursor: 'page-2' },
    }))
    mockFetch.mockResolvedValueOnce(Response.json({
      projects: [
        { id: 'project-existing', name: 'app-db' },
      ],
    }))
    mockFetch.mockResolvedValueOnce(Response.json({ uri: 'postgresql://db.example.test/neondb' }))
    expect(await neon.provision('app')).toMatchObject({
      success: true,
      data: { resourceStatus: 'reused' },
    })
    expect(mockFetch.mock.calls[2]?.[0]).toContain('?cursor=page-2')
    expect(mockFetch.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
  })

  it('reads connection details by the ID returned by Neon creation', async () => {
    const neon = createNeonProvisioner()
    mockFetch.mockResolvedValueOnce(Response.json({ projects: [] }))
    expect((await neon.authenticate({ apiKey: 'fixture-key' })).success).toBe(true)
    mockFetch.mockResolvedValueOnce(Response.json({ projects: [] }))
    mockFetch.mockResolvedValueOnce(Response.json({
      project: { id: 'project-created' },
    }))
    mockFetch.mockResolvedValueOnce(Response.json({ uri: 'postgresql://db.example.test/neondb' }))
    expect(await neon.provision('app')).toMatchObject({
      success: true,
      data: { resourceInfo: 'neon-project:project-created', resourceStatus: 'created' },
    })
    expect(mockFetch.mock.calls[3]?.[0]).toContain('/projects/project-created/connection_uri?')
  })

  it('limits a stalled Neon API response body and disallows redirects', async () => {
    const neon = createNeonProvisioner()
    const timeout = AbortSignal.timeout
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(5))
    mockFetch.mockImplementationOnce(async (_url: string, options: RequestInit) => {
      expect(options.redirect).toBe('error')
      const signal = options.signal
      expect(signal).toBeDefined()
      return {
        ok: true,
        json: () => new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(signal.reason), { once: true })),
      }
    })
    expect(await neon.authenticate({ apiKey: 'fixture-key' })).toMatchObject({
      success: false,
      error: { code: HaiDeployError.AUTH_FAILED.code },
    })
    expect(AbortSignal.timeout).toHaveBeenCalledWith(30_000)
  })

  it('should return AUTH_REQUIRED when not authenticated', async () => {
    const neon = createNeonProvisioner()
    const result = await neon.provision('my-app')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiDeployError.AUTH_REQUIRED.code)
    }
  })
})

// =============================================================================
// Upstash
// =============================================================================

describe('upstash provisioner', () => {
  it('should have correct name and serviceType', () => {
    const up = createUpstashProvisioner()
    expect(up.name).toBe('upstash')
    expect(up.serviceType).toBe('cache')
  })

  it('should authenticate with email + api_key', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse([]))
    const up = createUpstashProvisioner()
    const result = await up.authenticate({ email: 'a@b.com', api_key: 'up_key' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('a@b.com')
    }
  })

  it('should authenticate with camelCase apiKey from config', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse([]))
    const up = createUpstashProvisioner()
    const result = await up.authenticate({ email: 'a@b.com', apiKey: 'up_camel' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('a@b.com')
    }
  })

  it('should fail authenticate without credentials', async () => {
    const up = createUpstashProvisioner()
    const result = await up.authenticate({})
    expect(result.success).toBe(false)
  })

  it('should provision redis', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse([]))
    const up = createUpstashProvisioner()
    await up.authenticate({ email: 'a@b.com', api_key: 'up_key' })

    mockFetch.mockResolvedValueOnce(mockJsonResponse([]))
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      database_id: 'db_123',
      endpoint: 'cache',
      port: 6379,
      password: 'token_abc',
    }))

    const result = await up.provision('my-app')
    expect(JSON.parse(String(mockFetch.mock.calls[2]?.[1]?.body))).toEqual({
      database_name: 'my-app-cache',
      platform: 'aws',
      primary_region: 'us-east-1',
      tls: true,
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.serviceType).toBe('cache')
      expect(JSON.parse(result.data.envVars.HAI_CACHE).url).toBe('rediss://default:token_abc@cache.upstash.io:6379')
    }
  })

  it('should reuse existing Upstash database by name', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse([]))
    const up = createUpstashProvisioner()
    await up.authenticate({ email: 'a@b.com', api_key: 'up_key' })

    mockFetch.mockResolvedValueOnce(mockJsonResponse([
      {
        database_id: 'db_existing',
        database_name: 'my-app-cache',
      },
    ]))
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      database_id: 'db_existing',
      endpoint: 'rough-sound-12345.upstash.io',
      password: 'token_existing',
      port: 6379,
    }))

    const result = await up.provision('my-app')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.resourceInfo).toBe('upstash-db:db_existing')
      expect(JSON.parse(result.data.envVars.HAI_CACHE).url).toBe('rediss://default:token_existing@rough-sound-12345.upstash.io:6379')
    }
  })
})

// =============================================================================
// R2
// =============================================================================

describe('r2 provisioner', () => {
  it('should have correct name and serviceType', () => {
    const r2 = createR2Provisioner()
    expect(r2.name).toBe('r2')
    expect(r2.serviceType).toBe('storage')
  })

  it('should authenticate with account_id + api_token', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      success: true,
      result: { buckets: [] },
    }))
    const r2 = createR2Provisioner()
    const result = await r2.authenticate({
      account_id: 'acc_123',
      api_token: 'cf_token',
      accessKeyId: 's3-key',
      secretAccessKey: 's3-secret',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('acc_123')
    }
  })

  it('should authenticate with camelCase keys from config', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      success: true,
      result: { buckets: [] },
    }))
    const r2 = createR2Provisioner()
    const result = await r2.authenticate({
      accountId: 'acc_123',
      apiToken: 'cf_token',
      accessKeyId: 's3-key',
      secretAccessKey: 's3-secret',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('acc_123')
    }
  })

  it('should fail authenticate without credentials', async () => {
    const r2 = createR2Provisioner()
    const result = await r2.authenticate({})
    expect(result.success).toBe(false)
  })

  it('should fail provision when bucket creation fails', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({
      success: true,
      result: { buckets: [] },
    }))
    const r2 = createR2Provisioner()
    await r2.authenticate({
      accountId: 'acc_123',
      apiToken: 'cf_token',
      accessKeyId: 's3-key',
      secretAccessKey: 's3-secret',
    })

    mockFetch.mockResolvedValueOnce(mockJsonResponse({ error: 'token failed' }, 500))

    const result = await r2.provision('my-app')
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiDeployError.PROVISION_FAILED.code)
    }
  })

  it.each([true, false])('confirms an R2 conflict from the owning account before reuse (%s)', async (exists) => {
    const r2 = createR2Provisioner()
    mockFetch.mockResolvedValueOnce(Response.json({
      success: true,
      result: { buckets: [] },
    }))
    expect((await r2.authenticate({
      accountId: 'account',
      apiToken: 'fixture-api',
      accessKeyId: 'fixture-key',
      secretAccessKey: 'fixture-secret',
    })).success).toBe(true)
    mockFetch.mockResolvedValueOnce(Response.json({ success: false }, { status: 409 }))
    mockFetch.mockResolvedValueOnce(exists
      ? Response.json({
          success: true,
          result: { name: 'my-app-storage' },
        })
      : Response.json({ success: false }, { status: 404 }))
    const result = await r2.provision('my-app')
    expect(mockFetch.mock.calls[2]?.[0]).toContain('/accounts/account/r2/buckets/my-app-storage')
    expect(result).toMatchObject(exists
      ? {
          success: true,
          data: { resourceStatus: 'reused' },
        }
      : {
          success: false,
          error: { code: HaiDeployError.PROVISION_FAILED.code },
        })
  })

  it('fails when Cloudflare returns a rejected create result with HTTP 200', async () => {
    const r2 = createR2Provisioner()
    mockFetch.mockResolvedValueOnce(Response.json({
      success: true,
      result: { buckets: [] },
    }))
    expect((await r2.authenticate({
      accountId: 'account',
      apiToken: 'fixture-api',
      accessKeyId: 'fixture-key',
      secretAccessKey: 'fixture-secret',
    })).success).toBe(true)
    mockFetch.mockResolvedValueOnce(Response.json({ success: false }))
    expect(await r2.provision('my-app')).toMatchObject({
      success: false,
      error: { code: HaiDeployError.PROVISION_FAILED.code },
    })
  })
})

// =============================================================================
// Resend
// =============================================================================

describe('resend provisioner', () => {
  it('should have correct name and serviceType', () => {
    const resend = createResendProvisioner()
    expect(resend.name).toBe('resend')
    expect(resend.serviceType).toBe('email')
  })

  it('should authenticate with api_key', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ data: [] }))
    const resend = createResendProvisioner()
    const result = await resend.authenticate({ api_key: 're_xxx', from: 'sender@example.test' })
    expect(result.success).toBe(true)
  })

  it('should authenticate with camelCase apiKey from config', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ data: [] }))
    const resend = createResendProvisioner()
    const result = await resend.authenticate({ apiKey: 're_camel', from: 'sender@example.test' })
    expect(result.success).toBe(true)
  })

  it('should provision (verify-only)', async () => {
    mockFetch.mockResolvedValueOnce(mockJsonResponse({ data: [] }))
    const resend = createResendProvisioner()
    await resend.authenticate({ api_key: 're_xxx', from: 'sender@example.test' })

    const result = await resend.provision('my-app')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.serviceType).toBe('email')
      expect(JSON.parse(result.data.envVars.HAI_REACH_PROVIDERS)[0].pass).toBe('re_xxx')
    }
  })
})

// =============================================================================
// Aliyun
// =============================================================================

describe('aliyun provisioner', () => {
  it('should have correct name and serviceType', () => {
    const aliyun = createAliyunProvisioner()
    expect(aliyun.name).toBe('aliyun')
    expect(aliyun.serviceType).toBe('sms')
  })

  it('should authenticate with access_key_id + access_key_secret', async () => {
    const aliyun = createAliyunProvisioner()
    const result = await aliyun.authenticate({
      access_key_id: 'LTAI_xxx',
      access_key_secret: 'secret_xxx',
      signName: 'Test',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('LTAI_xxx')
    }
  })

  it('should authenticate with camelCase keys from config', async () => {
    const aliyun = createAliyunProvisioner()
    const result = await aliyun.authenticate({
      accessKeyId: 'LTAI_camel',
      accessKeySecret: 'secret_camel',
      signName: 'Test',
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('LTAI_camel')
    }
  })

  it('should fail authenticate without credentials', async () => {
    const aliyun = createAliyunProvisioner()
    const result = await aliyun.authenticate({})
    expect(result.success).toBe(false)
  })

  it('should provision (verify-only)', async () => {
    const aliyun = createAliyunProvisioner()
    await aliyun.authenticate({
      access_key_id: 'LTAI_xxx',
      access_key_secret: 'secret_xxx',
      signName: 'Test',
    })

    const result = await aliyun.provision('my-app')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.serviceType).toBe('sms')
      expect(JSON.parse(result.data.envVars.HAI_REACH_PROVIDERS)[0].accessKeyId).toBe('LTAI_xxx')
    }
  })
})
