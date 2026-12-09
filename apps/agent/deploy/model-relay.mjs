import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import process from 'node:process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const origin = new URL(process.env.HAI_CODEX_UPSTREAM_URL)
if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash)
  throw new Error('Invalid model relay upstream')
origin.pathname = `${origin.pathname.replace(/\/$/u, '')}/responses`
const token = Buffer.from(process.env.HAI_CODEX_RELAY_TOKEN ?? '')
const key = process.env.HAI_CODEX_UPSTREAM_KEY
if (token.length < 32 || !key)
  throw new Error('Model relay credentials are required')

async function respond(request, response) {
  if (request.method === 'GET' && request.url === '/ready') {
    response.writeHead(200).end()
    return
  }
  const received = Buffer.from(request.headers.authorization ?? '')
  const expected = Buffer.concat([
    Buffer.from('Bearer '),
    token,
  ])
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    response.writeHead(401).end()
    return
  }
  if (request.method !== 'POST' || request.url !== '/v1/responses') {
    response.writeHead(404).end()
    return
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > 8 * 1024 * 1024) {
      response.writeHead(413).end()
      return
    }
    chunks.push(chunk)
  }
  const cancel = new AbortController()
  response.once('close', () => cancel.abort())
  const result = await fetch(origin, {
    method: 'POST',
    body: Buffer.concat(chunks),
    redirect: 'error',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.any([
      cancel.signal,
      AbortSignal.timeout(600_000),
    ]),
  })
  response.writeHead(result.status, { 'Content-Type': result.headers.get('Content-Type') ?? 'application/json' })
  if (result.body)
    await pipeline(Readable.fromWeb(result.body), response)
  else
    response.end()
}

createServer((request, response) => {
  void respond(request, response).catch(() => {
    if (response.headersSent)
      response.destroy()
    else
      response.writeHead(502).end()
  })
}).listen(19877, '0.0.0.0')
