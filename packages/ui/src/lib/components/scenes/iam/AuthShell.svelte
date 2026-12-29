<!--
  @component AuthShell
  认证页布局场景组件

  借鉴 shadcn-admin sign-in / sign-in-2：支持居中卡片（card）与左右分栏（split）两种布局。
  品牌区、标题、副标题、表单内容由使用方提供。

  使用 Svelte 5 Runes ($props, $derived)

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { AuthShell } from '@h-ai/ui'
  const props: ComponentProps<typeof AuthShell> = { variant: 'card', title: '登录', subtitle: '欢迎回来', children: createRawSnippet(() => ({ render: () => "<p>在此放置登录或注册表单。</p>" })) }
  const component = mount(AuthShell, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { ComponentProps, Snippet } from 'svelte'
  import type { DataAttributes } from '../../../types.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import SplitPane from '../../compounds/SplitPane.svelte'

  const {
    variant = 'card',
    title = '',
    embedded = false,
    subtitle = '',
    brandTitle = '',
    brandText = '',
    logoUrl,
    illustrationUrl,
    logo,
    illustration,
    description,
    highlights,
    brand,
    footer,
    children,
    handlePosition = 'hidden',
    resizable = true,
    class: className = '',
    ...restProps
  }: {
    /** 布局形态：'card'（居中卡片，默认）或 'split'（左右分栏） */
    variant?: 'card' | 'split'
    /** 嵌入已有弹窗/布局，只渲染表单内容。 */
    embedded?: boolean
    /** 表单区标题 */
    title?: string
    /** 表单区副标题 */
    subtitle?: string
    /** split 模式品牌区主标题 */
    brandTitle?: string
    /** split 模式品牌区描述文案 */
    brandText?: string
    /** 配置形式的 Logo 与配图；插槽优先。 */
    logoUrl?: string
    illustrationUrl?: string
    /** 顶部 Logo 插槽 */
    logo?: Snippet
    /** split 模式品牌区插图（如大图/海报） */
    illustration?: Snippet
    /** split 模式品牌区描述区（覆盖 brandText） */
    description?: Snippet
    /** split 模式品牌区重点信息（如卖点列表） */
    highlights?: Snippet
    /** split 模式品牌区自定义插槽（覆盖 brandTitle/brandText） */
    brand?: Snippet
    /** 底部插槽（如注册/登录切换链接） */
    footer?: Snippet
    /** 表单内容 */
    children?: Snippet
    /** 分栏时的收起按钮位置。 */
    handlePosition?: ComponentProps<typeof SplitPane>['handlePosition']
    /** 是否允许手动调节分栏宽度。 */
    resizable?: boolean
    class?: string
  } & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const isSplit = $derived(variant === 'split' && !!(brand || illustration || illustrationUrl || description || highlights))
  // split 模式下品牌区已展示 Logo，表单区仅在小屏展示，避免桌面端重复
  let collapsed = $state<'first' | 'second' | 'none'>('none')
  const logoWrapClass = $derived(isSplit && collapsed !== 'first'
    ? 'mb-6 flex justify-center @min-[800px]:hidden'
    : 'mb-6 flex justify-center')
</script>

{#snippet formPanel()}
  <div {...dataAttributes} class='flex w-full min-w-0 max-w-sm flex-col wrap-anywhere'>
    {#if !logo && !logoUrl && brandTitle && brandTitle !== title}
      <p class={`${logoWrapClass} text-sm font-medium text-base-content/80`}>{brandTitle}</p>
    {/if}
    {#if logo || logoUrl}
      <div class={logoWrapClass}>{#if logo}{@render logo()}{:else}<img src={logoUrl} alt={brandTitle || title} class='h-12 max-w-full object-contain' />{/if}</div>
    {/if}
    {#if title}
      <h1 class='text-center text-2xl font-semibold tracking-tight text-base-content'>{title}</h1>
    {/if}
    {#if !isSplit && brandText && brandText !== subtitle}
      <p class='mt-2 text-center text-sm text-base-content/80'>{brandText}</p>
    {/if}
    {#if subtitle}
      <p class='mt-2 text-center text-sm text-base-content/80'>{subtitle}</p>
    {/if}
    <div class='mt-7'>
      {#if children}{@render children()}{/if}
    </div>
    {#if footer}
      <div class='mt-6 text-center text-sm text-base-content/80'>{@render footer()}</div>
    {/if}
  </div>
{/snippet}

{#if embedded}
  <div {...dataAttributes} class={className}>{#if children}{@render children()}{/if}</div>
{:else if isSplit}
  <SplitPane {handlePosition} {resizable} class={cn('hai-auth-split @container min-h-dvh', className)} ratio={0.5} minFirst={280} minSecond={360} breakpoint={800} compact='second' bind:collapsed>
    {#snippet first()}
      <!-- 品牌区 -->
      <div class='auth-brand relative flex min-w-0 flex-1 overflow-hidden bg-primary p-8 text-primary-content xl:p-14'>
        {#if brand}
          {@render brand()}
        {:else}
          <div class='relative mx-auto flex min-w-0 max-w-xl flex-1 flex-col justify-center gap-10 wrap-anywhere'>
            <div class='space-y-6'>
              {#if logo}
                <div>{@render logo()}</div>
              {:else if logoUrl}
                <img src={logoUrl} alt={brandTitle || title} class='h-12 max-w-full self-start object-contain' />
              {/if}
              {#if illustration}
                <div class='overflow-hidden rounded-2xl border border-primary-content/15 bg-primary-content/5 p-2'>
                  {@render illustration()}
                </div>
              {:else if illustrationUrl}
                <img src={illustrationUrl} alt='' class='max-h-96 w-full rounded-2xl object-contain' />
              {/if}
            </div>

            <div class='space-y-4'>
              {#if brandTitle}
                <h2 class='text-3xl font-semibold leading-tight tracking-tight text-balance xl:text-4xl'>{brandTitle}</h2>
              {/if}
              {#if description}
                <div class='max-w-prose leading-relaxed text-primary-content'>
                  {@render description()}
                </div>
              {:else if brandText}
                <p class='max-w-prose leading-relaxed text-primary-content'>{brandText}</p>
              {/if}
            </div>

            {#if highlights}
              <div class='max-w-prose leading-relaxed text-primary-content'>
                {@render highlights()}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/snippet}
    <!-- 表单区 -->
    <div class='flex min-w-0 flex-1 items-center justify-center bg-base-100/65 px-5 py-8 sm:px-8 lg:p-12'>
      {@render formPanel()}
    </div>
  </SplitPane>
{:else}
  <div class={cn('flex min-h-dvh items-center justify-center bg-base-200/65 px-3 py-16 sm:px-6', className)}>
    <div class='flex w-full min-w-0 max-w-md justify-center rounded-2xl border border-base-content/10 bg-base-100 p-5 shadow-(--shadow-lifted) sm:p-8'>
      {@render formPanel()}
    </div>
  </div>
{/if}

<style>
  /* 首屏还没有容器测量值，先按与 SplitPane 相同的断点留出完整表单宽度。 */
  @container (width < 800px) {
    :global(.hai-auth-split[data-layout='split'] > :not(:last-child)) { display: none; }
    :global(.hai-auth-split[data-layout='split'] > :last-child) { grid-column: 1 / -1; }
  }

  .auth-brand {
    background-image:
      radial-gradient(ellipse at 100% 0%, color-mix(in oklab, currentColor 13%, transparent), transparent 64%),
      radial-gradient(color-mix(in oklab, currentColor 12%, transparent) 1px, transparent 1px);
    background-size: auto, 24px 24px;
  }
</style>
