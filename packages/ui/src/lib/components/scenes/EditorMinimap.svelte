<script lang='ts'>
  import type { Size } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { minimapWidth } from './editor-action.js'

  const { host, article, text, size }: {
    host: HTMLElement
    article?: HTMLElement
    text?: string
    size?: Size
  } = $props()

  let height = $state(0)
  let total = $state(0)
  let scroll = $state(0)
  let lines = $state('')
  let headings = $state('')
  let dragOffset = 0
  const max = $derived(Math.max(0, total - height))
  const thumb = $derived(Math.min(height, Math.max(18, height * height / (total || 1))))
  const top = $derived(max
    ? (height - thumb) * scroll / max
    : 0)

  // 从渲染后的文字行取位置，避免复制正文 DOM、远程图片或运行中的代码块。
  function draw(view: HTMLElement, content: HTMLElement | undefined, source: string | undefined) {
    height = view.clientHeight
    total = view.scrollHeight
    scroll = view.scrollTop
    // 文档末尾留给光标和表格控件的空白不应单独触发小地图。
    const padding = content
      ? Number.parseFloat(getComputedStyle(view).paddingBottom) + Number.parseFloat(getComputedStyle(content).paddingBottom)
      : 0
    if (!height || !view.clientWidth || total <= height + padding) {
      total = height
      return
    }
    const body: string[] = []
    const titles: string[] = []
    const scale = height / total
    if (content) {
      const bounds = view.getBoundingClientRect()
      const range = document.createRange()
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest('svg,button,select,textarea'))
          continue
        const path = node.parentElement?.closest('h1,h2,h3,h4,h5,h6,th')
          ? titles
          : body
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height)
            continue
          const x = Math.round((rect.left - bounds.left) * 100 / bounds.width)
          const y = Math.round((rect.top - bounds.top + scroll + rect.height / 2) * scale)
          path.push(`M${x} ${y}h${Math.max(1, Math.round(rect.width * 100 / bounds.width))}`)
        }
      }
    }
    else if (source) {
      // 纯文本回退视图只采样可分辨的行，长文件不会为每一行生成一个节点。
      const rows = source.split('\n')
      const stride = Math.max(1, Math.floor(rows.length / height))
      for (let i = 0; i < rows.length; i += stride) {
        const row = rows[i]!
        const start = row.search(/\S/)
        if (start >= 0)
          body.push(`M${start + 3} ${Math.round((i + 0.5) * height / rows.length)}h${row.trim().length}`)
      }
    }
    lines = body.join('')
    headings = titles.join('')
  }

  $effect(() => {
    const view = host
    const content = article
    const source = text
    let frame = 0
    function schedule() {
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0
          draw(view, content, source)
        })
      }
    }
    function sync() {
      scroll = view.scrollTop
    }
    const resize = new ResizeObserver(schedule)
    resize.observe(view)
    const changes = new MutationObserver(schedule)
    if (content) {
      resize.observe(content)
      changes.observe(content, { childList: true, characterData: true, subtree: true })
    }
    else {
      changes.observe(view, {
        attributeFilter: ['wrap'],
      })
    }
    view.addEventListener('scroll', sync)
    schedule()
    return () => {
      resize.disconnect()
      changes.disconnect()
      view.removeEventListener('scroll', sync)
      cancelAnimationFrame(frame)
    }
  })

  function move(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    const rail = event.currentTarget
    if (!rail.hasPointerCapture(event.pointerId))
      return
    const position = event.clientY - rail.getBoundingClientRect().top - dragOffset
    host.scrollTop = position / Math.max(1, height - thumb) * max
  }

  function start(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    const rail = event.currentTarget
    if (event.button !== 0)
      return
    event.preventDefault()
    const y = event.clientY - rail.getBoundingClientRect().top
    dragOffset = y >= top && y <= top + thumb
      ? y - top
      : thumb / 2
    rail.setPointerCapture(event.pointerId)
    move(event)
  }

  function navigate(event: KeyboardEvent) {
    const targets: Record<string, number> = {
      ArrowUp: scroll - 40,
      ArrowDown: scroll + 40,
      PageUp: scroll - height,
      PageDown: scroll + height,
      Home: 0,
      End: max,
    }
    if (Object.hasOwn(targets, event.key)) {
      event.preventDefault()
      event.stopPropagation()
      host.scrollTop = targets[event.key]!
    }
  }
</script>

{#if height && max}
  <div class='hai-editor-minimap' role='slider' tabindex='0'
       aria-label={uiM('code_minimap')} aria-orientation='vertical'
       aria-valuemin='0' aria-valuemax='100' aria-valuenow={Math.round(scroll * 100 / max)}
       style:width={`${minimapWidth(size)}px`}
       onpointerdown={start} onpointermove={move} onkeydown={navigate}
       onwheel={(event) => {
         event.preventDefault()
         host.scrollTop += event.deltaY
       }}>
    <svg aria-hidden='true' viewBox={`0 0 100 ${height}`} preserveAspectRatio='none'>
      <path d={lines} />
      <path d={headings} class='headings' />
    </svg>
    <span style:top={`${top}px`} style:height={`${thumb}px`}></span>
  </div>
{/if}

<style>
  .hai-editor-minimap {
    flex: none;
    position: relative;
    max-width: 16%;
    align-self: stretch;
    border-inline-start: 1px solid var(--color-base-300);
    background: color-mix(in srgb, var(--color-base-200) 42%, var(--color-base-100));
    color: var(--color-base-content);
    cursor: pointer;
    touch-action: none;
    user-select: none;
    overflow: hidden;
  }
  .hai-editor-minimap:focus-visible { outline: 2px solid var(--hai-focus-color); outline-offset: -2px; }
  svg { width: 100%; height: 100%; position: absolute; inset: 0; pointer-events: none; }
  path { fill: none; stroke: currentColor; stroke-width: 1.5; opacity: .45; }
  .headings { stroke: var(--color-primary); stroke-width: 2.5; opacity: .85; }
  span {
    position: absolute;
    inset-inline: 0;
    background: color-mix(in srgb, var(--color-primary) 12%, transparent);
    border-block: 1px solid color-mix(in srgb, var(--color-primary) 42%, transparent);
    cursor: grab;
  }
  .hai-editor-minimap:active, .hai-editor-minimap:active span { cursor: grabbing; }
</style>
