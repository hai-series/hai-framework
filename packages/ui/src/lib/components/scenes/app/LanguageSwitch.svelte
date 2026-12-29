<!--
  @component LanguageSwitch
  语言切换下拉组件，支持多语言切换。

  @prop {string} currentLanguage - 当前语言代码（BCP 47 格式，如 'zh-CN', 'en-US'）
  @prop {Language[]} languages - 可选语言列表
  @prop {function} onchange - 语言变更回调，传入选中的语言代码

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { LanguageSwitch } from '@h-ai/ui'
  const props: ComponentProps<typeof LanguageSwitch> = { currentLanguage: 'zh-CN', languages: [{ value: 'zh-CN', label: '中文' }, { value: 'en-US', label: 'English' }] }
  const component = mount(LanguageSwitch, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../types.js'
  import { uiM } from '../../../messages.js'
  import { getDataAttributes } from '../../../utils.js'
  import { createSelectorMenu } from './selector-menu.svelte.js'

  /**
   * 语言选择器候选项；value 使用应用实际支持的 locale 代码。
   *
   * @example 模块内部上下文
   * ```ts
   * const example: Language = { value: 'zh-CN', label: '中文' }
   * ```
   */
  interface Language {
    value: string
    label: string
    flag?: string
  }

  /**
   * LanguageSwitch 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { LanguageSwitch } from '@h-ai/ui'
   * const props: ComponentProps<typeof LanguageSwitch> = { currentLanguage: 'zh-CN', languages: [{ value: 'zh-CN', label: '中文' }, { value: 'en-US', label: 'English' }] }
   * const component = mount(LanguageSwitch, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 当前语言代码（BCP 47 格式） */
    currentLanguage?: string
    /** 可选语言列表 */
    languages?: Language[]
    /** 语言变更回调 */
    onchange?: (lang: string) => void
    /** 下拉菜单水平对齐方式 */
    align?: 'start' | 'end'
    /** 紧凑模式：仅显示图标，适用于移动端头部 */
    compact?: boolean
    /** 自定义类名 */
    class?: string
  }

  const {
    currentLanguage = 'zh-CN',
    languages = [
      { value: 'zh-CN', label: '简体中文', flag: 'CN' },
      { value: 'en-US', label: 'English', flag: 'US' },
      { value: 'ja-JP', label: '日本語', flag: 'JP' },
    ],
    onchange,
    align = 'end',
    compact = false,
    class: className = '',
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const menu = createSelectorMenu()
  const menuId = $props.id()

  const currentLangInfo = $derived(
    languages.find(l => l.value === currentLanguage),
  )

  function selectLanguage(lang: string) {
    if (lang !== currentLanguage) {
      onchange?.(lang)
    }
    menu.close()
  }
</script>

<div {...dataAttributes} bind:this={menu.container} class='dropdown {align === 'end'
  ? 'dropdown-end'
  : ''} {menu.open ? 'dropdown-open' : ''} {className}'>
  <button
    type='button'
    class='btn btn-ghost {compact ? 'btn-sm btn-square' : 'btn-sm gap-2 min-w-fit'}'
    onclick={menu.toggle}
    onkeydown={menu.keydown}
    aria-expanded={menu.open}
    aria-controls={menuId}
    aria-label={uiM('language_switch_label')}
  >
    <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4 shrink-0' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'>
      <path d='M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129' />
    </svg>
    {#if !compact}
      {#if currentLangInfo?.flag}
        <span class='shrink-0 text-xs'>{currentLangInfo.flag}</span>
      {/if}
      <span class='text-sm whitespace-nowrap'>{currentLangInfo?.label ?? currentLanguage}</span>
      <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4 shrink-0 opacity-50' viewBox='0 0 20 20' fill='currentColor'>
        <path fill-rule='evenodd' d='M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z' clip-rule='evenodd' />
      </svg>
    {/if}
  </button>

  {#if menu.open}
    <div id={menuId} class='dropdown-content z-50 mt-1.5 w-44 max-w-[calc(100vw-2rem)] max-h-[65dvh] overflow-y-auto overscroll-contain rounded-box border border-base-content/10 bg-base-100 p-2 shadow-(--shadow-float)'>
      {#each languages as lang (lang.value)}
        <button
          type='button'
          class='flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors pointer-coarse:min-h-11 {lang.value === currentLanguage
            ? 'bg-primary/10 hai-fg-primary'
            : 'hover:bg-base-200'}'
          onclick={() => selectLanguage(lang.value)}
          onkeydown={menu.keydown}
          aria-pressed={lang.value === currentLanguage}
        >
          {#if lang.flag}
            <span class='shrink-0 text-xs font-medium text-base-content/80'>{lang.flag}</span>
          {/if}
          <span class='min-w-0 wrap-anywhere'>{lang.label}</span>
          {#if lang.value === currentLanguage}
            <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4 ml-auto shrink-0' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'>
              <path d='M5 13l4 4L19 7' />
            </svg>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>
