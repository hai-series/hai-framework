/**
 * @h-ai/deploy — 凭证管理
 *
 * 管理全局凭证文件 `~/.hai/credentials.yml`。
 * 这些 helper 由 `deploy.credentials.*` 对外暴露，供 CLI 在加载项目 `hai.json` 的部署配置
 * 之前注入 `HAI_DEPLOY_*` 环境变量。
 * @module deploy-credentials
 */

import type { HaiResult } from '@h-ai/core'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { core } from '@h-ai/core'
import { LineCounter, parseDocument, stringify } from 'yaml'
import { deployM } from './deploy-i18n.js'
import { readLocalFile, writeLocalFile } from './deploy-local-file.js'
import { HaiDeployError } from './deploy-types.js'

const logger = core.logger.child({ module: 'deploy', scope: 'credentials' })

/** 仅允许写入 deploy 模块自有的环境变量前缀，避免把任意 YAML key 注入 process.env。 */
const DEPLOY_CREDENTIAL_KEY_PATTERN = /^HAI_DEPLOY_[A-Z0-9_]+$/

class CredentialDiagnostic extends Error {}

function credentialFailure(operation: string, cause: unknown): HaiResult<never> {
  const reason = cause && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(cause.code)
    ? cause.code
    : undefined
  logger.error(operation, { errorCode: HaiDeployError.CREDENTIAL_ERROR.code, reason })
  return core.err(HaiDeployError.CREDENTIAL_ERROR, deployM('deploy_credentialError', {
    params: {
      error: cause instanceof CredentialDiagnostic
        ? cause.message
        : reason ?? getCredentialsPath(),
    },
  }), cause instanceof CredentialDiagnostic
    ? cause.cause ?? cause
    : cause)
}

// ─── 内部工具 ───

/** 校验凭证键名是否属于 deploy 模块。 */
function isAllowedCredentialKey(key: string): boolean {
  return DEPLOY_CREDENTIAL_KEY_PATTERN.test(key)
}

/**
 * 标准化凭证键值对。
 *
 * 仅保留 `HAI_DEPLOY_*` 键，且值必须是可安全序列化为字符串的标量。
 */
function normalizeCredentialEntries(entries: Record<string, unknown>): Record<string, string> {
  const normalized: Record<string, string> = {}

  for (const [key, value] of Object.entries(entries)) {
    if (!isAllowedCredentialKey(key)) {
      logger.warn('Ignoring unsupported deploy credential key')
      continue
    }

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      normalized[key] = String(value)
      continue
    }

    logger.warn('Ignoring deploy credential with non-scalar value', { key })
  }

  return normalized
}

/** 在写入前校验单个凭证键名。 */
function assertAllowedCredentialKey(key: string): void {
  if (!isAllowedCredentialKey(key)) {
    throw new CredentialDiagnostic(deployM('deploy_credentialInvalidKey', {
      params: { key },
    }))
  }
}

/** 在写入前校验凭证键和值，确保写入的文本也可进入进程环境。 */
function assertAllowedCredentialEntries(entries: Record<string, string>): void {
  for (const [key, value] of Object.entries(entries)) {
    assertAllowedCredentialKey(key)
    if (typeof value !== 'string' || value.includes('\0'))
      throw new TypeError('Invalid credential value')
  }
}

/**
 * 获取凭证文件路径
 * @returns `~/.hai/credentials.yml` 的绝对路径
 * @example 模块内部上下文
 * ```ts
 * const path = getCredentialsPath() // 当前用户 ~/.hai/credentials.yml，不含凭据内容。
 * ```
 */
export function getCredentialsPath(): string {
  return join(homedir(), '.hai', 'credentials.yml')
}

/** 读取凭证文件；不存在时返回空集合，格式错误只报告位置。 */
function readCredentialsFile(): Record<string, string> {
  const filePath = getCredentialsPath()
  let content: string
  try {
    content = readLocalFile(filePath).toString('utf8')
  }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return {}
    throw error
  }
  const lineCounter = new LineCounter()
  const document = parseDocument(content, { lineCounter, prettyErrors: false })
  const problem = document.errors[0]
  if (problem) {
    throw new CredentialDiagnostic(deployM('deploy_configFileInvalid', {
      params: {
        path: filePath,
        line: String(lineCounter.linePos(problem.pos[0]).line),
      },
    }), { cause: problem })
  }
  const parsed: unknown = document.toJS()
  if (parsed === null || parsed === undefined || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {}
  }
  return normalizeCredentialEntries(parsed as Record<string, unknown>)
}

/**
 * 写入凭证文件
 *
 * @param data - 凭证键值对
 */
function writeCredentialsFile(data: Record<string, string>): void {
  const filePath = getCredentialsPath()
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 })
  const header = '# Managed by hai cli - do not edit manually\n'
  const content = header + stringify(data)
  writeLocalFile(filePath, content, true)
}

// ─── 公共 API ───

/**
 * 加载全局凭证文件并注入到 process.env
 *
 * 读取 `~/.hai/credentials.yml` 中的所有键值对，
 * 仅为尚未设置的键注入默认值；已有父配置也优先于全局文件的细分键，
 * 使后续 core 配置加载时自动解析 `${HAI_DEPLOY_*}` 变量。
 * @returns 返回文件中可识别的键名，包括被当前配置遮盖而未注入的键。
 * @example 模块内部上下文
 * ```ts
 * const loaded = loadCredentials()
 * if (!loaded.success) throw new Error(loaded.error.message)
 * const credentialNames = loaded.data // 仅文件键名；已有 process.env 值优先。
 * ```
 */
export function loadCredentials(): HaiResult<string[]> {
  try {
    const data = readCredentialsFile()
    const keys = Object.keys(data)
    const configured = Object.keys(process.env).filter(key => (key === 'HAI_DEPLOY' || isAllowedCredentialKey(key)) && process.env[key] !== undefined)
    for (const key of keys) {
      if (!configured.some(name => key === name || key.startsWith(`${name}_`)))
        process.env[key] = String(data[key])
    }
    logger.debug('Credentials loaded', { count: keys.length })
    return core.ok(keys)
  }
  catch (error) {
    return credentialFailure('Failed to load credentials', error)
  }
}

/**
 * 保存单个凭证到全局凭证文件
 *
 * 读取已有凭证 → 合并新凭证 → 写回文件。已有同名 key 会被覆盖。
 * 会写入当前用户的全局凭证文件；仅允许 HAI_DEPLOY_ 前缀。
 * @param key - 环境变量名（如 HAI_DEPLOY_PROVIDER_TOKEN）
 * @param value - 凭证值
 * @returns 已保存时成功；键名、文件或权限处理失败时为错误结果。
 * @example 模块内部上下文
 * ```ts
 * const token = process.env.HAI_DEPLOY_PROVIDER_TOKEN
 * if (!token) throw new Error('Provide HAI_DEPLOY_PROVIDER_TOKEN privately')
 * const saved = saveCredential('HAI_DEPLOY_PROVIDER_TOKEN', token)
 * if (!saved.success) throw new Error(saved.error.message)
 * ```
 */
export function saveCredential(key: string, value: string): HaiResult<void> {
  return saveCredentials({ [key]: value })
}

/**
 * 批量保存凭证到全局凭证文件
 * @param entries - 凭证键值对
 * @returns 已保存时成功；校验失败不会注入任意键名。
 * @example 模块内部上下文
 * ```ts
 * const token = process.env.HAI_DEPLOY_PROVIDER_TOKEN
 * if (!token) throw new Error('Provide HAI_DEPLOY_PROVIDER_TOKEN privately')
 * const saved = saveCredentials({ HAI_DEPLOY_PROVIDER_TOKEN: token })
 * if (!saved.success) throw new Error(saved.error.message)
 * ```
 */
export function saveCredentials(entries: Record<string, string>): HaiResult<void> {
  try {
    assertAllowedCredentialEntries(entries)
    writeCredentialsFile({
      ...readCredentialsFile(),
      ...entries,
    })
    Object.assign(process.env, entries)
    logger.debug('Credentials saved', { count: Object.keys(entries).length })
    return core.ok(undefined)
  }
  catch (error) {
    return credentialFailure('Failed to save credentials', error)
  }
}
