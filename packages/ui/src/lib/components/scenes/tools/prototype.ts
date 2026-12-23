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
const page = z.strictObject({ id, root: id })

/**
 * 工具输入的原型结构。跨节点引用、树深与组件权限由 ui.validatePrototype 核验。
 * @example
 * ```ts
 * import { UiPrototypeSchema } from '@h-ai/ui/prototype'
 * const format = UiPrototypeSchema.shape.version.value
 * ```
 */
export const UiPrototypeSchema = z.strictObject({
  version: z.literal(prototypeCatalog.version),
  catalog: z.literal(prototypeCatalog.id),
  pages: z.array(page).min(1).max(limits.pages),
  nodes: z.array(node).min(1).max(limits.nodes),
})

// 编辑预算足以在同一批中删除全部已有页面与节点并添加同等数量的新内容。
const operationLimit = 2 * (limits.nodes + limits.pages)

/**
 * 按 ID 操作的封闭指令集。只接受完整的单个节点或页面，不解析任意属性路径。
 * @example
 * ```ts
 * import { UiPrototypePatchSchema } from '@h-ai/ui/prototype'
 * const change = UiPrototypePatchSchema.safeParse({
 *   catalog: 'hai-basic-1', baseRevision: 7, operations: [{ op: 'removePage', id: 'about' }],
 * })
 * ```
 */
export const UiPrototypePatchSchema = z.strictObject({
  catalog: z.literal(prototypeCatalog.id),
  baseRevision: z.int().positive(),
  operations: z.array(z.discriminatedUnion('op', [
    z.strictObject({
      op: z.enum(['addNode', 'replaceNode']),
      node,
    }),
    z.strictObject({
      op: z.enum(['addPage', 'replacePage']),
      page,
    }),
    z.strictObject({
      op: z.enum(['removeNode', 'removePage']),
      id,
    }),
  ])).min(1).max(operationLimit),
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
export type UiPrototype = z.output<typeof UiPrototypeSchema>

/**
 * 基于已读取修订号的有序修改。页面和节点的 ID 分开管理。
 * @example
 * ```ts
 * import type { UiPrototypePatch } from '@h-ai/ui'
 * const patch: UiPrototypePatch = { catalog: 'hai-basic-1', baseRevision: 7,
 *   operations: [{ op: 'replaceNode', node: { id: 'title', kind: 'text', text: 'Hello' } }] }
 * ```
 */
export type UiPrototypePatch = z.output<typeof UiPrototypePatchSchema>

/**
 * 由宿主持有的文档版本。修订号从 1 起算，与原型格式版本无关。
 * @example
 * ```ts
 * import type { UiPrototype, UiPrototypeRevision } from '@h-ai/ui'
 * function first(document: UiPrototype): UiPrototypeRevision { return { revision: 1, document } }
 * ```
 */
export interface UiPrototypeRevision {
  revision: number
  document: UiPrototype
}

/**
 * 新快照仅表示本地应用成功，宿主仍须按原修订号原子保存。
 * @example
 * ```ts
 * import type { UiPrototypePatchResult } from '@h-ai/ui'
 * function needsRefresh(result: UiPrototypePatchResult) { return !result.success && result.reason === 'conflict' }
 * ```
 */
export type UiPrototypePatchResult = { success: true, data: UiPrototypeRevision } | { success: false, reason: 'conflict' | 'invalid' }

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
  const result = UiPrototypeSchema.safeParse(input)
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

/**
 * 按顺序应用一批修改，允许同批建立和移动引用。修订号过期返回 conflict，其他校验失败返回 invalid。
 * 成功返回修订号加一的独立快照。不会修改输入、保存或自动重试。
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const document = { version: ui.prototypeCatalog.version, catalog: ui.prototypeCatalog.id,
 *   pages: [{ id: 'home', root: 'title' }], nodes: [{ id: 'title', kind: 'text', text: 'Hello' }] }
 * const result = ui.patchPrototype({ revision: 7, document }, {
 *   baseRevision: 7, catalog: document.catalog,
 *   operations: [{ op: 'replaceNode', node: { id: 'title', kind: 'text', text: 'Welcome' } }],
 * })
 * if (result.success) { const preview = result.data.document }
 * ```
 */
export function patchPrototype(current: { revision: number, document: unknown }, input: unknown, allowed?: PrototypePreviewProps['allowed']): UiPrototypePatchResult {
  const invalid = { success: false, reason: 'invalid' } as const
  if (!current || !Number.isSafeInteger(current.revision) || current.revision < 1 || current.revision >= Number.MAX_SAFE_INTEGER
    || !input || typeof input !== 'object' || !('operations' in input) || !Array.isArray(input.operations)
    || input.operations.length > operationLimit) {
    return invalid
  }
  for (const item of input.operations) {
    if (Array.isArray(item?.node?.children) && item.node.children.length > limits.children)
      return invalid
  }
  const patch = UiPrototypePatchSchema.safeParse(input)
  if (!patch.success)
    return invalid
  if (patch.data.baseRevision !== current.revision)
    return { success: false, reason: 'conflict' }
  const source = validatePrototype(current.document, allowed)
  if (!source)
    return invalid

  // Map 替换保留原顺序，新增按操作顺序追加。只在整批完成后检查图，避免提交中间状态。
  const nodes = new Map(source.nodes.map(item => [item.id, item]))
  const pages = new Map(source.pages.map(item => [item.id, item]))
  for (const change of patch.data.operations) {
    if ('node' in change) {
      if ((allowed && !allowed.includes(change.node.kind)) || nodes.has(change.node.id) !== (change.op === 'replaceNode'))
        return invalid
      nodes.set(change.node.id, change.node)
    }
    else if ('page' in change) {
      if (pages.has(change.page.id) !== (change.op === 'replacePage'))
        return invalid
      pages.set(change.page.id, change.page)
    }
    else {
      const items = change.op === 'removeNode'
        ? nodes
        : pages
      if (!items.delete(change.id))
        return invalid
    }
  }
  const document = validatePrototype({
    ...source,
    nodes: [
      ...nodes.values(),
    ],
    pages: [
      ...pages.values(),
    ],
  }, allowed)
  if (!document)
    return invalid
  return {
    success: true,
    data: { revision: current.revision + 1, document },
  }
}
