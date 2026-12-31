/**
 * 本机隔离验证。仅启动临时回环服务和一个非特权 HAProxy，不读取生产环境文件。
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import process from 'node:process'
import { test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

async function listen(server, port = 0) {
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return server.address().port
}

async function close(server) {
  if (!server.listening)
    return
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
}

test('入口摘除依赖故障和退出的副本，恢复后重新接流', { timeout: 50000 }, async (t) => {
  let available = true
  const replica = name => createServer((request, response) => {
    if (request.url === '/ready' && name === 'a' && !available)
      response.statusCode = 503
    response.end(name)
  })
  const a = replica('a')
  const b = replica('b')
  const temporary = createServer()
  t.after(async () => Promise.all([
    close(a),
    close(b),
    close(temporary),
  ]))
  const portA = await listen(a)
  const portB = await listen(b)
  const address = `127.0.0.1:${await listen(temporary)}`
  await close(temporary)
  const proxy = spawn(process.env.HAPROXY_BIN ?? 'haproxy', [
    '-db',
    '-f',
    fileURLToPath(new URL('./haproxy.cfg', import.meta.url)),
  ], {
    env: {
      PATH: process.env.PATH,
      HAI_LISTEN: address,
      HAI_PROBE_PATH: '/ready',
      HAI_PROBE_HOST: 'localhost',
      HAI_BACKEND_A: `127.0.0.1:${portA}`,
      HAI_BACKEND_B: `127.0.0.1:${portB}`,
    },
    stdio: 'inherit',
  })
  await once(proxy, 'spawn')
  t.after(async () => {
    if (proxy.exitCode === null && !proxy.signalCode) {
      const done = once(proxy, 'exit')
      proxy.kill()
      await done
    }
  })
  const sample = async () => {
    const result = await fetch(`http://${address}/work`, {
      signal: AbortSignal.timeout(1000),
      headers: { Connection: 'close' },
    })
    return result.ok
      ? result.text()
      : 'down'
  }
  const until = async (expected) => {
    const started = Date.now()
    while (Date.now() - started < 10000) {
      assert.equal(proxy.exitCode, null)
      const destinations = await Promise.all(Array.from({ length: 6 }, () => sample().catch(() => 'down')))
      if ([
        ...new Set(destinations),
      ].sort().join('') === expected) {
        t.diagnostic(`${expected} ${Date.now() - started}ms`)
        return
      }
      await delay(250)
    }
    assert.fail(`Expected available backends: ${expected}`)
  }
  await until('ab')
  available = false
  await until('b')
  available = true
  await until('ab')
  await close(b)
  await until('a')
  await listen(b, portB)
  await until('ab')
})
