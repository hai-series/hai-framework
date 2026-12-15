import { ui } from '@h-ai/ui'
import { describe, expect, it } from 'vitest'

describe('mind Elixir adapter', () => {
  it('round trips only stable project fields and preserves order', () => {
    const original = {
      kind: 'mind/v1' as const,
      layout: 'right' as const,
      root: {
        id: 'root',
        text: 'Plan',
        children: [
          { id: 'child', text: 'Build', children: [] },
        ],
      },
    }
    const engineData = ui.toMindElixirData(original)
    expect(engineData.nodeData).toEqual({
      id: 'root',
      topic: 'Plan',
      children: [
        { id: 'child', topic: 'Build', children: [] },
      ],
    })
    expect(ui.fromMindElixirData({
      nodeData: { ...engineData.nodeData, expanded: false },
    }, 'right')).toEqual(original)
  })

  it('rejects engine nodes without stable ids', () => {
    expect(() => ui.fromMindElixirData({
      nodeData: { topic: 'No id' },
    }, 'right')).toThrow(TypeError)
  })

  it.each([
    ['right', 1],
    ['left', 0],
    ['both', 2],
  ] as const)('maps the %s layout to the engine direction', (layout, direction) => {
    const data = {
      kind: 'mind/v1' as const,
      layout,
      root: { id: 'r', text: 'Plan', children: [] },
    }
    expect(ui.toMindElixirData(data).direction).toBe(direction)
  })

  it('preserves map and node tags outside the engine snapshot', () => {
    const source = {
      kind: 'mind/v1' as const,
      layout: 'right' as const,
      tags: [
        { key: 'high', value: 'High', color: '#D92D20' },
      ],
      root: {
        id: 'r',
        text: 'Plan',
        tags: ['high'],
        children: [
          {
            id: 'c',
            text: 'Child',
            tags: [],
            children: [],
          },
        ],
      },
    }
    const engineData = ui.toMindElixirData(source)
    expect(engineData.nodeData.tags).toEqual([
      {
        text: 'High',
        className: 'mind-map-tag mind-map-tag-index-0',
        style: { backgroundColor: '#D92D20', color: '#FFFFFF' },
      },
    ])
    const roundTrip = ui.fromMindElixirData({ nodeData: engineData.nodeData }, 'right', source)
    expect(roundTrip).toEqual(source)
  })

  it('keeps tag state by stable node ID after structural edits', () => {
    const previous = {
      kind: 'mind/v1' as const,
      layout: 'right' as const,
      tags: [
        { key: 'high', value: 'High', color: '#D92D20' },
      ],
      root: {
        id: 'r',
        text: 'Plan',
        tags: [],
        children: [
          {
            id: 'c',
            text: 'Old',
            tags: ['high'],
            children: [],
          },
        ],
      },
    }
    const roundTrip = ui.fromMindElixirData({
      nodeData: {
        id: 'r',
        topic: 'Plan',
        children: [
          { id: 'c', topic: 'New', children: [] },
          { id: 'n', topic: 'New node', children: [] },
        ],
      },
    }, 'right', previous)
    expect(roundTrip.root.children.map(node => node.tags)).toEqual([
      ['high'],
      [],
    ])
  })
})
