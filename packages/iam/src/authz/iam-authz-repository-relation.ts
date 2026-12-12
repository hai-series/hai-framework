/**
 * @h-ai/iam — 关联关系存储实现
 *
 * 包含角色-权限、用户-角色关联存储。
 * @module iam-authz-repository-relation
 */

import type { HaiResult } from '@h-ai/core'
import type { DmlWithTxOperations } from '@h-ai/reldb'
import type { Session } from '../session/iam-session-types.js'
import type { PermissionRepository } from './iam-authz-repository-permission.js'
import type { RoleRepository } from './iam-authz-repository-role.js'
import type { Permission, Role } from './iam-authz-types.js'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'

// ─── 角色-权限关联存储接口 ───

/**
 * 角色-权限关联存储接口
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function read(repository: RolePermissionRepository) {
 *   const result = await repository.getPermissions('role-1')
 *   if (!result.success)
 *     return result
 *   return result.data
 * }
 * ```
 */
export interface RolePermissionRepository {
  /**
   * 分配权限给角色
   */
  assign: (roleId: string, permissionId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /**
   * 移除角色权限
   */
  remove: (roleId: string, permissionId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /**
   * 获取角色的所有权限
   */
  getPermissions: (roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<Permission[]>>

  /** 读取角色的当前权限 ID；非 SQLite 事务中同时锁住现有关联。 */
  getPermissionIds: (roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<string[]>>

  /**
   * 删除角色的所有权限关联
   */
  removeByRoleId: (roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /**
   * 删除权限的所有角色关联
   */
  removeByPermissionId: (permissionId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /** 删除权限关联前读取受影响角色 ID。 */
  getRoleIdsByPermissionId: (permissionId: string) => Promise<HaiResult<string[]>>

  /**
   * 批量获取多个角色的权限列表
   *
   * 单次查询替代 N 次 getPermissions 调用，避免 N+1 问题。
   * 返回 Map：key 为 roleId，value 为该角色的权限列表；无权限的角色返回空数组。
   *
   * @param roleIds - 角色 ID 列表
   * @returns Map<roleId, Permission[]>
   */
  getPermissionsForRoles: (roleIds: string[]) => Promise<HaiResult<Map<string, Permission[]>>>
}

// ─── 用户-角色关联存储接口 ───

/**
 * 用户-角色关联存储接口
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function currentRoles(roleRepository: RoleRepository) {
 *   const repository = await createDbUserRoleRepository(roleRepository)
 *   if (!repository.success)
 *     return repository
 *   const roles = await repository.data.getRoles('user-1')
 *   if (!roles.success)
 *     return roles
 *   return roles.data.map(role => role.code)
 * }
 * ```
 */
export interface UserRoleRepository {
  /** 单次 JOIN 获取授权读取需要的角色 ID/code，避免完整角色模型的额外查询。 */
  getRoleSummaries: (userId: string) => Promise<HaiResult<Array<Pick<Role, 'id' | 'code'>>>>
  /** 一次聚合查询多个角色的成员数 */
  getUserCounts: (roleIds: string[]) => Promise<HaiResult<Map<string, number>>>
  /** 使用一次查询读取一批用户的角色和权限代码，无角色的用户保留空数组。 */
  getAuthorizationForUsers: (userIds: string[]) => Promise<HaiResult<Map<string, Pick<Session, 'roles' | 'permissions'>>>>
  /**
   * 分配角色给用户
   */
  assign: (userId: string, roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /**
   * 移除用户角色
   */
  remove: (userId: string, roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<void>>

  /**
   * 获取用户的所有角色 ID
   */
  getRoleIds: (userId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<string[]>>

  /**
   * 获取用户的所有角色
   */
  getRoles: (userId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<Role[]>>

  /**
   * 删除角色的所有用户关联（仅 DB 操作）
   *
   * 返回受影响的用户 ID 列表。
   * 不同步会话；调用方应在事务提交后通过 SessionOperations 同步。
   */
  removeByRoleId: (roleId: string, tx?: DmlWithTxOperations) => Promise<HaiResult<string[]>>

  /** 查询拥有任一指定角色的用户 ID，并对同一用户去重。 */
  getUserIdsByRoleIds: (roleIds: string[]) => Promise<HaiResult<string[]>>

  /**
   * 批量获取多个用户的角色列表
   *
   * 单次查询替代 N 次 getRoles 调用，避免 N+1 问题。
   * 返回 Map：key 为 userId，value 为该用户的角色列表；无角色的用户返回空数组。
   *
   * @param userIds - 用户 ID 列表
   * @returns Map<userId, Role[]>
   */
  getRolesForUsers: (userIds: string[]) => Promise<HaiResult<Map<string, Role[]>>>
}

// ─── 角色-权限关联存储实现 ───

const ROLE_PERMISSION_TABLE = 'hai_iam_role_permissions'
const PERMISSION_TABLE = 'hai_iam_permissions'

/**
 * 批量读取种子授权，参数与结果规模均由内置角色、权限清单限定。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const grants = await getExistingRoleGrants(['role-1'], ['permission-1'])
 * if (grants.success) grants.data.get('role-1')?.has('permission-1')
 * ```
 */
export async function getExistingRoleGrants(roleIds: string[], permissionIds: string[]): Promise<HaiResult<Map<string, Set<string>>>> {
  const grants = new Map<string, Set<string>>()
  if (!roleIds.length || !permissionIds.length)
    return core.ok(grants)
  const roles = roleIds.map(() => '?').join(', ')
  const permissions = permissionIds.map(() => '?').join(', ')
  const rows = await reldb.sql.query<{ role_id: string, permission_id: string }>(
    `SELECT role_id, permission_id FROM ${ROLE_PERMISSION_TABLE} WHERE role_id IN (${roles}) AND permission_id IN (${permissions})`,
    [
      ...roleIds,
      ...permissionIds,
    ],
  )
  if (!rows.success) {
    return core.err(HaiIamError.REPOSITORY_ERROR, iamM('iam_queryPermissionFailed', {
      params: { message: rows.error.message },
    }), rows.error)
  }
  for (const row of rows.data) {
    const ids = grants.get(row.role_id) ?? new Set<string>()
    ids.add(row.permission_id)
    grants.set(row.role_id, ids)
  }
  return core.ok(grants)
}

const ROLE_PERMISSION_SCHEMA = {
  role_id: { type: 'TEXT' as const, notNull: true },
  permission_id: { type: 'TEXT' as const, notNull: true },
}

/**
 * 创建基于数据库的角色-权限关联存储
 *
 * 自动创建关联表和索引，提供分配/移除/查询权限能力。
 *
 * @param permissions - 已初始化的权限仓储，用于将关联记录映射成业务权限对象。
 * @returns 角色-权限关联存储接口实现（失败返回 IamError）
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function read(permissions: PermissionRepository) {
 *   const repository = await createDbRolePermissionRepository(permissions)
 *   if (!repository.success)
 *     return repository
 *   return repository.data.getPermissions('role-1')
 * }
 * ```
 */
export async function createDbRolePermissionRepository(permissions: PermissionRepository): Promise<HaiResult<RolePermissionRepository>> {
  // 确保表存在
  const initResult = await reldb.prepareSchema('hai:iam:role-permissions:schema', async ({ ddl }) => {
    const result = await ddl.createTable(ROLE_PERMISSION_TABLE, ROLE_PERMISSION_SCHEMA, true)
    if (!result.success) {
      return core.err(
        HaiIamError.REPOSITORY_ERROR,
        iamM('iam_createRolePermissionTableFailed', {
          params: { message: result.error.message },
        }),
        result.error,
      )
    }

    const indexResults = await Promise.all([
      ddl.createIndex(ROLE_PERMISSION_TABLE, 'idx_role_perm_role_perm', {
        columns: ['role_id', 'permission_id'],
        unique: true,
      }),
      ddl.createIndex(ROLE_PERMISSION_TABLE, 'idx_role_perm_role', {
        columns: ['role_id'],
      }),
    ])
    for (const indexResult of indexResults) {
      if (!indexResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_createRolePermissionIndexFailed', {
            params: { message: indexResult.error.message },
          }),
          indexResult.error,
        )
      }
    }

    return core.ok(undefined)
  })
  if (!initResult.success) {
    return core.err(
      HaiIamError.REPOSITORY_ERROR,
      initResult.error.message,
      initResult.error,
    )
  }

  /**
   * 查询角色的所有权限 ID
   *
   * @param roleId - 角色 ID
   * @param tx - 可选事务句柄
   * @returns 权限 ID 数组
   */
  async function getPermissionIdsInternal(roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<string[]>> {
    const runner = tx ?? reldb.sql
    const lock = tx && reldb.config?.type !== 'sqlite'
      ? ' FOR UPDATE'
      : ''
    const result = await runner.query<{ permission_id: string }>(
      `SELECT permission_id FROM ${ROLE_PERMISSION_TABLE} WHERE role_id = ?${lock}`,
      [roleId],
    )

    if (!result.success) {
      return core.err(
        HaiIamError.REPOSITORY_ERROR,
        iamM('iam_queryPermissionFailed', {
          params: { message: result.error.message },
        }),
        result.error,
      )
    }

    return core.ok(result.data.map(r => r.permission_id))
  }

  return core.ok({
    getPermissionIds: getPermissionIdsInternal,

    async assign(roleId: string, permissionId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const onDuplicate = reldb.config?.type === 'mysql'
        ? 'ON DUPLICATE KEY UPDATE role_id = role_id'
        : 'ON CONFLICT DO NOTHING'
      const result = await runner.execute(
        `INSERT INTO ${ROLE_PERMISSION_TABLE} (role_id, permission_id) VALUES (?, ?) ${onDuplicate}`,
        [roleId, permissionId],
      )

      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_assignPermissionFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }

      return core.ok(undefined)
    },

    async remove(roleId: string, permissionId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const result = await runner.execute(
        `DELETE FROM ${ROLE_PERMISSION_TABLE} WHERE role_id = ? AND permission_id = ?`,
        [roleId, permissionId],
      )

      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_removePermissionFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }

      return core.ok(undefined)
    },

    async getPermissions(roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<Permission[]>> {
      const idsResult = await getPermissionIdsInternal(roleId, tx)
      if (!idsResult.success)
        return idsResult

      if (idsResult.data.length === 0) {
        return core.ok([])
      }

      const placeholders = idsResult.data.map(() => '?').join(', ')
      const result = await permissions.findAll({ where: `id IN (${placeholders})`, params: idsResult.data }, tx)
      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryPermissionFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }

      return core.ok(result.data)
    },

    async removeByRoleId(roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const result = await runner.execute(
        `DELETE FROM ${ROLE_PERMISSION_TABLE} WHERE role_id = ?`,
        [roleId],
      )
      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_removePermissionFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }
      return core.ok(undefined)
    },

    async removeByPermissionId(permissionId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const result = await runner.execute(
        `DELETE FROM ${ROLE_PERMISSION_TABLE} WHERE permission_id = ?`,
        [permissionId],
      )
      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_removePermissionFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }
      return core.ok(undefined)
    },

    async getRoleIdsByPermissionId(permissionId) {
      const result = await reldb.sql.query<{ role_id: string }>(
        `SELECT role_id FROM ${ROLE_PERMISSION_TABLE} WHERE permission_id = ?`,
        [permissionId],
      )
      return result.success
        ? core.ok(result.data.map(row => row.role_id))
        : result
    },

    async getPermissionsForRoles(roleIds: string[]): Promise<HaiResult<Map<string, Permission[]>>> {
      const result = new Map<string, Permission[]>()
      if (roleIds.length === 0) {
        return core.ok(result)
      }

      const placeholders = roleIds.map(() => '?').join(', ')
      const relationsResult = await reldb.sql.query<{ role_id: string, permission_id: string }>(
        `SELECT role_id, permission_id FROM ${ROLE_PERMISSION_TABLE} WHERE role_id IN (${placeholders})`,
        roleIds,
      )
      if (!relationsResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryPermissionFailed', {
            params: { message: relationsResult.error.message },
          }),
          relationsResult.error,
        )
      }

      for (const rid of roleIds) {
        result.set(rid, [])
      }

      if (relationsResult.data.length === 0) {
        return core.ok(result)
      }

      const uniquePermIds = [
        ...new Set(relationsResult.data.map(r => r.permission_id)),
      ]
      const permPlaceholders = uniquePermIds.map(() => '?').join(', ')
      const permsResult = await permissions.findAll({ where: `id IN (${permPlaceholders})`, params: uniquePermIds })
      if (!permsResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryPermissionFailed', {
            params: { message: permsResult.error.message },
          }),
          permsResult.error,
        )
      }

      const permMap = new Map<string, Permission>()
      for (const perm of permsResult.data) {
        permMap.set(perm.id, perm)
      }

      for (const rel of relationsResult.data) {
        const perm = permMap.get(rel.permission_id)
        if (perm) {
          result.get(rel.role_id)!.push(perm)
        }
      }

      return core.ok(result)
    },
  })
}

// ─── 用户-角色关联存储实现 ───

const USER_ROLE_TABLE = 'hai_iam_user_roles'
const ROLE_TABLE = 'hai_iam_roles'
const USER_ROLE_SCHEMA = {
  user_id: { type: 'TEXT' as const, notNull: true },
  role_id: { type: 'TEXT' as const, notNull: true },
}

/**
 * 创建基于数据库的用户-角色关联存储
 *
 * 自动创建关联表和索引，提供分配/移除/查询角色能力。
 * 会话同步由上层（authz functions）通过 SessionOperations 完成。
 *
 * @param roleRepository - 角色存储（用于查询角色详情）
 * @returns 用户-角色关联存储接口实现（失败返回 IamError）
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function currentRoles(roleRepository: RoleRepository) {
 *   const repository = await createDbUserRoleRepository(roleRepository)
 *   if (!repository.success)
 *     return repository
 *   const roles = await repository.data.getRoles('user-1')
 *   if (!roles.success)
 *     return roles
 *   return roles.data.map(role => role.code)
 * }
 * ```
 */
export async function createDbUserRoleRepository(
  roleRepository: RoleRepository,
): Promise<HaiResult<UserRoleRepository>> {
  /**
   * 确保关联表和索引已创建
   *
   * 创建 `hai_iam_user_roles` 表及唯一约束索引。
   */
  const initResult = await reldb.prepareSchema('hai:iam:user-roles:schema', async ({ ddl }) => {
    const result = await ddl.createTable(USER_ROLE_TABLE, USER_ROLE_SCHEMA, true)
    if (!result.success) {
      return core.err(
        HaiIamError.REPOSITORY_ERROR,
        iamM('iam_createUserRoleTableFailed', {
          params: { message: result.error.message },
        }),
        result.error,
      )
    }

    const indexResults = await Promise.all([
      ddl.createIndex(USER_ROLE_TABLE, 'idx_user_role_user_role', {
        columns: ['user_id', 'role_id'],
        unique: true,
      }),
      ddl.createIndex(USER_ROLE_TABLE, 'idx_user_role_user', {
        columns: ['user_id'],
      }),
    ])
    for (const indexResult of indexResults) {
      if (!indexResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_createUserRoleIndexFailed', {
            params: { message: indexResult.error.message },
          }),
          indexResult.error,
        )
      }
    }

    return core.ok(undefined)
  })
  if (!initResult.success) {
    return core.err(
      HaiIamError.REPOSITORY_ERROR,
      initResult.error.message,
      initResult.error,
    )
  }

  /**
   * 查询用户的所有角色 ID
   *
   * @param userId - 用户 ID
   * @param tx - 可选事务句柄
   * @returns 角色 ID 数组
   */
  async function getRoleIdsInternal(userId: string, tx?: DmlWithTxOperations): Promise<HaiResult<string[]>> {
    const runner = tx ?? reldb.sql
    const result = await runner.query<{ role_id: string }>(
      `SELECT role_id FROM ${USER_ROLE_TABLE} WHERE user_id = ?`,
      [userId],
    )

    if (!result.success) {
      return core.err(
        HaiIamError.REPOSITORY_ERROR,
        iamM('iam_queryRoleFailed', {
          params: { message: result.error.message },
        }),
        result.error,
      )
    }

    return core.ok(result.data.map(r => r.role_id))
  }

  return core.ok({
    async assign(userId: string, roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const onDuplicate = reldb.config?.type === 'mysql'
        ? 'ON DUPLICATE KEY UPDATE role_id = role_id'
        : 'ON CONFLICT DO NOTHING'
      const result = await runner.execute(
        `INSERT INTO ${USER_ROLE_TABLE} (user_id, role_id) VALUES (?, ?) ${onDuplicate}`,
        [userId, roleId],
      )

      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_assignRoleFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }

      return core.ok(undefined)
    },

    async remove(userId: string, roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<void>> {
      const runner = tx ?? reldb.sql
      const result = await runner.execute(
        `DELETE FROM ${USER_ROLE_TABLE} WHERE user_id = ? AND role_id = ?`,
        [userId, roleId],
      )

      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_removeRoleFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }

      return core.ok(undefined)
    },

    async getRoleIds(userId: string, tx?: DmlWithTxOperations): Promise<HaiResult<string[]>> {
      return getRoleIdsInternal(userId, tx)
    },

    async getRoleSummaries(userId) {
      return reldb.sql.query<Pick<Role, 'id' | 'code'>>(
        `SELECT r.id, r.code FROM ${USER_ROLE_TABLE} ur JOIN ${ROLE_TABLE} r ON r.id = ur.role_id WHERE ur.user_id = ?`,
        [userId],
      )
    },

    async getAuthorizationForUsers(userIds) {
      if (userIds.length === 0)
        return core.ok(new Map())
      const byUser = new Map(userIds.map(userId => [
        userId,
        {
          roles: new Set<string>(),
          permissions: new Set<string>(),
        },
      ]))
      const placeholders = userIds.map(() => '?').join(', ')
      const result = await reldb.sql.query<{ user_id: string, role_code: string, permission_code: string | null }>(
        `SELECT ur.user_id, r.code AS role_code, p.code AS permission_code
         FROM ${USER_ROLE_TABLE} ur
         JOIN ${ROLE_TABLE} r ON r.id = ur.role_id
         LEFT JOIN ${ROLE_PERMISSION_TABLE} rp ON rp.role_id = r.id
         LEFT JOIN ${PERMISSION_TABLE} p ON p.id = rp.permission_id
         WHERE ur.user_id IN (${placeholders})`,
        userIds,
      )
      if (!result.success)
        return result
      for (const row of result.data) {
        const authorization = byUser.get(row.user_id)
        if (!authorization)
          continue
        authorization.roles.add(row.role_code)
        if (row.permission_code !== null)
          authorization.permissions.add(row.permission_code)
      }
      return core.ok(new Map(Array.from(byUser, ([userId, authorization]) => [
        userId,
        {
          roles: [...authorization.roles],
          permissions: [...authorization.permissions],
        },
      ])))
    },

    async getRoles(userId: string, tx?: DmlWithTxOperations): Promise<HaiResult<Role[]>> {
      const idsResult = await getRoleIdsInternal(userId, tx)
      if (!idsResult.success)
        return idsResult

      if (idsResult.data.length === 0) {
        return core.ok([])
      }
      const placeholders = idsResult.data.map(() => '?').join(', ')
      const roleResult = await roleRepository.findAll({
        where: `id IN (${placeholders})`,
        params: idsResult.data,
      }, tx)
      if (!roleResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryRoleFailed', {
            params: { message: roleResult.error.message },
          }),
          roleResult.error,
        )
      }

      return core.ok(roleResult.data)
    },

    async removeByRoleId(roleId: string, tx?: DmlWithTxOperations): Promise<HaiResult<string[]>> {
      const runner = tx ?? reldb.sql

      // 查出受影响的用户 ID
      const usersResult = await runner.query<{ user_id: string }>(
        `SELECT user_id FROM ${USER_ROLE_TABLE} WHERE role_id = ?`,
        [roleId],
      )
      if (!usersResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryRoleFailed', {
            params: { message: usersResult.error.message },
          }),
          usersResult.error,
        )
      }

      // 删除关联行
      const deleteResult = await runner.execute(
        `DELETE FROM ${USER_ROLE_TABLE} WHERE role_id = ?`,
        [roleId],
      )
      if (!deleteResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_removeRoleFailed', {
            params: { message: deleteResult.error.message },
          }),
          deleteResult.error,
        )
      }

      return core.ok(usersResult.data.map(r => r.user_id))
    },

    async getUserIdsByRoleIds(roleIds) {
      if (roleIds.length === 0)
        return core.ok([])
      const placeholders = roleIds.map(() => '?').join(', ')
      const result = await reldb.sql.query<{ user_id: string }>(
        `SELECT DISTINCT user_id FROM ${USER_ROLE_TABLE} WHERE role_id IN (${placeholders})`,
        roleIds,
      )
      if (!result.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryRoleFailed', {
            params: { message: result.error.message },
          }),
          result.error,
        )
      }
      return core.ok(result.data.map(r => r.user_id))
    },

    async getUserCounts(roleIds: string[]): Promise<HaiResult<Map<string, number>>> {
      const ids = [
        ...new Set(roleIds),
      ]
      const counts = new Map(ids.map(id => [id, 0]))
      if (ids.length === 0)
        return core.ok(counts)
      const result = await reldb.sql.query<{ role_id: string, user_count: number | string }>(
        `SELECT role_id, COUNT(DISTINCT user_id) AS user_count FROM ${USER_ROLE_TABLE} WHERE role_id IN (${ids.map(() => '?').join(', ')}) GROUP BY role_id`,
        ids,
      )
      if (!result.success) {
        return core.err(HaiIamError.REPOSITORY_ERROR, iamM('iam_queryRoleFailed', {
          params: { message: result.error.message },
        }), result.error)
      }
      for (const row of result.data)
        counts.set(row.role_id, Number(row.user_count))
      return core.ok(counts)
    },

    async getRolesForUsers(userIds: string[]): Promise<HaiResult<Map<string, Role[]>>> {
      const result = new Map<string, Role[]>()
      // 空列表直接返回空 Map
      if (userIds.length === 0) {
        return core.ok(result)
      }

      // 批量查询所有用户的角色关联
      const placeholders = userIds.map(() => '?').join(', ')
      const relationsResult = await reldb.sql.query<{ user_id: string, role_id: string }>(
        `SELECT user_id, role_id FROM ${USER_ROLE_TABLE} WHERE user_id IN (${placeholders})`,
        userIds,
      )
      if (!relationsResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryRoleFailed', {
            params: { message: relationsResult.error.message },
          }),
          relationsResult.error,
        )
      }

      // 初始化所有 userId → 空数组
      for (const uid of userIds) {
        result.set(uid, [])
      }

      if (relationsResult.data.length === 0) {
        return core.ok(result)
      }

      // 收集去重的 roleId，批量查询角色详情
      const uniqueRoleIds = [
        ...new Set(relationsResult.data.map(r => r.role_id)),
      ]
      const rolePlaceholders = uniqueRoleIds.map(() => '?').join(', ')
      const rolesResult = await roleRepository.findAll({
        where: `id IN (${rolePlaceholders})`,
        params: uniqueRoleIds,
      })
      if (!rolesResult.success) {
        return core.err(
          HaiIamError.REPOSITORY_ERROR,
          iamM('iam_queryRoleFailed', {
            params: { message: rolesResult.error.message },
          }),
          rolesResult.error,
        )
      }

      // roleId → Role 索引
      const roleMap = new Map<string, Role>()
      for (const role of rolesResult.data) {
        roleMap.set(role.id, role)
      }

      // 按 userId 分组填充
      for (const rel of relationsResult.data) {
        const role = roleMap.get(rel.role_id)
        if (role) {
          result.get(rel.user_id)!.push(role)
        }
      }

      return core.ok(result)
    },
  })
}
