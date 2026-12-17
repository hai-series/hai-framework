import type { AiMindMapData, AiMindMapNode } from './mind-types.js'

/**
 * 画布引擎接受的最小节点形状，包含 id、主题、标签样式和子树。
 *
 * @example 模块内部上下文
 * ```ts
 * const example: EngineNode = { id: 'root', topic: '中心主题', children: [] }
 * ```
 */
interface EngineNode {
  id: string
  topic: string
  tags?: Array<{ text: string, className: string, style: Record<string, string> }>
  children?: EngineNode[]
}

/**
 * 把项目协议转换为引擎最小输入，避免把协议外字段送入画布。
 *
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const map = ui.toMindElixirData({ kind: 'mind/v1', layout: 'right', root: { id: 'root', text: '中心主题', children: [] } })
 * ```
 */
export function toMindElixirData(data: AiMindMapData): { nodeData: EngineNode, direction: 0 | 1 | 2 } {
  return {
    nodeData: toEngineNode(data.root, data.tags ?? []),
    direction: data.layout === 'left'
      ? 0
      : data.layout === 'both'
        ? 2
        : 1,
  }
}

/**
 * 从引擎快照提取项目支持的节点字段，折叠等视图状态不会进入持久化数据。
 * 传入最近一次协议快照可保留引擎不存储的标签定义和节点引用。
 *
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const previous = { kind: 'mind/v1', layout: 'right', tags: [{ key: 'p1', value: '重点', color: '#1570EF' }], root: { id: 'root', text: '计划', tags: ['p1'], children: [] } } satisfies import('@h-ai/ui').AiMindMapData
 * const data = ui.fromMindElixirData({ nodeData: { id: 'root', topic: '新计划' } }, 'right', previous)
 * // data.root.tags 保留 ['p1']
 * ```
 */
export function fromMindElixirData(value: unknown, layout: AiMindMapData['layout'], previous?: AiMindMapData): AiMindMapData {
  if (!isRecord(value) || !isRecord(value.nodeData))
    throw new TypeError('Mind Elixir returned an invalid map')
  const root = fromEngineNode(value.nodeData)
  return {
    kind: 'mind/v1',
    layout,
    ...(previous?.tags
      ? { tags: previous.tags }
      : {}),
    root: previous?.tags
      ? mergeNodeTags(root, previous.root)
      : root,
  }
}

function toEngineNode(node: AiMindMapNode, definitions: NonNullable<AiMindMapData['tags']>): EngineNode {
  const tags = node.tags?.flatMap((key) => {
    const index = definitions.findIndex(tag => tag.key === key)
    const definition = definitions[index]
    return definition
      ? [
          {
            text: definition.value,
            className: `mind-map-tag mind-map-tag-index-${index}`,
            style: { backgroundColor: definition.color, color: '#FFFFFF' },
          },
        ]
      : []
  })
  return {
    id: node.id,
    topic: node.text,
    ...(tags?.length
      ? { tags }
      : {}),
    children: node.children.map(child => toEngineNode(child, definitions)),
  }
}

function fromEngineNode(value: Record<string, unknown>): AiMindMapNode {
  if (typeof value.id !== 'string' || typeof value.topic !== 'string')
    throw new TypeError('Mind Elixir returned a node without an id or topic')
  const children = value.children ?? []
  if (!Array.isArray(children) || children.some(child => !isRecord(child)))
    throw new TypeError('Mind Elixir returned invalid child nodes')
  return {
    id: value.id,
    text: value.topic,
    children: children.map(child => fromEngineNode(child as Record<string, unknown>)),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 引擎不保存协议扩展字段，按稳定节点 ID 合并最近快照中的标签引用。 */
function mergeNodeTags(node: AiMindMapNode, previous: AiMindMapNode): AiMindMapNode {
  const oldById = new Map<string, AiMindMapNode>()
  const stack = [previous]
  while (stack.length) {
    const current = stack.pop()!
    oldById.set(current.id, current)
    stack.push(...current.children)
  }
  const next = [node]
  while (next.length) {
    const current = next.pop()!
    current.tags = oldById.get(current.id)?.tags ?? []
    next.push(...current.children)
  }
  return node
}
