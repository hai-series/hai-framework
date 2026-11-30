/** 部署平台与云开通请求共用的网络边界。 */
import { deployM } from './deploy-i18n.js'

/**
 * 请求和响应体共用 30 秒期限，拒绝平台跳转到其他地址。
 * @param url - 已确认的供应商 API 地址。
 * @param options - 供应商的请求参数和请求头。
 * @example 模块内部上下文
 * ```ts
 * function getUser(token: string): Promise<Response> {
 *   return fetchDeployCloud('https://api.vercel.com/v2/user', { headers: { Authorization: 'Bearer ' + token } })
 * }
 * ```
 */
export function fetchDeployCloud(url: string, options?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
}

/**
 * 读取平台 JSON，格式错误只报告平台名称，避免原始正文进入诊断。
 * @param response - 供应商 HTTP 响应。
 * @param service - 安全的供应商名称，用于诊断。
 * @example 模块内部上下文
 * ```ts
 * async function responseData(response: Response): Promise<unknown> {
 *   return await readCloudJson<unknown>(response, 'Vercel')
 * }
 * ```
 */
export async function readCloudJson<T>(response: Response, service: string): Promise<T> {
  try {
    return await response.json() as T
  }
  catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(deployM('deploy_cloudResponseInvalid', {
        params: { service },
      }))
    }
    throw error
  }
}

/**
 * 只需要响应状态时立即释放响应体，保留首个 HTTP 诊断。
 * @param response - 不需要解析正文的供应商响应。
 * @example 模块内部上下文
 * ```ts
 * async function responseStatus(response: Response): Promise<number> {
 *   await discardCloudBody(response)
 *   return response.status
 * }
 * ```
 */
export async function discardCloudBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined)
}
