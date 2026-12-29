<!--
  @component WorkspaceLayout
  紧凑工作区内容框架；导航标题、主内容和可选页脚共享剩余高度。
  @example
  ```ts
  import type { ComponentProps } from 'svelte'
  import { WorkspaceLayout } from '@h-ai/ui/components/scenes/app/index'
  const props: Pick<ComponentProps<typeof WorkspaceLayout>, 'title'> = { title: '用户管理' }
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import type { WorkspaceContext } from '../../../workspace-context.js'
  import { getContext, setContext } from 'svelte'
  import { cn, getDataAttributes } from '../../../utils.js'
  import { workspaceContextKey, workspaceNavigationKey } from '../../../workspace-context.js'

  /** WorkspaceLayout 组件的属性契约。
   * @example
   * ```ts
   * import type { ComponentProps } from 'svelte'
   * import { WorkspaceLayout } from '@h-ai/ui'
   * const props: Pick<ComponentProps<typeof WorkspaceLayout>, 'title'> = { title: '工作区' }
   * void props
   * ```
   */
  interface Props extends DataAttributes {
    /** 已在导航显示的页面标题；省略时仅提供内容布局。 */
    title?: string
    /** 导航标题前的菜单按钮或面包屑。 */
    leading?: Snippet
    /** 横向二级导航。当前链接应标记 aria-current="page"；标题保留给读屏和主区域标注。 */
    navigation?: Snippet
    /** 导航右侧操作。 */
    actions?: Snippet
    /** 页脚内容；未提供时不预留页脚高度。 */
    footer?: Snippet
    children: Snippet
    class?: string
  }
  const { title = '', leading, navigation, actions, footer, children, class: className = '', ...restProps }: Props = $props()
  // 只测量顶栏中留给面包屑和操作的空间。切到侧栏后仍以完整容器宽度判断，避免反复切换。
  const reserve = getContext<((width: number) => void) | undefined>(workspaceNavigationKey)
  if (reserve)
    setContext(workspaceNavigationKey, undefined)

  function measure(slot: HTMLElement) {
    const header = slot.closest('header')
    if (!reserve || !header || typeof ResizeObserver === 'undefined')
      return
    const update = () => reserve?.(header.clientWidth - slot.clientWidth)
    const observer = new ResizeObserver(update)
    observer.observe(header)
    observer.observe(slot)
    update()
    return {
      destroy: () => observer.disconnect(),
    }
  }

  const headingId = $props.id()
  const dataAttributes = $derived(getDataAttributes(restProps))
  setContext<WorkspaceContext>(workspaceContextKey, {
    get title() {
      return title
    },
  })
</script>

<div class={cn('hai-workspace flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden', className)}>
  {#if title || leading || navigation || actions}
    <header class='flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-1 gap-y-1 border-b border-base-content/10 bg-base-100 px-2 min-[22rem]:gap-x-2 min-[22rem]:px-3 sm:px-4'>
      <div class='flex min-w-0 flex-1 basis-28 items-center gap-1 min-[22rem]:gap-2 sm:basis-32'>
        {#if leading}{@render leading()}{/if}
        <div use:measure class='min-w-0 flex-1'>
          {#if navigation}
            <div class='hai-workspace-navigation min-w-0 overflow-x-auto'>{@render navigation()}</div>
          {/if}
          {#if title}<h1 id={headingId} class={navigation ? 'sr-only' : 'min-w-0 py-1 text-sm font-semibold leading-snug text-balance wrap-anywhere min-[22rem]:text-base'}>{title}</h1>{/if}
        </div>
      </div>
      {#if actions}<div class='ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-0.5 min-[22rem]:gap-1 sm:gap-2'>{@render actions()}</div>{/if}
    </header>
  {/if}
  <main {...dataAttributes} aria-labelledby={title ? headingId : undefined} class='relative flex min-h-0 min-w-0 flex-1 flex-col overflow-auto p-3 sm:p-4'>
    {@render children()}
  </main>
  {#if footer}<footer class='shrink-0 border-t border-base-content/10 px-3 py-1.5 text-center text-xs text-base-content/75 wrap-anywhere sm:px-4'>{@render footer()}</footer>{/if}
</div>

<style>
  .hai-workspace-navigation :global(nav:not(.hai-section-nav)) {
    display: flex;
    gap: .25rem;
    width: max-content;
  }
  .hai-workspace-navigation :global(a:not(.hai-section-link)) {
    display: flex;
    align-items: center;
    min-height: 2.875rem;
    padding-inline: .875rem;
    font-size: .875rem;
    color: color-mix(in srgb, var(--color-base-content) 78%, transparent);
    border-block: 3px solid transparent;
  }
  .hai-workspace-navigation :global(a:not(.hai-section-link):hover) {
    background: var(--color-base-200);
  }
  .hai-workspace-navigation :global(a:not(.hai-section-link)[aria-current='page']) {
    font-weight: 650;
    color: var(--color-base-content);
    border-bottom-color: var(--hai-focus-color, var(--color-primary));
  }
  .hai-workspace-navigation :global(a:not(.hai-section-link):focus-visible) {
    outline-offset: -4px;
  }

  /* 统一同一页标题、查询栏与列表的左右边线。小屏仍按工作区原有窄边距布局。 */
  .hai-workspace:has(:global(.hai-crud-page)) {
    background-color: var(--color-base-100);
  }
  @media (min-width: 64rem) {
    .hai-workspace:has(:global(.hai-crud-page)) > :is(header, main, footer) {
      padding-inline: 1.5rem;
    }
  }
</style>
