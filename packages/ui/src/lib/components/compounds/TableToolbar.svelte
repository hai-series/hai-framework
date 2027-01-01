<!--
  @component TableToolbar
  统一列表搜索与筛选；条件由查询按钮或原生 Enter 提交，排序由 DataTable 列头承接。

  使用 Svelte 5 Runes ($props, $state)

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { TableToolbar } from '@h-ai/ui'
  const props: ComponentProps<typeof TableToolbar> = { searchable: true, filterFields: [{ id: 'active', label: '状态', type: 'boolean' }], filterValues: { active: true } }
  const component = mount(TableToolbar, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes, FilterControlContext, FilterFieldDef } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { getDataAttributes } from '../../utils.js'
  import { getFormControlSizeClasses } from '../control-size.js'
  import Button from '../primitives/Button.svelte'
  import Input from '../primitives/Input.svelte'
  import Combobox from './Combobox.svelte'
  import FilterBar from './FilterBar.svelte'
  import FormField from './FormField.svelte'
  import FormLayout from './FormLayout.svelte'

  let {
    searchable = true,
    searchPlaceholder = '',
    searchValue = $bindable(''),
    filterFields = [],
    filterControl,
    filterValues = $bindable<Record<string, unknown>>({}),
    expanded = $bindable(false),
    leading,
    children,
    searchLabel = '',
    viewMode = $bindable('table'),
    showViewSwitch = false,
    selectedCount = 0,
    batchActions,
    onclearselection,
    filterSummary,
    resultCount,
    primaryActionLabel = '',
    onPrimaryAction,
    onviewmodechange,
    onsearch,
    onfilterchange,
    onclearfilters,
    class: className = '',
    ...restProps
  }: {
    searchable?: boolean
    searchPlaceholder?: string
    searchValue?: string
    filterFields?: FilterFieldDef[]
    /** 按字段覆盖筛选输入。未覆盖项通过上下文的 defaultControl 渲染。 */
    filterControl?: Snippet<[FilterControlContext]>
    filterValues?: Record<string, unknown>
    expanded?: boolean
    leading?: Snippet
    children?: Snippet
    searchLabel?: string
    viewMode?: 'table' | 'card'
    showViewSwitch?: boolean
    /** 包括其他页的选择数。 */
    selectedCount?: number
    /** 已选择记录时的操作，不参与查询表单提交。 */
    batchActions?: Snippet
    /** 仅清空行选择。 */
    onclearselection?: () => void
    /** 展示已提交的条件与来源。 */
    filterSummary?: Snippet
    /** 匹配总数，与筛选条件数量独立。 */
    resultCount?: number
    primaryActionLabel?: string
    onPrimaryAction?: () => void
    onviewmodechange?: (mode: 'table' | 'card') => void
    /** 点击查询或原生 Enter 提交；读取当前 searchValue/filterValues 一次查询。 */
    onsearch?: (search: string) => void
    /** 草稿字段变化通知；此时不应发起业务查询。 */
    onfilterchange?: (filters: Record<string, unknown>) => void
    onclearfilters?: () => void
    class?: string
  } & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const hasHeader = $derived(leading || children || showViewSwitch || (primaryActionLabel && onPrimaryAction))
  const showQuery = $derived(searchable || filterFields.length > 0 || (!selectedCount && !filterSummary && resultCount == null))
  const singleFilter = $derived(searchable && filterFields.length === 1 && !isDateRangeField(filterFields[0]!))
  const toolbarId = $props.id()
  const controlSize = getFormControlSizeClasses('sm')

  // 条件数量保持可感知，false 和 0 同样是有效草稿值。
  const activeFilterCount = $derived(Object.values(filterValues).filter(v => Array.isArray(v)
    ? v.length > 0
    : v !== undefined && v !== '' && v !== null).length)

  const dateLikeTypes = new Set([
    'date',
    'datetime-local',
    'datetime',
    'month',
    'week',
  ])
  const numberLikeTypes = new Set(['number', 'integer'])

  function resolveText(text: string | (() => string) | undefined): string {
    if (!text)
      return ''
    return typeof text === 'function'
      ? text()
      : text
  }

  function normalizeType(type: string): string {
    return type.trim().toLowerCase()
  }

  function isBooleanField(field: FilterFieldDef): boolean {
    const t = normalizeType(field.type)
    return t === 'boolean' || t === 'switch' || t === 'toggle'
  }

  function isDateRangeField(field: FilterFieldDef): boolean {
    const t = normalizeType(field.type)
    return t === 'date-range' || t === 'daterange'
  }

  function isDateField(field: FilterFieldDef): boolean {
    return dateLikeTypes.has(normalizeType(field.type))
  }

  function isNumberField(field: FilterFieldDef): boolean {
    return numberLikeTypes.has(normalizeType(field.type))
  }

  function resolveOptions(options?: FilterFieldDef['options']): Array<{ label: string, value: string | number | boolean }> {
    if (!options)
      return []
    return typeof options === 'function'
      ? options()
      : options
  }

  function selectedOptions(value: unknown): string[] {
    return Array.isArray(value)
      ? [
        ...new Set(value.map(String)),
      ]
      : []
  }

  function handleMultiple(field: FilterFieldDef, tokens: string | string[]) {
    const values = new Map(resolveOptions(field.options).map(option => [
      String(option.value),
      option.value,
    ]))
    handleFilterChange(field.id, selectedOptions(tokens).flatMap((key) => {
      const value = values.get(key)
      return value === undefined
        ? []
        : [value]
    }))
  }

  function handleFilterChange(fieldId: string, value: unknown) {
    handleFilterPatch({ [fieldId]: value })
  }

  function handleFilterPatch(partial: Record<string, unknown>) {
    filterValues = {
      ...filterValues,
      ...partial,
    }
    onfilterchange?.(filterValues)
  }

  /** 输入法候选确认不触发原生隐式查询。 */
  function preventComposingSubmit(event: KeyboardEvent) {
    if (event.key === 'Enter' && event.isComposing)
      event.preventDefault()
  }

  function handleReset() {
    searchValue = ''
    filterValues = {}
    onfilterchange?.(filterValues)
    onclearfilters?.()
  }
</script>

{#snippet search()}
  <div class='hai-list-search relative min-w-0 w-full'>
    <span class='icon-[tabler--search] pointer-events-none absolute top-1/2 left-2.5 z-1 size-4 -translate-y-1/2 text-base-content/50' aria-hidden='true'></span>
    <FormField label={searchLabel || searchPlaceholder || uiM('toolbar_search')} class='w-full [&>label]:sr-only'>
      <Input
        type='search'
        size='sm'
        placeholder={searchPlaceholder || uiM('crud_search_placeholder')}
        class='min-w-0 shadow-none'
        bind:value={searchValue}
        onkeydown={preventComposingSubmit}
        autocomplete='off'
      />
    </FormField>
  </div>
{/snippet}

{#snippet fields()}
  <FormLayout columns={2} class='hai-table-toolbar__filters'>
    {#each filterFields as field (field.id)}
      {const fieldPlaceholder = $derived(resolveText(field.placeholder))}
      {const opts = $derived(resolveOptions(field.options))}
      {const multiple = $derived(field.filterMultiple ?? field.type === 'multi-select')}
      {const controlId = $derived(`${toolbarId}-${field.id}`)}
      {#snippet defaultControl()}
        {#if isDateRangeField(field)}
          {const startKey = $derived(field.startKey ?? `${field.id}Start`)}
          {const endKey = $derived(field.endKey ?? `${field.id}End`)}
          <div class='grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2'>
            <input id={controlId} type='date' class='{controlSize.control} min-w-0 w-full rounded-lg border border-base-content/45 bg-base-100 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20' aria-label={fieldPlaceholder || uiM('crud_filter_from')} max={String(filterValues[endKey] ?? '') || undefined} value={String(filterValues[startKey] ?? '')} onchange={event => handleFilterPatch({ [startKey]: event.currentTarget.value })} />
            <span class='text-sm text-base-content/40' aria-hidden='true'>–</span>
            <input type='date' class='{controlSize.control} min-w-0 w-full rounded-lg border border-base-content/45 bg-base-100 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20' aria-label={uiM('crud_filter_to')} min={String(filterValues[startKey] ?? '') || undefined} value={String(filterValues[endKey] ?? '')} onchange={event => handleFilterPatch({ [endKey]: event.currentTarget.value })} />
          </div>
        {:else if multiple}
          <Combobox multiple size='sm' class='hai-list-select'
                    options={opts.map(option => ({
                      label: option.label,
                      value: String(option.value),
                    }))}
                    placeholder={fieldPlaceholder || uiM('crud_filter_all')}
                    value={selectedOptions(filterValues[field.id])}
                    onchange={tokens => handleMultiple(field, tokens)}>
            {#snippet summary(selected)}
              <label for={controlId} class='selection-text' title={selected.map(item => item.label).join(', ')}>
                {#each selected.slice(0, 2) as item (item.value)}
                  <span class='truncate'>{item.label}</span>
                {/each}
                {#if selected.length > 2}<span class='tabular-nums'>+{selected.length - 2}</span>{/if}
              </label>
            {/snippet}
          </Combobox>
        {:else if isBooleanField(field)}
          <select id={controlId} class='select select-sm {controlSize.control} min-w-0 w-full border-base-content/45 bg-base-100 shadow-none' value={String(filterValues[field.id] ?? '')} onchange={event => handleFilterChange(field.id, event.currentTarget.value)}>
            <option value=''>{uiM('crud_filter_all')}</option>
            <option value='true'>{uiM('crud_filter_yes')}</option>
            <option value='false'>{uiM('crud_filter_no')}</option>
          </select>
        {:else if isDateField(field)}
          <input id={controlId} onkeydown={preventComposingSubmit} type='date' class='{controlSize.control} min-w-0 w-full rounded-lg border border-base-content/45 bg-base-100 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20' aria-label={fieldPlaceholder || resolveText(field.label)} value={String(filterValues[field.id] ?? '')} oninput={event => handleFilterChange(field.id, event.currentTarget.value)} />
        {:else if isNumberField(field)}
          <Input id={controlId} onkeydown={preventComposingSubmit} type='number' size='sm' min={field.min} max={field.max} step={field.step} class='min-w-0 shadow-none' placeholder={fieldPlaceholder || resolveText(field.label)} value={String(filterValues[field.id] ?? '')} oninput={event => handleFilterChange(field.id, event.currentTarget.value)} />
        {:else if opts.length > 0}
          <select id={controlId} class='select select-sm {controlSize.control} min-w-0 w-full border-base-content/45 bg-base-100 shadow-none' value={String(filterValues[field.id] ?? '')} onchange={event => handleFilterChange(field.id, event.currentTarget.value)}>
            <option value=''>{uiM('crud_filter_all')}</option>
            {#each opts as option (String(option.value))}<option value={String(option.value)}>{option.label}</option>{/each}
          </select>
        {:else}
          <Input id={controlId} onkeydown={preventComposingSubmit} type='text' size='sm' class='min-w-0 shadow-none' placeholder={fieldPlaceholder || resolveText(field.label)} value={String(filterValues[field.id] ?? '')} oninput={event => handleFilterChange(field.id, event.currentTarget.value)} />
        {/if}
      {/snippet}
      <FormField label={resolveText(field.label)} for={controlId} colSpan={isDateRangeField(field) || multiple
        ? 2
        : 1}>
        {#if filterControl}
          {@render filterControl({
            field,
            controlId,
            value: filterValues[field.id],
            values: filterValues,
            setValue: value => handleFilterChange(field.id, value),
            setValues: handleFilterPatch,
            defaultControl,
          })}
        {:else}
          {@render defaultControl()}
        {/if}
      </FormField>
    {/each}
  </FormLayout>
{/snippet}

{#snippet buttons()}
  <Button type='submit' variant='outline' size='sm' class='min-h-9 rounded-md border-base-content/30 shadow-none' submitHint>{uiM('crud_query')}</Button>
{/snippet}

<div {...dataAttributes} class={`hai-table-toolbar min-w-0 ${className}`}>
  {#if hasHeader}
    <div class='mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2'>
      <div class='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
        {@render leading?.()}
        {#if resultCount != null}<span role='status' class='text-sm tabular-nums text-base-content/80'>{uiM('pagination_total', { count: resultCount })}</span>{/if}
        {@render filterSummary?.()}
      </div>
      <div class='flex max-w-full flex-wrap items-center gap-2'>
        {#if showViewSwitch}
          <div class='join' role='group' aria-label={uiM('toolbar_view_switch')}>
            {#each ['table', 'card'] as mode (mode)}
              <button type='button' class={[
                'btn btn-sm join-item',
                { 'text-primary': viewMode === mode },
              ]} aria-label={uiM(mode === 'table'
                ? 'toolbar_view_table'
                : 'toolbar_view_card')} aria-pressed={viewMode === mode} onclick={() => {
                viewMode = mode === 'table'
                  ? 'table'
                  : 'card'
                onviewmodechange?.(viewMode)
              }}><span class={mode === 'table'
                ? 'icon-[tabler--table] size-4'
                : 'icon-[tabler--layout-grid] size-4'} aria-hidden='true'></span></button>
            {/each}
          </div>
        {/if}
        {#if children}{@render children()}{/if}
        {#if primaryActionLabel && onPrimaryAction}<Button size='sm' variant='primary' onclick={onPrimaryAction}><span class='icon-[tabler--plus] size-4' aria-hidden='true'></span>{primaryActionLabel}</Button>{/if}
      </div>
    </div>
  {/if}
  {#if showQuery || (!hasHeader && (filterSummary || resultCount != null))}
    <form oninvalidcapture={() => { expanded = true }} onsubmit={(event) => {
      event.preventDefault()
      onsearch?.(searchValue)
    }}>
      <FilterBar class={singleFilter ? 'hai-list-single' : ''} bind:expanded filterSummary={hasHeader ? undefined : filterSummary} resultCount={hasHeader ? undefined : resultCount} activeCount={activeFilterCount} leading={searchable ? search : undefined} actions={showQuery ? buttons : undefined} onreset={showQuery ? handleReset : undefined} children={filterFields.length > 0
        ? fields
        : undefined} />
    </form>
  {/if}
  {#if selectedCount > 0}
    <div class='flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-primary/5 px-3 py-2 text-sm not-first:mt-2'>
      <span role='status' class='font-medium tabular-nums'>{uiM('table_selected', { count: selectedCount })}</span>
      {#if onclearselection}
        <button type='button' class='btn btn-xs btn-ghost' aria-label={uiM('table_clear')} onclick={onclearselection}>{uiM('table_clear')}</button>
      {/if}
      <div class='ml-auto flex flex-wrap items-center gap-2'>{@render batchActions?.()}</div>
    </div>
  {/if}
</div>

<style>
  .hai-table-toolbar {
    container: hai-list-query / inline-size;
  }

  .hai-list-search :global(input[type='search']) {
    padding-inline-start: 2rem;
  }

  /* 搜索框与新建操作并排时，给下方的查询、重置和筛选留足一行。 */
  @container hai-list-query (max-width: 17rem) {
    .hai-table-toolbar :global(.hai-filter-bar__actions) {
      column-gap: .25rem;
    }
    .hai-table-toolbar :global(.hai-filter-bar__actions > button) {
      padding-inline: .375rem;
    }
    .hai-table-toolbar :global(.hai-filter-bar__toggle) {
      gap: .25rem;
    }
  }

  /* 所选项使用单行摘要，留出输入和清空操作的空间。 */
  .hai-table-toolbar :global(.hai-list-select) {
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .hai-table-toolbar :global(.hai-table-toolbar__filters .field-content > *) {
    min-width: 0;
    max-width: 100%;
  }
  .hai-table-toolbar :global(.hai-list-select .hai-control-surface) {
    flex-wrap: nowrap;
    padding-block: .1875rem;
  }
  .hai-table-toolbar :global(.hai-list-select input) {
    width: 0;
    min-width: 1ch;
    padding-inline: 0;
  }
  .selection-text {
    display: flex;
    min-width: 0;
    max-width: calc(100% - 3rem);
    align-items: center;
    gap: .375rem;
    cursor: text;
    font-size: .8125rem;
    line-height: 1.25rem;
    white-space: nowrap;
  }
  .selection-text span + span {
    border-inline-start: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    padding-inline-start: .375rem;
  }
  :global(.hai-list-select:focus-within) .selection-text {
    max-width: 55%;
  }

  .hai-table-toolbar :global(.hai-table-toolbar__filters) {
    --hai-form-gap: 1rem 1.25rem;
  }

  .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns]) {
    grid-template-columns: minmax(0, 1fr);
  }

  .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns] > .hai-form-field[data-col-span='2']) {
    grid-column: auto;
  }

  .hai-table-toolbar :global(.hai-table-toolbar__filters .field-content) {
    display: flex;
    flex-direction: column;
  }

  @container hai-list-query (min-width: 28rem) {
    .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns]) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns] > .hai-form-field[data-col-span='2']) {
      grid-column: span 2;
    }
  }

  @container hai-list-query (min-width: 44rem) {
    .hai-table-toolbar :global(.hai-filter-bar__leading) {
      max-width: 25rem;
    }

    .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns]) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  /* 一项筛选与搜索、提交同排。容器变窄时恢复完整筛选行。 */
  @container hai-list-query (min-width: 48rem) {
    /* 操作在视觉上靠右，展开按钮之后按 Tab 仍能进入筛选字段。 */
    .hai-table-toolbar :global(.hai-list-single .hai-filter-bar__actions) {
      order: 1;
    }
    .hai-table-toolbar :global(.hai-list-single .hai-filter-bar__panel) {
      flex: 1 1 17rem;
      max-width: 24rem;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: visible;
    }
    .hai-table-toolbar :global(.hai-list-single .hai-form-grid[data-columns]) {
      grid-template-columns: minmax(0, 1fr);
    }
    .hai-table-toolbar :global(.hai-list-single .hai-form-grid[data-columns] > .hai-form-field[data-col-span]) {
      grid-column: auto;
      grid-template-columns: fit-content(32%) minmax(0, 1fr);
      align-items: center;
      gap: .5rem;
    }
  }

  @container hai-list-query (min-width: 64rem) {
    .hai-table-toolbar :global(.hai-table-toolbar__filters .hai-form-grid[data-columns]) {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }
</style>
