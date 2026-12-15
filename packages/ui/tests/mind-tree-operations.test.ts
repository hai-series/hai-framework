import type { AiMindMapNode } from '../src/lib/components/scenes/ai/mind/mind-types.js'
import { describe, expect, it, vi } from 'vitest'
import { copyMindMapNodes, createMindMapUniqueId, duplicateMindMapNodes, pasteMindMapNodes, removeMindMapNodes } from '../src/lib/components/scenes/ai/mind/mind-tree-operations.js'

const source = {
  kind: 'mind/v1' as const,
  layout: 'right' as const,
  tags: [
    { key: 'priority', value: 'P1', color: '#E5484D' },
  ],
  root: {
    id: 'root',
    text: 'Plan',
    tags: [],
    children: [
      {
        id: 'branch',
        text: 'Branch',
        tags: ['priority'],
        children: [
          {
            id: 'leaf',
            text: 'Leaf',
            tags: [],
            children: [],
          },
        ],
      },
      {
        id: 'target',
        text: 'Target',
        tags: [],
        children: [],
      },
    ],
  },
}

function expectUniqueIds(root: AiMindMapNode): void {
  const stack = [root]
  const ids = new Set<string>()
  while (stack.length) {
    const node = stack.pop()!
    expect(ids.has(node.id)).toBe(false)
    ids.add(node.id)
    stack.push(...node.children)
  }
}

describe('mind map tree operations', () => {
  it('copies complete selected branches with fresh IDs and preserved tags', () => {
    const branches = copyMindMapNodes(source.root, ['branch'], node => `copy-${node.id}`)

    expect(branches).toEqual([
      {
        id: 'copy-branch',
        text: 'Branch',
        tags: ['priority'],
        children: [
          {
            id: 'copy-leaf',
            text: 'Leaf',
            tags: [],
            children: [],
          },
        ],
      },
    ])
  })

  it('removes a cut branch while preserving the root and unrelated children', () => {
    const root = removeMindMapNodes(source.root, ['branch'])

    expect(root.children.map(node => node.id)).toEqual(['target'])
    expect(removeMindMapNodes(source.root, ['root'])).toEqual(source.root)
  })

  it('pastes cut branches with stable IDs and copy branches with fresh IDs', () => {
    const cutRoot = removeMindMapNodes(source.root, ['branch'])
    const moved = pasteMindMapNodes(cutRoot, 'target', [source.root.children[0]!], true)
    const copied = pasteMindMapNodes(source.root, 'target', [source.root.children[0]!], false, node => `new-${node.id}`)

    expect(moved.children[0]?.children[0]?.id).toBe('branch')
    expect(moved.children[0]?.children[0]?.tags).toEqual(['priority'])
    expect(copied.children[1]?.children[0]?.id).toBe('new-branch')
    expect(copied.children[1]?.children[0]?.children[0]?.id).toBe('new-leaf')
    expect(copied.children[0]?.id).toBe('branch')
    expectUniqueIds(moved)
    expectUniqueIds(copied)
  })

  it('duplicates selected branches as siblings and avoids duplicating nested selections twice', () => {
    const duplicated = duplicateMindMapNodes(source.root, ['branch', 'leaf'], node => `duplicate-${node.id}`)

    expect(duplicated.children.map(node => node.id)).toEqual(['branch', 'duplicate-branch', 'target'])
    expect(duplicated.children[1]?.children[0]?.id).toBe('duplicate-leaf')
    expectUniqueIds(duplicated)
  })

  it('rejects pasting a branch into itself or one of its descendants', () => {
    expect(() => pasteMindMapNodes(source.root, 'leaf', [source.root.children[0]!], true)).toThrow(/descendant/i)
  })

  it('allows copying a branch under its descendant because copied IDs prevent a cycle', () => {
    const copied = pasteMindMapNodes(source.root, 'leaf', [source.root.children[0]!], false, node => `nested-${node.id}`)

    expect(copied.children[0]?.children[0]?.children[0]?.id).toBe('nested-branch')
  })

  it('duplicates a branch when crypto.randomUUID is unavailable', () => {
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(7)
        return bytes
      },
    })

    try {
      const duplicated = duplicateMindMapNodes(source.root, ['branch'])

      expect(duplicated.children[1]?.id).not.toBe('branch')
      expect(duplicated.children[1]?.children[0]?.id).not.toBe('leaf')
      expectUniqueIds(duplicated)
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it('generates tag IDs when both Web Crypto UUID APIs are unavailable', () => {
    vi.stubGlobal('crypto', {})

    try {
      expect(createMindMapUniqueId('tag')).toMatch(/^tag-[\da-z]+-[\da-z]+$/u)
      expect(createMindMapUniqueId('tag')).not.toBe(createMindMapUniqueId('tag'))
    }
    finally {
      vi.unstubAllGlobals()
    }
  })
})
