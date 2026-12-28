// @vitest-environment jsdom
import type { AiDocumentEditorProps } from '../src/lib/components/scenes/ai/document-types.js'
import type { CodeWorkspaceProps } from '../src/lib/components/scenes/code/code-types.js'
import { flushSync, mount, tick, unmount } from 'svelte'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AiDocumentEditor from '../src/lib/components/scenes/ai/AiDocumentEditor.svelte'
import CodeWorkspace from '../src/lib/components/scenes/code/CodeWorkspace.svelte'
import { uiM } from '../src/lib/messages.js'

let target: HTMLDivElement
let component: ReturnType<typeof mount>

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  target = document.body.appendChild(document.createElement('div'))
})

afterEach(async () => {
  if (component)
    await unmount(component)
  target.remove()
  window.getSelection()?.removeAllRanges()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function documentEditor(props: AiDocumentEditorProps = {}) {
  component = mount(AiDocumentEditor, {
    target,
    props: {
      content: 'Intro',
      editable: true,
      showOutline: false,
      enableHighlight: false,
      ...props,
    },
  })
  flushSync()
  return target.querySelector('article')!
}

function typeText(article: HTMLElement, text: string) {
  const node = article.querySelector('p')!.firstChild!
  article.focus()
  window.getSelection()!.collapse(node, node.textContent!.length)
  article.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: text }))
  node.textContent += text
  window.getSelection()!.collapse(node, node.textContent!.length)
  flushSync(() => article.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })))
}

function key(element: HTMLElement, value: string) {
  flushSync(() => element.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })))
}

it('文档可单独关闭格式栏，自定义顶部按钮带入正文', () => {
  const run = vi.fn()
  documentEditor({
    toolbarActions: [
      {
        id: 'review',
        label: 'Review',
        icon: 'custom-icon',
        run,
      },
      'copy',
    ],
    editToolbarActions: [],
  })
  const first = target.querySelector<HTMLButtonElement>('header button')!
  expect(first.textContent).toContain('Review')
  expect(first.querySelector('.custom-icon')).toBeTruthy()
  first.click()
  expect(run).toHaveBeenCalledWith(expect.objectContaining({ content: 'Intro' }))
  expect(target.querySelector('.edit-bar')).toBeNull()
})

it('隐藏顶部后格式栏能自定义，斜杠菜单按关键字过滤并在光标处插入纯文本', () => {
  const article = documentEditor({
    toolbarActions: [],
    editToolbarActions: [
      'italic',
      {
        id: 'tag',
        label: 'Tag',
        run: ({ insertText }) => insertText?.('!'),
      },
    ],
    slashActions: [
      'table',
      {
        id: 'signature',
        label: 'Sign',
        keywords: ['name'],
        run: ({ insertText }) => insertText?.('<Ada>'),
      },
    ],
  })
  expect(target.querySelector('header')).toBeNull()
  expect(target.querySelectorAll('.edit-bar button')).toHaveLength(2)
  typeText(article, ' /name')
  expect(document.querySelector('[role=option]')?.textContent).toContain('Sign')
  key(article, 'Enter')
  expect(article.querySelector('p')?.textContent).toBe('Intro <Ada>')
  expect(article.querySelector('ada')).toBeNull()
  target.querySelectorAll<HTMLButtonElement>('.edit-bar button')[1]!.click()
  expect(article.querySelector('p')?.textContent).toBe('Intro <Ada>!')
})

it('斜杠菜单独立于工具栏，略过网址，Esc 保留输入，执行插表时仅移除命令', () => {
  const article = documentEditor({ showToolbar: false })
  typeText(article, ' https://example.org/')
  expect(document.querySelector('[role=listbox]')).toBeNull()
  typeText(article, ' /')
  expect(document.querySelector('[role=listbox]')).toBeTruthy()
  key(article, 'Escape')
  expect(document.querySelector('[role=listbox]')).toBeNull()
  expect(article.textContent).toContain(' /')
  typeText(article, ' /table')
  key(article, 'Enter')
  expect(article.querySelectorAll('th')).toHaveLength(3)
  expect(article.querySelector('p')?.textContent).toBe('Intro https://example.org/ / ')
})

const file = {
  kind: 'file',
  id: 'guide',
  name: 'README.md',
  version: 'v1',
} as const
async function workspace(props: Partial<CodeWorkspaceProps> = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android')
  component = mount(CodeWorkspace, {
    target,
    props: {
      source: {
        listChildren: () => [file],
        readFile: () => ({ text: 'Intro\r\nsecond' }),
      },
      initialFile: file,
      ...props,
    },
  })
  flushSync()
  await tick()
  await tick()
  return target.querySelector('textarea')!
}

it('纯文本代码区的浮动菜单和右键菜单分别传递选区与坐标，取消选区后不复用旧文本', async () => {
  const run = vi.fn()
  const selected = vi.fn()
  const area = await workspace({
    contextMenu: [
      {
        id: 'lookup',
        label: 'Lookup',
        icon: 'lookup-icon',
        run,
      },
    ],
    selectionMenu: [
      { id: 'inspect', label: 'Inspect', run: selected },
    ],
  })
  area.setSelectionRange(6, 9)
  flushSync(() => area.dispatchEvent(new Event('select')))
  const button = target.querySelector<HTMLButtonElement>('.hai-code-selection-actions button')
  expect(button?.textContent).toContain('Inspect')
  button!.click()
  const selection = {
    text: 'sec',
    range: {
      startLine: 2,
      startColumn: 1,
      endLine: 2,
      endColumn: 4,
    },
  }
  expect(selected).toHaveBeenCalledWith(expect.objectContaining({ selection }))
  function open() {
    flushSync(() => area.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 51,
      clientY: 90,
    })))
    const item = document.querySelector<HTMLButtonElement>('[role=menuitem]')!
    expect(item.querySelector('.lookup-icon')).toBeTruthy()
    flushSync(() => item.click())
  }
  open()
  expect(run).toHaveBeenCalledWith(expect.objectContaining({
    clientX: 51,
    clientY: 90,
    file: expect.objectContaining({ node: file }),
    selection,
  }))
  area.setSelectionRange(3, 3)
  open()
  expect(run).toHaveBeenLastCalledWith(expect.objectContaining({
    position: { line: 1, column: 4 },
    selection: null,
  }))
})

it('工作区默认看源码，接入回调后在同一标签编辑文档并查看草稿源码', async () => {
  const onchange = vi.fn()
  const area = await workspace({
    markdown: { onchange },
  })
  expect(area.value).toContain('Intro')
  const switchMode = target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('code_showDocument')}"]`)
  expect(switchMode).toBeTruthy()
  switchMode!.click()
  await vi.waitFor(() => expect(target.querySelector('article p')).toBeTruthy())
  typeText(target.querySelector('article')!, '!')
  expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({ node: file }), expect.stringContaining('Intro!'))
  target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('code_showSource')}"]`)!.click()
  await tick()
  expect(target.querySelector('textarea')?.value).toContain('Intro!')
  expect(target.querySelectorAll('[role=tab]')).toHaveLength(1)
})

function controlHeight(selector: string) {
  return document.querySelector<HTMLElement>(selector)?.style.getPropertyValue('--hai-editor-height')
}

it('文档操作栏跟随统一尺寸，传送到外层的斜杠菜单独立覆盖', () => {
  const article = documentEditor({
    size: 'sm',
    contextMenuSize: 'lg',
    onclose: vi.fn(),
  })
  expect(controlHeight('.hai-ai-doc-toolbar')).toBe('2.25rem')
  expect(controlHeight('.edit-bar')).toBe('2.25rem')
  expect(article.style.getPropertyValue('--hai-editor-height')).toBe('')
  typeText(article, ' /')
  expect(controlHeight('[role=listbox]')).toBe('3rem')
})

it('工作区操作区分别覆盖尺寸，内嵌文档继承各区设置且允许覆盖', async () => {
  const area = await workspace({
    size: 'md',
    toolbarSize: 'xs',
    selectionMenuSize: 'xl',
    markdown: {
      contextMenuSize: 'lg',
      onchange: vi.fn(),
    },
  })
  expect(controlHeight('.file-actions')).toBe('2rem')
  area.setSelectionRange(0, 2)
  flushSync(() => area.dispatchEvent(new Event('select')))
  expect(controlHeight('.hai-code-selection-actions')).toBe('3.5rem')
  flushSync(() => area.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
  expect(controlHeight('[role=menu]')).toBe('2.5rem')
  key(document.querySelector('[role=menu]')!, 'Escape')
  target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('code_showDocument')}"]`)!.click()
  await vi.waitFor(() => expect(target.querySelector('article p')).toBeTruthy())
  expect(controlHeight('.edit-bar')).toBe('2rem')
  typeText(target.querySelector('article')!, ' /')
  expect(controlHeight('[role=listbox]')).toBe('3rem')
})

it('代码菜单传空数组关闭，Markdown 默认只读', async () => {
  const area = await workspace({ selectionMenu: [], contextMenu: [] })
  area.setSelectionRange(0, 2)
  flushSync(() => area.dispatchEvent(new Event('select')))
  expect(target.querySelector('.hai-code-selection-actions')).toBeNull()
  const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  flushSync(() => area.dispatchEvent(event))
  expect(event.defaultPrevented).toBe(false)
  expect(document.querySelector('[role=menu]')).toBeNull()
  target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('code_showDocument')}"]`)!.click()
  await vi.waitFor(() => expect(target.querySelector('article p')).toBeTruthy())
  expect(target.querySelector('article')?.getAttribute('contenteditable')).not.toBe('true')
  expect(target.querySelector('.edit-bar')).toBeNull()
})

it('独立编辑器默认只有一排操作，复制与下载使用带名称的图标按钮', () => {
  documentEditor()
  expect(target.querySelector('header')).toBeNull()
  for (const label of [
    uiM('markdown_copy_document'),
    uiM('markdown_download'),
  ]) {
    const buttons = target.querySelectorAll(`button[aria-label="${label}"]`)
    expect(buttons).toHaveLength(1)
    expect(buttons[0]?.closest('.edit-bar')).toBeTruthy()
    expect(buttons[0]?.textContent?.trim()).toBe('')
  }
})

it('独立编辑器可将全文操作按指定顺序放入格式栏，保留下载回调', () => {
  const ondownload = vi.fn()
  documentEditor({
    toolbarActions: [],
    editToolbarActions: ['bold', 'download', 'copy'],
    ondownload,
  })
  expect(target.querySelector('header')).toBeNull()
  const buttons = target.querySelectorAll<HTMLButtonElement>('.edit-bar button')
  expect(buttons).toHaveLength(3)
  expect(buttons[1]?.getAttribute('aria-label')).toBe(uiM('markdown_download'))
  expect(buttons[2]?.getAttribute('aria-label')).toBe(uiM('markdown_copy_document'))
  flushSync(() => buttons[1]!.click())
  target.querySelector<HTMLButtonElement>('.hai-ai-download-menu__item')!.click()
  expect(ondownload).toHaveBeenCalledOnce()
})

it('内嵌编辑默认省略重复标题行，复制和下载各显示一次', async () => {
  await workspace({
    markdown: {
      onchange: vi.fn(),
    },
  })
  target.querySelector<HTMLButtonElement>(`[aria-label="${uiM('code_showDocument')}"]`)!.click()
  await vi.waitFor(() => expect(target.querySelector('.edit-bar')).toBeTruthy())
  expect(target.querySelector('.hai-ai-doc-topbar')).toBeNull()
  for (const label of [
    uiM('markdown_copy_document'),
    uiM('markdown_download'),
  ]) {
    expect(target.querySelectorAll(`.edit-bar button[aria-label="${label}"]`)).toHaveLength(1)
  }
})

it('只读文档的自定义按钮获取当前 DOM 选区，无需配置改写能力', () => {
  const run = vi.fn()
  const article = documentEditor({
    editable: false,
    toolbarActions: [
      { id: 'check', label: 'Check', run },
    ],
  })
  const node = article.querySelector('p')!.firstChild!
  window.getSelection()!.setBaseAndExtent(node, 0, node, 3)
  target.querySelector<HTMLButtonElement>('header button')!.click()
  expect(run).toHaveBeenCalledWith({ content: 'Intro', selectedText: 'Int' })
})

it('斜杠命令在输入法组字时不弹出，继续输入后旧的异步操作失效', async () => {
  let finish: (() => void) | undefined
  const article = documentEditor({
    slashActions: [
      {
        id: 'sign',
        label: 'Sign',
        run: async ({ insertText }) => {
          await new Promise<void>((resolve) => {
            finish = resolve
          })
          insertText?.('Ada')
        },
      },
    ],
  })
  article.dispatchEvent(new CompositionEvent('compositionstart'))
  typeText(article, ' /sign')
  expect(document.querySelector('[role=listbox]')).toBeNull()
  flushSync(() => article.dispatchEvent(new CompositionEvent('compositionend')))
  expect(document.querySelector('[role=option]')?.textContent).toContain('Sign')
  key(article, 'Enter')
  typeText(article, ' more')
  finish!()
  await tick()
  expect(article.querySelector('p')?.textContent).toBe('Intro /sign more')
})

it('可关闭 Markdown 入口且不影响源码选择', async () => {
  const area = await workspace({ markdown: false })
  expect(area.value).toContain('Intro')
  expect(target.querySelector(`[aria-label="${uiM('code_showDocument')}"]`)).toBeNull()
  area.setSelectionRange(0, 5)
  flushSync(() => area.dispatchEvent(new Event('select')))
  expect(target.querySelectorAll('.selection-tool')).toHaveLength(2)
})

it('默认斜杠菜单的前三项为表格、代码和图表，代码与图表支持别名', () => {
  const article = documentEditor()
  typeText(article, ' /')
  const options = () => Array.from(document.querySelectorAll('[role=option]'), item => item.textContent?.trim())
  expect(options().slice(0, 3)).toEqual([
    uiM('markdown_insert_table'),
    uiM('markdown_fence_insert'),
    uiM('markdown_diagram_insert'),
  ])
  for (const query of ['mermaid', 'diagram', 'chart', 'code']) {
    key(article, 'Escape')
    typeText(article, ` /${query}`)
    expect(options()).toEqual([
      uiM(query === 'code'
        ? 'markdown_fence_insert'
        : 'markdown_diagram_insert'),
    ])
  }
})

it.each([
  ['#', 'h1'],
  ['##', 'h2'],
  ['###', 'h3'],
  ['####', 'h4'],
  ['#####', 'h5'],
  ['######', 'h6'],
  ['-', 'ul li'],
  ['*', 'ul li'],
  ['+', 'ul li'],
  ['1.', 'ol li'],
  ['7.', 'ol[start="7"] li'],
  ['>', 'blockquote'],
  ['---', 'hr + p'],
])('空白行的 %s 只在输入空格后转换且光标能继续输入', (marker, selector) => {
  const article = documentEditor({ showToolbar: false })
  article.querySelector('p')!.firstChild!.textContent = ''
  for (const char of marker)
    typeText(article, char)
  expect(article.querySelector(selector)).toBeNull()
  typeText(article, ' ')
  const block = article.querySelector(selector)
  expect(block).toBeTruthy()
  expect(block?.textContent).toBe('')
  expect(block?.contains(window.getSelection()?.anchorNode ?? null)).toBe(true)
  expect(article.getAttribute('aria-invalid')).toBe('false')
})

it('粘贴、输入法提交的行首标记及随后在行末输入的普通空格保持原文', () => {
  const article = documentEditor()
  const node = article.querySelector('p')!.firstChild!
  for (const inputType of ['insertFromPaste', 'insertCompositionText']) {
    node.textContent = '# Title'
    window.getSelection()!.collapse(node, node.textContent.length)
    flushSync(() => article.dispatchEvent(new InputEvent('input', { bubbles: true, inputType })))
    expect(article.querySelector('h1')).toBeNull()
    typeText(article, ' ')
    expect(article.querySelector('p')?.textContent).toBe('# Title ')
  }
})

it('斜杠菜单支持按标题简写和分隔线筛选，插入后可以继续编辑', () => {
  const article = documentEditor()
  typeText(article, ' /h3')
  expect(document.querySelector('[role=option]')?.textContent).toContain(uiM('markdown_format_heading_3'))
  key(article, 'Escape')
  typeText(article, ' /divider')
  key(article, 'Enter')
  expect(article.querySelector('hr + p')).toBeTruthy()
  expect(article.querySelector('p')?.textContent).toBe('Intro /h3 ')
  expect(article.getAttribute('aria-invalid')).toBe('false')
})

it('三反引号只在空白正文行触发，隐藏操作栏时同样生效', async () => {
  const article = documentEditor({ showToolbar: false, slashActions: [] })
  const marker = '`'
  typeText(article, marker.repeat(3))
  expect(article.querySelector('[data-document-fence]')).toBeNull()
  article.querySelector('p')!.firstChild!.textContent = ''
  typeText(article, marker)
  typeText(article, marker)
  expect(article.querySelector('[data-document-fence]')).toBeNull()
  typeText(article, marker)
  await tick()
  const code = article.querySelector('textarea')
  expect(code).toBeTruthy()
  expect(code?.value).toBe('')
  await vi.waitFor(() => expect(document.activeElement).toBe(code))
})
