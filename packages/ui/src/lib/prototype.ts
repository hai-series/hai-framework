import { patchPrototype, prototypeCatalog, validatePrototype } from './components/scenes/tools/prototype.js'

export type { DesignSystemCatalog, UiPrototype, UiPrototypePatch, UiPrototypePatchResult, UiPrototypeRevision } from './components/scenes/tools/prototype.js'
export { UiPrototypePatchSchema, UiPrototypeSchema } from './components/scenes/tools/prototype.js'

/**
 * 无 Svelte 运行时的原型操作入口，供服务端与预览端使用同一份规则。
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui/prototype'
 * const catalog = ui.prototypeCatalog
 * ```
 */
export const ui = { patchPrototype, prototypeCatalog, validatePrototype }
