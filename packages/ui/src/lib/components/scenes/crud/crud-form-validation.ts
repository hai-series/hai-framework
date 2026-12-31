/** CRUD 客户端字段校验；仅返回消息键，避免错误文案锁定在提交时的语言。 */
import type { FormValidationIssue } from '../../../internal/form-validation.svelte.js'
import type { CrudFieldDef } from './crud-controller.svelte.js'

/**
 * 输入框显示和改动判断使用同一个本地时间值，避免原样保存时丢失秒和毫秒。
 * @param field - 当前编辑字段。
 * @param value - 列表记录或编辑器中的原值。
 * @returns 适合输入控件显示的文本。
 * @example 模块内部上下文
 * ```ts
 * const value = crudInputText({ id: 'time', type: 'datetime', label: 'Time' }, '2027-01-01T08:00')
 * ```
 */
export function crudInputText(field: CrudFieldDef, value: unknown): string {
  if (field.type !== 'datetime' || !value)
    return String(value ?? '')
  if (typeof value === 'string' && !value.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(value))
    return value
  const date = value instanceof Date
    ? value
    : new Date(String(value))
  if (Number.isNaN(date.getTime()))
    return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/**
 * 编辑校验与提交共用同一比较规则。多选按集合比较，时间按控件显示精度比较。
 * @example 模块内部上下文
 * ```ts
 * const changed = isCrudValueChanged({ id: 'name', label: 'Name', type: 'text' }, 'Ada', 'Lin')
 * ```
 */
export function isCrudValueChanged(field: CrudFieldDef | undefined, previous: unknown, value: unknown): boolean {
  if (Object.is(previous, value))
    return false
  if (field?.type === 'multi-select' && Array.isArray(value)) {
    const before = new Set(Array.isArray(previous)
      ? previous.map(String)
      : [])
    return before.size !== value.length || value.some(option => !before.has(String(option)))
  }
  if (field?.type === 'datetime')
    return crudInputText(field, previous) !== crudInputText(field, value)
  return (previous ?? '') !== (value ?? '')
}

/**
 * 按字段类型和声明约束生成可翻译错误，不承担服务端验证。
 * @param field - 需要校验的 CRUD 字段定义。
 * @param value - 待处理或校验的值。
 * @returns 可翻译的约束错误；合法输入返回 undefined。
 *
 * @example 模块内部上下文
 * ```ts
 * const issue = getCrudValidationIssue({ id: 'email', label: '邮箱', type: 'email', validation: { required: true } }, '')
 * const key = issue?.key
 * ```
 */
export function getCrudValidationIssue(field: CrudFieldDef, value: unknown): FormValidationIssue | undefined {
  const rules = field.validation
  const empty = value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0)
  if (rules?.required && (empty || (value === false && (field.type === 'boolean' || field.type === 'checkbox'))))
    return { key: 'form_required' }
  if (empty)
    return undefined

  if (field.type === 'number') {
    const number = typeof value === 'number'
      ? value
      : Number(value)
    if (!Number.isFinite(number))
      return { key: 'form_number' }
    if (rules?.min !== undefined && number < rules.min) {
      return {
        key: 'form_min',
        params: { min: rules.min },
      }
    }
    if (rules?.max !== undefined && number > rules.max) {
      return {
        key: 'form_max',
        params: { max: rules.max },
      }
    }
  }
  else if (typeof value === 'string') {
    if (rules?.min !== undefined && value.length < rules.min) {
      return {
        key: 'form_min_length',
        params: { min: rules.min },
      }
    }
    if (rules?.max !== undefined && value.length > rules.max) {
      return {
        key: 'form_max_length',
        params: { max: rules.max },
      }
    }
  }

  if (field.type === 'email' && !/^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*$/i.test(String(value)))
    return { key: 'form_email' }
  if (field.type === 'url') {
    if (!URL.canParse(String(value)))
      return { key: 'form_url' }
  }
  if (rules?.pattern) {
    try {
      if (!new RegExp(`^(?:${rules.pattern})$`, 'v').test(String(value)))
        return { key: 'form_pattern' }
    }
    catch {
      return { key: 'form_pattern' }
    }
  }
  return undefined
}
