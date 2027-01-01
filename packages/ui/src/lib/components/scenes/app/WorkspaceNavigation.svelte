<!--
  @component WorkspaceNavigation
  工作区二级导航。按授权后的链接、分组结构和容器宽度选择顶栏、侧栏或抽屉。
  @example
  ```svelte
  <script lang="ts">
    import { WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'
    const items = [{ label: '订单', href: '/orders' }, { label: '退货', href: '/returns' }]
  </script>
  <WorkspaceNavigation label="交易" {items} current="/orders">
    {#snippet children(navigation)}
      <WorkspaceLayout title="订单" {navigation}>订单列表</WorkspaceLayout>
    {/snippet}
  </WorkspaceNavigation>
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import type { WorkspaceNavigationItem } from './workspace-navigation.js'
  import { setContext, tick } from 'svelte'
  import { uiM } from '../../../messages.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import { workspaceNavigationKey } from '../../../workspace-context.js'
  import Drawer from '../../compounds/Drawer.svelte'
  import SplitPane from '../../compounds/SplitPane.svelte'

  const {
    items,
    label,
    current,
    mode = 'auto',
    children,
    footer,
    onselect,
    class: className,
    ...restProps
  }: DataAttributes & {
    /** 由应用过滤权限的页面与子组。同级分组名和页面地址应唯一。 */
    items: readonly WorkspaceNavigationItem[]
    /** 当前分区名，用作导航名称以及侧栏、抽屉标题。 */
    label: string
    /** 当前页面已解析的 href，可含查询串或锚点。 */
    current?: string
    /** 默认按层级、可用宽度及菜单数量决定。窄工作区使用抽屉。 */
    mode?: 'auto' | 'horizontal' | 'vertical' | 'tree'
    /** 将参数传给 WorkspaceLayout.navigation。省略时只输出菜单，可放进已有抽屉。 */
    children?: Snippet<[navigation: Snippet | undefined]>
    /** 侧栏底部的补充内容。 */
    footer?: Snippet
    /** 选择链接时通知宿主，可用于关闭外部抽屉。路由仍由原生链接处理。 */
    onselect?: (href: string) => void
    class?: string
  } = $props()

  let size = $state(0)
  let reserved = $state(0)
  let rowWidth = $state(0)
  let drawer = $state(false)
  let collapsed = $state<'none' | 'first' | 'second'>('none')
  let query = $state('')
  let expanded = $state<Record<string, boolean>>({})
  let searchExpanded = $state<Record<string, boolean>>({})
  let host: HTMLDivElement
  let scroller = $state<HTMLElement>()
  const dataAttributes = $derived(getDataAttributes(restProps))
  setContext(workspaceNavigationKey, (width: number) => reserved = width)

  // 不为无权访问的空组保留标题。命中分组名时保留该分组下的所有页面。
  function filter(nodes: readonly WorkspaceNavigationItem[], term: string): WorkspaceNavigationItem[] {
    const result: WorkspaceNavigationItem[] = []
    for (const node of nodes) {
      const matches = !term || node.label.toLocaleLowerCase().includes(term)
      if (node.children) {
        const nested = filter(node.children, matches ? '' : term)
        if (nested.length)
          result.push({ ...node, children: nested })
      }
      else if (matches) {
        result.push(node)
      }
    }
    return result
  }

  function pages(nodes: readonly WorkspaceNavigationItem[], prefix = ''): WorkspaceNavigationItem[] {
    return nodes.flatMap(node => node.children
      ? pages(node.children, `${prefix}${node.label} / `)
      : [
        { ...node, label: prefix + node.label },
      ])
  }

  const groups = $derived(filter(items, ''))
  const links = $derived(pages(groups))
  const active = $derived(links.find(item => item.href === current))
  const nested = $derived(groups.some(item => item.children))
  const compact = $derived(!!children && size > 0 && size < 640)
  const show = $derived(links.length > 0 && !(children && mode === 'auto' && links.length === 1 && active))
  const canFit = $derived(links.length <= 5 && (!rowWidth || !size || rowWidth + reserved <= size))
  const layout = $derived.by(() => {
    if (compact) {
      return nested || mode === 'tree' || links.length > 12
        ? 'tree'
        : 'vertical'
    }
    if (mode !== 'auto')
      return mode
    if (nested || links.length > 12)
      return 'tree'
    return canFit ? 'horizontal' : 'vertical'
  })
  const horizontal = $derived(layout === 'horizontal')
  const searchable = $derived(!horizontal && (layout === 'tree' || links.length > 12))
  const term = $derived(searchable
    ? query.trim().toLocaleLowerCase()
    : '')
  const visible = $derived(term
    ? filter(groups, term)
    : groups)
  const side = $derived(show && !compact && !horizontal)

  $effect(() => {
    // 切换分区时不沿用旧搜索或折叠；同一区内换页只自动展开当前路径。
    void label
    collapsed = 'none'
    query = ''
  })
  $effect(() => {
    // 深链接或返回到已手动折叠的分组时，重新显示当前位置。
    void current
    void label
    expanded = {}
  })
  $effect(() => {
    // 搜索期间允许收起结果分组，不覆盖清空后要恢复的展开状态。
    void term
    searchExpanded = {}
  })
  $effect(() => {
    if (!compact || !show)
      drawer = false
  })
  $effect(() => {
    const viewport = scroller
    if (!viewport || !current || term || collapsed === 'first')
      return
    void size
    void layout
    void drawer
    // 只移动菜单自己的滚动区域，避免文档页或工作区被滚动到导航处。
    void tick().then(() => {
      const target = viewport.querySelector('[aria-current=page]')
      if (!target || !viewport.isConnected)
        return
      const box = viewport.getBoundingClientRect()
      const rect = target.getBoundingClientRect()
      viewport.scrollTop += Math.min(0, rect.top - box.top) + Math.max(0, rect.bottom - box.bottom)
      viewport.scrollLeft += Math.min(0, rect.left - box.left) + Math.max(0, rect.right - box.right)
    })
  })

  async function fold(value: typeof collapsed) {
    collapsed = value
    await tick()
    const selector = value === 'first'
      ? '[data-toggle-pane="first"]'
      : '.heading button'
    host?.querySelector<HTMLButtonElement>(selector)?.focus()
  }

  function choose(event: MouseEvent, href: string) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return
    drawer = false
    query = ''
    onselect?.(href)
  }

  function step(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    if (!(event.target instanceof HTMLElement) || event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return
    const forward = horizontal ? 'ArrowRight' : 'ArrowDown'
    const backward = horizontal ? 'ArrowLeft' : 'ArrowUp'
    if (![forward, backward, 'Home', 'End'].includes(event.key))
      return
    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a,summary')).filter(node => node.getClientRects().length)
    const index = entries.indexOf(event.target)
    if (index === -1)
      return
    event.preventDefault()
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
      ? entries.length - 1
      : index + (event.key === forward
        ? 1
        : -1)
    entries[(next + entries.length) % entries.length]?.focus()
  }
</script>

{#snippet list(nodes: readonly WorkspaceNavigationItem[], path: string)}
  <ul>
    {#each nodes as node (node.href ?? `group:${node.label}`)}
      <li>
        {#if node.children}
          {const key = $derived(path + JSON.stringify(node.label))}
          {#if layout === 'tree'}
            {const inPath = $derived(pages(node.children).some(page => page.href === current))}
            {const state = $derived(term ? searchExpanded : expanded)}
            {const open = $derived(state[key] ?? (!!term || inPath))}
            <details {open}>
              <summary onclick={(event) => {
                event.preventDefault()
                state[key] = !open
              }}>
                <svg aria-hidden='true' width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='currentColor' stroke-width='1.6'><path d='m6 3 5 5-5 5' /></svg>
                {node.label}
              </summary>
              {@render list(node.children, key)}
            </details>
          {:else}
            <div class='section'>{node.label}</div>
            {@render list(node.children, key)}
          {/if}
        {:else}
          {const href = $derived(node.href)}
          <a class='hai-section-link' {...getDataAttributes(node)} {href} aria-current={current === href
            ? 'page'
            : undefined} onclick={event => choose(event, href)}>{node.label}</a>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet menu()}
  <nav {...dataAttributes} class='hai-section-nav' data-mode={layout} aria-label={label} onkeydown={step}>
    {#if searchable}
      <label class='find'>
        <svg aria-hidden='true' width='16' height='16' viewBox='0 0 16 16' fill='none' stroke='currentColor' stroke-width='1.5'><circle cx='7' cy='7' r='5' /><path d='m11 11 4 4' /></svg>
        <input type='search' placeholder={uiM('workspace_nav_search')} aria-label={uiM('workspace_nav_search')} bind:value={query} />
      </label>
    {/if}
    <div class='scroll' bind:this={scroller}>
      {#if visible.length}
        {@render list(horizontal ? links : visible, '')}
      {:else}
        <p role='status'>{uiM('workspace_nav_empty')}</p>
      {/if}
    </div>
  </nav>
{/snippet}

{#snippet sidebar()}
  <aside class='section-rail'>
    <div class='heading'>
      <strong>{label}</strong>
      <button type='button' aria-label={uiM('workspace_nav_collapse')} title={uiM('workspace_nav_collapse')} onclick={() => fold('first')}>
        <svg aria-hidden='true' width='17' height='17' viewBox='0 0 18 18' fill='none' stroke='currentColor' stroke-width='1.5'><rect x='1.5' y='2' width='15' height='14' rx='2' /><path d='M6 2v14m7-10-3 3 3 3' /></svg>
      </button>
    </div>
    {@render menu()}
    {#if footer}{@render footer()}{/if}
  </aside>
{/snippet}

{#snippet trigger()}
  <button class='trigger' type='button' aria-haspopup='dialog' aria-expanded={drawer} onclick={() => drawer = true}>
    <svg aria-hidden='true' width='18' height='18' viewBox='0 0 18 18' fill='none' stroke='currentColor' stroke-width='1.6'><path d='M2 4h14M2 9h14M2 14h14' /></svg>
    {active?.label ?? label}
  </button>
{/snippet}

<div class={cn('hai-workspace-sections relative min-h-0 min-w-0', children && 'flex flex-1 flex-col', className)} bind:this={host} bind:clientWidth={size}>
  {#if show && mode === 'auto' && !nested && links.length <= 5}
    <div class='probe' aria-hidden='true'>
      <div bind:offsetWidth={rowWidth}>{#each links as item (item.href)}<span>{item.label}</span>{/each}</div>
    </div>
  {/if}
  {#if children}
    <SplitPane first={side ? sidebar : undefined} bind:collapsed={() => collapsed, fold} width={layout === 'tree'
      ? 232
      : 192} minFirst={156} minSecond={448}
               breakpoint={0} handlePosition='hidden' class='flex-1'>
      {@render children(!show
        ? undefined
        : compact
        ? trigger
        : horizontal ? menu : undefined)}
    </SplitPane>
    {#if compact && show && drawer}
      <Drawer bind:open={drawer} title={label} position='left' width='min(20rem, 90vw)'>
        {@render menu()}
      </Drawer>
    {/if}
  {:else if show}
    {@render menu()}
  {/if}
</div>

<style>
  .section-rail, .hai-section-nav {
    display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0;
    font-size: .875rem; line-height: 1.45;
  }
  .section-rail {
    background: var(--color-base-100); color: var(--color-base-content);
    border-inline-end: 1px solid color-mix(in oklab, currentColor 10%, transparent);
  }
  .heading {
    display: flex; justify-content: space-between; align-items: center;
    min-height: 3rem; padding-inline: 1rem .375rem; flex: none; overflow-wrap: anywhere;
    border-bottom: 1px solid color-mix(in oklab, currentColor 10%, transparent);
  }
  .scroll { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: .5rem; }
  .find {
    margin: .75rem .75rem .125rem; padding-inline: .625rem; min-height: 2.5rem;
    display: flex; align-items: center; gap: .5rem; border-radius: var(--radius-field);
    border: 1px solid color-mix(in oklab, currentColor 26%, transparent);
  }
  .find svg, summary svg, button svg { flex: none; }
  .find input { min-width: 0; width: 100%; font-size: inherit; background: transparent; outline: none; }
  .find:focus-within, :is(summary, a, button):focus-visible {
    outline: 2px solid var(--hai-focus-color, var(--color-primary)); outline-offset: -2px;
  }
  ul { margin: 0; padding: 0; list-style: none; }
  li + li { margin-block-start: .125rem; }
  a, button, summary, .section {
    display: flex; align-items: center; gap: .45rem; cursor: pointer; min-height: 2.75rem;
    border-radius: var(--radius-field); text-decoration: none; color: inherit;
    padding: .5rem .75rem; overflow-wrap: anywhere; text-align: start; font-size: inherit;
  }
  button { justify-content: center; min-width: 2.75rem; padding: .5rem; }
  .trigger { font-weight: 600; padding-inline-start: 0; }
  summary, .section { font-weight: 600; padding-inline-start: .5rem; }
  summary::-webkit-details-marker { display: none; }
  details[open] > summary svg { transform: rotate(90deg); }
  li ul { margin-inline-start: .95rem; padding-inline-start: .45rem; border-inline-start: 1px solid color-mix(in oklab, currentColor 14%, transparent); }
  .section, p { font-size: .8125rem; opacity: .8; cursor: default; }
  p { padding: 1rem .5rem; text-align: center; }
  :is(summary,a,button):hover { background: color-mix(in oklab, currentColor 6%, transparent); }
  a[aria-current] {
    font-weight: 650; color: var(--color-base-content);
    background: color-mix(in oklab, var(--color-primary) 12%, var(--color-base-100));
    box-shadow: inset 3px 0 var(--color-primary);
  }
  /* 用同一字号和最大字重测量所有标签，切换当前页不改变判定。 */
  .probe { position: absolute; inset: 0; height: 0; overflow: hidden; visibility: hidden; }
  .probe > div, [data-mode='horizontal'] ul {
    display: flex; width: max-content; font-size: .875rem; gap: .25rem; white-space: nowrap;
  }
  .probe span, [data-mode='horizontal'] a { padding-inline: .875rem; font-weight: 650; }
  [data-mode='horizontal'] .scroll { padding: 0; }
  [data-mode='horizontal'] li { margin: 0; }
  [data-mode='horizontal'] a {
    font-weight: 450; border-block: 3px solid transparent; border-radius: 0; min-height: 2.875rem;
  }
  [data-mode='horizontal'] a[aria-current] {
    box-shadow: none; font-weight: 650; background: transparent; border-block-end-color: var(--color-primary);
  }
  @media (pointer: coarse) {
    .find { min-height: 2.75rem; font-size: 1rem; }
  }
</style>
