<!--
  @component SettingsLayout
  设置页布局场景组件

  借鉴 shadcn-admin 设置页：顶部标题/描述 + 左侧分区导航 + 右侧内容区。
  分区内容由使用方通过 children 提供，导航高亮由 active 控制。

  使用 Svelte 5 Runes ($props, $derived)

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { SettingsLayout } from '@h-ai/ui'
  const props: ComponentProps<typeof SettingsLayout> = { title: '设置', sections: [{ id: 'profile', label: '资料', href: '/settings/profile' }], active: 'profile', children: createRawSnippet(() => ({ render: () => "<p>个人资料设置</p>" })) }
  const component = mount(SettingsLayout, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { ComponentProps, Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import PageHeader from '../../compounds/PageHeader.svelte'
  import SplitPane from '../../compounds/SplitPane.svelte'
  import BareButton from '../../primitives/BareButton.svelte'

  /**
   * 设置页分区导航项；href 直接渲染链接，否则由宿主处理选中事件。
   *
   * @example
   * ```ts
   * import { mount, unmount, createRawSnippet } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { SettingsLayout } from '@h-ai/ui'
   * const props: ComponentProps<typeof SettingsLayout> = { title: '设置', sections: [{ id: 'profile', label: '资料', href: '/settings/profile' }], active: 'profile', children: createRawSnippet(() => ({ render: () => "<p>个人资料设置</p>" })) }
   * const component = mount(SettingsLayout, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  type SettingsSection = {
    id: string
    label: string
    icon?: string
    /** 提供时渲染为链接（SSR 友好），否则触发 onselect */
    href?: string
  }

  const {
    title = '',
    description = '',
    sections = [],
    navigation,
    active = '',
    onselect,
    children,
    headerActions,
    handlePosition = 'center',
    resizable = true,
    class: className = '',
    ...restProps
  }: {
    title?: string
    description?: string
    sections?: SettingsSection[]
    navigation?: Snippet
    active?: string
    onselect?: (id: string) => void
    children?: Snippet
    headerActions?: Snippet
    /** 分栏时的收起按钮位置。 */
    handlePosition?: ComponentProps<typeof SplitPane>['handlePosition']
    /** 是否允许手动调节分栏宽度。 */
    resizable?: boolean
    class?: string
  } & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  function navItemClass(id: string): string {
    return cn(
      'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      id === active
        ? 'bg-base-content/8 text-base-content'
        : 'text-base-content/80 hover:bg-base-content/5 hover:text-base-content',
    )
  }
</script>

<div {...dataAttributes} class={cn('@container flex flex-col space-y-4', className)}>
  <!-- 标题区 -->
  {#if title || description || headerActions}
    <PageHeader {title} {description} actions={headerActions} class='mb-0' />
  {/if}

  {#snippet menu()}
    <!-- 左侧分区导航 -->
    {#if sections.length > 0}
      <aside class='sticky top-4'>
        <nav class='flex gap-1 overflow-x-auto @min-[680px]:flex-col @min-[680px]:overflow-visible'>
          {#each sections as section (section.id)}
            {#if section.href}
              <a href={section.href} class={navItemClass(section.id)} aria-current={section.id === active
                ? 'page'
                : undefined}>
                {#if section.icon}<span class='{section.icon} size-4 shrink-0'></span>{/if}
                <span class='whitespace-nowrap'>{section.label}</span>
              </a>
            {:else}
              <BareButton type='button' class={navItemClass(section.id)} onclick={() => onselect?.(section.id)}>
                {#if section.icon}<span class='{section.icon} size-4 shrink-0'></span>{/if}
                <span class='whitespace-nowrap'>{section.label}</span>
              </BareButton>
            {/if}
          {/each}
        </nav>
      </aside>
    {/if}

  {/snippet}
  <SplitPane class='grow' {handlePosition} {resizable} first={navigation ?? (sections.length ? menu : undefined)} width={208} minSecond={320}>
    <!-- 内容区 -->
    <div class='min-w-0 space-y-5'>
      {#if children}
        {@render children()}
      {/if}
    </div>
  </SplitPane>
</div>
