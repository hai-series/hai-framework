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
