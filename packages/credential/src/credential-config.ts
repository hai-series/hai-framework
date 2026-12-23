import { z } from 'zod'

const id = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,95}$/u)
const field = z.string().min(1).max(1024)
const secret = z.string().min(1).max(16384)

/**
 * 服务端密钥环。密钥为 32 字节随机数的标准 Base64 编码。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * import { CredentialConfigSchema } from '@h-ai/credential'
 * // Core 加载服务端配置后校验写入编号及整套密钥，禁止记录解析结果。
 * const config = CredentialConfigSchema.safeParse(core.config.get('credential'))
 * ```
 */
export const CredentialConfigSchema = z.strictObject({
  /** 新写入凭证使用的密钥编号 */
  activeKeyId: id,
  /** 密钥编号到 32 字节随机密钥标准 Base64 的映射，仅在服务端部署环境提供 */
  keys: z.record(id, z.string().length(44).base64()),
}).refine(c => Object.hasOwn(c.keys, c.activeKeyId) && Object.values(c.keys).every(k => k.endsWith('=') && !k.endsWith('==')))

/**
 * 创建和轮换时的 value。整个对象加密存入 hai_credential_versions.payload，另将 type 写入 hai_credentials.kind。
 * @example
 * ```ts
 * import { CredentialValueSchema } from '@h-ai/credential'
 * const value = CredentialValueSchema.safeParse({ type: 'token', token: process.env.GITLAB_TOKEN })
 * ```
 */
export const CredentialValueSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('password'),
    username: field,
    password: secret,
  }),
  z.strictObject({
    type: z.literal('usernameToken'),
    username: field,
    token: secret,
  }),
  z.strictObject({
    type: z.literal('token'),
    token: secret,
  }),
  z.strictObject({
    type: z.literal('clientSecret'),
    clientId: field,
    clientSecret: secret,
  }),
  z.strictObject({
    type: z.literal('key'),
    key: secret,
  }),
  z.strictObject({
    type: z.literal('keyPair'),
    privateKey: secret,
    publicKey: secret.optional(),
    passphrase: secret.optional(),
  }),
])

/**
 * 目标和用途在授权后仍不可变。时间为 Unix 毫秒，区间左闭右开。
 * @example
 * ```ts
 * import { CreateCredentialSchema } from '@h-ai/credential'
 * const request = CreateCredentialSchema.safeParse({
 *   id: 'ci', name: 'CI', service: 'gitlab', purpose: 'read', target: 'https://git.example.org',
 *   value: { type: 'token', token: process.env.GITLAB_TOKEN },
 * })
 * ```
 */
export const CreateCredentialSchema = z.strictObject({
  id,
  name: z.string().trim().min(1).max(120),
  service: id,
  target: field,
  purpose: id,
  value: CredentialValueSchema,
  validFrom: z.number().int().nonnegative().optional(),
  expiresAt: z.number().int().positive().optional(),
})

/**
 * 新版本保留原用途及凭证类型。
 * @example
 * ```ts
 * import { RotateCredentialSchema } from '@h-ai/credential'
 * const rotation = RotateCredentialSchema.safeParse({
 *   id: 'ci', value: { type: 'token', token: process.env.GITLAB_TOKEN },
 * })
 * ```
 */
export const RotateCredentialSchema = CreateCredentialSchema.pick({
  id: true,
  value: true,
  validFrom: true,
  expiresAt: true,
})

/**
 * 每次重加密一批使用旧密钥的版本。目标固定为服务端配置的 activeKeyId。
 * @example
 * ```ts
 * import { ReencryptCredentialsSchema } from '@h-ai/credential'
 * const preview = ReencryptCredentialsSchema.safeParse({ fromKeyId: 'v1', dryRun: true })
 * if (preview.success) void preview.data.batchSize // 100
 * ```
 */
export const ReencryptCredentialsSchema = z.strictObject({
  /** 版本行原有的密钥编号。 */
  fromKeyId: id,
  /** 单个事务最多改写的版本数，默认 100，上限 500。 */
  batchSize: z.number().int().min(1).max(500).default(100),
  /** 只统计原编号下的版本数，不读取密文或修改审计字段。 */
  dryRun: z.boolean().default(false),
  /** 执行前的预览条件。目标或锁定后的剩余版本数已变化时拒绝提交。 */
  expected: z.strictObject({
    toKeyId: id,
    remaining: z.number().int().nonnegative(),
  }).optional(),
})

/**
 * 按凭证分页。精确条件取交集，关键字可由业务方补充关联对象匹配到的凭证 ID。
 * @example
 * ```ts
 * import { ListCredentialsSchema } from '@h-ai/credential'
 * const query = ListCredentialsSchema.safeParse({ page: 2, service: 'ldap', authorized: false })
 * if (query.success) void query.data.pageSize // 20
 * ```
 */
export const ListCredentialsSchema = z.strictObject({
  /** 从 1 开始，确保最大页长下的偏移量也是安全整数。 */
  page: z.number().int().positive().max(Math.floor(Number.MAX_SAFE_INTEGER / 100)).default(1),
  pageSize: z.number().int().min(1).max(100).default(20),
  keyword: z.string().trim().max(1024).optional(),
  /** 只在指定非空关键字时参与匹配。关联关系由调用方管理。 */
  keywordIds: z.array(id).optional(),
  id: id.optional(),
  service: id.optional(),
  type: z.enum(CredentialValueSchema.options.map(option => option.shape.type.value)).optional(),
  target: field.optional(),
  purpose: id.optional(),
  enabled: z.boolean().optional(),
  authorized: z.boolean().optional(),
  /** 当前版本状态与整条凭证的启停、授权彼此独立。 */
  status: z.enum([
    'pending',
    'active',
    'expired',
    'revoked',
  ]).optional(),
})
