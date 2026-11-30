/**
 * @h-ai/ai — MCP 子功能工厂
 *
 * 提供 MCP 工具/资源/提示词的注册与调用功能。
 * @module ai-mcp-functions
 */

import type { HaiResult } from '@h-ai/core'

import type { JsonSchemaValidator } from '@modelcontextprotocol/sdk/validation'

import type {
  MCPContext,
  MCPOperations,
  MCPPrompt,
  MCPPromptMessage,
  MCPResource,
  MCPResourceContent,
  MCPToolDefinition,
  MCPToolHandler,
} from './ai-mcp-types.js'
import { core } from '@h-ai/core'
import { BlobResourceContentsSchema, PromptMessageSchema, TextResourceContentsSchema } from '@modelcontextprotocol/sdk/types.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'

import { aiM } from '../ai-i18n.js'
import { HaiAIError } from '../ai-types.js'

const logger = core.logger.child({ module: 'ai', scope: 'mcp' })

// ─── 内部类型 ───

/**
 * 工具注册记录（定义 + 处理器）
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const validator = new AjvJsonSchemaValidator()
 * const definition: MCPToolDefinition = { name: 'echo', description: '返回输入', inputSchema: { type: 'string' } }
 * const registration: ToolRegistration = { definition, handler: input => input, validate: validator.getValidator(definition.inputSchema) }
 * const validation = registration.validate('你好')
 * ```
 */
interface ToolRegistration {
  /** 工具元数据 */
  definition: MCPToolDefinition
  /** 工具执行处理器 */
  handler: MCPToolHandler
  /** 注册时编译一次，调用时复用输入校验器 */
  validate: JsonSchemaValidator<unknown>
}

/**
 * 资源注册记录（元数据 + 内容加载器）
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const registration: ResourceRegistration = { resource: { uri: 'config://public/features', name: '公开特性' }, handler: async () => ({ uri: 'config://public/features', text: 'enabled' }) }
 * const content = await registration.handler()
 * ```
 */
interface ResourceRegistration {
  /** 资源元数据 */
  resource: MCPResource
  /** 内容加载器（延迟读取） */
  handler: () => Promise<MCPResourceContent>
}

/**
 * 提示词注册记录（元数据 + 模板渲染器）
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const registration: PromptRegistration = { prompt: { name: 'explain' }, handler: async args => [{ role: 'user', content: { type: 'text', text: args.topic ?? '共享状态' } }] }
 * const messages = await registration.handler({ topic: '共享状态' })
 * ```
 */
interface PromptRegistration {
  /** 提示词元数据 */
  prompt: MCPPrompt
  /** 模板渲染器（接收参数，返回消息列表） */
  handler: (args: Record<string, string>) => Promise<MCPPromptMessage[]>
}

// ─── 工厂函数 ───

/**
 * 创建 MCP 子功能
 *
 * 提供工具、资源、提示词的注册与调用功能。
 * 注册是同步，调用是异步。所有调用方法返回 `HaiResult<T>`。
 *
 * @returns MCPOperations 接口
 *
 * @example
 * ```ts
 * // 模块内部上下文：示例复用当前声明所在模块的实际绑定。
 * const mcp = createAIMCPFunctions()
 * const registered = mcp.registerTool({ name: 'echo', description: '返回输入', inputSchema: { type: 'string' } }, (input: string) => input)
 * if (!registered.success) throw new Error(registered.error.message)
 * const result = await mcp.callTool('echo', '你好')
 * if (!result.success) throw new Error(result.error.message)
 * ```
 */
export function createAIMCPFunctions(): MCPOperations {
  const validator = new AjvJsonSchemaValidator()

  /** 工具注册表（按 name 索引） */
  const tools = new Map<string, ToolRegistration>()
  /** 资源注册表（按 uri 索引） */
  const resources = new Map<string, ResourceRegistration>()
  /** 提示词注册表（按 name 索引） */
  const prompts = new Map<string, PromptRegistration>()

  return {
    /** 注册 MCP 工具（同名覆盖） */
    registerTool<TInput, TOutput>(
      definition: MCPToolDefinition,
      handler: MCPToolHandler<TInput, TOutput>,
    ): HaiResult<void> {
      try {
        const validate = validator.getValidator(definition.inputSchema)
        tools.set(definition.name, { definition, handler: handler as MCPToolHandler, validate })
        return core.ok(undefined)
      }
      catch (error) {
        return core.err(HaiAIError.MCP_TOOL_ERROR, aiM('ai_mcpInvalidToolSchema', {
          params: { name: definition.name },
        }), error)
      }
    },

    /** 注册 MCP 资源（同 URI 覆盖） */
    registerResource(
      resource: MCPResource,
      handler: () => Promise<MCPResourceContent>,
    ): HaiResult<void> {
      resources.set(resource.uri, { resource, handler })
      return core.ok(undefined)
    },

    /** 注册 MCP 提示词模板（同名覆盖） */
    registerPrompt(
      prompt: MCPPrompt,
      handler: (args: Record<string, string>) => Promise<MCPPromptMessage[]>,
    ): HaiResult<void> {
      prompts.set(prompt.name, { prompt, handler })
      return core.ok(undefined)
    },

    /**
     * 调用已注册的 MCP 工具
     *
     * @param name - 工具名称
     * @param args - 输入参数
     * @param context - 执行上下文（可选，未传时自动生成 requestId）
     * @returns 工具返回值或 `MCP_TOOL_ERROR`
     */
    async callTool(
      name: string,
      args: unknown,
      context?: MCPContext,
    ): Promise<HaiResult<unknown>> {
      let requestId: string | undefined
      try {
        const registration = tools.get(name)
        if (!registration) {
          return core.err(HaiAIError.MCP_TOOL_ERROR, aiM('ai_mcpToolNotFound', {
            params: { name },
          }))
        }
        const validation = registration.validate(args)
        if (!validation.valid) {
          return core.err(HaiAIError.MCP_TOOL_ERROR, aiM('ai_mcpInvalidToolInput', {
            params: { name },
          }))
        }
        requestId = context?.requestId ?? crypto.randomUUID()
        const ctx: MCPContext = { ...context, requestId }
        const result = await registration.handler(args, ctx)
        return core.ok(result)
      }
      catch (error) {
        logger.warn('MCP tool execution failed', {
          code: HaiAIError.MCP_TOOL_ERROR.code,
          requestId: requestId && /^[\w.:-]{1,128}$/.test(requestId)
            ? requestId
            : core.context.get().requestId,
        })
        return core.err(
          HaiAIError.MCP_TOOL_ERROR,
          aiM('ai_mcpToolFailed', {
            params: { name },
          }),
          error,
        )
      }
    },

    /**
     * 读取已注册的 MCP 资源
     *
     * @param uri - 资源 URI
     * @returns 资源内容或 `MCP_RESOURCE_ERROR`
     */
    async readResource(uri: string): Promise<HaiResult<MCPResourceContent>> {
      const safeUri = core.sanitize.sanitizeUrl(uri)
      try {
        const registration = resources.get(uri)
        if (!registration) {
          return core.err(HaiAIError.MCP_RESOURCE_ERROR, aiM('ai_mcpResourceNotFound', {
            params: { uri: safeUri },
          }))
        }
        const content = await registration.handler()
        // SDK Schema 校验字段类型，再保证 text/blob 恰好存在一项。
        const text = TextResourceContentsSchema.safeParse(content)
        const blob = BlobResourceContentsSchema.safeParse(content)
        if (text.success === blob.success
          || (text.success && Object.hasOwn(content, 'blob'))
          || (blob.success && Object.hasOwn(content, 'text'))) {
          return core.err(HaiAIError.MCP_RESOURCE_ERROR, aiM('ai_mcpInvalidResource', {
            params: { uri: safeUri },
          }))
        }
        return core.ok(content)
      }
      catch (error) {
        logger.warn('MCP resource read failed', { code: HaiAIError.MCP_RESOURCE_ERROR.code })
        return core.err(
          HaiAIError.MCP_RESOURCE_ERROR,
          aiM('ai_mcpResourceFailed', {
            params: { uri: safeUri },
          }),
          error,
        )
      }
    },

    /**
     * 获取已注册的 MCP 提示词
     *
     * 自动校验必填参数，缺少时返回 `MCP_PROTOCOL_ERROR`。
     *
     * @param name - 提示词名称
     * @param args - 模板参数
     * @returns 渲染后的消息列表或错误
     */
    async getPrompt(
      name: string,
      args: Record<string, string>,
    ): Promise<HaiResult<MCPPromptMessage[]>> {
      try {
        const registration = prompts.get(name)
        if (!registration) {
          return core.err(HaiAIError.MCP_PROTOCOL_ERROR, aiM('ai_mcpPromptNotFound', {
            params: { name },
          }))
        }

        // 验证必需参数
        for (const arg of registration.prompt.arguments || []) {
          if (arg.required && !Object.hasOwn(args, arg.name)) {
            return core.err(HaiAIError.MCP_PROTOCOL_ERROR, aiM('ai_mcpPromptMissingArg', {
              params: { name, arg: arg.name },
            }))
          }
          if (Object.hasOwn(args, arg.name) && typeof args[arg.name] !== 'string') {
            return core.err(HaiAIError.MCP_PROTOCOL_ERROR, aiM('ai_mcpInvalidPrompt', {
              params: { name },
            }))
          }
        }

        const messages = await registration.handler(args)
        if (!Array.isArray(messages) || messages.some(message => !PromptMessageSchema.safeParse(message).success)) {
          return core.err(HaiAIError.MCP_PROTOCOL_ERROR, aiM('ai_mcpInvalidPrompt', {
            params: { name },
          }))
        }
        return core.ok(messages)
      }
      catch (error) {
        logger.warn('MCP prompt execution failed', { code: HaiAIError.MCP_PROTOCOL_ERROR.code })
        return core.err(
          HaiAIError.MCP_PROTOCOL_ERROR,
          aiM('ai_mcpPromptFailed', {
            params: { name },
          }),
          error,
        )
      }
    },
  }
}
