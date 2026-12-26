import type { AgentResource, WorkspacePage } from '#lib/workspace.js'
import { Buffer } from 'node:buffer'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ai } from '@h-ai/ai'
import { core, HaiCommonError } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { storage } from '@h-ai/storage'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { addResource, initWorkspace, listResources, owner, resource, value } from '#lib/server/data.js'
import { createPolicy, memory, readFile, saveFile } from '#lib/server/resources.js'
import { action, library } from '#lib/server/workspace.js'
import { actionSchema } from '#lib/workspace.js'

let directory: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'hai-agent-artifacts-'))
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  expect((await storage.init({ type: 'local', root: directory })).success).toBe(true)
  expect((await initWorkspace()).success).toBe(true)
  value(await ai.init({}))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await ai.close()
  await storage.close()
  await reldb.close()
  await rm(directory, { recursive: true, force: true })
})

const scope = { tenantId: 'local', userId: 'test' }
const user = owner(scope)
const policy = createPolicy(() => undefined)
const signal = new AbortController().signal
const turnId = 'b'.repeat(64)
const sessionId = randomUUID()
function publish(patch: string) {
  return policy.publishProject!({
    scope,
    turnId,
    sessionId,
    workspaceId: 'project',
    revision: 'ref',
    changes: {
      patch,
      paths: ['file.txt'],
    },
  }, signal)
}
function propose(write: 'on-success' | 'confirm') {
  return policy.commitMemory!({
    scope,
    turnId,
    sessionId,
    context: {
      memory: { scope: 'user', write },
    },
    text: 'one memory',
  }, signal)
}

it('同一轮补丁与建议独立且重放时保持原链接、原内容', async () => {
  const first = await publish('initial')
  await propose('confirm')
  await propose('confirm')
  expect((await listResources(user, 'memory-proposal')).items).toHaveLength(1)
  expect(await publish('initial')).toEqual(first)
  await expect(publish('changed')).rejects.toMatchObject({ status: 409 })
  expect((await readFile(user, first.id)).bytes.toString()).toBe('initial')
})

it('资源登记被数据库拒绝时清理孤立文件', async () => {
  const ref = {
    kind: 'file',
    title: 'a.txt',
    id: randomUUID(),
  } as const
  value(await reldb.sql.execute('CREATE TRIGGER reject_file BEFORE INSERT ON hai_agent_resources BEGIN SELECT RAISE(FAIL, \'reject\'); END'))
  await expect(saveFile(user, ref, Buffer.from('file'))).rejects.toThrow()
  expect(value(await storage.file.exists(`agent/${user}/${ref.id}`))).toBe(false)
})

it('并发确认、重复回调只能生成一条记忆，已经丢弃的建议不能重现', async () => {
  await propose('confirm')
  const [entry] = (await listResources(user, 'memory-proposal')).items
  const confirm = { type: 'memory-confirm', id: entry!.id, save: true } as const
  await Promise.allSettled([
    action(scope, confirm),
    action(scope, confirm),
  ])
  await propose('confirm')
  expect(value(await memory(scope).listPage()).total).toBe(1)
  expect((await listResources(user, 'memory-proposal')).items).toHaveLength(0)
  const discard = {
    ...confirm,
    save: false,
    id: randomUUID(),
  }
  await addResource(user, { kind: 'memory-proposal', title: 'skip', id: discard.id })
  await Promise.allSettled([
    action(scope, discard),
    action(scope, { ...discard, save: true }),
  ])
  expect(value(await memory(scope).listPage()).total).toBe(1)
})

it('接管中断写入时按提议编号跨页查重，并发重放保持一条', async () => {
  await propose('confirm')
  const [proposal] = (await listResources(user, 'memory-proposal')).items
  value(await memory(scope).add({
    type: 'fact',
    content: 'one memory',
    metadata: { proposalId: proposal!.id, turnId },
  }))
  for (let i = 0; i < 102; i++) {
    value(await memory(scope).add({
      type: 'fact',
      content: String(i),
    }))
  }
  await Promise.allSettled([
    propose('on-success'),
    propose('on-success'),
  ])
  expect(value(await memory(scope).listPage()).total).toBe(103)
})

it('知识库初始化失败后可按原编号重试，文档读取失败不能冒充空库', async () => {
  const request = {
    type: 'knowledge-add',
    id: randomUUID(),
    title: 'base',
  } as const
  const failure = core.err(HaiCommonError.INTERNAL_ERROR)
  vi.spyOn(ai.knowledge, 'setup').mockResolvedValueOnce(failure).mockResolvedValueOnce(core.ok(undefined))
  await expect(action(scope, request)).rejects.toThrow()
  expect(await resource(user, request.id)).toMatchObject({ knowledgeState: 'failed' })
  await action(scope, request)
  expect(await resource(user, request.id)).toMatchObject({ knowledgeState: 'ready' })
  vi.spyOn(ai.knowledge, 'listDocuments').mockResolvedValueOnce(failure)
  await expect(library(scope, 'documents', request.id)).rejects.toThrow()
})

it('101 个库和 41 份文档按需续页且不交叉读取其他用户的库', async () => {
  const docs = Array.from({ length: 41 }, (_, i) => ({
    revision: 'first',
    documentId: String(i),
    chunkCount: 0,
    entityCount: 0,
    createdAt: 0,
  }))
  const list = vi.spyOn(ai.knowledge, 'listDocuments').mockImplementation(async ({ offset = 0, limit = 20 } = {}) =>
    core.ok(docs.slice(offset, offset + limit)))
  for (let i = 0; i < 101; i++) {
    await addResource(user, {
      kind: 'knowledge',
      knowledgeState: 'ready',
      id: randomUUID(),
      title: String(i),
    })
  }
  const bases = (cursor?: string) => library(scope, 'knowledge', '', cursor) as Promise<WorkspacePage<AgentResource>>
  const first = await bases()
  const last = await bases(first.nextCursor)
  expect(list).not.toHaveBeenCalled()
  expect(new Set([
    ...first.items,
    ...last.items,
  ].map(item => item.id)).size).toBe(101)
  const id = last.items[0]!.id
  const documents = (cursor?: string) => library(scope, 'documents', id, cursor) as Promise<WorkspacePage<{ documentId: string }>>
  const start = await documents()
  const end = await documents(start.nextCursor)
  expect([
    ...start.items,
    ...end.items,
  ].map(item => item.documentId)).toEqual(docs.map(item => item.documentId))
  expect(end.nextCursor).toBeUndefined()
  await expect(library({ ...scope, userId: 'other' }, 'documents', id)).rejects.toMatchObject({ status: 404 })
  expect(list).toHaveBeenCalledTimes(2)
})

it('允许的最长中文幂等键生成的回执可用于取消', () => {
  const id = Buffer.from(JSON.stringify({
    id: 'a'.repeat(64),
    key: '键'.repeat(128),
    revision: 'b'.repeat(64),
  })).toString('base64url')
  expect(actionSchema.safeParse({ type: 'tool-cancel', id }).success).toBe(true)
})

it('先生成建议时，补丁独立编号，丢弃建议不会切换补丁编号', async () => {
  await propose('confirm')
  const [proposal] = (await listResources(user, 'memory-proposal')).items
  const id = proposal!.id
  const patch = await publish('initial')
  expect(patch.id).not.toBe(id)
  await action(scope, { type: 'memory-confirm', id, save: false })
  await propose('confirm')
  expect((await listResources(user, 'memory-proposal')).items).toHaveLength(0)
  expect(await publish('initial')).toEqual(patch)
})

it('保存失败后释放处理权，重试与重放最终只保存一次', async () => {
  const store = memory(scope)
  vi.spyOn(ai.memory, 'scoped').mockReturnValue(store)
  vi.spyOn(store, 'add').mockResolvedValueOnce(core.err(HaiCommonError.INTERNAL_ERROR))
  await expect(propose('on-success')).rejects.toThrow()
  await propose('on-success')
  await propose('on-success')
  expect(value(await store.listPage()).total).toBe(1)
})
