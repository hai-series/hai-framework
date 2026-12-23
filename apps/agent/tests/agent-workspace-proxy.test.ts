import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { expect, it } from 'vitest'
import { startWorkspaceProxy } from '../deploy/tests/workspace-proxy.js'

it('只接受工作台测试脚本提供的本机 HTTP 上游', async () => {
  for (const origin of ['http://fixture.invalid', 'https://127.0.0.1', 'http://127.0.0.1/web']) {
    const started = startWorkspaceProxy(origin, 0)
    try {
      await expect(started).rejects.toThrow()
    }
    finally {
      const proxy = await started.catch(() => undefined)
      proxy?.close()
    }
  }
})

it('保留浏览器的来源、查询和断点，重连放行后继续接收事件', async () => {
  const requests: Array<{ host?: string, path?: string }> = []
  const upstream = createServer((request, response) => {
    requests.push({ host: request.headers.host, path: request.url })
    response.writeHead(200, { 'content-type': 'text/event-stream' })
    if (request.headers['last-event-id'])
      response.end('data: resumed\n\n')
    else
      response.end('id: 7\nevent: fragments\ndata: HAI_SSE_PREFIX_1\n\ndata: later\n\n')
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  let proxy: Awaited<ReturnType<typeof startWorkspaceProxy>> | undefined
  try {
    proxy = await startWorkspaceProxy(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`, 0)
    const path = '/api/workspace?stream=1&task=demo'
    const host = new URL(proxy.url).host
    const first = await fetch(proxy.url + path)
    expect(await first.text()).toBe('id: 7\nevent: fragments\ndata: HAI_SSE_PREFIX_1\n\n')
    expect(proxy.checkpoint).toBe('7')
    const second = fetch(proxy.url + path, {
      headers: { 'last-event-id': '7' },
    })
    expect(await proxy.reconnect).toBe('7')
    expect(requests).toEqual([
      { host, path },
    ])
    proxy.resume()
    expect(await (await second).text()).toBe('data: resumed\n\n')
    expect(requests).toEqual([
      { host, path },
      { host, path },
    ])
    const invalid = await fetch(`${proxy.url}//fixture.invalid/`)
    expect(invalid.status).toBe(400)
    expect(requests).toHaveLength(2)
  }
  finally {
    proxy?.close()
    upstream.close()
    upstream.closeAllConnections()
    await once(upstream, 'close')
  }
})
