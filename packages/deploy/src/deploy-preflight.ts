/** 只读校验由部署计划和执行共享，云资源开通前完成。 */
import type { DeployConfig } from './deploy-config.js'
import type { DeployAppOptions, ScanResult, ServiceType } from './deploy-types.js'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { core } from '@h-ai/core'
import { planSidecars, resolveSidecarOptions } from './container/deploy-container-compose.js'
import { readDeploymentArtifact } from './deploy-artifact.js'
import { validateComposeServices } from './deploy-config.js'
import { normalizeProjectName, resolveArtifactDirectory, resolveOutputDir, resolveProjectDirectory, usesDefaultMiddleware } from './deploy-functions.js'
import { deployM } from './deploy-i18n.js'
import { readLocalFile } from './deploy-local-file.js'
import { scanDeploymentApp } from './deploy-scanner.js'
import { HaiDeployError } from './deploy-types.js'
import { validateVercelOutput } from './providers/deploy-provider-vercel.js'

function restrictMiddleware(scan: ScanResult, options: DeployAppOptions): DeployAppOptions {
  const selected = options.selectedServices
  if (!options.skipMiddleware && !selected)
    return options
  const serviceModes = { ...options.serviceModes }
  const retained = new Set(scan.requiredServices.filter(service => options.skipMiddleware || !selected?.includes(service)))
  for (const service of retained)
    serviceModes[service] = 'keep'
  for (const { service, envPrefix } of scan.middlewares ?? []) {
    if (retained.has(service))
      serviceModes[envPrefix] = 'keep'
  }
  return { ...options, serviceModes }
}

/** 只为扫描确认且在本次发布范围内的默认连接开通云资源。 */
function provisioningServices(scan: ScanResult, options: DeployAppOptions): ServiceType[] {
  if (options.skipMiddleware)
    return []
  const selected = options.selectedServices
  return scan.requiredServices.filter(service => (!selected || selected.includes(service)) && usesDefaultMiddleware(scan, service, options))
}

const provisionKeys = {
  db: 'HAI_DB',
  cache: 'HAI_CACHE',
  storage: 'HAI_STORAGE',
  email: 'HAI_REACH_PROVIDERS',
  sms: 'HAI_REACH_PROVIDERS',
} as const

function plannedProvisioning(config: DeployConfig, services: ServiceType[]) {
  const names = new Map<string, string>()
  const variables: Record<string, string> = {}
  for (const service of Object.keys(provisionKeys) as Array<keyof typeof provisionKeys>) {
    const provisioner = config.services?.[service]
    if (provisioner && services.includes(service)) {
      variables[provisionKeys[service]] = 'planned'
      names.set(service, provisioner.provisioner)
    }
  }
  return { variables, names }
}

function invalidArtifact() {
  return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_artifactInvalid'))
}

/**
 * 解析环境身份、制品和服务范围。计划可以在尚未配置 SSH 的工作区检查离线包。
 * @param appDir - 扫描依赖及配置的应用目录。
 * @param config - 已校验的部署配置。
 * @param options - 环境和服务范围等调用选项。
 * @param mode - 计划或执行。执行模式的在线容器部署要求有效 SSH 配置。
 * @example 模块内部上下文
 * ```ts
 * async function inspect(config: DeployConfig) {
 *   const prepared = await prepareDeployment('/workspace/shop', config, { environment: 'prod' }, 'plan')
 *   return prepared.success ? prepared.data.projectName : undefined
 * }
 * ```
 */
export async function prepareDeployment(appDir: string, config: DeployConfig, options: DeployAppOptions = {}, mode: 'plan' | 'execute' = 'execute') {
  const modeName = options.environment ?? config.environment
  const scanned = scanDeploymentApp(appDir, { environment: modeName, envDir: options.envDir })
  if (!scanned.success)
    return scanned
  const { scan, environment } = scanned.data
  const directory = scan.appDir ?? appDir
  const root = resolveProjectDirectory(directory)
  const name = normalizeProjectName(scan.appName)
  const projectName = modeName === undefined
    ? name
    : normalizeProjectName(`${name}-${environment.environment}`)
  const normalized = {
    ...options,
    environment: modeName === undefined
      ? undefined
      : environment.environment,
  }
  const base = {
    directory,
    root,
    projectName,
    environment,
    scan,
  }
  if (config.provider.type === 'vercel') {
    if (options.bundleOnly)
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_bundleOnlyContainer'))
    if (options.selectedServices)
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_selectedContainerOnly'))
    if (scan.isSvelteKit && !scan.adapterInstalled) {
      return core.err(HaiDeployError.ADAPTER_MISSING, deployM('deploy_adapterMissing', {
        params: { adapter: '@sveltejs/adapter-vercel' },
      }))
    }
    const outputDir = resolveOutputDir(directory, 'vercel')
    const checked = validateVercelOutput(outputDir)
    if (!checked.success)
      return checked
    const effective = restrictMiddleware(scan, normalized)
    const services = provisioningServices(scan, effective)
    return core.ok({
      ...base,
      type: 'vercel' as const,
      outputDir,
      options: effective,
      services,
      provisioners: plannedProvisioning(config, services).names,
    })
  }
  if (mode === 'execute' && !options.bundleOnly && !config.provider.ssh)
    return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_sshRequired'))

  let artifactDir = options.artifactDir ?? resolveArtifactDirectory(directory)
  let artifact
  try {
    const pointer = join(artifactDir, 'latest')
    if (existsSync(pointer)) {
      const latest = readLocalFile(pointer, { maxBytes: 1024 }).toString('utf8').trim()
      if (!/^[a-z0-9][\w.+-]*$/i.test(latest))
        return invalidArtifact()
      artifactDir = join(artifactDir, latest)
    }
    artifact = await readDeploymentArtifact(artifactDir)
  }
  catch {
    return invalidArtifact()
  }
  const compose = validateComposeServices(config.container, artifact)
  if (!compose.success)
    return compose
  const selected = options.selectedServices ?? (artifact.partial
    ? artifact.images.map(image => image.name)
    : undefined)
  const effective = restrictMiddleware(scan, { ...normalized, selectedServices: selected })
  const services = provisioningServices(scan, effective)
  const planned = plannedProvisioning(config, services)
  const sidecarOptions = resolveSidecarOptions(scan, effective)
  const sidecar = planSidecars(directory, projectName, scan, planned.variables, sidecarOptions, config.container?.s3Engine, {
    dbPassword: '',
    storagePassword: '',
    ldapPassword: '',
  })
  if (selected) {
    const available = new Set<string>([
      ...artifact.images.map(image => image.name),
      ...Object.keys(sidecar.composeServices),
    ])
    const invalid = selected.find(name => !available.has(name))
    if (!selected.length || new Set(selected).size !== selected.length || invalid !== undefined) {
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_selectionInvalid', {
        params: { service: invalid ?? selected.join(', ') },
      }))
    }
  }
  return core.ok({
    ...base,
    type: 'docker-ssh' as const,
    artifact,
    artifactDir,
    options: effective,
    services,
    provisioners: planned.names,
    sidecar,
    sidecarOptions,
  })
}
