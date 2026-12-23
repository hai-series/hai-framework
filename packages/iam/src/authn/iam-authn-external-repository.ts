import type { DmlOperations } from '@h-ai/reldb'
import type { IamConfig } from '../iam-config.js'
import type { ProviderOperations } from './iam-authn-types.js'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { z } from 'zod'
import { ExternalProviderSchema } from '../iam-config.js'
import { iamM } from '../iam-i18n.js'
import { HaiIamError } from '../iam-types.js'

/**
 * 可空公共列表示未覆盖同名文件字段。BIGINT 在不同驱动中可能返回字符串。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function enabledOverride(row: ProviderRow) {
 *   return row.enabled === null ? undefined : row.enabled === 1
 * }
 * ```
 */
interface ProviderRow {
  id: string
  kind: string | null
  label: string | null
  enabled: number | null
  credential_ref: string | null
  settings: string
  created_at: number | string
  created_by: string | null
  updated_at: number | string
  updated_by: string | null
}

const table = 'hai_iam_external_identities'
export { table as EXTERNAL_IDENTITY_TABLE }
const providers = 'hai_iam_auth_providers'
const idSchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,95}$/u)
const invalid = () => core.err(HaiIamError.INVALID_ARGUMENT, iamM('iam_externalConfigInvalid'))
const failure = () => core.err(HaiIamError.REPOSITORY_ERROR, iamM('iam_externalRepositoryFailed'))

/**
 * 与用户表一起准备外部身份和覆盖配置，主体标识区分大小写。
 * @example 模块内部上下文
 * ```ts
 * const prepared = await prepareExternalIdentities()
 * if (!prepared.success)
 *   throw new Error(prepared.error.message)
 * ```
 */
export function prepareExternalIdentities() {
  return reldb.prepareSchema('hai:iam:external-identities:schema', async ({ ddl }) => {
    const mysql = reldb.config?.type === 'mysql'
    const auditColumns = `created_at BIGINT NOT NULL, created_by VARCHAR(255),
      updated_at BIGINT NOT NULL, updated_by VARCHAR(255)`
    const config = await ddl.raw(`CREATE TABLE IF NOT EXISTS ${providers} (
      id VARCHAR(96) PRIMARY KEY, kind VARCHAR(12), label VARCHAR(80),
      enabled INTEGER, credential_ref VARCHAR(96), settings TEXT NOT NULL,
      ${auditColumns}
    )`)
    if (!config.success)
      return config
    const ready = await ddl.raw(`CREATE TABLE IF NOT EXISTS ${table} (
      provider_id VARCHAR(96) NOT NULL, kind VARCHAR(12) NOT NULL, issuer VARCHAR(96) NOT NULL,
      subject ${mysql ? 'VARBINARY(1024)' : 'VARCHAR(255)'} NOT NULL, user_id VARCHAR(255) NOT NULL,
      ${auditColumns},
      UNIQUE(provider_id, issuer, subject), UNIQUE(provider_id, user_id),
      FOREIGN KEY (user_id) REFERENCES hai_iam_users(id) ON DELETE CASCADE
    )${mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : ''}`)
    return ready.success
      ? core.ok(undefined)
      : ready
  })
}

/** 还原 save 的扁平参数。公共字段只认独立列，显式禁用不能被 JSON 或文件的值覆盖。 */
function readOverride(row: ProviderRow): Record<string, unknown> | undefined {
  let fields: unknown
  try {
    fields = JSON.parse(row.settings)
  }
  catch {
    return
  }
  if (!fields || typeof fields !== 'object' || Array.isArray(fields))
    return
  if ([
    'kind',
    'label',
    'enabled',
    'credentialRef',
  ].some(key => Object.hasOwn(fields, key))) {
    return
  }
  const override: Record<string, unknown> = { ...fields }
  if (row.kind !== null)
    override.kind = row.kind
  if (row.label !== null)
    override.label = row.label
  if (row.enabled !== null) {
    if (row.enabled !== 0 && row.enabled !== 1)
      return
    override.enabled = row.enabled === 1
  }
  if (row.credential_ref !== null)
    override.credentialRef = row.credential_ref
  return override
}

/**
 * 每次读取合并当前数据库覆盖，删除覆盖后重新使用文件设置。
 * @example 模块内部上下文
 * ```ts
 * async function configuredIds(config: IamConfig) {
 *   const rows = await createProviderOperations(config).list()
 *   return rows.success ? rows.data.map(row => row.id) : rows
 * }
 * ```
 */
export function createProviderOperations(config: IamConfig): ProviderOperations {
  /** 先合并再严格验证。数据库不能把文件内的同一 ID 改成另一协议或混入明文凭证。 */
  function parse(id: string, settings: unknown) {
    const base = Object.hasOwn(config.externalProviders, id)
      ? config.externalProviders[id]
      : undefined
    if (!idSchema.safeParse(id).success || !settings || typeof settings !== 'object' || Array.isArray(settings))
      return
    const result = ExternalProviderSchema.safeParse({
      ...base,
      ...settings,
    })
    if (!result.success || (base && result.data.kind !== base.kind))
      return
    return result.data
  }
  return {
    async list() {
      // 不缓存数据库结果，使其他进程的更新也在下次读取时可见。查询失败时不能恢复已禁用的配置。
      const rows = await reldb.sql.query<ProviderRow>(
        `SELECT id, kind, label, enabled, credential_ref, settings, created_at, created_by, updated_at, updated_by
         FROM ${providers} ORDER BY id`,
      )
      if (!rows.success)
        return failure()
      const entries = new Map(rows.data.map(row => [row.id, row]))
      // 文件热更新以整个对象替换，读取数据库后再取文件快照，合并过程没有异步间隔。
      const files = config.externalProviders
      const result = []
      for (const id of new Set([
        ...Object.keys(files),
        ...entries.keys(),
      ])) {
        const row = entries.get(id)
        const override = row && readOverride(row)
        if (row && !override)
          return invalid()
        const provider = parse(id, override ?? {})
        // 文件删除后，局部覆盖失去基础设置；保持关闭并允许其他提供方继续工作。
        // 独立创建的数据库配置仍须完整、合法。
        if (!provider && !Object.hasOwn(files, id) && override && !Object.hasOwn(override, 'kind'))
          continue
        if (!provider)
          return invalid()
        result.push({
          id,
          provider,
          override,
          fromFile: Object.hasOwn(files, id),
          createdAt: row
            ? Number(row.created_at)
            : null,
          createdBy: row?.created_by ?? null,
          updatedAt: row
            ? Number(row.updated_at)
            : null,
          updatedBy: row?.updated_by ?? null,
        })
      }
      return core.ok(result)
    },
    async save(id, settings) {
      const provider = parse(id, settings)
      if (!provider || JSON.stringify(settings).length > 12000)
        return invalid()
      // 只写调用方提供的字段。若把合并后的配置写回，之后文件更新将无法生效。
      const { kind, label, enabled, credentialRef, ...protocol } = settings
      const inheritEnabled = enabled === undefined && Object.hasOwn(config.externalProviders, id)
      const at = Date.now()
      const by = core.context.get().userId ?? null
      // 一次写入替换整份覆盖。冲突时只更新可变列，保留最初创建信息。
      const columns = [
        'kind',
        'label',
        'enabled',
        'credential_ref',
        'settings',
        'updated_at',
        'updated_by',
      ]
      const upsert = reldb.config?.type === 'mysql'
        ? `ON DUPLICATE KEY UPDATE ${columns.map(key => `${key}=VALUES(${key})`).join(', ')}`
        : `ON CONFLICT(id) DO UPDATE SET ${columns.map(key => `${key}=excluded.${key}`).join(', ')}`
      const result = await reldb.sql.execute(
        `INSERT INTO ${providers} (id, kind, label, enabled, credential_ref, settings, created_at, created_by, updated_at, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ${upsert}`,
        [
          id,
          kind === undefined
            ? null
            : provider.kind,
          label === undefined
            ? null
            : provider.label,
          inheritEnabled
            ? null
            : Number(provider.enabled),
          credentialRef === undefined
            ? null
            : provider.credentialRef,
          JSON.stringify(protocol),
          at,
          by,
          at,
          by,
        ],
      )
      return result.success
        ? core.ok(undefined)
        : failure()
    },
    async remove(id) {
      if (!idSchema.safeParse(id).success)
        return invalid()
      const result = await reldb.sql.execute(`DELETE FROM ${providers} WHERE id=?`, [id])
      return result.success
        ? core.ok(undefined)
        : failure()
    },
  }
}

/**
 * 只按已认证的不可变身份查询。
 * @example 模块内部上下文
 * ```ts
 * async function lookup(issuer: string, subject: string) {
 *   const result = await linkedUserId('staff', issuer, subject)
 *   return result.success ? result.data : result // null 表示尚无绑定
 * }
 * ```
 */
export async function linkedUserId(id: string, issuer: string, subject: string) {
  const result = await reldb.sql.get<{ user_id: string }>(`SELECT user_id FROM ${table} WHERE provider_id=? AND issuer=? AND subject=?`, [id, issuer, subject])
  return result.success
    ? core.ok(result.data?.user_id ?? null)
    : failure()
}

/**
 * 在调用方事务内写入唯一身份。
 * @example 模块内部上下文
 * ```ts
 * function link(tx: DmlOperations, issuer: string, subject: string, userId: string) {
 *   // 使用创建用户的同一个事务，写入失败时由调用方回滚。
 *   return insertIdentity(tx, 'staff', 'ldap', issuer, subject, userId)
 * }
 * ```
 */
export function insertIdentity(tx: DmlOperations, providerId: string, kind: string, issuer: string, subject: string, userId: string) {
  // 首登和同名绑定时尚未签发会话，直接记录事务已确认的本地用户。
  const at = Date.now()
  return tx.execute(
    `INSERT INTO ${table} (provider_id, kind, issuer, subject, user_id, created_at, created_by, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      providerId,
      kind,
      issuer,
      subject,
      userId,
      at,
      userId,
      at,
      userId,
    ],
  )
}
