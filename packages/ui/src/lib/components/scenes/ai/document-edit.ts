import type { Token, Tokens } from 'marked'
import type { MarkdownSelectionSnapshot } from './document-types.js'
import { Marked } from 'marked'
import { isClosedFencedCodeBlock, renderMarkdownDocument } from './document-parse.js'
import { createEditorMarkdownExtensions } from './editor-markdown-extensions.js'
import { sanitizeImageSrc, sanitizeLinkHref } from './safe-html.js'

/**
 * 保留复杂源码的可视编辑快照；结构变化失败时不能覆盖原文。
 * @example 模块内部上下文
 * ```ts
 * const result: MarkdownEditResult = { success: true, content: '# 简介' }
 * ```
 */
export type MarkdownEditResult = { success: true, content: string } | { success: false }

/**
 * 当前编辑 DOM 与原始 Markdown 的绑定。
 * @example 模块内部上下文
 * ```ts
 * const session: MarkdownEditSession = { enabled: false, read: () => ({ success: false }), readSelection: () => ({ success: false }) }
 * ```
 */
export interface MarkdownEditSession {
  enabled: boolean
  read: () => MarkdownEditResult
  readSelection: (snapshot: MarkdownSelectionSnapshot) => { success: true, selectedText: string } | { success: false }
}

/** 只忽略排版空白和 Svelte 标记，不忽略有内容的文本。 */
function nodes(host: Node): Node[] {
  return [...host.childNodes].filter(node => node.nodeType !== Node.COMMENT_NODE
    && (node.nodeType !== Node.TEXT_NODE || !!node.textContent?.trim()))
}

/**
 * 文档内的独立源码编辑区。原始围栏只在源码或语言修改后重建。
 * @example 模块内部上下文
 * ```ts
 * const block: DocumentFenceValue = { marker: '~~~', language: 'ts', code: 'const n = 1' }
 * ```
 */
export interface DocumentFenceValue {
  marker: string
  language: string
  code: string
}

function readFence(token: Token): DocumentFenceValue | undefined {
  if (token.type !== 'code')
    return
  const start = /^(`{3,}|~{3,})[ \t]*([\w+.#-]*)$/.exec(token.raw.split('\n', 1)[0]!.trimEnd())
  const code = token as Tokens.Code
  if (!start || !isClosedFencedCodeBlock(code))
    return
  return { marker: start[1]!, language: start[2]!, code: code.text }
}

/** 源码内的同类围栏不能截断外层块，代码原文不做 HTML 或 Markdown 转义。 */
function writeFence(value: DocumentFenceValue): string {
  const char = value.marker[0]!
  let width = value.marker.length
  for (const line of value.code.split('\n')) {
    const text = line.trim()
    if (text.length >= width && [...text].every(item => item === char))
      width = text.length + 1
  }
  const marker = char.repeat(width)
  return `${marker}${value.language}\n${value.code}\n${marker}`
}

/** 保留现有转义语义，避免输入被重新解释为 Markdown 结构。 */
function escapeText(text: string): string {
  return text.replaceAll('\u200B', '').replaceAll('\u00A0', ' ').replaceAll('&', '&amp;').replace(/([\\`*_[\]<>~#])/g, '\\$1')
}

// 仅信任编辑器创建的图片。禁用网络加载时占位节点不含地址，仍能写回完整源码。
const imageMarkdown = new WeakMap<HTMLElement, string>()

/**
 * 生成可单独移除的图片块，显示与重新打开文档使用同一套渲染和图片策略。
 * @example 模块内部上下文
 * ```ts
 * const block = createMarkdownImage('/guide.png', '指南', false)
 * ```
 */
export function createMarkdownImage(address: string, alt: string, remoteImages: boolean): HTMLElement | undefined {
  const src = sanitizeImageSrc(address)
  if (!src || /[<>\\\r\n]/.test(src) || !URL.canParse(src, document.baseURI))
    return
  const markdown = `![${escapeText(alt.replace(/[\r\n]+/g, ' '))}](<${src}>)`
  const block = renderMarkdownDocument(markdown, { remoteImages }).blocks[0]
  if (block?.kind !== 'html')
    return
  const template = document.createElement('template')
  template.innerHTML = block.html
  const image = template.content.firstElementChild
  if (!(image instanceof HTMLParagraphElement) || !image.querySelector(':scope > :is(img,.hai-md-image-placeholder):only-child'))
    return
  imageMarkdown.set(image, markdown)
  return image
}

/** 支持的行内结构不包含原始 HTML、图像和私有扩展。 */
function supported(token: Token): boolean {
  if (![
    'text',
    'escape',
    'strong',
    'em',
    'del',
    'codespan',
    'link',
    'br',
  ].includes(token.type)) {
    return false
  }
  return !('tokens' in token) || !Array.isArray(token.tokens) || token.tokens.every(supported)
}

// 只有标准的单层块能从编辑后的 DOM 无损还原。用词法记号区分原始 HTML 与链接中的尖括号。
function supportedBlock(token: Token): boolean {
  if (token.type === 'table') {
    const table = token as Tokens.Table
    return [table.header, ...table.rows].every(row => row.every(cell => cell.tokens.every(supported)))
  }
  if (token.type === 'list') {
    const list = token as Tokens.List
    return list.items.every(item => !item.task && item.tokens.every(supported))
  }
  if (token.type === 'blockquote') {
    const quote = token as Tokens.Blockquote
    return !quote.tokens.length || (quote.tokens.length === 1 && quote.tokens[0]?.type === 'paragraph'
      && (quote.tokens[0] as Tokens.Paragraph).tokens.every(supported))
  }
  return false
}

/** 已编辑普通块的受限行内序列化；未知结构显式失败。 */
function inline(node: Node): string | undefined {
  if (node.nodeType === Node.TEXT_NODE)
    return escapeText(node.textContent ?? '')
  if (!(node instanceof HTMLElement))
    return undefined
  if (node.tagName === 'BR') {
    return node.nextSibling || node.previousSibling
      ? '  \n'
      : ''
  }
  const parts = [...node.childNodes].map(inline)
  if (parts.includes(undefined))
    return undefined
  const text = parts.join('')
  if (!text)
    return ''
  switch (node.tagName) {
    case 'DIV': case 'LI': case 'BLOCKQUOTE': case 'TH': case 'TD':
    case 'P': case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': return text
    case 'STRONG': case 'B': return `**${text}**`
    case 'EM': case 'I': return `*${text}*`
    case 'DEL': case 'S': return `~~${text}~~`
    case 'CODE': {
      const code = node.textContent?.replaceAll('\u200B', '') ?? ''
      const width = Math.max(1, ...[
        ...code.matchAll(/`+/g),
      ].map(match => match[0].length + 1))
      const fence = '`'.repeat(width)
      return `${fence}${code.startsWith('`') || code.endsWith('`') || (code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code))
        ? ` ${code} `
        : code}${fence}`
    }
    case 'A': {
      const href = sanitizeLinkHref(node.getAttribute('href'))
      const title = node.getAttribute('title')
      const suffix = title === null
        ? ''
        : ` "${title.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
      return href
        ? `[${text}](<${href.replaceAll('>', '%3E')}>${suffix})`
        : undefined
    }
    default: return undefined
  }
}

/** 可视化操作只接受可无损转回普通 Markdown 的块。 */
function serializeBlock(node: Node): string | undefined {
  if (node.nodeType === Node.TEXT_NODE)
    return escapeText(node.textContent ?? '')
  if (!(node instanceof HTMLElement))
    return undefined
  if (node.tagName === 'HR')
    return '---'
  if (imageMarkdown.has(node))
    return imageMarkdown.get(node)
  if (node.matches('.hai-md-table-wrap')) {
    const table = node.firstElementChild
    if (!(table instanceof HTMLTableElement) || node.children.length !== 1 || !table.tHead?.rows[0]?.cells.length)
      return undefined
    const headers = [...table.tHead.rows[0].cells]
    const alignment = headers.map(({ style }) => {
      switch (style.textAlign) {
        case 'left': return ':---'
        case 'right': return '---:'
        case 'center': return ':---:'
        default: return '---'
      }
    })
    const rows: string[] = []
    for (const row of table.rows) {
      if (row.cells.length !== headers.length)
        return undefined
      const cells: string[] = []
      for (const cell of row.cells) {
        const value = inline(cell)
        if (value === undefined || cell.colSpan !== 1 || cell.rowSpan !== 1)
          return undefined
        cells.push(value.trim().replaceAll('|', '\\|').replace(/\s*\n/g, ' '))
      }
      rows.push(`| ${cells.join(' | ')} |`)
    }
    rows.splice(1, 0, `| ${alignment.join(' | ')} |`)
    return rows.join('\n')
  }
  if (node.matches('ul,ol')) {
    const items: string[] = []
    for (const item of nodes(node)) {
      if (!(item instanceof HTMLLIElement))
        return undefined
      const value = inline(item)
      if (value === undefined)
        return undefined
      const prefix = node instanceof HTMLOListElement
        ? `${node.start + items.length}. `
        : '- '
      items.push(prefix + value.trimEnd().replaceAll('\n', `\n${' '.repeat(prefix.length)}`))
    }
    // 空列表项不留尾随空格，避免词法分析把空格归一为换行而无法恢复编辑快照。
    return items.join('\n').trimEnd()
  }
  if (!node.matches('p,div,h1,h2,h3,h4,h5,h6,blockquote,br'))
    return undefined
  if (node.tagName === 'BR')
    return ''
  const value = inline(node)
  if (value === undefined)
    return undefined
  const text = value.replace(/ {2}\n$/, '')
  if (node.tagName.startsWith('H'))
    return `${'#'.repeat(Number(node.tagName[1]))} ${text}`
  if (node.tagName === 'BLOCKQUOTE')
    return text.trim().replace(/^/gm, '> ')
  // 通过明确的块操作创建列表，普通段落内的数字和连字符仍然是正文。
  return text.replace(/^(\s*)(---|[-+])(?=\s|$)/gm, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s|$)/gm, '$1\\$2')
}

/** 复杂块只比较业务内容，忽略 Mermaid 渲染和代码复制按钮的显示状态。 */
function signature(node: Node, editable: boolean): string {
  if (editable && node instanceof HTMLElement && node.matches('.hai-md-table-wrap'))
    return serializeBlock(node) ?? node.outerHTML
  if (node instanceof HTMLElement && !editable) {
    if (node.classList.contains('hai-md-mermaid'))
      return ''
    if (node.classList.contains('hai-md-code-block'))
      return node.querySelector('pre code')?.textContent ?? ''
  }
  return node instanceof Element
    ? node.outerHTML
    : node.textContent ?? ''
}

/**
 * 将普通块的可视选区投影回源码，无法可靠对齐时失败。
 * @example 模块内部上下文
 * ```ts
 * const host = document.createElement('article')
 * host.innerHTML = '<p>Hello <strong>world</strong>.</p>'
 * const result = readMarkdownSelection('Hello **world**.', host, { start: 0, end: 12, text: 'Hello world.' })
 * ```
 */
export function readMarkdownSelection(content: string, host: HTMLElement, snapshot: MarkdownSelectionSnapshot): { success: true, selectedText: string } | { success: false } {
  return captureMarkdownEdit(content, host).readSelection(snapshot)
}

/**
 * 将普通段落、标题、列表、引用和表格绑定到源码位置，复杂块锁定并逐字保留。
 * 不使用 innerText 回写全文；无法可靠对齐的文档降级为源码编辑。
 * @example 模块内部上下文
 * ```ts
 * const host = document.createElement('article')
 * host.innerHTML = '<p>原文</p>'
 * const session = captureMarkdownEdit('原文', host)
 * const result = session.read()
 * ```
 */
export function captureMarkdownEdit(content: string, host: HTMLElement, fences?: Map<HTMLElement, DocumentFenceValue>): MarkdownEditSession {
  const normalized = content.replace(/\r\n?/g, '\n')
  const sourceOffsets = [0]
  for (let index = 0; index < content.length; index++) {
    if (content[index] === '\r' && content[index + 1] === '\n')
      index++
    sourceOffsets.push(index + 1)
  }
  const lexer = new Marked({
    gfm: true,
    breaks: true,
    extensions: createEditorMarkdownExtensions(),
  })
  const tokens = lexer.lexer(normalized)
  const actual = nodes(host)
  const entries: { start: number, end: number, normalizedStart: number, token: Token, dom: Node[], snapshot: string[], editable: boolean, sourceInline?: string }[] = []
  let cursor = 0
  let domCursor = 0
  for (const token of tokens) {
    const start = cursor
    if (normalized.slice(start, start + token.raw.length) !== token.raw) {
      return {
        enabled: false,
        read: () => ({ success: false }),
        readSelection: () => ({ success: false }),
      }
    }
    cursor += token.raw.length
    // 只比较源码和实际块结构，使用惰性模板避免在比对时额外加载网络图片。
    const fragment = document.createElement('template')
    fragment.innerHTML = renderMarkdownDocument(token.raw, { enableHighlight: false, showCopyButton: false }).blocks.map(block => block.kind === 'html'
      ? block.html
      : '<div></div>').join('')
    const expected = nodes(fragment.content)
    const dom = actual.slice(domCursor, domCursor + expected.length)
    domCursor += expected.length
    if (dom.length !== expected.length || dom.some((node, index) => node.nodeType !== expected[index]!.nodeType
      || (node instanceof Element && expected[index] instanceof Element && node.tagName !== expected[index]!.tagName))) {
      return {
        enabled: false,
        read: () => ({ success: false }),
        readSelection: () => ({ success: false }),
      }
    }
    const simpleText = (token.type === 'paragraph' || token.type === 'heading') && 'tokens' in token
      && Array.isArray(token.tokens) && token.tokens.every(supported)
    const simpleBlock = supportedBlock(token) && dom[0] && serializeBlock(dom[0]) !== undefined
    const fence = fences && dom.length === 1 && dom[0] instanceof HTMLElement
      ? readFence(token)
      : undefined
    if (fence && dom[0] instanceof HTMLElement)
      fences?.set(dom[0], fence)
    const standalone = token.type === 'hr' || (token.type === 'paragraph' && token.tokens?.length === 1 && token.tokens[0]?.type === 'image')
    const editable = !!(simpleText || simpleBlock || fence || standalone) && dom.length === 1 && dom[0] instanceof HTMLElement
    if (!editable || standalone) {
      for (const node of dom) {
        if (node instanceof HTMLElement)
          node.setAttribute('contenteditable', 'false')
      }
    }
    entries.push({
      start: sourceOffsets[start]!,
      end: sourceOffsets[cursor]!,
      normalizedStart: start,
      token,
      dom,
      editable,
      sourceInline: editable && simpleText
        ? inline(expected[0]!)
        : undefined,
      snapshot: fence
        ? [
            writeFence(fence),
          ]
        : dom.map(node => signature(node, editable)),
    })
  }
  if (cursor !== normalized.length || domCursor !== actual.length) {
    return {
      enabled: false,
      read: () => ({ success: false }),
      readSelection: () => ({ success: false }),
    }
  }
  const blocks = entries.filter(entry => entry.dom.length)
  const originals = new Map<Node, number>()
  for (const [index, block] of blocks.entries()) {
    originals.set(block.dom[0]!, index)
    // 分隔空白随相邻的原始块保留，新增块用空行分隔。
    while (block.end > block.start && /[\r\n]/.test(content.charAt(block.end - 1)))
      block.end--
  }
  const locked = blocks.filter(entry => !entry.editable)
  return {
    enabled: !blocks.length || blocks.some(entry => entry.editable),
    readSelection(snapshot) {
      const text = host.textContent ?? ''
      if (!Number.isSafeInteger(snapshot.start) || !Number.isSafeInteger(snapshot.end)
        || snapshot.start < 0 || snapshot.end <= snapshot.start || !snapshot.text.trim()
        || text.slice(snapshot.start, snapshot.end) !== snapshot.text) {
        return { success: false }
      }
      const current = nodes(host)
      if (current.length !== actual.length || current.some((node, index) => node !== actual[index]))
        return { success: false }
      for (const entry of entries) {
        if (!entry.editable || !(entry.dom[0] instanceof HTMLElement) || entry.sourceInline === undefined
          || inline(entry.dom[0]) !== entry.sourceInline || !('tokens' in entry.token) || !Array.isArray(entry.token.tokens)) {
          continue
        }
        const block = entry.dom[0]
        const prefix = document.createRange()
        prefix.selectNodeContents(host)
        prefix.setEndBefore(block)
        const textStart = prefix.toString().length
        const blockText = block.textContent ?? ''
        if (snapshot.start < textStart || snapshot.end > textStart + blockText.length)
          continue
        const tokens: Token[] = entry.token.tokens
        const sourceText = tokens.map(token => token.raw).join('')
        const headingPrefix = entry.token.type === 'heading'
          ? /^ {0,3}#{1,6}[ \t]+/.exec(entry.token.raw)?.[0].length ?? 0
          : 0
        if (entry.token.raw.slice(headingPrefix, headingPrefix + sourceText.length) !== sourceText)
          return { success: false }
        let rawOffset = 0
        let visibleOffset = 0
        const spans = tokens.map((token) => {
          // supported 已排除 HTML、图像和扩展；template 只用于取得与渲染相同的纯文本。
          const template = document.createElement('template')
          template.innerHTML = lexer.parseInline(token.raw, { async: false })
          const visible = template.content.textContent ?? ''
          const span = {
            raw: token.raw,
            visible,
            rawStart: rawOffset,
            visibleStart: visibleOffset,
          }
          rawOffset += token.raw.length
          visibleOffset += visible.length
          return span
        })
        if (spans.map(span => span.visible).join('') !== blockText)
          return { success: false }
        // 格式节点只允许完整取入或排除；切断其边界时拒绝，不能生成失衡 Markdown。
        const boundary = (position: number, edge: 'start' | 'end'): number | undefined => {
          const ordered = edge === 'start'
            ? spans
            : [...spans].reverse()
          for (const span of ordered) {
            if (!span.visible.length)
              continue
            const offset = position - span.visibleStart
            if (offset === (edge === 'start'
              ? 0
              : span.visible.length)) {
              return span.rawStart + (edge === 'start'
                ? 0
                : span.raw.length)
            }
            if (offset > 0 && offset < span.visible.length && span.raw === span.visible)
              return span.rawStart + offset
          }
          return undefined
        }
        const start = boundary(snapshot.start - textStart, 'start')
        const end = boundary(snapshot.end - textStart, 'end')
        if (start === undefined || end === undefined || end <= start)
          return { success: false }
        const sourceStart = sourceOffsets[entry.normalizedStart + headingPrefix + start]
        const sourceEnd = sourceOffsets[entry.normalizedStart + headingPrefix + end]
        if (sourceStart === undefined || sourceEnd === undefined)
          return { success: false }
        return {
          success: true,
          selectedText: content.slice(sourceStart, sourceEnd),
        }
      }
      return { success: false }
    },
    read() {
      const current = nodes(host)
      const newline = content.includes('\r\n')
        ? '\r\n'
        : '\n'
      const parts: string[] = []
      let last = -1
      let protectedIndex = 0
      for (let index = 0; index < current.length; index++) {
        const node = current[index]!
        const original = originals.get(node)
        const entry = original === undefined
          ? undefined
          : blocks[original]
        const fence = node instanceof HTMLElement
          ? fences?.get(node)
          : undefined
        let text: string
        if (fence) {
          const value = writeFence(fence)
          text = entry && value === entry.snapshot[0]
            ? content.slice(entry.start, entry.end)
            : value.replaceAll('\n', newline)
        }
        else if (entry && !entry.editable) {
          // 复杂块即使由多个 DOM 节点组成，也必须原样保留且顺序不变。
          if (entry !== locked[protectedIndex++] || entry.dom.some((old, i) =>
            old !== current[index + i] || signature(old, false) !== entry.snapshot[i])) {
            return { success: false }
          }
          index += entry.dom.length - 1
          text = content.slice(entry.start, entry.end)
        }
        else if (entry && signature(node, true) === entry.snapshot[0]) {
          text = content.slice(entry.start, entry.end)
        }
        else {
          const value = serializeBlock(node)
          if (value === undefined)
            return { success: false }
          text = value.replaceAll('\n', newline)
        }
        const adjacent = entry && original === last + 1
        const gap = adjacent
          ? content.slice(blocks[last]?.end ?? 0, entry.start)
          : newline + newline
        if (parts.length || adjacent)
          parts.push(gap)
        parts.push(text)
        last = original ?? -2
      }
      if (protectedIndex !== locked.length)
        return { success: false }
      if (last >= 0 && last === blocks.length - 1)
        parts.push(content.slice(blocks[last]!.end))
      return {
        success: true,
        content: parts.join(''),
      }
    },
  }
}
