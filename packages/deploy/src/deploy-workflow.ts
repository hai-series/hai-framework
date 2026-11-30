import type { HaiResult, Logger } from '@h-ai/core'
import type { ContainerDeployProvider } from './container/deploy-container-types.js'
import type { DeployConfig } from './deploy-config.js'
import type { DeployProvider, ServiceProvisioner } from './deploy-internal-types.js'
import type { DeployFunctions, DeployRecoveryInfo, DeployResult, ProvisionResult, ServiceType } from './deploy-types.js'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { core } from '@h-ai/core'
import { generatedVariables, mergeEnvironmentLayers, saveDeploymentEnvironment } from './deploy-environment.js'
import { deployM } from './deploy-i18n.js'
import { mergeProvisionEnv } from './deploy-middleware-environment.js'
import { prepareDeployment } from './deploy-preflight.js'
import { getDeployRecovery, recoveryFailure } from './deploy-recovery.js'
import { HaiDeployError } from './deploy-types.js'

/**
 * 本次初始化通过认证的配置和 Provider。工作流中的异步操作共享这一份状态。
 * @example 模块内部上下文
 * ```ts
 * function selectedConfiguration(state: DeployWorkflowState): string {
 *   return state.config.provider.type
 * }
 * ```
 */
interface DeployWorkflowState {
  readonly config: DeployConfig
  readonly provider: DeployProvider | null
  readonly containerProvider: ContainerDeployProvider | null
  readonly provisioners: ReadonlyMap<ServiceType, ServiceProvisioner>
}

function configurationObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

/** 按原始配置引用排除部署管理凭据，避免按值删除独立的应用配置。 */
function appEnvironment(root: string, values: Record<string, string>): HaiResult<Record<string, string>> {
  const credentials = new Set<string>()
  const projectFile = join(root, 'hai.json')
  if (existsSync(projectFile)) {
    try {
      const project = configurationObject(JSON.parse(readFileSync(projectFile, 'utf8')))
      const deploy = configurationObject(project.deploy)
      const provider = configurationObject(deploy.provider)
      const ssh = configurationObject(provider.ssh)
      const references = [
        project.deploy,
        deploy.provider,
        provider.token,
        provider.ssh,
        ssh.password,
        ssh.identityFile,
        deploy.services,
      ]
      for (const service of Object.values(configurationObject(deploy.services))) {
        const config = configurationObject(service)
        references.push(service, config.apiKey, config.apiToken, config.accessKeyId, config.accessKeySecret, config.secretAccessKey)
      }
      for (const reference of references) {
        if (typeof reference === 'string') {
          for (const match of reference.matchAll(/\$\{([^:}]+)(?::[^}]*)?\}/g))
            credentials.add(match[1]!)
        }
      }
    }
    catch {
      return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_configFileInvalid', {
        params: { path: projectFile, line: '1' },
      }))
    }
  }
  return core.ok(Object.fromEntries(Object.entries(values).filter(([key]) => key !== 'HAI_DEPLOY'
    && !credentials.has(key) && !key.startsWith('HAI_CLI_') && (!key.startsWith('HAI_DEPLOY_') || key === 'HAI_DEPLOY_ENVIRONMENT'))))
}

/**
 * 编排已初始化的一份部署状态，调用期间保留其中的 Provider 和开通资源。
 * @param state - 已完成初始化的同一代状态。
 * @param logger - 用于记录部署流程的日志实例。
 * @example 模块内部上下文
 * ```ts
 * async function deployOrders(state: DeployWorkflowState, logger: Logger) {
 *   return await createDeployWorkflow(state, logger).deployApp('/workspace/orders')
 * }
 * ```
 */
export function createDeployWorkflow(state: DeployWorkflowState, logger: Logger): Pick<DeployFunctions, 'provisionAll' | 'deployApp'> {
  const workflow: Pick<DeployFunctions, 'provisionAll' | 'deployApp'> = {
    async provisionAll(projectName: string, services?: ServiceType[]): Promise<HaiResult<ProvisionResult[]>> {
      logger.info('Provisioning all services', { projectName, count: state.provisioners.size })
      const results: ProvisionResult[] = []

      for (const [serviceType, provisioner] of state.provisioners) {
        if (services && !services.includes(serviceType))
          continue
        logger.debug('Provisioning service', { serviceType, provisioner: provisioner.name })
        const provResult = await provisioner.provision(projectName)
        if (!provResult.success) {
          logger.error('Service provisioning failed', {
            serviceType,
            provisioner: provisioner.name,
            code: provResult.error.code,
          })
          return recoveryFailure(provResult.error, {
            projectName,
            stage: `provision:${serviceType}`,
            resources: [
              ...results.map(({ envVars: _envVars, ...resource }) => resource),
              ...(getDeployRecovery(provResult.error)?.resources ?? [
                {
                  serviceType,
                  provisionerName: provisioner.name,
                  resourceInfo: projectName,
                  resourceStatus: 'unknown' as const,
                },
              ]),
            ],
          })
        }
        results.push(provResult.data)
        logger.info('Service provisioned', { serviceType, provisioner: provisioner.name })
      }

      return core.ok(results)
    },

    async deployApp(appDir, options): Promise<HaiResult<DeployResult>> {
      logger.info('Starting deployment', { appDir, environment: options?.environment })
      const preflight = await prepareDeployment(appDir, state.config, options)
      if (!preflight.success)
        return preflight
      const prepared = preflight.data
      const { directory, root, projectName, scan, environment } = prepared
      const effective = prepared.options
      const appEnv = appEnvironment(root, environment.values)
      if (!appEnv.success)
        return appEnv

      const services = prepared.services
      const provisioned = services.length
        ? await workflow.provisionAll(projectName, services)
        : core.ok<ProvisionResult[]>([])
      if (!provisioned.success)
        return provisioned
      const provisionEnv = mergeProvisionEnv(provisioned.data, scan, effective)

      if (prepared.type === 'docker-ssh' && state.containerProvider) {
        return state.containerProvider.deploy({
          appDir: directory,
          artifact: prepared.artifact,
          artifactDir: prepared.artifactDir,
          projectName,
          scan,
          environment,
          provisionEnv,
          appEnv: appEnv.data,
          options: effective,
        })
      }
      if (prepared.type !== 'vercel' || !state.provider)
        return core.err(HaiDeployError.CONFIG_ERROR, deployM('deploy_artifactInvalid'))
      const provider = state.provider
      const recovery: DeployRecoveryInfo = {
        projectName,
        stage: 'provision',
        resources: provisioned.data.map(({ envVars: _envVars, ...resource }) => resource),
      }
      const replacedPrefixes = Object.keys(provisionEnv)
      if (effective.environment && replacedPrefixes.length) {
        const saved = saveDeploymentEnvironment(environment, provisionEnv, { replace: replacedPrefixes })
        if (!saved.success)
          return recoveryFailure(saved.error, { ...recovery, stage: 'save-env' })
      }
      const allEnvVars = generatedVariables(mergeEnvironmentLayers([appEnv.data, provisionEnv]))
      const project = await provider.createProject(projectName)
      if (!project.success)
        return recoveryFailure(project.error, { ...recovery, stage: 'create-project' })
      const projectId = project.data
      recovery.platformProjectId = projectId
      if (Object.keys(allEnvVars).length > 0) {
        const envResult = await provider.setEnvVars(projectId, allEnvVars, replacedPrefixes)
        if (!envResult.success)
          return recoveryFailure(envResult.error, { ...recovery, stage: 'set-env' })
      }
      const deployed = await provider.deploy(projectId, prepared.outputDir)
      if (!deployed.success)
        return recoveryFailure(deployed.error, { ...recovery, stage: 'deploy' })
      const result: DeployResult = {
        ...deployed.data,
        envVarsSet: Object.keys(allEnvVars),
      }
      logger.info('Deployment status received', { deploymentId: result.deploymentId, status: result.status })
      return core.ok(result)
    },
  }
  return workflow
}
