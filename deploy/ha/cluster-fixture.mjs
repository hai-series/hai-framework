/** 故障演练专用的临时 Docker 网络。只管理本次 create 返回的完整 ID。 */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { connect, createServer } from 'node:net'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export function value(result) {
  if (!result.success)
    throw new Error(result.error.code)
  return result.data
}

export async function eventually(check, label, timeout = 45000) {
  const end = performance.now() + timeout
  do {
    if (await check())
      return
    await delay(200)
  } while (performance.now() < end)
  throw new Error(`Timed out waiting for ${label}`)
}

export async function docker(args, variables = {}) {
  const { stdout } = await exec('docker', args, {
    timeout: 30000,
    env: {
      ...process.env,
      ...variables,
    },
  })
  return stdout.trim()
}

function receipt(id) {
  assert.match(id, /^[0-9a-f]{64}$/)
  return id
}

export async function network(t) {
  const owner = `hai-ha-${randomUUID()}`
  const net = receipt(await docker([
    'network',
    'create',
    '--label',
    `hai.run=${owner}`,
    owner,
  ]))
  const ids = []
  let interrupted = false
  const stop = () => {
    interrupted = true
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  t.after(async () => {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    const removed = await Promise.allSettled(ids.map(id => docker(['rm', '--force', '--volumes', id])))
    await docker(['network', 'rm', net])
    for (const result of removed) {
      if (result.status === 'rejected')
        throw result.reason
    }
    assert.equal(interrupted, false)
  })
  async function create(alias, image, { command = [], options = [], port, env = {} } = {}) {
    assert.equal(interrupted, false)
    const id = receipt(await docker([
      'create',
      '--network',
      net,
      '--network-alias',
      alias,
      // Docker 内置 DNS 解析演练节点。离线节点的名称无需再向宿主上游查询。
      '--dns',
      '127.0.0.1',
      '--name',
      `${owner}-${alias}`,
      '--label',
      `hai.run=${owner}`,
      '--cpus',
      '1.5',
      '--memory',
      '768m',
      '--pids-limit',
      '256',
      ...(port
        ? ['-p', `127.0.0.1::${port}`]
        : []),
      ...Object.keys(env).flatMap(key => ['--env', key]),
      ...options,
      image,
      ...command,
    ], env))
    ids.push(id)
    const commandFor = (...args) => docker(['exec', id, ...args])
    const node = {
      id,
      exec: commandFor,
      async start() {
        await docker(['start', id])
        if (port) {
          const binding = await docker(['port', id, `${port}/tcp`])
          assert.match(binding, /^127\.0\.0\.1:\d+$/)
          node.port = Number(binding.split(':')[1])
          node.url = `http://${binding}`
        }
      },
      async crash() {
        await docker(['kill', '--signal=KILL', id])
        assert.equal(await docker([
          'inspect',
          '--format',
          '{{.State.Running}}',
          id,
        ]), 'false')
      },
    }
    await node.start()
    return node
  }
  return create
}

/** 固定入口，模拟部署系统完成旧节点隔离与选主后更新路由。不会自动重试业务写入。 */
export async function route(t, initial) {
  let target = initial
  const sockets = new Set()
  function reset(next) {
    target = next
    for (const socket of sockets)
      socket.destroy()
  }
  const server = createServer((socket) => {
    if (!target) {
      socket.destroy()
      return
    }
    const upstream = connect(target.port, '127.0.0.1')
    const terminate = () => {
      socket.destroy()
      upstream.destroy()
      sockets.delete(socket)
    }
    sockets.add(socket)
    socket.on('error', terminate).on('close', terminate)
    upstream.on('error', terminate).on('close', terminate)
    socket.pipe(upstream).pipe(socket)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    reset()
    await new Promise(resolve => server.close(resolve))
  })
  const { port } = server.address()
  return { port, url: `http://127.0.0.1:${port}`, reset }
}

export async function json(url, options) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(4000),
    ...options,
  })
  if (!response.ok)
    throw new Error(`HTTP ${response.status} from ${new URL(url).pathname}`)
  return response.json()
}
