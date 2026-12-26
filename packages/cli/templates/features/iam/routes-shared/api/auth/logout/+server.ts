/** 使用当前请求的会话和 Cookie 配置，保持与登录、注册接口一致。 */
import { kit } from '@h-ai/kit'

export const POST = kit.handler(async ({ cookies, locals }) => {
  const result = await kit.auth.logout(cookies, locals.accessToken)
  if (!result.success)
    return kit.response.fromError(result.error, locals.requestId)
  return kit.response.ok({ authenticated: false }, locals.requestId)
})
