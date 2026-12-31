/** MinIO 四节点纠删码集群。通过框架 S3 接口读写，故障注入只针对本轮临时容器。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { core } from '@h-ai/core'
import { storage } from '@h-ai/storage'
import { docker, eventually, network, route, value } from './cluster-fixture.mjs'

const image = 'ghcr.io/coollabsio/minio:RELEASE.2025-10-15T17-29-55Z'

async function healthy(node, maintenance = false) {
  try {
    const response = await fetch(`${node.url}/minio/health/cluster${maintenance ? '?maintenance=true' : ''}`, {
      method: 'HEAD',
      signal: AbortSignal.timeout(2000),
    })
    return response.ok
  }
  catch {
    return false
  }
}

test('四节点对象存储在单节点突然退出时可读写，丢失写入仲裁时拒绝成功，恢复后跨节点逐字节核对', { timeout: 180000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const create = await network(t)
  const accessKeyId = randomBytes(12).toString('hex')
  const secretAccessKey = randomBytes(24).toString('hex')
  const nodes = []
  for (let i = 1; i <= 4; i++) {
    nodes.push(await create(`store${i}`, image, {
      env: { MINIO_ROOT_USER: accessKeyId, MINIO_ROOT_PASSWORD: secretAccessKey, MINIO_BROWSER: 'off' },
      port: 9000,
      command: ['server', 'http://store{1...4}:9000/data'],
    }))
  }
  const [first, second, third] = nodes
  const addresses = () => Promise.all(nodes.map(node => docker([
    'inspect',
    '--format',
    '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',
    node.id,
  ])))
  const original = await addresses()
  assert.equal(new Set(original).size, nodes.length)
  assert.ok(original.every(Boolean))
  await eventually(async () => (await Promise.all(nodes.map(node => healthy(node, true)))).every(Boolean), 'four S3 endpoints', 60000)
  const entry = await route(t, first)
  const objects = [
    randomBytes(256 * 1024),
    randomBytes(192 * 1024),
    randomBytes(1024),
  ]
  const put = async index => value(await storage.file.put(`tenant/${index}.bin`, objects[index]))
  const check = async (index) => {
    const actual = value(await storage.file.get(`tenant/${index}.bin`))
    assert.equal(actual.equals(objects[index]), true)
  }
  try {
    value(await storage.init({
      type: 's3',
      endpoint: entry.url,
      bucket: 'recovery',
      region: 'us-east-1',
      createBucket: true,
      forcePathStyle: true,
      accessKeyId,
      secretAccessKey,
    }))
    await put(0)
    const start = Date.now()
    await first.crash()
    entry.reset(second)
    await eventually(() => healthy(second), 'surviving storage quorum')
    await check(0)
    await put(1)
    entry.reset(third)
    await check(1)
    t.diagnostic(`单节点故障至另一节点确认读写 ${Date.now() - start} ms`)
    await second.crash()
    await eventually(async () => !(await healthy(third)), 'loss of write quorum')
    // 写入仲裁不足时服务端可能等待恢复，客户端必须有独立截止时间。
    const lost = Date.now()
    const disputed = await storage.file.put('tenant/uncertain.bin', objects[2], {
      signal: AbortSignal.timeout(8000),
    })
    t.diagnostic(`失去写入仲裁后返回失败 ${Date.now() - lost} ms`)
    assert.equal(disputed.success, false)
    const restore = Date.now()
    // 并发重启可能交换地址。存活节点还会按之前的地址核对磁盘身份。
    await first.start()
    await second.start()
    assert.deepEqual(await addresses(), original, 'MinIO 节点地址与磁盘身份必须保持一致')
    await eventually(async () => (await Promise.all(nodes.map(node => healthy(node, true)))).every(Boolean), 'storage quorum restoration')
    // 节点间心跳恢复时，写入仍可能被限流。只对明确的 503 SlowDownWrite 等待就绪，
    // 每次试写使用独立键，不重放前面结果未知的业务请求。
    let throttled = 0
    await eventually(async () => {
      const key = `readiness/${randomBytes(12).toString('hex')}`
      const body = randomBytes(32)
      const probe = await storage.file.put(key, body, {
        signal: AbortSignal.timeout(30000),
      })
      if (!probe.success) {
        const reason = probe.error.cause
        if (reason?.name === 'SlowDownWrite' && reason.$metadata?.httpStatusCode === 503) {
          throttled++
          return false
        }
        throw new Error(probe.error.code)
      }
      assert.equal(value(await storage.file.get(key)).equals(body), true)
      return true
    }, 'object write and read-back after quorum restoration', 60000)
    t.diagnostic(`健康探针恢复后，试写仍遇到限流 ${throttled} 次`)
    await put(2)
    const committed = value(await storage.file.exists('tenant/uncertain.bin'))
    for (const node of nodes) {
      // 节点恢复后分别直连核对，避免在健康连接尚未关闭时切换其上游。
      value(await storage.close())
      value(await storage.init({
        type: 's3',
        endpoint: node.url,
        bucket: 'recovery',
        region: 'us-east-1',
        forcePathStyle: true,
        accessKeyId,
        secretAccessKey,
      }))
      assert.equal(value(await storage.file.exists('tenant/uncertain.bin')), committed)
      if (committed)
        assert.equal(value(await storage.file.get('tenant/uncertain.bin')).equals(objects[2]), true)
      for (const [index] of objects.entries())
        await check(index)
    }
    t.diagnostic(`重启至四个入口逐字节核对完成 ${Date.now() - restore} ms`)
  }
  finally {
    await storage.close()
  }
})

test('S3 未传截止时间的请求在套接字持续空闲后失败，外部信号可以更早取消', { timeout: 90000 }, async (t) => {
  core.init({
    logging: { level: 'fatal' },
  })
  const requests = []
  const server = createServer((req, res) => {
    req.resume()
    if (req.method === 'GET' && req.url.split('?')[0].endsWith('/active.bin')) {
      // 持续有数据到达，传输总时长超过 60 秒仍应成功。
      res.setHeader('Content-Length', '4')
      res.write('a')
      const chunks = ['b', 'c', 'd']
      const timer = setInterval(() => {
        if (chunks.length === 1)
          res.end(chunks.shift())
        else
          res.write(chunks.shift())
      }, 22000)
      res.on('close', () => clearInterval(timer))
      return
    }
    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'application/xml')
      res.end('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>')
      return
    }
    // 接收完整请求后故意不返回响应，避免外部网络抖动影响空闲时间判定。
    requests.push(req.method)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    await storage.close()
  })
  value(await storage.init({
    type: 's3',
    endpoint: `http://127.0.0.1:${server.address().port}`,
    forcePathStyle: true,
    bucket: 'timeouts',
    region: 'us-east-1',
    accessKeyId: randomBytes(12).toString('hex'),
    secretAccessKey: randomBytes(24).toString('hex'),
  }))
  const early = performance.now()
  const result = await storage.file.put('cancel.bin', randomBytes(64), {
    signal: AbortSignal.timeout(1000),
  })
  assert.equal(result.success, false)
  assert.ok(performance.now() - early < 5000)
  // 单次 DELETE 不自动重试，可直接验证空闲超时而不叠加 SDK 的退避时间。
  const start = performance.now()
  const active = storage.file.get('active.bin')
  assert.equal((await storage.file.delete('idle.bin')).success, false)
  const elapsed = Math.round(performance.now() - start)
  t.diagnostic(`无调用方截止时间时空闲套接字在 ${elapsed} ms 后关闭`)
  assert.deepEqual(requests, ['PUT', 'DELETE'])
  assert.ok(elapsed >= 59000 && elapsed < 80000)
  assert.equal(value(await active).toString(), 'abcd')
  t.diagnostic(`持续传输成功，累计耗时 ${Math.round(performance.now() - start)} ms`)
})
