<!--
  @component Timeline
  =============================================================================
  @h-ai/ui - Timeline 组件
  =============================================================================
  时间线组件，支持垂直/水平方向、多种样式变体

  使用 Svelte 5 Runes ($props, $derived)
  使用 DaisyUI timeline 类
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Timeline } from '@h-ai/ui'
  const props: ComponentProps<typeof Timeline> = { items: [{ id: 'created', title: '已创建', time: '2026-01-01', completed: true }] }
  const component = mount(Timeline, { target: document.body, props })
  await unmount(component)
  ```
-->

<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import type { TimelineItem } from './timeline-types.js'
  import { cn, getDataAttributes } from '../../utils.js'

  /**
   * Timeline 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { Timeline } from '@h-ai/ui'
   * const props: ComponentProps<typeof Timeline> = { items: [{ id: 'created', title: '已创建', time: '2026-01-01', completed: true }] }
   * const component = mount(Timeline, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 时间线项数据 */
    items: TimelineItem[]
    /** 方向 */
    direction?: 'vertical' | 'horizontal'
    /** 是否响应式（小屏垂直，大屏水平） */
    responsive?: boolean
    /** 内容位置 */
    position?: 'start' | 'end' | 'alternate'
    /** 是否紧凑模式 */
    compact?: boolean
    /** 是否使用盒子样式 */
    boxed?: boolean
    /** 图标对齐方式 */
    snapIcon?: boolean
    /** 自定义类名 */
    class?: string
    /** 自定义项渲染 */
    children?: Snippet<[TimelineItem, number]>
  }

  const {
    items,
    direction = 'vertical',
    responsive = false,
    position = 'end',
    compact = false,
    boxed = false,
    snapIcon = false,
    class: className = '',
    children,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const timelineClass = $derived(
    cn(
      'timeline max-w-full text-sm [overflow-wrap:anywhere]',
      direction === 'vertical' && 'timeline-vertical',
      direction === 'horizontal' && 'timeline-horizontal',
      responsive && 'timeline-vertical lg:timeline-horizontal',
      compact ? 'timeline-compact' : '[&>li]:min-h-12',
      snapIcon && 'timeline-snap-icon',
      className,
    ),
  )

  function getColorClass(color?: string): string {
    const colorMap: Record<string, string> = {
      primary: 'bg-primary text-primary-content',
      secondary: 'bg-secondary text-secondary-content',
      accent: 'bg-accent text-accent-content',
      success: 'bg-success text-success-content',
      warning: 'bg-warning text-warning-content',
      error: 'bg-error text-error-content',
      info: 'bg-info text-info-content',
    }
    return colorMap[color || 'default'] || 'bg-base-content text-base-100'
  }

  function getLineColorClass(item: TimelineItem): string {
    // 共用静态颜色类，确保构建时能扫描到非默认连线颜色。
    return item.completed
      ? getColorClass(item.color ?? 'primary')
      : ''
  }

  function shouldShowStart(index: number): boolean {
    if (position === 'start')
      return true
    if (position === 'alternate')
      return index % 2 === 0
    return false
  }

  function shouldShowEnd(index: number): boolean {
    if (position === 'end')
      return true
    if (position === 'alternate')
      return index % 2 === 1
    return false
  }
</script>

<ul {...dataAttributes} class={timelineClass}>
  {#each items as item, index (item.id)}
    <li>
      <!-- 前置连线 -->
      {#if index > 0}
        <hr class={getLineColorClass(items[index - 1])} />
      {/if}

      <!-- 开始位置内容 -->
      {#if position !== 'end' && shouldShowStart(index)}
        <div class={cn('timeline-start', boxed && 'timeline-box')}>
          {#if children}
            {@render children(item, index)}
          {:else}
            {#if item.time}
              <time class='text-xs tabular-nums text-base-content/80'>{item.time}</time>
            {/if}
            <div class='font-semibold'>{item.title}</div>
            {#if item.description}
              <p class='mt-1 text-sm leading-relaxed text-base-content/80'>{item.description}</p>
            {/if}
          {/if}
        </div>
      {:else if item.time && position === 'end'}
        <div class='timeline-start text-xs tabular-nums text-base-content/80'>
          {item.time}
        </div>
      {/if}

      <!-- 中间图标 -->
      <div class='timeline-middle mx-1.5'>
        {#if item.icon}
          <span class={cn(
            'flex h-6 w-6 items-center justify-center rounded-full text-sm',
            getColorClass(item.color),
          )}>
            {item.icon}
          </span>
        {:else}
          <span class={cn(
            'flex size-3 rounded-full ring-2 ring-base-100',
            item.completed
              ? getColorClass(item.color)
              : 'border-2 border-base-content/35 bg-base-100',
          )}></span>
        {/if}
      </div>

      <!-- 结束位置内容 -->
      {#if position !== 'start' && shouldShowEnd(index)}
        <div class={cn('timeline-end', boxed && 'timeline-box')}>
          {#if children}
            {@render children(item, index)}
          {:else}
            {#if item.time && position === 'alternate'}
              <time class='text-xs tabular-nums text-base-content/80'>{item.time}</time>
            {/if}
            <div class='font-semibold'>{item.title}</div>
            {#if item.description}
              <p class='mt-1 text-sm leading-relaxed text-base-content/80'>{item.description}</p>
            {/if}
          {/if}
        </div>
      {/if}

      <!-- 后置连线 -->
      {#if index < items.length - 1}
        <hr class={getLineColorClass(item)} />
      {/if}
    </li>
  {/each}
</ul>
