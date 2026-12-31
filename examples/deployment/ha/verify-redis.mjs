/**
 * 本机 Redis 切主演练。三个 Sentinel 和三个数据进程仅向回环地址发布临时端口。
 * 两个独立线程分别初始化框架缓存，切主时不重启客户端。
 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import process from 'node:process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'

async function reservePorts(count) {
  const servers = []
  try {
    for (let i = 0; i < count; i++) {
      const server = createServer().listen(0, '127.0.0.1')
      servers.push(server)
      await once(server, 'listening')
    }
    return servers.map(server => server.address().port)
  }
  finally {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))))
  }
}

async function waitUntil(check, timeout = 30000) {
  const end = Date.now() + timeout
  do {
    if (await check())
      return
    await delay(150)
  } while (Date.now() < end)
  throw new Error('Redis failover condition timed out')
}

async function runClient() {
  core.init({
    logging: { level: 'fatal' },
  })
  const result = await cache.init(workerData)
  assert.equal(result.success, true)
  parentPort.on('message', async (command) => {
    if (command === 'close') {
      await cache.close()
      parentPort.close()
      return
    }
    const response = command === 'seed'
      ? await cache.kv.set('job', 'queued', { ex: 180 })
      : command === 'claim'
        ? await cache.kv.compareAndSwap('job', 'queued', 'claimed')
        : await cache.kv.get('job')
    parentPort.postMessage(response.success ? response.data : null)
  })
  parentPort.postMessage('ready')
}

async function ask(worker, command) {
  const pending = once(worker, 'message', {
    signal: AbortSignal.timeout(8000),
  })
  worker.postMessage(command)
  return (await pending)[0]
}

async function verify(t) {
  const engine = process.env.HAI_TEST_CONTAINER_ENGINE === 'podman'
    ? 'podman'
    : 'docker'
  const exec = promisify(execFile)
  const run = async (...args) => (await exec(engine, args, { timeout: 45000 })).stdout.trim()
  const ports = await reservePorts(6)
  const [primary, ...replicas] = ports.slice(0, 3)
  const sentinels = ports.slice(3)
  // 数据节点使用独立目录。等待两个副本均收到样本写入后才断开主节点。
  const start = ports.slice(0, 3).map(port => `
mkdir /tmp/db-${port}
redis-server --port ${port} --daemonize yes --dir /tmp/db-${port} --repl-diskless-sync-delay 0 --replica-announce-ip 127.0.0.1 ${port === primary
  ? ''
  : `--replicaof 127.0.0.1 ${primary}`}`)
  const monitor = sentinels.map(port => `
cat > /tmp/sentinel-${port}.conf <<'EOF'
port ${port}
daemonize yes
sentinel announce-ip 127.0.0.1
sentinel monitor sample 127.0.0.1 ${primary} 2
sentinel down-after-milliseconds sample 1500
sentinel failover-timeout sample 10000
EOF
redis-server /tmp/sentinel-${port}.conf --sentinel`)
  const container = await run('run', '-d', '--rm', ...ports.flatMap(port => ['-p', `127.0.0.1:${port}:${port}`]), 'redis:7.4.11-alpine', 'sh', '-ec', [
    ...start,
    ...monitor,
    'exec tail -f /dev/null',
  ].join('\n'))
  const clients = []
  t.after(async () => {
    try {
      await Promise.all(clients.map(async (worker) => {
        worker.postMessage('close')
        const timer = setTimeout(() => worker.terminate(), 2000)
        try {
          if (worker.threadId !== -1)
            await once(worker, 'exit')
        }
        finally {
          clearTimeout(timer)
        }
      }))
    }
    finally {
      await run('rm', '-f', container)
    }
  })
  const cli = (port, ...args) => run('exec', container, 'redis-cli', '--raw', '-p', String(port), ...args)
  await waitUntil(async () => {
    const states = await Promise.all(sentinels.map(port => cli(port, 'SENTINEL', 'MASTER', 'sample')))
    return states.every(state => state.includes('num-other-sentinels\n2') && state.includes('num-slaves\n2'))
  })
  const config = {
    type: 'redis',
    sentinel: {
      name: 'sample',
      sentinels: sentinels.map(port => ({ host: '127.0.0.1', port })),
    },
    maxRetries: 0,
    connectTimeout: 1000,
    commandTimeout: 1000,
  }
  for (let i = 0; i < 2; i++) {
    const worker = new Worker(new URL(import.meta.url), { workerData: config })
    clients.push(worker)
    assert.deepEqual(await once(worker, 'message', {
      signal: AbortSignal.timeout(10000),
    }), ['ready'])
  }
  await ask(clients[0], 'seed')
  assert.equal(await ask(clients[1], 'read'), 'queued')
  await waitUntil(async () => (await Promise.all(replicas.map(port => cli(port, 'EXISTS', 'job')))).every(value => value === '1'))
  const startAt = Date.now()
  await cli(primary, 'SHUTDOWN', 'NOSAVE')
  await waitUntil(async () => {
    const elected = await Promise.all(sentinels.map(port => cli(port, 'SENTINEL', 'GET-MASTER-ADDR-BY-NAME', 'sample')))
    return new Set(elected).size === 1 && replicas.includes(Number(elected[0].split('\n')[1]))
  })
  const electedAt = Date.now()
  const both = command => Promise.all(clients.map(worker => ask(worker, command)))
  await waitUntil(async () => (await both('read')).every(state => state === 'queued'))
  assert.deepEqual((await both('claim')).sort(), [false, true])
  assert.deepEqual(await both('read'), ['claimed', 'claimed'])
  t.diagnostic(`主节点变更确认 ${electedAt - startAt} ms，双端读写与唯一领取确认 ${Date.now() - startAt} ms`)
}

if (isMainThread)
  test('三个 Sentinel 选主后两个缓存实例自动恢复且仅一个领取成功', { timeout: 120000 }, verify)
else
  void runClient()
