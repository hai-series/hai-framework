/**
 * 工具调用的显示状态。取消状态可由宿主在结束当前轮次时提供。
 * @example
 * ```ts
 * import type { AcpToolStatus } from '@h-ai/ui/components/scenes/ai/index'
 * const status: AcpToolStatus = 'in_progress'
 * ```
 */
export type AcpToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'cancelled'

/**
 * 授权选项的 ID 与显示文本由宿主提供。
 * @example
 * ```ts
 * import type { AcpPermissionOption } from '@h-ai/ui/components/scenes/ai/index'
 * const option: AcpPermissionOption = { id: 'once', label: '允许一次', kind: 'allow_once' }
 * ```
 */
export interface AcpPermissionOption {
  id: string
  label: string
  kind?: 'allow_once' | 'allow_always' | 'reject_once' | 'reject_always'
}

/**
 * 智能体报告的计划项。
 * @example
 * ```ts
 * import type { AcpPlanEntry } from '@h-ai/ui/components/scenes/ai/index'
 * const task: AcpPlanEntry = { content: '阅读项目说明', status: 'pending' }
 * ```
 */
export interface AcpPlanEntry {
  id?: string
  content: string
  status: 'pending' | 'in_progress' | 'completed'
  priority?: 'high' | 'medium' | 'low'
}

/**
 * 宿主可安全展示的会话配置项。可按配置项禁用修改。
 * @example
 * ```ts
 * import type { AcpConfigOption } from '@h-ai/ui/components/scenes/ai/index'
 * const option: AcpConfigOption = { id: 'preview', label: '预览', type: 'boolean', value: true }
 * ```
 */
export type AcpConfigOption = {
  id: string
  label: string
  description?: string
  disabled?: boolean
} & ({
  type: 'select'
  value: string
  options: readonly { value: string, label: string, group?: string }[]
} | {
  type: 'boolean'
  value: boolean
})

/**
 * 智能体公布的斜杠命令。选中后由宿主填充输入框。
 * @example
 * ```ts
 * import type { AcpCommand } from '@h-ai/ui/components/scenes/ai/index'
 * const command: AcpCommand = { name: 'review', inputHint: '[路径]' }
 * ```
 */
export interface AcpCommand {
  name: string
  description?: string
  inputHint?: string
}

/**
 * 可选中的会话摘要。可用 ISO 8601 时间提供上次更新日期。
 * @example
 * ```ts
 * import type { AcpSessionSummary } from '@h-ai/ui/components/scenes/ai/index'
 * const session: AcpSessionSummary = { id: 'one', title: '项目审查' }
 * ```
 */
export interface AcpSessionSummary {
  id: string
  title?: string
  updatedAt?: string
}

/**
 * 用户输入的原始类型。宿主根据原始 ACP 请求再次校验。
 * @example
 * ```ts
 * import type { AcpElicitationValue } from '@h-ai/ui/components/scenes/ai/index'
 * const value: AcpElicitationValue = ['docs', 'tests']
 * ```
 */
export type AcpElicitationValue = string | number | boolean | string[]

/**
 * ACP 表单问题经过宿主整理后的单个字段。
 * @example
 * ```ts
 * import type { AcpElicitationField } from '@h-ai/ui/components/scenes/ai/index'
 * const field: AcpElicitationField = { name: 'count', label: '数量', type: 'integer', min: 1 }
 * ```
 */
export type AcpElicitationField = {
  name: string
  label: string
  description?: string
  required?: boolean
} & ({
  type: 'string'
  /** 仅控制输入遮罩，凭据应使用外部授权。 */
  writeOnly?: boolean
  default?: string
  minLength?: number
  maxLength?: number
  format?: 'email' | 'uri' | 'date' | 'date-time'
} | {
  type: 'number' | 'integer'
  default?: number
  min?: number
  max?: number
} | {
  type: 'boolean'
  default?: boolean
} | {
  type: 'select' | 'multi-select'
  default?: string | string[]
  choices: readonly { value: string, label: string }[]
  minItems?: number
  maxItems?: number
})

/**
 * 需要用户输入的请求。同一挂载控件可按请求 ID 刷新表单。
 * @example
 * ```ts
 * import type { AcpElicitationRequest } from '@h-ai/ui/components/scenes/ai/index'
 * const request: AcpElicitationRequest = { id: 'one', mode: 'url', url: 'https://example.com/connect', message: '连接账户' }
 * ```
 */
export type AcpElicitationRequest = {
  id: string
  message: string
} & ({
  mode: 'form'
  fields: readonly AcpElicitationField[]
} | {
  mode: 'url'
  url: string
})

/**
 * 用户明确提交、拒绝或关闭请求时交给宿主的结果。
 * @example
 * ```ts
 * import type { AcpElicitationResponse } from '@h-ai/ui/components/scenes/ai/index'
 * const response: AcpElicitationResponse = { action: 'accept', content: { count: 2 } }
 * ```
 */
export type AcpElicitationResponse
  = | { action: 'accept', content?: Record<string, AcpElicitationValue> }
    | { action: 'decline' | 'cancel' }
