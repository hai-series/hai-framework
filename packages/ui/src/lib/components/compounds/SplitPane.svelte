<!--
  @component SplitPane
  可嵌套的双栏布局。拖动分隔条或使用方向键调宽，分别收起两栏时保留内部状态。
  @example
  ```ts
  import { createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { SplitPane } from '@h-ai/ui'
  const panel = createRawSnippet(() => ({ render: () => '<p>内容</p>' }))
  const props: ComponentProps<typeof SplitPane> = { first: panel, children: panel, width: 240, handlePosition: 'top' }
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
    handlePosition = 'center',
    resizable = true,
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
    /** 收起按钮的位置。隐藏时仍可调宽，已收起的栏保留恢复按钮。 */
    handlePosition?: 'top' | 'center' | 'bottom' | 'hidden'
    /** 是否允许拖动、双击或使用键盘调宽，与收起按钮独立。 */
    resizable?: boolean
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

  $effect(() => {
    if (!resizable)
      drag = undefined
  })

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
    <div class='rail' hidden={mode !== 'split'} data-handle-position={handlePosition}>
      {#if resizable}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (可聚焦分隔条支持方向键调宽) -->
        <div role='separator' tabindex='0' aria-orientation='vertical' aria-label={uiM('split_resize')}
             aria-controls='{id}-first' aria-valuemin={min} aria-valuemax={max} aria-valuenow={current}
             title={uiM('split_resize')} hidden={hidden !== 'none'}
             onpointerdown={begin} onpointermove={move} onpointercancel={stop} onpointerup={stop}
             onlostpointercapture={stop} onkeydown={adjust} ondblclick={() => width = initialWidth}></div>
      {:else}
        <div role='separator' aria-orientation='vertical' hidden={hidden !== 'none'}></div>
      {/if}
      <div class='tools' data-folded={hidden} hidden={handlePosition === 'hidden' && hidden === 'none'}>
        {#each ['first', 'second'] as side (side)}
          {const folded = $derived(hidden === side)}
          {const label = $derived(side === 'first'
            ? folded
              ? uiM('split_show_first')
              : uiM('split_hide_first')
            : folded
            ? uiM('split_show_second')
            : uiM('split_hide_second'))}
          <button type='button' data-toggle-pane={side} hidden={hidden !== 'none' && !folded}
                  title={label} aria-label={label} aria-expanded={!folded} aria-controls='{id}-{side}'
                  onclick={() => collapsed = folded
                    ? 'none'
                    : side === 'first'
                    ? 'first'
                    : 'second'}>
            <svg aria-hidden='true' viewBox='0 0 16 16' width='14' height='14' fill='none' stroke='currentColor'
                 stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'>
              <path d={(side === 'first') === folded
                ? 'm6 4 4 4-4 4'
                : 'm10 4-4 4 4 4'} />
            </svg>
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
  .rail {
    position: relative; display: flex; flex-direction: column; align-items: center;
    background: var(--color-base-100); color: var(--color-base-content);
  }
  .rail::before, .rail::after { content: ''; flex: 1; }
  [data-handle-position='top']::before, [data-handle-position='bottom']::after { flex: 0 1 1rem; }
  [role='separator'] { position: absolute; inset: 0; }
  [role='separator'][tabindex] { cursor: col-resize; touch-action: none; user-select: none; }
  [role='separator']::before {
    content: ''; display: block; height: 100%; width: 1px; margin: auto;
    background: currentColor; opacity: .15;
  }
  [role='separator'][tabindex]:is(:hover, :focus-visible, :active)::before { width: 3px; opacity: 1; background: var(--color-primary); }
  .tools {
    /* 按钮宽于分隔轨，保持伸入侧栏的边缘可点击。与侧栏同层，后挂载的抽屉仍可覆盖。 */
    position: sticky; top: 1rem; z-index: 50; display: grid; flex: none;
    border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
    border-radius: 999px; background: var(--color-base-100);
    box-shadow: 0 1px 4px color-mix(in srgb, currentColor 8%, transparent);
  }
  .tools[data-folded='first'] { align-self: flex-start; }
  .tools[data-folded='second'] { align-self: flex-end; }
  .tools[data-folded='none']::after {
    content: ''; position: absolute; inset: 50% 5px auto; height: 1px; pointer-events: none;
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
  button {
    display: grid; place-items: center; width: 24px; height: 26px; cursor: pointer;
    border-radius: inherit; color: color-mix(in srgb, var(--color-base-content) 68%, transparent);
  }
  .tools[data-folded='none'] button:first-child { border-radius: 999px 999px 0 0; }
  .tools[data-folded='none'] button:last-child { border-radius: 0 0 999px 999px; }
  button:is(:hover, :focus-visible) {
    color: var(--color-primary); background: color-mix(in srgb, currentColor 10%, transparent);
  }
  button:focus-visible { outline: 2px solid var(--hai-focus-color, var(--color-primary)); outline-offset: 1px; }
  .tools:dir(rtl) svg { scale: -1 1; }
  @media (pointer: coarse) {
    button { width: 32px; height: var(--hai-touch-target-min, 44px); }
  }
</style>
