<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { TableCommand } from './document-commands.js'
  import type { DocumentFenceValue } from './document-edit.js'
  import type { AiDocumentEditorProps, MarkdownBlockStyleKind, MarkdownEditorAction, MarkdownInlineFormatKind } from './document-types.js'
  import { getAllContexts, mount, tick, unmount, untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { uiM } from '../../../messages.js'
  import { notifyWarning } from '../../../toast.svelte.js'
  import { portal } from '../../../utils.js'
  import Confirm from '../../compounds/Confirm.svelte'
  import Modal from '../../compounds/Modal.svelte'
  import Popover from '../../compounds/Popover.svelte'
  import { editorActionStyle, runEditorAction } from '../editor-action.js'
  import EditorActionIcon from '../EditorActionIcon.svelte'
  import EditorMenu from '../EditorMenu.svelte'
  import { documentCommands as commands } from './document-commands.js'
  import { captureMarkdownEdit, createMarkdownImage } from './document-edit.js'
  import DocumentFence from './DocumentFence.svelte'
  import DocumentTableHandles from './DocumentTableHandles.svelte'
  import { sanitizeLinkHref } from './safe-html.js'

  const {
    host,
    source,
    visible,
    toolbarSize,
    contextMenuSize,
    editToolbarActions,
    documentAction,
    mergeFileActions,
    slashActions = [
      'table',
      'codeBlock',
      'mermaid',
      'image',
      'heading1',
      'heading2',
      'heading3',
      'heading4',
      'paragraph',
      'bulletList',
      'orderedList',
      'quote',
      'divider',
    ],
    remoteImages,
    enableHighlight,
    showCopyButton,
    commit,
    restore,
    onundo,
    onredo,
    undoDisabled,
    redoDisabled,
  }: {
    host: HTMLElement | null
    source: string
    visible: boolean
    toolbarSize?: AiDocumentEditorProps['toolbarSize']
    contextMenuSize?: AiDocumentEditorProps['contextMenuSize']
    documentAction: Snippet<['copy' | 'download', boolean]>
    mergeFileActions: boolean
    editToolbarActions?: AiDocumentEditorProps['editToolbarActions']
    slashActions?: AiDocumentEditorProps['slashActions']
    remoteImages: boolean
    enableHighlight: boolean
    showCopyButton: boolean
    commit: (markdown: string) => void
    restore: (markdown: string) => void
    onundo?: () => void
    onredo?: () => void
    undoDisabled: boolean
    redoDisabled: boolean
  } = $props()

  const defaultTools = [
    'history',
    'style',
    'inline',
    'lists',
    'block',
    'table',
  ] as const
  const context = getAllContexts()
  let blockOpen = $state(false)
  let createFence: ((element: HTMLElement, value: DocumentFenceValue, inserted: boolean) => void) | undefined
  let saved: Range | undefined
  let inFence = $state(false)
  let active = $state.raw<HTMLElement>()
  let cell = $state.raw<HTMLTableCellElement>()
  let enabled = $state(false)
  const tools = $derived(enabled
    ? editToolbarActions ?? defaultTools
    : [])
  let tableOpen = $state(false)
  let linkOpen = $state(false)
  let imageRange = $state.raw<Range>()
  let imageAddress = $state('')
  let imageAlt = $state('')
  let imageInvalid = $state(false)
  let deleteOpen = $state(false)
  let deleteMenu = $state(false)
  let barWidth = $state(0)
  const compact = $derived(barWidth > 0 && barWidth < 640)
  let gridPreview = $state.raw<{ rows: number, columns: number }>()
  let rows = $state(3)
  let columns = $state(3)
  let href = $state('')
  let current = ''
  let lastInput = 0
  let typingBlock: Node | null = null
  let beforeEdit: ReturnType<typeof commands.bookmark>
  let undo = $state.raw<ReturnType<typeof historyEntry>[]>([])
  let redo = $state.raw<ReturnType<typeof historyEntry>[]>([])
  let invalid = $state(false)
  let composing = false
  const headings = $derived([
    [
      'paragraph',
      uiM('markdown_format_paragraph'),
    ],
    [
      'heading1',
      uiM('markdown_format_heading_1'),
    ],
    [
      'heading2',
      uiM('markdown_format_heading_2'),
    ],
    [
      'heading3',
      uiM('markdown_format_heading_3'),
    ],
    [
      'heading4',
      uiM('markdown_format_heading_4'),
    ],
  ] as const)
  const marks = $derived([
    [
      'bold',
      'icon-[tabler--bold]',
      uiM('markdown_format_bold'),
      'strong,b',
    ],
    [
      'italic',
      'icon-[tabler--italic]',
      uiM('markdown_format_italic'),
      'em,i',
    ],
    [
      'strike',
      'icon-[tabler--strikethrough]',
      uiM('markdown_format_strike'),
      's,del',
    ],
    [
      'code',
      'icon-[tabler--code]',
      uiM('markdown_format_code'),
      'code',
    ],
  ] as const)
  const blocks = $derived([
    [
      'bulletList',
      'icon-[tabler--list]',
      uiM('markdown_format_bullet_list'),
      'ul',
    ],
    [
      'orderedList',
      'icon-[tabler--list-numbers]',
      uiM('markdown_format_ordered_list'),
      'ol',
    ],
    [
      'quote',
      'icon-[tabler--quote]',
      uiM('markdown_format_quote'),
      'blockquote',
    ],
  ] as const)
  const tableActions = $derived([
    [
      'rowAbove',
      'icon-[tabler--row-insert-top]',
      uiM('markdown_row_above'),
    ],
    [
      'rowBelow',
      'icon-[tabler--row-insert-bottom]',
      uiM('markdown_row_below'),
    ],
    [
      'columnLeft',
      'icon-[tabler--column-insert-left]',
      uiM('markdown_column_left'),
    ],
    [
      'columnRight',
      'icon-[tabler--column-insert-right]',
      uiM('markdown_column_right'),
    ],
    [
      'deleteRow',
      'icon-[tabler--row-remove]',
      uiM('markdown_delete_row'),
    ],
    [
      'deleteColumn',
      'icon-[tabler--column-remove]',
      uiM('markdown_delete_column'),
    ],
    [
      'deleteTable',
      'icon-[tabler--table-minus]',
      uiM('markdown_delete_table'),
    ],
  ] as const)
  const heading = $derived(active?.closest('h1,h2,h3,h4')?.tagName)
  const style = $derived(heading
    ? `heading${heading[1]}`
    : blocks.find(([, , , selector]) => active?.closest(selector))?.[0] ?? 'paragraph')
  const link = $derived(active?.closest('a'))
  const canInsert = $derived(Number.isInteger(rows) && rows >= 2 && rows <= 50 && Number.isInteger(columns) && columns >= 1 && columns <= 20)

  let slash = $state.raw<{ range: Range, query: string, anchor: { left: number, top: number, bottom: number } }>()
  const slashCommands = $derived.by(() => {
    const currentSlash = slash
    if (!currentSlash)
      return []
    const builtins = {
      table: [
        uiM('markdown_insert_table'),
        'icon-[tabler--table-plus]',
      ],
      paragraph: [
        uiM('markdown_format_paragraph'),
        'icon-[tabler--pilcrow]',
      ],
      heading1: [
        uiM('markdown_format_heading_1'),
        'icon-[tabler--h-1]',
      ],
      heading2: [
        uiM('markdown_format_heading_2'),
        'icon-[tabler--h-2]',
      ],
      heading3: [
        uiM('markdown_format_heading_3'),
        'icon-[tabler--h-3]',
      ],
      heading4: [
        uiM('markdown_format_heading_4'),
        'icon-[tabler--h-4]',
      ],
      bulletList: [
        uiM('markdown_format_bullet_list'),
        'icon-[tabler--list]',
      ],
      orderedList: [
        uiM('markdown_format_ordered_list'),
        'icon-[tabler--list-numbers]',
      ],
      quote: [
        uiM('markdown_format_quote'),
        'icon-[tabler--quote]',
      ],
      codeBlock: [
        uiM('markdown_fence_insert'),
        'icon-[tabler--code]',
      ],
      mermaid: [
        uiM('markdown_diagram_insert'),
        'icon-[tabler--sitemap]',
      ],
      image: [
        uiM('markdown_image_insert'),
        'icon-[tabler--photo]',
      ],
      divider: [
        uiM('markdown_divider_insert'),
        'icon-[tabler--separator-horizontal]',
      ],
    } as const
    return slashActions.map((command) => {
      const item = typeof command === 'string'
        ? {
          id: command,
          label: builtins[command][0],
          icon: builtins[command][1],
          keywords: command === 'mermaid'
            ? [
              'diagram',
              'chart',
              uiM('markdown_diagram_preview'),
            ]
            : command.startsWith('heading')
            ? [`h${command.slice(-1)}`]
            : [],
        }
        : command
      return {
        ...item,
        run: () => applySlash(currentSlash.range, command),
      }
    }).filter(item => [
      item.id,
      item.label,
      ...item.keywords ?? [],
    ]
      .some(word => word.toLowerCase().includes(currentSlash.query)))
  })

  /** 只识别光标前刚输入的命令。普通路径、已关闭的菜单和受保护的代码都不拦截。 */
  function updateSlash(event: Event) {
    slash = undefined
    if (!host || event.target !== host || !slashActions.length || cell || inFence || !saved?.collapsed
      || !(saved.startContainer instanceof Text) || active?.closest('code,pre,a,[contenteditable=false]')
      || (event instanceof InputEvent && !['insertText', 'insertCompositionText', 'deleteContentBackward'].includes(event.inputType))) {
      return
    }
    const node = saved.startContainer
    const prefix = node.data.slice(0, saved.startOffset)
    const match = /(?:^|\s)\/([^/\s]*)$/.exec(prefix)
    if (!match)
      return
    const start = prefix.length - match[1]!.length - 1
    const range = saved.cloneRange()
    range.setStart(node, start)
    if (start === 0) {
      const block = active?.closest('p,li,h1,h2,h3,h4,h5,h6,blockquote,div')
      if (block && host.contains(block)) {
        const before = range.cloneRange()
        before.setStart(block, 0)
        before.setEnd(node, 0)
        if (/\S$/.test(before.toString()))
          return
      }
    }
    const rect = saved.getBoundingClientRect?.() ?? host.getBoundingClientRect()
    slash = {
      range,
      query: match[1]!.toLowerCase(),
      anchor: { left: rect.left, top: rect.top, bottom: rect.bottom },
    }
  }

  function applySlash(range: Range, command: NonNullable<AiDocumentEditorProps['slashActions']>[number]) {
    if (!host?.contains(range.startContainer) || !range.toString().startsWith('/'))
      return
    saved = range
    if (typeof command !== 'string') {
      runCustom(command, true)
      return
    }
    if (command === 'image') {
      imageAddress = ''
      imageAlt = ''
      imageInvalid = false
      imageRange = range.cloneRange()
      return
    }
    change((target, article) => {
      target.deleteContents()
      if (command === 'table')
        commands.insertTable(article, target, 3, 3)
      else if (command === 'codeBlock' || command === 'mermaid')
        addFence(article, target, command === 'mermaid')
      else if (command === 'divider')
        commands.insertStaticBlock(article, target, document.createElement('hr'))
      else
        commands.formatBlock(article, target, command)
    })
  }

  async function closeImageDialog(image?: HTMLElement) {
    const range = imageRange
    imageRange = undefined
    // 等待对话框归还焦点，换稿后不能向新文档插入图片。
    await tick()
    if (!range || !host?.contains(range.startContainer) || !range.toString().startsWith('/'))
      return
    saved = range
    if (!image) {
      range.collapse(false)
      restoreRange()
      return
    }
    change((target, article) => {
      target.deleteContents()
      commands.insertStaticBlock(article, target, image)
    })
  }

  function insertImage(event: SubmitEvent) {
    event.preventDefault()
    const image = createMarkdownImage(imageAddress, imageAlt, remoteImages)
    if (!image) {
      imageInvalid = true
      return
    }
    void closeImageDialog(image)
  }

  /**
   * 在当前文档快照执行自定义操作。换稿或继续输入后旧回调不能再写入。
   * @example 模块内部上下文
   * ```ts
   * runCustom({ id: 'sign', label: '署名', run: ({ insertText }) => insertText?.('Ada') })
   * ```
   */
  export function runCustom(action: MarkdownEditorAction, fromSlash = false) {
    const article = host
    const range = saved?.cloneRange()
    const selectedText = fromSlash
      ? ''
      : range?.toString() ?? ''
    const content = current
    let consumed = false
    function insertText(text: string) {
      if (consumed || !article?.isConnected || article !== host || current !== content
        || (range && (!article.contains(range.startContainer) || !article.contains(range.endContainer)))) {
        return
      }
      consumed = true
      saved = range
      change((target) => {
        const node = document.createTextNode(cell
          ? text.replace(/[\r\n]+/g, ' ')
          : text)
        target.deleteContents()
        target.insertNode(node)
        commands.select(node)
      })
    }
    void runEditorAction(async () => {
      await action.run({
        content,
        selectedText,
        insertText: enabled && !inFence
          ? insertText
          : undefined,
      })
      if (fromSlash && !consumed)
        insertText('')
    })
  }

  function measureBar(element: HTMLElement) {
    function measure() {
      barWidth = element.clientWidth
    }
    measure()
    if (typeof ResizeObserver === 'undefined')
      return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }

  /** 工具栏和弹层可临时持有焦点，选区只从自己的可编辑正文更新。 */
  function remember() {
    const fence = document.activeElement?.closest<HTMLElement>('[data-document-fence]')
    if (host && fence && host.contains(fence)) {
      // 源码有自己的光标。后续插入放在当前块之后，禁止误改进入源码前的正文选区。
      inFence = true
      active = undefined
      cell?.removeAttribute('data-edit-cell')
      cell = undefined
      saved = document.createRange()
      saved.setStartBefore(fence)
      saved.collapse(true)
      return
    }
    const selection = window.getSelection()
    if (!host || !selection?.rangeCount || !host.contains(selection.anchorNode) || !host.contains(selection.focusNode))
      return
    const range = selection.getRangeAt(0)
    if (slash && (!range.collapsed || range.startContainer !== slash.range.endContainer || range.startOffset !== slash.range.endOffset))
      slash = undefined
    const element = commands.elementOf(range.startContainer)
    if (!element || element.closest('[contenteditable=false]'))
      return
    inFence = false
    saved = range.cloneRange()
    active = element
    const next = element.closest('td,th')
    if (next !== cell)
      cell?.removeAttribute('data-edit-cell')
    cell = next instanceof HTMLTableCellElement
      ? next
      : undefined
    cell?.setAttribute('data-edit-cell', '')
  }

  function restoreRange() {
    if (!host || !enabled)
      return
    const range = saved && host.contains(saved.startContainer) && host.contains(saved.endContainer)
      ? saved.cloneRange()
      : undefined
    host.focus({ preventScroll: true })
    if (range) {
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    }
    else {
      const last = host.lastElementChild
      commands.select(last instanceof HTMLElement && !last.hasAttribute('contenteditable')
        ? last
        : host)
    }
    remember()
    return saved
  }

  function change(apply: (range: Range, article: HTMLElement) => void) {
    const range = restoreRange()
    if (!host || !range)
      return
    beforeEdit = commands.bookmark(host, range)
    apply(range, host)
    host.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'formatBlock' }))
  }

  function mark(kind: MarkdownInlineFormatKind, value = '') {
    change(range => commands.formatInline(range, kind, value))
  }

  function block(kind: MarkdownBlockStyleKind | 'quote') {
    if (!cell)
      change((range, article) => commands.formatBlock(article, range, kind))
  }

  function insertFence(diagram: boolean) {
    blockOpen = false
    change((range, article) => addFence(article, range, diagram))
  }

  // 只把独占空白段落的三个反引号转成代码块，不在粘贴、行内格式或表格中替换。
  function fenceShortcut(article: HTMLElement, range: Range) {
    const node = range.startContainer
    if (!range.collapsed || !(node instanceof Text) || range.startOffset !== node.length || !node.data.endsWith('```'))
      return false
    const block = node.parentElement
    if (block !== article && (!block?.matches('p,div') || block.parentElement !== article
      || block.querySelector(':not(br)') || !/^\s*`{3}$/.test(block.textContent ?? ''))) {
      return false
    }
    if (block === article && !/^\s*`{3}$/.test(node.data))
      return false
    node.deleteData(node.length - 3, 3)
    addFence(article, range, false)
    return true
  }

  function addFence(article: HTMLElement, range: Range, diagram: boolean) {
    const element = document.createElement('div')
    commands.insertBlock(article, range, element)
    createFence?.(element, {
      marker: '\x60\x60\x60',
      language: diagram ? 'mermaid' : '',
      code: diagram ? 'flowchart LR\n  A --> B' : '',
    }, true)
    cell?.removeAttribute('data-edit-cell')
    cell = undefined
    saved = undefined
  }

  function tableAction(action: TableCommand, selected = cell) {
    if (!selected || !host?.contains(selected))
      return
    change(() => commands.changeTable(selected, action))
  }

  function runTableAction(action: TableCommand) {
    deleteMenu = false
    if (action === 'deleteTable')
      deleteOpen = true
    else
      tableAction(action)
  }

  async function confirmDeleteTable() {
    // 先解除模态框的焦点限制，再把光标放回表格原来的位置。
    deleteOpen = false
    await tick()
    tableAction('deleteTable')
  }

  function insertTable() {
    if (!canInsert)
      return
    tableOpen = false
    gridPreview = undefined
    change((range, article) => commands.insertTable(article, range, rows, columns))
  }

  function applyLink() {
    if (!sanitizeLinkHref(href)) {
      notifyWarning(uiM('markdown_link_invalid'))
      return
    }
    linkOpen = false
    mark('link', href.trim())
  }

  function historyEntry(caret: ReturnType<typeof commands.bookmark>) {
    return { content: current, caret }
  }

  /** 连续输入合成一步，结构操作独立成步。只保存已核对的 Markdown，不恢复任意 HTML。 */
  async function history(backward: boolean) {
    if (backward ? undoDisabled : redoDisabled)
      return
    const handler = backward ? onundo : onredo
    if (handler) {
      handler()
      return
    }
    if (!host)
      return
    const from = backward ? undo : redo
    const next = from.at(-1)
    if (invalid && backward) {
      // 结构受损时，首先撤回到最后一次可还原的正文。
      restore(current)
    }
    else {
      if (!next)
        return
      const previous = historyEntry(commands.bookmark(host, saved))
      undo = backward
        ? undo.slice(0, -1)
        : [...undo, previous]
      redo = backward
        ? [...redo, previous]
        : redo.slice(0, -1)
      current = next.content
      restore(current)
    }
    const scroll = host.parentElement?.scrollTop ?? 0
    await tick()
    if (!host)
      return
    host.focus({ preventScroll: true })
    if (host.parentElement)
      host.parentElement.scrollTop = scroll
    await commands.restoreBookmark(host, next?.caret)
    if (!host)
      return
    remember()
    host.dispatchEvent(new InputEvent('input', {
      bubbles: true,
      inputType: backward ? 'historyUndo' : 'historyRedo',
    }))
  }

  function keydown(event: KeyboardEvent) {
    if (!host || composing || event.isComposing || !enabled)
      return
    remember()
    if (event.metaKey || event.ctrlKey) {
      const key = event.key.toLowerCase()
      if (key === 'z' || key === 'y') {
        event.preventDefault()
        void history(key === 'z' && !event.shiftKey)
      }
      else if (event.target === host && (key === 'b' || key === 'i')) {
        event.preventDefault()
        mark(key === 'b'
          ? 'bold'
          : 'italic')
      }
      return
    }
    if (event.target !== host)
      return
    if (cell && event.key === 'Escape') {
      event.preventDefault()
      const table = cell.closest('.hai-md-table-wrap')
      const next = table?.nextElementSibling
      if (next && !next.matches('[contenteditable=false],.hai-md-table-wrap')) {
        commands.select(next, 'start')
      }
      else if (table) {
        const line = document.createElement('p')
        line.append(document.createElement('br'))
        table.after(line)
        commands.select(line, 'start')
      }
      remember()
      return
    }
    if (cell && (event.key === 'Tab' || event.key === 'Enter')) {
      const table = cell.closest('table')!
      const cells = [
        ...table.querySelectorAll('td,th'),
      ]
      const index = cells.indexOf(cell)
      const target = cells[index + (event.shiftKey
        ? -1
        : 1) * (event.key === 'Tab'
        ? 1
        : table.rows[0]!.cells.length)]
      if (!target && event.shiftKey)
        return
      event.preventDefault()
      if (!target) {
        tableAction('rowBelow')
        if (event.key === 'Tab')
          commands.select(table.rows[table.rows.length - 1]!.cells[0]!, 'start')
      }
      else {
        commands.select(target, 'start')
        target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      }
      remember()
    }
    else if (event.key === 'Enter' && !event.shiftKey && saved?.collapsed) {
      const line = active?.closest('h1,h2,h3,h4,h5,h6,blockquote')
      if (!line || line.parentElement !== host)
        return
      event.preventDefault()
      change((range) => {
        range.setEnd(line, line.childNodes.length)
        const p = document.createElement('p')
        p.append(range.extractContents())
        if (!p.textContent)
          p.replaceChildren(document.createElement('br'))
        line.after(p)
        commands.select(p, 'start')
      })
    }
  }

  function paste(event: ClipboardEvent) {
    if (event.target !== host)
      return
    event.preventDefault()
    const text = event.clipboardData?.getData('text/plain')
    if (!text)
      return
    remember()
    change((range) => {
      const plain = document.createTextNode(cell
        ? text.replace(/[\r\n]+/g, ' ')
        : text)
      range.deleteContents()
      range.insertNode(plain)
      commands.select(plain)
    })
  }

  $effect(() => {
    const article = host
    const initial = source
    if (!article)
      return
    const fences = new SvelteMap<HTMLElement, DocumentFenceValue>()
    const session = untrack(() => captureMarkdownEdit(initial, article, fences))
    // 标准围栏使用独立输入区，按钮、语法高亮和图形永远不参与 Markdown 序列化。
    const components = new SvelteMap<HTMLElement, ReturnType<typeof mount>>()
    createFence = (element, value, inserted) => {
      element.contentEditable = 'false'
      element.removeAttribute('data-mermaid-host')
      element.removeAttribute('data-code-block-id')
      element.removeAttribute('data-code-view')
      element.setAttribute('data-document-fence', '')
      element.className = ''
      element.replaceChildren()
      fences.set(element, value)
      components.set(element, mount(DocumentFence, {
        target: element,
        context,
        props: {
          value,
          inserted,
          remoteImages,
          enableHighlight,
          showCopyButton,
        },
      }))
    }
    if (session.enabled) {
      untrack(() => {
        for (const [node, value] of fences)
          createFence?.(node, value, false)
      })
    }
    if (current !== initial) {
      undo = []
      redo = []
      current = initial
    }
    lastInput = 0
    typingBlock = null
    saved = undefined
    inFence = false
    active = undefined
    cell = undefined
    composing = false
    enabled = session.enabled
    invalid = !session.enabled
    article.contentEditable = String(session.enabled)
    beforeEdit = undefined
    function beforeInput(event: InputEvent) {
      if (!article || composing || event.isComposing)
        return
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault()
        void history(event.inputType === 'historyUndo')
        return
      }
      remember()
      beforeEdit = commands.bookmark(article, saved)
    }
    function input(event: Event) {
      if (!article || !session.enabled || composing || (event instanceof InputEvent && event.isComposing))
        return
      remember()
      const field = event.target
      const node = field instanceof HTMLElement && field.closest<HTMLElement>('[data-document-fence]')
      const fence = node && fences.get(node)
      if (fence && field instanceof HTMLTextAreaElement)
        fence.code = field.value
      else if (fence && field instanceof HTMLSelectElement)
        fence.language = field.value
      const block = fence && field instanceof HTMLElement
        ? field
        : saved?.startContainer
      const insertedText = event instanceof InputEvent && event.inputType === 'insertText'
      // 组字期间不转换。提交整段时统一处理标题和行内标记，粘贴不参与快捷格式。
      const committed = event instanceof CompositionEvent
      const textInput = insertedText || committed || (event instanceof InputEvent && !event.inputType)
      const shortcut = textInput && field === article && saved
        && ((insertedText && !cell && fenceShortcut(article, saved)) || commands.shortcuts(article, saved, event.data, committed))
      const typing = insertedText && !shortcut
      const result = session.read()
      invalid = !result.success
      article.setAttribute('aria-invalid', String(invalid))
      if (!result.success)
        return
      if (result.content !== current) {
        const now = Date.now()
        if (!typing || lastInput === 0 || now - lastInput > 800 || typingBlock !== block) {
          undo = [
            ...undo.slice(-49),
            historyEntry(beforeEdit),
          ]
        }
        typingBlock = block ?? null
        lastInput = typing ? now : 0
        redo = []
        current = result.content
        commit(current)
      }
      for (const [node, component] of components) {
        if (!article.contains(node)) {
          void unmount(component)
          components.delete(node)
          fences.delete(node)
        }
      }
      beforeEdit = undefined
      remember()
      updateSlash(event)
    }
    function start() {
      slash = undefined
      remember()
      beforeEdit = article
        ? commands.bookmark(article, saved)
        : undefined
      composing = true
    }
    function end(event: CompositionEvent) {
      composing = false
      input(event)
    }
    article.addEventListener('focusin', remember)
    article.addEventListener('beforeinput', beforeInput)
    article.addEventListener('input', input)
    article.addEventListener('compositionstart', start)
    article.addEventListener('compositionend', end)
    article.addEventListener('keydown', keydown)
    article.addEventListener('paste', paste)
    document.addEventListener('selectionchange', remember)
    return () => {
      slash = undefined
      imageRange = undefined
      createFence = undefined
      for (const component of components.values())
        void unmount(component)
      article.removeEventListener('focusin', remember)
      article.removeEventListener('beforeinput', beforeInput)
      article.removeEventListener('input', input)
      article.removeEventListener('compositionstart', start)
      article.removeEventListener('compositionend', end)
      article.removeEventListener('keydown', keydown)
      article.removeEventListener('paste', paste)
      document.removeEventListener('selectionchange', remember)
    }
  })
</script>

{#if slash && host && slashCommands.length}
  {#key slash}
    <EditorMenu size={contextMenuSize} items={slashCommands} label={uiM('markdown_slashCommands')} anchor={slash.anchor} input={host} onclose={() => slash = undefined} />
  {/key}
{/if}

{#if imageRange}
  <div {@attach portal}>
    <Modal open size='sm' title={uiM('markdown_image_insert')} onclose={() => closeImageDialog()}>
      <form class={[
        'tool-menu grid gap-4',
        { sized: !!contextMenuSize },
      ]} style={editorActionStyle(contextMenuSize)} onsubmit={insertImage}>
        <label class='grid gap-2 text-sm font-medium'>
          {uiM('markdown_image_address')}
          <input class='input input-sm w-full' bind:value={imageAddress} aria-invalid={imageInvalid}
                 oninput={() => imageInvalid = false} required />
        </label>
        {#if imageInvalid}<p class='text-sm text-error' role='alert'>{uiM('markdown_image_invalid')}</p>{/if}
        <label class='grid gap-2 text-sm font-medium'>
          {uiM('markdown_image_alt')}
          <input class='input input-sm w-full' bind:value={imageAlt} />
        </label>
        {#if !remoteImages}<p class='text-sm text-base-content/70'>{uiM('markdown_image_private')}</p>{/if}
        <div class='flex justify-end gap-2'>
          <button type='button' class='btn btn-sm btn-ghost' onclick={() => closeImageDialog()}>{uiM('confirm_cancel')}</button>
          <button type='submit' class='btn btn-sm btn-primary'>{uiM('markdown_image_insert')}</button>
        </div>
      </form>
    </Modal>
  </div>
{/if}

{#if visible && (tools.length || mergeFileActions)}
  <div {@attach measureBar} class={[
    'edit-bar',
    { custom: !!editToolbarActions },
  ]} style={editorActionStyle(toolbarSize)} role='group' aria-label={uiM('markdown_edit_toolbar')}>
    {#each tools as tool (typeof tool === 'string'
      ? tool
      : tool.id)}
      {#if typeof tool !== 'string'}
        <button type='button' class='custom-tool' title={tool.label} onmousedown={event => event.preventDefault()} onclick={() => runCustom(tool)}>
          <EditorActionIcon icon={tool.icon} />{tool.label}
        </button>
      {:else if tool === 'copy' || tool === 'download'}
        {@render documentAction(tool, true)}
      {:else if tool === 'undo' || tool === 'redo' || (tool === 'history' && !onundo && !onredo)}
        <div class='tools'>
          {#if tool !== 'redo'}
            <button type='button' title={uiM('markdown_undo')} aria-label={uiM('markdown_undo')} disabled={(!onundo && !undo.length && !invalid) || undoDisabled} onclick={() => history(true)}>
              <span class='icon-[tabler--arrow-back-up]'></span>
            </button>
          {/if}
          {#if tool !== 'undo'}
            <button type='button' title={uiM('markdown_redo')} aria-label={uiM('markdown_redo')} disabled={(!onredo && !redo.length) || redoDisabled} onclick={() => history(false)}>
              <span class='icon-[tabler--arrow-forward-up]'></span>
            </button>
          {/if}
        </div>
      {:else if tool === 'style'}
        <select aria-label={uiM('markdown_format_heading')} disabled={!!cell || inFence} value={style}
                onchange={event => block(event.currentTarget.value as MarkdownBlockStyleKind | 'quote')}>
          {#each headings as [key, label] (key)}
            <option value={key}>{label}</option>
          {/each}
          {#each blocks as [kind, , label] (kind)}
            <option value={kind}>{label}</option>
          {/each}
        </select>
      {:else if tool === 'inline' || tool === 'link' || marks.some(([kind]) => kind === tool)}
        <fieldset class={[
          'tools',
          { 'inline-tools': tool === 'inline' },
        ]} disabled={inFence}>
          {#each marks.filter(([kind]) => tool === 'inline' || kind === tool) as [kind, icon, label, match] (kind)}
            <button type='button' title={label} aria-label={label} aria-pressed={!!active?.closest(match)} onclick={() => mark(kind)}>
              <span class={icon}></span>
            </button>
          {/each}
          {#if tool === 'inline' || tool === 'link'}
            <Popover nativeTrigger bind:open={linkOpen} triggerClass='doc-tool' ariaLabel={uiM('markdown_link_dialog_label')}
                     onopen={() => href = link?.getAttribute('href') ?? ''}>
              {#snippet triggerContent()}
                <span class='icon-[tabler--link]' aria-hidden='true' title={uiM('markdown_format_link')}></span>
                <span class='sr-only'>{uiM('markdown_format_link')}</span>
              {/snippet}
              <div class={[
                'tool-menu grid w-60 max-w-full gap-3',
                { sized: !!toolbarSize },
              ]} style={editorActionStyle(toolbarSize)}>
                <label class='grid gap-2 text-sm font-medium'>{uiM('markdown_link_input_label')}
                  <input type='url' class='input input-sm w-full' bind:value={href} placeholder={uiM('markdown_link_placeholder')}
                         onkeydown={(event) => {
                           if (event.key === 'Enter' && !event.isComposing) {
                             event.preventDefault()
                             applyLink()
                           }
                         }} />
                </label>
                <div class='flex flex-wrap justify-end gap-2'>
                  {#if link}
                    <button type='button' class='btn btn-sm btn-ghost' onclick={() => {
                      linkOpen = false
                      mark('link')
                    }}>{uiM('markdown_link_remove')}</button>
                  {/if}
                  <button type='button' class='btn btn-sm btn-primary' onclick={applyLink}>{uiM('markdown_link_apply')}</button>
                </div>
              </div>
            </Popover>
          {/if}
        </fieldset>
      {:else if tool === 'lists' || blocks.some(([kind]) => kind === tool)}
        <div class={[
          'tools',
          { 'block-tools': tool === 'lists' },
        ]}>
          {#each blocks.filter(([kind]) => tool === 'lists' || kind === tool) as [kind, icon, label, match] (kind)}
            <button type='button' title={label} aria-label={label} disabled={!!cell || inFence} aria-pressed={!!active?.closest(match)}
                    onclick={() => block(kind === 'quote' && active?.closest(match)
                      ? 'paragraph'
                      : kind)}>
              <span class={icon}></span>
            </button>
          {/each}
        </div>
      {:else if tool === 'block'}
        <Popover nativeTrigger bind:open={blockOpen} triggerClass='doc-tool' align='end' ariaLabel={uiM('markdown_block_insert')}>
          {#snippet triggerContent()}
            <span class='icon-[tabler--code-plus]' aria-hidden='true' title={uiM('markdown_block_insert')}></span>
            <span class='sr-only'>{uiM('markdown_block_insert')}</span>
          {/snippet}
          <div class={[
            'tool-menu grid gap-1',
            { sized: !!toolbarSize },
          ]} style={editorActionStyle(toolbarSize)}>
            <button type='button' class='btn btn-ghost justify-start' onclick={() => insertFence(false)}>
              <span class='icon-[tabler--code]'></span>{uiM('markdown_fence_insert')}
            </button>
            <button type='button' class='btn btn-ghost justify-start' onclick={() => insertFence(true)}>
              <span class='icon-[tabler--sitemap]'></span>{uiM('markdown_diagram_insert')}
            </button>
          </div>
        </Popover>
      {:else if tool === 'table'}
        <Popover nativeTrigger bind:open={tableOpen} onclose={() => gridPreview = undefined} align='end' triggerClass='doc-tool insert-table' ariaLabel={uiM('markdown_insert_table')}>
          {#snippet triggerContent()}
            <span class='icon-[tabler--table-plus]' aria-hidden='true' title={uiM('markdown_insert_table')}></span>
            <span class={{ 'sr-only': barWidth > 0 && barWidth < 360 }}>{uiM('markdown_insert_table')}</span>
          {/snippet}
          <div class={[
            'tool-menu grid w-64 max-w-full gap-3 text-sm',
            { sized: !!toolbarSize },
          ]} style={editorActionStyle(toolbarSize)}>
            <div class='flex items-center justify-between gap-2 font-semibold'>
              {uiM('markdown_insert_table')}
              {#if gridPreview}<span class='text-primary'>{gridPreview.rows} × {gridPreview.columns}</span>{/if}
            </div>
            <div class='grid grid-cols-6 gap-1' role='group' aria-label={uiM('markdown_table_tools')}
                 onpointerleave={() => gridPreview = undefined}>
              {#each Array(36) as _, index (index)}
                {const r = $derived(Math.floor(index / 6) + 1)}
                {const c = $derived(index % 6 + 1)}
                <button type='button' tabindex='-1' class={[
                  'grid-cell',
                  { chosen: r <= (gridPreview?.rows ?? rows) && c <= (gridPreview?.columns ?? columns) },
                ]}
                        disabled={r === 1}
                        aria-label={uiM('markdown_table_size', { rows: r, columns: c })}
                        onpointermove={() => gridPreview = { rows: r, columns: c }}
                        onclick={() => {
                          rows = r
                          columns = c
                          insertTable()
                        }}></button>
              {/each}
            </div>
            <div class='grid grid-cols-2 gap-2'>
              <label class='grid content-between gap-1 text-xs'>{uiM('markdown_table_rows')}
                <input class='input input-sm w-full' type='number' min='2' max='50' bind:value={rows} />
              </label>
              <label class='grid content-between gap-1 text-xs'>{uiM('markdown_table_columns')}
                <input class='input input-sm w-full' type='number' min='1' max='20' bind:value={columns} />
              </label>
            </div>
            <button type='button' class='btn btn-primary btn-sm' disabled={!canInsert} onclick={insertTable}>
              {uiM('markdown_insert_table')} {#if canInsert} · {rows} × {columns}{/if}
            </button>
          </div>
        </Popover>
      {/if}
    {/each}
    {#if mergeFileActions}
      <div class='tools file-actions'>
        {@render documentAction('copy', true)}
        {@render documentAction('download', true)}
      </div>
    {/if}
  </div>
  {#if cell}
    <DocumentTableHandles {cell} actions={tableActions} run={tableAction} />
    <div class='edit-bar table-bar' style={editorActionStyle(toolbarSize)} role='group' aria-label={uiM('markdown_table_tools')}>
      {#each tableActions as [action, icon, label] (action)}
        {#if !compact || !action.startsWith('delete')}
          <button type='button' title={label} aria-label={label} class={{ danger: action === 'deleteTable' }}
                  disabled={((action === 'rowAbove' || action === 'deleteRow') && cell.tagName === 'TH')
                    || (action === 'deleteColumn' && cell.parentElement?.childElementCount === 1)}
                  onclick={() => runTableAction(action)}>
            <span class={icon}></span><span class='action-text'>{label}</span>
          </button>
        {/if}
      {/each}
      {#if compact}
        <Popover nativeTrigger bind:open={deleteMenu} align='end' triggerClass='doc-tool'
                 ariaLabel={uiM('markdown_table_delete_actions')}>
          {#snippet triggerContent()}
            <span class='icon-[tabler--trash]'></span>
            <span class='sr-only'>{uiM('markdown_table_delete_actions')}</span>
          {/snippet}
          <div class={[
            'tool-menu grid gap-1',
            { sized: !!toolbarSize },
          ]} style={editorActionStyle(toolbarSize)}>
            {#each tableActions.filter(([key]) => key.startsWith('delete')) as [action, icon, label] (action)}
              <button type='button' class={[
                'btn btn-ghost justify-start',
                { 'text-error': action === 'deleteTable' },
              ]}
                      disabled={(action === 'deleteRow' && cell?.tagName === 'TH')
                        || (action === 'deleteColumn' && cell?.parentElement?.childElementCount === 1)}
                      onclick={() => runTableAction(action)}>
                <span class={icon}></span>{label}
              </button>
            {/each}
          </div>
        </Popover>
      {/if}
    </div>
  {/if}
  {#if deleteOpen}
    <Confirm bind:open={deleteOpen} title={uiM('markdown_delete_table')} message={uiM('markdown_delete_table_confirm')}
             confirmText={uiM('markdown_delete_table')} variant='error' onconfirm={confirmDeleteTable} />
  {/if}
{/if}
{#if invalid}<p role='status' class='px-4 py-2 text-sm text-base-content/75'>{uiM('markdown_edit_unavailable')}</p>{/if}

<style>
  .edit-bar, .tools {
    display: flex;
    align-items: center;
    gap: .125rem;
  }
  .edit-bar {
    flex-wrap: wrap;
    gap: var(--hai-editor-gap, .375rem) var(--hai-editor-gap, .625rem);
    padding: .5rem 1rem;
    border-bottom: 1px solid var(--color-base-300);
    font-size: var(--hai-editor-font, .8125rem);
    font-weight: 500;
  }
  .edit-bar button, .edit-bar :global(.doc-tool), select {
    display: inline-flex;
    min-width: var(--hai-editor-height, 2.125rem);
    min-height: var(--hai-editor-height, 2.125rem);
    align-items: center;
    justify-content: center;
    gap: var(--hai-editor-gap, .375rem);
    border-radius: var(--radius-field);
    cursor: pointer;
    color: var(--color-base-content);
  }
  .edit-bar :global(.doc-tool.insert-table), select {
    padding-inline: .625rem;
    background: var(--color-base-200);
  }
  select { max-width: 100%; }
  .custom-tool { padding-inline: .5rem; overflow-wrap: anywhere; max-width: 100%; }
  .edit-bar button:hover, .edit-bar :global(.doc-tool:hover) { background: var(--color-base-200); }
  .edit-bar button[aria-pressed='true'], .edit-bar :global(.doc-tool[aria-expanded='true']) {
    background: color-mix(in oklab, var(--color-primary) 10%, transparent);
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
  }
  .edit-bar button:disabled, .edit-bar :global(.doc-tool:disabled), select:disabled { opacity: .4; cursor: not-allowed; }
  .edit-bar :global([class*='icon-']) { width: var(--hai-editor-icon, 1.125rem); height: var(--hai-editor-icon, 1.125rem); flex: none; }
  .edit-bar :global(:focus-visible) { outline: 2px solid var(--hai-focus-color); outline-offset: 1px; }
  .table-bar { background: color-mix(in oklab, var(--color-primary) 4%, var(--color-base-100)); gap: .25rem; }
  .table-bar button { padding-inline: .375rem; }
  .table-bar .danger { margin-inline-start: auto; color: var(--color-error); }
  .table-bar .danger:hover { background: color-mix(in oklab, var(--color-error) 9%, transparent); }
  .tools { flex-wrap: wrap; min-width: 0; }
  .file-actions { margin-inline-start: auto; }
  .edit-bar.custom { gap: .125rem; }
  .edit-bar.custom select { max-width: 7.5em; text-overflow: ellipsis; }
  .edit-bar :global(button.file-tool) {
    border: 0;
    padding: 0;
    background: transparent;
    width: var(--hai-editor-height, 2.125rem);
    height: var(--hai-editor-height, 2.125rem);
    border-radius: var(--radius-field);
  }
  .edit-bar :global(button.file-tool:hover) { background: var(--color-base-200); }
  .edit-bar :global(button.file-tool svg) {
    width: var(--hai-editor-icon, 1.125rem);
    height: var(--hai-editor-icon, 1.125rem);
    fill: currentColor;
  }
  .tool-menu.sized :is(.input, .btn) {
    height: auto;
    min-height: var(--hai-editor-height);
    font-size: var(--hai-editor-font);
    gap: var(--hai-editor-gap);
  }
  .tool-menu.sized :global([class*='icon-']) {
    width: var(--hai-editor-icon);
    height: var(--hai-editor-icon);
  }
  .edit-bar:not(.custom) .tools + .tools { border-inline-start: 1px solid var(--color-base-300); padding-inline-start: .5rem; }
  .grid-cell { height: 1.625rem; border-radius: .2rem; border: 1px solid var(--color-base-300); cursor: pointer; }
  .grid-cell.chosen { background: color-mix(in oklab, var(--color-primary) 14%, transparent); border-color: var(--color-primary); }
  @container ai-doc-editor (max-width: 55rem) {
    .action-text { display: none; }
  }
  @container ai-doc-editor (max-width: 40rem) {
    .edit-bar { gap: .25rem; padding: .375rem .5rem; }
    .block-tools { display: none; }
    select { flex: 1; min-width: 4rem; max-width: 10rem; }
    .inline-tools { order: 1; }
    .table-bar { justify-content: space-evenly; }
  }
  @container ai-doc-editor (max-width: 33rem) {
    .inline-tools { flex-basis: 100%; justify-content: space-evenly; }
    .file-actions { margin-inline-start: 0; }
    .edit-bar { justify-content: space-evenly; }
  }
  @media (pointer: coarse) {
    .edit-bar button, .edit-bar :global(.doc-tool), select { min-height: max(var(--hai-touch-target-min), var(--hai-editor-height, 0px)); min-width: max(var(--hai-touch-target-min), var(--hai-editor-height, 0px)); }
  }
</style>
