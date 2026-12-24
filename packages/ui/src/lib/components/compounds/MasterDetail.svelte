<!--
  @component MasterDetail
  列表和详情独立滚动。窄屏切换时保留列表，清空当前项时卸载详情。
  @example
  ```ts
  import { createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { MasterDetail } from '@h-ai/ui'
  const list = createRawSnippet(() => ({ render: () => '<span>List</span>' }))
  const props: ComponentProps<typeof MasterDetail> = { list, detail: list, active: false }
  ```
-->
<script lang='ts'>
  import type { ComponentProps, Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import { tick } from 'svelte'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import SplitPane from './SplitPane.svelte'

  let {
    list,
    detail,
    empty,
    active = $bindable(false),
    handlePosition = 'center',
    resizable = true,
    onback,
    class: className,
    ...restProps
  }: DataAttributes & {
    list: Snippet
    detail: Snippet
    empty?: Snippet
    active?: boolean
    /** 是否允许手动调节分栏宽度。 */
    resizable?: boolean
    /** 大屏分栏的收起按钮位置，不影响窄屏返回操作。 */
    handlePosition?: ComponentProps<typeof SplitPane>['handlePosition']
    onback?: () => void
    class?: string
  } = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))

  let width = $state(0)
  let backButton = $state<HTMLButtonElement>()
  let listPanel: HTMLDivElement
  let lastItem: HTMLElement | undefined
  const narrow = $derived(width > 0 && width < 680)

  $effect(() => {
    if (narrow && active)
      backButton?.focus({ preventScroll: true })
  })

  async function goBack() {
    // 从宽屏切到窄屏时，最后使用的控件可能是搜索框，优先恢复当前项。
    const item = listPanel.querySelector<HTMLElement>('[aria-selected="true"][tabindex], [aria-current="true"]') ?? lastItem
    active = false
    onback?.()
    await tick()
    if (item?.isConnected)
      item.focus({ preventScroll: true })
  }
</script>

<div {...dataAttributes} bind:clientWidth={width}
     class={cn('grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-box border border-base-content/10 bg-base-100', className)}>
  <SplitPane minFirst={224} minSecond={288} {handlePosition} {resizable} compact={active ? 'second' : 'first'}>
    {#snippet first()}
      <div bind:this={listPanel} data-master-list hidden={narrow && active}
           class='min-h-0 min-w-0 flex-1 overflow-auto'
           onfocusin={(event) => {
             if (event.target instanceof HTMLElement)
               lastItem = event.target
           }}
      >
        {@render list()}
      </div>
    {/snippet}
    {#if !narrow || active}
      <div data-master-detail class='flex min-h-0 min-w-0 flex-1 flex-col'>
        {#if narrow}
          <button type='button' bind:this={backButton} class='btn btn-ghost btn-sm m-2 self-start' onclick={goBack}>
            <span class='icon-[tabler--arrow-left] size-4' aria-hidden='true'></span>{uiM('master_back')}
          </button>
        {/if}
        {#if active}
          <div class='min-h-0 flex-1 overflow-auto'>
            {@render detail()}
          </div>
        {:else if empty}
          {@render empty()}
        {:else}
          <div class='m-auto p-6 text-center text-sm text-base-content/80'>{uiM('master_empty')}</div>
        {/if}
      </div>
    {/if}
  </SplitPane>
</div>
