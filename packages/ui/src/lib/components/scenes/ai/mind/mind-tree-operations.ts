import type { AiMindMapNode } from './mind-types.js'

/**
 * 为复制的节点提供候选 ID，树操作负责检查候选值是否冲突。
 *
 * @example 模块内部上下文
 * ```ts
 * const makeId: IdFactory = node => createMindMapUniqueId(node.id)
 * ```
 */
type IdFactory = (node: AiMindMapNode) => string

/** 旧版浏览器容器中 UUID API 可能缺失；计数器仅在 Web Crypto 完全不可用时提供稳定去重后缀。 */
let fallbackIdCounter = 0

/**
 * 在不同浏览器安全上下文中生成唯一 ID，优先使用 Web Crypto 的随机源。
 *
 * @example 模块内部上下文
 * ```ts
 * const tagKey = createMindMapUniqueId('tag')
 * ```
 */
export function createMindMapUniqueId(prefix = 'n'): string {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi?.randomUUID === 'function')
    return `${prefix}-${cryptoApi.randomUUID()}`

  if (typeof cryptoApi?.getRandomValues === 'function') {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6]! & 0x0F) | 0x40
    bytes[8] = (bytes[8]! & 0x3F) | 0x80
    const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('')
    return `${prefix}-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  }

  fallbackIdCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${fallbackIdCounter.toString(36)}`
}

/**
 * 复制选中的完整分支；新分支及所有后代都会获得不冲突的新 ID。
 *
 * @example 模块内部上下文
 * ```ts
 * const root: AiMindMapNode = {
 *   id: 'root',
 *   text: '计划',
 *   children: [{ id: 'branch-a', text: '设计', children: [] }],
 * }
 * const copies = copyMindMapNodes(root, ['branch-a'])
 * ```
 */
export function copyMindMapNodes(root: AiMindMapNode, nodeIds: string[], idFactory: IdFactory = createNodeId): AiMindMapNode[] {
  const selected = collectSelectedRoots(root, nodeIds)
  const usedIds = collectNodeIds(root)
  return selected.map(node => cloneNode(node, usedIds, idFactory))
}

/**
 * 读取剪切分支快照，保留原节点 ID 和标签引用。
 *
 * @example 模块内部上下文
 * ```ts
 * const root: AiMindMapNode = {
 *   id: 'root',
 *   text: '计划',
 *   children: [{ id: 'branch-a', text: '设计', children: [] }],
 * }
 * const cutBranches = getMindMapNodes(root, ['branch-a'])
 * ```
 */
export function getMindMapNodes(root: AiMindMapNode, nodeIds: string[]): AiMindMapNode[] {
  return collectSelectedRoots(root, nodeIds).map(cloneNodeWithIds)
}

/**
 * 删除选中的非根分支，根节点始终保留。
 *
 * @example 模块内部上下文
 * ```ts
 * const root: AiMindMapNode = {
 *   id: 'root',
 *   text: '计划',
 *   children: [{ id: 'branch-a', text: '设计', children: [] }],
 * }
 * const remaining = removeMindMapNodes(root, ['branch-a'])
 * ```
 */
export function removeMindMapNodes(root: AiMindMapNode, nodeIds: string[]): AiMindMapNode {
  const selected = new Set(collectSelectedRoots(root, nodeIds).map(node => node.id))
  return removeSelectedChildren(root, selected)
}

/**
 * 把剪切或复制的完整分支追加到目标节点下，并校验树结构约束。
 *
 * @example 模块内部上下文
 * ```ts
 * const root: AiMindMapNode = {
 *   id: 'root',
 *   text: '计划',
 *   children: [
 *     { id: 'branch-a', text: '设计', children: [] },
 *     { id: 'branch-b', text: '实现', children: [] },
 *   ],
 * }
 * const branches = getMindMapNodes(root, ['branch-a'])
 * const remaining = removeMindMapNodes(root, ['branch-a'])
 * const moved = pasteMindMapNodes(remaining, 'branch-b', branches, true)
 * ```
 */
export function pasteMindMapNodes(
  root: AiMindMapNode,
  targetId: string,
  nodes: AiMindMapNode[],
  preserveIds: boolean,
  idFactory: IdFactory = createNodeId,
): AiMindMapNode {
  if (nodes.length === 0)
    return root
  if (preserveIds && nodes.some(node => containsNode(node, targetId)))
    throw new TypeError('Cannot paste a node into its own descendant')

  const usedIds = collectNodeIds(root)
  const branches = nodes.map((node) => {
    if (preserveIds) {
      const branchIds = collectNodeIds(node)
      if ([...branchIds].some(id => usedIds.has(id)))
        throw new TypeError('Pasted node ID already exists in the map')
      branchIds.forEach(id => usedIds.add(id))
      return cloneNodeWithIds(node)
    }
    return cloneNode(node, usedIds, idFactory)
  })
  const result = appendChildren(root, targetId, branches)
  if (!result.found)
    throw new TypeError('Paste target does not exist')
  return result.node
}

/**
 * 将选中分支复制到各自原父节点的后方，根节点不能被复制为同级节点。
 *
 * @example 模块内部上下文
 * ```ts
 * const root: AiMindMapNode = {
 *   id: 'root',
 *   text: '计划',
 *   children: [{ id: 'branch-a', text: '设计', children: [] }],
 * }
 * const nextRoot = duplicateMindMapNodes(root, ['branch-a'])
 * ```
 */
export function duplicateMindMapNodes(root: AiMindMapNode, nodeIds: string[], idFactory: IdFactory = createNodeId): AiMindMapNode {
  const selected = new Set(collectSelectedRoots(root, nodeIds).map(node => node.id))
  const usedIds = collectNodeIds(root)
  const result = duplicateChildren(root, selected, usedIds, idFactory)
  return result.node
}

function collectSelectedRoots(root: AiMindMapNode, nodeIds: string[]): AiMindMapNode[] {
  const requested = new Set(nodeIds)
  const result: AiMindMapNode[] = []
  const stack = [
    { node: root, ancestorSelected: false },
  ]
  while (stack.length > 0) {
    const { node, ancestorSelected } = stack.pop()!
    const selected = requested.has(node.id)
    if (selected && node !== root && !ancestorSelected)
      result.push(node)
    for (let index = node.children.length - 1; index >= 0; index -= 1)
      stack.push({ node: node.children[index]!, ancestorSelected: ancestorSelected || selected })
  }
  return result
}

function cloneNode(node: AiMindMapNode, usedIds: Set<string>, idFactory: IdFactory): AiMindMapNode {
  const id = createUniqueId(node, usedIds, idFactory)
  return {
    id,
    text: node.text,
    tags: [
      ...(node.tags ?? []),
    ],
    children: node.children.map(child => cloneNode(child, usedIds, idFactory)),
  }
}

function cloneNodeWithIds(node: AiMindMapNode): AiMindMapNode {
  return {
    id: node.id,
    text: node.text,
    tags: [
      ...(node.tags ?? []),
    ],
    children: node.children.map(cloneNodeWithIds),
  }
}

function createUniqueId(node: AiMindMapNode, usedIds: Set<string>, idFactory: IdFactory): string {
  let id = idFactory(node)
  let suffix = 2
  while (!id || usedIds.has(id)) {
    id = `${idFactory(node)}-${suffix}`
    suffix += 1
  }
  usedIds.add(id)
  return id
}

function createNodeId(): string {
  return createMindMapUniqueId('n')
}

function collectNodeIds(root: AiMindMapNode): Set<string> {
  const ids = new Set<string>()
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    ids.add(node.id)
    stack.push(...node.children)
  }
  return ids
}

function containsNode(root: AiMindMapNode, nodeId: string): boolean {
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    if (node.id === nodeId)
      return true
    stack.push(...node.children)
  }
  return false
}

function removeSelectedChildren(node: AiMindMapNode, selected: Set<string>): AiMindMapNode {
  return {
    ...node,
    children: node.children
      .filter(child => !selected.has(child.id))
      .map(child => removeSelectedChildren(child, selected)),
  }
}

function appendChildren(root: AiMindMapNode, targetId: string, children: AiMindMapNode[]): { node: AiMindMapNode, found: boolean } {
  if (root.id === targetId) {
    return {
      node: {
        ...root,
        children: [
          ...root.children,
          ...children,
        ],
      },
      found: true,
    }
  }
  let found = false
  const next = root.children.map((child) => {
    if (found)
      return child
    const result = appendChildren(child, targetId, children)
    found ||= result.found
    return result.node
  })
  return {
    node: found
      ? { ...root, children: next }
      : root,
    found,
  }
}

function duplicateChildren(node: AiMindMapNode, selected: Set<string>, usedIds: Set<string>, idFactory: IdFactory): { node: AiMindMapNode, found: boolean } {
  let found = false
  const children: AiMindMapNode[] = []
  for (const child of node.children) {
    const result = duplicateChildren(child, selected, usedIds, idFactory)
    found ||= result.found
    children.push(result.node)
    if (selected.has(child.id)) {
      children.push(cloneNode(child, usedIds, idFactory))
      found = true
    }
  }
  return {
    node: found
      ? { ...node, children }
      : node,
    found,
  }
}
