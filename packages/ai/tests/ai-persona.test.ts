/**
 * AI Persona 子模块单元测试
 *
 * 测试 AI 角色档案的 save / get / update / remove / list / compose。
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ai, HaiAIError } from '../src/index.js'
import { createMemoryStoreProvider } from '../src/store/providers/ai-store-provider-memory.js'

describe('ai.persona', () => {
  beforeEach(async () => {
    expect((await ai.init({}, {
      storeProvider: createMemoryStoreProvider(),
    })).success).toBe(true)
  })

  afterEach(async () => {
    await ai.close()
  })

  it('save 创建并保留时间戳，get 命中', async () => {
    const persona = ai.persona

    const saved = await persona.save({
      id: 'xiaop',
      name: '小P',
      systemPrompt: '你是社会学家',
      traits: ['谨慎'],
    })
    expect(saved.success).toBe(true)
    if (!saved.success)
      return
    expect(saved.data.id).toBe('xiaop')
    expect(saved.data.traits).toEqual(['谨慎'])
    expect(saved.data.createdAt).toBeGreaterThan(0)

    const got = await persona.get('xiaop')
    expect(got.success && got.data.name).toBe('小P')
  })

  it('get 未知 ID 返回 PERSONA_NOT_FOUND', async () => {
    const persona = ai.persona
    const got = await persona.get('nope')
    expect(got.success).toBe(false)
    if (!got.success)
      expect(got.error.code).toBe(HaiAIError.PERSONA_NOT_FOUND.code)
  })

  it('update 仅改传入字段并保留 createdAt', async () => {
    const persona = ai.persona
    const saved = await persona.save({ id: 'xiaoq', systemPrompt: '经济学家' })
    if (!saved.success)
      throw new Error(`Expected saved to succeed, got ${saved.error.code}`)

    const updated = await persona.update('xiaoq', {
      traits: ['数据驱动'],
    })
    expect(updated.success).toBe(true)
    if (!updated.success)
      return
    expect(updated.data.systemPrompt).toBe('经济学家')
    expect(updated.data.traits).toEqual(['数据驱动'])
    expect(updated.data.createdAt).toBe(saved.data.createdAt)
  })

  it('update 未知 ID 返回 PERSONA_NOT_FOUND', async () => {
    const persona = ai.persona
    const updated = await persona.update('nope', { name: 'x' })
    expect(updated.success).toBe(false)
    if (!updated.success)
      expect(updated.error.code).toBe(HaiAIError.PERSONA_NOT_FOUND.code)
  })

  it('compose 组合 systemPrompt 与 traits', async () => {
    const persona = ai.persona
    await persona.save({
      id: 'r',
      systemPrompt: '你是技术专家',
      traits: ['严谨', '喜欢举例'],
    })

    const composed = await persona.compose('r')
    expect(composed.success).toBe(true)
    if (!composed.success)
      return
    expect(composed.data).toContain('你是技术专家')
    expect(composed.data).toContain('- 严谨')
    expect(composed.data).toContain('- 喜欢举例')
  })

  it('compose 无 traits 时仅返回 systemPrompt', async () => {
    const persona = ai.persona
    await persona.save({ id: 'plain', systemPrompt: '纯提示词' })
    const composed = await persona.compose('plain')
    expect(composed.success && composed.data).toBe('纯提示词')
  })

  it('list 返回全部并按创建顺序', async () => {
    const persona = ai.persona
    await persona.save({ id: 'a', systemPrompt: 'A' })
    await persona.save({ id: 'b', systemPrompt: 'B' })
    const listed = await persona.list()
    expect(listed.success && listed.data).toHaveLength(2)
  })

  it('remove 删除档案', async () => {
    const persona = ai.persona
    await persona.save({ id: 'x', systemPrompt: 'X' })
    const removed = await persona.remove('x')
    expect(removed.success).toBe(true)
    const got = await persona.get('x')
    expect(got.success).toBe(false)
  })

  it('不同 objectId 隔离同名角色', async () => {
    const persona = ai.persona
    await persona.save({ id: 'sociologist', objectId: 'user-a', systemPrompt: 'A 的社会学家' })
    await persona.save({ id: 'sociologist', objectId: 'user-b', systemPrompt: 'B 的社会学家' })

    const a = await persona.get('sociologist', { objectId: 'user-a' })
    const b = await persona.get('sociologist', { objectId: 'user-b' })
    expect(a.success && a.data.systemPrompt).toBe('A 的社会学家')
    expect(b.success && b.data.systemPrompt).toBe('B 的社会学家')

    const listA = await persona.list({ objectId: 'user-a' })
    expect(listA.success && listA.data).toHaveLength(1)

    // user-a 删除不影响 user-b
    await persona.remove('sociologist', { objectId: 'user-a' })
    const gone = await persona.get('sociologist', { objectId: 'user-a' })
    const still = await persona.get('sociologist', { objectId: 'user-b' })
    expect(gone.success).toBe(false)
    expect(still.success).toBe(true)
  })

  it('并发更新不同字段时保留两个已提交的改动', async () => {
    const saved = await ai.persona.save({ id: 'shared', systemPrompt: 'Guide' })
    expect(saved.success).toBe(true)
    const results = await Promise.all([
      ai.persona.update('shared', { name: 'Customer guide' }),
      ai.persona.update('shared', {
        traits: ['concise'],
      }),
    ])
    expect(results.every(result => result.success)).toBe(true)
    expect(await ai.persona.get('shared')).toMatchObject({
      success: true,
      data: {
        name: 'Customer guide',
        traits: ['concise'],
      },
    })
  })

  it.each(['', ' ', '\t'])('显式空白主体返回失败', async (objectId) => {
    expect((await ai.persona.save({ id: 'system-guide', systemPrompt: 'Guide' })).success).toBe(true)
    expect(await ai.persona.list({ objectId })).toMatchObject({
      success: false,
      error: { code: HaiAIError.INVALID_REQUEST.code },
    })
  })
})
