/**
 * @h-ai/deploy — Aliyun SMS Provisioner
 *
 * 准备阿里云短信运行配置。签名与模板在控制台准备，本开通器检查本地凭证字段是否齐全。
 * @module deploy-provisioner-aliyun
 */

import type { HaiResult } from '@h-ai/core'
import type { ServiceProvisioner } from '../deploy-internal-types.js'
import type { ProvisionResult } from '../deploy-types.js'
import { core } from '@h-ai/core'
import { deployM } from '../deploy-i18n.js'
import { HaiDeployError } from '../deploy-types.js'

const logger = core.logger.child({ module: 'deploy', scope: 'provisioner-aliyun' })

/**
 * 创建 Aliyun SMS Provisioner
 * 工厂返回内部接口；认证与开通调用必须逐次检查 HaiResult，返回的连接凭据不能直接记录。
 * @returns ServiceProvisioner 实例
 * @example 模块内部上下文
 * ```ts
 * const accessKeyId = process.env.HAI_DEPLOY_SERVICES_SMS_ACCESSKEYID
 * if (!accessKeyId) throw new Error('Provide HAI_DEPLOY_SERVICES_SMS_ACCESSKEYID privately')
 * const accessKeySecret = process.env.HAI_DEPLOY_SERVICES_SMS_ACCESSKEYSECRET
 * if (!accessKeySecret) throw new Error('Provide HAI_DEPLOY_SERVICES_SMS_ACCESSKEYSECRET privately')
 * const signName = process.env.HAI_DEPLOY_SERVICES_SMS_SIGNNAME
 * if (!signName) throw new Error('Provide HAI_DEPLOY_SERVICES_SMS_SIGNNAME privately')
 * const provisioner = createAliyunProvisioner()
 * const authenticated = await provisioner.authenticate({ accessKeyId, accessKeySecret, signName })
 * if (!authenticated.success) throw new Error(authenticated.error.message)
 * const result = await provisioner.provision('shop')
 * if (!result.success) throw new Error(result.error.message)
 * const status = result.data.resourceStatus
 * ```
 */
export function createAliyunProvisioner(): ServiceProvisioner {
  let accessKey: string | null = null
  let secretKey: string | null = null
  let signName = ''

  return {
    name: 'aliyun',
    serviceType: 'sms',

    async authenticate(credentials: Record<string, string>): Promise<HaiResult<string>> {
      logger.debug('Checking Aliyun SMS configuration')
      try {
        const akId = credentials.accessKeyId ?? credentials.access_key_id ?? credentials.access_key ?? ''
        const akSecret = credentials.accessKeySecret ?? credentials.access_key_secret ?? credentials.secret_key ?? ''

        if (!akId || !akSecret || !credentials.signName) {
          throw new Error(deployM('deploy_credentialMissing', {
            params: { fields: 'accessKeyId, accessKeySecret, signName' },
          }))
        }

        accessKey = akId
        secretKey = akSecret
        signName = credentials.signName
        logger.info('Aliyun SMS configuration is ready')
        return core.ok(akId)
      }
      catch (error) {
        logger.error('Aliyun SMS configuration is incomplete', { error })
        return core.err(
          HaiDeployError.AUTH_FAILED,
          deployM('deploy_authFailed', {
            params: {
              error: error instanceof Error
                ? error.message
                : String(error),
            },
          }),
          error,
        )
      }
    },

    async provision(_appName: string): Promise<HaiResult<ProvisionResult>> {
      if (!accessKey || !secretKey) {
        return core.err(
          HaiDeployError.AUTH_REQUIRED,
          deployM('deploy_authRequired'),
        )
      }

      logger.debug('Provisioning Aliyun SMS service')

      // 沿用控制台已配置的签名和模板，仅准备运行环境变量。
      return core.ok({
        serviceType: 'sms',
        provisionerName: 'aliyun',
        resourceStatus: 'reused',
        envVars: {
          HAI_REACH_PROVIDERS: JSON.stringify([
            {
              name: 'sms',
              type: 'aliyun-sms',
              accessKeyId: accessKey,
              accessKeySecret: secretKey,
              signName,
            },
          ]),
        },
        resourceInfo: 'aliyun:verify-only',
      })
    },
  }
}
