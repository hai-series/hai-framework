<script lang='ts'>
  import type { LangPack } from 'mind-elixir/i18n'
  import type { AiMindMapData, AiMindMapEditorProps, AiMindMapNode, AiMindMapSelection } from './mind-types.js'
  import { en, ja, zh_CN } from 'mind-elixir/i18n'
  import { onMount } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { getUILocale, uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import AiDocumentDownloadMenu from '../AiDocumentDownloadMenu.svelte'
  import { fromMindElixirData, toMindElixirData } from './mind-adapter.js'
  import { createMindMapUniqueId, duplicateMindMapNodes, getMindMapNodes, pasteMindMapNodes, removeMindMapNodes } from './mind-tree-operations.js'

  const {
    data,
    artifactKey,
    title = '',
    editable = true,
    dark = false,
    saveState = '',
    class: className = '',
    onchange,
    onerror,
    onexport,
    onclose,
    onimportjson,
    onselectionchange,
    onrewrite,
    ...restProps
  }: AiMindMapEditorProps = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))

  let canvas = $state<HTMLDivElement>()
  let importInput = $state<HTMLInputElement>()
  let engine = $state.raw<import('mind-elixir').default>()
  let loadError = $state(false)
  let lastArtifactKey = ''
  let suppressChange = false
  let lastDataSnapshot = ''
  /** 最近交给宿主的持久化快照，用于合并操作事件与历史栈事件。 */
  let lastEmittedSnapshot = ''
  /** 视口是否保持自动适应：用户平移/缩放前，容器尺寸变化后自动 scaleFit。 */
  let viewportAutoFit = true
  /** 程序性 scaleFit 会触发引擎 scale 事件，用该标记区分用户操作与代码调用。 */
  let suppressViewportEvent = false
  /** onMount 注入的视口适应调度器，供数据同步路径在换图后触发首帧适应。 */
  let scheduleViewportFit: (() => void) | undefined
  let selectedNodeIds = $state<string[]>([])
  /** 仅在当前编辑器实例中暂存分支；剪切模式保留 ID 供后续移动。 */
  let branchClipboard: { nodes: AiMindMapNode[], mode: 'cut' | 'copy' } | null = null
  /** 标签操作和管理以协议快照为准，引擎仅保存树结构。 */
  let protocolData = $state.raw<AiMindMapData>(createInitialProtocolData())
  let tagManagerOpen = $state(false)
  let editingTagKey = $state('')
  let creatingTag = $state(false)
  let pendingDeleteTagKey = $state('')
  let tagMenu = $state<{ nodeId: string, x: number, y: number } | null>(null)
  let newTagName = $state('')
  let newTagColor = $state('#1570EF')
  let tagPaletteIndex = $state(0)
  /** 标签定义校验提示仅在管理弹窗内显示。 */
  let tagError = $state('')
  /** 文字、分支和标签共用协议快照，确保跨操作撤销时按实际编辑顺序恢复。 */
  let undoStack: AiMindMapData[] = []
  let redoStack: AiMindMapData[] = []
  // 菜单命令通过另一个点击事件触发，单独保存显示菜单时命中的节点 ID。
  let contextNodeId = ''
  /** 按协议历史栈状态启用撤销和重做按钮。 */
  let canUndo = $state(false)
  let canRedo = $state(false)
  /** 当前用户界面布局，同时用于后续引擎快照序列化。 */
  let layoutSelection = $state<'right' | 'left' | 'both'>('right')
  /** 跟随宿主主题设置更新编辑引擎的配色。 */
  let themeDark = $state(false)

  /** 初始化协议侧快照，避免把 Mind Elixir 不认识的标签状态放进引擎。 */
  function createInitialProtocolData(): AiMindMapData {
    // 宿主可能传入响应式代理，用协议序列化隔离可撤销快照。
    return JSON.parse(JSON.stringify(data)) as AiMindMapData
  }

  /** 将引擎确认的内容编辑写入协议历史并交给宿主保存。 */
  function emitCurrentChange(reason: string): void {
    if (!engine || !editable)
      return
    try {
      const nextData = fromMindElixirData(engine.getData(), layoutSelection, protocolData)
      if (JSON.stringify(nextData) !== lastEmittedSnapshot)
        commitProtocolData(nextData, reason, false)
    }
    catch (error) {
      onerror?.(error instanceof Error
        ? error
        : new Error(String(error)))
    }
  }

  /** Mind Elixir 菜单跟随宿主当前 UI 语言，而不是引擎固定的英文默认值。 */
  function resolveContextMenuLocale(): LangPack {
    const locale = getUILocale().toLowerCase()
    if (locale.startsWith('zh'))
      return zh_CN
    if (locale.startsWith('ja'))
      return ja
    return en
  }

  /** 右键菜单和工具栏共用节点 ID，引用当前选中节点的实际文字。 */
  function requestRewrite(nodeIds = selectedNodeIds): void {
    if (!editable || !onrewrite || nodeIds.length === 0)
      return
    const text = nodeIds
      .map(id => engine?.getObjById(id, engine.nodeData)?.topic ?? findNode(data.root, id)?.text)
      .filter((value): value is string => Boolean(value?.trim()))
      .join('\n')
    if (!text)
      return
    onrewrite({ nodeIds, scope: 'subtree', text })
  }

  /** 点击右键 AI 改写时关闭引擎菜单，再把引用交给宿主聊天输入框。 */
  function handleContextRewrite(event: MouseEvent): void {
    const nodeIds = contextNodeId
      ? [contextNodeId]
      : selectedNodeIds
    requestRewrite(nodeIds)
    if (event.currentTarget instanceof HTMLElement)
      event.currentTarget.closest('.context-menu')?.setAttribute('hidden', '')
  }

  /** 从引擎右键菜单为命中节点打开标签选择器；没有定义时可直接创建。 */
  function handleContextAddTag(event: MouseEvent): void {
    const nodeId = contextNodeId || selectedNodeIds[0]
    if (nodeId && editable) {
      selectedNodeIds = [nodeId]
      const bounds = engine?.findEle(nodeId)?.getBoundingClientRect()
      if (bounds)
        tagMenu = { nodeId, x: bounds.left, y: bounds.bottom + 6 }
      else
        tagMenu = { nodeId, x: event.clientX, y: event.clientY }
    }
    if (event.currentTarget instanceof HTMLElement)
      event.currentTarget.closest('.context-menu')?.setAttribute('hidden', '')
  }

  /** 将右键命令应用到命中节点或当前多选节点，并关闭引擎菜单。 */
  function handleBranchContextAction(action: 'cut' | 'copy' | 'paste' | 'duplicate', event: MouseEvent): void {
    let nodeIds = selectedNodeIds
    if (contextNodeId && !selectedNodeIds.includes(contextNodeId))
      nodeIds = [contextNodeId]
    if (action === 'cut')
      cutBranches(nodeIds)
    else if (action === 'copy')
      copyBranches(nodeIds)
    else if (action === 'paste')
      pasteBranches(nodeIds)
    else
      duplicateBranches(nodeIds)
    if (event.currentTarget instanceof HTMLElement)
      event.currentTarget.closest('.context-menu')?.setAttribute('hidden', '')
  }

  /** 处理脑图结构快捷键；文本编辑框内保留浏览器原生剪贴板行为。 */
  function handleMindMapKeydown(event: KeyboardEvent): void {
    if (!editable || !(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing)
      return
    const target = event.target
    if (target instanceof Element && target.closest('#input-box, input, textarea, [contenteditable="true"]'))
      return
    const key = event.key.toLowerCase()
    if (!['x', 'c', 'v', 'd', 'z', 'y'].includes(key))
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (key === 'x')
      cutBranches(selectedNodeIds)
    else if (key === 'c')
      copyBranches(selectedNodeIds)
    else if (key === 'v')
      pasteBranches(selectedNodeIds)
    else if (key === 'd')
      duplicateBranches(selectedNodeIds)
    else if (key === 'y' || event.shiftKey)
      redo()
    else
      undo()
  }

  /** 暂存选中节点分支并从原图移除；根节点不会进入剪贴板。 */
  function cutBranches(nodeIds: string[]): void {
    if (!editable)
      return
    const nodes = getMindMapNodes(protocolData.root, nodeIds)
    if (nodes.length === 0)
      return
    branchClipboard = { nodes, mode: 'cut' }
    commitProtocolData({
      ...protocolData,
      root: removeMindMapNodes(protocolData.root, nodeIds),
    }, 'cut-nodes')
  }

  /** 将选中分支复制到当前编辑器的剪贴板，不修改脑图数据。 */
  function copyBranches(nodeIds: string[]): void {
    if (!editable)
      return
    const nodes = getMindMapNodes(protocolData.root, nodeIds)
    if (nodes.length > 0)
      branchClipboard = { nodes, mode: 'copy' }
  }

  /** 粘贴到唯一选中节点下；剪切保留 ID，拷贝会为整棵分支生成新 ID。 */
  function pasteBranches(nodeIds: string[]): void {
    if (!editable || !branchClipboard || nodeIds.length !== 1)
      return
    try {
      const existingIds = collectMindMapNodeIds(protocolData.root)
      // 剪贴板可能早于删除或撤销标签的操作，粘贴时以当前有效定义为准。
      const validTags = new Set(protocolData.tags?.map(tag => tag.key))
      const branches = branchClipboard.nodes.map(node => filterNodeTags(node, key => validTags.has(key)))
      const root = pasteMindMapNodes(protocolData.root, nodeIds[0]!, branches, branchClipboard.mode === 'cut')
      const insertedIds = collectAddedBranchRoots(root, existingIds)
      const nextData = { ...protocolData, root }
      commitProtocolData(nextData, branchClipboard.mode === 'cut'
        ? 'move-nodes'
        : 'paste-nodes')
      if (branchClipboard.mode === 'cut')
        branchClipboard = null
      selectMindMapNodes(insertedIds)
    }
    catch (error) {
      onerror?.(error instanceof Error
        ? error
        : new Error(String(error)))
    }
  }

  /** 在原父节点后立即复制选中分支，避免改动剪贴板内容。 */
  function duplicateBranches(nodeIds: string[]): void {
    if (!editable || nodeIds.length === 0)
      return
    const previousIds = collectMindMapNodeIds(protocolData.root)
    const root = duplicateMindMapNodes(protocolData.root, nodeIds)
    const insertedIds = collectAddedBranchRoots(root, previousIds)
    if (insertedIds.length === 0)
      return
    commitProtocolData({ ...protocolData, root }, 'duplicate-nodes')
    selectMindMapNodes(insertedIds)
  }

  /** 引擎事件只给出本次增减的节点，批量操作和宿主回调都读取完整选区。 */
  function syncSelection(): void {
    if (!engine || suppressChange)
      return
    const nodes = engine.currentNodes.map(topic => topic.nodeObj)
    const nodeIds = nodes.map(node => node.id)
    selectedNodeIds = nodeIds
    if (!nodes.length) {
      onselectionchange?.(null)
      return
    }
    const count = nodes.reduce((total, node) => total + countMindElixirNodes(node), 0)
    const text = nodes.length === 1
      ? `${nodes[0]!.topic} · ${count}`
      : `${nodes.length} · ${count}`
    const selection: AiMindMapSelection = { nodeIds, scope: 'subtree', text }
    onselectionchange?.(selection)
  }

  /** 增量刷新同步替换画布节点，只选中仍然可见的分支，避免在换图后执行旧的选中命令。 */
  function selectMindMapNodes(nodeIds: string[]): void {
    if (!engine || !nodeIds.length)
      return
    const ids = new Set(nodeIds)
    const topics = [
      ...engine.container.querySelectorAll<typeof engine.currentNodes[number]>('.me-tpc'),
    ]
      .filter(topic => ids.has(topic.nodeObj.id))
    if (topics.length)
      engine.selectNodes(topics)
  }

  /** 结构操作前后用稳定 ID 集合区分新增节点。 */
  function collectMindMapNodeIds(root: AiMindMapNode): Set<string> {
    const ids = new SvelteSet<string>()
    const stack = [root]
    while (stack.length > 0) {
      const node = stack.pop()!
      ids.add(node.id)
      stack.push(...node.children)
    }
    return ids
  }

  /** 只返回新增分支根节点，避免整棵复制分支都变成多选状态。 */
  function collectAddedBranchRoots(root: AiMindMapNode, existingIds: Set<string>): string[] {
    const added: string[] = []
    const stack = [
      { node: root, parentAdded: false },
    ]
    while (stack.length > 0) {
      const { node, parentAdded } = stack.pop()!
      const isAdded = !existingIds.has(node.id)
      if (isAdded && !parentAdded)
        added.push(node.id)
      for (const child of node.children)
        stack.push({ node: child, parentAdded: isAdded })
    }
    return added
  }

  /** 点击节点输入框之外时提交编辑；仅处理本实例的输入框，不拦截后续点击。 */
  function handleNodeEditOutsidePointerDown(event: PointerEvent): void {
    const input = document.activeElement
    if (!(input instanceof HTMLElement) || input.id !== 'input-box' || !canvas?.contains(input))
      return
    if (event.composedPath().includes(input))
      return
    // 空白画布的平移会 preventDefault，聊天区域也可能拦截冒泡，因此在文档捕获阶段主动失焦。
    // blur 由引擎提交文字和历史记录，再通过 finishEdit 进入既有宿主保存链路。
    input.blur()
  }

  /** 点击自定义浮层和引擎右键菜单之外时关闭菜单，不拦截其内部操作。 */
  function handlePopoverOutsidePointerDown(event: PointerEvent): void {
    const path = event.composedPath()
    const insideTagMenu = path.some(item => item instanceof Element && item.classList.contains('mind-map-tag-menu'))
    const insideTagDialog = path.some(item => item instanceof Element && item.classList.contains('mind-tag-dialog'))
    const insideContextMenu = path.some(item => item instanceof Element && item.classList.contains('context-menu'))
    if (tagMenu && !insideTagMenu)
      tagMenu = null
    if (tagManagerOpen) {
      if (!insideTagDialog) {
        closeTagManager()
      }
      else if (event.target instanceof Element && !event.target.closest('button, input, form')) {
        editingTagKey = ''
      }
    }
    if (!insideContextMenu)
      canvas?.querySelectorAll<HTMLElement>('.context-menu:not([hidden])').forEach(menu => menu.setAttribute('hidden', ''))
  }

  /** 保存右键事件的真实节点目标，扩展菜单回调本身不包含该节点参数。 */
  function handleContextMenuShown(event: MouseEvent): void {
    const target = event.target
    // 引擎延迟派发右键事件，此时宿主可能已经切换图或撤回权限。
    if (!editable || !(target instanceof Element) || !canvas?.contains(target)) {
      contextNodeId = ''
      canvas?.querySelector<HTMLElement>('.context-menu')?.setAttribute('hidden', '')
      return
    }
    const topic = target.closest<HTMLElement>('.me-tpc')
    const node = topic as (HTMLElement & { nodeObj?: { id?: string } }) | null
    contextNodeId = node?.nodeObj?.id ?? ''
  }

  /** 统一承接下拉菜单的格式选择，所有格式使用同一刻的完整 mind/v1 快照。 */
  function handleDownloadAction(actionId: string): void {
    if (actionId === 'json' || actionId === 'csv' || actionId === 'xlsx' || actionId === 'xmind')
      void onexport?.(actionId, currentSnapshot())
  }

  /** 关闭查看器前先让正在编辑的 Mind Elixir 输入框失焦并进入保存队列。 */
  async function handleClose(): Promise<void> {
    if (await flushPendingChange())
      onclose?.()
  }

  // 引擎依赖 DOM 且带有全局样式，因此仅在客户端挂载后按需加载。
  onMount(() => {
    let disposed = false
    let observer: ResizeObserver | undefined
    let resizeTimer: ReturnType<typeof setTimeout> | undefined
    /** 监听宿主主题类或 data-theme 的变化。 */
    let themeObserver: MutationObserver | undefined
    let panPointerId: number | null = null
    let panMoved = false
    let panX = 0
    let panY = 0
    let fitFrame = 0
    let fitSecondFrame = 0
    const handleCanvasPointerDown = (event: PointerEvent) => {
      const target = event.target
      if (event.button !== 0 || !(target instanceof Element) || target.closest('#input-box, .me-tpc, .me-epd, .context-menu, .mind-map-tag-menu, .mind-elixir-toolbar, button, a, input, select, textarea'))
        return
      event.preventDefault()
      event.stopImmediatePropagation()
      panPointerId = event.pointerId
      panMoved = false
      panX = event.clientX
      panY = event.clientY
      engine?.container.setPointerCapture(event.pointerId)
      engine?.container.classList.add('mind-map-panning')
    }
    const handleCanvasPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== panPointerId || !engine)
        return
      if (event.clientX === panX && event.clientY === panY)
        return
      panMoved = true
      engine.move(event.clientX - panX, event.clientY - panY)
      panX = event.clientX
      panY = event.clientY
    }
    const handleCanvasPointerUp = (event: PointerEvent) => {
      if (event.pointerId !== panPointerId)
        return
      panPointerId = null
      // 捕获平移事件时引擎收不到空白点击，只有未发生平移的点击才清空选择。
      if (!panMoved && event.type === 'pointerup')
        engine?.clearSelection()
      engine?.container.classList.remove('mind-map-panning')
      if (engine?.container.hasPointerCapture(event.pointerId))
        engine.container.releasePointerCapture(event.pointerId)
    }
    /**
     * 防抖调度视口自动适应；仅在用户未手动平移/缩放时生效。
     * 入队与执行两个时点都检查自动适应标记：防抖窗口内用户接管视口时，
     * 已排队的适配必须作废，否则会把用户刚调整好的视口重置掉。
     * 尺寸为 0 时跳过本次，后续尺寸变化会重新调度，避免把比例锁死在错误视口。
     */
    const scheduleFit = () => {
      if (!viewportAutoFit)
        return
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        fitFrame = requestAnimationFrame(() => {
          fitSecondFrame = requestAnimationFrame(() => {
            if (disposed || !engine)
              return
            if (!viewportAutoFit)
              return
            if (!canvas?.clientWidth || !canvas.clientHeight)
              return
            suppressViewportEvent = true
            try {
              engine.scaleFit()
            }
            finally {
              suppressViewportEvent = false
            }
          })
        })
      }, 100)
    }
    scheduleViewportFit = scheduleFit
    void (async () => {
      try {
        const [{ default: MindElixir }] = await Promise.all([
          import('mind-elixir'),
          import('mind-elixir/style.css'),
        ])
        if (disposed)
          return
        if (!canvas)
          return
        layoutSelection = data.layout
        const resolveDarkTheme = () => dark || document.documentElement.dataset.theme === 'dark' || document.documentElement.classList.contains('dark')
        themeDark = resolveDarkTheme()
        const instance = new MindElixir({
          el: canvas,
          direction: MindElixir.RIGHT,
          editable,
          alignment: 'nodes',
          allowUndo: false,
          theme: themeDark ? MindElixir.DARK_THEME : MindElixir.THEME,
          contextMenu: {
            locale: resolveContextMenuLocale(),
            extend: [
              ...(onrewrite
                ? [
                  {
                    name: uiM('mind_context_ai_rewrite'),
                    onclick: handleContextRewrite,
                  },
                ]
                : []),
              // 引擎仅在初始化时构造菜单。打开菜单和执行操作时再判断当前编辑权限。
              {
                name: uiM('mind_add_tag'),
                onclick: handleContextAddTag,
              },
              {
                name: uiM('mind_cut'),
                key: 'Ctrl/Cmd + X',
                onclick: (event: MouseEvent) => handleBranchContextAction('cut', event),
              },
              {
                name: uiM('mind_copy'),
                key: 'Ctrl/Cmd + C',
                onclick: (event: MouseEvent) => handleBranchContextAction('copy', event),
              },
              {
                name: uiM('mind_paste'),
                key: 'Ctrl/Cmd + V',
                onclick: (event: MouseEvent) => handleBranchContextAction('paste', event),
              },
              {
                name: uiM('mind_duplicate'),
                key: 'Ctrl/Cmd + D',
                onclick: (event: MouseEvent) => handleBranchContextAction('duplicate', event),
              },
            ],
          },
        })
        // 捕获真正渲染进引擎的快照；init 是异步的，窗口期内宿主 data/artifactKey 可能已被替换。
        const initData = data
        const initArtifactKey = artifactKey
        const initDataSnapshot = JSON.stringify(initData)
        const initError = await instance.init(toMindElixirData(initData))
        if (initError)
          throw initError
        if (disposed) {
          instance.destroy()
          return
        }
        // 同步初始化前（包括动态导入期间）宿主已替换的图，后续变化由同步函数补刷。
        protocolData = JSON.parse(initDataSnapshot) as AiMindMapData
        engine = instance
        engine.container.addEventListener('pointerdown', handleCanvasPointerDown, true)
        engine.container.addEventListener('pointermove', handleCanvasPointerMove)
        engine.container.addEventListener('pointerup', handleCanvasPointerUp)
        engine.container.addEventListener('pointercancel', handleCanvasPointerUp)
        engine.container.addEventListener('click', handleNodeTagClick, true)
        engine.container.addEventListener('dblclick', handleNodeDoubleClick, true)
        engine.container.addEventListener('keydown', handleMindMapKeydown, true)
        document.addEventListener('pointerdown', handleNodeEditOutsidePointerDown, true)
        document.addEventListener('pointerdown', handlePopoverOutsidePointerDown, true)
        lastArtifactKey = initArtifactKey
        lastDataSnapshot = initDataSnapshot
        lastEmittedSnapshot = initDataSnapshot
        // init 窗口内被丢弃的 data/artifactKey 变化在这里按同一规则补刷，避免画布停留在旧快照。
        syncEngineWithData()
        engine.bus.addListener('operation', (operation) => {
          if (
            suppressChange
            || operation.silent
            || operation.name === 'beginEdit'
            || operation.name === 'expandNode'
            || operation.name === 'collapseNode'
          ) {
            return
          }
          emitCurrentChange(operation.name)
        })
        engine.bus.addListener('showContextMenu', handleContextMenuShown)
        engine.bus.addListener('selectNodes', syncSelection)
        engine.bus.addListener('unselectNodes', syncSelection)
        // 用户平移/缩放会触发 move/scale 事件；此后视口由用户接管，尺寸变化不再自动重排。
        const handleViewportAdjusted = () => {
          if (!suppressViewportEvent)
            viewportAutoFit = false
        }
        engine.bus.addListener('move', handleViewportAdjusted)
        engine.bus.addListener('scale', handleViewportAdjusted)
        // 每次容器尺寸变化都重新调度自动适应，避免一次性适配把布局中途的错误视口锁死。
        observer = new ResizeObserver(() => {
          scheduleFit()
        })
        observer.observe(canvas)
        themeObserver = new MutationObserver(() => {
          themeDark = resolveDarkTheme()
          engine?.changeTheme(themeDark ? MindElixir.DARK_THEME : MindElixir.THEME)
        })
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'data-theme'],
        })
      }
      catch (error) {
        loadError = true
        onerror?.(error instanceof Error
          ? error
          : new Error(String(error)))
      }
    })()

    return () => {
      disposed = true
      scheduleViewportFit = undefined
      observer?.disconnect()
      clearTimeout(resizeTimer)
      cancelAnimationFrame(fitFrame)
      cancelAnimationFrame(fitSecondFrame)
      themeObserver?.disconnect()
      document.removeEventListener('pointerdown', handleNodeEditOutsidePointerDown, true)
      document.removeEventListener('pointerdown', handlePopoverOutsidePointerDown, true)
      engine?.container.removeEventListener('pointerdown', handleCanvasPointerDown, true)
      engine?.container.removeEventListener('pointermove', handleCanvasPointerMove)
      engine?.container.removeEventListener('pointerup', handleCanvasPointerUp)
      engine?.container.removeEventListener('pointercancel', handleCanvasPointerUp)
      engine?.container.removeEventListener('click', handleNodeTagClick, true)
      engine?.container.removeEventListener('dblclick', handleNodeDoubleClick, true)
      engine?.container.removeEventListener('keydown', handleMindMapKeydown, true)
      engine?.destroy()
      engine = undefined
    }
  })

  /**
   * 等待画布初始化后将数据适配层用于更新；flush 保持与宿主协议兼容。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { AiMindMapEditor } from '@h-ai/ui'
   * const editor = mount(AiMindMapEditor, { target: document.body, props: { data: { kind: 'mind/v1', layout: 'right', root: { id: 'root', text: '中心主题', children: [] } }, artifactKey: 'mind-1' } })
   * await editor.flushPendingChange()
   * await unmount(editor)
   * ```
   */
  export function flushPendingChange(): Promise<boolean> {
    if (canvas?.contains(document.activeElement) && document.activeElement instanceof HTMLElement)
      document.activeElement.blur()
    return Promise.resolve(true)
  }

  /** 点击导出时从引擎读取同一刻的快照，避免异步保存期间混入后续编辑。 */
  function currentSnapshot(): AiMindMapData {
    return engine
      ? fromMindElixirData(engine.getData(), layoutSelection, protocolData)
      : protocolData
  }

  /**
   * 撤销最近一次内容编辑。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { AiMindMapEditor } from '@h-ai/ui'
   * const editor = mount(AiMindMapEditor, { target: document.body, props: { data: { kind: 'mind/v1', layout: 'right', root: { id: 'root', text: '中心主题', children: [] } }, artifactKey: 'mind-1' } })
   * editor.undo()
   * await unmount(editor)
   * ```
   */
  export function undo(): void {
    if (!editable || !engine)
      return
    const previous = undoStack.pop()
    if (!previous)
      return
    redoStack.push(protocolData)
    restoreProtocolData(previous, 'undo')
  }

  /**
   * 重做最近一次被撤销的内容编辑。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { AiMindMapEditor } from '@h-ai/ui'
   * const editor = mount(AiMindMapEditor, { target: document.body, props: { data: { kind: 'mind/v1', layout: 'right', root: { id: 'root', text: '中心主题', children: [] } }, artifactKey: 'mind-1' } })
   * editor.redo()
   * await unmount(editor)
   * ```
   */
  export function redo(): void {
    if (!editable || !engine)
      return
    const next = redoStack.pop()
    if (!next)
      return
    undoStack.push(protocolData)
    restoreProtocolData(next, 'redo')
  }

  /** 工具栏“适应画布”：按当前容器收敛视口，并保持自动适应模式。 */
  function fitToView(): void {
    viewportAutoFit = true
    suppressViewportEvent = true
    try {
      engine?.scaleFit()
    }
    finally {
      suppressViewportEvent = false
    }
  }

  /** 更新编辑引擎方向并将可持久化布局写入宿主草稿。 */
  function handleLayoutChange(event: Event): void {
    const target = event.currentTarget
    if (!editable || !(target instanceof HTMLSelectElement))
      return
    const nextLayout = target.value
    if (nextLayout !== 'right' && nextLayout !== 'left' && nextLayout !== 'both')
      return
    layoutSelection = nextLayout
    syncEngineDirection(nextLayout)
    emitCurrentChange('changeDirection')
  }

  /** 对选中节点批量追加或移除标签，并通过宿主统一保存快照。 */
  function toggleNodeTag(tagKey: string, checked: boolean): void {
    if (!editable || selectedNodeIds.length === 0)
      return
    const selected = new Set(selectedNodeIds)
    const root = updateNodeTags(protocolData.root, selected, tagKey, checked)
    const nextData = { ...protocolData, root }
    commitProtocolData(nextData, 'set-node-tags')
    selectMindMapNodes([...selected])
  }

  /** 双击节点时进入该节点的原位文字编辑状态。 */
  function handleNodeDoubleClick(event: MouseEvent): void {
    if (!editable || !(event.target instanceof Element))
      return
    const topic = event.target.closest<HTMLElement>('.me-tpc') as (HTMLElement & { nodeObj?: { id?: string } }) | null
    const nodeId = topic?.nodeObj?.id ?? topic?.dataset.nodeid?.replace(/^me/, '')
    const node = nodeId
      ? engine?.findEle(nodeId)
      : undefined
    if (!node)
      return
    void engine?.beginEdit(node).then(() => {
      requestAnimationFrame(() => {
        const input = engine?.container.querySelector<HTMLElement>('#input-box')
        if (!input)
          return
        const selection = window.getSelection()
        if (!selection)
          return
        const range = document.createRange()
        range.selectNodeContents(input)
        range.collapse(false)
        selection.removeAllRanges()
        selection.addRange(range)
      })
    })
  }

  /** 点击节点上的标记打开原位菜单，标签选择不启动节点拖拽或文本编辑。 */
  function handleNodeTagClick(event: MouseEvent): void {
    if (!editable)
      return
    const target = event.target
    if (!(target instanceof Element))
      return
    const badge = target.closest<HTMLElement>('.mind-map-tag')
    const node = badge?.closest<HTMLElement>('.me-tpc') as (HTMLElement & { nodeObj?: { id?: string } }) | null
    const indexClass = [
      ...(badge?.classList ?? []),
    ].find(name => name.startsWith('mind-map-tag-index-'))
    const index = indexClass
      ? Number(indexClass.slice('mind-map-tag-index-'.length))
      : -1
    const nodeId = node?.nodeObj?.id ?? node?.dataset.nodeid?.replace(/^me/, '')
    if (!badge || !nodeId || !protocolData.tags?.[index])
      return
    event.preventDefault()
    event.stopImmediatePropagation()
    const bounds = badge.getBoundingClientRect()
    selectedNodeIds = [nodeId]
    engine?.selectNode(engine.findEle(nodeId))
    tagMenu = { nodeId, x: bounds.left, y: bounds.bottom + 6 }
  }

  /** 将菜单勾选应用到当前节点。 */
  function handleTagMenuToggle(tagKey: string, checked: boolean): void {
    if (!tagMenu)
      return
    selectedNodeIds = [tagMenu.nodeId]
    toggleNodeTag(tagKey, checked)
  }

  /** 创建颜色按固定调色板轮换的稳定标签定义。 */
  function createTag(): void {
    const value = newTagName.trim()
    if (!value || protocolData.tags?.some(tag => tag.value.trim().toLocaleLowerCase() === value.toLocaleLowerCase())) {
      tagError = uiM('mind_tag_duplicate')
      return
    }
    tagError = ''
    const colors = [
      '#1570EF',
      '#D92D20',
      '#039855',
      '#DC6803',
      '#7A5AF8',
      '#0891B2',
    ]
    const tag = {
      key: createMindMapUniqueId('tag'),
      value,
      color: newTagColor || colors[tagPaletteIndex % colors.length]!,
    }
    tagPaletteIndex += 1
    const nextData = {
      ...protocolData,
      tags: [
        ...(protocolData.tags ?? []),
        tag,
      ],
    }
    commitProtocolData(nextData, 'create-tag')
    newTagName = ''
    newTagColor = colors[tagPaletteIndex % colors.length]!
  }

  /** 改名或改色只修改共享定义，所有节点引用随快照即时更新。 */
  function updateTag(tagKey: string, changes: Partial<{ value: string, color: string }>): void {
    const value = changes.value?.trim()
    if (value && protocolData.tags?.some(tag => tag.key !== tagKey && tag.value.trim().toLocaleLowerCase() === value.toLocaleLowerCase())) {
      tagError = uiM('mind_tag_duplicate')
      return
    }
    tagError = ''
    const nextData = {
      ...protocolData,
      tags: (protocolData.tags ?? []).map(tag => tag.key === tagKey
        ? {
          ...tag,
          ...changes,
          ...(value
            ? { value }
            : {}),
        }
        : tag),
    }
    commitProtocolData(nextData, 'update-tag')
  }

  /** 删除定义并同步清理所有节点引用。 */
  function deleteTag(tagKey: string): void {
    const nextData = {
      ...protocolData,
      tags: (protocolData.tags ?? []).filter(tag => tag.key !== tagKey),
      root: filterNodeTags(protocolData.root, key => key !== tagKey),
    }
    commitProtocolData(nextData, 'delete-tag')
    pendingDeleteTagKey = ''
  }

  /** 用户确认后删除标签定义并清理全图引用。 */
  function requestDeleteTag(tagKey: string): void {
    pendingDeleteTagKey = tagKey
  }

  /** 点击空白处关闭标签管理层时清理未提交的编辑状态。 */
  function closeTagManager(): void {
    tagManagerOpen = false
    newTagName = ''
    tagError = ''
    editingTagKey = ''
    creatingTag = false
    pendingDeleteTagKey = ''
  }

  /** 从空标签节点的右键菜单直接打开标签管理器的新建状态。 */
  function openNewTagFromMenu(): void {
    tagMenu = null
    tagManagerOpen = true
    creatingTag = true
  }

  /** 从标签下拉菜单打开管理器并保留标签选择上下文。 */
  function openTagManager(): void {
    tagMenu = null
    tagManagerOpen = true
  }

  /** 展示新增标签输入行并清除上次输入。 */
  function startCreatingTag(): void {
    creatingTag = true
    newTagName = ''
  }

  /** 提交新增标签表单，校验通过后收起输入行。 */
  function submitNewTag(event: SubmitEvent): void {
    event.preventDefault()
    createTag()
    if (!tagError)
      creatingTag = false
  }

  /** 结束标签名称编辑并提交非空名称。 */
  function finishTagNameEdit(tagKey: string, currentValue: string, event: Event): void {
    const target = event.currentTarget
    if (!(target instanceof HTMLInputElement))
      return
    updateTag(tagKey, { value: target.value.trim() || currentValue })
    editingTagKey = ''
  }

  /** 按 Escape 退出标签名称编辑且不提交未确认输入。 */
  function cancelTagNameEdit(event: KeyboardEvent): void {
    if (event.key === 'Escape')
      editingTagKey = ''
  }

  /** 标签和分支命令需先回写画布；引擎原生操作的画布已更新。 */
  function commitProtocolData(nextData: AiMindMapData, reason: string, refreshCanvas = true): void {
    undoStack.push(protocolData)
    redoStack = []
    restoreProtocolData(nextData, reason, refreshCanvas)
  }

  /** 还原协议快照并向宿主发布，布局切换只在方向改变时触发。 */
  function restoreProtocolData(nextData: AiMindMapData, reason: string, refreshCanvas = true): void {
    if (refreshCanvas && engine) {
      engine.diffRefresh(toMindElixirData(nextData))
      syncEngineDirection(nextData.layout)
    }
    protocolData = nextData
    layoutSelection = nextData.layout
    canUndo = undoStack.length > 0
    canRedo = redoStack.length > 0
    lastEmittedSnapshot = JSON.stringify(nextData)
    onchange?.({ data: nextData, reason })
  }

  /** 增量刷新只同步节点，方向需由布局入口单独同步。 */
  function syncEngineDirection(layout: AiMindMapData['layout']): void {
    if (!engine)
      return
    const direction = layout === 'left'
      ? 0
      : layout === 'both'
      ? 2
      : 1
    if (engine.direction === direction)
      return
    if (layout === 'left')
      engine.initLeft()
    else if (layout === 'both')
      engine.initSide()
    else
      engine.initRight()
  }

  /** 更新树中命中 ID 的标签集合，其他节点和标签顺序保持不变。 */
  function updateNodeTags(node: AiMindMapNode, selected: Set<string>, tagKey: string, checked: boolean): AiMindMapNode {
    const tags = node.tags ?? []
    return {
      ...node,
      tags: selected.has(node.id)
        ? checked
          ? [
            ...new Set([...tags, tagKey]),
          ]
          : tags.filter(key => key !== tagKey)
        : tags,
      children: node.children.map(child => updateNodeTags(child, selected, tagKey, checked)),
    }
  }

  /** 对整棵分支清理失效引用，保留仍然有效的标签和顺序。 */
  function filterNodeTags(node: AiMindMapNode, keep: (key: string) => boolean): AiMindMapNode {
    return {
      ...node,
      tags: (node.tags ?? []).filter(keep),
      children: node.children.map(child => filterNodeTags(child, keep)),
    }
  }

  /** 统计删除定义时受影响的节点数量，供确认提示说明范围。 */
  function countTagReferences(root: AiMindMapNode, tagKey: string): number {
    let count = 0
    const stack = [root]
    while (stack.length) {
      const node = stack.pop()!
      if (node.tags?.includes(tagKey))
        count += 1
      stack.push(...node.children)
    }
    return count
  }

  /** 读取单个 JSON 文件后交由宿主的共享领域校验器作最终判定。 */
  async function handleImportInput(event: Event): Promise<void> {
    const input = event.currentTarget
    if (!(input instanceof HTMLInputElement))
      return
    const file = input.files?.[0]
    input.value = ''
    if (!file || !onimportjson)
      return
    try {
      await onimportjson(await file.text())
    }
    catch (error) {
      onerror?.(error instanceof Error
        ? error
        : new Error(String(error)))
    }
  }

  function findNode(root: AiMindMapNode, targetId: string): AiMindMapNode | undefined {
    const stack = [root]
    while (stack.length > 0) {
      const node = stack.pop()!
      if (node.id === targetId)
        return node
      stack.push(...node.children)
    }
    return undefined
  }

  function countMindElixirNodes(root: { children?: Array<{ children?: unknown[] }> }): number {
    let count = 0
    const stack = [root]
    while (stack.length > 0) {
      const node = stack.pop()!
      count += 1
      stack.push(...(node.children ?? []) as typeof stack)
    }
    return count
  }

  /** 切换文档或撤回编辑权限时，废弃旧菜单、未提交的标签输入和剪贴板。 */
  function resetEditingContext(): void {
    // 引擎的 disableEdit 只禁止新编辑，已打开的输入框仍会在失焦时写回节点。
    canvas?.querySelector<HTMLElement>('#input-box')?.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape',
      cancelable: true,
    }))
    branchClipboard = null
    contextNodeId = ''
    tagMenu = null
    closeTagManager()
    canvas?.querySelector<HTMLElement>('.context-menu')?.setAttribute('hidden', '')
  }

  $effect(() => {
    if (editable) {
      engine?.enableEdit()
    }
    else {
      engine?.disableEdit()
      resetEditingContext()
    }
  })

  /**
   * 把当前 data / artifactKey 快照同步进引擎。
   *
   * init 完成后的补刷与后续宿主数据变化共用同一路径：init 是异步的，
   * 窗口期内到达的更新会被 effect 丢弃，必须在引擎就绪后按同一规则补上，
   * 否则画布停留在旧快照，而基线已记录新数据，更新永远不会落地。
   */
  function syncEngineWithData(): void {
    const nextSnapshot = JSON.stringify(data)
    if (!engine || !artifactKey)
      return
    const artifactChanged = artifactKey !== lastArtifactKey
    if (nextSnapshot === lastDataSnapshot && !artifactChanged)
      return
    // 宿主回写已保存的草稿时保留本地历史和当前画布选择。
    if (!artifactChanged && nextSnapshot === lastEmittedSnapshot) {
      lastDataSnapshot = nextSnapshot
      return
    }
    suppressChange = true
    try {
      protocolData = JSON.parse(nextSnapshot) as AiMindMapData
      resetEditingContext()
      if (selectedNodeIds.length) {
        selectedNodeIds = []
        onselectionchange?.(null)
      }
      engine.diffRefresh(toMindElixirData(protocolData))
      syncEngineDirection(data.layout)
      layoutSelection = data.layout
      undoStack = []
      redoStack = []
      canUndo = false
      canRedo = false
      if (artifactChanged) {
        // 换图视同全新视口：恢复自动适应，并在稳定尺寸上重新收敛首帧。
        viewportAutoFit = true
        scheduleViewportFit?.()
      }
      lastArtifactKey = artifactKey
      lastDataSnapshot = nextSnapshot
      lastEmittedSnapshot = nextSnapshot
    }
    finally {
      suppressChange = false
    }
  }

  $effect(() => {
    syncEngineWithData()
  })
</script>

<section {...dataAttributes} class={[
  `mind-editor ${className}`,
  { dark: themeDark },
]} aria-label={title}>
  <header class='mind-topbar'>
    <div class='mind-heading'>
      <h2 title={title}>{title}</h2>
    </div>
    {#if editable || onexport || onrewrite || onclose}
      <nav class='mind-actions' aria-label={title}>
        <div class='mind-actions-scroll'>
          {#if editable}
            <button type='button' class='mind-icon-button' title={`${uiM('markdown_undo')} (Ctrl/Cmd+Z)`} aria-label={uiM('markdown_undo')} disabled={!canUndo} onclick={undo}>
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M10.2 6.05a7.25 7.25 0 1 1-4.82 6.83.75.75 0 0 1 1.5 0 5.75 5.75 0 1 0 3.82-5.42V10a.75.75 0 1 1-1.5 0V4a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 0 1.5H10.2v1.3Z'></path></svg>
            </button>
            <button type='button' class='mind-icon-button' title={`${uiM('markdown_redo')} (Ctrl/Cmd+Shift+Z)`} aria-label={uiM('markdown_redo')} disabled={!canRedo} onclick={redo}>
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M13.8 6.05V4.75h-5.75a.75.75 0 0 1 0-1.5h6A.75.75 0 0 1 14.8 4v6a.75.75 0 1 1-1.5 0V7.46a5.75 5.75 0 1 0 3.82 5.42.75.75 0 0 1 1.5 0 7.25 7.25 0 1 1-4.82-6.83Z'></path></svg>
            </button>
            {#if onimportjson}
              <button type='button' title={uiM('mind_import_json')} aria-label={uiM('mind_import_json')} onclick={() => importInput?.click()}>{uiM('mind_import_json')}</button>
              <input bind:this={importInput} class='mind-import-input' type='file' accept='application/json,.json' aria-label={uiM('mind_import_json')} onchange={handleImportInput} />
            {/if}
          {/if}
          {#if onrewrite}
            <button type='button' title={selectedNodeIds.length
              ? uiM('mind_rewrite_selection')
              : uiM('mind_rewrite_selection_disabled')} aria-label={uiM('mind_rewrite_selection')} disabled={selectedNodeIds.length === 0 || !editable} onclick={() => requestRewrite()}>{uiM('mind_rewrite_selection')}</button>
          {/if}
          {#if editable}
            <button type='button' title={uiM('mind_manage_tags')} aria-label={uiM('mind_manage_tags')} disabled={!engine} onclick={() => tagManagerOpen = true}>{uiM('mind_manage_tags')}</button>
            <select aria-label={uiM('mind_layout')} title={uiM('mind_layout')} value={layoutSelection} disabled={!engine} onchange={handleLayoutChange}>
              <option value='right'>{uiM('mind_layout_right')}</option>
              <option value='left'>{uiM('mind_layout_left')}</option>
              <option value='both'>{uiM('mind_layout_both')}</option>
            </select>
          {/if}
          <button type='button' title={uiM('mind_fit')} aria-label={uiM('mind_fit')} disabled={!engine} onclick={fitToView}>{uiM('mind_fit')}</button>
          {#if saveState}
            <output class='mind-save-state' aria-live='polite'>{saveState}</output>
          {/if}
        </div>
        {#if onexport || onclose}
          <div class='mind-actions-tail'>
            {#if onexport}
              <AiDocumentDownloadMenu
                actions={[
                  {
                    id: 'json',
                    label: uiM('mind_export_json'),
                  },
                  {
                    id: 'csv',
                    label: uiM('mind_export_csv'),
                  },
                  {
                    id: 'xlsx',
                    label: uiM('mind_export_xlsx'),
                  },
                  {
                    id: 'xmind',
                    label: uiM('mind_export_xmind'),
                  },
                ]}
                ondownload={handleDownloadAction}
                triggerTitle={uiM('mind_download_title')}
                triggerClass='mind-toolbar-button mind-download-trigger'
                menuClass='mind-download-menu'
              />
            {/if}
            {#if onclose}
              <button type='button' class='mind-toolbar-button mind-close-button' data-viewer-close title={uiM('markdown_close')} aria-label={uiM('markdown_close')} onclick={() => void handleClose()}>
                <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6 6l12 12 M18 6L6 18'></path></svg>
              </button>
            {/if}
          </div>
        {/if}
      </nav>
    {/if}
  </header>
  {#if loadError}
    <div class='mind-error' role='alert'>{uiM('mind_load_error')}</div>
  {:else}
    <div class='mind-canvas-host'>
      <div bind:this={canvas} class='mind-canvas' aria-label={title || uiM('mind_default_title')}></div>
      {#if !engine}
        <div class='mind-loading' role='status'>{uiM('mind_loading')}</div>
      {/if}
    </div>
  {/if}
  {#if selectedNodeIds.length > 0 && protocolData.tags?.length}
    <aside class='mind-tag-strip' aria-label={uiM('mind_selected_tag')}>
      <span>{uiM('mind_selected_tag')} ({selectedNodeIds.length})</span>
      {#each protocolData.tags as tag (tag.key)}
        {const assigned = $derived(selectedNodeIds.every(id => Boolean(findNode(protocolData.root, id)?.tags?.includes(tag.key))))}
        <label class='mind-tag-choice' style={`--tag-color:${tag.color}`}>
          <input type='checkbox' checked={assigned} disabled={!editable} onchange={event => toggleNodeTag(tag.key, event.currentTarget.checked)} />
          <span>{tag.value}</span>
        </label>
      {/each}
    </aside>
  {/if}
  {#if editable && tagMenu}
    <div class='mind-map-tag-menu' style={`left:${Math.min(tagMenu.x, window.innerWidth - 240)}px;top:${Math.min(tagMenu.y, window.innerHeight - 220)}px`} role='menu' aria-label={uiM('mind_selected_tag')}>
      {#each protocolData.tags ?? [] as tag (tag.key)}
        <label class='mind-map-tag-menu-item' style={`--tag-color:${tag.color}`}>
          <input type='checkbox' checked={Boolean(findNode(protocolData.root, tagMenu.nodeId)?.tags?.includes(tag.key))} onchange={event => handleTagMenuToggle(tag.key, event.currentTarget.checked)} />
          <span>{tag.value}</span>
        </label>
      {/each}
      {#if !protocolData.tags?.length}
        <button type='button' class='mind-map-tag-manage' onclick={openNewTagFromMenu}>{uiM('mind_new_tag')}</button>
      {:else}
        <button type='button' class='mind-map-tag-manage' onclick={openTagManager}>{uiM('mind_manage_tags')}</button>
      {/if}
    </div>
  {/if}
  {#if editable && tagManagerOpen}
    <div class='mind-dialog-backdrop' role='presentation' onclick={event => event.target === event.currentTarget && closeTagManager()}>
      <div class='mind-tag-dialog' role='dialog' aria-modal='true' aria-labelledby='mind-tag-dialog-title' tabindex='-1'>
        <header>
          <h3 id='mind-tag-dialog-title'>{uiM('mind_manage_tags')}</h3>
          <div class='mind-tag-header-actions'>
            <button type='button' class='mind-icon-button' title={uiM('mind_new_tag')} aria-label={uiM('mind_new_tag')} onclick={startCreatingTag}>
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 4.5a.75.75 0 0 1 .75.75v6h6a.75.75 0 0 1 0 1.5h-6v6a.75.75 0 0 1-1.5 0v-6h-6a.75.75 0 0 1 0-1.5h6v-6A.75.75 0 0 1 12 4.5Z'></path></svg>
            </button>
            <button type='button' class='mind-icon-button' title={uiM('markdown_close')} aria-label={uiM('markdown_close')} onclick={closeTagManager}>
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M6.97 5.91a.75.75 0 0 1 1.06 0L12 9.88l3.97-3.97a.75.75 0 1 1 1.06 1.06L13.06 10.94l3.97 3.97a.75.75 0 0 1-1.06 1.06L12 12l-3.97 3.97a.75.75 0 0 1-1.06-1.06l3.97-3.97-3.97-3.97a.75.75 0 0 1 0-1.06Z'></path></svg>
            </button>
          </div>
        </header>
        <div class='mind-tag-list'>
          {#each protocolData.tags ?? [] as tag (tag.key)}
            <div class='mind-tag-row'>
              {#if editingTagKey === tag.key}
                <input class='mind-tag-name-input' aria-label={uiM('mind_tag_name')} value={tag.value} onchange={event => finishTagNameEdit(tag.key, tag.value, event)} onkeydown={cancelTagNameEdit} />
                <input type='color' title={tag.color} aria-label={`${uiM('mind_tag_color')}: ${tag.value}`} value={tag.color} onchange={event => updateTag(tag.key, {
                  color: event.currentTarget.value.toUpperCase(),
                })} />
              {:else}
                <span class='mind-tag-preview' style={`--tag-color:${tag.color}`}>{tag.value}</span>
                <button type='button' class='mind-icon-button' title={uiM('mind_tag_edit')} aria-label={`${uiM('mind_tag_edit')}: ${tag.value}`} onclick={() => editingTagKey = tag.key}>
                  <svg viewBox='0 0 24 24' aria-hidden='true'><path d='m16.86 3.49 3.65 3.65a1.5 1.5 0 0 1 0 2.12L9.2 20.58l-5.7 1.13 1.13-5.7L15.8 4.84a1.5 1.5 0 0 1 1.06-1.35Zm-1.95 4.07-8.9 8.9-.62 3.1 3.1-.62 8.9-8.9-2.48-2.48Z'></path></svg>
                </button>
              {/if}
              {#if pendingDeleteTagKey === tag.key}
                <button type='button' class='mind-icon-button mind-confirm-delete-button' title={uiM('mind_delete_tag_confirm')} aria-label={`${uiM('mind_delete_tag_confirm')}: ${tag.value}`} onclick={() => deleteTag(tag.key)}>
                  <svg viewBox='0 0 24 24' aria-hidden='true'><path d='m9.55 17.2-4.1-4.1a.75.75 0 1 1 1.06-1.06l3.04 3.04 7.94-7.94a.75.75 0 0 1 1.06 1.06l-9 9a.75.75 0 0 1-1.06 0Z'></path></svg>
                </button>
                <button type='button' class='mind-icon-button' title={uiM('markdown_close')} aria-label={uiM('markdown_close')} onclick={() => pendingDeleteTagKey = ''}>
                  <svg viewBox='0 0 24 24' aria-hidden='true'><path d='m6.97 5.91 5.03 5.03 5.03-5.03a.75.75 0 1 1 1.06 1.06l-5.03 5.03 5.03 5.03a.75.75 0 0 1-1.06 1.06L12 13.06l-5.03 5.03a.75.75 0 0 1-1.06-1.06l5.03-5.03-5.03-5.03a.75.75 0 0 1 1.06-1.06Z'></path></svg>
                </button>
              {:else}
                <button type='button' class='mind-icon-button mind-delete-tag-button' title={`${uiM('mind_delete_tag')} (${countTagReferences(protocolData.root, tag.key)})`} aria-label={`${uiM('mind_delete_tag')}: ${tag.value}`} onclick={() => requestDeleteTag(tag.key)}>
                  <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M9 3.75A1.75 1.75 0 0 1 10.75 2h2.5A1.75 1.75 0 0 1 15 3.75V5h4a.75.75 0 0 1 0 1.5h-.78l-.8 12.02A2.5 2.5 0 0 1 14.93 20.9H9.07a2.5 2.5 0 0 1-2.49-2.38L5.78 6.5H5a.75.75 0 0 1 0-1.5h4V3.75Zm1.5 1.25h3V3.75a.25.25 0 0 0-.25-.25h-2.5a.25.25 0 0 0-.25.25V5Zm-3.22 1.5.8 11.92a1 1 0 0 0 1 .95h5.86a1 1 0 0 0 1-.95l.8-11.92H7.28Z'></path></svg>
                </button>
              {/if}
            </div>
          {/each}
        </div>
        {#if creatingTag}
          <form onsubmit={submitNewTag}>
            <input bind:value={newTagName} aria-label={uiM('mind_tag_name')} placeholder={uiM('mind_tag_name')} />
            <input type='color' bind:value={newTagColor} aria-label={uiM('mind_tag_color')} />
            <button type='submit' class='mind-icon-button' title={uiM('mind_new_tag')} aria-label={uiM('mind_new_tag')}>
              <svg viewBox='0 0 24 24' aria-hidden='true'><path d='M5 12.75a.75.75 0 0 1 0-1.5h11.69l-4.22-4.22a.75.75 0 0 1 1.06-1.06l5.5 5.5a.75.75 0 0 1 0 1.06l-5.5 5.5a.75.75 0 1 1-1.06-1.06l4.22-4.22H5Z'></path></svg>
            </button>
          </form>
        {/if}
        {#if tagError}<p class='mind-tag-error' role='alert'>{tagError}</p>{/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .mind-editor { display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 20rem; overflow: hidden; }
  /* 头部沿用详情窗口统一规格（--chat-viewer-* 由 ChatWorkspaceViewerShell 提供）。 */
  .mind-topbar { container-type: inline-size; display: flex; min-height: var(--chat-viewer-header-height, 3.5rem); align-items: center; justify-content: space-between; gap: .75rem; border-bottom: 1px solid var(--color-base-300, #d1d5db); padding: 0 var(--chat-viewer-header-padding-inline, 1rem); }
  .mind-heading { min-width: 0; flex: 0 1 auto; }
  .mind-heading h2 { overflow: hidden; margin: 0; color: color-mix(in oklab, var(--color-base-content, #111827) 88%, transparent); font-size: var(--chat-viewer-title-size, .875rem); font-weight: 600; line-height: 1.35; text-overflow: ellipsis; white-space: nowrap; }
  .mind-canvas-host { position: relative; display: flex; flex: 1; min-height: 0; }
  .mind-canvas { width: 100%; min-height: 0; flex: 1; }
  .mind-loading { position: absolute; inset: 0; display: grid; place-items: center; color: var(--color-base-content, #111827); font-size: .85rem; }
  .mind-canvas :global(.me-tpc) { display: inline-flex; align-items: center; gap: .35rem; }
  .mind-canvas :global(.me-tpc > .tags) { order: -1; display: inline-flex; align-items: center; gap: .2rem; margin: 0; }
  .mind-canvas :global(.mind-map-tag) { position: relative; z-index: 2; display: inline-flex; max-width: 7em; min-width: 1.35rem; min-height: 1.35rem; align-items: center; justify-content: center; overflow: hidden; border-radius: 999px; padding: .1rem .38rem; color: white; font-size: .68rem; font-weight: 700; line-height: 1; text-overflow: ellipsis; white-space: nowrap; vertical-align: middle; pointer-events: auto; cursor: pointer; }
  .mind-canvas :global(#input-box) { cursor: text; touch-action: auto; user-select: text; -webkit-user-select: text; }
  .mind-canvas :global(.map-container) { cursor: grab; }
  .mind-canvas :global(.map-container.mind-map-panning) { cursor: grabbing; }
  .mind-canvas :global(.map-container .me-tpc) { cursor: pointer; }
  .mind-actions { display: flex; min-width: 0; align-items: center; justify-content: flex-end; gap: .25rem; }
  /* 窄容器（embed 面板、右侧查看器）里工具按钮不能换行：主区横向滚动，尾部导出/关闭固定在右侧。 */
  .mind-actions-scroll { display: flex; min-width: 0; flex: 1 1 auto; align-items: center; gap: .25rem; overflow-x: auto; scrollbar-width: none; }
  .mind-actions-scroll::-webkit-scrollbar { display: none; }
  .mind-actions-tail { position: sticky; right: 0; display: flex; flex: 0 0 auto; align-items: center; gap: .25rem; background: color-mix(in oklab, var(--color-base-100, #fff) 92%, transparent); }
  .mind-actions :global(.mind-toolbar-button), .mind-actions button { border: 0; border-radius: var(--chat-viewer-icon-radius, .6rem); padding: .25rem .5rem; background: transparent; color: color-mix(in oklab, var(--color-base-content, #111827) 82%, transparent); font-size: var(--chat-viewer-subtitle-size, .6875rem); font-weight: 600; }
  /* 布局下拉是表单控件而非图标按钮：保留细边框，避免失去可操作性提示。 */
  .mind-actions select { border: 1px solid color-mix(in oklab, var(--color-base-content, #111827) 14%, transparent); border-radius: var(--chat-viewer-icon-radius, .6rem); padding: .25rem .5rem; background: var(--color-base-100, #fff); color: color-mix(in oklab, var(--color-base-content, #111827) 78%, transparent); font-size: var(--chat-viewer-subtitle-size, .6875rem); font-weight: 600; }
  /* 窄容器里按钮不能被压扁导致文字换行：按钮固定尺寸，超出部分由主区横向滚动承接。 */
  .mind-actions button, .mind-actions select { flex: 0 0 auto; cursor: pointer; white-space: nowrap; }
  .mind-actions button:disabled, .mind-actions select:disabled { cursor: not-allowed; opacity: .45; }
  .mind-actions button:hover:not(:disabled), .mind-actions select:hover:not(:disabled) { background: color-mix(in oklab, var(--color-base-200, #f3f4f6) 80%, transparent); color: var(--color-base-content, #111827); }
  /* 图标按钮与文字按钮统一为 2rem 高，避免 24px / 25px 混排造成头部参差。 */
  .mind-actions .mind-icon-button { display: grid; width: var(--chat-viewer-icon-size, 2rem); height: var(--chat-viewer-icon-size, 2rem); flex: 0 0 auto; place-items: center; padding: 0; }
  .mind-actions button, .mind-actions select { min-height: var(--chat-viewer-icon-size, 2rem); }
  .mind-actions :global(.mind-toolbar-button) { display: grid; width: var(--chat-viewer-icon-size, 2rem); height: var(--chat-viewer-icon-size, 2rem); flex: 0 0 auto; place-items: center; padding: .35rem; cursor: pointer; }
  .mind-actions :global(.mind-download-trigger) { width: var(--chat-viewer-icon-size, 2rem); height: var(--chat-viewer-icon-size, 2rem); min-height: var(--chat-viewer-icon-size, 2rem); border-radius: var(--chat-viewer-icon-radius, .6rem); padding: 0; }
  .mind-actions :global(.mind-toolbar-button svg) { width: 1rem; height: 1rem; fill: currentColor; }
  .mind-actions :global(.mind-download-menu) { top: calc(100% + .8rem); right: 0; }
  .mind-close-button { color: color-mix(in oklab, var(--color-base-content, #111827) 82%, transparent); }
  /* 关闭图标与共享头部一致：1.75 描边的 X，而不是实心字形。 */
  .mind-close-button svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
  .mind-save-state { align-self: center; padding-inline: .25rem; color: color-mix(in oklab, var(--color-base-content, #111827) 82%, transparent); font-size: var(--chat-viewer-subtitle-size, .6875rem); }
  .mind-icon-button svg { width: 1rem; height: 1rem; fill: currentColor; }
  .mind-import-input { display: none; }
  .mind-error { padding: 1rem; color: var(--color-error, #b42318); }
  .mind-tag-strip { display: flex; min-height: 2.5rem; align-items: center; flex-wrap: wrap; gap: .45rem; border-top: 1px solid var(--color-base-300, #d1d5db); padding: .4rem .75rem; font-size: .75rem; }
  .mind-tag-choice { display: inline-flex; align-items: center; gap: .25rem; border-radius: 4px; background: color-mix(in srgb, var(--tag-color) 16%, white); color: var(--tag-color); padding: .2rem .4rem; }
  .mind-map-tag-menu { position: fixed; z-index: 900; display: grid; min-width: 12rem; gap: .25rem; border: 1px solid var(--color-base-300, #d1d5db); border-radius: 6px; background: var(--color-base-100, white); padding: .45rem; box-shadow: 0 8px 24px rgb(0 0 0 / 18%); }
  .mind-map-tag-menu-item { display: flex; align-items: center; gap: .5rem; border-radius: 4px; padding: .35rem .45rem; color: var(--tag-color); cursor: pointer; }
  .mind-map-tag-menu-item:hover { background: color-mix(in srgb, var(--tag-color) 12%, white); }
  .mind-map-tag-manage { border: 0; border-top: 1px solid var(--color-base-300, #d1d5db); margin-top: .15rem; padding: .45rem; background: transparent; color: inherit; text-align: left; cursor: pointer; }
  .mind-dialog-backdrop { position: fixed; z-index: 1000; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 35%); padding: 1rem; }
  .mind-tag-dialog { width: min(32rem, 100%); max-height: min(80vh, 40rem); overflow: auto; border: 1px solid var(--color-base-300, #d1d5db); border-radius: 6px; background: var(--color-base-100, white); color: var(--color-base-content, #111827); padding: 1rem; box-shadow: 0 12px 36px rgb(0 0 0 / 22%); }
  .mind-tag-dialog header, .mind-tag-row, .mind-tag-dialog form { display: flex; align-items: center; gap: .5rem; }
  .mind-tag-dialog header { justify-content: space-between; margin-bottom: .75rem; }
  .mind-tag-header-actions { display: flex; align-items: center; gap: .25rem; }
  .mind-tag-dialog h3 { margin: 0; font-size: 1rem; }
  .mind-tag-list { display: grid; gap: .4rem; margin-bottom: .25rem; }
  .mind-tag-row { min-height: 2.5rem; }
  .mind-tag-preview { min-width: 0; flex: 1; overflow: hidden; border-radius: 4px; padding: .35rem .55rem; background: var(--tag-color); color: white; font-size: .85rem; text-overflow: ellipsis; white-space: nowrap; }
  .mind-tag-error { margin: .5rem 0 0; color: var(--color-error, #b42318); font-size: .8rem; }
  .mind-tag-row .mind-tag-name-input, .mind-tag-dialog form input:first-child { min-width: 0; flex: 1; }
  .mind-tag-dialog input:not([type='color']) { min-height: 2rem; border: 1px solid var(--color-base-300, #d1d5db); border-radius: 4px; padding: .3rem .45rem; background: var(--color-base-100, white); color: inherit; }
  .mind-tag-dialog input[type='color'] { width: 2.5rem; height: 2rem; padding: .1rem; }
  .mind-tag-dialog button, .mind-map-tag-menu button, .mind-map-tag-menu input, .mind-tag-dialog input { cursor: pointer; }
  .mind-tag-dialog .mind-tag-name-input, .mind-tag-dialog form input:first-child { cursor: text; }
  .mind-tag-dialog .mind-icon-button { display: grid; width: 2rem; height: 2rem; flex: 0 0 2rem; place-items: center; border: 1px solid var(--color-base-300, #d1d5db); border-radius: 4px; background: var(--color-base-100, white); color: inherit; }
  .mind-tag-dialog .mind-icon-button svg { width: 1rem; height: 1rem; fill: currentColor; }
  .mind-tag-dialog .mind-delete-tag-button { color: var(--color-error, #b42318); }
  .mind-tag-dialog .mind-confirm-delete-button { color: var(--color-success, #039855); }
  .mind-tag-dialog .mind-icon-button:hover { background: var(--color-base-200, #f3f4f6); }
  .mind-map-tag-menu button, .mind-map-tag-menu label { cursor: pointer; }
  .dark { color-scheme: dark; }
  /* 容器过窄（embed 面板/右侧查看器）时隐藏内嵌标题，把空间让给工具按钮；外层查看器标题仍然可见。 */
  @container (max-width: 36rem) {
    .mind-heading { display: none; }
  }
  @media (max-width: 48rem) {
    .mind-topbar { align-items: flex-start; flex-direction: column; padding-block: .45rem; }
    .mind-actions { width: 100%; justify-content: flex-start; }
    /* 单行工具条：主区滚动，导出/关闭固定，避免按钮换行挤压脑图画布。 */
    .mind-actions-scroll { flex: 1 1 auto; }
  }
</style>
