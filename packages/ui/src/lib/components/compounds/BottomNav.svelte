<!--
  @component BottomNav
  @h-ai/ui — BottomNav（底部导航栏）

  用法：
  <BottomNav items={navItems} active="home" onchange={(id) => goto(`/${id}`)} />

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { BottomNav } from '@h-ai/ui'
  const props: ComponentProps<typeof BottomNav> = { items: [{ id: 'home', label: '首页', iconClass: 'icon-[tabler--home]' }], active: 'home', maxWidth: 'lg' }
  const component = mount(BottomNav, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../types.js'
  import type { BottomNavItem } from './bottom-nav-types.js'
  import { onMount } from 'svelte'
  import { cn, getDataAttributes } from '../../utils.js'

  // eslint-disable-next-line no-import-assign -- type re-export
  export type { BottomNavItem }

  /**
   * 底部导航的内容宽度预设；none 取消预设宽度约束。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { BottomNav } from '@h-ai/ui'
   * const props: ComponentProps<typeof BottomNav> = { items: [{ id: 'home', label: '首页', iconClass: 'icon-[tabler--home]' }], active: 'home', maxWidth: 'lg' }
   * const component = mount(BottomNav, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  type BottomNavMaxWidth = 'sm' | 'md' | 'lg' | 'xl' | 'none'

  const MAX_WIDTH_CLASS: Record<BottomNavMaxWidth, string> = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    none: '',
  }

  /**
   * BottomNav 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { BottomNav } from '@h-ai/ui'
   * const props: ComponentProps<typeof BottomNav> = { items: [{ id: 'home', label: '首页', iconClass: 'icon-[tabler--home]' }], active: 'home', maxWidth: 'lg' }
   * const component = mount(BottomNav, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 导航项列表 */
    items: BottomNavItem[]
    /** 当前激活项 ID */
    active?: string
    /** 切换回调 */
    onchange?: (id: string) => void
    /** 是否适配底部安全区域 */
    safeArea?: boolean
    /** 是否将 fixed 导航居中，适用于移动端仿真器/桌面预览中的窄屏壳 */
    centered?: boolean
    /** fixed 导航最大宽度，centered=true 时生效 */
    maxWidth?: BottomNavMaxWidth
    /** 额外 CSS 类 */
    class?: string
  }

  const {
    items,
    active,
    onchange,
    safeArea = true,
    centered = false,
    maxWidth = 'none',
    class: className,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const constrained = $derived(centered && maxWidth !== 'none')

  // 服务端已渲染导航时，先等待客户端绑定事件，避免提前点击丢失。
  let ready = $state(false)
  onMount(() => {
    ready = true
  })
</script>

<nav {...dataAttributes}
     class={cn(
       'fixed bottom-0 bg-base-100 border-t border-base-content/10 z-40',
       constrained ? 'left-1/2 right-auto w-full -translate-x-1/2' : 'left-0 right-0',
       constrained && MAX_WIDTH_CLASS[maxWidth],
       safeArea && 'hai-safe-bottom',
       className,
     )}
>
  <div class='flex h-16 items-center justify-around gap-1 px-1'>
    {#each items as item (item.id)}
      <button
        type='button'
        disabled={!ready}
        aria-current={item.id === active
          ? 'page'
          : undefined}
        class={cn(
          'relative flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg transition-colors focus-visible:-outline-offset-2',
          'hai-no-select',
          item.id === active
            ? 'hai-fg-primary font-semibold'
            : 'text-base-content/75 hover:text-base-content',
        )}
        onclick={() => onchange?.(item.id)}
      >
        <!-- 图标 -->
        <div class={cn('relative grid h-8 w-14 max-w-full place-items-center rounded-full transition-colors', item.id === active && 'bg-primary/12')}>
          {#if item.icon}
            {@render item.icon()}
          {:else if item.iconClass}
            <span class='{item.iconClass} w-6 h-6'></span>
          {/if}
          {#if item.badge && item.badge > 0}
            <span class='absolute top-0 right-0 badge badge-error badge-xs text-[10px] min-w-4 h-4'>
              {item.badge > 99
                ? '99+'
                : item.badge}
            </span>
          {/if}
        </div>
        <!-- 文本 -->
        <span class='max-w-full text-center text-xs leading-tight wrap-anywhere'>{item.label}</span>
      </button>
    {/each}
  </div>
</nav>

<!-- 占位（避免内容被遮挡） -->
<div class={cn('box-content h-16 shrink-0 border-t border-transparent', safeArea && 'hai-safe-bottom')}></div>
