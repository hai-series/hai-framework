/**
 * @h-ai/ai — Persona 子功能实现
 *
 * 基于 AIRelStore 持久化 AI 角色档案，并提供系统提示词组合。
 * 角色按 [objectId, id] 复合键隔离；省略 objectId 时访问平台 system 主体。
 * @module ai-persona-functions
 */

import type { HaiResult } from '@h-ai/core'
import type { AIRelStore } from '../store/ai-store-types.js'

import type { PersonaOperations, PersonaProfile, PersonaProfileInput, PersonaProfileUpdate, PersonaScopeOptions } from './ai-persona-types.js'
import { core } from '@h-ai/core'

import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'

const logger = core.logger.child({ module: 'ai', scope: 'persona' })

/** 默认主体：平台内置角色（未指定 objectId 时使用） */
const DEFAULT_OBJECT_ID = 'system'

/** 构造存储键（JSON 数组序列化 [objectId, personaId]，避免朴素拼接碰撞） */
function personaKey(objectId: string, id: string): string {
  return JSON.stringify([objectId, id])
}

/**
 * 将角色档案的 traits 组合进系统提示词
 *
 * 无 traits 时直接返回 systemPrompt；有 traits 时追加一段「性格特征」清单。
 */
function composeSystemPrompt(profile: PersonaProfile): string {
  if (profile.traits.length === 0)
    return profile.systemPrompt
  const traitLines = profile.traits.map(t => `- ${t}`).join('\n')
  return `${profile.systemPrompt}\n\n性格特征：\n${traitLines}`
}

/**
 * 创建 Persona 操作接口
 *
 * @param store - 角色档案持久化存储（按 [objectId, id] 复合键隔离多租户）
 * @returns PersonaOperations 实例
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function save(store: AIRelStore<PersonaProfile>) {
 *   const personas = createPersonaOperations(store)
 *   const result = await personas.save({ id: 'guide', objectId: 'tenant-1', name: '向导', systemPrompt: '用简短中文回答' })
 *   if (!result.success) return result
 *   return result.data.id
 * }
 * ```
 */
export function createPersonaOperations(store: AIRelStore<PersonaProfile>): PersonaOperations {
  async function protect<T>(
    requestedObjectId: string | undefined,
    operation: (objectId: string) => Promise<HaiResult<T>>,
  ): Promise<HaiResult<T>> {
    const objectId = requestedObjectId === undefined
      ? DEFAULT_OBJECT_ID
      : requestedObjectId
    if (typeof objectId !== 'string' || !objectId.trim())
      return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
    try {
      return await operation(objectId)
    }
    catch (error) {
      logger.error('Persona storage operation failed', {
        causeName: error instanceof Error
          ? error.name
          : undefined,
      })
      return core.err(HaiAIError.PERSONA_SAVE_FAILED, aiM('ai_personaOperationFailed'), error)
    }
  }

  function notFound(id: string) {
    return core.err(HaiAIError.PERSONA_NOT_FOUND, aiM('ai_personaNotFound', {
      params: { id },
    }))
  }

  /** 未提交的旧快照不能覆盖并发写入或恢复已经删除的角色。 */
  async function write(
    objectId: string,
    id: string,
    edit: (existing: PersonaProfile | undefined, now: number) => PersonaProfile | undefined,
  ): Promise<HaiResult<PersonaProfile>> {
    const key = personaKey(objectId, id)
    for (let attempt = 0; attempt < 64; attempt++) {
      const existing = await store.readVersioned(key)
      const profile = edit(existing?.data, Date.now())
      if (!profile)
        return notFound(id)
      const version = await store.compareAndSwap(key, {
        expectedVersion: existing?.version,
        data: profile,
        scope: { objectId },
      })
      if (version !== undefined)
        return core.ok(profile)
    }
    throw new Error('Persona changed too frequently')
  }

  return {
    save: (input: PersonaProfileInput) => protect(input?.objectId, objectId => write(objectId, input.id, (existing, now) => ({
      id: input.id,
      objectId,
      name: input.name,
      systemPrompt: input.systemPrompt,
      traits: input.traits ?? [],
      metadata: input.metadata,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }))),

    get: (id: string, options?: PersonaScopeOptions) => protect(options?.objectId, async (objectId) => {
      const profile = await store.get(personaKey(objectId, id))
      return profile
        ? core.ok(profile)
        : notFound(id)
    }),

    update: (id: string, updates: PersonaProfileUpdate, options?: PersonaScopeOptions) => protect(options?.objectId, objectId =>
      write(objectId, id, (existing, now) => existing
        ? {
            ...existing,
            name: updates.name ?? existing.name,
            systemPrompt: updates.systemPrompt ?? existing.systemPrompt,
            traits: updates.traits ?? existing.traits,
            metadata: updates.metadata ?? existing.metadata,
            updatedAt: now,
          }
        : undefined)),

    remove: (id: string, options?: PersonaScopeOptions) => protect(options?.objectId, async (objectId) => {
      await store.remove(personaKey(objectId, id))
      return core.ok(undefined)
    }),

    list: (options?: PersonaScopeOptions) => protect(options?.objectId, async (objectId) => {
      const profiles = await store.query({
        objectId,
        orderBy: { field: 'createdAt', direction: 'asc' },
      })
      return core.ok(profiles)
    }),

    compose: (id: string, options?: PersonaScopeOptions) => protect(options?.objectId, async (objectId) => {
      const profile = await store.get(personaKey(objectId, id))
      return profile
        ? core.ok(composeSystemPrompt(profile))
        : notFound(id)
    }),
  }
}
