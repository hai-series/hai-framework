/**
 * @h-ai/deploy — Vercel 部署 Provider
 *
 * 封装 Vercel REST API，实现 DeployProvider 接口。 使用原生 fetch 调用，零外部 SDK 依赖。
 * @module deploy-provider-vercel
 */

import type { HaiError, HaiErrorDef, HaiResult } from '@h-ai/core'
import type { DeployProvider } from '../deploy-internal-types.js'
import type { DeployResult } from '../deploy-types.js'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readlinkSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { core } from '@h-ai/core'
import { z } from 'zod'
import { discardCloudBody, fetchDeployCloud, readCloudJson } from '../deploy-cloud-http.js'
import { deployM } from '../deploy-i18n.js'
import { readLocalFile } from '../deploy-local-file.js'
import { HaiDeployError } from '../deploy-types.js'

const logger = core.logger.child({ module: 'deploy', scope: 'provider-vercel' })

/** Vercel API 基址 */
const VERCEL_API = 'https://api.vercel.com'

/** 项目环境变量的读取和写入采用相同的内置环境范围。 */
const VERCEL_ENV_TARGETS = ['production', 'preview', 'development']

/** 仅读取官方 CLI 同一路由返回的变量元数据，不保留该响应的 value。 */
const VercelEnvListSchema = z.object({
  envs: z.array(z.object({
    key: z.string().min(1),
    target: z.union([
      z.string(),
      z.array(z.string()),
    ]).nullish(),
    customEnvironmentIds: z.array(z.string()).nullish(),
    gitBranch: z.string().nullish(),
  })),
})

/** 部署状态轮询间隔（毫秒） */
const POLL_INTERVAL = 3000

/** 部署状态轮询最大次数 */
const MAX_POLL_ATTEMPTS = 60

// ─── 内部工具 ───

/** Vercel API 错误，保留状态码用于区分 404 与真实失败 */
class VercelApiError extends Error {
  constructor(readonly status: number) {
    super(deployM('deploy_apiError', {
      params: {
        service: 'Vercel',
        status: String(status),
      },
    }))
  }
}

/** 构造标准错误对象 */
function toDeployError(codeDef: HaiErrorDef, messageKey: Parameters<typeof deployM>[0], error: unknown): HaiError {
  return {
    ...codeDef,
    message: deployM(messageKey, {
      params: {
        error: error instanceof Error
          ? error.message
          : String(error),
      },
    }),
    cause: error,
  }
}

/**
 * 发送 Vercel API 请求
 *
 * @param token - API Token
 * @param path - API 路径（如 /v2/user）
 * @param options - fetch 选项
 * @returns 解析后的 JSON 响应
 */
async function vercelFetch<T>(token: string, path: string, options?: RequestInit): Promise<T> {
  const url = `${VERCEL_API}${path}`
  const response = await fetchDeployCloud(url, {
    ...options,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })

  if (!response.ok) {
    await discardCloudBody(response)
    throw new VercelApiError(response.status)
  }

  return readCloudJson<T>(response, 'Vercel')
}

/** 核对通用 upsert 无法覆盖的旧连接字段与 Git 分支覆盖。 */
function conflictingEnvironmentKeys(entries: z.infer<typeof VercelEnvListSchema>['envs'], envVars: Record<string, string>, replacedPrefixes: readonly string[]): string[] {
  const conflicts = new Set<string>()
  for (const entry of entries) {
    const key = entry.key
    if (!replacedPrefixes.some(prefix => key === prefix || key.startsWith(`${prefix}_`)))
      continue
    const targets = typeof entry.target === 'string'
      ? [entry.target]
      : entry.target ?? []
    if (targets.length
      ? !VERCEL_ENV_TARGETS.some(target => targets.includes(target))
      : entry.customEnvironmentIds?.length) {
      continue
    }
    if (!/^HAI_[A-Z0-9_]{1,252}$/.test(key)) {
      throw new TypeError(deployM('deploy_cloudResponseInvalid', {
        params: { service: 'Vercel' },
      }))
    }
    if (!Object.hasOwn(envVars, key) || (entry.gitBranch && (!targets.length || targets.includes('preview'))))
      conflicts.add(key)
  }
  return [...conflicts].sort()
}

/**
 * 递归收集目录中的所有文件
 *
 * @param directory - 当前目录。
 * @param root - 制品根目录。
 * @param files - 收集通过验证的绝对文件路径。
 */
function collectFiles(directory: string, root: string, files: string[]): void {
  if (realpathSync(directory) !== directory)
    throw new Error('Unexpected Vercel output directory')

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      collectFiles(path, root, files)
    }
    else {
      inspectOutputFile(path, root)
      files.push(path)
    }
  }
}

/** 同时校验相对路径和链接真实目标，允许制品内的相对链接。 */
function insideOutput(root: string, path: string): boolean {
  const name = relative(root, path)
  return name !== '' && !isAbsolute(name) && name !== '..' && !name.startsWith(`..${sep}`)
}

/** 重新确认文件类型。链接只上传目标文本，不读取目标内容。 */
function inspectOutputFile(path: string, root: string): { mode: number, link?: string } {
  if (!insideOutput(root, path) || realpathSync(dirname(path)) !== dirname(path))
    throw new Error('Unexpected Vercel output path')
  const metadata = lstatSync(path)
  if (metadata.isSymbolicLink()) {
    const link = readlinkSync(path)
    const target = resolve(dirname(path), link)
    if (isAbsolute(link) || !insideOutput(root, target))
      throw new Error('Invalid Vercel output link')
    const resolved = realpathSync(target)
    if (!insideOutput(root, resolved))
      throw new Error('Invalid Vercel output link')
    const linked = lstatSync(resolved)
    if (!(linked.isFile() && linked.nlink === 1) && !(linked.isDirectory() && !insideOutput(resolved, path)))
      throw new Error('Invalid Vercel output link target')
    return {
      mode: metadata.mode,
      link: link.split(sep).join('/'),
    }
  }
  if (!metadata.isFile() || metadata.nlink !== 1)
    throw new Error('Invalid Vercel output file')
  return { mode: metadata.mode }
}

/** 校验制品版本和全部目录项，部署端会在实际上传前再次核验。 */
function inspectVercelOutput(outputDir: string): { root: string, files: string[] } {
  const directory = resolve(outputDir)
  const parent = dirname(directory)
  const root = join(realpathSync(dirname(parent)), basename(parent), basename(directory))
  if (realpathSync(root) !== root || !lstatSync(root).isDirectory())
    throw new Error('Invalid Vercel output root')
  const config: unknown = JSON.parse(readLocalFile(join(root, 'config.json')).toString('utf8'))
  if (!config || typeof config !== 'object' || !('version' in config) || config.version !== 3)
    throw new Error('Invalid Vercel output version')
  const files: string[] = []
  collectFiles(root, root, files)
  return { root, files }
}

/**
 * 校验 Vercel Build Output API v3 制品，可在云资源写入前使用。
 * @param outputDir - 预构建目录。
 * @returns 制品可用或已脱敏的配置错误。
 * @example 模块内部上下文
 * ```ts
 * const checked = validateVercelOutput('/workspace/shop/.vercel/output')
 * if (!checked.success) throw new Error(checked.error.message)
 * ```
 */
export function validateVercelOutput(outputDir: string): HaiResult<void> {
  try {
    inspectVercelOutput(outputDir)
    return core.ok(undefined)
  }
  catch {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_vercelArtifactInvalid'))
  }
}

/** 只允许安全的项目和部署标识进入请求路径及诊断。 */
function isVercelId(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{1,128}$/.test(value)
}

// ─── Provider 工厂 ───

/**
 * 创建 Vercel 部署 Provider
 * @returns DeployProvider 实例
 * @example 模块内部上下文
 * ```ts
 * const provider = createVercelProvider()
 * const token = process.env.HAI_DEPLOY_PROVIDER_TOKEN
 * if (!token) throw new Error('Provide HAI_DEPLOY_PROVIDER_TOKEN privately')
 * const result = await provider.authenticate(token)
 * if (!result.success) throw new Error(result.error.message)
 * ```
 */
export function createVercelProvider(): DeployProvider {
  let token: string | null = null

  return {
    name: 'vercel',

    async authenticate(apiToken: string): Promise<HaiResult<string>> {
      logger.debug('Authenticating with Vercel')
      try {
        const user = await vercelFetch<{ user: { username: string, email: string } }>(
          apiToken,
          '/v2/user',
        )
        const username = user.user.username || user.user.email
        if (!username) {
          throw new TypeError(deployM('deploy_cloudResponseInvalid', {
            params: { service: 'Vercel' },
          }))
        }
        token = apiToken
        logger.info('Vercel authenticated')
        return core.ok(username)
      }
      catch (error) {
        logger.error('Vercel authentication failed', { error })
        return core.err(toDeployError(HaiDeployError.AUTH_FAILED, 'deploy_authFailed', error))
      }
    },

    async createProject(projectName: string): Promise<HaiResult<string>> {
      if (!token) {
        return core.err(
          HaiDeployError.AUTH_REQUIRED,
          deployM('deploy_authRequired'),
        )
      }

      logger.debug('Creating Vercel project', { projectName })
      try {
        // 先查找已有项目
        const existingId = await findExistingProject(token, projectName)
        if (existingId !== null) {
          logger.info('Vercel project found', { projectName, projectId: existingId })
          return core.ok(existingId)
        }

        try {
          const project = await vercelFetch<{ id: string }>(
            token,
            '/v11/projects',
            {
              method: 'POST',
              body: JSON.stringify({
                name: projectName,
                framework: 'sveltekit',
              }),
            },
          )
          if (!isVercelId(project.id)) {
            throw new Error(deployM('deploy_cloudResponseInvalid', {
              params: { service: 'Vercel' },
            }))
          }
          logger.info('Vercel project created', { projectName, projectId: project.id })
          return core.ok(project.id)
        }
        catch (error) {
          // 官方文档说明同名项目创建会返回 409；遇到并发竞争时回查现有项目即可实现幂等。
          if (error instanceof VercelApiError && error.status === 409) {
            const concurrentProjectId = await findExistingProject(token, projectName)
            if (concurrentProjectId !== null) {
              logger.info('Vercel project reused after create conflict', {
                projectName,
                projectId: concurrentProjectId,
              })
              return core.ok(concurrentProjectId)
            }
          }
          throw error
        }
      }
      catch (error) {
        logger.error('Vercel project creation failed', { projectName, error })
        return core.err(toDeployError(HaiDeployError.PROJECT_CREATE_FAILED, 'deploy_projectCreateFailed', error))
      }
    },

    async setEnvVars(projectId: string, envVars: Record<string, string>, replacedPrefixes: readonly string[] = []): Promise<HaiResult<void>> {
      if (!token) {
        return core.err(
          HaiDeployError.AUTH_REQUIRED,
          deployM('deploy_authRequired'),
        )
      }

      logger.debug('Setting Vercel env vars', { projectId, count: Object.keys(envVars).length })
      try {
        const envPath = `/v10/projects/${encodeURIComponent(projectId)}/env`
        if (replacedPrefixes.length) {
          const existing = VercelEnvListSchema.safeParse(await vercelFetch<unknown>(token, envPath))
          if (!existing.success) {
            throw new TypeError(deployM('deploy_cloudResponseInvalid', {
              params: { service: 'Vercel' },
            }))
          }
          const conflictingKeys = conflictingEnvironmentKeys(existing.data.envs, envVars, replacedPrefixes)
          if (conflictingKeys.length) {
            logger.warn('Vercel environment variables conflict with provisioned connection', { projectId, count: conflictingKeys.length })
            return core.err({
              ...HaiDeployError.ENV_VAR_FAILED,
              message: deployM('deploy_vercelEnvConflict', {
                params: {
                  keys: conflictingKeys.join(', '),
                },
              }),
              ext: { vercelConflictingEnvKeys: conflictingKeys },
            })
          }
        }
        const envEntries = Object.entries(envVars).map(([key, value]) => ({
          key,
          value,
          type: 'encrypted' as const,
          target: VERCEL_ENV_TARGETS,
        }))

        // Vercel 官方 `upsert=true` 支持按 key 覆盖已有环境变量，避免重复部署时报“已存在”。
        const response = await vercelFetch<{ failed: unknown[] }>(
          token,
          `${envPath}?upsert=true`,
          {
            method: 'POST',
            body: JSON.stringify(envEntries),
          },
        )
        if (!Array.isArray(response?.failed)) {
          throw new TypeError(deployM('deploy_cloudResponseInvalid', {
            params: { service: 'Vercel' },
          }))
        }
        if (response.failed.length) {
          logger.warn('Vercel environment variables partially rejected', { projectId, count: response.failed.length })
          return core.err(HaiDeployError.ENV_VAR_FAILED, deployM('deploy_vercelEnvRejected', {
            params: {
              count: String(response.failed.length),
            },
          }))
        }
        logger.info('Vercel env vars set', { projectId, count: envEntries.length })
        return core.ok(undefined)
      }
      catch (error) {
        logger.error('Vercel env vars setup failed', { projectId, error })
        return core.err(toDeployError(HaiDeployError.ENV_VAR_FAILED, 'deploy_envVarFailed', error))
      }
    },

    async deploy(projectId: string, outputDir: string): Promise<HaiResult<DeployResult>> {
      if (!token) {
        return core.err(
          HaiDeployError.AUTH_REQUIRED,
          deployM('deploy_authRequired'),
        )
      }

      logger.debug('Deploying to Vercel', { projectId, outputDir })
      let output: ReturnType<typeof inspectVercelOutput>
      try {
        output = inspectVercelOutput(outputDir)
      }
      catch {
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_vercelArtifactInvalid'))
      }
      let deploymentId: string | undefined
      try {
        const files: Array<{ file: string, sha: string, size: number, mode: number }> = []

        for (const path of output.files) {
          const { mode, link } = inspectOutputFile(path, output.root)
          const content = link === undefined
            ? readLocalFile(path)
            : Buffer.from(link, 'utf8')
          if (realpathSync(dirname(path)) !== dirname(path))
            throw new Error(deployM('deploy_vercelArtifactInvalid'))
          const sha = createHash('sha1').update(content).digest('hex')
          await uploadFile(token, content, sha)
          const file = relative(output.root, path).split(sep).join('/')
          files.push({
            file: `.vercel/output/${file}`,
            sha,
            size: content.byteLength,
            mode,
          })
        }

        logger.debug('Files uploaded', { count: files.length })

        // 创建部署
        const deployment = await vercelFetch<{ id: string, url: string }>(
          token,
          '/v13/deployments?prebuilt=1',
          {
            method: 'POST',
            body: JSON.stringify({
              name: projectId,
              files,
              version: 2,
              project: projectId,
              projectSettings: { framework: null, buildCommand: '', installCommand: '' },
            }),
          },
        )

        if (!isVercelId(deployment.id)) {
          throw new Error(deployM('deploy_cloudResponseInvalid', {
            params: { service: 'Vercel' },
          }))
        }
        deploymentId = deployment.id
        if (typeof deployment.url !== 'string' || !/^[\w-]+(?:\.[\w-]+)+$/.test(deployment.url)) {
          throw new Error(deployM('deploy_cloudResponseInvalid', {
            params: { service: 'Vercel' },
          }))
        }
        const finalStatus = await pollDeploymentStatus(token, deploymentId)

        const result: DeployResult = {
          url: `https://${deployment.url}`,
          deploymentId,
          status: finalStatus,
          envVarsSet: [],
        }

        logger.info('Vercel deployment status confirmed', {
          deploymentId,
          url: result.url,
          status: finalStatus,
        })

        return core.ok(result)
      }
      catch (error) {
        logger.error('Vercel deployment failed', { projectId, deploymentId })
        if (deploymentId) {
          return core.err({
            ...toDeployError(HaiDeployError.DEPLOY_FAILED, 'deploy_vercelDeployFailed', error),
            ext: { vercelDeploymentId: deploymentId },
          })
        }
        return core.err(toDeployError(HaiDeployError.UPLOAD_FAILED, 'deploy_uploadFailed', error))
      }
    },
  }
}

// ─── 内部辅助 ───

/**
 * 查找已有的 Vercel 项目
 *
 * @param token - API Token
 * @param projectName - 项目名称
 * @returns 项目 ID，不存在时返回 null
 */
async function findExistingProject(token: string, projectName: string): Promise<string | null> {
  try {
    const project = await vercelFetch<{ id: string }>(token, `/v10/projects/${encodeURIComponent(projectName)}`)
    if (!isVercelId(project.id)) {
      throw new Error(deployM('deploy_cloudResponseInvalid', {
        params: { service: 'Vercel' },
      }))
    }
    return project.id
  }
  catch (error) {
    if (error instanceof VercelApiError && error.status === 404) {
      return null
    }
    throw error
  }
}

/**
 * 上传单个文件到 Vercel
 *
 * @param token - API Token
 * @param content - 文件内容
 * @param sha - 文件 SHA1 哈希
 */
async function uploadFile(token: string, content: Uint8Array, sha: string): Promise<void> {
  const url = `${VERCEL_API}/v2/files`
  const uploadContent = new Uint8Array(content)
  const response = await fetchDeployCloud(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      'x-vercel-digest': sha,
    },
    body: new Blob([uploadContent]),
  })
  await discardCloudBody(response)

  if (!response.ok && response.status !== 409) {
    // 409 表示文件已存在，可忽略
    throw new Error(deployM('deploy_fileUploadFailed', {
      params: {
        status: String(response.status),
      },
    }))
  }
}

/**
 * 轮询部署状态直到完成
 *
 * @param token - API Token
 * @param deploymentId - 部署 ID
 * @returns 最终状态
 */
async function pollDeploymentStatus(
  token: string,
  deploymentId: string,
): Promise<'ready' | 'building'> {
  for (let i = 0; i < MAX_POLL_ATTEMPTS; i++) {
    const deployment = await vercelFetch<{ readyState: string }>(
      token,
      `/v13/deployments/${deploymentId}`,
    )

    if (deployment.readyState === 'READY') {
      return 'ready'
    }
    if (['ERROR', 'CANCELED', 'DELETED'].includes(deployment.readyState)) {
      throw new Error(deployM('deploy_vercelStateFailed', {
        params: { state: deployment.readyState },
      }))
    }
    if (!['INITIALIZING', 'QUEUED', 'BUILDING'].includes(deployment.readyState)) {
      throw new Error(deployM('deploy_cloudResponseInvalid', {
        params: { service: 'Vercel' },
      }))
    }

    // 等待后重试
    if (i + 1 < MAX_POLL_ATTEMPTS)
      await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL))
  }

  // 超时仍在构建
  return 'building'
}
