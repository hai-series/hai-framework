import type { RequestEvent } from '@sveltejs/kit'
import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'
import { WorkspaceError } from './data.js'

const tokenHeader = 'X-Hai-Runner-Token'
const requestHeaders = [
  'accept',
  'accept-language',
  'content-type',
  'if-none-match',
  'if-modified-since',
  'if-range',
  'range',
  'last-event-id',
]
const responseHeaders = [
  'cache-control',
  'content-type',
  'content-disposition',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
  'x-accel-buffering',
]

export function authenticRunnerRequest(request: Request, token: string) {
  const actual = Buffer.from(request.headers.get(tokenHeader) ?? '')
  const expected = Buffer.from(token)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

/** 同源请求已由 Web 端核验。执行端重新校验原会话及作用域。 */
export async function forwardWorkspace(event: Pick<RequestEvent, 'request' | 'url' | 'cookies'>, api: { origin: string, token: string }) {
  const { request, url, cookies } = event
  if (request.method === 'POST' && request.headers.get('origin') !== url.origin)
    throw new WorkspaceError(403, 'origin')
  const session = cookies.get('agent_session')
  if (!session)
    throw new WorkspaceError(401, 'signed-out')
  const target = new URL('/api/workspace', api.origin)
  target.search = url.search
  const headers = new Headers({
    [tokenHeader]: api.token,
    Cookie: `agent_session=${encodeURIComponent(session)}`,
    Origin: target.origin,
  })
  for (const name of requestHeaders) {
    const value = request.headers.get(name)
    if (value !== null)
      headers.set(name, value)
  }
  const locale = cookies.get('PARAGLIDE_LOCALE')
  if (locale === 'zh-CN' || locale === 'en-US' || locale === 'ja-JP')
    headers.set('Accept-Language', locale)

  const options = {
    method: request.method,
    headers,
    body: request.body,
    duplex: 'half' as const,
    redirect: 'error' as const,
    signal: AbortSignal.any([
      request.signal,
      AbortSignal.timeout(120_000),
    ]),
  }
  const upstream = await fetch(target, options).catch(() => {
    throw new WorkspaceError(503, 'backend-unavailable')
  })
  const resultHeaders = new Headers()
  for (const name of responseHeaders) {
    const value = upstream.headers.get(name)
    if (value !== null)
      resultHeaders.set(name, value)
  }
  return new Response(upstream.body, { status: upstream.status, headers: resultHeaders })
}
