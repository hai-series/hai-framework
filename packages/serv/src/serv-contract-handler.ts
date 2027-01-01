/**
 * 将契约和已挂载业务操作交给 Fetch 宿主。
 * @module serv-contract-handler
 */

import type { HttpContractHandler } from '@h-ai/api-contract'
import type { AnyContractRouter, OpenAPI } from '@orpc/contract'
import type { Router } from '@orpc/server'
import type { ServHttpConfigInput } from './serv-config.js'
import type { ServContext } from './serv-context.js'
import type { ServTransportRoute } from './serv-route-transport.js'
import type { ServValidationFailureBody } from './serv-validation.js'
import { posix } from 'node:path'
import { core, HaiCommonError } from '@h-ai/core'
import { fallbackContractConfig } from '@orpc/contract'
import { OpenAPIHandler } from '@orpc/openapi/fetch'
import { ORPCError, traverseContractProcedures, ValidationError } from '@orpc/server'
import { buildHaiErrorBody } from './pipelines/serv-pipeline-helper.js'
import { resolveServHttpConfig } from './serv-config.js'
import { servM } from './serv-i18n.js'
import { createDocsPage, generateSpec, getScalarScript, SCALAR_ROUTE } from './serv-openapi.js'
import { createDispatchContext, createTransportRoutePreparer, finishDispatch } from './serv-route-transport.js'
import { localizeZodError, resolveRequestLocale } from './serv-validation.js'

const apiMethods = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
])

/**
 * 受同一契约约束的路由操作、传输端点及文档路径。
 * @example
 * ```ts
 * import { apiContract } from '@h-ai/api-contract'
 * import { type CreateServContractHandlerOptions, type ServContext, serv } from '@h-ai/serv'
 *
 * const contract = apiContract.create({})
 * const procedures = serv.implement(contract).context<ServContext>().build()
 * const options: CreateServContractHandlerOptions = { contract, procedures }
 * const handler = serv.createContractHandler(options)
 * ```
 */
export interface CreateServContractHandlerOptions {
  readonly contract: AnyContractRouter
  readonly procedures: Router<AnyContractRouter, ServContext>
  /** API 前缀与文档相关选项；路径使用部署后的完整路径。 */
  readonly http?: Pick<ServHttpConfigInput, 'apiPrefix' | 'openapi' | 'docs'>
  /** 需要接收文件或返回事件流的契约端点。 */
  readonly transportRoutes?: readonly ServTransportRoute[]
}

/**
 * 装配可交给 Serv 或 Kit 的契约处理器，保留各宿主的访问和会话逻辑。
 * @example
 * ```ts
 * import { apiContract } from '@h-ai/api-contract'
 * import { type ServContext, serv } from '@h-ai/serv'
 * import { kit } from '@h-ai/kit'
 *
 * const contract = apiContract.create({})
 * const procedures = serv.implement(contract).context<ServContext>().build()
 * const handle = kit.createHandle({ contract: serv.createContractHandler({ contract, procedures }) })
 * ```
 */
export function createContractHandler(options: CreateServContractHandlerOptions): HttpContractHandler {
  const { apiPrefix, openapi, docs } = resolveServHttpConfig(options.http)
  const handler = new OpenAPIHandler<ServContext>(options.procedures, {
    // oRPC 编码后只保留公开的消息和路径。趁解析器仍持有原始校验问题时按请求语言翻译。
    interceptors: [
      async ({ context, next }) => {
        try {
          return await next()
        }
        catch (error) {
          if (!(error instanceof ORPCError) || error.code !== 'BAD_REQUEST' || error.status !== 400
            || error.defined || !(error.cause instanceof ValidationError)) {
            throw error
          }
          return {
            matched: true,
            response: {
              status: HaiCommonError.VALIDATION_ERROR.httpStatus,
              headers: {},
              body: validationFailure(error.cause, context.locale),
            },
          }
        }
      },
    ],
  })
  const preparer = createTransportRoutePreparer(options.procedures, options.transportRoutes, apiPrefix)
  const docsDirectory = docs && docs.path.slice(0, docs.path.lastIndexOf('/') + 1)
  const scriptPath = docsDirectory && `${docsDirectory}${SCALAR_ROUTE.slice(1)}`
  checkDocumentationPaths(options.procedures, apiPrefix, [openapi && openapi.path, docs && docs.path, scriptPath])
  let cachedSpec: Promise<OpenAPI.Document> | undefined
  const getSpec = () => {
    cachedSpec ??= generateSpec(options.contract, { apiPrefix })
    return cachedSpec
  }

  return {
    apiPrefix,
    preflight: (request, transport) => preparer?.preflight(request, transport),
    async fetch(request, createContext, transport) {
      const { pathname } = new URL(request.url)
      if (apiMethods.has(request.method) && pathname.startsWith(`${apiPrefix}/`)) {
        const resolved = await createContext()
        const context = createDispatchContext({
          ...resolved,
          request: preparer
            ? request
            : resolved.request ?? request,
          logger: resolved.logger ?? core.logger.child({ module: 'serv', requestId: resolved.requestId }),
          locale: resolved.locale ?? resolveRequestLocale(request.headers),
        })
        const prepared = await preparer?.prepare(request, context, transport) ?? request
        if (prepared instanceof Response)
          return withoutHeadBody(prepared, request.method)

        let isPrivate = false
        const { matched, response: result } = await core.context.run({
          requestId: context.requestId,
          userId: context.session?.userId,
          scopeId: context.scopeId,
        }, () => handler.handle(prepared, { prefix: apiPrefix, context })).finally(() => {
          isPrivate = finishDispatch(context)
        })
        if (matched) {
          if (isPrivate) {
            result.headers.set('Cache-Control', 'no-store')
            result.headers.set('X-Content-Type-Options', 'nosniff')
            const disposition = result.headers.get('Content-Disposition')
            if (disposition?.startsWith('inline;'))
              result.headers.set('Content-Disposition', `attachment${disposition.slice('inline'.length)}`)
          }
          return withoutHeadBody(result, request.method)
        }
      }

      if (request.method !== 'GET' && request.method !== 'HEAD')
        return undefined
      let response: Response
      if (openapi && pathname === openapi.path) {
        response = Response.json(await getSpec())
      }
      else if (docs && pathname === scriptPath) {
        const content = await getScalarScript()
        response = new Response(content ?? null, content
          ? {
              headers: { 'Content-Type': 'application/javascript; charset=UTF-8', 'Cache-Control': 'public, max-age=86400, immutable' },
            }
          : { status: 404 })
      }
      else if (docs && docsDirectory && pathname === docs.path) {
        if (docs.requireAuth && !(await createContext()).session) {
          response = Response.json(buildHaiErrorBody(HaiCommonError.UNAUTHORIZED, servM('serv_errorUnauthorized', {
            locale: resolveRequestLocale(request.headers),
          })), { status: 401 })
        }
        else {
          const specUrl = openapi === false
            ? undefined
            : posix.relative(docsDirectory, openapi.path) || '.'
          response = new Response(createDocsPage(await getSpec(), {
            specUrl,
            scriptUrl: SCALAR_ROUTE.slice(1),
          }), {
            headers: { 'Content-Type': 'text/html; charset=UTF-8' },
          })
        }
        if (docs.requireAuth)
          response.headers.set('Cache-Control', 'private, no-store')
      }
      else {
        return undefined
      }
      return withoutHeadBody(response, request.method)
    },
  }
}

function checkDocumentationPaths(
  procedures: CreateServContractHandlerOptions['procedures'],
  apiPrefix: string,
  paths: readonly (string | false)[],
): void {
  const mounted = paths.filter(path => path !== false)
  const unique = new Set(mounted)
  if (unique.size !== mounted.length)
    throw new TypeError('OpenAPI, API documentation and Scalar script must use distinct HTTP paths')

  const underApi = new Set(mounted
    .filter(path => path.startsWith(`${apiPrefix}/`))
    .map((path) => {
      let end = path.length
      while (end > 0 && path[end - 1] === '/')
        end--
      return path.slice(0, end)
    }))
  if (underApi.size === 0)
    return

  traverseContractProcedures({ router: procedures, path: [] }, ({ contract, path }) => {
    const route = contract['~orpc'].route
    const method = fallbackContractConfig('defaultMethod', route.method)
    if (method !== 'GET' && method !== 'HEAD')
      return
    const routePath = route.path ?? `/${path.map(encodeURIComponent).join('/')}`
    const fullPath = `${apiPrefix}${routePath.replace(/\/{2,}/g, '/').replace(/\/$/, '')}`
    if (underApi.has(fullPath))
      throw new TypeError(`HTTP documentation path conflicts with a contract operation: ${method} ${fullPath}`)
  })
}

function withoutHeadBody(response: Response, method: string): Response {
  if (method !== 'HEAD' || !response.body)
    return response
  void response.body.cancel().catch(() => {})
  return new Response(null, response)
}

/** 只返回本地化的字段错误，不能把原始校验输入或异常传给客户端。 */
function validationFailure(error: ValidationError, locale: string): ServValidationFailureBody {
  const errors = localizeZodError(error, locale)
  const traceId = core.context.get().traceId ?? core.tracing.createTraceId()
  // 与 `validateInputOrFail` 一致，客户端从 `error.cause` 读取字段错误。
  return {
    success: false,
    error: {
      code: HaiCommonError.VALIDATION_ERROR.code,
      traceId,
      message: core.error.formatMessage({
        message: servM('serv_validationFailed', { locale }),
        traceId,
      }),
      httpStatus: HaiCommonError.VALIDATION_ERROR.httpStatus,
      system: HaiCommonError.VALIDATION_ERROR.system,
      module: HaiCommonError.VALIDATION_ERROR.module,
      cause: errors,
    },
  }
}
