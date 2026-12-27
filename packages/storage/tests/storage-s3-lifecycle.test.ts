/** 真实 MinIO 上核验健康检查失败、双客户端清理和关闭失败重试。 */
import { Agent } from 'node:http'
import { Socket } from 'node:net'
import { S3Client } from '@aws-sdk/client-s3'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { storage } from '../src/index.js'
import { acquireMinioContainer } from './helpers/minio-container.js'

describe('s3 lifecycle ownership', { concurrent: false }, () => {
  let lease: Awaited<ReturnType<typeof acquireMinioContainer>> | undefined
  beforeAll(async () => {
    lease = await acquireMinioContainer()
  }, 180_000)
  afterEach(async () => {
    vi.restoreAllMocks()
    expect((await storage.close()).success).toBe(true)
  })
  afterAll(async () => {
    await lease?.release()
  }, 30_000)
  function config() {
    if (!lease)
      throw new Error('Missing MinIO container')
    return {
      type: 's3' as const,
      bucket: lease.bucket,
      region: lease.region,
      endpoint: lease.endpoint,
      accessKeyId: lease.accessKeyId,
      secretAccessKey: lease.secretAccessKey,
      forcePathStyle: true,
    }
  }

  it('普通和禁止自动重放的删除客户端均限制建连与套接字空闲时间', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send')
    expect((await storage.init(config())).success).toBe(true)
    expect((await storage.file.delete('timeout-probe')).success).toBe(true)
    const clients = new Set(send.mock.contexts)
    expect(clients.size).toBe(2)
    for (const client of clients) {
      if (!(client instanceof S3Client))
        throw new TypeError('Expected S3 client')
      expect(client.config.requestHandler.httpHandlerConfigs?.()).toMatchObject({
        connectionTimeout: 5000,
        socketTimeout: 60_000,
      })
    }
  })

  it('建连停滞时按默认期限断开，不重放删除请求', async () => {
    expect((await storage.init(config())).success).toBe(true)
    const socket = new Socket()
    // 挂起本地地址解析，使真实套接字持续处于 connecting，不向外部主机发包。
    const connect = vi.spyOn(Agent.prototype, 'createConnection').mockImplementationOnce(() =>
      socket.connect({
        host: 'pending.invalid',
        port: 80,
        lookup: () => {},
      }))
    try {
      const start = performance.now()
      const removed = await storage.file.delete('connect-timeout-probe')
      const elapsed = performance.now() - start
      expect(removed.success).toBe(false)
      expect(connect).toHaveBeenCalledOnce()
      expect(socket.destroyed).toBe(true)
      expect(elapsed).toBeGreaterThanOrEqual(4800)
      expect(elapsed).toBeLessThan(10000)
    }
    finally {
      socket.destroy()
    }
  }, 15000)

  it.each([false, true])('post-health failures release all clients and actual keepalive sockets, public endpoint=%s', async (publicAccess) => {
    const destroyed = new Set<S3Client>()
    const sockets = new Set<Socket>()
    const destroyAgent = Agent.prototype.destroy
    vi.spyOn(Agent.prototype, 'destroy').mockImplementation(function (this: Agent) {
      for (const group of [this.sockets, this.freeSockets]) {
        for (const values of Object.values(group)) {
          for (const socket of values ?? []) sockets.add(socket)
        }
      }
      destroyAgent.call(this)
    })
    const destroy = S3Client.prototype.destroy
    vi.spyOn(S3Client.prototype, 'destroy').mockImplementation(function (this: S3Client) {
      destroyed.add(this)
      destroy.call(this)
    })
    for (let attempt = 0; attempt < 3; attempt++) {
      const send = S3Client.prototype.send
      vi.spyOn(S3Client.prototype, 'send').mockImplementationOnce(async function (this: S3Client, command) {
        await send.call(this, command)
        throw new Error('injected health failure after actual S3 request')
      })
      expect((await storage.init({
        ...config(),
        ...(publicAccess
          ? { publicEndpoint: 'https://files.example.invalid' }
          : {}),
      })).success).toBe(false)
      expect(storage.isInitialized).toBe(false)
    }
    expect(destroyed.size).toBe(publicAccess ? 9 : 6)
    expect(sockets.size).toBeGreaterThanOrEqual(3)
    await vi.waitFor(() => expect([...sockets].every(socket => socket.destroyed)).toBe(true))
    expect((await storage.init(config())).success).toBe(true)
    expect((await storage.dir.list()).success).toBe(true)
  }, 30_000)

  it.each([false, true])('one destroy failure still releases the others and blocks replacement, public endpoint=%s', async (publicAccess) => {
    expect((await storage.init({
      ...config(),
      ...(publicAccess
        ? { publicEndpoint: 'https://files.example.invalid' }
        : {}),
    })).success).toBe(true)
    const counts = new Map<S3Client, number>()
    const blocked = new Set<S3Client>()
    let failures = 2
    const destroy = S3Client.prototype.destroy
    vi.spyOn(S3Client.prototype, 'destroy').mockImplementation(function (this: S3Client) {
      counts.set(this, (counts.get(this) ?? 0) + 1)
      if (blocked.size === 0)
        blocked.add(this)
      if (blocked.has(this) && failures-- > 0)
        throw new Error('injected destroy failure')
      destroy.call(this)
    })
    const send = vi.spyOn(S3Client.prototype, 'send')
    expect((await storage.close()).success).toBe(false)
    expect(counts.size).toBe(publicAccess ? 3 : 2)
    expect(storage.isInitialized).toBe(false)
    expect((await storage.dir.list()).success).toBe(false)
    expect((await storage.init(config())).success).toBe(false)
    expect(send).not.toHaveBeenCalled()
    expect((await storage.close()).success).toBe(true)
    expect([
      ...counts.values(),
    ].sort()).toEqual(publicAccess
      ? [1, 1, 3]
      : [1, 3])
    expect((await storage.init(config())).success).toBe(true)
  })

  it.each([false, true])('presigning chooses the configured endpoint without external connections, public endpoint=%s', async (publicAccess) => {
    const destroyed = new Set<S3Client>()
    const destroy = S3Client.prototype.destroy
    vi.spyOn(S3Client.prototype, 'destroy').mockImplementation(function (this: S3Client) {
      destroyed.add(this)
      destroy.call(this)
    })
    expect((await storage.init({
      ...config(),
      ...(publicAccess
        ? { publicEndpoint: 'https://files.example.invalid:9443' }
        : {}),
    })).success).toBe(true)
    expect((await storage.file.put('internal.txt', 'internal CRUD remains available')).success).toBe(true)
    expect((await storage.file.get('internal.txt')).success).toBe(true)
    for (const operation of ['getUrl', 'putUrl'] as const) {
      const signed = await storage.presign[operation]('internal.txt', { expiresIn: 60 })
      expect(signed.success).toBe(true)
      if (signed.success) {
        const url = new URL(signed.data)
        expect(url.origin).toBe(publicAccess
          ? 'https://files.example.invalid:9443'
          : new URL(config().endpoint).origin)
        expect(url.pathname).toBe(`/${config().bucket}/internal.txt`)
        expect(url.searchParams.get('X-Amz-SignedHeaders')).toContain('host')
      }
    }
    expect((await storage.close()).success).toBe(true)
    expect(destroyed.size).toBe(publicAccess ? 3 : 2)
  })
})
