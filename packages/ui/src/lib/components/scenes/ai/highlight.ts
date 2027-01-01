/**
 * @h-ai/ui — Shiki 语法高亮引擎
 *
 * 基于 Shiki 的同步语法高亮工具，使用 CSS Variables 主题实现 DaisyUI 自适应。
 *
 * @module highlight
 */

import type { LanguageRegistration } from 'shiki/core'
import langC from '@shikijs/langs/c'
import langCppMacro from '@shikijs/langs/cpp-macro'
import langCsharp from '@shikijs/langs/csharp'
import langCss from '@shikijs/langs/css'
import langDiff from '@shikijs/langs/diff'
import langDockerfile from '@shikijs/langs/dockerfile'
import langDotenv from '@shikijs/langs/dotenv'
import langGo from '@shikijs/langs/go'
import langGraphql from '@shikijs/langs/graphql'
import langHaml from '@shikijs/langs/haml'
import langHtml from '@shikijs/langs/html'
import langIni from '@shikijs/langs/ini'
import langJava from '@shikijs/langs/java'
import langJavascript from '@shikijs/langs/javascript'
import langJson from '@shikijs/langs/json'
import langKotlin from '@shikijs/langs/kotlin'
import langLua from '@shikijs/langs/lua'
import langMarkdown from '@shikijs/langs/markdown'
import langNginx from '@shikijs/langs/nginx'
import langPhp from '@shikijs/langs/php'
import langPowershell from '@shikijs/langs/powershell'
import langPython from '@shikijs/langs/python'
import langRust from '@shikijs/langs/rust'
import langScss from '@shikijs/langs/scss'
import langShell from '@shikijs/langs/shellscript'
import langSql from '@shikijs/langs/sql'
import langSvelte from '@shikijs/langs/svelte'
import langSwift from '@shikijs/langs/swift'
import langToml from '@shikijs/langs/toml'
import langTypescript from '@shikijs/langs/typescript'
import langXml from '@shikijs/langs/xml'
import langYaml from '@shikijs/langs/yaml'
import langCpp from '@wooorm/starry-night/source.c++'
import langRuby from '@wooorm/starry-night/source.ruby'
import { createCssVariablesTheme, createHighlighterCoreSync } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

const THEME_NAME = 'hai-adaptive'
const grammars: LanguageRegistration[][] = [
  langJavascript,
  langTypescript,
  langPython,
  langJava,
  langGo,
  langRust,
  langC,
  // C++ 语法复用 source.c，仅追加扩展规则。
  [
    ...langC,
    {
      ...langCpp,
      name: 'cpp',
      aliases: ['c++'],
      repository: langCpp.repository ?? {},
    },
  ],
  langCsharp,
  // Ruby 采用独立语法，不再引入包含全部 C++ 宏规则的嵌入语言包。
  [
    {
      ...langRuby,
      name: 'ruby',
      aliases: ['rb'],
      repository: langRuby.repository ?? {},
    },
  ],
  langPhp,
  langSwift,
  langKotlin,
  langSql,
  langShell,
  langHtml,
  langXml,
  langCss,
  langScss,
  langJson,
  langYaml,
  langToml,
  langMarkdown,
  langDiff,
  langDockerfile,
  langDotenv,
  langIni,
  langNginx,
  langPowershell,
  langSvelte,
  langGraphql,
  langHaml,
  langCppMacro,
  langLua,
]

// 查询支持情况只读语法元数据。首次使用某门语言时，连同它的嵌入语言一起注册。
const languages = new Map<string, LanguageRegistration[]>()
for (const group of grammars) {
  for (const language of group) {
    for (const id of [
      language.name,
      ...language.aliases ?? [],
    ]) {
      const existing = languages.get(id)
      if (!existing || existing.length > group.length)
        languages.set(id, group)
    }
  }
}

let highlighter: ReturnType<typeof createHighlighterCoreSync> | undefined

/** 首次渲染代码时初始化，纯文本页面无需构建正则引擎。 */
function getHighlighter() {
  highlighter ??= createHighlighterCoreSync({
    themes: [
      createCssVariablesTheme({
        name: THEME_NAME,
        variablePrefix: '--hai-hl-',
        variableDefaults: {},
        fontStyle: true,
      }),
    ],
    langs: [],
    engine: createJavaScriptRegexEngine(),
  })
  return highlighter
}

// ─── 语言别名映射（常用简写） ───

const LANG_ALIASES: Record<string, string> = {
  'js': 'javascript',
  'ts': 'typescript',
  'py': 'python',
  'rb': 'ruby',
  'rs': 'rust',
  'sh': 'bash',
  'shell': 'bash',
  'zsh': 'bash',
  'ps1': 'powershell',
  'pwsh': 'powershell',
  'env': 'dotenv',
  'yml': 'yaml',
  'c++': 'cpp',
  'c#': 'csharp',
  'cs': 'csharp',
  'kt': 'kotlin',
  'gql': 'graphql',
  'md': 'markdown',
  'plaintext': 'text',
  'plain': 'text',
  'txt': 'text',
}

/**
 * 解析语言标识符为 Shiki 支持的语言名
 */
function resolveLang(lang: string) {
  const normalized = lang.toLowerCase().trim()
  if (normalized === '' || normalized === 'text' || normalized === 'plaintext')
    return null

  const resolved = LANG_ALIASES[normalized] ?? normalized
  const group = languages.get(resolved)
  return group
    ? { name: resolved, group }
    : null
}

/**
 * 从 codeToHtml 输出中提取 <code> 标签内的 innerHTML
 */
function extractCodeInnerHtml(html: string): string {
  const startTag = '<code>'
  const endTag = '</code>'
  const start = html.indexOf(startTag)
  const end = html.lastIndexOf(endTag)
  if (start === -1 || end === -1)
    return html
  return html.slice(start + startTag.length, end)
}

/**
 * 检查给定语言标识符是否受支持
 *
 * @param lang - 语言标识符（支持别名如 js、ts、py）
 * @returns 是否支持该语言
 *
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const supported = ui.isLanguageSupported('typescript')
 * ```
 */
export function isLanguageSupported(lang: string): boolean {
  return resolveLang(lang) !== null
}

/**
 * 使用 Shiki 执行代码高亮
 *
 * 输出为 HTML 片段（不含 <pre><code> 包裹），可直接嵌入自定义容器。
 * 使用 CSS Variables 主题，颜色通过 `--hai-hl-*` CSS 变量控制。
 *
 * @param text - 代码文本
 * @param lang - 语言标识符
 * @returns 高亮后的 HTML 片段
 *
 * @example
 * ```ts
 * import { ui } from '@h-ai/ui'
 * const html = ui.highlightCode('const count = 42', 'typescript')
 * // 返回已转义/高亮后的代码 HTML，未知语言回退安全纯文本。
 * ```
 */
export function highlightCode(text: string, lang: string): string {
  const resolved = resolveLang(lang)
  if (!resolved)
    return ''

  const engine = getHighlighter()
  if (!engine.getLoadedLanguages().includes(resolved.name))
    engine.loadLanguageSync(resolved.group)
  const html = engine.codeToHtml(text, { lang: resolved.name, theme: THEME_NAME })
  return extractCodeInnerHtml(html)
}
