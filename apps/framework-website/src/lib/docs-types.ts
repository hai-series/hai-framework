import type { DocLocale } from './doc-links.js'

/** 文档导航由 docs/usage/navigation.json 人工维护，官网只负责阅读呈现。 */
export interface DocNode {
  id: string
  title: string
  /** 各语言的侧栏名称；例如包名在三种语言下相同，可以省略。 */
  titles?: Partial<Record<DocLocale, string>>
  path: string
  children?: DocNode[]
}

export interface DocNavigation {
  version: number
  locales: Record<string, { title: string, path: string }>
  sections: DocNode[]
  design: DocNode[]
}

export interface SearchEntry {
  title: string
  href: string
  text: string
  sourceLocale: DocLocale
  partialTranslation: boolean
}

/** 仅设计规范的小节会附加实操示例。路径来自构建清单，源码只用于阅读和复制。 */
export interface DesignExample {
  name: string
  path: string
  count?: number
  title: string
  action: string
  result: string
  problem: string
  fix: string
  code: string
  counterCode: string
}

/** 供手册和设计规范共同渲染的静态数据。只传递处理过的 HTML。 */
export interface DocumentPageData {
  design: boolean
  componentLinks?: Record<string, string>
  document: {
    file: string
    title: string
    description: string
    locale: DocLocale
    sourceLocale: DocLocale
    sourceUrl: string
    partialTranslation: boolean
    headings: { id: string, title: string, depth: number }[]
    sections: {
      id?: string
      sanitized: string
      lab?: { anchor: string, examples: DesignExample[], reference: string }
    }[]
  }
}
