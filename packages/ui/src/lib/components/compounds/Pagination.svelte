<!--
  @component Pagination
  =============================================================================
  @h-ai/ui - Pagination 组件
  =============================================================================
  分页组件

  使用 Svelte 5 Runes ($props, $derived, $bindable)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Pagination } from '@h-ai/ui'
  const props: ComponentProps<typeof Pagination> = { page: 1, total: 42, pageSize: 10 }
  const component = mount(Pagination, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, PaginationProps } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import { getFormControlSizeClasses } from '../control-size.js'
  import BareButton from '../primitives/BareButton.svelte'

  import Input from '../primitives/Input.svelte'
  import Select from '../primitives/Select.svelte'

  let {
    page = $bindable(1),
    total,
    pageSize = 10,
    size = 'md',
    showTotal = true,
    showJumper = false,
    showSizeChanger = false,
    showPageInfo = true,
    showFirstLast = true,
    pageSizeOptions = [10, 20, 50, 100],
    labels = {},
    class: className = '',
    onchange,
    onpagesizechange,
    ...restProps
  }: PaginationProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const controlId = $props.id()
  // labels 优先，缺省回退到内置消息 uiM(...)

  // 计算总页数（至少 1 页，保证分页栏在空数据时仍可渲染）
  const totalPages = $derived(Math.max(1, Math.ceil(total / pageSize)))

  const controlSize = $derived(size === 'xs' || size === 'sm'
    ? size
    : 'md')
  const controlHeight = $derived(getFormControlSizeClasses(controlSize).height)
  const sizeChangerClass = $derived(size === 'xs'
    ? 'w-17 shrink-0'
    : 'w-18 shrink-0')
  const pageSizeSelectOptions = $derived(Array.from(new Set([...pageSizeOptions, pageSize])).map(opt => ({
    value: String(opt),
    label: String(opt),
  })))
  const jumperWrapClass = $derived(size === 'xs'
    ? 'flex min-w-fit items-center gap-1.5 whitespace-nowrap'
    : 'flex min-w-fit items-center gap-2 whitespace-nowrap')
  const jumperInputClass = $derived(
    size === 'xs'
      ? 'w-12 shrink-0 [&>.fieldset]:m-0 [&>.fieldset]:min-w-0'
      : 'w-14 shrink-0 [&>.fieldset]:m-0 [&>.fieldset]:min-w-0',
  )

  // 可写派生值保留编辑草稿，父级页码变化时自动恢复实际值。
  let jumperValue = $derived(String(page))

  function goToPage(p: number) {
    const clamped = Math.max(1, Math.min(totalPages, Math.round(p)))
    if (clamped !== page) {
      page = clamped
      jumperValue = String(clamped)
      onchange?.(clamped)
    }
  }

  function handleJump() {
    const p = Number.parseInt(jumperValue, 10)
    if (!Number.isNaN(p)) {
      goToPage(p)
    }
  }

  function handleJumperBlur() {
    handleJump()
  }

  function handlePageSizeChange(value: string) {
    const next = Number.parseInt(value, 10)
    if (!Number.isNaN(next) && next !== pageSize) {
      onpagesizechange?.(next)
    }
  }

  const navBtnClass = $derived(cn(
    'inline-flex items-center justify-center rounded-lg border border-base-content/15 text-base-content/80 transition-colors hover:border-primary/30 hover:bg-primary/5 hover:text-primary disabled:pointer-events-none disabled:opacity-40',
    'aspect-square',
    controlHeight,
  ))
  const tableTextClass = $derived(cn('tabular-nums text-base-content/80', {
    xs: 'text-xs',
    sm: 'text-sm',
    md: 'text-base',
  }[controlSize]))
  const rowGapClass = $derived(size === 'xs'
    ? 'flex flex-wrap items-center gap-3 sm:gap-4'
    : 'flex flex-wrap items-center gap-4 sm:gap-6')
  const pageInfoText = $derived(
    (labels.pageInfo ?? uiM('pagination_page_info'))
      .replace('{page}', String(page))
      .replace('{total}', String(totalPages)),
  )
</script>

<div {...dataAttributes} data-pagination-size={controlSize} class={cn('flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2', className)}>
  {#if showTotal}
    <span class={tableTextClass}>
      {(labels.total ?? uiM('pagination_total')).replace('{count}', String(total))}
    </span>
  {:else}
    <span></span>
  {/if}

  <div class={rowGapClass}>
    {#if showSizeChanger}
      <div class='flex items-center gap-2'>
        <label for={`${controlId}-size`} class={tableTextClass}>{labels.rowsPerPage ?? uiM('pagination_rows_per_page')}</label>
        <div class={sizeChangerClass}>
          <Select
            id={`${controlId}-size`}
            size={controlSize}
            value={String(pageSize)}
            options={pageSizeSelectOptions}
            onchange={handlePageSizeChange}
          />
        </div>
      </div>
    {/if}

    {#if showPageInfo}
      <span class={tableTextClass} aria-live='polite' aria-atomic='true'>{pageInfoText}</span>
    {/if}

    <div class='hai-pagination__navigation flex items-center gap-1'>
      {#if showFirstLast}
        <BareButton class={navBtnClass} disabled={page === 1} onclick={() => goToPage(1)} ariaLabel={uiM('pagination_first')}>
          <span class='icon-[tabler--chevrons-left] size-4'></span>
        </BareButton>
      {/if}
      <BareButton class={navBtnClass} disabled={page === 1} onclick={() => goToPage(page - 1)} ariaLabel={uiM('pagination_previous')}>
        <span class='icon-[tabler--chevron-left] size-4'></span>
      </BareButton>
      <BareButton class={navBtnClass} disabled={page === totalPages} onclick={() => goToPage(page + 1)} ariaLabel={uiM('pagination_next')}>
        <span class='icon-[tabler--chevron-right] size-4'></span>
      </BareButton>
      {#if showFirstLast}
        <BareButton class={navBtnClass} disabled={page === totalPages} onclick={() => goToPage(totalPages)} ariaLabel={uiM('pagination_last')}>
          <span class='icon-[tabler--chevrons-right] size-4'></span>
        </BareButton>
      {/if}
    </div>

    {#if showJumper}
      <div class={jumperWrapClass}>
        <span class={tableTextClass}>{labels.jumpTo ?? uiM('pagination_jump_to')}</span>
        <div class={jumperInputClass}>
          <label for={`${controlId}-jump`} class='sr-only'>{uiM('pagination_jump_label')}</label>
          <Input
            id={`${controlId}-jump`}
            type='number'
            size={controlSize}
            class='w-full rounded-md [&_input]:px-1 [&_input]:text-center [&_input]:[appearance:textfield] [&_input::-webkit-inner-spin-button]:appearance-none'
            min={1}
            max={totalPages}
            bind:value={jumperValue}
            onkeydown={(e: KeyboardEvent & { currentTarget: HTMLInputElement }) => e.key === 'Enter' && handleJump()}
            onblur={handleJumperBlur}
          />
        </div>
        <span class={tableTextClass}>{labels.page ?? uiM('pagination_page')}</span>
      </div>
    {/if}
  </div>
</div>

<style>
  /* 桌面保持紧凑；触摸设备扩大真实命中区域。 */
  @media (pointer: coarse) {
    [data-pagination-size] :global(button),
    [data-pagination-size] :global(.fieldset > div),
    [data-pagination-size] :global(input) {
      min-width: var(--hai-touch-target-min, 44px);
      min-height: var(--hai-touch-target-min, 44px);
    }
  }
</style>
