/**
 * @h-ai/kit — Client 模块导出
 *
 * 提供浏览器端 kit 能力，并通过 `kit.client.createSvelteKitNavAdapter` 接入 SvelteKit 路由。
 * @module index
 */

import type { BrowserKitFunctions } from '../kit-types.js'
import { kit as browserKit } from '../browser.js'
import { createSvelteKitNavAdapter } from './kit-nav-adapter.js'

/**
 * Kit client 子路径的统一入口。
 * @example
 * ```ts
 * import { kit } from '@h-ai/kit/client'
 *
 * // 创建浏览器客户端；不再使用时释放其状态。
 * const client = kit.client.create({ auth: false })
 * client.destroy()
 * ```
 */
export const kit: BrowserKitFunctions & {
  client: { createSvelteKitNavAdapter: typeof createSvelteKitNavAdapter }
} = {
  ...browserKit,
  client: {
    ...browserKit.client,
    createSvelteKitNavAdapter,
  },
}

export type { CrudFieldOptions, CrudOperations, CrudResourceDef, CrudText } from '../crud/index.js'
export type { BrowserKitFunctions, KitConfig, KitConfigInput, KitPublicConfig, KitTransportConfig, KitTransportConfigInput } from '../kit-types.js'
export type { ClientTransportConfig, KitClient, KitClientConfig } from './kit-client.js'
