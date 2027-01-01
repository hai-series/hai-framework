/**
 * @h-ai/ai — Memory 公共入口封装（作用域绑定 + 管理接口 + 空清空保护）
 *
 * 在 Provider 实现的 {@link MemoryCoreOperations} 基础上，封装出对外的 {@link MemoryOperations}：
 * - `add` / `extract`：显式指定主体时，在调用模型或写入存储前验证；
 * - `scoped(binding)`：返回自动绑定 objectId / scope 的安全实例（多租户推荐入口）；
 * - `admin.clearAll({ confirm })`：唯一的全局清空入口，需显式确认；
 * - `clear`：拒绝空过滤调用，防止「忘记传条件」导致误清全局。
 * @module memory/ai-memory-facade
 */

import type { HaiResult } from '@h-ai/core'
import type { ChatMessage } from '../llm/ai-llm-types.js'

import type {
  MemoryClearAllOptions,
  MemoryClearOptions,
  MemoryCoreOperations,
  MemoryEntryInput,
  MemoryOperations,
  ScopedMemoryBinding,
  ScopedMemoryOperations,
} from './ai-memory-types.js'
import { core } from '@h-ai/core'

import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'

function isMemoryObjectId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * 创建绑定作用域的记忆实例：所有操作自动携带 objectId / scope，get/update/remove 自动归属校验。
 */
function createScopedMemory(memoryCore: MemoryCoreOperations, binding: ScopedMemoryBinding): ScopedMemoryOperations {
  if (!isMemoryObjectId(binding.objectId))
    throw new TypeError(aiM('ai_memoryScopeInvalid'))
  const { objectId, scope } = binding
  const accessScope = { objectId, scope }

  return {
    extract: (messages: ChatMessage[], options) =>
      memoryCore.extract(messages, { ...options, objectId, scope }),
    recall: (query: string, options) =>
      memoryCore.recall(query, { ...options, objectId, scope }),
    injectMemories: (messages: ChatMessage[], options) =>
      memoryCore.injectMemories(messages, { ...options, objectId, scope }),
    add: (entry: Omit<MemoryEntryInput, 'objectId' | 'scope'>) =>
      memoryCore.add({ ...entry, objectId, scope }),
    update: (memoryId: string, updates) => memoryCore.update(memoryId, updates, accessScope),
    get: (memoryId: string) => memoryCore.get(memoryId, accessScope),
    remove: (memoryId: string) => memoryCore.remove(memoryId, accessScope),
    list: options =>
      memoryCore.list({ ...options, objectId, scope }),
    listPage: options =>
      memoryCore.listPage({ ...options, objectId, scope }),
    clear: options =>
      memoryCore.clear({ ...options, objectId, scope }),
  }
}

/**
 * 将 Provider 核心操作封装为对外的公共记忆操作接口。
 *
 * @param memoryCore - Provider 实现的核心操作
 * @returns 增加 scoped / admin 且对 clear 施加空过滤保护的公共接口
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * async function scoped(memoryCore: MemoryCoreOperations) {
 *   const memory = createMemoryOperations(memoryCore).scoped({ objectId: 'user-1', scope: { tenant: 'tenant-1' } })
 *   const result = await memory.add({ content: '用户喜欢绿茶', type: 'preference' })
 *   if (!result.success) return result
 *   return result.data.id
 * }
 * ```
 */
export function createMemoryOperations(memoryCore: MemoryCoreOperations): MemoryOperations {
  return {
    ...memoryCore,
    async add(entry) {
      if (entry.objectId !== undefined && !isMemoryObjectId(entry.objectId))
        return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
      return memoryCore.add(entry)
    },
    async extract(messages, options) {
      if (options?.objectId !== undefined && !isMemoryObjectId(options.objectId))
        return core.err(HaiAIError.INVALID_REQUEST, aiM('ai_objectIdRequired'))
      return memoryCore.extract(messages, options)
    },

    /**
     * 清空记忆（空过滤保护）。
     *
     * 未传任何过滤条件（objectId / types / scope 全空）时**拒绝执行**，
     * 避免误清全局；全局清空必须显式使用 `admin.clearAll({ confirm: true })`。
     */
    async clear(options?: MemoryClearOptions): Promise<HaiResult<void>> {
      if (options?.objectId !== undefined && !isMemoryObjectId(options.objectId))
        return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryScopeInvalid'))
      const hasFilter = Boolean(options?.objectId?.trim()) || Boolean(options?.types?.length) || Boolean(options?.scope && Object.keys(options.scope).length)
      if (!hasFilter) {
        return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryClearRequiresFilter'))
      }
      return memoryCore.clear(options)
    },

    scoped: (binding: ScopedMemoryBinding) => createScopedMemory(memoryCore, binding),

    admin: {
      async clearAll(options: MemoryClearAllOptions): Promise<HaiResult<void>> {
        if (options?.confirm !== true) {
          return core.err(HaiAIError.MEMORY_STORE_FAILED, aiM('ai_memoryClearAllUnconfirmed'))
        }
        return memoryCore.clear()
      },
    },
  }
}
