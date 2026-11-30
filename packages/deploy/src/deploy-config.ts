/**
 * @h-ai/deploy — 部署配置 Schema
 *
 * 本文件定义部署模块的 Zod Schema 和配置类型；错误定义位于 deploy-types.ts。
 * @module deploy-config
 */

import type { HaiResult } from '@h-ai/core'
import type { DeploymentArtifact } from './deploy-artifact.js'
import { core } from '@h-ai/core'
import { z } from 'zod'
import { deployM } from './deploy-i18n.js'
import { HaiDeployError } from './deploy-types.js'

// ─── Provider 配置 Schema ───

/** Vercel 部署平台配置 */
const VercelProviderConfigSchema = z.object({
  type: z.literal('vercel'),
  token: z.string().min(1, deployM('deploy_configTokenRequired')),
})

/** SSH 连接配置（docker-ssh Provider 使用 OpenSSH 客户端连接远程主机） */
const SshConfigSchema = z.object({
  /** 远程主机地址或 ~/.ssh/config 中的 Host 别名 */
  host: z.string().regex(/^[a-z0-9][a-z0-9.:-]*$/i),
  /** SSH 端口 */
  port: z.number().int().min(1).max(65535).default(22),
  /** SSH 用户名 */
  username: z.string().regex(/^[a-z_][\w-]*$/i),
  /** 认证方式；省略时非空 password 使用密码，否则保留私钥/agent；显式 key 忽略残留密码。 */
  auth: z.enum(['key', 'password']).optional(),
  /** SSH 密码（保留原值）；密码方式必须非空、无 CR/LF/NUL，UTF-8 不超过 1023 字节。 */
  password: z.string().optional(),
  /** 私钥文件路径（省略时使用 ssh-agent 或 ~/.ssh 默认密钥） */
  identityFile: z.string().min(1).optional(),
  /** known_hosts 文件路径（省略时使用默认；配合 CI/临时环境隔离主机指纹） */
  knownHostsFile: z.string().min(1).optional(),
  /** 严格主机密钥校验，默认开启（true→accept-new 首次信任并拒绝变更；false→关闭校验） */
  strictHostKeyChecking: z.boolean().default(true),
  /** 连接超时（秒） */
  connectTimeoutSeconds: z.number().int().positive().default(10),
}).superRefine((ssh, context) => {
  // 未启用的旧密码不影响显式 key；空串不改变省略 auth 时的原有默认行为。
  if (ssh.auth === 'key' || (ssh.auth === undefined && !ssh.password))
    return
  if (!ssh.password || /[\r\n\0]/.test(ssh.password) || new TextEncoder().encode(ssh.password).length > 1023) {
    context.addIssue({
      code: 'custom',
      path: ['password'],
      message: deployM('deploy_sshPasswordInvalid'),
    })
  }
})

/** 入口域名同时用于证书校验、Nginx 与公开 URL，禁止配置指令或路径。 */
const HttpsDomainSchema = z.string().max(253).regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i).refine(value => !value.includes('..'))
const httpsOptions = {
  /** 公开访问域名；同时用于证书身份校验和 Nginx 入口。 */
  domain: HttpsDomainSchema.describe('HTTPS 公开域名；证书必须匹配该域名'),
  /** HTTPS 宿主端口，与 HTTP 端口不同。 */
  port: z.number().int().min(1).max(65535).default(443).describe('HTTPS 宿主端口，默认 443，须与 HTTP 端口不同'),
  /** 是否将普通 HTTP 请求跳转到 HTTPS。 */
  redirectHttp: z.boolean().default(true).describe('普通 HTTP 请求是否以 308 跳转至 HTTPS，健康检查和 ACME 挑战除外'),
}
const HttpsConfigSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('files'),
    ...httpsOptions,
    /** 相对于工程根或绝对路径的 PEM 完整证书链及未加密私钥。 */
    certificateFile: z.string().min(1).describe('PEM 完整证书链路径，相对工程根或绝对路径；打包时复制到私有发布目录'),
    privateKeyFile: z.string().min(1).describe('未加密 PEM 私钥路径，相对工程根或绝对路径；必须与证书匹配'),
  }),
  z.object({
    type: z.literal('letsencrypt'),
    ...httpsOptions,
    domain: HttpsDomainSchema.refine(value => value.includes('.') && !/^\d+(?:\.\d+){3}$/.test(value)).describe('Let’s Encrypt 单个公网域名，使用 HTTP-01，不支持 IP 或通配符'),
    email: z.email().describe('Let’s Encrypt 账号联系邮箱'),
    /** 使用者须明确同意 Let's Encrypt 的服务条款。 */
    acceptTerms: z.literal(true).describe('明确同意 Let’s Encrypt 服务条款后才可设置为 true'),
  }),
])

/** 外部入口只接受 HTTPS origin；制品决定 Web 路径。 */
const PublicUrlSchema = z.string().max(300).refine((value) => {
  if (/\s/.test(value) || !/^https:\/\/(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?\/?$/i.test(value) || !URL.canParse(value))
    return false
  const url = new URL(value)
  return url.port !== '0' && (url.hostname.startsWith('[') || HttpsDomainSchema.safeParse(url.hostname).success)
}, deployM('deploy_publicUrlInvalid'))

/** HTTP 监听与可选 HTTPS 入口；外部网关使用独立的内部绑定。 */
const PortExposeSchema = z.object({
  type: z.literal('port').default('port'),
  /** 容器内监听端口（adapter-node 默认 3000） */
  containerPort: z.number().int().min(1).max(65535).default(3000),
  /** 宿主机映射端口 */
  hostPort: z.number().int().min(1).max(65535),
  /** 外部网关专用的宿主绑定 IP，例如同机网关使用 127.0.0.1。 */
  hostAddress: z.union([
    z.ipv4(),
    z.ipv6(),
  ]).optional().describe('外部 HTTPS 网关访问的宿主 IPv4 或 IPv6 地址，与 publicUrl 一起配置'),
  /** 由外部网关提供 TLS 的公开 HTTPS origin。 */
  publicUrl: PublicUrlSchema.optional().describe('外部网关的公开 HTTPS 地址，仅填写 origin，例如 https://app.example.com'),
  /** 由 Hai 管理的 HTTPS：已有 PEM 文件或官方 Certbot 自动申请续期。 */
  https: HttpsConfigSchema.optional().describe('由 Hai 管理的 HTTPS 入口，files 使用已有证书，letsencrypt 使用官方 Certbot；与 publicUrl 互斥'),
}).superRefine((expose, context) => {
  if (expose.https && (expose.https.port === expose.hostPort || (expose.https.type === 'letsencrypt' && expose.hostPort !== 80))) {
    context.addIssue({
      code: 'custom',
      path: ['https'],
      message: deployM('deploy_httpsPortsInvalid'),
    })
  }
  const { hostAddress, https, publicUrl } = expose
  const address = hostAddress && `http://${formatDeploymentHost(hostAddress)}`
  const bindHost = address && URL.canParse(address)
    ? new URL(address).hostname
    : undefined
  if ((publicUrl && (!bindHost || ['0.0.0.0', '[::]', '[::ffff:0:0]'].includes(bindHost))) || (hostAddress && !publicUrl)) {
    context.addIssue({
      code: 'custom',
      path: ['hostAddress'],
      message: deployM('deploy_hostAddressInvalid'),
    })
  }
  if (publicUrl && https) {
    context.addIssue({
      code: 'custom',
      path: ['publicUrl'],
      message: deployM('deploy_publicUrlConflict'),
    })
  }
})

/** docker-ssh 部署平台配置 */
const DockerSshProviderConfigSchema = z.object({
  type: z.literal('docker-ssh'),
  /** SSH 连接参数 */
  ssh: SshConfigSchema.optional(),
  /** 远程主机运行参数 */
  remote: z.object({
    /** 远程应用根目录 */
    baseDir: z.string().regex(/^\/[\w/. -]+$/).refine(value => !value.split('/').includes('..')).default('/opt/hai/apps'),
    /** 远程容器运行时（auto 优先 podman） */
    runtime: z.enum(['auto', 'docker', 'podman']).default('auto'),
    /** 显式选择 SSH 用户本机的 Rootless Docker 服务。 */
    dockerMode: z.enum(['default', 'rootless']).optional().describe('Docker 连接模式；rootless 需要 runtime=docker，省略使用现有本机引擎规则'),
  }).default({ baseDir: '/opt/hai/apps', runtime: 'auto' }),
  /** 应用暴露方式 */
  expose: PortExposeSchema,
  /** Nginx 前方可信负载均衡的 IP/CIDR；省略时不接受外部转发头。 */
  trustedEdgeProxies: z.array(z.union([
    z.ipv4(),
    z.ipv6(),
    z.cidrv4(),
    z.cidrv6(),
  ])).max(1000).optional(),
}).superRefine(({ remote }, context) => {
  if (remote.dockerMode === 'rootless' && remote.runtime !== 'docker') {
    context.addIssue({
      code: 'custom',
      path: ['remote', 'dockerMode'],
      message: deployM('deploy_dockerModeInvalid'),
    })
  }
})

/**
 * 部署平台配置联合类型（后续可扩展更多平台）
 * 按 type 区分 Vercel 与 docker-ssh；仅校验配置形状，不验证远端连通性或云凭据。
 * @example
 * ```ts
 * import { ProviderConfigSchema } from '@h-ai/deploy'
 * const result = ProviderConfigSchema.safeParse({ type: 'docker-ssh', expose: { hostPort: 8080 } })
 * if (!result.success) throw new Error('Invalid deployment provider')
 * const provider = result.data
 * ```
 */
export const ProviderConfigSchema = z.discriminatedUnion('type', [
  VercelProviderConfigSchema,
  DockerSshProviderConfigSchema,
])

/**
 * SSH 连接配置（parse 后）
 * 这是 Schema 解析后的类型，默认字段已必填；auth 省略时非空密码选择 password，否则使用 ssh-agent/默认密钥；显式 key 忽略残留 password。
 * @example
 * ```ts
 * import type { SshConfig } from '@h-ai/deploy'
 * const config: SshConfig = { host: 'deploy.example.net', username: 'deploy', port: 22, strictHostKeyChecking: true, connectTimeoutSeconds: 10 }
 * ```
 */
export type SshConfig = z.infer<typeof SshConfigSchema>

/**
 * 端口暴露配置（parse 后）
 * @example
 * ```ts
 * import type { PortExposeConfig } from '@h-ai/deploy'
 * const ports: PortExposeConfig = { type: 'port', hostPort: 8080, containerPort: 3000 }
 * ```
 */
export type PortExposeConfig = z.infer<typeof PortExposeSchema>

/**
 * docker-ssh 部署平台配置（parse 后）
 * SSH 可省略用于离线打包；真正在线发布必须提供 SSH 配置。
 * @example
 * ```ts
 * import type { DockerSshProviderConfig } from '@h-ai/deploy'
 * const provider: DockerSshProviderConfig = { type: 'docker-ssh', remote: { baseDir: '/opt/hai/apps', runtime: 'auto' }, expose: { type: 'port', hostPort: 8080, containerPort: 3000 } }
 * ```
 */
export type DockerSshProviderConfig = z.infer<typeof DockerSshProviderConfigSchema>

/**
 * 格式化 URL 或端口映射里的字面地址，IPv6 用方括号。
 * @param host - 域名、IPv4 或未加方括号的 IPv6 地址。
 * @returns 可拼接端口的地址。
 * @example 模块内部上下文
 * ```ts
 * const origin = `http://${formatDeploymentHost('2001:db8::42')}:8080`
 * ```
 */
export function formatDeploymentHost(host: string): string {
  return host.includes(':')
    ? `[${host}]`
    : host
}

/**
 * 从目标配置得到 CLI 与 SDK 共用的公开入口。
 * @param config - 已校验的 Docker SSH 部署配置。
 * @param config.expose - 公开地址、HTTPS 和监听端口设置。
 * @param config.ssh - 可选 SSH 主机，未提供公开入口时用作默认地址。
 * @returns 可用于访问应用的 origin。
 * @example 模块内部上下文
 * ```ts
 * const origin = deploymentOrigin({
 *   type: 'docker-ssh',
 *   remote: { baseDir: '/opt/hai/apps', runtime: 'auto' },
 *   expose: {
 *     type: 'port',
 *     hostAddress: '127.0.0.1',
 *     hostPort: 8080,
 *     containerPort: 3000,
 *     publicUrl: 'https://app.example.com',
 *   },
 * })
 * ```
 */
export function deploymentOrigin({ expose, ssh }: DockerSshProviderConfig): string {
  if (expose.publicUrl)
    return new URL(expose.publicUrl).origin
  if (expose.https) {
    const { domain, port } = expose.https
    return `https://${domain}${port === 443
      ? ''
      : `:${port}`}`
  }
  return `http://${formatDeploymentHost(ssh?.host ?? 'SERVER_HOST')}:${expose.hostPort}`
}

// ─── Provisioner 配置 Schema ───

/** Neon PostgreSQL 服务配置 */
const NeonServiceSchema = z.object({
  provisioner: z.literal('neon'),
  apiKey: z.string().min(1),
})

/** Upstash Redis 服务配置 */
const UpstashServiceSchema = z.object({
  provisioner: z.literal('upstash'),
  email: z.string().email(),
  apiKey: z.string().min(1),
})

/** Cloudflare R2 存储服务配置 */
const R2ServiceSchema = z.object({
  provisioner: z.literal('cloudflare-r2'),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
  accountId: z.string().min(1),
  apiToken: z.string().min(1),
})

/** Resend 邮件服务配置 */
const ResendServiceSchema = z.object({
  provisioner: z.literal('resend'),
  from: z.string().email(),
  apiKey: z.string().min(1),
})

/** 阿里云短信服务配置 */
const AliyunSmsServiceSchema = z.object({
  provisioner: z.literal('aliyun'),
  signName: z.string().min(1),
  accessKeyId: z.string().min(1),
  accessKeySecret: z.string().min(1),
})

/** 基础设施服务配置 */
const ServicesConfigSchema = z.object({
  db: z.discriminatedUnion('provisioner', [NeonServiceSchema]).optional(),
  cache: z.discriminatedUnion('provisioner', [UpstashServiceSchema]).optional(),
  storage: z.discriminatedUnion('provisioner', [R2ServiceSchema]).optional(),
  email: z.discriminatedUnion('provisioner', [ResendServiceSchema]).optional(),
  sms: z.discriminatedUnion('provisioner', [AliyunSmsServiceSchema]).optional(),
}).optional()

/**
 * 从开通器实际 Schema 获取表单字段，避免 CLI 再维护凭据清单。
 * @param provisioner - 开通器标识。
 * @returns 对应配置字段名，不含判别字段。
 * @example 模块内部上下文
 * ```ts
 * const fields = provisionerFields('neon') // ['apiKey']
 * ```
 */
export function provisionerFields(provisioner: string): string[] {
  const schema = [
    NeonServiceSchema,
    UpstashServiceSchema,
    R2ServiceSchema,
    ResendServiceSchema,
    AliyunSmsServiceSchema,
  ].find(item => item.shape.provisioner.value === provisioner)
  return schema
    ? Object.keys(schema.shape).filter(name => name !== 'provisioner')
    : []
}

// ─── 完整配置 Schema ───

const reservedComposeHosts = new Set([
  'localhost',
  'serv',
  'web',
  'gateway',
  'certbot',
  'db',
  'cache',
  'storage',
  'vecdb',
  'ldap',
  'email',
  'sms',
])
const composeHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i

/** 仅开放逐项验证过的 Compose 服务字段，部署仍负责服务拓扑及镜像身份。 */
const ComposeServiceConfigSchema = z.strictObject({
  /** 容器内的主机名到 IPv4 或 IPv6 地址映射，不能覆盖框架内部服务名。 */
  extra_hosts: z.record(z.string(), z.union([
    z.ipv4(),
    z.ipv6(),
  ], {
    error: () => deployM('deploy_composeHostAddressInvalid'),
  })).superRefine((hosts, ctx) => {
    const seen = new Set<string>()
    for (const host of Object.keys(hosts)) {
      const key = host.toLowerCase()
      if (host.length > 253 || !composeHostname.test(host)) {
        ctx.addIssue({
          code: 'custom',
          message: deployM('deploy_composeHostnameInvalid'),
        })
      }
      else if (reservedComposeHosts.has(key) || seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: [host],
          message: deployM('deploy_composeHostnameConflict'),
        })
      }
      seen.add(key)
    }
  }).optional(),
})

/**
 * 部署模块完整配置 Schema
 * @example
 * ```ts
 * import { DeployConfigSchema } from '@h-ai/deploy'
 * const parsed = DeployConfigSchema.safeParse({ environment: 'prod', provider: { type: 'docker-ssh', expose: { hostPort: 8080 } } })
 * if (!parsed.success) throw new Error('Invalid deployment configuration')
 * const baseDir = parsed.data.provider.type === 'docker-ssh' ? parsed.data.provider.remote.baseDir : undefined
 * ```
 */
export const DeployConfigSchema = z.object({
  /** 部署环境文件模式；dev/test/prod 或自定义模式，禁止 local/example。 */
  environment: z.string().regex(/^[a-z0-9][\w-]*$/i).refine(value => !['local', 'example'].includes(value.toLowerCase())).optional(),
  provider: ProviderConfigSchema,
  services: ServicesConfigSchema,
  /** Docker Compose 部署参数；构建配置位于项目 hai.json.build。 */
  container: z.object({
    /** 自建 S3 服务实现；协议仍为 storage.type=s3。 */
    s3Engine: z.enum(['rustfs', 'minio']).default('rustfs'),
    /** 以项目镜像角色为单位附加 Compose 运行参数。 */
    compose: z.strictObject({
      /** 按已构建项目的镜像角色分别设置容器扩展。 */
      services: z.strictObject({
        /** API 后端容器的 Compose 扩展。 */
        serv: ComposeServiceConfigSchema.optional(),
        /** Web 容器的 Compose 扩展。 */
        web: ComposeServiceConfigSchema.optional(),
      }),
    }).optional(),
  }).optional(),
}).refine(config => !config.container?.compose || config.provider.type === 'docker-ssh', {
  path: ['container', 'compose'],
  error: () => deployM('deploy_composeProviderRequired'),
})

/**
 * 计划与打包按制品的完整拓扑校验角色，部分构建中缺少的镜像仍可保留其配置。
 * @example
 * ```ts
 * import { validateComposeServices } from './deploy-config.js'
 * const result = validateComposeServices(
 *   { s3Engine: 'rustfs', compose: { services: { web: { extra_hosts: { 'api.internal': '192.0.2.10' } } } } },
 *   { primaryService: 'serv', hasWeb: true },
 * )
 * if (!result.success) throw new Error(result.error.message)
 * ```
 */
export function validateComposeServices(container: DeployConfig['container'], artifact: Pick<DeploymentArtifact, 'primaryService' | 'hasWeb'>): HaiResult<void> {
  const services = container?.compose?.services
  const unavailable = services?.serv && artifact.primaryService !== 'serv'
    ? 'serv'
    : services?.web && !artifact.hasWeb
      ? 'web'
      : undefined
  if (!unavailable)
    return core.ok(undefined)
  const field = `deploy.container.compose.services.${unavailable}`
  return core.err({
    ...HaiDeployError.CONFIG_ERROR,
    message: deployM('deploy_composeServiceUnavailable', {
      params: { field },
    }),
    ext: {
      fields: [field],
    },
  })
}

/**
 * 部署配置类型（parse 后）
 * @example
 * ```ts
 * import type { DeployConfig } from '@h-ai/deploy'
 * const config: DeployConfig = { environment: 'prod', provider: { type: 'docker-ssh', remote: { baseDir: '/opt/hai/apps', runtime: 'auto' }, expose: { type: 'port', hostPort: 8080, containerPort: 3000 } } }
 * ```
 */
export type DeployConfig = z.infer<typeof DeployConfigSchema>

/**
 * 部署配置输入类型（用户输入）
 * @example
 * ```ts
 * import type { DeployConfigInput } from '@h-ai/deploy'
 * const input: DeployConfigInput = { provider: { type: 'docker-ssh', expose: { hostPort: 8080 } } } // 由 init 应用 remote 等默认值。
 * ```
 */
export type DeployConfigInput = z.input<typeof DeployConfigSchema>
