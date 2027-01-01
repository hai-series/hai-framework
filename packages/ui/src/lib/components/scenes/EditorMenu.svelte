<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { Size } from '../../types.js'
  import { onMount, tick } from 'svelte'
  import { portal } from '../../utils.js'
  import { editorActionStyle } from './editor-action.js'
  import EditorActionIcon from './EditorActionIcon.svelte'

  const {
    items,
    label,
    size,
    anchor,
    input,
    onclose,
  }: {
    items: readonly { id: string, label: string, icon?: string | Snippet, run: () => void }[]
    label: string
    size?: Size
    anchor: { left: number, top: number, bottom: number }
    input?: HTMLElement
    onclose: (restoreFocus: boolean) => void
  } = $props()

  const id = $props.id()
  let panel: HTMLDivElement
  let active = $state(0)
  let width = $state(0)
  let height = $state(0)
  let point = $derived(anchor)
  // 光标可能在连续滚动中短暂离开视口，保留命令状态，回到可见范围时再显示。
  const offscreen = $derived(input && (point.top > window.innerHeight || point.bottom < 0))
  const left = $derived(Math.max(6, Math.min(point.left, window.innerWidth - width - 6)))
  const top = $derived(Math.max(6, Math.min(window.innerHeight - height - 6, point.bottom + height + 10 > window.innerHeight && point.top > window.innerHeight - point.bottom
    ? point.top - height - 4
    : point.bottom + 4)))

  function choose(index: number) {
    const item = items[index]
    if (item) {
      onclose(true)
      item.run()
    }
  }

  // 斜杠检索时继续由正文接收输入；右键菜单自己接收焦点。
  function keydown(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey)
      return
    if (event.key === 'Tab') {
      onclose(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      active = (active + (event.key === 'ArrowDown'
        ? 1
        : -1) + items.length) % items.length
      void tick().then(() => panel?.children[active]?.scrollIntoView?.({ block: 'nearest' }))
    }
    else if (event.key === 'Enter' || (!input && event.key === ' ')) {
      choose(active)
    }
    else if (event.key === 'Escape') {
      onclose(true)
    }
    else {
      return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  function outside(event: Event) {
    if (event.type !== 'blur' && event.composedPath().includes(panel))
      return
    // 输入时浏览器可能同时滚动正文和外层页面，命令菜单应跟随光标。
    if (input && (event.type === 'scroll' || event.type === 'resize')) {
      const selection = window.getSelection()
      if (selection?.isCollapsed && selection.rangeCount && input.contains(selection.anchorNode)) {
        const caret = selection.getRangeAt(0).getBoundingClientRect?.() ?? point
        const bounds = input.parentElement?.getBoundingClientRect()
        if (bounds && caret.bottom >= bounds.top && caret.top <= bounds.bottom) {
          point = caret
          return
        }
      }
    }
    onclose(false)
  }

  onMount(() => {
    if (!input)
      panel.focus({ preventScroll: true })
    const owner = input ?? panel
    owner.addEventListener('keydown', keydown, true)
    owner.addEventListener('blur', outside)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('resize', outside)
    return () => {
      owner.removeEventListener('keydown', keydown, true)
      owner.removeEventListener('blur', outside)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', outside)
    }
  })
</script>

<div {@attach portal} bind:this={panel} bind:offsetWidth={width} bind:offsetHeight={height}
     role={input ? 'listbox' : 'menu'} tabindex='-1' aria-label={label}
     aria-activedescendant={`${id}-${active}`} class='editor-menu hai-floating-surface'
     style={editorActionStyle(size)} style:visibility={offscreen ? 'hidden' : undefined} style:left={`${left}px`} style:top={`${top}px`}>
  {#each items as item, i (item.id)}
    <button id={`${id}-${i}`} type='button' role={input ? 'option' : 'menuitem'}
            aria-selected={input
              ? active === i
              : undefined}
            class={{ current: active === i }} tabindex='-1'
            onmousedown={event => event.preventDefault()}
            onpointermove={() => active = i} onclick={() => choose(i)}>
      <EditorActionIcon icon={item.icon} />
      <span>{item.label}</span>
    </button>
  {/each}
</div>

<style>
  .editor-menu {
    position: fixed;
    z-index: 1100;
    width: max-content;
    min-width: min(13rem, calc(100vw - 12px));
    max-width: min(22rem, calc(100vw - 12px));
    max-height: min(20rem, calc(100dvh - 12px));
    padding: .3rem;
    overflow: auto;
    overscroll-behavior: contain;
    border: 1px solid var(--color-base-300);
    border-radius: var(--radius-box);
    background: var(--color-base-100);
    color: var(--color-base-content);
    box-shadow: 0 8px 24px color-mix(in srgb, var(--color-base-content) 14%, transparent);
    outline: none;
    font-size: var(--hai-editor-font, .875rem);
  }
  /* 斜杠菜单按当前尺寸展示八个完整选项，避免在半行文字处截断。 */
  .editor-menu[role='listbox'] {
    max-height: min(calc(8 * var(--hai-editor-height, 2.25rem) + .6rem + 2px), calc(100dvh - 12px));
  }
  button {
    display: flex;
    align-items: center;
    gap: var(--hai-editor-gap, .625rem);
    width: 100%;
    min-height: var(--hai-editor-height, 2.25rem);
    padding: .35rem var(--hai-editor-gap, .625rem);
    border-radius: var(--radius-field);
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .current { background: color-mix(in srgb, var(--color-primary) 12%, var(--color-base-100)); }
  @media (pointer: coarse) { button { min-height: max(var(--hai-touch-target-min), var(--hai-editor-height, 0px)); } }
</style>
