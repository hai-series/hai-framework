import type { PrototypeToolOptions } from '../src/tools-node-main.js'
import { DatabaseSync } from 'node:sqlite'
import { core } from '@h-ai/core'
import * as prototype from '@h-ai/ui/prototype'
import { expect, it, vi } from 'vitest'
import { HaiToolsError } from '../src/index.js'
import { tools } from '../src/tools-node-main.js'

type Options = PrototypeToolOptions<prototype.UiPrototype, keyof prototype.DesignSystemCatalog['components']>

const context = {
  scope: { tenantId: 'team', userId: 'alice' },
  sessionId: 'review',
}
const document: prototype.UiPrototype = {
  version: 'ui/prototype/v1',
  catalog: 'hai-basic-1',
  pages: [
    { id: 'home', root: 'title' },
    { id: 'help', root: 'info' },
  ],
  nodes: [
    { id: 'title', kind: 'text', text: 'Draft' },
    { id: 'info', kind: 'text', text: 'Help' },
  ],
}
function request(text: string, baseRevision = 7) {
  return {
    id: 'draft',
    patch: {
      catalog: document.catalog,
      baseRevision,
      operations: [
        {
          op: 'replaceNode',
          node: { id: 'title', kind: 'text', text },
        },
      ],
    },
  }
}

function register(overrides: Partial<Options> = {}) {
  const read = vi.fn(async () => core.ok({ revision: 7, document }))
  const compareAndSwap = vi.fn(async () => core.ok(true))
  const set = tools.createPrototypeTools({
    prototype,
    context,
    allowed: ['text'],
    authorize: (bound, _action, id) => bound.scope.userId === 'alice' && (!id || id === 'draft'),
    read,
    compareAndSwap,
    ...overrides,
  })
  const registry = tools.createRegistry()
  expect(registry.registerMany(set.tools).success).toBe(true)
  return { registry, read, compareAndSwap }
}

it('公开受限清单、校验与读取工具，创建必须按不存在条件写入', async () => {
  const { registry, compareAndSwap } = register()
  expect(registry.getDefinitions().map(def => def.name).sort()).toEqual([
    'prototype_catalog',
    'prototype_create',
    'prototype_patch',
    'prototype_read',
    'prototype_validate',
  ])
  const catalog = await registry.execute('prototype_catalog', {})
  expect(catalog).toMatchObject({
    success: true,
    data: {
      ...prototype.ui.prototypeCatalog,
      components: { text: prototype.ui.prototypeCatalog.components.text },
    },
  })
  expect(JSON.stringify(catalog)).not.toContain('button')
  expect((await registry.execute('prototype_validate', { document })).success).toBe(true)
  expect(await registry.execute('prototype_read', { id: 'draft' })).toMatchObject({
    success: true,
    data: { revision: 7, document },
  })
  expect(await registry.execute('prototype_create', { id: 'draft', document })).toMatchObject({
    success: true,
    data: { id: 'draft', revision: 1 },
  })
  expect(compareAndSwap).toHaveBeenCalledWith(expect.objectContaining(context), {
    id: 'draft',
    expectedRevision: null,
    revision: 1,
    document,
  })
})

it('授权失败、无效引用、未允许的组件和过期版本均不能写入', async () => {
  const { registry, read, compareAndSwap } = register()
  const denied = await registry.execute('prototype_patch', {
    ...request('New'),
    id: 'other',
  })
  expect(denied).toMatchObject({
    success: false,
    error: { code: HaiToolsError.FORBIDDEN.code },
  })
  expect(read).not.toHaveBeenCalled()
  const invalid = {
    success: false,
    error: { code: HaiToolsError.VALIDATION_FAILED.code },
  }
  const malformed = {
    ...document,
    nodes: [document.nodes[0]],
  }
  expect(await registry.execute('prototype_validate', { document: malformed })).toMatchObject(invalid)
  expect(await registry.execute('prototype_create', { id: 'draft', document: malformed })).toMatchObject(invalid)
  expect(await registry.execute('prototype_patch', {
    ...request('New'),
    scope: { userId: 'other' },
  })).toMatchObject(invalid)
  expect(await registry.execute('prototype_patch', {
    id: 'draft',
    patch: {
      ...request('New').patch,
      operations: [
        {
          op: 'replaceNode',
          node: { id: 'title', kind: 'button', label: 'Button' },
        },
      ],
    },
  })).toMatchObject(invalid)
  expect(await registry.execute('prototype_patch', request('Outdated', 6))).toMatchObject({
    success: false,
    error: { code: HaiToolsError.REVISION_CONFLICT.code, httpStatus: 409 },
  })
  expect(compareAndSwap).not.toHaveBeenCalled()
})

it('两个编辑者已读同一修订时，SQLite 条件写入只产生一个新版，拒绝覆盖和重复创建', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE draft (id TEXT PRIMARY KEY, revision INTEGER, content TEXT)')
    const insert = db.prepare('INSERT INTO draft VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING')
    insert.run('draft', 7, JSON.stringify(document))
    const select = db.prepare('SELECT revision, content FROM draft WHERE id = ?')
    const update = db.prepare('UPDATE draft SET revision = ?, content = ? WHERE id = ? AND revision = ?')
    const bothRead = Promise.withResolvers<void>()
    let reads = 0
    const read: Options['read'] = async (_, id) => {
      const row = select.get(id)
      if (++reads === 2)
        bothRead.resolve()
      await bothRead.promise
      return core.ok(row
        ? {
            revision: Number(row.revision),
            document: JSON.parse(String(row.content)),
          }
        : null)
    }
    const compareAndSwap = vi.fn<Options['compareAndSwap']>(async (_, data) => {
      const body = JSON.stringify(data.document)
      const write = data.expectedRevision === null
        ? insert.run(data.id, data.revision, body)
        : update.run(data.revision, body, data.id, data.expectedRevision)
      return core.ok(write.changes === 1)
    })
    const editors = ['First', 'Second'].map(text => ({
      text,
      registry: register({ read, compareAndSwap }).registry,
    }))
    const results = await Promise.all(editors.map(({ registry, text }) => registry.execute('prototype_patch', request(text))))
    const conflict = {
      success: false,
      error: { code: HaiToolsError.REVISION_CONFLICT.code },
    }
    expect(results).toEqual(expect.arrayContaining([
      expect.objectContaining({
        success: true,
        data: { id: 'draft', revision: 8 },
      }),
      expect.objectContaining({
        success: false,
        error: expect.objectContaining(conflict.error),
      }),
    ]))
    expect(compareAndSwap).toHaveBeenCalledTimes(2)
    const registry = editors[0]!.registry
    expect(await registry.execute('prototype_create', { id: 'draft', document })).toMatchObject(conflict)
    expect(await registry.execute('prototype_read', { id: 'draft' })).toMatchObject({
      success: true,
      data: {
        revision: 8,
        document: {
          ...document,
          nodes: [
            { ...document.nodes[0], text: editors[results.findIndex(result => result.success)]!.text },
            document.nodes[1],
          ],
        },
      },
    })
  }
  finally {
    db.close()
  }
})

it('读取被取消、无权访问、内容无效或存储失败时不重试写入', async () => {
  const controller = new AbortController()
  const cancelled = register({
    context: { ...context, signal: controller.signal },
    read: async () => {
      controller.abort()
      return core.ok({ revision: 7, document })
    },
  })
  expect(await cancelled.registry.execute('prototype_patch', request('New'))).toMatchObject({
    success: false,
    error: { code: HaiToolsError.CANCELLED.code },
  })
  expect(cancelled.compareAndSwap).not.toHaveBeenCalled()
  const denied = register({
    authorize: () => { throw new Error('Access check failed') },
  })
  expect(await denied.registry.execute('prototype_read', { id: 'draft' })).toMatchObject({
    success: false,
    error: { code: HaiToolsError.FORBIDDEN.code },
  })
  expect(denied.read).not.toHaveBeenCalled()
  const malformed = register({
    read: async () => core.ok({ revision: 7, document: {} }),
  })
  expect(await malformed.registry.execute('prototype_read', { id: 'draft' })).toMatchObject({
    success: false,
    error: { code: HaiToolsError.VALIDATION_FAILED.code },
  })
  const failed = core.err(HaiToolsError.EXECUTION_FAILED, 'Save failed')
  const save = vi.fn(async () => failed)
  const { registry } = register({ compareAndSwap: save })
  expect(await registry.execute('prototype_patch', request('New'))).toEqual(failed)
  expect(save).toHaveBeenCalledOnce()
})

it('未找到原型或读取失败时不创建、不写入，也不泄露被禁用组件的内容', async () => {
  const failure = core.err(HaiToolsError.EXECUTION_FAILED, 'Read failed')
  for (const [read, code] of [
    [
      async () => core.ok(null),
      HaiToolsError.NOT_FOUND.code,
    ],
    [
      async () => failure,
      HaiToolsError.EXECUTION_FAILED.code,
    ],
    [
      async () => core.ok({ revision: 0, document }),
      HaiToolsError.VALIDATION_FAILED.code,
    ],
  ] as const) {
    const { registry, compareAndSwap } = register({ read })
    const expected = {
      success: false,
      error: { code },
    }
    expect(await registry.execute('prototype_read', { id: 'draft' })).toMatchObject(expected)
    expect(await registry.execute('prototype_patch', request('New'))).toMatchObject(expected)
    expect(compareAndSwap).not.toHaveBeenCalled()
  }
  const { registry } = register({
    allowed: ['button'],
  })
  const result = await registry.execute('prototype_read', { id: 'draft' })
  expect(result).toMatchObject({
    success: false,
    error: { code: HaiToolsError.VALIDATION_FAILED.code },
  })
  expect(JSON.stringify(result)).not.toContain('Draft')
})
