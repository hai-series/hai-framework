import { z } from 'zod'

const directions = Object.freeze(['row', 'column'] as const)
const labelLimit = 120
const textLimit = 2000
const id = z.string().regex(/^[a-z][\w-]{0,63}$/u)
const label = z.string().min(1).max(labelLimit)
const limits = Object.freeze({
  pages: 8,
  nodes: 128,
  children: 32,
  depth: 12,
})

/**
 * 初版静态清单。属性约束、插槽和允许事件均为数据，不能从原型指定导入或处理函数。
 * @example 模块内部上下文
 * ```ts
 * const version = prototypeCatalog.version
 * ```
 */
export const prototypeCatalog = Object.freeze({
  version: 'ui/prototype/v1',
  id: 'hai-basic-1',
  limits,
  components: Object.freeze({
    stack: Object.freeze({ direction: directions, children: 'node-id[]' }),
    text: Object.freeze({ text: 'string', maxLength: textLimit }),
    button: Object.freeze({ label: 'string', maxLength: labelLimit }),
    input: Object.freeze({ placeholder: 'string', maxLength: labelLimit }),
  }),
  events: Object.freeze([] as const),
} as const)

const node = z.discriminatedUnion('kind', [
  z.strictObject({
    id,
    kind: z.literal('stack'),
    direction: z.enum(directions),
    children: z.array(id).max(limits.children),
  }),
  z.strictObject({
    id,
    kind: z.literal('text'),
    text: z.string().min(1).max(textLimit),
  }),
  z.strictObject({
    id,
    kind: z.literal('button'),
    label,
  }),
  z.strictObject({
    id,
    kind: z.literal('input'),
    placeholder: label,
  }),
])
const document = z.strictObject({
  version: z.literal(prototypeCatalog.version),
  catalog: z.literal(prototypeCatalog.id),
  pages: z.array(z.strictObject({ id, root: id })).min(1).max(limits.pages),
  nodes: z.array(node).min(1).max(limits.nodes),
})

/**
 * 基础原型的只读清单，由宿主选择允许使用的组件。
 * @example
 * ```ts
 * import { ui, type DesignSystemCatalog } from '@h-ai/ui'
 * const catalog: DesignSystemCatalog = ui.prototypeCatalog
 * ```
 */
export type DesignSystemCatalog = typeof prototypeCatalog

/**
 * 通过校验的原型快照。页面与布局通过节点 ID 引用内容。
 * @example
 * ```ts
 * import type { UiPrototype } from '@h-ai/ui'
 * function firstPage(doc: UiPrototype) { return doc.pages[0] }
 * ```
 */
export type UiPrototype = z.output<typeof document>

/**
 * 受限预览参数。宿主决定可用的组件和当前页面。
 * @example
 * ```ts
 * import type { PrototypePreviewProps } from '@h-ai/ui'
 * function readOnly(input: unknown): PrototypePreviewProps { return { input, allowed: ['stack', 'text'] } }
 * ```
 */
export interface PrototypePreviewProps {
  input: unknown
  pageId?: string
  allowed?: readonly (keyof DesignSystemCatalog['components'])[]
}

/**
 * 验证整个原型，拒绝额外属性、悬空引用、重复或不可达节点。失败返回 null，成功返回独立快照。
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const preview = ui.validatePrototype({
 *   version: ui.prototypeCatalog.version, catalog: ui.prototypeCatalog.id,
 *   pages: [{ id: 'home', root: 'title' }], nodes: [{ id: 'title', kind: 'text', text: 'Hello' }],
 * })
 * ```
 */
export function validatePrototype(input: unknown, allowed?: PrototypePreviewProps['allowed']): UiPrototype | null {
  // 先限制总数，避免为超长节点列表构造逐项错误。
  if (!input || typeof input !== 'object' || !('nodes' in input) || !Array.isArray(input.nodes) || input.nodes.length > limits.nodes
    || !('pages' in input) || !Array.isArray(input.pages) || input.pages.length > limits.pages) {
    return null
  }
  for (const entry of input.nodes) {
    if (entry && Array.isArray(entry.children) && entry.children.length > limits.children)
      return null
  }
  const result = document.safeParse(input)
  if (!result.success)
    return null
  const { nodes, pages } = result.data
  const index = new Map(nodes.map(item => [item.id, item]))
  if (index.size !== nodes.length || new Set(pages.map(page => page.id)).size !== pages.length)
    return null
  const seen = new Set<string>()
  function visit(key: string, depth: number): boolean {
    const item = index.get(key)
    if (!item || depth > limits.depth || seen.has(key) || (allowed && !allowed.includes(item.kind)))
      return false
    seen.add(key)
    return item.kind !== 'stack' || item.children.every(child => visit(child, depth + 1))
  }
  if (!pages.every(page => visit(page.root, 1)) || seen.size !== index.size)
    return null
  return result.data
}
