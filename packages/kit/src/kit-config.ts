/**
 * @h-ai/kit — SvelteKit 服务配置
 *
 * 为 `config/_kit.yml` 提供监听、传输与请求策略的默认值和校验。
 * 启动代码用监听设置启动服务，请求钩子读取代理和访问规则。生成的应用在
 * 根 `+layout.server.ts` 的 `load` 中只把 `transport` 设置返回给浏览器，
 * 让浏览器找到密钥协商路径并识别需要加密的请求。密钥和共享存储由服务端代码另行提供。
 * @module kit-config
 */

import type { KitConfig, KitConfigInput, KitHttpConfig, KitHttpConfigInput, KitServerConfigInput, KitTransportConfig, KitTransportConfigInput } from './kit-types.js'
import { HttpAccessConfigSchema, HttpCorsConfigSchema, HttpHostA2AConfigSchema } from '@h-ai/core'
import { TransportConfigSchema } from '@h-ai/crypto'
import { z } from 'zod'

const ServerConfigInputSchema = z.strictObject({
  host: z.string().min(1).default('127.0.0.1'),
  port: z.number().int().min(1).max(65535).default(3000),
})

const KitConfigInputSchema = z.strictObject({
  server: ServerConfigInputSchema.prefault({}),
  transport: TransportConfigSchema,
  http: HttpAccessConfigSchema.optional(),
  cors: HttpCorsConfigSchema,
  a2a: HttpHostA2AConfigSchema,
})

const configSections = new Set(Object.keys(KitConfigInputSchema.shape).map(key => key.toUpperCase()))
const serverFields = new Set(Object.keys(ServerConfigInputSchema.shape).map(key => key.toUpperCase()))
const httpFields = new Set(Object.keys(HttpAccessConfigSchema.shape).map(key => key.toUpperCase()))

/**
 * `config/_kit.yml` 对应的配置 Schema。
 * @example
 * ```ts
 * import { KitConfigSchema } from '@h-ai/kit'
 *
 * const config = KitConfigSchema.parse({ server: { port: 3000 }, transport: false })
 * void config
 *```
 */
export const KitConfigSchema = KitConfigInputSchema.superRefine((_, context) => {
  // Core 只展开声明过的路径。拒绝模块前缀下无法生效的访问设置，防止策略静默落空。
  // eslint-disable-next-line node/prefer-global/process -- 浏览器也可使用配置 Schema。
  for (const name of Object.keys(globalThis.process?.env ?? {})) {
    if (!name.startsWith('HAI_KIT_') || name === 'HAI_KIT_COOKIE_KEY')
      continue
    const [, , section, field] = name.split('_')
    if (!section || !configSections.has(section)
      || (section === 'SERVER' && field !== undefined && !serverFields.has(field))
      || (section === 'HTTP' && field !== undefined && !httpFields.has(field))) {
      context.addIssue({ code: 'custom', message: `Unknown configuration variable: ${name}` })
    }
  }
}).transform(({ server, transport, http, cors, a2a }) => ({
  server: {
    ...server,
    ...readServerEnvOverride(),
  },
  transport,
  http: http ?? resolveKitHttpConfig(),
  cors,
  a2a,
}))

/**
 * 校验直接传给 Handle 的 HTTP 配置，使用与 `_kit.yml` 相同的策略默认值。
 * @example 模块内部上下文
 * ```ts
 * const options = resolveKitHttpConfig({ trustedProxies: [], access: false })
 * void options.access
 * ```
 */
export function resolveKitHttpConfig(input: KitHttpConfigInput = {}): KitHttpConfig {
  return HttpAccessConfigSchema.parse(input)
}

/**
 * 读取 `HOST` / `PORT` 环境变量覆盖（环境变量高于配置文件）。
 *
 * 浏览器端 `process` 不存在时安全回退为空；`PORT` 仅采纳 1-65535 的整数。
 */
function readServerEnvOverride(): KitServerConfigInput {
  // eslint-disable-next-line node/prefer-global/process -- 共享配置在浏览器也会加载，不能静态引入 Node 模块。
  const env = globalThis.process?.env
  const override: { host?: string, port?: number } = {}
  const host = env?.HOST
  if (host)
    override.host = host
  const rawPort = env?.PORT
  if (rawPort) {
    const port = Number(rawPort)
    if (Number.isInteger(port) && port >= 1 && port <= 65535)
      override.port = port
  }
  return override
}

/**
 * 解析 transport 配置并补齐默认值。
 *
 * @param input - `config/_kit.yml` 中的 transport 配置
 * @returns 完整 transport 配置；`false` 表示关闭
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const transport = kit.resolveTransportConfig({ excludePaths: ['/api/health'] })
 * if (transport) void transport.keyExchangePath
 *```
 */
export const resolveKitTransportConfig: (input?: false | KitTransportConfigInput) => false | KitTransportConfig = (input = false) => {
  return TransportConfigSchema.parse(input)
}

/**
 * 解析 `config/_kit.yml` 顶层配置并补齐默认值。
 *
 * 在服务端读取并检查整份配置。需要配置浏览器客户端时，只返回客户端协商所需的
 * `transport` 设置，不要把监听地址、代理或访问规则作为页面数据返回。
 * @param input - Kit 监听和公开 transport 输入；省略字段按 Schema 补默认值。
 * @returns 已补齐默认值的配置；不合法输入抛出 ZodError。
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit'
 *
 * const config = kit.resolveConfig({ transport: false })
 * void config.server.port
 *```
 */
export const resolveKitConfig: (input?: KitConfigInput) => KitConfig = (input = {}) => {
  return KitConfigSchema.parse(input)
}
