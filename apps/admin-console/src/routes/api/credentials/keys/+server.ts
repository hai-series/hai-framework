import { credential } from '@h-ai/credential'
import { kit } from '@h-ai/kit'

/** 全库统计按需加载，既不带列表筛选条件，也不把密钥环配置发送给浏览器。 */
export const GET = kit.handler(async ({ locals }) => {
  kit.guard.require(locals.session, 'credential:read')
  const result = await credential.keyUsage()
  const response = result.success
    ? kit.response.ok(result.data)
    : kit.response.fromError(result.error)
  response.headers.set('Cache-Control', 'no-store')
  return response
})
