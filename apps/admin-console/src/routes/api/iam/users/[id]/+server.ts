/**
 * =============================================================================
 * Admin Console - 单个用户管理 API
 * =============================================================================
 */

import type { User } from '@h-ai/iam'
import { audit } from '@h-ai/audit'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import * as m from '#lib/paraglide/messages.js'
import { removeManagedAvatar } from '#lib/server/avatar.js'
import { toIamUserResponse } from '#lib/server/iam-admin.js'
import { createUpdateUserSchema, IdParamSchema } from '#lib/server/schemas/index.js'
import { requireAssignableRoles, requireManageableAccount } from '#lib/server/security-roles.js'

/**
 * GET /api/iam/users/[id] - 获取单个用户
 *
 * 需要权限：user:list
 */
export const GET = kit.handler(async ({ params, locals }) => {
  const locale = locals.locale === 'en-US'
    ? 'en-US'
    : locals.locale === 'ja-JP'
      ? 'ja-JP'
      : 'zh-CN'
  kit.guard.require(locals.session, 'user:list')

  const { id } = kit.validate.params(params, IdParamSchema)

  const userResult = await iam.user.getUser(id, {
    include: ['roles'],
  })
  if (!userResult.success)
    return kit.response.fromError(userResult.error)
  if (!userResult.data) {
    return kit.response.notFound(m.api_iam_users_not_found({}, { locale }))
  }

  return kit.response.ok(toIamUserResponse(userResult.data))
})

/**
 * PUT /api/iam/users/[id] - 更新用户
 *
 * 需要权限：user:api:update
 */
export const PUT = kit.handler(async ({ params, request, locals, getClientAddress, cookies }) => {
  const locale = locals.locale === 'en-US'
    ? 'en-US'
    : locals.locale === 'ja-JP'
      ? 'ja-JP'
      : 'zh-CN'
  kit.guard.require(locals.session, 'user:api:update')
  await kit.guard.requireSensitive(iam, { request, cookies }, 'iam.users.update')

  const { id: userId } = kit.validate.params(params, IdParamSchema)
  const currentRoles = await requireManageableAccount(userId)
  const { username, email, password, display_name, roles, accountType, accountStatus, accountExpiresAt } = await kit.validate.body(request, createUpdateUserSchema())
  const roleCodes = await requireAssignableRoles(locals.session, roles, currentRoles)

  if (userId === locals.session!.userId) {
    const adminRole = roles !== undefined
      ? await iam.authz.getRoleByCode('admin')
      : undefined
    if (adminRole && !adminRole.success)
      return kit.response.fromError(adminRole.error)
    if ((accountStatus !== undefined && accountStatus !== 'active') || accountType === 'temporary' || accountExpiresAt != null || (roles !== undefined && (!adminRole?.success || !adminRole.data || !roles.includes(adminRole.data.id))))
      return kit.response.forbidden(m.security_self_protection({}, { locale }))
  }

  // 检查用户是否存在
  const existingResult = await iam.user.getUser(userId)
  if (!existingResult.success)
    return kit.response.fromError(existingResult.error)
  if (!existingResult.data) {
    return kit.response.notFound(m.api_iam_users_not_found({}, { locale }))
  }

  // 生命周期与资料使用同一更新入口。
  const updateData: Partial<User> = {}
  if (username)
    updateData.username = username
  if (email !== undefined)
    updateData.email = email
  if (display_name !== undefined)
    updateData.displayName = display_name
  if (accountType !== undefined)
    updateData.accountType = accountType
  if (accountStatus !== undefined)
    updateData.accountStatus = accountStatus
  if (accountExpiresAt !== undefined)
    updateData.accountExpiresAt = accountExpiresAt

  let saved = existingResult.data
  if (Object.keys(updateData).length > 0 || roles !== undefined || password) {
    const updated = await iam.user.updateUserWithRoles(userId, {
      profile: updateData,
      roleIds: roles,
      resetPassword: password || undefined,
    })
    if (!updated.success)
      return kit.response.fromError(updated.error)
    saved = updated.data
  }

  // 记录审计日志（包含密码重置标记）
  const ip = getClientAddress()
  const ua = request.headers.get('user-agent') ?? undefined
  await audit.helper.crud({
    userId: locals.session!.userId,
    action: 'update',
    resource: 'user',
    resourceId: userId,
    details: {
      username,
      email,
      accountType,
      accountStatus,
      roles,
      passwordReset: !!password,
    },
    ip,
    ua,
  })

  return kit.response.ok(toIamUserResponse(saved, roleCodes))
})

/**
 * DELETE /api/iam/users/[id] - 删除用户
 *
 * 需要权限：user:api:delete
 */
export const DELETE = kit.handler(async ({ params, locals, request, getClientAddress, cookies }) => {
  const locale = locals.locale === 'en-US'
    ? 'en-US'
    : locals.locale === 'ja-JP'
      ? 'ja-JP'
      : 'zh-CN'
  kit.guard.require(locals.session, 'user:api:delete')
  await kit.guard.requireSensitive(iam, { request, cookies }, 'iam.users.delete')

  const { id: userId } = kit.validate.params(params, IdParamSchema)

  // 检查用户是否存在
  await requireManageableAccount(userId)
  const existingResult = await iam.user.getUser(userId)
  if (!existingResult.success)
    return kit.response.fromError(existingResult.error)
  if (!existingResult.data) {
    return kit.response.notFound(m.api_iam_users_not_found({}, { locale }))
  }

  // 禁止删除自己（此路由受 auth guard 保护，session 必定存在）
  const currentUserId = locals.session!.userId

  if (currentUserId === userId) {
    return kit.response.badRequest(m.api_iam_users_cannot_delete_self({}, { locale }))
  }

  const existing = existingResult.data

  // 使用删除事务返回的头像，避免取到并发上传前的旧地址。
  const deleteResult = await iam.user.deleteUser(userId)
  if (!deleteResult.success)
    return kit.response.fromError(deleteResult.error)
  await removeManagedAvatar(userId, deleteResult.data.previousAvatarUrl, new URL(request.url).origin)

  // 记录审计日志
  const ip = getClientAddress()
  const ua = request.headers.get('user-agent') ?? undefined
  await audit.helper.crud({
    userId: locals.session!.userId,
    action: 'delete',
    resource: 'user',
    resourceId: userId,
    details: { username: existing.username },
    ip,
    ua,
  })

  return kit.response.ok(null)
})
