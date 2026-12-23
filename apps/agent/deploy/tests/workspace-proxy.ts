import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { createServer, request } from 'node:http'

/** 测试代理在浏览器收到首段正文后结束一路 SSE，再放行浏览器的原生重连。 */
export async function startWorkspaceProxy(origin: string, port: number) {
  const upstream = new URL(origin)
  if (upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || upstream.username || upstream.password
    || upstream.pathname !== '/' || upstream.search || upstream.hash) {
    throw new Error('Expected the local Compose HTTP origin')
  }
  const release = Promise.withResolvers<void>()
  const reconnect = Promise.withResolvers<string | undefined>()
  let cut = ''
  let interruptedTask: string | null = null

  function copyStream(incoming: IncomingMessage, response: ServerResponse, task: string | null) {
    let pending = ''
    incoming.setEncoding('utf8')
    incoming.on('data', (chunk: string) => {
      pending += chunk
      let end = pending.indexOf('\n\n')
      while (end >= 0) {
        const frame = pending.slice(0, end + 2)
        pending = pending.slice(end + 2)
        response.write(frame)
        if (frame.includes('event: fragments\n') && frame.includes('HAI_SSE_PREFIX_1')) {
          cut = /^id: (.+)$/mu.exec(frame)?.[1] ?? ''
          interruptedTask = task
          response.end()
          incoming.destroy()
          return
        }
        end = pending.indexOf('\n\n')
      }
    })
    incoming.on('end', () => {
      if (!response.writableEnded)
        response.end(pending)
    })
  }

  const server = createServer(async (browser, response) => {
    const target = browser.url ?? '/'
    if (!target.startsWith('/') || target.startsWith('//') || target.includes('\\')) {
      response.writeHead(400).end()
      return
    }
    const path = new URL(target, upstream)
    if (path.origin !== upstream.origin || path.pathname.startsWith('//')) {
      response.writeHead(400).end()
      return
    }
    const task = path.searchParams.get('task')
    const isStream = path.pathname === '/api/workspace' && path.searchParams.get('stream') === '1'
    if (isStream && cut && task === interruptedTask) {
      const header = browser.headers['last-event-id']
      reconnect.resolve(typeof header === 'string'
        ? header
        : undefined)
      await release.promise
    }
    if (response.destroyed)
      return
    // 只转发路径与查询。连接固定到 Compose 端口，应用看到的是浏览器访问的本机端口。
    const outgoing = request({
      hostname: '127.0.0.1',
      port: upstream.port || 80,
      path: path.pathname + path.search,
      method: browser.method,
      headers: { ...browser.headers, host: `127.0.0.1:${browser.socket.localPort}` },
    }, (incoming) => {
      response.writeHead(incoming.statusCode ?? 502, incoming.headers)
      incoming.on('error', () => response.destroy())
      if (isStream && !cut && String(incoming.headers['content-type']).startsWith('text/event-stream'))
        copyStream(incoming, response, task)
      else
        incoming.pipe(response)
    })
    outgoing.on('error', () => response.destroy())
    response.on('close', () => outgoing.destroy())
    browser.pipe(outgoing)
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return {
    url,
    get checkpoint() { return cut },
    reconnect: reconnect.promise,
    resume: release.resolve,
    close() {
      release.resolve()
      server.close()
      server.closeAllConnections()
    },
  }
}
