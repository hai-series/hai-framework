<!--
  @component SplitPane
  可嵌套的双栏布局。拖动分隔条或使用方向键调宽，分别收起两栏时保留内部状态。
  @example
  ```ts
  import { createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { SplitPane } from '@h-ai/ui'
  const panel = createRawSnippet(() => ({ render: () => '<p>内容</p>' }))
  const props: ComponentProps<typeof SplitPane> = { first: panel, children: panel, width: 240 }
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import { untrack } from 'svelte'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  let {
    first,
    children,
    width = $bindable(),
    collapsed = $bindable('none'),
    ratio = 0.32,
    minFirst = 160,
    minSecond = 240,
    breakpoint = 680,
    compact = 'stack',
    class: className,
    ...restProps
  }: DataAttributes & {
    /** 省略首栏时隐藏分隔条。 */
    first?: Snippet
    children?: Snippet
    /** 首栏像素宽度，未指定时按 ratio 分配。 */
    width?: number
    /** 收起一栏，另一栏占满剩余空间。 */
    collapsed?: 'none' | 'first' | 'second'
    ratio?: number
    minFirst?: number
    minSecond?: number
    /** 按容器宽度切换窄屏形态，0 表示仅受两栏最小宽度限制。 */
    breakpoint?: number
    /** 窄屏时纵向堆叠、只显示指定栏，或由宿主处理抽屉等布局。 */
    compact?: 'stack' | 'first' | 'second' | 'inline'
    class?: string
  } = $props()

  const id = $props.id()
  const rail = 12
  const initialWidth = untrack(() => width)
  let size = $state(0)
  let drag: { id: number, start: number, width: number, direction: number } | undefined
  const min = $derived(Math.max(0, minFirst))
  const max = $derived(Math.max(min, size - rail - Math.max(0, minSecond)))
  const narrow = $derived(size > 0 && size < Math.max(breakpoint, min + rail + minSecond))
  const mode = $derived(!first
    ? 'single'
    : !children
    ? 'first'
    : narrow ? compact : 'split')
  const hidden = $derived(mode === 'split'
    ? collapsed
    : mode === 'first'
    ? 'second'
    : mode === 'second'
    ? 'first'
    : 'none')
  const current = $derived(size
    ? clamp(width ?? (size - rail) * ratio)
    : width ?? min)
  const start = $derived(!size && width === undefined
    ? `${ratio * 100}%`
    : `${current}px`)
  // 容器突然变窄时，先由 CSS 限制旧宽度，避免 ResizeObserver 回调前撑开文档。
  const firstTrack = $derived(`min(${start}, max(0px, 100% - ${rail + Math.max(0, minSecond)}px))`)
  const columns = $derived(hidden === 'first'
    ? `${rail}px minmax(0,1fr)`
    : hidden === 'second'
    ? `minmax(0,1fr) ${rail}px`
    : `${firstTrack} ${rail}px minmax(0,1fr)`)
  const dataAttributes = $derived(getDataAttributes(restProps))

  function clamp(value: number) {
    return Math.round(Math.min(max, Math.max(min, value)))
  }

  function direction(element: HTMLElement) {
    return getComputedStyle(element).direction === 'rtl'
      ? -1
      : 1
  }

  function begin(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (event.button !== 0 || drag)
      return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag = {
      id: event.pointerId,
      start: event.clientX,
      width: current,
      direction: direction(event.currentTarget),
    }
  }

  function move(event: PointerEvent) {
    if (drag?.id === event.pointerId)
      width = clamp(drag.width + (event.clientX - drag.start) * drag.direction)
  }

  function stop(event: PointerEvent) {
    if (drag?.id === event.pointerId)
      drag = undefined
  }

  function adjust(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const step = direction(event.currentTarget) * (event.shiftKey ? 32 : 8)
    switch (event.key) {
      case 'Home':
        width = min
        break
      case 'End':
        width = max
        break
      case 'ArrowLeft':
        width = clamp(current - step)
        break
      case 'ArrowRight':
        width = clamp(current + step)
        break
      default: return
    }
    event.preventDefault()
  }
</script>

<div {...dataAttributes} bind:clientWidth={size} class={cn('hai-split min-h-0 min-w-0', className)}
     data-layout={mode} style:grid-template-columns={mode === 'split'
       ? columns
       : undefined}>
  {#if first}
    <div id='{id}-first' class='pane' hidden={hidden === 'first'}>{@render first()}</div>
    <div class='rail' hidden={mode !== 'split'}>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (可聚焦分隔条支持方向键调宽) -->
      <div role='separator' tabindex='0' aria-orientation='vertical' aria-label={uiM('split_resize')}
           aria-controls='{id}-first' aria-valuemin={min} aria-valuemax={max} aria-valuenow={current}
           title={uiM('split_resize')} hidden={hidden !== 'none'}
           onpointerdown={begin} onpointermove={move} onpointercancel={stop} onpointerup={stop}
           onlostpointercapture={stop} onkeydown={adjust} ondblclick={() => width = initialWidth}></div>
      <div class='tools'>
        {#each ['first', 'second'] as side (side)}
          {@const folded = hidden === side}
          {@const label = side === 'first'
            ? folded
              ? uiM('split_show_first')
              : uiM('split_hide_first')
            : folded
            ? uiM('split_show_second')
            : uiM('split_hide_second')}
          <button type='button' data-toggle-pane={side} hidden={hidden !== 'none' && !folded}
                  title={label} aria-label={label} aria-expanded={!folded} aria-controls='{id}-{side}'
                  onclick={() => collapsed = folded
                    ? 'none'
                    : side === 'first'
                    ? 'first'
                    : 'second'}>
            <span aria-hidden='true' class:reverse={(side === 'first') === folded}></span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
  <div id='{id}-second' class='pane' hidden={hidden === 'second'}>{@render children?.()}</div>
</div>

<style>
  .hai-split { display: flex; flex-direction: column; }
  [data-layout='split'] { display: grid; grid-template-rows: minmax(0, 1fr); }
  [data-layout='stack'] { gap: 1rem; }
  .pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .pane:last-child, [data-layout='first'] > .pane { flex: 1; }
  [data-layout='inline'] > .pane { display: contents; }
  [hidden] { display: none !important; }
  .rail { position: relative; background: var(--color-base-100); color: var(--color-base-content); }
  [role='separator'] { position: absolute; inset: 0; cursor: col-resize; touch-action: none; user-select: none; }
  [role='separator']::before {
    content: ''; display: block; height: 100%; width: 1px; margin: auto;
    background: currentColor; opacity: .15;
  }
  [role='separator']:is(:hover, :focus-visible, :active)::before { width: 3px; opacity: 1; background: var(--color-primary); }
  .tools { position: sticky; top: min(42vh, 20rem); display: grid; gap: 2px; padding-block: 4px; }
  button {
    display: grid; place-items: center; height: 28px; cursor: pointer; border-radius: 4px;
    background: var(--color-base-200); color: color-mix(in srgb, currentColor 68%, transparent);
  }
  button:is(:hover, :focus-visible) { background: var(--color-primary); color: var(--color-primary-content); }
  span { width: 6px; height: 6px; border: solid currentColor; border-width: 0 0 1.5px 1.5px; transform: rotate(45deg); }
  .reverse { transform: rotate(225deg); }
  .tools:dir(rtl) span { scale: -1 1; }
</style>
