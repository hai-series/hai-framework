import type { HaiResult } from '@h-ai/core'
import type { KeyRing } from './credential-functions.js'
import type { CredentialFunctions } from './credential-types.js'
import { core } from '@h-ai/core'
import { HaiReldbError, reldb } from '@h-ai/reldb'
import { CredentialConfigSchema } from './credential-config.js'
import { conflict, createCredentialFunctions, failed } from './credential-functions.js'
import { credentialM } from './credential-i18n.js'
import { prepareCredentialSchema } from './credential-repository.js'
import { HaiCredentialError } from './credential-types.js'

let ring: KeyRing | null = null
let starting: Promise<HaiResult<void>> | undefined
let closing: Promise<void> | undefined
const calls = new Set<Promise<unknown>>()

/** 跟踪进行中的调用。在模块边界处理存储失败，避免将驱动错误或明文回调异常传给前端。 */
async function run<T>(work: (config: KeyRing) => Promise<HaiResult<T>>): Promise<HaiResult<T>> {
  const config = ring
  if (!config)
    return core.err(HaiCredentialError.NOT_INITIALIZED, credentialM('credential_notInitialized'))
  const promise = Promise.resolve().then(() => work(config))
  calls.add(promise)
  try {
    const result = await promise
    if (!result.success && result.error.code === HaiReldbError.DUPLICATE_ENTRY.code)
      return conflict()
    if (!result.success && String(result.error.code).startsWith('hai:reldb:')) {
      core.logger.error('Credential storage failed', { errorCode: result.error.code, traceId: result.error.traceId })
      return failed()
    }
    return result
  }
  catch {
    core.logger.error('Credential operation failed', { errorCode: HaiCredentialError.OPERATION_FAILED.code })
    return failed()
  }
  finally { calls.delete(promise) }
}

/**
 * 服务端系统凭证。应用先初始化 RelDB，关闭本模块后再关闭数据库。
 * @example
 * ```ts
 * import { credential, CredentialConfigSchema } from '@h-ai/credential'
 * // 独立任务已连接 RelDB，只有成功启动的调用方负责关闭。
 * async function runTask(input: unknown, task: () => Promise<void>) {
 *   const config = CredentialConfigSchema.safeParse(input)
 *   if (!config.success) return
 *   const ready = await credential.init(config.data)
 *   if (!ready.success) return ready
 *   try { await task() }
 *   finally { await credential.close() }
 * }
 * ```
 */
export const credential: CredentialFunctions = {
  get isInitialized() { return ring !== null },
  async init(config) {
    if (starting || closing || ring)
      return conflict()
    const result = CredentialConfigSchema.safeParse(config)
    if (!result.success || !reldb.isInitialized)
      return core.err(HaiCredentialError.CONFIG_ERROR, credentialM('credential_config'))
    starting = prepareCredentialSchema()
    try {
      const ready = await starting
      if (!ready.success)
        return failed()
      if (closing)
        return conflict()
      ring = result.data
      return core.ok(undefined)
    }
    catch { return failed() }
    finally { starting = undefined }
  },
  close() {
    // 先阻止新调用，再等待启动或已接收的消费。并发关闭共享同一次等待。
    if (closing)
      return closing
    ring = null
    closing = Promise.allSettled([starting, ...calls]).then(() => {
      closing = undefined
    })
    return closing
  },
  ...createCredentialFunctions(run),
}
