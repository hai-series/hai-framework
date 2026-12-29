<!--
  @component ThemeSelector
  主题选择器组件，支持内置主题集合的选择和预览。

  @prop {string} currentTheme - 当前主题
  @prop {function} onchange - 主题变更回调
  @prop {boolean} showPreview - 是否显示主题预览
  @prop {boolean} grouped - 是否按分组显示
  @prop {readonly string[]} themeIds - 可选的内置主题 ID，省略时显示全部内置主题

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { ThemeSelector } from '@h-ai/ui'
  const props: ComponentProps<typeof ThemeSelector> = { currentTheme: 'light', grouped: true }
  const component = mount(ThemeSelector, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { ThemeInfo } from '../../../theme-config.js'
  import type { DataAttributes } from '../../../types.js'
  import { onMount } from 'svelte'
  import { uiM } from '../../../messages.js'
  import { THEME_GROUPS, THEMES } from '../../../theme-config.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import { createSelectorMenu } from './selector-menu.svelte.js'

  /**
   * ThemeSelector 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { ThemeSelector } from '@h-ai/ui'
   * const props: ComponentProps<typeof ThemeSelector> = { currentTheme: 'light', grouped: true }
   * const component = mount(ThemeSelector, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    currentTheme?: string
    /** 选择主题按钮的 aria-label */
    selectLabel?: string
    onchange?: (theme: string) => void
    showPreview?: boolean
    /** 下拉菜单水平对齐方式 */
    align?: 'start' | 'end'
    /** 紧凑模式：仅显示预览色块，适用于移动端头部 */
    compact?: boolean
    grouped?: boolean
    /** 仅显示这些内置主题；省略时显示全部内置主题。 */
    themeIds?: readonly string[]
    class?: string
  }

  const {
    currentTheme = 'light',
    selectLabel,
    onchange,
    showPreview = true,
    align = 'end',
    compact = false,
    grouped = true,
    themeIds,
    class: className = '',
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const displaySelectLabel = $derived(selectLabel ?? uiM('theme_selector_label'))
  const menuId = $props.id()

  // SSR 先渲染按钮，等客户端绑定点击和键盘事件后再启用。
  let ready = $state(false)
  onMount(() => {
    ready = true
  })
  const menu = createSelectorMenu()

  const currentInfo = $derived(
    THEMES.find(t => t.id === currentTheme) ?? THEMES[0],
  )
  const availableThemes = $derived(themeIds
    ? THEMES.filter(theme => themeIds.includes(theme.id))
    : THEMES)
  const availableGroups = $derived(themeIds
    ? THEME_GROUPS.map(group => ({
      ...group,
      themes: group.themes.filter(theme => themeIds.includes(theme.id)),
    })).filter(group => group.themes.length > 0)
    : THEME_GROUPS)

  function selectTheme(themeId: string) {
    onchange?.(themeId)
    menu.close()
  }

  function themeName(theme: ThemeInfo): string {
    return theme.id === 'high-contrast'
      ? uiM('theme_high_contrast')
      : theme.id === 'formal'
      ? uiM('theme_formal')
      : theme.id === 'eye-care'
      ? uiM('theme_eye_care')
      : theme.id === 'liquid-glass'
      ? uiM('theme_liquid_glass')
      : theme.name
  }
</script>

{#snippet swatch(theme: ThemeInfo)}
  <span aria-hidden='true' class='size-5 shrink-0 rounded-full ring-1 ring-inset ring-base-content/20'
        style:background={`linear-gradient(135deg, ${theme.bgColor} 48%, ${theme.primaryColor} 50%)`}></span>
{/snippet}

{#snippet options(themes: ThemeInfo[])}
  {#each themes as theme (theme.id)}
    <button
      type='button'
      class='flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-base-200 aria-pressed:bg-primary/10 aria-pressed:font-semibold pointer-coarse:min-h-11'
      onclick={() => selectTheme(theme.id)}
      onkeydown={menu.keydown}
      data-theme-option={theme.id}
      aria-pressed={theme.id === currentTheme}
    >
      {@render swatch(theme)}
      <span class='min-w-0 wrap-anywhere'>{themeName(theme)}</span>
      {#if theme.id === currentTheme}
        <span class='icon-[tabler--check] ml-auto size-4 shrink-0 hai-fg-primary' aria-hidden='true'></span>
      {/if}
    </button>
  {/each}
{/snippet}

<div {...dataAttributes} bind:this={menu.container} class={cn('dropdown', align === 'end'
  ? 'dropdown-end'
  : '', menu.open ? 'dropdown-open' : '', className)}>
  <button
    type='button'
    disabled={!ready || availableThemes.length === 0}
    class='btn btn-ghost {compact ? 'btn-sm btn-square' : 'gap-2'}'
    onclick={menu.toggle}
    onkeydown={menu.keydown}
    aria-label={displaySelectLabel}
    aria-expanded={menu.open}
    aria-controls={menuId}
  >
    <!-- 当前主题预览 -->
    {#if showPreview && currentInfo}
      {@render swatch(currentInfo)}
    {:else if compact}
      <span class='icon-[tabler--palette] size-5' aria-hidden='true'></span>
    {/if}
    {#if !compact}
      <span class='text-sm'>{themeName(currentInfo)}</span>
      <!-- 下拉箭头 -->
      <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'>
        <path stroke-linecap='round' stroke-linejoin='round' d='M19 9l-7 7-7-7' />
      </svg>
    {/if}
  </button>

  {#if menu.open}
    <div id={menuId} class='dropdown-content z-50 mt-1.5 max-h-[min(29rem,65dvh)] w-52 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain rounded-box border border-base-content/10 bg-base-100 p-2 shadow-(--shadow-float)'>
      {#if grouped}
        {#each availableGroups as group (group.nameKey)}
          <div class='not-first:mt-2 not-first:border-t not-first:border-base-content/10 not-first:pt-2'>
            <div class='px-2.5 py-1.5 text-xs font-semibold text-base-content/75'>{uiM(group.nameKey)}</div>
            {@render options(group.themes)}
          </div>
        {/each}
      {:else}
        {@render options(availableThemes)}
      {/if}
    </div>
  {/if}
</div>
