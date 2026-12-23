import type { z } from 'zod'
import type { CredentialFunctions, CredentialKeyUsage, CredentialMetadata } from './credential-types.js'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { ListCredentialsSchema } from './credential-config.js'
import { credentialM } from './credential-i18n.js'
import { HaiCredentialError } from './credential-types.js'

/**
 * 建表并准备按密钥编号查找引用的索引。主记录和版本分别记录操作者，只有版本表保存密文。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const ready = await prepareCredentialSchema()
 * if (!ready.success) void ready.error.code
 * ```
 */
export async function prepareCredentialSchema() {
  return reldb.prepareSchema('hai:credential:schema', async ({ ddl }) => {
    const auditColumns = `created_at BIGINT NOT NULL, created_by VARCHAR(255),
      updated_at BIGINT NOT NULL, updated_by VARCHAR(255)`
    const meta = await ddl.raw(`CREATE TABLE IF NOT EXISTS hai_credentials (
      id VARCHAR(96) PRIMARY KEY, name VARCHAR(120) NOT NULL,
      service VARCHAR(96) NOT NULL, target TEXT NOT NULL, purpose VARCHAR(96) NOT NULL,
      kind VARCHAR(32) NOT NULL, enabled INTEGER NOT NULL, authorized INTEGER NOT NULL,
      ${auditColumns}
    )`)
    if (!meta.success)
      return meta
    const payloadType = reldb.config?.type === 'mysql'
      ? 'MEDIUMTEXT'
      : 'TEXT'
    const versions = await ddl.raw(`CREATE TABLE IF NOT EXISTS hai_credential_versions (
      credential_id VARCHAR(96) NOT NULL, version INTEGER NOT NULL,
      key_id VARCHAR(96) NOT NULL, payload ${payloadType} NOT NULL,
      valid_from BIGINT NOT NULL, expires_at BIGINT, revoked_at BIGINT,
      ${auditColumns},
      PRIMARY KEY (credential_id, version),
      FOREIGN KEY (credential_id) REFERENCES hai_credentials(id) ON DELETE CASCADE
    )`)
    if (!versions.success)
      return versions
    // 按旧密钥定位下一批，已处理的行离开该索引范围，重试无需保存页码。
    return ddl.createIndex('hai_credential_versions', 'hai_credential_versions_key_idx', {
      columns: ['key_id', 'credential_id', 'version'],
    })
  })
}

/** 只在存储边界转换 BIGINT，避免把驱动返回的字符串或数据库列名传给调用方。 */
function auditFields(row: {
  created_at: number | string
  created_by: string | null
  updated_at: number | string
  updated_by: string | null
}) {
  return {
    createdAt: Number(row.created_at),
    createdBy: row.created_by,
    updatedAt: Number(row.updated_at),
    updatedBy: row.updated_by,
  }
}

/** 所有动态值走绑定参数。关联方命中的 ID 只扩展关键字匹配，不能绕过其余过滤条件。 */
function pageQuery(query: z.output<typeof ListCredentialsSchema>) {
  const { page, pageSize, keyword, keywordIds, status } = query
  const where: string[] = []
  const params: (string | number)[] = []
  let join = ''
  if (status) {
    // 与 use 选择同一个版本，先找已到生效时间的最高版本。失效后不能命中更旧的版本。
    const now = Date.now()
    join = `LEFT JOIN hai_credential_versions v ON v.credential_id=c.id
      AND v.version=(SELECT MAX(s.version) FROM hai_credential_versions s
                     WHERE s.credential_id=c.id AND s.valid_from<=?)`
    params.push(now)
    where.push({
      pending: 'v.version IS NULL',
      revoked: 'v.revoked_at IS NOT NULL',
      expired: 'v.revoked_at IS NULL AND v.expires_at<=?',
      active: 'v.version IS NOT NULL AND v.revoked_at IS NULL AND (v.expires_at IS NULL OR v.expires_at>?)',
    }[status])
    if (status === 'active' || status === 'expired')
      params.push(now)
  }
  for (const key of [
    'id',
    'service',
    'purpose',
    'target',
    'type',
  ] as const) {
    const value = query[key]
    if (value === undefined)
      continue
    const column = key === 'type'
      ? 'kind'
      : key
    // MySQL 常用排序规则忽略大小写，目标路径和用途检查仍须与 use 的精确匹配一致。
    where.push(reldb.config?.type === 'mysql'
      ? `c.${column}=CAST(? AS BINARY)`
      : `c.${column}=?`)
    params.push(value)
  }
  for (const key of ['enabled', 'authorized'] as const) {
    if (query[key] !== undefined) {
      where.push(`c.${key}=?`)
      params.push(Number(query[key]))
    }
  }
  if (keyword) {
    const pattern = `%${keyword.toLowerCase().replace(/[!%_]/g, '!$&')}%`
    const matches = [
      'id',
      'name',
      'service',
      'kind',
      'target',
      'purpose',
    ].map((column) => {
      params.push(pattern)
      return `LOWER(c.${column}) LIKE ? ESCAPE '!'`
    })
    if (keywordIds?.length) {
      matches.push(`c.id IN (${keywordIds.map(() => '?').join(',')})`)
      params.push(...keywordIds)
    }
    where.push(`(${matches.join(' OR ')})`)
  }
  const filter = where.length
    ? `WHERE ${where.join(' AND ')}`
    : ''
  return {
    sql: `SELECT c.id,c.name,c.service,c.target,c.purpose,c.kind,c.enabled,c.authorized,
                 c.created_at,c.created_by,c.updated_at,c.updated_by
          FROM hai_credentials c ${join} ${filter} ORDER BY c.id`,
    params,
    pagination: { page, pageSize },
  }
}

/**
 * 分页单位是凭证。先分页查主表，再批量读取当页的版本，两个查询都不读取 payload。
 * @example 模块内部上下文
 * ```ts
 * const page = await listCredentials({ service: 'ldap' })
 * if (page.success) void page.data.total
 * ```
 */
export const listCredentials: CredentialFunctions['list'] = async (options = {}) => {
  const parsed = ListCredentialsSchema.safeParse(options)
  if (!parsed.success)
    return core.err(HaiCredentialError.INVALID_INPUT, credentialM('credential_invalid'))
  const page = await reldb.sql.queryPage<Parameters<typeof auditFields>[0] & {
    id: string
    name: string
    service: string
    target: string
    purpose: string
    kind: CredentialMetadata['type']
    enabled: number
    authorized: number
  }>(pageQuery(parsed.data))
  if (!page.success)
    return page
  const items = new Map<string, CredentialMetadata>()
  for (const row of page.data.items) {
    items.set(row.id, {
      id: row.id,
      name: row.name,
      service: row.service,
      target: row.target,
      purpose: row.purpose,
      type: row.kind,
      enabled: Boolean(row.enabled),
      authorized: Boolean(row.authorized),
      ...auditFields(row),
      versions: [],
    })
  }
  if (items.size) {
    const ids = Array.from(items.keys())
    const versions = await reldb.sql.query<Parameters<typeof auditFields>[0] & {
      credential_id: string
      version: number
      key_id: string
      valid_from: number | string
      expires_at: number | string | null
      revoked_at: number | string | null
    }>(`SELECT credential_id,version,key_id,valid_from,expires_at,revoked_at,
               created_at,created_by,updated_at,updated_by
        FROM hai_credential_versions WHERE credential_id IN (${ids.map(() => '?').join(',')})
        ORDER BY version DESC`, ids)
    if (!versions.success)
      return versions
    for (const row of versions.data) {
      items.get(row.credential_id)?.versions.push({
        version: row.version,
        keyId: row.key_id,
        ...auditFields(row),
        validFrom: Number(row.valid_from),
        expiresAt: row.expires_at === null
          ? null
          : Number(row.expires_at),
        revokedAt: row.revoked_at === null
          ? null
          : Number(row.revoked_at),
      })
    }
  }
  return core.ok({
    ...page.data,
    items: Array.from(items.values()),
  })
}

/**
 * 按密钥编号一次聚合，合并配置中的零引用项。仅传入已加载的编号，避免查询层接触密钥。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const usage = await keyUsage('v2', ['v1', 'v2'])
 * if (usage.success) void usage.data[0]?.versionCount
 * ```
 */
export async function keyUsage(activeKeyId: string, configuredIds: string[]): ReturnType<CredentialFunctions['keyUsage']> {
  const counts = await reldb.sql.query<{
    key_id: string
    credentials: number | string
    versions: number | string
  }>(`SELECT key_id, COUNT(DISTINCT credential_id) AS credentials, COUNT(*) AS versions
      FROM hai_credential_versions GROUP BY key_id`)
  if (!counts.success)
    return counts
  const configured = new Set(configuredIds)
  const references = new Map(counts.data.map(row => [row.key_id, row]))
  const usage: CredentialKeyUsage[] = []
  const otherIds = new Set([
    ...configured,
    ...references.keys(),
  ])
  otherIds.delete(activeKeyId)
  for (const keyId of [
    activeKeyId,
    ...Array.from(otherIds).sort(),
  ]) {
    const row = references.get(keyId)
    const credentialCount = Number(row?.credentials ?? 0)
    const versionCount = Number(row?.versions ?? 0)
    if (!Number.isSafeInteger(credentialCount) || !Number.isSafeInteger(versionCount))
      return core.err(HaiCredentialError.OPERATION_FAILED, credentialM('credential_failed'))
    usage.push({
      keyId,
      active: keyId === activeKeyId,
      configured: configured.has(keyId),
      credentialCount,
      versionCount,
    })
  }
  return core.ok(usage)
}
