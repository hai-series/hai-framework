/**
 * =============================================================================
 * Admin Console - 用户管理页面数据加载
 * =============================================================================
 */

import type { User, UserSortDirection, UserSortField } from '@h-ai/iam'
import type { PageServerLoad } from './$types'
import { iam } from '@h-ai/iam'
import { kit } from '@h-ai/kit'
import { error } from '@sveltejs/kit'
import { listAdminRoles, requireAdminData } from '#lib/server/iam-admin.js'
import { ListUsersQuerySchema } from '#lib/server/schemas/index.js'

interface UserData {
  id: string
  username: string
  authSource: User['authSources']
  email: string
  display_name: string | null
  avatar: string | null
  roles: string[]
  roleIds: string[]
  accountType?: 'permanent' | 'temporary'
  accountStatus: 'active' | 'dormant' | 'closed'
  accountExpiresAt?: Date | null
  lastLoginAt?: Date | null
  created_at: Date
  updated_at: Date
}

/** 用户管理表格允许写入 URL 的前端排序字段。 */
type UserPageSortKey = 'username' | 'email' | 'accountStatus' | 'created_at'

/**
 * 用户管理表格字段到 IAM 公共排序字段的映射。
 *
 * 前端字段名和 IAM 领域字段名不同，必须在边界完成白名单转换，不能直接透传 URL 参数。
 */
const USER_PAGE_SORT_FIELDS: Record<UserPageSortKey, UserSortField> = {
  /** 用户名。 */
  username: 'username',
  /** 邮箱。 */
  email: 'email',
  /** 账号生命周期是唯一状态字段。 */
  accountStatus: 'accountStatus',
  /** 表格创建时间列对应 IAM 的 createdAt 字段。 */
  created_at: 'createdAt',
}

function parsePositiveInt(value: string | null, fallback: number): number {
  if (!value) {
    return fallback
  }

  const parsed = Number.parseInt(value, 10)
  if (Number.isNaN(parsed) || parsed <= 0) {
    return fallback
  }

  return parsed
}

/**
 * 解析并校验用户表格排序参数。
 *
 * @param url 当前页面 URL
 * @returns 可安全传递给 IAM 的排序选项，以及供客户端回填控件的原始字段名
 */
function parseUserSort(url: URL): {
  /** IAM 服务端接受的排序字段。 */
  sortBy?: UserSortField
  /** IAM 服务端接受的排序方向。 */
  sortDirection?: UserSortDirection
  /** 前端表格排序字段。 */
  pageSortBy: string
  /** 前端表格排序方向。 */
  pageSortDirection: string
} {
  /** URL 中请求的表格排序字段。 */
  const requestedSortBy = url.searchParams.get('sortBy') ?? ''
  /** URL 中请求的排序方向，仅 asc 有效，其余统一为 desc。 */
  const requestedSortDirection = url.searchParams.get('sortDirection') === 'asc'
    ? 'asc'
    : 'desc'
  /**
   * 已通过自有键存在性判断的前端排序字段。
   * 使用 Object.hasOwn 排除 Object 原型属性，避免 `toString` 等 URL 输入绕过字段白名单。
   */
  const pageSortBy = Object.hasOwn(USER_PAGE_SORT_FIELDS, requestedSortBy)
    ? requestedSortBy as UserPageSortKey
    : ''

  return {
    sortBy: pageSortBy ? USER_PAGE_SORT_FIELDS[pageSortBy] : undefined,
    sortDirection: pageSortBy ? requestedSortDirection : undefined,
    pageSortBy,
    pageSortDirection: pageSortBy ? requestedSortDirection : '',
  }
}

export const load: PageServerLoad = async ({ url, locals }) => {
  // 权限检查：user:read
  if (!kit.guard.check(locals.session, 'user:read')) {
    error(403, 'Forbidden')
  }

  const page = parsePositiveInt(url.searchParams.get('page'), 1)
  const pageSize = Math.min(parsePositiveInt(url.searchParams.get('pageSize'), 20), 100)
  const search = url.searchParams.get('search') || undefined
  const authSource = ListUsersQuerySchema.shape.authSource.safeParse(url.searchParams.get('authSource')).data
  const statusParam = url.searchParams.get('accountStatus')
  const accountStatus = statusParam === 'active' || statusParam === 'dormant' || statusParam === 'closed'
    ? statusParam
    : undefined
  const roleFilter = url.searchParams.get('role') || undefined
  /** 校验后的服务端排序参数与客户端回填值。 */
  const userSort = parseUserSort(url)

  // 角色列表 + 用户列表（含角色）并行获取
  const [roles, usersResult] = await Promise.all([
    listAdminRoles(),
    iam.user.listUsers({
      page,
      pageSize,
      search,
      authSource,
      accountStatus,
      roleCode: roleFilter || undefined,
      include: ['roles', 'authSource'],
      sortBy: userSort.sortBy,
      sortDirection: userSort.sortDirection,
    }),
  ])
  const data = requireAdminData(usersResult)
  const iamUsers = data.items
  const total = data.total

  // 将 IAM 用户转为前端所需格式（角色已随 listUsers 返回）
  const usersWithRoles: UserData[] = iamUsers.map((user) => {
    const userRoles = user.roles ?? []
    return {
      id: user.id,
      username: user.username,
      authSource: user.authSources,
      email: user.email ?? '',
      display_name: user.displayName ?? null,
      avatar: user.avatarUrl ?? null,
      roles: userRoles.map(r => r.name),
      roleIds: userRoles.map(r => r.id),
      accountType: user.accountType,
      accountStatus: user.accountStatus,
      accountExpiresAt: user.accountExpiresAt,
      lastLoginAt: user.lastLoginAt,
      created_at: user.createdAt,
      updated_at: user.updatedAt,
    }
  })

  return {
    users: usersWithRoles,
    total,
    page,
    pageSize,
    roles: roles.filter(role => role.code !== iam.config?.rbac.superAdminRole),
    search: search ?? '',
    authSource: authSource ?? '',
    accountStatus: accountStatus ?? '',
    role: roleFilter ?? '',
    sortBy: userSort.pageSortBy,
    sortDirection: userSort.pageSortDirection,
  }
}
