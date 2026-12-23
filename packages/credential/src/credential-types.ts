import type { ErrorInfo, HaiResult, PaginatedResult } from '@h-ai/core'
import type { z } from 'zod'
import type { CreateCredentialSchema, CredentialConfigSchema, CredentialValueSchema, ListCredentialsSchema, ReencryptCredentialsSchema, RotateCredentialSchema } from './credential-config.js'
import { core } from '@h-ai/core'

const CredentialErrorInfo = {
  NOT_INITIALIZED: '010:503',
  CONFIG_ERROR: '013:500',
  INVALID_INPUT: '020:400',
  UNAVAILABLE: '021:403',
  OPERATION_FAILED: '022:500',
  CONFLICT: '023:409',
} satisfies ErrorInfo

/**
 * 凭证不可用统一隐藏目标、密钥和解密错误详情。
 * @example
 * ```ts
 * import { HaiCredentialError } from '@h-ai/credential'
 * const code = HaiCredentialError.UNAVAILABLE.code
 * ```
 */
export const HaiCredentialError = core.error.buildHaiErrorsDef('credential', CredentialErrorInfo)

/**
 * 服务端需同时验证的用途。
 * @example
 * ```ts
 * import type { CredentialScope } from '@h-ai/credential'
 * const scope: CredentialScope = {
 *   id: 'ci', service: 'gitlab', target: 'https://git.example.org', purpose: 'read',
 * }
 * ```
 */
export type CredentialScope = Pick<z.infer<typeof CreateCredentialSchema>, 'id' | 'service' | 'purpose' | 'target'>

/**
 * 主记录与版本各自的操作信息。时间为 Unix 毫秒，无服务端用户上下文时操作者为空。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * function lastChange(item: CredentialAudit) {
 *   return { time: item.updatedAt, actor: item.updatedBy }
 * }
 * ```
 */
interface CredentialAudit {
  /** 首次写入时间。 */
  createdAt: number
  /** 首次写入的用户 ID，后续操作不改变。 */
  createdBy: string | null
  /** 主记录跟踪最后一次管理操作，版本行在创建、吊销和重加密时写入。 */
  updatedAt: number
  /** 最后一次操作的用户 ID。 */
  updatedBy: string | null
}

/**
 * 管理台可读元数据，不包含凭证内容。
 * @example
 * ```ts
 * import type { CredentialMetadata } from '@h-ai/credential'
 * function versions(item: CredentialMetadata) { return item.versions.length }
 * ```
 */
export interface CredentialMetadata extends CredentialScope, CredentialAudit {
  /** 管理端可见的名称，禁止填写账号、口令等密文内容。 */
  name: string
  /** 固定值类型，轮换时不能切换为另一种类型。 */
  type: z.infer<typeof CredentialValueSchema>['type']
  /** 运维启停与业务授权互相独立，需同时满足。 */
  enabled: boolean
  /** 新凭证未授权，必须显式批准后才能消费。 */
  authorized: boolean
  /** 版本号倒序，首项可能还在等待生效，实际使用交给 use 判断。 */
  versions: (CredentialAudit & {
    version: number
    keyId: string
    validFrom: number
    expiresAt: number | null
    revokedAt: number | null
  })[]
}

/**
 * 一把加密密钥在当前数据库中的引用。只返回编号和统计值。
 * @example
 * ```ts
 * import { credential, type CredentialKeyUsage } from '@h-ai/credential'
 * const result = await credential.keyUsage()
 * if (result.success) {
 *   const missing: CredentialKeyUsage[] = result.data.filter(row => !row.configured)
 *   void missing.length
 * }
 * ```
 */
export interface CredentialKeyUsage {
  /** 当前进程已加载或版本表仍引用的密钥编号。 */
  keyId: string
  /** 当前进程是否用该编号写入新密文。 */
  active: boolean
  /** 当前进程是否加载了该编号的密钥，不代表已验证历史密文。 */
  configured: boolean
  /** 至少有一个版本引用该编号的凭证数，同一凭证在本行只计一次。 */
  credentialCount: number
  /** 引用该编号的所有版本数，包括停用、待生效、过期和吊销的版本。 */
  versionCount: number
}

/**
 * 单次重加密的进度，以版本为单位。移除旧密钥前应停止所有旧编号写入并重新预览确认。
 * @example
 * ```ts
 * import { credential, type CredentialReencryptionResult } from '@h-ai/credential'
 * const check = await credential.reencrypt({ fromKeyId: 'v1', dryRun: true })
 * if (check.success) {
 *   const progress: CredentialReencryptionResult = check.data
 *   void progress.remaining
 * }
 * ```
 */
export interface CredentialReencryptionResult {
  /** 要替换的密钥编号。 */
  fromKeyId: string
  /** 当前配置的写入密钥编号。 */
  toKeyId: string
  /** 本次提交的版本数，预览时为 0。 */
  processed: number
  /** 统计时仍引用旧密钥的版本数，包含过期和吊销的版本。 */
  remaining: number
}

/**
 * 系统凭证的服务端生命周期、管理和限定用途消费。
 * @example
 * ```ts
 * import { credential, type CredentialFunctions } from '@h-ai/credential'
 * const service: CredentialFunctions = credential
 * const list = await service.list({ page: 2, pageSize: 20, purpose: 'login' })
 * if (list.success) {
 *   const ids = list.data.items.map(item => item.id)
 *   const hasNext = list.data.page * list.data.pageSize < list.data.total
 * }
 * ```
 */
export interface CredentialFunctions {
  /** 在 RelDB 就绪后加载密钥环。配置无效返回 CONFIG_ERROR，重复启动或关闭期间启动返回 CONFLICT。 */
  init: (config: z.input<typeof CredentialConfigSchema>) => Promise<HaiResult<void>>
  /** 停止接受新请求并等待正在进行的消费结束。 */
  close: () => Promise<void>
  /** 数据表和密钥环均已就绪。 */
  readonly isInitialized: boolean
  /** 按 ID 升序分页，默认第 1 页、每页 20 条，上限 100 条。只获取当页完整版本元数据，参数无效返回 INVALID_INPUT。 */
  list: (options?: z.input<typeof ListCredentialsSchema>) => Promise<HaiResult<PaginatedResult<CredentialMetadata>>>
  /** 全库统计各密钥编号的引用。当前写入编号排首位，其余按编号升序。无需解密。 */
  keyUsage: () => Promise<HaiResult<CredentialKeyUsage[]>>
  /** 创建凭证和初始版本，需要另行授权。 */
  create: (input: z.input<typeof CreateCredentialSchema>) => Promise<HaiResult<void>>
  /** 追加同类型版本，默认立即生效。并发轮换按凭证分配版本号，已过期或已吊销的编号也不复用。 */
  rotate: (input: z.input<typeof RotateCredentialSchema>) => Promise<HaiResult<void>>
  /** 将一批历史版本改用当前写入密钥，保留版本号和业务值。传入 expected 时校验预览，已变化返回 CONFLICT。密钥缺失或校验失败时整批回滚。 */
  reencrypt: (input: z.input<typeof ReencryptCredentialsSchema>) => Promise<HaiResult<CredentialReencryptionResult>>
  /** 临时停用或启用整条凭证，不改变授权和吊销记录。 */
  setEnabled: (id: string, enabled: boolean) => Promise<HaiResult<void>>
  /** 授权或撤销指定服务、目标和用途的使用权。 */
  authorize: (id: string, authorized: boolean) => Promise<HaiResult<void>>
  /** 永久吊销一个版本，不自动退回旧版本。 */
  revoke: (id: string, version: number) => Promise<HaiResult<void>>
  /** 校验完整用途和版本生命周期后调用服务端连接器。回调应只返回业务结果。 */
  use: <T>(scope: CredentialScope, consume: (value: z.infer<typeof CredentialValueSchema>, version: number) => Promise<HaiResult<T>>) => Promise<HaiResult<T>>
}
