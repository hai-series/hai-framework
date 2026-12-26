<!--
  @component InfiniteScroll
  @h-ai/ui — InfiniteScroll（无限滚动 / 上拉加载更多）

  用法：
  <InfiniteScroll onloadmore={async () => await loadNextPage()} hasMore={hasMoreData}>
    {#each items as item}
      <div>{item.name}</div>
    {/each}
  </InfiniteScroll>

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { InfiniteScroll } from '@h-ai/ui'
  const props: ComponentProps<typeof InfiniteScroll> = { hasMore: false, children: createRawSnippet(() => ({ render: () => "<p>已经加载全部记录。</p>" })) }
  const component = mount(InfiniteScroll, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  /**
   * InfiniteScroll 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount, createRawSnippet } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { InfiniteScroll } from '@h-ai/ui'
   * const props: ComponentProps<typeof InfiniteScroll> = { hasMore: false, children: createRawSnippet(() => ({ render: () => "<p>已经加载全部记录。</p>" })) }
   * const component = mount(InfiniteScroll, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 加载更多回调 */
    onloadmore?: () => Promise<void>
    /** 是否还有更多数据 */
    hasMore?: boolean
    /** 滚动时距列表末尾的触发距离（px）。 */
    threshold?: number
    /** 是否禁用 */
    disabled?: boolean
    /** 加载中文本 */
    loadingText?: string
    /** 无更多数据文本 */
    noMoreText?: string
    /** 额外 CSS 类 */
    class?: string
    /** 列表内容 */
    children: Snippet
  }

  const {
    onloadmore,
    hasMore = true,
    threshold = 100,
    disabled = false,
    loadingText,
    noMoreText,
    class: className,
    children,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  let loading = $state(false)
  let containerRef: HTMLDivElement | undefined = $state()

  let failed = $state(false)

  async function checkAndLoad(event: Event) {
    if (loading || disabled || !hasMore || !containerRef || !onloadmore)
      return

    const document = containerRef.ownerDocument
    const scroller = event.target
    if (scroller !== document && !(scroller instanceof Element && scroller.contains(containerRef)))
      return

    const { scrollTop, scrollHeight, clientHeight } = containerRef
    if (scrollHeight - scrollTop - clientHeight > threshold)
      return

    if (scroller !== containerRef) {
      const view = document.defaultView
      if (!view)
        return

      const { top, bottom } = containerRef.getBoundingClientRect()
      let visibleTop = 0
      let visibleBottom = view.innerHeight
      if (scroller instanceof Element) {
        const scrollTopEdge = scroller.getBoundingClientRect().top + scroller.clientTop
        visibleTop = Math.max(0, scrollTopEdge)
        visibleBottom = Math.min(visibleBottom, scrollTopEdge + scroller.clientHeight)
      }
      if (bottom <= visibleTop || top >= visibleBottom || bottom - visibleBottom > threshold)
        return
    }

    if (!failed)
      await loadNext()
  }

  // 无可滚动空间时用同一个入口手动加载。失败后只接受主动重试。
  async function loadNext() {
    if (loading || disabled || !hasMore || !onloadmore)
      return
    loading = true
    failed = false
    try {
      await onloadmore()
    }
    catch {
      failed = true
    }
    finally {
      loading = false
    }
  }

  $effect(() => {
    if (!containerRef || disabled || !hasMore || !onloadmore)
      return

    // 元素滚动事件不冒泡，捕获阶段同时覆盖列表本身、父容器和文档。
    const document = containerRef.ownerDocument
    document.addEventListener('scroll', checkAndLoad, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', checkAndLoad, true)
  })
</script>

<div {...dataAttributes}
     bind:this={containerRef}
     class={cn('overflow-y-auto', className)}
     role='feed'
     aria-busy={loading}
>
  {@render children()}

  <!-- 底部状态 -->
  <div class='flex items-center justify-center py-4 text-sm text-base-content/80'>
    {#if loading}
      <span class='loading loading-spinner loading-sm mr-2'></span>
      {loadingText ?? uiM('common_loading')}
    {:else if !hasMore}
      {noMoreText ?? uiM('feed_end')}
    {:else if onloadmore && !disabled}
      {#if failed}<span role='alert'>{uiM('feed_failed')}</span>{/if}
      <button class='btn btn-ghost hai-fg-primary' type='button' onclick={loadNext}>
        {failed
          ? uiM('crud_retry')
          : uiM('feed_more')}
      </button>
    {/if}
  </div>
</div>
