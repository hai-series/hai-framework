import type { AvailableCommand, PlanEntry, SessionConfigOption, TerminalOutputResponse, ToolCallContent } from '@agentclientprotocol/sdk'
import { Buffer } from 'node:buffer'
import { URL } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { core } from '@h-ai/core'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import { z } from 'zod'

const maxLabel = 500
const maxChoices = 128
const maxContentSize = 16_384

/**
 * 检查受管会话配置写入的标识符和基本值类型。
 * @example 模块内部上下文
 * ```ts
 * const change = sessionConfigChangeSchema.parse({ id: 'speed', value: true })
 * ```
 */
export const sessionConfigChangeSchema = z.strictObject({
  id: z.string().min(1).max(200),
  value: z.union([
    z.string().max(500),
    z.boolean(),
  ]),
})

/**
 * 截断展示数据并清理显式凭据。
 * @example 模块内部上下文
 * ```ts
 * const text = acpDisplayText('Running checks')
 * ```
 */
export function acpDisplayText(text: string, limit = maxLabel) {
  return core.sanitize.sanitizeText(text.slice(0, limit))
}

/**
 * 将原生计划条目投影到受管事件。
 * @example 模块内部上下文
 * ```ts
 * const event = displayPlan([{ content: 'Run tests', status: 'pending', priority: 'high' }])
 * ```
 */
export function displayPlan(entries: PlanEntry[]) {
  return {
    type: 'plan' as const,
    entries: entries.slice(0, 64).map(({ content, priority, status }) => ({
      content: acpDisplayText(content, 1000),
      priority,
      status,
    })),
  }
}

/**
 * 输出 Agent 当前提供的斜杠命令及参数提示。
 * @example 模块内部上下文
 * ```ts
 * const event = displayCommands([{ name: 'test', description: 'Run tests' }])
 * ```
 */
export function displayCommands(availableCommands: AvailableCommand[]) {
  return {
    type: 'commands' as const,
    commands: availableCommands.slice(0, maxChoices).flatMap(({ name, description, input }) => /^[\w-]{1,100}$/u.test(name)
      ? [
          {
            name,
            description: acpDisplayText(description),
            ...(input?.hint && {
              inputHint: acpDisplayText(input.hint),
            }),
          },
        ]
      : []),
  }
}

function configChoices(option: SessionConfigOption) {
  if (option.type !== 'select')
    return []
  return option.options.slice(0, maxChoices).flatMap(entry => 'group' in entry
    ? entry.options.slice(0, maxChoices).map(value => ({
        ...value,
        group: acpDisplayText(entry.name),
      }))
    : [entry]).slice(0, maxChoices)
}

/**
 * 检查选项类别是否允许受管策略进一步授权。
 * @example 模块内部上下文
 * ```ts
 * const editable = canEditSessionConfig({ id: 'speed', type: 'boolean', category: 'speed', name: 'Speed', currentValue: false })
 * ```
 */
export function canEditSessionConfig(option: SessionConfigOption) {
  return [
    'model',
    'model_config',
    'speed',
    'thought_level',
  ].includes(option.category ?? '')
}

/**
 * 按已公布的原生类型和选项校验用户值。
 * @example 模块内部上下文
 * ```ts
 * const valid = validSessionConfigValue({ id: 'speed', type: 'boolean', name: 'Speed', currentValue: false }, true)
 * ```
 */
export function validSessionConfigValue(option: SessionConfigOption, value: string | boolean) {
  return option.type === 'boolean'
    ? typeof value === 'boolean'
    : typeof value === 'string' && configChoices(option).some(choice => choice.value === value)
}

/**
 * 从会话状态生成含版本的设置事件，移除协议元数据。
 * @example 模块内部上下文
 * ```ts
 * const event = displayConfig([], false, 1)
 * ```
 */
export function displayConfig(options: SessionConfigOption[], editable: boolean, revision: number) {
  return {
    type: 'config' as const,
    editable,
    revision,
    options: options.slice(0, 32).flatMap((option) => {
      if (!option.id || option.id.length > 200
        || (typeof option.currentValue === 'string' && option.currentValue.length > maxLabel)) {
        return []
      }
      return [
        {
          id: option.id,
          name: acpDisplayText(option.name),
          ...(option.description && {
            description: acpDisplayText(option.description),
          }),
          ...(option.category && {
            category: acpDisplayText(option.category, 100),
          }),
          type: option.type,
          editable: editable && canEditSessionConfig(option),
          currentValue: option.currentValue,
          ...(option.type === 'select' && {
            options: configChoices(option).flatMap(({ value, name, description, ...other }) => {
              if (value.length > maxLabel)
                return []
              return [
                {
                  value,
                  name: acpDisplayText(name),
                  ...(description && {
                    description: acpDisplayText(description),
                  }),
                  ...('group' in other && typeof other.group === 'string' && { group: other.group }),
                },
              ]
            }),
          }),
        },
      ]
    }),
  }
}

function displayPath(path: string) {
  const relative = path.startsWith('/workspace/')
    ? path.slice('/workspace/'.length)
    : path
  if (relative.length > 1000 || relative.includes('\\')
    || relative.split('/').some(part => !part || part === '.' || part === '..')) {
    return undefined
  }
  return acpDisplayText(relative, 1000)
}

/**
 * 用于浏览器的工具载荷，不包含原生元数据或完整主机路径。
 * @example 模块内部上下文
 * ```ts
 * const change: DisplayToolContent = { type: 'diff', path: 'note.txt', oldText: null, newText: '正文' }
 * ```
 */
type DisplayToolContent
  = | { type: 'diff', path: string, oldText: string | null, newText: string, truncated?: boolean }
    | { type: 'terminal', terminalId: string }

/**
 * 生成有界差异或终端引用并过滤越界路径。
 * @example 模块内部上下文
 * ```ts
 * const changes = displayToolContent([{ type: 'diff', path: '/workspace/notes.txt', newText: 'Updated' }])
 * ```
 */
export function displayToolContent(content: ToolCallContent[]) {
  return content.slice(0, 8).flatMap<DisplayToolContent>((item) => {
    switch (item.type) {
      case 'diff': {
        const path = displayPath(item.path)
        return path === undefined
          ? []
          : [
              {
                type: 'diff' as const,
                path,
                oldText: item.oldText == null
                  ? null
                  : acpDisplayText(item.oldText, maxContentSize),
                newText: acpDisplayText(item.newText, maxContentSize),
                ...(Math.max(item.oldText?.length ?? 0, item.newText.length) > maxContentSize && { truncated: true }),
              },
            ]
      }
      case 'terminal':
        return item.terminalId.length <= 200
          ? [
              { type: 'terminal' as const, terminalId: item.terminalId },
            ]
          : []
      default:
        return []
    }
  })
}

/**
 * 将可信宿主的终端快照转为安全的纯文本事件。
 * @example 模块内部上下文
 * ```ts
 * const event = displayTerminal('terminal-1', { output: 'ok', truncated: false })
 * ```
 */
export function displayTerminal(terminalId: string, result: TerminalOutputResponse) {
  // 移除非打印控制字符与 ANSI 序列，避免剪贴板、自动链接等控制效果。
  const visible = stripVTControlCharacters(result.output.slice(-maxContentSize)).replace(/\p{Cc}/gu, char => ['\n', '\t'].includes(char)
    ? char
    : '')
  return {
    type: 'terminal' as const,
    terminalId,
    output: acpDisplayText(visible, maxContentSize),
    truncated: result.truncated || result.output.length > maxContentSize,
    ...(result.exitStatus?.exitCode !== undefined && { exitCode: result.exitStatus.exitCode }),
    ...(result.exitStatus?.signal !== undefined && { signal: result.exitStatus.signal }),
  }
}

const fieldName = z.string().min(1).max(100).refine(name => !core.sanitize.isSensitiveKey(name) && !['__proto__', 'constructor', 'prototype'].includes(name))
const label = z.string().max(maxLabel).nullish().transform(literal => literal == null
  ? undefined
  : acpDisplayText(literal))
const fieldBase = { title: label, description: label }
const choice = z.string().max(maxLabel)
const count = z.int().min(0).max(2000).nullish().transform(value => value ?? undefined)
const number = z.number().nullish().transform(value => value ?? undefined)
const enumOption = z.object({
  const: choice,
  title: z.string().max(maxLabel).transform(value => acpDisplayText(value)),
  description: label,
})

/**
 * 接受可供浏览器展示和服务端复核的平面询问 Schema。
 * @example 模块内部上下文
 * ```ts
 * const schema = elicitationFormSchema.parse({ properties: { choice: { type: 'string' } } })
 * ```
 */
export const elicitationFormSchema = z.object({
  type: z.literal('object').default('object'),
  properties: z.record(fieldName, z.discriminatedUnion('type', [
    z.object({
      ...fieldBase,
      type: z.literal('string'),
      writeOnly: z.boolean().optional(),
      minLength: count,
      maxLength: count,
      // 原生正则来自不可信 Agent，当前宿主只接受有界的结构约束。
      pattern: z.null().optional().transform(() => undefined),
      format: z.enum(['email', 'uri', 'date', 'date-time']).nullish().transform(value => value ?? undefined),
      default: z.string().max(2000).nullish().transform(value => value ?? undefined),
      enum: z.array(choice).max(maxChoices).nullish().transform(value => value ?? undefined),
      oneOf: z.array(enumOption).max(maxChoices).nullish().transform(value => value ?? undefined),
    }),
    z.object({
      ...fieldBase,
      type: z.literal('number'),
      minimum: number,
      maximum: number,
      default: number,
    }),
    z.object({
      ...fieldBase,
      type: z.literal('integer'),
      minimum: number,
      maximum: number,
      default: number,
    }),
    z.object({
      ...fieldBase,
      type: z.literal('boolean'),
      default: z.boolean().nullish().transform(value => value ?? undefined),
    }),
    z.object({
      ...fieldBase,
      type: z.literal('array'),
      minItems: count,
      maxItems: count,
      default: z.array(choice).max(maxChoices).nullish().transform(value => value ?? undefined),
      items: z.union([
        z.object({
          type: z.literal('string'),
          enum: z.array(choice).min(1).max(maxChoices),
        }),
        z.object({
          anyOf: z.array(enumOption).min(1).max(maxChoices),
        }),
      ]),
    }),
  ])).default({}),
  required: z.array(fieldName).max(24).nullish().transform(value => value ?? undefined),
}).refine(value => Object.keys(value.properties).length <= 24
  && value.required?.every(name => Object.hasOwn(value.properties, name)) !== false
  && Buffer.byteLength(JSON.stringify(value)) <= 32_768).transform((schema) => {
  for (const field of Object.values(schema.properties)) {
    if (field.type === 'string' && field.writeOnly)
      delete field.default
  }
  return schema
})

/**
 * 校验待返回给原生 Agent 的用户决定。
 * @example 模块内部上下文
 * ```ts
 * const response = elicitationDecisionSchema.parse({ action: 'decline' })
 * ```
 */
export const elicitationDecisionSchema = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('accept'),
    content: z.record(fieldName, z.union([
      z.string().max(2000),
      z.number(),
      z.boolean(),
      z.array(choice).max(maxChoices),
    ])).optional(),
  }),
  z.strictObject({
    action: z.literal('decline'),
  }),
  z.strictObject({
    action: z.literal('cancel'),
  }),
]).refine(value => Buffer.byteLength(JSON.stringify(value)) <= 32_768)

/**
 * 按已公开的字段与值约束检查表单提交。
 * @example 模块内部上下文
 * ```ts
 * const valid = validElicitationContent(elicitationFormSchema.parse({}), {})
 * ```
 */
export function validElicitationContent(schema: z.output<typeof elicitationFormSchema>, content: unknown) {
  try {
    return new AjvJsonSchemaValidator().getValidator({ ...schema, additionalProperties: false })(content).valid
  }
  catch {
    return false
  }
}

/**
 * 在请求交由用户确认之前核验 HTTPS 地址和显式凭据。
 * @example 模块内部上下文
 * ```ts
 * const url = elicitationUrl('https://service.example/authorize')
 * ```
 */
export function elicitationUrl(value: string) {
  const url = value.length <= 2000
    ? URL.parse(value)
    : null
  if (!url || url.protocol !== 'https:' || url.username || url.password
    || core.sanitize.sanitizeText(url.href).includes('[REDACTED]')) {
    return undefined
  }
  return url.href
}
