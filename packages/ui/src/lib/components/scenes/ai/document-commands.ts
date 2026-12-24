import type { MarkdownBlockStyleKind, MarkdownInlineFormatKind } from './document-types.js'
import { tick } from 'svelte'
import { sanitizeLinkHref } from './safe-html.js'

/**
 * 表格结构操作以当前单元格为锚点，表头始终位于第一行。
 * @example 模块内部上下文
 * ```ts
 * const action: TableCommand = 'rowBelow'
 * ```
 */
export type TableCommand = 'rowAbove' | 'rowBelow' | 'columnLeft' | 'columnRight' | 'deleteRow' | 'deleteColumn' | 'deleteTable'

/** 保留浏览器可定位的空块，空单元格不写入占位文字。 */
function empty(tag: string): HTMLElement {
  const element = document.createElement(tag)
  element.append(document.createElement('br'))
  return element
}

/** 选中或折叠到新节点，避免输入落在工具栏或旧单元格上。 */
function select(node: Node, position: 'start' | 'end' | 'all' = 'end') {
  const range = document.createRange()
  range.selectNodeContents(node)
  if (position !== 'all')
    range.collapse(position === 'start')
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

function elementOf(node: Node) {
  return node instanceof HTMLElement
    ? node
    : node.parentElement
}

function activeBlock(host: HTMLElement, range: Range): Node | null {
  let block: Node | null = range.startContainer
  if (block === host)
    return host.childNodes[range.startOffset] ?? host.lastElementChild
  while (block && block.parentNode !== host)
    block = block.parentNode
  return block
}

/** 历史记录不持有旧 DOM。记住段落、表格单元格和相对文本位置，忽略输入占位符。 */
function bookmark(host: HTMLElement, range?: Range) {
  const input = document.activeElement
  const fence = input?.closest('[data-document-fence]')
  if (input instanceof HTMLTextAreaElement && fence && host.contains(fence)) {
    return {
      index: Array.from(host.children).indexOf(fence),
      cell: -1,
      offset: input.selectionStart,
    }
  }
  if (!range || !host.contains(range.startContainer))
    return
  const block = activeBlock(host, range)
  if (!(block instanceof HTMLElement))
    return
  const cell = elementOf(range.startContainer)?.closest('td,th')
  const prefix = document.createRange()
  prefix.selectNodeContents(cell ?? block)
  prefix.setEnd(range.startContainer, range.startOffset)
  return {
    index: Array.from(host.children).indexOf(block),
    cell: cell
      ? Array.from(block.querySelectorAll('td,th')).indexOf(cell)
      : -1,
    offset: prefix.toString().replaceAll('\u200B', '').length,
  }
}

async function restoreBookmark(host: HTMLElement, point: ReturnType<typeof bookmark>) {
  const block = point && host.children[point.index]
  if (block?.matches('[data-document-fence]')) {
    block.querySelector<HTMLButtonElement>('[data-edit-source]')?.click()
    // Mermaid 预览态没有输入框，等编辑区完成挂载和聚焦后再定位。
    await tick()
    const field = block.querySelector('textarea')
    field?.setSelectionRange(point!.offset, point!.offset)
    return
  }
  if (!block || block.getAttribute('contenteditable') === 'false') {
    select(host)
    return
  }
  const target = block.querySelectorAll('td,th')[point.cell] ?? block
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
  let offset = point.offset
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const length = text.textContent?.length ?? 0
    if (offset <= length) {
      window.getSelection()?.collapse(text, offset)
      return
    }
    offset -= length
  }
  select(target, 'end')
}

function insertBlock(host: HTMLElement, range: Range, wrap: HTMLElement) {
  const current = activeBlock(host, range)
  if (current instanceof HTMLElement && current.matches('p,div:not(.hai-md-table-wrap)') && !current.textContent?.trim() && !current.hasAttribute('contenteditable'))
    current.replaceWith(wrap)
  else if (current && current.nodeType !== Node.COMMENT_NODE)
    host.insertBefore(wrap, current.nextSibling)
  else
    host.append(wrap)
  if (!wrap.nextElementSibling)
    wrap.after(empty('p'))
}

/** 不让表格嵌套，也不拆开围栏代码等受保护的原始块。 */
function insertTable(host: HTMLElement, range: Range, rows: number, columns: number) {
  const wrap = document.createElement('div')
  wrap.className = 'hai-md-table-wrap'
  const table = document.createElement('table')
  wrap.append(table)
  const header = table.createTHead().insertRow()
  for (let i = 0; i < columns; i++)
    header.append(empty('th'))
  const body = table.createTBody()
  for (let i = 1; i < rows; i++) {
    const row = body.insertRow()
    for (let j = 0; j < columns; j++)
      row.append(empty('td'))
  }
  insertBlock(host, range, wrap)
  select(header.cells[0]!, 'start')
}

function changeTable(cell: HTMLTableCellElement, action: TableCommand) {
  const table = cell.closest('table')
  const row = cell.parentElement
  if (!table || !(row instanceof HTMLTableRowElement))
    return
  let r = row.rowIndex
  let c = cell.cellIndex
  if (action === 'deleteTable') {
    const wrap = table.closest('.hai-md-table-wrap')
    if (!wrap)
      return
    const paragraph = empty('p')
    wrap.replaceWith(paragraph)
    select(paragraph, 'start')
    return
  }
  if (action === 'rowAbove' || action === 'rowBelow') {
    const body = table.tBodies[0] ?? table.createTBody()
    r = Math.max(1, r + Number(action === 'rowBelow'))
    const next = body.insertRow(r - 1)
    for (const original of row.cells) {
      const inserted = next.insertCell()
      inserted.style.textAlign = original.style.textAlign
      inserted.append(document.createElement('br'))
    }
  }
  else if (action === 'columnLeft' || action === 'columnRight') {
    c += Number(action === 'columnRight')
    for (const line of table.rows) {
      line.insertBefore(empty(line.rowIndex === 0
        ? 'th'
        : 'td'), line.cells[c] ?? null)
    }
  }
  else if (action === 'deleteRow' && r > 0) {
    table.deleteRow(r)
    r = Math.min(r, table.rows.length - 1)
  }
  else if (action === 'deleteColumn' && row.cells.length > 1) {
    for (const line of table.rows)
      line.deleteCell(c)
    c = Math.min(c, row.cells.length - 1)
  }
  const target = table.rows[r]!.cells[c]!
  select(target, 'start')
  target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

function formatBlock(host: HTMLElement, range: Range, kind: MarkdownBlockStyleKind | 'quote') {
  const block = activeBlock(host, range)
  if (block instanceof HTMLElement && (block.hasAttribute('contenteditable') || block.matches('.hai-md-table-wrap')))
    return
  const list = kind === 'orderedList'
    ? 'ol'
    : kind === 'bulletList'
      ? 'ul'
      : ''
  const tag = kind.startsWith('heading')
    ? `h${kind.slice(-1)}`
    : kind === 'quote'
      ? 'blockquote'
      : 'p'
  const lines = [...host.children].filter(item => range.intersectsNode(item) && item.matches('p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,div:not(.hai-md-table-wrap)') && !item.hasAttribute('contenteditable'))
  if (!lines.length) {
    const paragraph = empty('p')
    if (block instanceof Text)
      paragraph.replaceChildren(block)
    host.append(paragraph)
    lines.push(paragraph)
  }
  const group = list && !lines.every(item => item.matches(list))
    ? document.createElement(list)
    : null
  if (group)
    lines[0]!.before(group)
  let last: HTMLElement | undefined
  for (const line of lines) {
    const parts = line.matches('ul,ol,blockquote') && line.querySelector(':scope > li,:scope > p')
      ? [...line.children]
      : [line]
    for (const part of parts) {
      last = document.createElement(group ? 'li' : tag)
      last.append(...part.childNodes)
      if (!last.childNodes.length)
        last.append(document.createElement('br'))
      if (group)
        group.append(last)
      else
        line.before(last)
    }
    line.remove()
  }
  if (last)
    select(last, last.textContent ? 'end' : 'start')
}

function formatInline(range: Range, kind: MarkdownInlineFormatKind, href = '') {
  const tag = {
    bold: 'strong',
    italic: 'em',
    strike: 'del',
    code: 'code',
    link: 'a',
    underline: 'u',
    highlight: 'mark',
  }[kind]
  const current = elementOf(range.commonAncestorContainer)?.closest(tag)
  if (current) {
    if (range.collapsed && kind !== 'link') {
      // 关闭格式只影响接下来输入的内容。光标位于中间时保留两侧的格式。
      const right = range.cloneRange()
      right.setEnd(current, current.childNodes.length)
      const suffix = current.cloneNode(false)
      suffix.appendChild(right.extractContents())
      const plain = document.createTextNode('\u200B')
      current.after(plain)
      if (suffix.textContent)
        plain.after(suffix)
      if (!current.textContent?.replaceAll('\u200B', ''))
        current.remove()
      select(plain)
      return
    }
    if (kind === 'link' && href) {
      const url = sanitizeLinkHref(href)
      if (url)
        current.setAttribute('href', url)
      return
    }
    const tail = current.lastChild
    current.replaceWith(...current.childNodes)
    if (tail)
      select(tail)
    return
  }
  if (range.cloneContents().querySelector('p,div,li,table,td,th,blockquote,h1,h2,h3,h4,h5,h6'))
    return
  const mark = document.createElement(tag)
  if (kind === 'link') {
    const url = sanitizeLinkHref(href)
    if (!url)
      return
    mark.setAttribute('href', url)
  }
  const collapsed = range.collapsed
  if (collapsed) {
    mark.textContent = href || '\u200B'
  }
  else if (kind === 'code') {
    mark.textContent = range.toString()
    range.deleteContents()
  }
  else {
    mark.append(range.extractContents())
  }
  range.insertNode(mark)
  select(mark, collapsed ? 'end' : 'all')
}

/** 只在输入位置转换已闭合标记，绝不把输入串直接插入 HTML。 */
function shortcuts(host: HTMLElement, range: Range) {
  if (!range.collapsed || !(range.startContainer instanceof Text))
    return
  const node = range.startContainer
  if (node.parentElement?.closest('code,pre,a,[contenteditable=false]'))
    return
  if (node.parentElement === host) {
    const p = document.createElement('p')
    node.before(p)
    p.append(node)
    select(node)
  }
  const block = node.parentElement
  if (block?.parentElement === host && block.matches('div,p,h1,h2,h3,h4,h5,h6') && node === block.firstChild) {
    const match = /^(#{1,6}|[\-+*>]|\d+\.)[ \u00A0]/.exec(node.data)
    if (match) {
      const marker = match[1]!
      const offset = Math.max(0, range.startOffset - match[0].length)
      node.deleteData(0, match[0].length)
      const tag = marker.startsWith('#')
        ? `h${marker.length}`
        : marker === '>'
          ? 'blockquote'
          : marker.endsWith('.')
            ? 'ol'
            : 'ul'
      const next = document.createElement(tag)
      const inner = next.matches('ol,ul')
        ? next.appendChild(document.createElement('li'))
        : next
      inner.append(...block.childNodes)
      block.replaceWith(next)
      if (!inner.textContent && !inner.querySelector('br'))
        inner.append(document.createElement('br'))
      window.getSelection()?.collapse(node, Math.min(offset, node.length))
    }
  }
  const caret = window.getSelection()
  if (caret?.anchorNode !== node)
    return
  const prefix = node.data.slice(0, caret.anchorOffset)
  const match = /(?<![\\*_])(?:\*\*([^*\n]+)\*\*|__([^_\n]+)__|\*([^*\n]+)\*|_([^_\n]+)_|~~([^~\n]+)~~|`([^`\n]+)`)$/.exec(prefix)
  if (!match)
    return
  const tag = match[1] || match[2]
    ? 'strong'
    : match[3] || match[4]
      ? 'em'
      : match[5] ? 'del' : 'code'
  const mark = document.createElement(tag)
  mark.textContent = match.slice(1).find(Boolean) ?? ''
  const tail = node.splitText(prefix.length)
  node.deleteData(match.index, match[0].length)
  node.after(mark)
  // 在行内格式外留下可落笔的位置，否则浏览器会继续沿用刚刚闭合的格式。
  tail.insertData(0, '\u200B')
  caret.collapse(tail, 1)
}

/**
 * 可视编辑只操作当前文档的 Range，调用方在操作后统一提交 Markdown 草稿。
 * @example 模块内部上下文
 * ```ts
 * const host = document.createElement('article')
 * const range = document.createRange()
 * range.selectNodeContents(host)
 * documentCommands.insertTable(host, range, 3, 3)
 * ```
 */
export const documentCommands = {
  bookmark,
  restoreBookmark,
  insertBlock,
  insertTable,
  changeTable,
  formatBlock,
  formatInline,
  shortcuts,
  select,
  elementOf,
}
