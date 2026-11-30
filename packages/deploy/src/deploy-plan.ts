/** 只读部署预检；inspectRemote 仅通过 SSH 读取成功基线，不执行目标写入。 */
import type { DeployConfigInput } from './deploy-config.js'
import type { DeployAppOptions } from './deploy-types.js'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { core } from '@h-ai/core'
import { z } from 'zod'
import { shellArgument } from './container/deploy-scripts.js'
import { createSshExecutor } from './container/deploy-ssh.js'
import { DeploymentArtifactSchema } from './deploy-artifact.js'
import { DeployConfigSchema, deploymentOrigin } from './deploy-config.js'
import { deployM } from './deploy-i18n.js'
import { prepareDeployment } from './deploy-preflight.js'
import { HaiDeployError } from './deploy-types.js'

/**
 * 查看与执行入口相同的扫描、环境、项目身份和制品校验结果。远端 current 只报告为待执行时核验。
 * 输出 root 是工程根，serviceDir 是读取运行配置、扫描依赖的部署服务目录。
 * @example
 * ```ts
 * import { deploy } from '@h-ai/deploy'
 * const plan = await deploy.createDeploymentPlan('/workspace/shop', { provider: { type: 'docker-ssh', expose: { hostPort: 8080 } } }, { environment: 'prod' })
 * ```
 */
export async function createDeploymentPlan(appDir: string, input: DeployConfigInput, options: DeployAppOptions & { inspectRemote?: boolean } = {}) {
  const parsed = DeployConfigSchema.safeParse(input)
  if (!parsed.success) {
    const fields = parsed.error.issues.map(issue => issue.path.join('.')).filter(Boolean)
    return core.err({
      ...HaiDeployError.CONFIG_ERROR,
      message: deployM('deploy_configError', {
        params: {
          error: fields.join(', '),
        },
      }),
      ext: { fields },
    })
  }
  const config = parsed.data
  const preparation = await prepareDeployment(appDir, config, options, 'plan')
  if (!preparation.success)
    return preparation
  const prepared = preparation.data
  const { scan: app, directory, environment, root, projectName } = prepared
  const provider = config.provider
  const artifact = prepared.type === 'docker-ssh'
    ? prepared.artifact
    : undefined
  try {
    let images: string[]
    if (artifact) {
      images = [
        ...new Set([
          artifact.primaryService,
          ...(artifact.hasWeb
            ? ['web']
            : []),
        ]),
      ]
    }
    else {
      // 平台部署没有 OCI 制品时，仍使用工程显式声明的角色，不能把静态或 SSR 站点改叫后端。
      const file = join(root, 'hai.json')
      const project = existsSync(file)
        ? z.object({
            build: z.object({
              images: z.array(z.object({ name: DeploymentArtifactSchema.shape.primaryService })).min(1).max(2).refine(items => new Set(items.map(item => item.name)).size === items.length).optional(),
            }).optional(),
          }).parse(JSON.parse(readFileSync(file, 'utf8')))
        : undefined
      images = project?.build?.images?.map(image => image.name) ?? [
        app.isSvelteKit ? 'web' : 'serv',
      ]
    }
    const middlewares = (app.middlewares ?? []).filter(item => ![
      'sqlite',
      'local',
      'memory',
      'disabled',
      'console',
      'lancedb',
    ].includes(item.backend))
    const available = [
      ...new Set([
        ...images,
        ...app.requiredServices,
      ]),
    ]
    const requested = prepared.options.selectedServices ?? available
    const remoteDirectory = provider.type === 'docker-ssh'
      ? `${provider.remote.baseDir}/${projectName}`
      : undefined
    const baseline = {
      required: prepared.options.selectedServices !== undefined,
      state: 'not-inspected',
      current: remoteDirectory
        ? `${remoteDirectory}/current`
        : undefined,
      release: undefined as string | undefined,
    }
    if (options.inspectRemote) {
      if (provider.type !== 'docker-ssh' || !provider.ssh || !remoteDirectory)
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_sshRequired'))
      // 仅读取 current 和成功发布目录；不能创建目录、锁、凭据或触发恢复。
      const command = [
        'set -eu',
        `root=${shellArgument(remoteDirectory)}`,
        'if [ -e "$root/current" ] || [ -L "$root/current" ]; then',
        '  test -f "$root/current" || exit 2',
        '  test ! -L "$root/current"',
        '  id=$(head -c 129 "$root/current")',
        '  case "$id" in \'\'|.|..|*[!a-zA-Z0-9._-]*) exit 2;; esac',
        `  test "\${#id}" -le 128`,
        '  test -f "$root/releases/$id/.hai/compose.json" || exit 3',
        '  test ! -L "$root/releases/$id/.hai/compose.json"',
        '  printf "%s" "$id"',
        'fi',
      ].join('\n')
      const result = await createSshExecutor(provider.ssh).exec(command, { timeoutMs: 15000, maxCaptureChars: 1024 })
      const release = result.success
        ? result.data.stdout.trim()
        : ''
      if (!result.success || result.data.stdoutTruncated || (release && (!/^[\w.-]{1,128}$/.test(release) || release === '.' || release === '..'))) {
        baseline.state = 'unavailable'
      }
      else {
        baseline.state = release ? 'verified' : 'missing'
        baseline.release = release || undefined
      }
    }
    const configFiles = [
      '.env',
      '.env.local',
      `.env.${environment.environment}`,
      `.env.${environment.environment}.local`,
    ].map(name => join(environment.envDir, name)).filter(existsSync)
    const configDirectory = join(directory, 'config')
    if (existsSync(configDirectory))
      configFiles.push(...readdirSync(configDirectory, { withFileTypes: true }).filter(entry => entry.isFile() && /\.ya?ml$/i.test(entry.name)).map(entry => join(configDirectory, entry.name)).sort())
    const effective = prepared.type === 'docker-ssh'
      ? prepared.sidecarOptions
      : prepared.options
    const sidecar = prepared.type === 'docker-ssh'
      ? prepared.sidecar
      : undefined
    const provisioners = prepared.provisioners
    const https = provider.type === 'docker-ssh'
      ? provider.expose.https
      : undefined
    const publicUrl = provider.type === 'docker-ssh'
      ? provider.expose.publicUrl
      : undefined
    const gateway = !!artifact && !(artifact.primaryService === 'serv' && artifact.hasWeb)
      && (app.isSvelteKit || sidecar?.services.includes('storage') || (artifact.primaryService === 'serv' && Boolean(https || publicUrl)))
    if (gateway && artifact.primaryService === 'web' && !app.isSvelteKit)
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_storageBackendRequired'))
    const selected = artifact && !baseline.required
      ? [
          ...images,
          ...Object.keys(sidecar?.composeServices ?? {}),
        ]
      : [...requested]
    if (gateway) {
      available.push('gateway')
      if (!baseline.required)
        selected.push('gateway')
    }
    if (https?.type === 'letsencrypt') {
      available.push('certbot')
      if (!baseline.required)
        selected.push('certbot')
    }
    const services = Object.entries(sidecar?.composeServices ?? {}).filter(([name]) => selected.includes(name))
    return core.ok({
      projectName,
      root,
      serviceDir: directory,
      environment: environment.environment,
      target: provider.type === 'docker-ssh'
        ? {
            provider: provider.type,
            host: provider.ssh?.host,
            port: provider.ssh?.port,
            directory: remoteDirectory,
            runtime: provider.remote.runtime,
            dockerMode: provider.remote.dockerMode,
            hostAddress: provider.expose.hostAddress,
            hostPort: provider.expose.hostPort,
            publicUrl: publicUrl
              ? deploymentOrigin(provider)
              : undefined,
            https: https
              ? { type: https.type, domain: https.domain, port: https.port }
              : undefined,
          }
        : { provider: provider.type },
      artifact: prepared.type === 'docker-ssh'
        ? {
            directory: prepared.artifactDir,
            version: prepared.artifact.appVersion,
            buildId: prepared.artifact.buildId,
            verified: true,
            images: prepared.artifact.images.map(image => ({ name: image.name, reference: image.imageRef, sha256: image.sha256 })),
          }
        : undefined,
      selected,
      retained: available.filter(name => !selected.includes(name)),
      containers: provider.type === 'docker-ssh'
        ? [
            ...selected.filter(name => images.includes(name) || name === 'gateway').map(name => `hai-${projectName}-${name}`),
            ...services.flatMap(([, service]) => typeof service.container_name === 'string'
              ? [service.container_name]
              : []),
          ]
        : [],
      composeManagedServices: [
        ...services.filter(([, service]) => typeof service.container_name !== 'string').map(([name]) => name),
        ...(selected.includes('certbot')
          ? ['certbot']
          : []),
      ],
      logicalVolumes: Object.keys(sidecar?.volumes ?? {}),
      middleware: middlewares.map(item => ({
        service: item.service,
        backend: item.backend,
        configuration: item.envPrefix,
        action: requested.includes(item.service)
          ? effective.serviceModes?.[item.envPrefix] ?? effective.serviceModes?.[item.service] ?? 'default'
          : 'keep',
        provisioner: provisioners.get(item.service),
      })),
      configuration: {
        files: [
          join(root, 'hai.json'),
          ...configFiles,
        ].filter(existsSync),
        environmentKeys: Object.keys(environment.values).sort(),
      },
      baseline,
      recovery: {
        releases: remoteDirectory
          ? `${remoteDirectory}/releases`
          : undefined,
        point: baseline.release ?? 'previous-successful-release',
        preservesVolumes: true,
        databaseRollback: false,
      },
    })
  }
  catch {
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_artifactInvalid'))
  }
}
