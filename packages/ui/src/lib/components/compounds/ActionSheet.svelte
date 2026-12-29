<!--
  @component ActionSheet
  @h-ai/ui — ActionSheet（底部操作菜单）

  用法：
  <ActionSheet
    open={showActions}
    items={[
      { id: 'edit', label: '编辑' },
      { id: 'delete', label: '删除', destructive: true },
    ]}
    onselect={(id) => handleAction(id)}
    onclose={() => showActions = false}
  />

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { ActionSheet } from '@h-ai/ui'
  const props: ComponentProps<typeof ActionSheet> = { open: true, items: [{ id: 'remove', label: '删除', destructive: true }] }
  const component = mount(ActionSheet, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../types.js'
  import type { ActionSheetItem } from './action-sheet-types.js'
  import { focusDialog, handleDialogKeydown } from '../../internal/dialog-focus.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  // eslint-disable-next-line no-import-assign -- type re-export
  export type { ActionSheetItem }

  /**
   * ActionSheet 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { ActionSheet } from '@h-ai/ui'
   * const props: ComponentProps<typeof ActionSheet> = { open: true, items: [{ id: 'remove', label: '删除', destructive: true }] }
   * const component = mount(ActionSheet, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 是否显示 */
    open?: boolean
    /** 操作列表 */
    items: ActionSheetItem[]
    /** 标题 */
    title?: string
    /** 取消按钮文字 */
    cancelText?: string
    /** 选择回调 */
    onselect?: (id: string) => void
    /** 关闭回调 */
    onclose?: () => void
    /** 额外 CSS 类 */
    class?: string
  }

  const {
    open = false,
    items,
    title,
    cancelText,
    onselect,
    onclose,
    class: className,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  let panel = $state<HTMLDivElement>()

  $effect(() => {
    if (open && panel)
      return focusDialog(panel)
    return undefined
  })

  function handleSelect(id: string) {
    onselect?.(id)
    onclose?.()
  }
</script>

{#if open}
  <!-- 遮罩层 -->
  <div {...dataAttributes}
       class='fixed inset-0 z-50 bg-black/40 transition-opacity'
       role='button'
       tabindex='-1'
       onclick={onclose}
       onkeydown={e => e.key === 'Escape' && onclose?.()}
  ></div>

  <!-- 操作面板 -->
  <div
    bind:this={panel}
    role='dialog'
    aria-modal='true'
    aria-label={title || uiM('data_table_actions')}
    tabindex='-1'
    onkeydown={event => panel && handleDialogKeydown(event, panel, onclose)}
    class={cn(
      'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-xl flex-col rounded-t-2xl bg-base-100 shadow-(--shadow-overlay) hai-safe-bottom',
      'motion-safe:animate-[slideUp_0.2s_ease-out]',
      className,
    )}
  >
    {#if title}
      <div class='border-b border-base-content/10 px-5 py-4 text-center text-sm font-semibold wrap-anywhere text-base-content/85'>
        {title}
      </div>
    {/if}

    <div class='min-h-0 overflow-y-auto overscroll-contain p-2'>
      {#each items as item (item.id)}
        <button
          type='button'
          class={cn(
            'min-h-12 w-full rounded-field px-3 py-3 text-center text-base wrap-anywhere transition-colors',
            'enabled:cursor-pointer enabled:hover:bg-base-200 enabled:active:bg-base-300',
            item.destructive && 'hai-fg-error',
            item.disabled && 'opacity-50 cursor-not-allowed',
            !item.destructive && !item.disabled && 'text-base-content',
          )}
          disabled={item.disabled}
          onclick={() => handleSelect(item.id)}
        >
          {item.label}
        </button>
      {/each}
    </div>

    <!-- 取消按钮 -->
    <div class='shrink-0 border-t border-base-content/10 p-2'>
      <button
        type='button'
        class='min-h-12 w-full cursor-pointer rounded-field bg-base-200 px-3 py-3 text-center text-base font-semibold wrap-anywhere text-base-content hover:bg-base-300 active:bg-base-300'
        onclick={onclose}
      >
        {cancelText ?? uiM('confirm_cancel')}
      </button>
    </div>
  </div>
{/if}

<style>
  @keyframes slideUp {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }
</style>
