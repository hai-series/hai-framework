// @vitest-environment jsdom

import type { AiMindMapData, AiMindMapEditorProps } from '../src/lib/components/scenes/ai/mind/mind-types.js'
import { mount, tick, unmount } from 'svelte'
import { fromStore, writable } from 'svelte/store'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AiMindMapEditor from '../src/lib/components/scenes/ai/mind/AiMindMapEditor.svelte'

/** 模拟引擎实例的可断言记录，覆盖挂载与竞态用例触达的引擎接口面。 */
interface MindEngineMockRecord {
  /** 引擎只在初始化时注册一次的右键菜单。 */
  menuItems: string[]
  /** init 收到的脑图快照，用于断言初始化渲染的是哪一份数据。 */
  initCalls: unknown[]
  /** diffRefresh 收到的引擎快照，用于断言补刷的数据内容。 */
  diffRefreshCalls: Array<Record<string, unknown>>
  /** scaleFit 调用次数，用于断言视口自动适应节奏。 */
  scaleFitCalls: number
  /** 供用例模拟用户平移，触发引擎 move 事件。 */
  move: () => void
  /** 模拟引擎对多选只派发增量事件。 */
  select: (...ids: string[]) => void
  /** 从当前画布发出分支编辑快捷键。 */
  shortcut: (key: string) => void
  /** 模拟引擎原位输入及 blur 提交，验证组件到宿主的保存链路。 */
  beginEdit: (text: string) => HTMLElement
}

/** 模拟引擎与 init 门闸的共享控制区，供用例驱动“init 尚未完成”的竞态窗口。 */
const mindControls = vi.hoisted(() => {
  const instances: MindEngineMockRecord[] = []
  const initGates: Array<{ resolve: (error?: Error) => void }> = []

  /** 构造一个可手控 resolve 的 init 门闸，模拟 MindElixir 异步初始化窗口。 */
  function createInitGate(): { resolve: (error?: Error) => void, promise: Promise<Error | undefined> } {
    let settle: (error?: Error) => void = () => {}
    const promise = new Promise<Error | undefined>((resolve) => {
      settle = (error?: Error) => resolve(error)
    })
    const gate = { resolve: settle, promise }
    initGates.push(gate)
    return gate
  }

  return { instances, initGates, createInitGate }
})

vi.mock('mind-elixir', () => {
  class MockMindElixir {
    static RIGHT = 1
    static THEME = 'light'
    static DARK_THEME = 'dark'

    el: HTMLElement
    direction: number
    nodeData: unknown
    currentNodes: Array<{ nodeObj: { id: string, topic: string } }> = []
    container: HTMLElement
    historyStack = {
      canUndo: false,
      canRedo: false,
      subscribe: () => () => {},
    }

    bus = {
      listeners: new Map<string, Set<(payload: unknown) => void>>(),
      addListener(name: string, listener: (payload: unknown) => void) {
        const set = this.listeners.get(name) ?? new Set()
        set.add(listener)
        this.listeners.set(name, set)
      },
      fire(name: string, payload?: unknown) {
        for (const listener of this.listeners.get(name) ?? []) {
          listener(payload)
        }
      },
    }

    initCalls: unknown[] = []
    diffRefreshCalls: Array<Record<string, unknown>> = []
    scaleFitCalls = 0

    menuItems: string[]

    constructor(options: { el: HTMLElement, direction?: number, contextMenu: { extend: Array<{ name: string }> } }) {
      this.menuItems = options.contextMenu.extend.map(item => item.name)
      this.el = options.el
      this.direction = options.direction ?? 1
      this.container = document.createElement('div')
      this.container.className = 'map-container'
      // jsdom 不实现指针捕获；保留画布平移的事件路径供外部点击用例覆盖。
      this.container.setPointerCapture = vi.fn()
      this.container.hasPointerCapture = () => false
      this.el.appendChild(this.container)
      mindControls.instances.push(this)
    }

    /** init 挂在门闸上，用例放行前引擎不会就绪，用于复现初始化窗口内的 data 更新。 */
    async init(data: { nodeData: unknown }): Promise<Error | undefined> {
      this.initCalls.push(data)
      this.nodeData = data.nodeData
      return mindControls.createInitGate().promise
    }

    /** 按真实引擎的契约，在失焦时提交文字并发出 finishEdit。 */
    beginEdit(text: string): HTMLElement {
      const input = document.createElement('div')
      input.id = 'input-box'
      input.contentEditable = 'true'
      input.tabIndex = 0
      input.textContent = text
      this.container.appendChild(input)
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          input.textContent = (this.nodeData as { topic: string }).topic
          input.blur()
        }
      })
      input.addEventListener('blur', () => {
        const node = this.nodeData as { topic: string }
        const previous = node.topic
        node.topic = input.textContent?.trim() || previous
        input.remove()
        if (node.topic !== previous)
          this.bus.fire('operation', { name: 'finishEdit' })
      }, { once: true })
      input.focus()
      return input
    }

    getData(): unknown {
      return { nodeData: this.nodeData }
    }

    diffRefresh(data: Record<string, unknown>): boolean {
      this.diffRefreshCalls.push(data)
      this.nodeData = data.nodeData
      this.select()
      return true
    }

    scaleFit(): void {
      this.scaleFitCalls += 1
      this.bus.fire('scale', 1)
    }

    changeTheme(): void {}
    clearHistory(): void {}
    destroy(): void {}
    disableEdit(): void {}
    enableEdit(): void {}
    findEle(): undefined { return undefined }
    getObjById(): undefined { return undefined }
    initLeft(): void { this.direction = 0 }
    initRight(): void { this.direction = 1 }
    initSide(): void { this.direction = 2 }
    move(): void { this.bus.fire('move', { dx: 0, dy: 0 }) }
    selectNode(): void {}
    select(...ids: string[]): void {
      const previous = this.currentNodes
      this.currentNodes = ids.map(id => ({
        nodeObj: { id, topic: id },
      }))
      const added = this.currentNodes.filter(node => !previous.some(old => old.nodeObj.id === node.nodeObj.id))
      if (added.length)
        this.bus.fire('selectNodes', added.map(node => node.nodeObj))
      else
        this.bus.fire('unselectNodes', previous.filter(node => !ids.includes(node.nodeObj.id)).map(node => node.nodeObj))
    }

    shortcut(key: string): void {
      this.container.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true }))
    }

    clearSelection(): void { this.select() }
    selectNodes(): void {}
  }

  return { default: MockMindElixir }
})

/** 构造最小合法 mind/v1 数据，根节点文本用于区分不同快照。 */
function createMindMap(rootText: string): AiMindMapData {
  return {
    kind: 'mind/v1',
    layout: 'right',
    tags: [],
    root: {
      id: 'root',
      text: rootText,
      tags: [],
      children: [],
    },
  }
}

/** 画布在 jsdom 中没有布局尺寸，显式补齐非零尺寸供视口适应逻辑使用。 */
function stubCanvasSize(target: HTMLElement): void {
  const canvas = target.querySelector<HTMLElement>('.mind-canvas')
  if (!canvas)
    return
  Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 800 })
  Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 600 })
}

/** ResizeObserver 在 jsdom 中不存在，用捕获回调的桩模拟容器尺寸变化。 */
interface ResizeObserverStub {
  callback: () => void
}
const resizeObserverStubs: ResizeObserverStub[] = []

describe('aiMindMapEditor init race and viewport fit', () => {
  beforeEach(() => {
    mindControls.instances.length = 0
    mindControls.initGates.length = 0
    resizeObserverStubs.length = 0
    vi.stubGlobal('ResizeObserver', class {
      callback: () => void

      constructor(callback: () => void) {
        this.callback = callback
        resizeObserverStubs.push(this)
      }

      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it.each([
    'canvas',
    'chat',
    'other-node',
    'toolbar',
  ] as const)('点击 %s 退出节点编辑并将最新文字交给宿主保存', async (area) => {
    const target = document.createElement('div')
    const chat = document.createElement('div')
    document.body.append(target, chat)
    // 聊天区域阻止冒泡时，编辑器仍需在捕获阶段提交。
    chat.addEventListener('pointerdown', event => event.stopPropagation())
    const onchange = vi.fn()
    const component = mount(AiMindMapEditor, {
      target,
      props: {
        data: createMindMap('原始文字'),
        artifactKey: 'outside-click',
        onchange,
      },
    })
    try {
      await vi.waitFor(() => expect(mindControls.initGates).toHaveLength(1))
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => expect(target.querySelector('.mind-loading')).toBeNull())
      const input = mindControls.instances[0]!.beginEdit('修改后的文字')
      const outside = area === 'chat'
        ? chat
        : area === 'toolbar'
          ? target.querySelector('button')!
          : target.querySelector('.map-container')!
      if (area === 'other-node') {
        const node = document.createElement('div')
        node.className = 'me-tpc'
        outside.appendChild(node)
        node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      }
      else {
        outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      }
      expect(input.isConnected).toBe(false)
      expect(onchange).toHaveBeenCalledTimes(1)
      expect(onchange.mock.calls[0]![0]).toMatchObject({
        data: {
          root: { text: '修改后的文字' },
        },
        reason: 'finishEdit',
      })
    }
    finally {
      await unmount(component)
    }
  })

  it('批量标签读取完整选区，复制后删除标签再粘贴会清除子树中的失效引用', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const data = createMindMap('计划')
    data.tags = [
      { key: 'old', value: '旧', color: '#123456' },
      { key: 'keep', value: '保留', color: '#123456' },
    ]
    data.root.children = [
      {
        id: 'a',
        text: '设计',
        tags: ['old'],
        children: [
          {
            id: 'child',
            text: '细节',
            tags: ['old', 'keep'],
            children: [],
          },
        ],
      },
      { id: 'b', text: '发布', children: [] },
    ]
    const onchange = vi.fn()
    const onselectionchange = vi.fn()
    const component = mount(AiMindMapEditor, {
      target,
      props: {
        data,
        artifactKey: 'tags',
        onchange,
        onselectionchange,
      },
    })
    try {
      await vi.waitFor(() => expect(mindControls.initGates).toHaveLength(1))
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => expect(target.querySelector('.mind-loading')).toBeNull())
      const engine = mindControls.instances[0]!
      engine.select('a')
      engine.select('a', 'b')
      expect(onselectionchange.mock.lastCall?.[0].nodeIds).toEqual(['a', 'b'])
      engine.select('a')
      expect(onselectionchange.mock.lastCall?.[0].nodeIds).toEqual(['a'])
      engine.select('a', 'b')
      await tick()
      target.querySelectorAll<HTMLInputElement>('.mind-tag-strip input')[1]!.click()
      expect(onchange.mock.lastCall?.[0].data.root.children).toMatchObject([
        {
          tags: ['old', 'keep'],
        },
        {
          tags: ['keep'],
        },
      ])

      engine.select('a')
      engine.shortcut('c')
      target.querySelector<HTMLButtonElement>('button[aria-label="管理标签"]')!.click()
      await tick()
      target.querySelector<HTMLButtonElement>('.mind-delete-tag-button')!.click()
      await tick()
      target.querySelector<HTMLButtonElement>('.mind-confirm-delete-button')!.click()
      await tick()
      target.querySelector<HTMLElement>('.mind-dialog-backdrop')!.click()
      await tick()
      engine.select('b')
      engine.shortcut('v')
      const pasted = onchange.mock.lastCall?.[0].data.root.children[1].children[0]
      expect(pasted).toMatchObject({
        text: '设计',
        tags: ['keep'],
        children: [
          {
            tags: ['keep'],
          },
        ],
      })
      expect(pasted.id).not.toBe('a')
    }
    finally {
      await unmount(component)
    }
  })

  it('换图后废弃旧选区和剪贴板，切到只读时关闭标签编辑，不操作宿主菜单', async () => {
    const target = document.createElement('div')
    const hostMenu = document.createElement('div')
    hostMenu.className = 'context-menu'
    document.body.append(target, hostMenu)
    const artifact = fromStore(writable('first'))
    const editable = fromStore(writable(false))
    const data = createMindMap('计划')
    data.root.children = [
      { id: 'a', text: '设计', children: [] },
    ]
    const onchange = vi.fn()
    const onselectionchange = vi.fn()
    const component = mount(AiMindMapEditor, {
      target,
      props: {
        data,
        get artifactKey() { return artifact.current },
        get editable() { return editable.current },
        onchange,
        onselectionchange,
      },
    })
    try {
      await vi.waitFor(() => expect(mindControls.initGates).toHaveLength(1))
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => expect(target.querySelector('.mind-loading')).toBeNull())
      const engine = mindControls.instances[0]!
      editable.current = true
      await tick()
      expect(engine.menuItems).toContain('添加标签')
      const canvas = target.querySelector<HTMLElement>('.map-container')!
      engine.select('a')
      canvas.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      canvas.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10 }))
      canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 10 }))
      expect(onselectionchange.mock.lastCall?.[0].nodeIds).toEqual(['a'])
      canvas.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      canvas.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
      expect(onselectionchange).toHaveBeenLastCalledWith(null)
      engine.select('a')
      engine.shortcut('c')
      artifact.current = 'second'
      await tick()
      expect(onselectionchange).toHaveBeenLastCalledWith(null)
      engine.shortcut('d')
      engine.select('root')
      engine.shortcut('v')
      expect(onchange).not.toHaveBeenCalled()
      target.querySelector<HTMLButtonElement>('button[aria-label="管理标签"]')!.click()
      await tick()
      expect(target.querySelector('[role="dialog"]')).not.toBeNull()
      const input = engine.beginEdit('撤回编辑权限前的未提交文字')
      editable.current = false
      await tick()
      expect(input.isConnected).toBe(false)
      expect(input.textContent).toBe('计划')
      engine.select('a')
      engine.shortcut('x')
      expect(onchange).not.toHaveBeenCalled()
      editable.current = true
      await tick()
      expect(target.querySelector('[role="dialog"]')).toBeNull()
      target.dispatchEvent(new Event('pointerdown', { bubbles: true }))
      expect(hostMenu.hidden).toBe(false)
    }
    finally {
      await unmount(component)
    }
  })

  it('按编辑顺序撤销和重做标签及文字变更', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const onchange = vi.fn()
    const component = mount(AiMindMapEditor, {
      target,
      props: {
        data: createMindMap('原始文字'),
        artifactKey: 'history',
        onchange,
      },
    })

    try {
      await vi.waitFor(() => expect(mindControls.initGates).toHaveLength(1))
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => expect(target.querySelector('.mind-loading')).toBeNull())
      target.querySelector<HTMLButtonElement>('button[aria-label="管理标签"]')!.click()
      await tick()
      target.querySelector<HTMLButtonElement>('button[aria-label="新建标签"]')!.click()
      await tick()
      const name = target.querySelector<HTMLInputElement>('input[aria-label="标签名称"]')!
      name.value = '重点'
      name.dispatchEvent(new Event('input', { bubbles: true }))
      name.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      expect(onchange).toHaveBeenLastCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          tags: [
            expect.objectContaining({ value: '重点' }),
          ],
        }),
      }))

      mindControls.instances[0]!.beginEdit('修改后的文字').blur()
      component.undo()
      expect(onchange.mock.lastCall?.[0].data).toMatchObject({
        root: { text: '原始文字' },
        tags: [
          { value: '重点' },
        ],
      })
      component.undo()
      expect(onchange.mock.lastCall?.[0].data.tags).toEqual([])
      component.redo()
      component.redo()
      expect(onchange.mock.lastCall?.[0].data).toMatchObject({
        root: { text: '修改后的文字' },
        tags: [
          { value: '重点' },
        ],
      })
    }
    finally {
      await unmount(component)
    }
  })

  it('点击节点输入框内部保留编辑，未修改文字时外部点击不生成保存', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const onchange = vi.fn()
    const component = mount(AiMindMapEditor, {
      target,
      props: {
        data: createMindMap('原始文字'),
        artifactKey: 'inside-click',
        onchange,
      },
    })
    try {
      await vi.waitFor(() => expect(mindControls.initGates).toHaveLength(1))
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => expect(target.querySelector('.mind-loading')).toBeNull())
      const input = mindControls.instances[0]!.beginEdit('原始文字')
      const child = document.createElement('span')
      input.appendChild(child)
      child.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      expect(document.activeElement).toBe(input)
      expect(input.isConnected).toBe(true)
      expect(onchange).not.toHaveBeenCalled()
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      expect(input.isConnected).toBe(false)
      expect(onchange).not.toHaveBeenCalled()
    }
    finally {
      await unmount(component)
    }
  })

  it('init 窗口内的 data 更新在引擎就绪后补刷，不会停留在旧快照', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const snapshot = fromStore(writable(createMindMap('旧图')))
    const props: AiMindMapEditorProps = {
      get data() { return snapshot.current },
      artifactKey: 'conversation-1:artifact-1',
    }
    const component = mount(AiMindMapEditor, { target, props })

    try {
      // 等待动态加载的引擎完成构造并以内存中的旧快照启动 init。
      await vi.waitFor(() => {
        expect(mindControls.instances).toHaveLength(1)
        expect(mindControls.instances[0]!.initCalls).toHaveLength(1)
      })
      const engine = mindControls.instances[0]!
      expect(JSON.stringify(engine.initCalls[0])).toContain('旧图')

      // 宿主在初始化窗口内替换了脑图数据（工作流修订/块更新等场景）。
      snapshot.current = createMindMap('新图')
      await tick()
      expect(engine.diffRefreshCalls).toHaveLength(0)

      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => {
        expect(engine.diffRefreshCalls.length).toBeGreaterThan(0)
      })
      const applied = engine.diffRefreshCalls.at(-1)!
      expect(JSON.stringify(applied)).toContain('新图')
      expect(JSON.stringify(applied)).not.toContain('旧图')
    }
    finally {
      await unmount(component)
    }
  })

  it('引擎就绪前显示加载占位，避免初始化期间呈现空白画布', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const props: AiMindMapEditorProps = {
      data: createMindMap('占位检查'),
      artifactKey: 'conversation-1:artifact-2',
    }
    const component = mount(AiMindMapEditor, { target, props })

    try {
      await tick()
      expect(target.querySelector('.mind-loading')).not.toBeNull()

      await vi.waitFor(() => {
        expect(mindControls.initGates).toHaveLength(1)
      })
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => {
        expect(target.querySelector('.mind-loading')).toBeNull()
      })
    }
    finally {
      await unmount(component)
    }
  })

  it('用户未调整视口时容器尺寸变化后会重新适应画布，手动平移后停止自动适应', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const props: AiMindMapEditorProps = {
      data: createMindMap('视口适应'),
      artifactKey: 'conversation-1:artifact-3',
    }
    const component = mount(AiMindMapEditor, { target, props })

    try {
      await vi.waitFor(() => {
        expect(mindControls.initGates).toHaveLength(1)
      })
      const engine = mindControls.instances[0]!
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => {
        expect(target.querySelector('.mind-loading')).toBeNull()
      })
      // 初始化完成后接管计时器，驱动视口适应的防抖窗口。
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
          'requestAnimationFrame',
          'cancelAnimationFrame',
        ],
      })
      stubCanvasSize(target)

      // 首次尺寸通知后完成一次自动适应。
      resizeObserverStubs[0]!.callback()
      await vi.advanceTimersByTimeAsync(400)
      expect(engine.scaleFitCalls).toBe(1)

      // 未手动平移/缩放时，后续尺寸变化继续自动适应，修复一次性适配把错误视口锁死。
      resizeObserverStubs[0]!.callback()
      await vi.advanceTimersByTimeAsync(400)
      expect(engine.scaleFitCalls).toBe(2)

      // 用户平移后视口视为手动调整，不再被尺寸变化重置。
      engine.move()
      resizeObserverStubs[0]!.callback()
      await vi.advanceTimersByTimeAsync(400)
      expect(engine.scaleFitCalls).toBe(2)
    }
    finally {
      await unmount(component)
    }
  })

  it('已排队的适配在用户接管视口后不再执行，避免重置用户视口', async () => {
    const target = document.createElement('div')
    document.body.appendChild(target)
    const props: AiMindMapEditorProps = {
      data: createMindMap('排队适配'),
      artifactKey: 'conversation-1:artifact-4',
    }
    const component = mount(AiMindMapEditor, { target, props })

    try {
      await vi.waitFor(() => {
        expect(mindControls.initGates).toHaveLength(1)
      })
      const engine = mindControls.instances[0]!
      mindControls.initGates[0]!.resolve()
      await vi.waitFor(() => {
        expect(target.querySelector('.mind-loading')).toBeNull()
      })
      vi.useFakeTimers({
        toFake: [
          'setTimeout',
          'clearTimeout',
          'requestAnimationFrame',
          'cancelAnimationFrame',
        ],
      })
      stubCanvasSize(target)

      // 尺寸变化先把适配排进防抖队列，等待期间用户平移接管视口。
      resizeObserverStubs[0]!.callback()
      engine.move()
      await vi.advanceTimersByTimeAsync(400)
      // 执行回调时必须复查自动适应标记，否则排队中的 scaleFit 会重置用户视口。
      expect(engine.scaleFitCalls).toBe(0)
    }
    finally {
      await unmount(component)
    }
  })
})
