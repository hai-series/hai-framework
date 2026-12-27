/**
 * 管理操作与首次引导的持久化边界。普通请求不争用管理行。
 * @module iam-user-administration
 */
import type { HaiResult } from '@h-ai/core'
import type { DmlWithTxOperations } from '@h-ai/reldb'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'

const TABLE = 'hai_iam_admin_state'
const authority = new AsyncLocalStorage<{ actor: string, permission: string, generation: string, active: boolean, confirmLease?: () => Promise<boolean> }>()

function conflict() {
  return core.err(HaiIamError.CONFLICT, iamM('iam_securityStateFailed'))
}

function lock() {
  return reldb.config?.type === 'sqlite'
    ? ''
    : ' FOR UPDATE'
}

/**
 * 引导标记与写入代次共用一行，永不随管理员删除重置。
 * @example 模块内部上下文
 * ```ts
 * async function example() {
 *   return prepareAdminState()
 * }
 * ```
 */
export async function prepareAdminState() {
  const schema = await reldb.prepareSchema('hai:iam:admin-state:schema', async ({ ddl, sql }) => {
    const result = await ddl.createTable(TABLE, {
      id: { type: 'INTEGER', primaryKey: true },
      generation: { type: 'TEXT', notNull: true },
      initial_user_id: { type: 'TEXT' },
    }, true)
    if (!result.success)
      return result
    const suffix = reldb.config?.type === 'mysql'
      ? 'ON DUPLICATE KEY UPDATE id = id'
      : 'ON CONFLICT (id) DO NOTHING'
    const inserted = await sql.execute(`INSERT INTO ${TABLE} (id, generation) VALUES (1, ?) ${suffix}`, [
      randomUUID(),
    ])
    return inserted.success
      ? core.ok(undefined)
      : inserted
  })
  return schema
}

/**
 * 首次引导与用户创建在同一个事务判空、登记。
 * @example 模块内部上下文
 * ```ts
 * async function example(tx: DmlWithTxOperations) {
 *   return reserveBootstrap(tx)
 * }
 * ```
 */
export async function reserveBootstrap(tx: DmlWithTxOperations) {
  const marker = await tx.get<{ initial_user_id: string | null }>(`SELECT initial_user_id FROM ${TABLE} WHERE id = 1${lock()}`)
  if (!marker.success)
    return marker
  if (!marker.data || marker.data.initial_user_id)
    return conflict()
  const first = await tx.get('SELECT id FROM hai_iam_users LIMIT 1')
  return first.success && !first.data
    ? core.ok(undefined)
    : conflict()
}

/**
 * 在用户创建事务内记录引导身份。
 * @example 模块内部上下文
 * ```ts
 * async function example(tx: DmlWithTxOperations, userId: string) {
 *   return recordBootstrap(tx, userId)
 * }
 * ```
 */
export async function recordBootstrap(tx: DmlWithTxOperations, id: string) {
  const result = await tx.execute(`UPDATE ${TABLE} SET initial_user_id = ? WHERE id = 1 AND initial_user_id IS NULL`, [id])
  return result.success && result.data.changes === 1
    ? core.ok(undefined)
    : conflict()
}

/**
 * 仅承认同一引导记录，不因同名账户存在而改密或授予权限。
 * @example 模块内部上下文
 * ```ts
 * async function example() {
 *   return bootstrapComplete()
 * }
 * ```
 */
export async function bootstrapComplete() {
  const result = await reldb.sql.get(`SELECT u.id FROM ${TABLE} s
    JOIN hai_iam_users u ON u.id = s.initial_user_id
    JOIN hai_iam_user_roles ur ON ur.user_id = u.id
    JOIN hai_iam_roles r ON r.id = ur.role_id
    WHERE s.id = 1 AND u.username = ? AND u.account_status = ? AND r.code = ?`, ['admin', 'active', 'admin'])
  return result.success && !!result.data
}

/**
 * 事务内锁住代次与授权行，变更前及提交前均要求操作者仍是有效管理员。
 * @example 模块内部上下文
 * ```ts
 * async function example(tx: DmlWithTxOperations) {
 *   return checkAdminAuthority(tx)
 * }
 * ```
 */
export async function checkAdminAuthority(tx: DmlWithTxOperations): Promise<HaiResult<void>> {
  const scope = authority.getStore()
  if (!scope)
    return core.ok(undefined)
  if (!scope.active)
    return conflict()
  if (scope.confirmLease) {
    // 共享锁仅为附加条件。限时核验，异常或失租均回滚，数据库代次仍是最终保护。
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const owned = await Promise.race([
        scope.confirmLease(),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(resolve, 1000, false)
        }),
      ])
      if (!owned)
        return conflict()
    }
    catch {
      return conflict()
    }
    finally {
      clearTimeout(timer)
    }
  }
  const marker = await tx.get(`SELECT id FROM ${TABLE} WHERE id = 1 AND generation = ?${lock()}`, [scope.generation])
  if (!marker.success || !marker.data)
    return conflict()
  const now = reldb.config?.type === 'sqlite'
    ? 'CAST((julianday(\'now\') - 2440587.5) * 86400000 AS INTEGER)'
    : reldb.config?.type === 'postgresql'
      ? 'clock_timestamp() AT TIME ZONE \'UTC\''
      : 'UTC_TIMESTAMP(3)'
  const grant = await tx.get(`SELECT u.id FROM hai_iam_users u
    JOIN hai_iam_user_roles ur ON u.id = ur.user_id
    JOIN hai_iam_roles r ON ur.role_id = r.id
    JOIN hai_iam_role_permissions rp ON rp.role_id = r.id
    JOIN hai_iam_permissions p ON p.id = rp.permission_id
    WHERE u.id = ? AND u.account_status = ? AND r.code = ? AND p.code = ?
    AND (u.account_type <> 'temporary' OR u.account_expires_at > ${now})${lock()}`, [
    scope.actor,
    'active',
    'admin',
    scope.permission,
  ])
  if (!grant.success)
    return grant
  return grant.data
    ? core.ok(undefined)
    : core.err(HaiIamError.PERMISSION_DENIED, iamM('iam_securityStateFailed'))
}

/**
 * 先登记新代次。业务回调在登记事务外运行，旧代次即使稍后恢复也不能提交。
 * @example 模块内部上下文
 * ```ts
 * async function example(actor: string, change: () => Promise<HaiResult<void>>) {
 *   return runAdminMutation(actor, 'app.users.manage', change)
 * }
 * ```
 */
export async function runAdminMutation<T>(actor: string, permission: string, work: () => Promise<HaiResult<T>>, confirmLease?: () => Promise<boolean>): Promise<HaiResult<T>> {
  const scope = {
    actor,
    permission,
    generation: randomUUID(),
    confirmLease,
    active: true,
  }
  return authority.run(scope, async () => {
    try {
      const claimed = await reldb.tx.wrapResult(async (tx) => {
        const result = await tx.execute(`UPDATE ${TABLE} SET generation = ? WHERE id = 1`, [scope.generation])
        if (!result.success || result.data.changes !== 1)
          return conflict()
        return checkAdminAuthority(tx)
      })
      if (!claimed.success)
        return claimed
      return await work()
    }
    finally {
      scope.active = false
    }
  })
}
