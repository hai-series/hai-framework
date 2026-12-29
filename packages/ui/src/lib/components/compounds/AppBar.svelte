<!--
  @component AppBar
  @h-ai/ui — AppBar（顶部应用栏，支持安全区域）

  用法：
  <AppBar title="首页">
    {#snippet leading()}<BackButton />{/snippet}
    {#snippet trailing()}<Avatar />{/snippet}
  </AppBar>

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { AppBar } from '@h-ai/ui'
  const props: ComponentProps<typeof AppBar> = { title: '设置', safeArea: true }
  const component = mount(AppBar, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import { cn, getDataAttributes } from '../../utils.js'

  /**
   * AppBar 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { AppBar } from '@h-ai/ui'
   * const props: ComponentProps<typeof AppBar> = { title: '设置', safeArea: true }
   * const component = mount(AppBar, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 标题文本 */
    title?: string
    /** 是否适配顶部安全区域 */
    safeArea?: boolean
    /** 是否固定在顶部 */
    fixed?: boolean
    /** 额外 CSS 类 */
    class?: string
    /** 左侧内容（返回按钮等） */
    leading?: Snippet
    /** 右侧内容（操作按钮等） */
    trailing?: Snippet
    /** 自定义标题区域 */
    children?: Snippet
  }

  const {
    title,
    safeArea = true,
    fixed = true,
    class: className,
    leading,
    trailing,
    children,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

<header {...dataAttributes}
        class={cn(
          'flex min-w-0 shrink-0 items-center gap-2 h-14 px-3 bg-base-100 border-b border-base-content/10 sm:px-4',
          safeArea && 'hai-safe-top h-[calc(3.5rem+var(--hai-safe-area-top,0px))]',
          fixed && 'fixed top-0 left-0 right-0 z-40',
          className,
        )}
>
  <!-- 左侧 -->
  {#if leading}
    <div class='flex min-w-0 items-center'>{@render leading()}</div>
  {/if}

  <!-- 标题区域 -->
  <div class='min-w-0 flex-1 truncate text-start text-lg font-semibold tracking-tight only:text-center'>
    {#if children}
      {@render children()}
    {:else if title}
      {title}
    {/if}
  </div>

  <!-- 右侧 -->
  {#if trailing}
    <div class='flex min-w-0 items-center justify-end'>{@render trailing()}</div>
  {/if}
</header>

<!-- 占位区域（fixed 模式下避免内容被遮挡） -->
{#if fixed}
  <div class={cn('h-14 shrink-0', safeArea && 'hai-safe-top h-[calc(3.5rem+var(--hai-safe-area-top,0px))]')}></div>
{/if}
