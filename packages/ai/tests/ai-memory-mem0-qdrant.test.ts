/** 使用原生 REST 和真实 Qdrant 验证生产存储、主体隔离与有界完整列表。 */
import type { HaiResult } from '@h-ai/core'
import type { Server } from 'node:http'
import type { MemoryCoreOperations } from '../src/memory/ai-memory-types.js'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliDecompressSync, unzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { acquireQdrantContainer } from '../../vecdb/tests/helpers/qdrant-container.js'
import { MemoryConfigSchema } from '../src/ai-config.js'
import { ai } from '../src/ai-main.js'
import { HaiAIError } from '../src/ai-types.js'
import { createMemoryOperations } from '../src/memory/ai-memory-facade.js'
import { createMem0MemoryOperations } from '../src/memory/providers/ai-memory-provider-mem0.js'

function unwrap<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

describe('real Mem0 data-format Qdrant contract', { timeout: 60_000 }, () => {
  let lease: Awaited<ReturnType<typeof acquireQdrantContainer>> | undefined
  let directory: string
  let operations: MemoryCoreOperations
  let beforeEmbedding: ((text: string) => Promise<void>) | undefined
  let beforePointReadResponse: (() => Promise<void>) | undefined
  let createOperations: () => Promise<MemoryCoreOperations>
  const collection = `mem0_${randomUUID().replaceAll('-', '')}`
  const writes: { operation: 'upsert' | 'delete', wait: string | null, status: number, response: unknown }[] = []
  const proxyErrors: unknown[] = []
  // 原样转发真实 Qdrant 请求和响应，只记录 SDK 写入回执，不替换服务端行为。
  const proxy = createServer((incoming, outgoing) => {
    const requested = new URL(incoming.url ?? '/', 'http://fixture.invalid')
    const target = new URL(lease!.url)
    target.pathname = requested.pathname
    target.search = requested.search
    const operation = incoming.method === 'PUT' && target.pathname === `/collections/${collection}/points`
      ? 'upsert'
      : incoming.method === 'POST' && target.pathname === `/collections/${collection}/points/delete`
        ? 'delete'
        : undefined
    const forwarded = httpRequest(target, {
      method: incoming.method,
      headers: { ...incoming.headers, host: target.host },
    }, (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers)
      if (operation) {
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          let value: unknown
          try {
            const body = Buffer.concat(chunks)
            const encoding = response.headers['content-encoding']
            const decoded = encoding === 'br'
              ? brotliDecompressSync(body)
              : encoding === 'gzip' || encoding === 'deflate'
                ? unzipSync(body)
                : body
            value = JSON.parse(decoded.toString())
          }
          catch (error) {
            proxyErrors.push(error)
          }
          writes.push({
            operation,
            wait: target.searchParams.get('wait'),
            status: response.statusCode ?? 502,
            response: value,
          })
        })
      }
      response.on('error', (error) => {
        proxyErrors.push(error)
        outgoing.destroy(error)
      })
      const pauseRead = incoming.method === 'POST' && requested.pathname === `/collections/${collection}/points` && requested.searchParams.get('consistency') === 'all'
        ? beforePointReadResponse
        : undefined
      if (pauseRead) {
        beforePointReadResponse = undefined
        void pauseRead().then(() => {
          response.pipe(outgoing)
        })
      }
      else {
        response.pipe(outgoing)
      }
    })
    forwarded.on('error', (error) => {
      proxyErrors.push(error)
      if (!outgoing.headersSent)
        outgoing.writeHead(502)
      outgoing.end()
    })
    incoming.pipe(forwarded)
  })
  const server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request)
      body += String(chunk)
    const input: { input: string | string[] } = JSON.parse(body)
    const count = Array.isArray(input.input)
      ? input.input.length
      : 1
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({
      object: 'list',
      data: Array.from({ length: count }, (_, index) => ({
        object: 'embedding',
        index,
        embedding: [0.1, 0.2, 0.3],
      })),
      model: 'test',
      usage: { prompt_tokens: 1, total_tokens: 1 },
    }))
  })

  async function qdrant(path: string, method = 'GET', body?: unknown): Promise<unknown> {
    const response = await fetch(`${lease!.url}${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
    })
    const value: unknown = await response.json()
    if (!response.ok)
      throw new Error(`Qdrant ${response.status}: ${JSON.stringify(value)}`)
    return value
  }

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'hai-mem0-sdk-'))
    vi.stubEnv('MEM0_TELEMETRY', 'false')
    vi.stubEnv('MEM0_DIR', directory)
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('HAI_CORE_ENV', 'production')
    vi.stubEnv('HAI_E2E', '0')
    vi.stubEnv('HAI_E2E_MOCK', '0')
    lease = await acquireQdrantContainer()
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    proxy.listen(0, '127.0.0.1')
    await once(proxy, 'listening')
    const address = server.address()
    const proxyAddress = proxy.address()
    if (!address || typeof address === 'string' || !proxyAddress || typeof proxyAddress === 'string')
      throw new Error('Missing local embedding or Qdrant proxy address')
    const embedding = {
      embedText: async (text: string) => {
        await beforeEmbedding?.(text)
        const response = await fetch(`http://127.0.0.1:${address.port}/v1/embeddings`, {
          method: 'POST',
          body: JSON.stringify({ input: text }),
        })
        const body = await response.json() as { data: Array<{ embedding: number[] }> }
        return { success: true as const, data: body.data[0].embedding }
      },
      embedBatch: async () => ({ success: true as const, data: [] }),
      embed: async () => { throw new Error('Unused bulk embedding') },
    }
    createOperations = () => createMem0MemoryOperations({
      config: MemoryConfigSchema.parse({ provider: 'mem0', allowEphemeralFallback: true }),
      embedding,
      llm: ai.llm,
      collectionName: collection,
      embeddingDims: 3,
      vectorBackend: { type: 'qdrant', url: `http://127.0.0.1:${proxyAddress.port}` },
    })
    operations = await createOperations()
    // 真实 add 同时等待 后端建表，不调用独立 LLM。
    unwrap(await operations.add({ objectId: 'bootstrap', content: 'bootstrap', type: 'fact' }))
  }, 120_000)

  afterAll(async () => {
    vi.unstubAllEnvs()
    const close = (endpoint: Server) => endpoint.listening
      ? new Promise<void>((resolve, reject) => endpoint.close(error => error
          ? reject(error)
          : resolve()))
      : Promise.resolve()
    try {
      await Promise.all([
        close(server),
        close(proxy),
      ])
    }
    finally {
      try {
        await lease?.release()
      }
      finally {
        if (directory)
          await rm(directory, { recursive: true, force: true })
      }
    }
    expect(proxyErrors).toEqual([])
  }, 60_000)

  it('qdrant测试代理固定origin，不转发absolute-form请求到其他服务', async () => {
    let unexpected = 0
    const attacker = createServer((_request, response) => {
      unexpected++
      response.end('unexpected-origin')
    })
    try {
      await new Promise<void>(resolve => attacker.listen(0, '127.0.0.1', resolve))
      const attackerAddress = attacker.address()
      const proxyAddress = proxy.address()
      if (!attackerAddress || typeof attackerAddress === 'string' || !proxyAddress || typeof proxyAddress === 'string')
        throw new Error('Missing owned Qdrant proxy target')
      const result = await new Promise<{ status: number, body: string }>((resolve, reject) => {
        const client = httpRequest({
          hostname: '127.0.0.1',
          port: proxyAddress.port,
          path: `http://127.0.0.1:${attackerAddress.port}/collections`,
        }, (response) => {
          let body = ''
          response.setEncoding('utf8')
          response.on('data', chunk => body += chunk)
          response.on('end', () => resolve({ status: response.statusCode ?? 0, body }))
        })
        client.setTimeout(3000, () => client.destroy(new Error('Qdrant proxy probe timeout')))
        client.once('error', reject)
        client.end()
      })
      expect(result.status).toBe(200)
      expect(JSON.parse(result.body)).toMatchObject({
        result: {
          collections: expect.any(Array),
        },
      })
      expect(unexpected).toBe(0)
    }
    finally {
      attacker.closeAllConnections()
      await new Promise<void>(resolve => attacker.close(() => resolve()))
    }
  })

  it('real add/get/search/update/delete/deleteAll preserve isolation and stable identifiers across factories', async () => {
    const writeOffset = writes.length
    const first = unwrap(await operations.add({
      objectId: 'alice',
      type: 'fact',
      content: 'Alice speaks Chinese',
      scope: { topic: 'profile' },
      metadata: { source: 'manual' },
    }))
    const second = unwrap(await operations.add({
      objectId: 'bob',
      type: 'fact',
      content: 'Bob speaks French',
      metadata: { category: 'language' },
    }))
    const replica = await createOperations()
    expect(unwrap(await replica.get(first.id, { objectId: 'alice' })).content).toBe('Alice speaks Chinese')
    for (const result of [await replica.get(first.id, { objectId: 'bob' }), await replica.update(first.id, { content: 'forged' }, { objectId: 'bob' }), await replica.remove(first.id, { objectId: 'bob' })]) {
      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiAIError.MEMORY_NOT_FOUND.code)
    }
    const changed = unwrap(await replica.update(first.id, {
      content: 'Alice prefers Chinese',
      type: 'preference',
      importance: 0.9,
      metadata: { source: 'verified' },
    }, {
      objectId: 'alice',
      scope: { topic: 'profile' },
    }))
    expect(changed).toMatchObject({
      id: first.id,
      createdAt: first.createdAt,
      type: 'preference',
      importance: 0.9,
      content: 'Alice prefers Chinese',
      metadata: { source: 'verified' },
      scope: { topic: 'profile' },
    })
    expect(unwrap(await operations.recall('speaks', { objectId: 'alice' })).map(entry => entry.id)).toEqual([first.id])
    expect(unwrap(await operations.list({ objectId: 'alice' })).map(entry => entry.id)).toEqual([first.id])
    unwrap(await replica.clear({ objectId: 'alice' }))
    expect(unwrap(await operations.list({ objectId: 'alice' }))).toEqual([])
    expect(unwrap(await operations.get(second.id, { objectId: 'bob' })).content).toBe('Bob speaks French')
    unwrap(await replica.update(second.id, { metadata: {} }, { objectId: 'bob' }))
    expect(unwrap(await operations.get(second.id, { objectId: 'bob' })).metadata).toBeUndefined()
    unwrap(await operations.remove(second.id, { objectId: 'bob' }))
    expect((await operations.get(second.id, { objectId: 'bob' })).success).toBe(false)
    const observedWrites = writes.slice(writeOffset)
    expect(observedWrites.some(write => write.operation === 'upsert' && write.status === 200)).toBe(true)
    expect(observedWrites.some(write => write.operation === 'delete' && write.status === 200)).toBe(true)
    for (const write of observedWrites) {
      expect(write.wait).toBe('true')
      if (write.status >= 200 && write.status < 300) {
        expect(write.response).toMatchObject({
          result: { status: 'completed' },
        })
      }
    }
  })

  it('拒绝无主体或缺少正文的记录，缺少版本不能更新', async () => {
    const missingOwner = randomUUID()
    const missingVersion = randomUUID()
    const missingContent = randomUUID()
    const url = `/collections/${collection}/points`
    const vector = [0.1, 0.2, 0.3]
    await qdrant(`${url}?wait=true`, 'PUT', {
      points: [
        {
          id: missingOwner,
          vector,
          payload: {
            data: 'unassigned',
            hai_revision: randomUUID(),
          },
        },
        {
          id: missingContent,
          vector,
          payload: {
            user_id: 'member',
            hai_revision: randomUUID(),
          },
        },
        {
          id: missingVersion,
          vector,
          payload: { user_id: 'member', data: 'unchanged' },
        },
      ],
    })
    expect((await operations.get(missingOwner)).success).toBe(false)
    expect((await operations.get(missingContent, { objectId: 'member' })).success).toBe(false)
    expect((await operations.update(missingContent, { metadata: {} }, { objectId: 'member' })).success).toBe(false)
    expect((await operations.update(missingVersion, { content: 'changed' }, { objectId: 'member' })).success).toBe(false)
    expect(await qdrant(`${url}/${missingVersion}`, 'GET')).toMatchObject({
      result: {
        payload: { data: 'unchanged' },
      },
    })
  })

  async function seed(subject: string, count: number, expired = false): Promise<void> {
    const points = Array.from({ length: count }, (_, index) => ({
      id: randomUUID(),
      vector: [0.1, 0.2, 0.3],
      payload: {
        user_id: subject,
        hai_revision: randomUUID(),
        hai_type: index % 2 === 0
          ? 'fact'
          : 'event',
        hai_scope: { topic: 'A' },
        data: `row ${index}`,
        createdAt: '2024-01-01T00:00:00.000Z',
        ...(expired
          ? { expiration_date: '2000-01-01' }
          : {}),
      },
    }))
    await qdrant(`/collections/${collection}/points?wait=true`, 'PUT', { points })
  }

  it('lists more than initial result window with exact filtered total and excludes expired records', async () => {
    await seed('complete', 45)
    await seed('complete', 3, true)
    const result = unwrap(await operations.listPage({
      objectId: 'complete',
      types: ['fact'],
      scope: { topic: 'A' },
      offset: 20,
      limit: 10,
    }))
    expect(result.total).toBe(23)
    expect(result.items).toHaveLength(3)
    unwrap(await operations.clear({
      objectId: 'complete',
      types: ['event'],
    }))
    expect(unwrap(await operations.list({ objectId: 'complete' }))).toHaveLength(23)
  })

  it('rejects incomplete list/page/filtered deletion at 1001 including expired candidates without deleting any row', async () => {
    await seed('large', 1001, true)
    for (const result of [await operations.list({ objectId: 'large', limit: 1 }), await operations.listPage({ objectId: 'large' }), await operations.clear({
      objectId: 'large',
      types: ['fact'],
    })]) {
      expect(result.success).toBe(false)
      if (!result.success)
        expect(result.error.code).toBe(HaiAIError.MEMORY_LIST_INCOMPLETE.code)
    }
    const count = await qdrant(`/collections/${collection}/points/count`, 'POST', {
      exact: true,
      filter: {
        must: [
          {
            key: 'user_id',
            match: { value: 'large' },
          },
        ],
      },
    })
    expect(count).toMatchObject({
      result: { count: 1001 },
    })
    unwrap(await operations.clear({ objectId: 'large' }))
    // list 会过滤过期行，必须核对真实后端物理记录已全部删除。
    const remaining = await qdrant(`/collections/${collection}/points/count`, 'POST', {
      exact: true,
      filter: {
        must: [
          {
            key: 'user_id',
            match: { value: 'large' },
          },
        ],
      },
    })
    expect(remaining).toMatchObject({
      result: { count: 0 },
    })
    expect(unwrap(await operations.list({ objectId: 'large' }))).toEqual([])
  })

  it('public empty clear refuses and confirmed admin clear removes all subjects', async () => {
    const publicMemory = createMemoryOperations(operations)
    expect((await publicMemory.clear()).success).toBe(false)
    expect(unwrap(await operations.list({ objectId: 'bootstrap' }))).toHaveLength(1)
    unwrap(await publicMemory.admin.clearAll({ confirm: true }))
    expect(unwrap(await operations.list({ objectId: 'bootstrap' }))).toEqual([])
    expect(unwrap(await operations.list({ objectId: 'complete' }))).toEqual([])
    // 适配层只使用传入的 Embedding 与原生 REST，不创建历史数据库或独立 SDK 客户端。
  })
  it.each(['remove', 'clear'] as const)('真实Qdrant跨实例%s后，迟到update_only和旧revision不能复活条目', async (operation) => {
    const objectId = `race-${operation}`
    const entry = unwrap(await operations.add({ objectId, content: 'original', type: 'fact' }))
    const replica = await createOperations()
    let release!: () => void
    let entered!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const waiting = new Promise<void>((resolve) => {
      entered = resolve
    })
    beforeEmbedding = async (text) => {
      if (text === 'late content') {
        entered()
        await gate
      }
    }
    const pending = operations.update(entry.id, {
      content: 'late content',
      metadata: { hai_revision: 'forged', user_id: 'forged' },
    }, { objectId })
    await waiting
    try {
      unwrap(operation === 'remove'
        ? await replica.remove(entry.id, { objectId })
        : await replica.clear({ objectId }))
      expect((await replica.get(entry.id, { objectId })).success).toBe(false)
    }
    finally {
      release()
      beforeEmbedding = undefined
    }
    expect((await pending).success).toBe(false)
    expect((await replica.get(entry.id, { objectId })).success).toBe(false)
    expect(unwrap(await replica.list({ objectId }))).toEqual([])
  })
  it('真实Qdrant版本条件拒绝仍存在条目的迟到旧写，保留新内容与主体', async () => {
    const objectId = 'revision-race'
    const entry = unwrap(await operations.add({ objectId, content: 'original', type: 'fact' }))
    const replica = await createOperations()
    let release!: () => void
    let entered!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const waiting = new Promise<void>((resolve) => {
      entered = resolve
    })
    beforeEmbedding = async (text) => {
      if (text === 'stale content') {
        entered()
        await gate
      }
    }
    const stale = operations.update(entry.id, {
      content: 'stale content',
      metadata: { hai_revision: 'forged', user_id: 'forged' },
    }, { objectId })
    await waiting
    try {
      expect(unwrap(await replica.update(entry.id, { content: 'recent content' }, { objectId })).content).toBe('recent content')
    }
    finally {
      release()
      beforeEmbedding = undefined
    }
    expect((await stale).success).toBe(false)
    expect(unwrap(await replica.get(entry.id, { objectId }))).toMatchObject({ objectId, content: 'recent content' })
  })

  it('修改字段使用与归属检查相同的版本，不会覆盖读取期间提交的其他字段', async () => {
    const objectId = 'metadata-race'
    const entry = unwrap(await operations.add({
      objectId,
      content: 'Original fact',
      type: 'fact',
      importance: 0.2,
    }))
    const replica = await createOperations()
    const held = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    beforePointReadResponse = () => {
      held.resolve()
      return release.promise
    }
    const stale = operations.update(entry.id, { type: 'preference' }, { objectId })
    try {
      await held.promise
      expect(unwrap(await replica.update(entry.id, { importance: 0.9 }, { objectId })).importance).toBe(0.9)
    }
    finally {
      beforePointReadResponse = undefined
      release.resolve()
    }
    expect(await stale).toMatchObject({
      success: false,
      error: { code: HaiAIError.MEMORY_STORE_FAILED.code },
    })
    expect(unwrap(await replica.get(entry.id, { objectId }))).toMatchObject({ type: 'fact', importance: 0.9 })
  })
})
