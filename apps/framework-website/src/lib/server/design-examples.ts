import type { DocLocale } from '../doc-links.js'
import type { DesignExample } from '../docs-types.js'
import { posix } from 'node:path'
import en from '../../../messages/en-US.json'
import ja from '../../../messages/ja-JP.json'
import zh from '../../../messages/zh-CN.json'
import { plainText } from './docs.js'

const messages: Record<DocLocale, Record<string, unknown>> = { 'zh-CN': zh, 'en-US': en, 'ja-JP': ja }

// 每组对应一处跨语言锚点，行名、观察要点和组件链接沿用手册原表。
const groups: Record<string, Record<string, string[]>> = {
  'design': {
    examples: [
      'Metric',
      'Heading',
      'Filters',
      'Currency',
      'Missing',
      'Status',
      'Identifier',
      'Quantity',
      'NoMatch',
      'Stale',
      'Cancel',
      'Refund',
    ],
  },
  'design/workflows': {
    members: ['MemberCrud'],
    queue: ['ReviewQueue'],
    invite: ['InviteSteps'],
    batch: ['BatchReview'],
  },
  'design/layouts': {
    navigation: ['Direct', 'Horizontal', 'Rail', 'Tree'],
    work: [
      'Workspace',
      'Settings',
      'Inbox',
      'Members',
      'Tasks',
      'Dashboard',
    ],
    cards: ['MemberCards'],
    entry: [
      'SignIn',
      'Mobile',
      'Portal',
      'Columns',
      'Editor',
    ],
  },
  'design/interactions': {
    query: [
      'Composition',
      'Draft',
      'Quick',
      'Sort',
      'Last',
      'Details',
    ],
    editing: [
      'Email',
      'Password',
      'Conflict',
      'LongForm',
      'Delete',
      'Submit',
    ],
    recovery: [
      'Skeleton',
      'Empty',
      'Retry',
      'Upload',
      'Session',
      'Gaps',
    ],
    access: [
      'Keys',
      'Find',
      'Focus',
      'Themes',
      'Thumb',
      'Zoom',
    ],
  },
}

const counts: Record<string, number> = {
  Direct: 1,
  Horizontal: 3,
  Rail: 8,
  Tree: 16,
  Keys: 3,
  Find: 16,
}
const sources = import.meta.glob<string>([
  '../components/design/examples/*.svelte',
  '../components/design/counterexamples/*.svelte',
  '../components/ui/layouts/{Settings,Inbox,Mobile}.svelte',
], { eager: true, import: 'default', query: '?raw' })

/** 源文件由构建清单限定。只替换演示中的无参静态消息，不执行 Markdown 或字符串中的代码。 */
export function designExamples(chapter: string, anchor: string | undefined, locale: DocLocale, html: string): DesignExample[] | undefined {
  const names = anchor && groups[chapter]?.[anchor]
  if (!names)
    return
  const rows = [
    ...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g),
  ].map(match =>
    [
      ...match[1].matchAll(/<td>([\s\S]*?)<\/td>/g),
    ].map(cell => plainText(cell[1]))).filter(row => row.length)
  if (rows.length !== names.length || rows.some(row => row.length !== 3))
    throw new Error(`Design table mismatch: ${locale} ${chapter}#${anchor}`)

  function message(key: string) {
    const text = messages[locale][key]
    if (typeof text !== 'string' || !text || text.includes('{'))
      throw new Error(`Expected a static design message: ${locale}/${key}`)
    return text
  }

  function source(file: string, count?: number) {
    const original = sources[file]
    if (!original)
      throw new Error(`Missing design example: ${file}`)
    return original.replace(/^ *import \* as m from '#lib\/paraglide\/messages.js'\r?\n/m, '')
      .replace(/\bm\.(\w+)\(\)/g, (_, key: string) => JSON.stringify(message(key)).replaceAll('<', '\\u003c'))
      .replace('count = 3', `count = ${count ?? 3}`)
      .trimEnd()
  }

  return names.map((name, index) => {
    const count = counts[name]
    const component = count
      ? 'Navigation'
      : name === 'Quick'
        ? 'Members'
        : name
    const path = ['Inbox', 'Mobile', 'Settings'].includes(component)
      ? `../ui/layouts/${component}.svelte`
      : `./examples/${component}.svelte`
    const [title, instruction, outcome] = rows[index]
    const hint = `design_try_${name}`
    const check = `design_check_${name}`
    return {
      name,
      path,
      count,
      title,
      action: messages[locale][hint]
        ? message(hint)
        : instruction,
      result: messages[locale][check]
        ? message(check)
        : outcome,
      problem: message(`design_bad_${name}`),
      fix: message(`design_fix_${name}`),
      code: source(posix.join('../components/design', path), count),
      counterCode: `<!-- ${message('design_warning')} -->\n${source(`../components/design/counterexamples/${name}.svelte`)}`,
    }
  })
}
