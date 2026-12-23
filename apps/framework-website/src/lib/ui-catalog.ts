import type { DocLocale } from './doc-links.js'
import * as m from '#lib/paraglide/messages.js'

/** 组件文档的可序列化信息，浏览器无需加载类型检查器。 */
export interface UiField {
  name: string
  type: string
  required: boolean
  binding: boolean
  kind: 'string' | 'number' | 'boolean' | 'enum' | 'snippet' | 'event' | 'object'
  choices?: (string | number | boolean)[]
  initial?: string
  fields?: string[]
}
export interface UiEntry {
  name: string
  slug: string
  group: string
  description: string
}

export function uiSlug(name: string) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()
}

/** 编辑控件与配置表共享译文。同名参数含义不同时优先匹配组件和参数路径。 */
export function parameterText(component: string, path: string, locale?: DocLocale) {
  const scoped = `${component}_${path.replaceAll('.', '_')}`
  const key = path.slice(path.lastIndexOf('.') + 1)
  const label = m.ui_parameter_label({ key: scoped }, { locale })
  return {
    label: label || m.ui_parameter_label({ key }, { locale }),
    description: m.ui_parameter_description({
      key: label ? scoped : key,
    }, { locale }),
  }
}

/** 只翻译展示文字，原始枚举值和类型用于更新预览、复制代码。 */
export function optionLabel(path: string, value: string | number | boolean, locale?: DocLocale) {
  if (path === 'options.lineNumbers') {
    return value === true
      ? m.ui_normal_lines({}, { locale })
      : value === false
        ? m.ui_no_lines({}, { locale })
        : m.ui_relative_lines({}, { locale })
  }
  const key = value === ''
    ? 'all'
    : String(value)
  return m.ui_option_label({ key: `${path}_${key}` }, { locale })
    || m.ui_option_label({ key }, { locale })
    || key
}

/** 类型提取器将对象成员写成 name?: Type，译文只使用成员名。 */
export function memberPath(field: string, member: string) {
  return `${field}.${member.split(':', 1)[0].replace(/\?$/, '')}`
}
