import type { HaiResult } from '@h-ai/core'
import type { DmlOperations, DmlWithTxOperations } from '@h-ai/reldb'
import type { z } from 'zod'
import type { CredentialConfigSchema } from './credential-config.js'
import type { CredentialFunctions, CredentialMetadata, CredentialReencryptionResult, CredentialScope } from './credential-types.js'
import { Buffer } from 'node:buffer'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { CreateCredentialSchema, CredentialValueSchema, ReencryptCredentialsSchema, RotateCredentialSchema } from './credential-config.js'
import { credentialM } from './credential-i18n.js'
import { keyUsage, listCredentials } from './credential-repository.js'
import { HaiCredentialError } from './credential-types.js'

/**
 * 校验通过的密钥环，仅保留在当前服务端运行期。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function writeKeyId(ring: KeyRing) { return ring.activeKeyId }
 * ```
 */
export type KeyRing = z.infer<typeof CredentialConfigSchema>

/**
 * 新建和轮换共用的版本数据，时间单位为 Unix 毫秒。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function startTime(input: VersionInput) { return input.validFrom ?? Date.now() }
 * ```
 */
type VersionInput = z.infer<typeof RotateCredentialSchema>

/**
 * 版本查询行。不同数据库驱动返回的 BIGINT 可以是数字或字符串。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function startTime(row: Row) { return Number(row.valid_from) }
 * ```
 */
type Row = CredentialScope & {
  kind: CredentialMetadata['type']
  enabled: number
  authorized: number
  version: number
  key_id: string
  valid_from: string | number
  expires_at: string | number | null
  revoked_at: string | number | null
  payload: string
}

const invalid = () => core.err(HaiCredentialError.INVALID_INPUT, credentialM('credential_invalid'))
const unavailable = () => core.err(HaiCredentialError.UNAVAILABLE, credentialM('credential_unavailable'))

/**
 * 统一存储失败响应，不向调用方泄露数据库错误或回调参数。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const failure = failed()
 * if (!failure.success) void failure.error.code
 * ```
 */
export const failed = () => core.err(HaiCredentialError.OPERATION_FAILED, credentialM('credential_failed'))

/**
 * 初始化冲突、重复 ID 和预览失效统一使用领域冲突码。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * const result = conflict()
 * if (!result.success) void result.error.httpStatus
 * ```
 */
export const conflict = () => core.err(HaiCredentialError.CONFLICT, credentialM('credential_conflict'))

/** 操作者来自服务端可信上下文。计划任务没有用户时保留 NULL，不接受请求体指定。 */
function modification() {
  return {
    at: Date.now(),
    by: core.context.get().userId ?? null,
  }
}

// 将不可变用途和生效区间纳入认证，避免错用其他记录的密文。
function aad(scope: CredentialScope, version: number, keyId: string, start: number, end: number | null) {
  return Buffer.from(JSON.stringify([
    scope.id,
    scope.service,
    scope.target,
    scope.purpose,
    version,
    keyId,
    start,
    end,
  ]))
}

/** 新建、轮换和重加密使用同一格式。每次重新生成 IV，并将目标密钥编号纳入认证数据。 */
function seal(config: KeyRing, scope: CredentialScope, value: VersionInput['value'], version: number, start: number, end: number | null) {
  const keyId = config.activeKeyId
  // 载荷依次存放 12 字节 IV、16 字节认证标签和密文。
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(config.keys[keyId], 'base64'), iv)
  cipher.setAAD(aad(scope, version, keyId, start, end))
  const body = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ])
  return Buffer.concat([
    iv,
    cipher.getAuthTag(),
    body,
  ]).toString('base64')
}

/** 业务轮换只追加版本，既有版本的密钥编号和密文由 reencrypt 单独维护。 */
async function append(tx: DmlWithTxOperations, config: KeyRing, scope: CredentialScope, input: VersionInput, version: number, change: ReturnType<typeof modification>) {
  const start = input.validFrom ?? change.at
  const end = input.expiresAt ?? null
  if (end !== null && end <= Math.max(start, Date.now()))
    return invalid()
  const payload = seal(config, scope, input.value, version, start, end)
  const { at, by } = change
  const result = await tx.execute(
    `INSERT INTO hai_credential_versions
     (credential_id, version, key_id, payload, valid_from, expires_at, created_at, created_by, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      scope.id,
      version,
      config.activeKeyId,
      payload,
      start,
      end,
      at,
      by,
      at,
      by,
    ],
  )
  if (!result.success)
    return result
  // 首版和主记录同时创建。后续轮换在同一事务里更新主记录的最后操作信息。
  return version === 1
    ? core.ok(undefined)
    : touch(tx, [scope.id], change)
}

/** 候选、锁定和更新的 ID 均来自数据库，SQL 只拼接占位符。 */
function placeholders(ids: string[]) {
  return ids.map(() => '?').join(',')
}

/** 轮换、吊销和重加密在读取版本前取得写入权，行锁按主键顺序获取。 */
async function lockCredentials(tx: DmlWithTxOperations, ids: string[]) {
  const sqlite = reldb.config?.type === 'sqlite'
  if (sqlite) {
    // SQLite 的延迟事务先读再写时可能无法升级旧快照。零行更新在读前等待写锁，不触碰凭证。
    const reserved = await tx.execute('UPDATE hai_credentials SET updated_at=updated_at WHERE 0')
    if (!reserved.success)
      return reserved
  }
  const lock = sqlite ? '' : ' FOR UPDATE'
  return tx.query<CredentialScope & { kind: CredentialMetadata['type'] }>(
    `SELECT id,service,target,purpose,kind FROM hai_credentials WHERE id IN (${placeholders(ids)}) ORDER BY id${lock}`,
    ids,
  )
}

/** 调用方已锁定主记录，版本变更失败时一起回滚。 */
async function touch(tx: DmlWithTxOperations, ids: string[], change: ReturnType<typeof modification>) {
  const result = await tx.execute(`UPDATE hai_credentials SET updated_at=?, updated_by=? WHERE id IN (${placeholders(ids)})`, [
    change.at,
    change.by,
    ...ids,
  ])
  return result.success
    ? core.ok(undefined)
    : result
}

/** 按记录原始密钥编号解密。认证标签校验成功后再解析内容，并确认类型与元数据一致。 */
function open(row: Row, config: KeyRing) {
  if (!Object.hasOwn(config.keys, row.key_id))
    return unavailable()
  try {
    const bytes = Buffer.from(row.payload, 'base64')
    const cipher = createDecipheriv('aes-256-gcm', Buffer.from(config.keys[row.key_id], 'base64'), bytes.subarray(0, 12))
    cipher.setAAD(aad(row, row.version, row.key_id, Number(row.valid_from), row.expires_at === null
      ? null
      : Number(row.expires_at)))
    cipher.setAuthTag(bytes.subarray(12, 28))
    // 消费和重加密共用此校验路径。清理临时字节缓冲，禁止缓存或记录解析后的字段。
    const clear = Buffer.concat([
      cipher.update(bytes.subarray(28)),
      cipher.final(),
    ])
    try {
      const parsed = CredentialValueSchema.safeParse(JSON.parse(clear.toString('utf8')))
      return parsed.success && parsed.data.type === row.kind
        ? core.ok(parsed.data)
        : unavailable()
    }
    finally { clear.fill(0) }
  }
  catch { return unavailable() }
}

/** 共用原始作用域和版本数据。重加密不消费凭证，所以不按启用、授权或时效过滤。 */
const versionQuery = `SELECT c.id,c.service,c.target,c.purpose,c.kind,c.enabled,c.authorized,
  v.version,v.key_id,v.valid_from,v.expires_at,v.revoked_at,v.payload
  FROM hai_credential_versions v JOIN hai_credentials c ON c.id=v.credential_id`

/** 只按原编号统计版本引用。条件执行在持锁后、写入前统计，普通执行在写入后统计。 */
async function progress(sql: DmlOperations, fromKeyId: string, toKeyId: string, processed: number): Promise<HaiResult<CredentialReencryptionResult>> {
  const count = await sql.get<{ total: number | string }>(
    'SELECT COUNT(*) AS total FROM hai_credential_versions WHERE key_id=?',
    [fromKeyId],
  )
  if (!count.success)
    return count
  const remaining = Number(count.data?.total)
  if (!Number.isSafeInteger(remaining) || remaining < 0)
    return failed()
  return core.ok({
    fromKeyId,
    toKeyId,
    processed,
    remaining,
  })
}

/** 合并多行写入以减少数据库往返。版本号、业务状态、有效期及创建信息均不参与更新。 */
async function rewriteVersions(tx: DmlWithTxOperations, config: KeyRing, fromKeyId: string, rows: Row[]) {
  const change = modification()
  // 控制每条 SQL 携带的密文数量，分段仍共享同一个事务。原密钥编号用于提交时再次核对。
  const chunkSize = 32
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize)
    const values: (number | string)[] = []
    for (const row of chunk) {
      const opened = open(row, config)
      if (!opened.success)
        return opened
      const end = row.expires_at === null
        ? null
        : Number(row.expires_at)
      values.push(row.id, row.version, seal(config, row, opened.data, row.version, Number(row.valid_from), end))
    }
    const cases = chunk.map(() => 'WHEN credential_id=? AND version=? THEN ?').join(' ')
    const pairs = chunk.map(() => '(?,?)').join(',')
    const updated = await tx.execute(
      `UPDATE hai_credential_versions SET key_id=?,updated_at=?,updated_by=?,payload=CASE ${cases} END
       WHERE key_id=? AND (credential_id,version) IN (${pairs})`,
      [
        config.activeKeyId,
        change.at,
        change.by,
        ...values,
        fromKeyId,
        ...chunk.flatMap(row => [row.id, row.version]),
      ],
    )
    if (!updated.success)
      return updated
    if (updated.data.changes !== chunk.length)
      return conflict()
  }
  return touch(tx, Array.from(new Set(rows.map(row => row.id))), change)
}

/** 单次只处理一个事务，调用方可按 remaining 继续，或在中断后用相同的来源编号重试。 */
async function reencrypt(config: KeyRing, input: z.input<typeof ReencryptCredentialsSchema>): Promise<HaiResult<CredentialReencryptionResult>> {
  const parsed = ReencryptCredentialsSchema.safeParse(input)
  if (!parsed.success)
    return invalid()
  const { fromKeyId, batchSize, dryRun, expected } = parsed.data
  const toKeyId = config.activeKeyId
  if (expected && expected.toKeyId !== toKeyId)
    return conflict()
  if (dryRun) {
    const preview = await progress(reldb.sql, fromKeyId, toKeyId, 0)
    return preview.success && expected && preview.data.remaining !== expected.remaining
      ? conflict()
      : preview
  }
  if (fromKeyId === toKeyId)
    return invalid()

  // 事务外只挑选候选 ID。MySQL 在取得主记录锁后才建立一致性读快照，避免读到等待前的旧密文。
  const candidates = await reldb.sql.query<{ credential_id: string }>(
    'SELECT credential_id FROM hai_credential_versions WHERE key_id=? ORDER BY credential_id,version LIMIT ?',
    [fromKeyId, batchSize],
  )
  if (!candidates.success)
    return candidates
  if (!candidates.data.length) {
    if (expected && expected.remaining !== 0)
      return conflict()
    return core.ok({
      fromKeyId,
      toKeyId,
      processed: 0,
      remaining: 0,
    })
  }
  const ids = Array.from(new Set(candidates.data.map(row => row.credential_id)))
  return reldb.tx.wrapResult(async (tx) => {
    const locked = await lockCredentials(tx, ids)
    if (!locked.success)
      return locked
    if (locked.data.length !== ids.length)
      return conflict()
    // 同一预览的并发确认会竞争首批主记录。等锁后再统计，拒绝已经过时的确认。
    if (expected) {
      const current = await progress(tx, fromKeyId, toKeyId, 0)
      if (!current.success)
        return current
      if (current.data.remaining !== expected.remaining)
        return conflict()
    }
    // 并发批次可能已处理部分或全部候选。只改写锁定后仍引用原编号的行。
    const rows = await tx.query<Row>(
      `${versionQuery} WHERE v.key_id=? AND v.credential_id IN (${placeholders(ids)})
       ORDER BY v.credential_id,v.version LIMIT ?`,
      [fromKeyId, ...ids, batchSize],
    )
    if (!rows.success)
      return rows
    if (expected && rows.data.length !== Math.min(batchSize, expected.remaining))
      return conflict()
    if (rows.data.length) {
      const result = await rewriteVersions(tx, config, fromKeyId, rows.data)
      if (!result.success)
        return result
    }
    // 条件执行已在锁内统计过。每个分段均核对影响行数，避免每批重复扫描剩余引用。
    const processed = rows.data.length
    return expected
      ? core.ok({
          fromKeyId,
          toKeyId,
          processed,
          remaining: expected.remaining - processed,
        })
      : progress(tx, fromKeyId, toKeyId, processed)
  })
}

/**
 * 把凭证操作接到同一生命周期。所有调用都通过入口取得本次调用的密钥环，关闭时等待在途请求。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * async function keyCount(operations: ReturnType<typeof createCredentialFunctions>) {
 *   const usage = await operations.keyUsage()
 *   return usage.success ? usage.data.length : usage.error.code
 * }
 * ```
 */
export function createCredentialFunctions(
  run: <T>(work: (config: KeyRing) => Promise<HaiResult<T>>) => Promise<HaiResult<T>>,
): Omit<CredentialFunctions, 'isInitialized' | 'init' | 'close'> {
  function flag(id: string, column: 'enabled' | 'authorized', value: boolean) {
    return run(async () => {
      if (!CreateCredentialSchema.shape.id.safeParse(id).success || typeof value !== 'boolean')
        return invalid()
      const { at, by } = modification()
      const changed = await reldb.sql.execute(`UPDATE hai_credentials SET ${column}=?, updated_at=?, updated_by=? WHERE id=?`, [
        Number(value),
        at,
        by,
        id,
      ])
      return changed.success
        ? changed.data.changes
          ? core.ok(undefined)
          : unavailable()
        : changed
    })
  }

  return {
    list: options => run(() => listCredentials(options)),
    keyUsage: () => run(config => keyUsage(config.activeKeyId, Object.keys(config.keys))),
    create: input => run(async (config) => {
      const parsed = CreateCredentialSchema.safeParse(input)
      if (!parsed.success)
        return invalid()
      // 新建凭证默认未授权，授权前就算服务地址正确也不能用于连接。
      const item = parsed.data
      return reldb.tx.wrapResult(async (tx) => {
        const change = modification()
        const { at, by } = change
        const result = await tx.execute(
          `INSERT INTO hai_credentials
           (id, name, service, target, purpose, kind, enabled, authorized, created_at, created_by, updated_at, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?, ?)`,
          [
            item.id,
            item.name,
            item.service,
            item.target,
            item.purpose,
            item.value.type,
            at,
            by,
            at,
            by,
          ],
        )
        if (!result.success)
          return result
        return append(tx, config, item, item, 1, change)
      })
    }),
    rotate: input => run(async (config) => {
      const parsed = RotateCredentialSchema.safeParse(input)
      if (!parsed.success)
        return invalid()
      return reldb.tx.wrapResult(async (tx) => {
        // 先锁定主记录，再读取版本号。并发事务在获得锁后才能看到前一个提交的版本。
        const { id, value } = parsed.data
        const parent = await lockCredentials(tx, [id])
        if (!parent.success)
          return parent
        if (parent.data[0]?.kind !== value.type)
          return invalid()
        // 尚未生效和已经吊销的版本也占用版本号。
        const last = await tx.get<{ version: number }>(
          'SELECT version FROM hai_credential_versions WHERE credential_id=? ORDER BY version DESC LIMIT 1',
          [id],
        )
        if (!last.success)
          return last
        if (!last.data)
          return failed()
        return append(tx, config, parent.data[0], parsed.data, last.data.version + 1, modification())
      })
    }),
    reencrypt: input => run(config => reencrypt(config, input)),
    setEnabled: (id, enabled) => flag(id, 'enabled', enabled),
    authorize: (id, authorized) => flag(id, 'authorized', authorized),
    revoke: (id, version) => run(async () => {
      if (!CreateCredentialSchema.shape.id.safeParse(id).success || !Number.isSafeInteger(version))
        return invalid()
      return reldb.tx.wrapResult(async (tx) => {
        const parent = await lockCredentials(tx, [id])
        if (!parent.success)
          return parent
        if (!parent.data.length)
          return unavailable()
        const change = modification()
        const changed = await tx.execute(
          `UPDATE hai_credential_versions SET revoked_at=?, updated_at=?, updated_by=?
           WHERE credential_id=? AND version=? AND revoked_at IS NULL`,
          [
            change.at,
            change.at,
            change.by,
            id,
            version,
          ],
        )
        if (!changed.success)
          return changed
        if (!changed.data.changes)
          return unavailable()
        return touch(tx, [id], change)
      })
    }),
    use: (scope, consume) => run(async (config) => {
      const now = Date.now()
      // 选中已到生效时间的最高版本后再检查失效和吊销，禁止恢复旧版本。
      const found = await reldb.sql.get<Row>(`${versionQuery}
        WHERE c.id=? AND v.valid_from<=? ORDER BY v.version DESC LIMIT 1`, [scope.id, now])
      if (!found.success)
        return found
      const row = found.data
      if (!row || !row.enabled || !row.authorized || row.id !== scope.id || row.service !== scope.service || row.target !== scope.target || row.purpose !== scope.purpose || row.revoked_at !== null || (row.expires_at !== null && Number(row.expires_at) <= now))
        return unavailable()
      // 调用方从受信任的连接配置构造用途，必须逐项匹配后才能将明文传给连接器。
      const result = open(row, config)
      if (!result.success)
        return result
      return consume(result.data, row.version)
    }),
  }
}
