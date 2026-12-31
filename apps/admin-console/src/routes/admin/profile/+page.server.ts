import type { PageServerLoad } from './$types'
import { iam } from '@h-ai/iam'
import { error } from '@sveltejs/kit'
import * as m from '#lib/paraglide/messages.js'
import { requireAdminData, toIamProfileResponse } from '#lib/server/iam-admin.js'

export const load: PageServerLoad = async ({ parent }) => {
  // 布局先校验会话并处理登录跳转，资料读取失败时不生成可编辑的空表单。
  const { user: session } = await parent()
  const user = requireAdminData(await iam.user.getUser(session.id))
  if (!user)
    error(404, m.api_iam_users_not_found())
  return {
    profile: {
      ...toIamProfileResponse(user, session.roles),
      localPasswordPending: user.localPasswordPending,
    },
  }
}
