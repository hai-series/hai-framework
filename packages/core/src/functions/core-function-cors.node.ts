/** Fetch 请求与响应桥。URL 标准化和用户回调仅在宿主执行。 */
import type { HttpCorsOptions } from '../core-types.js'
import { control, createControl } from '../core-control.node.js'
import { normalizeOrigin, splitHttpCorsOrigins } from './core-function-cors.js'

let corsHeaders: string[] | undefined

/**
 * 判断请求是否为浏览器预检。普通 OPTIONS 继续交给路由处理。
 * @param request - 进入宿主的原始 Fetch Request。
 * @returns 方法为 OPTIONS 且携带来源和目标方法时返回 true。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const request = new Request('https://api.orders.example.com/api/orders', {
 *   method: 'OPTIONS',
 *   headers: { 'Origin': 'https://console.orders.example.com', 'Access-Control-Request-Method': 'GET' },
 * })
 * const preflight = core.access.isCorsPreflight(request)
 * ```
 */
export function isCorsPreflight(request: Request): boolean {
  return control<boolean>('preflight', request.method, request.headers.get('Origin'), request.headers.get('Access-Control-Request-Method'))
}

/**
 * 编译一次策略，再按宿主请求计算响应头；前缀按完整路径段匹配。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const check = core.access.createCors({ origin: 'https://orders.example.com', paths: ['/api'] })
 * const result = check(new Request('https://service.example.com/api/orders'))
 * ```
 */
export function createCors(config: HttpCorsOptions): (request: Request) => { preflight: boolean, headers: Headers } | undefined {
  const call = createControl()
  const configured = config.origin ?? '*'
  const callback = typeof configured === 'function'
    ? configured
    : undefined
  const origins = typeof configured === 'string'
    ? splitHttpCorsOrigins(configured)
    : typeof configured === 'function'
      ? []
      : configured
  try {
    call('cors', {
      origin: origins.map(value => value === '*'
        ? value
        : normalizeOrigin(value) ?? ''),
      nativeOrigins: splitHttpCorsOrigins(config.nativeOrigins ?? '').map(value => normalizeOrigin(value) ?? ''),
      credentials: config.credentials,
      paths: config.paths,
      methods: config.methods,
      allowedHeaders: config.allowedHeaders,
      exposedHeaders: config.exposedHeaders,
      maxAge: config.maxAge,
    })
  }
  catch (error) {
    throw new TypeError(error instanceof Error
      ? error.message
      : 'Invalid CORS configuration')
  }
  return (request) => {
    const path = new URL(request.url).pathname
    const origin = request.headers.get('Origin') ?? ''
    const custom = callback && call<boolean>('corsPath', path) && normalizeOrigin(origin) === origin && callback(origin)
    const result = call<{ preflight: boolean, headers: Record<string, string> } | null>(
      'corsCheck',
      path,
      request.method,
      origin,
      request.headers.get('Access-Control-Request-Method'),
      request.headers.get('Access-Control-Request-Headers'),
      Boolean(custom),
    )
    if (result) {
      return {
        preflight: result.preflight,
        headers: new Headers(result.headers),
      }
    }
    return undefined
  }
}

/**
 * 合并 CORS 头；框架或代理生成的只读响应使用原始正文重建。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const response = core.access.applyCorsHeaders(Response.json({ status: 'ready' }), new Headers({ Vary: 'Origin' }))
 * ```
 */
export function applyCorsHeaders(response: Response, additional: Headers): Response {
  const apply = (headers: Headers) => {
    for (const name of (corsHeaders ??= control<string[]>('corsHeaders'))) {
      if (!additional.has(name))
        headers.delete(name)
    }
    for (const [name, value] of additional) {
      if (name !== 'vary') {
        headers.set(name, value)
        continue
      }
      headers.set('vary', control<string>('mergeVary', headers.get('vary'), value))
    }
  }
  try {
    apply(response.headers)
    return response
  }
  catch {
    const headers = new Headers(response.headers)
    apply(headers)
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
}
