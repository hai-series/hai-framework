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
  })

  function handleSelect(id: string) {
    onselect?.(id)
    onclose?.()
  }
</script>

{#if open}
  <!-- 遮罩层 -->
  <div {...dataAttributes}
       class='fixed inset-0 bg-black/50 z-50 transition-opacity'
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
      'fixed bottom-0 left-0 right-0 z-50 flex max-h-[90dvh] flex-col bg-base-100 rounded-t-2xl hai-safe-bottom',
      'animate-[slideUp_0.25s_ease-out]',
      className,
    )}
  >
    {#if title}
      <div class='text-center text-sm text-base-content/80 py-3 border-b border-base-200'>
        {title}
      </div>
    {/if}

    <div class='min-h-0 overflow-y-auto overscroll-contain py-1'>
      {#each items as item (item.id)}
        <button
          type='button'
          class={cn(
            'w-full py-3.5 text-center text-base transition-colors',
            'active:bg-base-200',
            item.destructive && 'text-error',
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
    <div class='shrink-0 border-t-4 border-base-200'>
      <button
        type='button'
        class='w-full py-3.5 text-center text-base font-medium text-base-content active:bg-base-200'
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
