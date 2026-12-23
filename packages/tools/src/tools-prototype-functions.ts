import type { HaiResult } from '@h-ai/core'
import type { ToolServiceContext, ToolSet } from './tools-invocation-types.js'
import type { Tool, ToolExecutionContext } from './tools-types.js'
import { core } from '@h-ai/core'
import { z } from 'zod'
import { defineTool } from './tools-functions.js'
import { toolsM } from './tools-i18n.js'
import { HaiToolsError } from './tools-types.js'

/**
 * 宿主从 @h-ai/ui/prototype 注入同一份结构、清单和校验规则。工具内核无需加载 Svelte。
 * 每次调用先按绑定身份授权。读写回调须按同一主体和资源限定范围，写入时再次检查权限。
 * @example
 * ```ts
 * import type { PrototypeToolOptions } from '@h-ai/tools/server'
 * import type { DesignSystemCatalog, UiPrototype } from '@h-ai/ui/prototype'
 * type Options = PrototypeToolOptions<UiPrototype, keyof DesignSystemCatalog['components']>
 * function tenant(options: Options) { return options.context.scope.tenantId }
 * ```
 */
export interface PrototypeToolOptions<Doc, Kind extends string> {
  context: ToolServiceContext
  prototype: {
    UiPrototypeSchema: z.ZodType<Doc>
    UiPrototypePatchSchema: z.ZodType<{ baseRevision: number }>
    ui: {
      prototypeCatalog: { components: Record<Kind, unknown> }
      validatePrototype: (input: unknown, allowed?: readonly Kind[]) => Doc | null
      patchPrototype: (current: { revision: number, document: unknown }, patch: unknown, allowed?: readonly Kind[]) =>
        { success: true, data: { revision: number, document: Doc } } | { success: false, reason: 'invalid' | 'conflict' }
    }
  }
  /** 省略时使用完整静态清单。 */
  allowed?: readonly Kind[]
  authorize: (context: ToolServiceContext, action: 'catalog' | 'validate' | 'create' | 'read' | 'patch', id?: string) => boolean | Promise<boolean>
  /** 只读授权范围中的快照，不存在时返回成功值 null。 */
  read: (context: ToolServiceContext, id: string) => Promise<HaiResult<{ revision: number, document: unknown } | null>>
  /** 必须原子比较并保存。null 仅允许新建，条件不满足返回成功值 false，存储故障返回失败。 */
  compareAndSwap: (context: ToolServiceContext, change: {
    id: string
    expectedRevision: number | null
    revision: number
    document: Doc
  }) => Promise<HaiResult<boolean>>
}

/**
 * 构造授权范围内的清单、校验、读取、创建与补丁工具。版本冲突不重试，保存成功只返回 ID 和新修订号。
 * @example 模块内部上下文
 * ```ts
 * function build<D, K extends string>(options: PrototypeToolOptions<D, K>) {
 *   return createPrototypeTools(options).tools
 * }
 * ```
 */
export function createPrototypeTools<Doc, Kind extends string>(options: PrototypeToolOptions<Doc, Kind>): ToolSet {
  const { prototype, authorize, read, compareAndSwap } = options
  const context = {
    ...options.context,
    scope: { ...options.context.scope },
  }
  const { ui } = prototype
  const allowed = options.allowed?.slice()
  const catalog = ui.prototypeCatalog
  const visible = allowed && new Set<string>(allowed)
  const components = Object.freeze(Object.fromEntries(
    Object.entries(catalog.components).filter(([key]) => !visible || visible.has(key)),
  ))
  const id = z.string().min(1).max(200)
  const invalid = () => core.err(HaiToolsError.VALIDATION_FAILED, toolsM('tools_validationFailed'))
  const conflict = () => core.err(HaiToolsError.REVISION_CONFLICT, toolsM('tools_revisionConflict'))
  const forbidden = () => core.err(HaiToolsError.FORBIDDEN, toolsM('tools_forbidden'))

  async function load(bound: ToolServiceContext, id: string) {
    const found = await read(bound, id)
    if (!found.success)
      return found
    if (!found.data)
      return core.err(HaiToolsError.NOT_FOUND, toolsM('tools_prototypeNotFound'))
    return core.ok(found.data)
  }

  async function access(
    execution: ToolExecutionContext,
    action: Parameters<typeof authorize>[1],
    resource: string | undefined,
    run: (bound: ToolServiceContext) => HaiResult<unknown> | Promise<HaiResult<unknown>>,
  ): Promise<HaiResult<unknown>> {
    const bound = { ...context, signal: execution.signal }
    try {
      if (await authorize(bound, action, resource) !== true)
        return forbidden()
    }
    catch {
      return forbidden()
    }
    execution.signal.throwIfAborted()
    if (Date.now() >= execution.deadline)
      return core.err(HaiToolsError.TIMEOUT, toolsM('tools_timeout'))
    return run(bound)
  }

  async function save(
    bound: ToolServiceContext,
    execution: ToolExecutionContext,
    change: Parameters<typeof compareAndSwap>[1],
  ) {
    execution.signal.throwIfAborted()
    if (Date.now() >= execution.deadline)
      return core.err(HaiToolsError.TIMEOUT, toolsM('tools_timeout'))
    // 即使刚刚读到的版本一致，另一写入者也可能已提交。只认存储端条件写入的结果。
    const written = await compareAndSwap(bound, change)
    if (!written.success)
      return written
    return written.data === true
      ? core.ok({ id: change.id, revision: change.revision })
      : conflict()
  }

  const definitions: Tool[] = [
    defineTool({
      name: 'prototype_catalog',
      description: toolsM('tools_prototypeCatalog'),
      parameters: z.strictObject({}),
      resultHandler: (_, execution) => access(execution, 'catalog', undefined, () => core.ok({ ...catalog, components })),
    }, context.signal),
    defineTool({
      name: 'prototype_validate',
      description: toolsM('tools_prototypeValidate'),
      parameters: z.strictObject({ document: prototype.UiPrototypeSchema }),
      resultHandler: (input, execution) => access(execution, 'validate', undefined, () => ui.validatePrototype(input.document, allowed)
        ? core.ok({ valid: true })
        : invalid()),
    }, context.signal),
    defineTool({
      name: 'prototype_read',
      description: toolsM('tools_prototypeRead'),
      parameters: z.strictObject({ id }),
      resultHandler: (input, execution) => access(execution, 'read', input.id, async (bound) => {
        const found = await load(bound, input.id)
        if (!found.success)
          return found
        const { revision } = found.data
        const document = ui.validatePrototype(found.data.document, allowed)
        return document && Number.isSafeInteger(revision) && revision > 0
          ? core.ok({ id: input.id, revision, document })
          : invalid()
      }),
    }, context.signal),
    defineTool({
      name: 'prototype_create',
      description: toolsM('tools_prototypeCreate'),
      parameters: z.strictObject({ id, document: prototype.UiPrototypeSchema }),
      resultHandler: (input, execution) => access(execution, 'create', input.id, (bound) => {
        const document = ui.validatePrototype(input.document, allowed)
        if (!document)
          return invalid()
        return save(bound, execution, {
          id: input.id,
          expectedRevision: null,
          revision: 1,
          document,
        })
      }),
    }, context.signal),
    defineTool({
      name: 'prototype_patch',
      description: toolsM('tools_prototypePatch'),
      parameters: z.strictObject({ id, patch: prototype.UiPrototypePatchSchema }),
      resultHandler: (input, execution) => access(execution, 'patch', input.id, async (bound) => {
        const found = await load(bound, input.id)
        if (!found.success)
          return found
        const result = ui.patchPrototype(found.data, input.patch, allowed)
        if (!result.success) {
          return result.reason === 'conflict'
            ? conflict()
            : invalid()
        }
        return save(bound, execution, {
          id: input.id,
          expectedRevision: input.patch.baseRevision,
          ...result.data,
        })
      }),
    }, context.signal),
  ]
  return {
    tools: definitions,
    groups: [
      {
        id: 'prototype',
        title: toolsM('tools_prototypeGroup'),
        tools: definitions.map(tool => tool.name),
      },
    ],
  }
}
