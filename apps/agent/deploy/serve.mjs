import process from 'node:process'

async function serve() {
  const origin = new URL(process.env.ORIGIN ?? 'http://127.0.0.1:3000')
  if (!['http:', 'https:'].includes(origin.protocol) || origin.pathname !== '/' || origin.username || origin.password || origin.search || origin.hash)
    throw new Error('Invalid Agent server origin')

  // 同一构建服务不同角色。由部署配置设置请求源，覆盖入站的同名头。
  process.env.PROTOCOL_HEADER = 'x-hai-origin-protocol'
  process.env.HOST_HEADER = 'x-hai-origin-host'
  const { server } = await import('../build/index.js')
  server.prependListener('request', (request) => {
    request.headers['x-hai-origin-protocol'] = origin.protocol.slice(0, -1)
    request.headers['x-hai-origin-host'] = origin.host
  })
}

void serve().catch((error) => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
