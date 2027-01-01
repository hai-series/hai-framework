import type { z } from 'zod'
import type {
  ValidationFormError,
  ZodMessageGetter,
} from '../core-types.js'
import { en } from 'zod/locales'

/**
 * @h-ai/core — Zod 校验错误的 i18n 映射工具
 *
 * 把 Zod 的 issues 转换为带本地化消息的扁平错误列表。
 *
 * 设计原则：
 * - 使用 Zod 自带的英文消息生成器识别默认文案。
 * - 不绑定具体的 i18n 字典；调用方注入 `ZodMessageGetter`，由 kit / serv / api-client
 *   各自映射到自己的消息表。
 * - 只翻译 Zod 默认英文消息；schema 中显式传入的业务消息原样保留。
 *
 * 适合在表单校验、接口入参校验、配置校验等场景下，把 Zod 默认英文错误统一映射为
 * 调用方模块自己的本地化消息。
 *
 * @example
 * ```ts
 *
 * import { type ZodMessageGetter, core } from '@h-ai/core'
 * import { z } from 'zod'
 *
 * const LoginSchema = z.object({
 *   email: z.email(),
 *   password: z.string().min(8),
 * })
 *
 * const getMessage: ZodMessageGetter
 *   = core.zodValidation.createPrefixedZodMessageGetter('serv', (messageKey, params) => {
 *     if (messageKey === 'serv_validationEmail')
 *       return '请输入合法邮箱地址'
 *     if (messageKey === 'serv_validationStringMin')
 *       return `至少输入 ${params?.min} 个字符`
 *     return '输入不合法'
 *   })
 *
 * const result = LoginSchema.safeParse({ email: 'bad', password: '123' })
 * if (!result.success) {
 *   const errors = core.zodValidation.mapZodErrorToFormErrors(result.error, getMessage)
 *   // errors => [
 *   //   { field: 'email', message: '请输入合法邮箱地址' },
 *   //   { field: 'password', message: '至少输入 8 个字符' },
 *   // ]
 * }
 * ```
 *
 * @module core-zod-mapper
 */

/**
 * 创建按固定前缀派生消息 key 的 `ZodMessageGetter`。
 *
 * 适用于模块消息键遵循 `{prefix}_{ZodValidationMessageKey}` 命名约定的场景，
 * 例如 `serv_validationRequired`、`kit_validationEmail`。
 *
 * @param prefix - 模块消息前缀，如 `serv`、`kit`
 * @param getMessage - 实际消息获取函数，接收带前缀的消息 key
 * @returns 可注入给 `core.zodValidation.*` 的 `ZodMessageGetter`
 *
 * @example
 * ```ts
 * const getMessage = createPrefixedZodMessageGetter<string>(
 *   'serv',
 *   (messageKey, params) => `${messageKey}:${params?.min ?? ''}`,
 * )
 *
 * getMessage('validationStringMin', { min: 3 })
 * // 'serv_validationStringMin:3'
 * ```
 */
function createPrefixedZodMessageGetter<TMessageKey extends string>(
  prefix: string,
  getMessage: (messageKey: TMessageKey, params?: Record<string, string | number>) => string,
): ZodMessageGetter {
  return (key, params) => getMessage(`${prefix}_${key}` as TMessageKey, params)
}

const englishMessage = en().localeError

/** 只读取有可展示文案和明确路径的校验问题，避免把任意 errors 误当作表单错误。 */
function extractZodIssues(error: unknown): z.core.$ZodIssue[] {
  if (!error || typeof error !== 'object' || !('issues' in error) || !Array.isArray(error.issues))
    return []
  const issues: unknown[] = error.issues
  return issues.filter((issue): issue is z.core.$ZodIssue =>
    issue !== null && typeof issue === 'object'
    && 'message' in issue && typeof issue.message === 'string'
    && 'path' in issue && Array.isArray(issue.path)
    && issue.path.every(part => typeof part === 'string' || typeof part === 'number' || typeof part === 'symbol'),
  )
}

/**
 * 按 Zod 的默认消息精确比较，保留用户定制的提示。
 * 默认不保留原始输入，类型错误只能从消息中还原末尾的类型名。
 */
function isDefaultZodMessage(issue: z.core.$ZodIssue): boolean {
  if (!issue.code)
    return false
  try {
    const expected = englishMessage({ input: undefined, ...issue })
    if (issue.code === 'invalid_type' && issue.input === undefined)
      return issue.message.replace(/, received [-\w$]+$/, ', received undefined') === expected
    return issue.message === expected
  }
  catch {
    // 调用方可以传入已序列化的问题。缺少限制值或枚举值无法格式化时，保留原消息。
    return false
  }
}

function formatLimit(value: number | bigint | undefined): string | undefined {
  if (typeof value === 'number' || typeof value === 'bigint')
    return String(value)
  return undefined
}

/**
 * 把单条 Zod issue 转为本地化消息。
 *
 * 如果 issue 携带自定义消息（非 Zod 默认英文），直接返回原消息。
 *
 * @param issue - 单条 Zod issue
 * @param getMessage - 调用方注入的消息获取器
 * @returns 本地化后的消息；若 issue.message 为业务自定义消息则原样返回
 *
 * @example
 * ```ts
 * const message = localizeZodIssue(
 *   {
 *     path: ['email'],
 *     code: 'invalid_format',
 *     format: 'email',
 *     message: 'Invalid email address',
 *   },
 *   key => key === 'validationEmail' ? '请输入合法邮箱地址' : '输入不合法',
 * )
 * ```
 */
function localizeZodIssue(
  issue: z.core.$ZodIssue,
  getMessage: ZodMessageGetter,
): string {
  if (!isDefaultZodMessage(issue))
    return issue.message

  if (issue.code === 'unrecognized_keys')
    return getMessage('validationUnexpectedFields')

  if (issue.code === 'too_small') {
    const min = formatLimit(issue.minimum)
    if (issue.origin === 'string' && min)
      return getMessage('validationStringMin', { min })
    if ((issue.origin === 'number' || issue.origin === 'bigint') && min)
      return getMessage('validationNumberMin', { min })
    if (issue.origin === 'array' && min)
      return getMessage('validationArrayMin', { min })
    if (min)
      return getMessage('validationTooSmall', { min })
  }

  if (issue.code === 'too_big') {
    const max = formatLimit(issue.maximum)
    if (issue.origin === 'string' && max)
      return getMessage('validationStringMax', { max })
    if ((issue.origin === 'number' || issue.origin === 'bigint') && max)
      return getMessage('validationNumberMax', { max })
    if (issue.origin === 'array' && max)
      return getMessage('validationArrayMax', { max })
    if (max)
      return getMessage('validationTooBig', { max })
  }

  if (issue.code === 'invalid_type') {
    if (issue.message.endsWith(', received undefined'))
      return getMessage('validationRequired')
    return getMessage('validationInvalidType')
  }

  if (issue.code === 'invalid_format') {
    if (issue.format === 'email')
      return getMessage('validationEmail')
    if (issue.format === 'url')
      return getMessage('validationUrl')
    if (issue.format === 'uuid')
      return getMessage('validationUuid')
    return getMessage('validationInvalid')
  }

  if (issue.code === 'invalid_value')
    return getMessage('validationEnum')

  return getMessage('validationInvalid')
}

/**
 * 把 Zod issue 列表转为扁平 `ValidationFormError[]`，字段路径用点号拼接。
 *
 * @param issues - 待转换的 Zod issue 列表
 * @param getMessage - 调用方注入的消息获取器
 * @returns 扁平化后的表单错误列表
 *
 * @example
 * ```ts
 * const errors = mapZodIssuesToFormErrors(
 *   [
 *     {
 *       path: ['profile', 'email'],
 *       code: 'invalid_format',
 *       format: 'email',
 *       message: 'Invalid email address',
 *     },
 *   ],
 *   key => key === 'validationEmail' ? '请输入合法邮箱地址' : '输入不合法',
 * )
 * // [{ field: 'profile.email', message: '请输入合法邮箱地址' }]
 * ```
 */
function mapZodIssuesToFormErrors(
  issues: z.core.$ZodIssue[],
  getMessage: ZodMessageGetter,
): ValidationFormError[] {
  return issues.map(issue => ({
    field: issue.path.map(String).join('.') || '_',
    message: localizeZodIssue(issue, getMessage),
  }))
}

/**
 * 将 ZodError 的校验问题转成表单能按路径展示的提示。safeParse 失败时传入 result.error。
 *
 * @param error - safeParse 失败结果中的 error，读取其 issues 数组
 * @param getMessage - 调用方注入的消息获取器
 * @returns 点号路径和提示文案组成的列表；空路径映射为 _，跳过缺少路径或文案的条目。
 *
 * @example
 * ```ts
 * const errors = mapZodErrorToFormErrors(
 *   {
 *     issues: [
 *       { path: ['email'], code: 'invalid_format', format: 'email', message: 'Invalid email address' },
 *     ],
 *   },
 *   key => key === 'validationEmail' ? '请输入合法邮箱地址' : '输入不合法',
 * )
 * ```
 */
function mapZodErrorToFormErrors(
  error: unknown,
  getMessage: ZodMessageGetter,
): ValidationFormError[] {
  return mapZodIssuesToFormErrors(extractZodIssues(error), getMessage)
}

// ─── 命名空间出口 ───

/**
 * Zod 校验 i18n 工具集合（通过 `core.zodValidation` 暴露）。
 *
 * 按最小知识原则，仅暴露调用方真正需要的两个入口：
 * 1. `createPrefixedZodMessageGetter()`：把模块前缀与消息获取器适配起来
 * 2. `mapZodErrorToFormErrors()`：一步完成 ZodError → 本地化扁平错误列表
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const tools = core.zodValidation
 * tools.mapZodErrorToFormErrors({ issues: [{ path: ['name'], code: 'invalid_type', expected: 'string', message: 'Invalid input' }] }, key => key)
 * ```
 */
export const zodValidation = {
  createPrefixedZodMessageGetter,
  mapZodErrorToFormErrors,
}
