<!--
  @component DataTable
  通用数据表格组件，支持本地或受控排序、列设置、操作按钮和加载状态。

  @prop {T[]} data - 表格数据
  @prop {Column<T>[]} columns - 列配置
  @prop {keyof T} keyField - 用于唯一标识行的字段
  @prop {string} preferencesKey - 非空时启用列设置和浏览器偏好，按表隔离
  @prop {Snippet<[T, string]>} cell - 单元格内容插槽
  @prop {Snippet<[T]>} actions - 操作按钮插槽
  @prop {(item: T) => void} onrowclick - 行点击回调
  @prop {(item: T) => void} columns[].onclick - 指定列的单元格点击回调
  @prop {Snippet} empty - 空状态插槽
  @prop {boolean} loading - 是否加载中
  @prop {boolean} striped - 是否斑马纹
  @prop {boolean} hoverable - 是否悬停高亮
  @prop {'normal' | 'compact'} density - 显示密度，compact 为紧凑布局

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { DataTable } from '@h-ai/ui'
  const Table = DataTable<{ id: string, name: string }>
  const props: ComponentProps<typeof Table> = { data: [{ id: 'u1', name: 'Ada' }], keyField: 'id', preferencesKey: 'users', columns: [{ key: 'name', label: '姓名', sortable: true }] }
  const component = mount(Table, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts' generics='T'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../types.js'
  import type { TablePreferences } from './data-table-preferences.js'
  import { Popover } from 'bits-ui'
  import { untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { uiM } from '../../messages.js'
  import { getDataAttributes } from '../../utils.js'
  import Button from '../primitives/Button.svelte'
  import Checkbox from '../primitives/Checkbox.svelte'
  import IconButton from '../primitives/IconButton.svelte'
  import { readTablePreferences, resolveTableColumns, saveTablePreferences } from './data-table-preferences.js'

  let {
    data,
    selection,
    selectedKeys = $bindable([]),
    isRowSelectable,
    onselectionchange,
    columns,
    keyField,
    preferencesKey = '',
    cell,
    actions,
    onrowclick,
    empty,
    loading = false,
    striped = true,
    hoverable = true,
    density = 'normal',
    sortKey,
    sortDir,
    onsort,
    class: className = '',
    ...restProps
  }: {
    /** 表格行选择模式；省略时不显示选择列。 */
    selection?: 'single' | 'multiple'
    /** 按 keyField 选中的键，允许包含其他页的键，不写入浏览器。 */
    selectedKeys?: (string | number)[]
    /** 返回 false 时禁用此行，本页全选会跳过它。 */
    isRowSelectable?: (item: T) => boolean
    /** 行选择变化时返回完整键集合。 */
    onselectionchange?: (keys: (string | number)[]) => void
    data: T[]
    columns: { key: keyof T | string, label: string, width?: string, align?: 'left' | 'center' | 'right', sortable?: boolean, render?: (item: T) => string, onclick?: (item: T) => void }[]
    keyField: keyof T
    /** 非空时启用列设置，按表记忆列顺序、显隐和排序。不同表应使用不同的稳定键。 */
    preferencesKey?: string
    /** 自定义单元格内容；参数依次为行记录和列 key。 */
    cell?: Snippet<[T, string]>
    actions?: Snippet<[T]>
    /** 点击数据行时的回调。 */
    onrowclick?: (item: T) => void
    empty?: Snippet
    loading?: boolean
    striped?: boolean
    hoverable?: boolean
    density?: 'normal' | 'compact'
    /** 受控排序字段（提供 onsort 时由外部驱动，通常用于服务端排序） */
    sortKey?: string
    /** 受控排序方向 */
    sortDir?: 'asc' | 'desc' | null
    /** 受控排序回调；启用偏好且未传 sortKey 时，会请求恢复一次有效的已存排序。省略回调则只排序当前 data。 */
    onsort?: (key: string, dir: 'asc' | 'desc') => void
    class?: string
  } & DataAttributes = $props()

  /** 透传到根节点的 data-* 属性。 */
  const dataAttributes = $derived(getDataAttributes(restProps))
  /**
   * DataTable 内部使用的列定义。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { DataTable } from '@h-ai/ui'
   * const Table = DataTable<{ id: string, name: string }>
   * const props: ComponentProps<typeof Table> = { data: [{ id: 'u1', name: 'Ada' }], keyField: 'id', columns: [{ key: 'name', label: '姓名', sortable: true }] }
   * const component = mount(Table, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  type Column = {
    /** 列对应的数据字段。 */
    key: keyof T | string
    /** 表头文案。 */
    label: string
    /** 列宽 CSS 值。 */
    width?: string
    /** 单元格对齐方式。 */
    align?: 'left' | 'center' | 'right'
    /** 是否允许点击表头排序。 */
    sortable?: boolean
    /** 自定义单元格格式化函数。 */
    render?: (item: T) => string
    /** 点击当前列单元格时的回调。 */
    onclick?: (item: T) => void
  }

  // ─── 列设置与排序 ───
  const preferenceId = $derived(preferencesKey.trim())
  let preferences = $state.raw<TablePreferences>({})
  const settingsId = $props.id()
  let settingsOpen = $state(false)
  let settingsTrigger = $state<HTMLButtonElement>()
  let restorePending = $state(false)

  // 仅在客户端读取。切换资源时先丢弃上一张表的内存状态，初次渲染不写入默认值。
  $effect(() => {
    const saved = readTablePreferences(preferenceId)
    preferences = saved
    restorePending = !!saved.sort
    settingsOpen = false
  })

  const { orderedColumns, hiddenKeys, visibleColumns } = $derived(resolveTableColumns(columns, preferences))
  const columnCount = $derived(visibleColumns.length + Number(!!actions) + Number(!!selection))

  /** 仅允许稳定的标量键参与选择，保留数字和字符串的区别。 */
  function rowKey(item: T) {
    const key = item[keyField]
    return typeof key === 'number' || typeof key === 'string'
      ? key
      : undefined
  }
  const selectableKeys = $derived.by(() => {
    const keys = new SvelteSet<string | number>()
    if (selection) {
      for (const row of data) {
        const key = rowKey(row)
        if (key !== undefined && isRowSelectable?.(row) !== false)
          keys.add(key)
      }
    }
    return keys
  })
  const selectedSet = $derived(new Set(selectedKeys))
  const pageCount = $derived([...selectableKeys].filter(key => selectedSet.has(key)).length)

  /** 只修改本页本次操作的键，保留其余页的选择。 */
  function selectRows(checked: boolean, keys: Iterable<string | number>) {
    const next = new SvelteSet(selection === 'single'
      ? []
      : selectedSet)
    for (const key of keys) {
      if (!selectableKeys.has(key))
        continue
      if (checked)
        next.add(key)
      else
        next.delete(key)
    }
    selectedKeys = [...next]
    onselectionchange?.(selectedKeys)
  }

  /** 交互总是立即生效，浏览器拒绝存储时保留内存状态。 */
  function updatePreferences(changes: TablePreferences) {
    preferences = {
      ...preferences,
      ...changes,
    }
    saveTablePreferences(preferenceId, changes)
  }

  function setColumnVisible(key: string, visible: boolean) {
    if (!visible && visibleColumns.length <= 1)
      return
    const hidden = visible
      ? [...hiddenKeys].filter(item => item !== key)
      : [...hiddenKeys, key]
    updatePreferences({ hidden })
  }

  /** 位置始终相对于全部列，重新显示时仍处于设置的位置。 */
  function moveColumn(index: number, offset: -1 | 1) {
    const order = orderedColumns.map(col => String(col.key))
    const next = index + offset
    if (next < 0 || next >= order.length)
      return
    const [moved] = order.splice(index, 1)
    order.splice(next, 0, moved)
    updatePreferences({ order })
  }

  /** 缓存字段必须仍在当前可排序列内，不能用浏览器存储扩展服务端排序范围。 */
  const selectedSort = $derived.by(() => {
    const sort = preferences.sort
    return sort && columns.some(col => col.sortable && String(col.key) === sort.key)
      ? sort
      : undefined
  })
  const controlled = $derived(typeof onsort === 'function')
  const activeSortKey = $derived(controlled ? sortKey : selectedSort?.key)
  const activeSortDir = $derived(controlled ? sortDir : selectedSort?.dir)
  const sortedColumn = $derived(columns.find(col => String(col.key) === activeSortKey))

  // 允许异步传入列。只在首次拿到列时请求恢复，外部排序或之后的重置始终优先。
  $effect(() => {
    if (!restorePending || !columns.length)
      return
    restorePending = false
    const saved = selectedSort
    if (onsort && !sortKey && saved)
      untrack(() => onsort?.(saved.key, saved.dir))
  })

  /** 切换列排序，并在受控模式下通知父组件。 */
  function toggleSort(col: Column) {
    if (!col.sortable)
      return
    /** 统一为字符串的列 key，用于和受控排序字段比较。 */
    const key = String(col.key)
    /** 同一列再次点击时切换方向，否则从升序开始。 */
    const nextDir: 'asc' | 'desc' = activeSortKey === key && activeSortDir === 'asc'
      ? 'desc'
      : 'asc'
    updatePreferences({
      sort: { key, dir: nextDir },
    })
    onsort?.(key, nextDir)
  }

  // 非受控模式：对当前数据做客户端排序（受控模式直接使用外部已排序数据）
  /** 非受控模式的当前页客户端排序结果。 */
  const sortedData = $derived.by(() => {
    if (controlled || !selectedSort)
      return data
    /** 已确定的排序字段和方向。 */
    const { key, dir } = selectedSort
    /** 复制输入数组，避免客户端排序改变父组件数据。 */
    const copy = [...data]
    copy.sort((a, b) => {
      /** 两条记录的待比较值。 */
      const av = (a as Record<string, unknown>)[key]
      const bv = (b as Record<string, unknown>)[key]
      if (av === bv)
        return 0
      if (av === null || av === undefined)
        return 1
      if (bv === null || bv === undefined)
        return -1
      /** 兼容数值和字符串字段的比较结果。 */
      let cmp: number
      if (typeof av === 'number' && typeof bv === 'number') {
        cmp = av - bv
      }
      else {
        cmp = String(av).localeCompare(String(bv), undefined, { numeric: true })
      }
      return dir === 'asc'
        ? cmp
        : -cmp
    })
    return copy
  })

  /** 按密度生成表格单元格间距。 */
  const tableClass = $derived(
    density === 'compact'
      ? 'table table-sm w-full table-auto text-[12px] [&_thead_th]:px-3 [&_thead_th]:py-2 [&_tbody_td]:px-3 [&_tbody_td]:py-2'
      : 'table w-full table-auto text-[13px] [&_thead_th]:px-4 [&_thead_th]:py-2.5 [&_tbody_td]:px-4 [&_tbody_td]:py-3',
  )

  /** 表头字号样式；分隔线由每个表头单元格独立绘制，避免 sticky 列形成不同的层叠效果。 */
  const headerRowClass = $derived(
    density === 'compact'
      ? 'text-[11px] text-base-content/55'
      : 'text-[12px] text-base-content/55',
  )

  /** 所有表头单元格共用同一条分隔线，确保普通列与 sticky 操作列的颜色和位置完全一致。 */
  const headerCellDividerClass = `after:absolute after:inset-x-0 after:-bottom-px after:h-px after:bg-base-300 after:content-['']`

  /** 数据行背景、悬停和分隔线样式；背景直接下发到每个单元格，避免 sticky 层透出下方内容。 */
  const rowClass = $derived(
    hoverable
      ? `border-b border-base-content/5 transition-colors [&>td]:bg-base-100 ${striped ? 'even:[&>td]:bg-base-200' : ''} hover:[&>td]:[background-color:color-mix(in_oklab,var(--color-base-content)_3%,var(--color-base-100))] ${striped ? 'even:hover:[&>td]:[background-color:color-mix(in_oklab,var(--color-base-content)_3%,var(--color-base-200))]' : ''} last:border-b-0`
      : `border-b border-base-content/5 [&>td]:bg-base-100 ${striped ? 'even:[&>td]:bg-base-200' : ''} last:border-b-0`,
  )

  /** 承载横向滚动的容器；固定操作列只在此容器中可能遮挡其他列。 */
  let scrollContainer = $state<HTMLDivElement>()
  /** 表格尺寸变化时需重新判断固定操作列是否已脱离其自然位置。 */
  let tableElement = $state<HTMLTableElement>()
  /** 仅在固定操作列覆盖滚动内容时显示其左侧分隔阴影。 */
  let showActionColumnShadow = $state(false)

  /**
   * 固定列在滚动起点和终点都处于自然位置，不应产生视觉分割；
   * 仅在横向滚动的中间区间覆盖其他列时才显示阴影，避免静态表格多出竖线。
   */
  function syncActionColumnShadow() {
    if (!scrollContainer || !actions) {
      showActionColumnShadow = false
      return
    }

    const maxScrollLeft = scrollContainer.scrollWidth - scrollContainer.clientWidth
    showActionColumnShadow = scrollContainer.scrollLeft > 1 && scrollContainer.scrollLeft < maxScrollLeft - 1
  }

  $effect(() => {
    if (!scrollContainer || !tableElement || !actions) {
      showActionColumnShadow = false
      return
    }

    syncActionColumnShadow()
    const resizeObserver = new ResizeObserver(syncActionColumnShadow)
    resizeObserver.observe(scrollContainer)
    resizeObserver.observe(tableElement)

    return () => resizeObserver.disconnect()
  })

  /**
   * 操作列严格按按钮内容的 max-content 宽度计算，不在少列时预留无效空白。
   * 内容过宽时由表格外层已有的横向滚动容器承接，避免浏览器压缩或裁剪操作按钮。
   */
  const actionColumnClass = $derived(
    `sticky right-0 z-10 w-max whitespace-nowrap text-center font-medium ${showActionColumnShadow ? 'shadow-[-1px_0_0_color-mix(in_srgb,var(--color-base-content)_10%,transparent)]' : ''}`,
  )
  /** 操作列表头复用统一分隔线，并保持不透明背景以遮挡横向滚动内容。 */
  const actionHeaderClass = $derived(`${actionColumnClass} ${headerCellDividerClass} bg-base-100`)
  /** 数据操作格的背景由 rowClass 统一下发，确保默认、斑马纹和 hover 状态一致且不透明。 */
  const actionCellClass = $derived(actionColumnClass)
  /** 操作按钮保持单行的固有宽度，既不强制填满单元格，也不会被其它列挤压。 */
  const actionWrapClass = $derived(density === 'compact'
    ? 'inline-flex flex-nowrap items-center justify-center gap-0.5'
    : 'inline-flex flex-nowrap items-center justify-center gap-1')
  /** 加载和空数据占位单元格样式。 */
  const placeholderCellClass = $derived(density === 'compact'
    ? 'text-center py-6 text-base-content/40'
    : 'text-center py-8 text-base-content/40')
  /** 未声明宽度的文本列最多占用的空间，保留其他列与操作列的可见区域。 */
  const defaultContentMaxWidth = 'min(24rem, 40vw)'

  /** 解析单元格值并应用自定义渲染、空值和时间戳格式化。 */
  function getValue(item: T, col: Column): string {
    if (col.render) {
      return col.render(item)
    }
    /** 当前列的原始字段值。 */
    const value = item[col.key as keyof T]
    if (value === null || value === undefined) {
      return '-'
    }
    // 保留 At 和 _at 命名的毫秒时间戳列，其他数字由调用方按需格式化。
    if (typeof value === 'number' && /(?:[a-z\d]At|_at)$/.test(String(col.key))) {
      return new Date(value).toLocaleString()
    }
    return String(value)
  }

  /** 将列对齐配置转换为 Tailwind 文本对齐类。 */
  function getAlignClass(align?: string): string {
    switch (align) {
      case 'center': return 'text-center'
      case 'right': return 'text-right'
      default: return 'text-left'
    }
  }

  /**
   * 为每列提供可压缩的优先宽度与下限。
   * 显式宽度是调用方的布局契约，允许小于默认列宽；未设置宽度的列才保留 7rem 下限。
   */
  function getColumnStyle(col: Column): string {
    if (!col.width) {
      return 'width: auto; min-width: 7rem;'
    }

    /** 显式宽度仍受视口约束，同时通过 max-width 防止表格自动布局重新撑宽该列。 */
    const boundedWidth = `min(${col.width}, 20vw)`
    return `width: ${boundedWidth}; min-width: 0; max-width: ${boundedWidth};`
  }

  /**
   * 限制表头和默认单元格内容的实际可用宽度。
   * 仅给 th 设置 width 会被 table-auto 的内容尺寸重新撑开，必须同时限制 td 内的内容盒子。
   */
  function getContentStyle(col: Column): string {
    const maxWidth = col.width
      ? `min(${col.width}, 20vw)`
      : defaultContentMaxWidth
    return `max-width: ${maxWidth};`
  }
</script>

{#snippet settingsButton()}
  <button
    bind:this={settingsTrigger}
    type='button'
    class='hai-table-settings btn btn-ghost btn-xs btn-square text-base-content/65 hover:text-base-content'
    aria-label={uiM('data_table_columns')}
    title={uiM('data_table_columns')}
    aria-haspopup='dialog'
    aria-expanded={settingsOpen}
    aria-controls={settingsOpen ? settingsId : undefined}
    onclick={() => settingsOpen = !settingsOpen}
  >
    <span class='icon-[tabler--table-options] size-4' aria-hidden='true'></span>
  </button>
{/snippet}

<div {...dataAttributes} bind:this={scrollContainer} class='overflow-x-auto {className}' onscroll={syncActionColumnShadow}>
  <table bind:this={tableElement} class={tableClass} aria-busy={loading}>
    <thead>
      <tr class={headerRowClass}>
        {#if selection}
          <th scope='col' class='selection-cell sticky left-0 z-10 w-12 bg-base-100 text-center {headerCellDividerClass}'>
            {#if selection === 'multiple'}
              <Checkbox size='sm' label={uiM('table_select_page')} disabled={!selectableKeys.size || loading}
                        checked={pageCount > 0 && pageCount === selectableKeys.size}
                        indeterminate={pageCount > 0 && pageCount < selectableKeys.size}
                        onchange={checked => selectRows(checked, selectableKeys)} />
            {:else}
              <span class='sr-only'>{uiM('table_select')}</span>
            {/if}
          </th>
        {/if}
        {#each visibleColumns as col, index (String(col.key))}
          {@const withSettings = preferenceId && !actions && index === visibleColumns.length - 1}
          {@const isSorted = activeSortKey === String(col.key) && !!activeSortDir}
          <th
            scope='col'
            aria-label={withSettings ? col.label : undefined}
            aria-sort={col.sortable
              ? (isSorted
                ? (activeSortDir === 'asc'
                  ? 'ascending'
                  : 'descending')
                : 'none')
              : undefined}
            style={getColumnStyle(col)}
            style:padding-right={withSettings ? 'var(--hai-table-settings-space, 2.5rem)' : undefined}
            class='{getAlignClass(col.align)} {headerCellDividerClass} relative font-medium'
          >
            {#if col.sortable}
              <button
                type='button'
                class='group inline-flex max-w-full min-w-0 select-none items-center gap-1 rounded-md px-1.5 py-0.5 -mx-1.5 font-medium transition-colors hover:bg-base-content/5 {isSorted ? 'text-base-content' : ''}'
                style={getContentStyle(col)}
                onclick={() => toggleSort(col)}
              >
                <span class='min-w-0 truncate'>{col.label}</span>
                {#if isSorted && activeSortDir === 'asc'}
                  <span class='icon-[tabler--arrow-narrow-up] size-3.5 text-base-content/70'></span>
                {:else if isSorted && activeSortDir === 'desc'}
                  <span class='icon-[tabler--arrow-narrow-down] size-3.5 text-base-content/70'></span>
                {:else}
                  <span class='icon-[tabler--arrows-sort] size-3.5 text-base-content/30 group-hover:text-base-content/50'></span>
                {/if}
              </button>
            {:else}
              <div class='block min-w-0 truncate' style={getContentStyle(col)} title={col.label}>{col.label}</div>
            {/if}
            {#if withSettings}
              <span class='absolute right-2 top-1/2 -translate-y-1/2'>{@render settingsButton()}</span>
            {/if}
          </th>
        {/each}
        {#if actions}
          <th scope='col' aria-label={uiM('data_table_actions')} class='{actionHeaderClass} z-20'>
            {uiM('data_table_actions')}
            {#if preferenceId && columns.length}
              {@render settingsButton()}
            {/if}
          </th>
        {/if}
      </tr>
    </thead>
    <tbody>
      {#if loading}
        <tr>
          <td colspan={columnCount} class={placeholderCellClass}>
            <span role='status' class='inline-flex items-center gap-2'>
              <span class='loading loading-spinner loading-sm' aria-hidden='true'></span>
              <span>{uiM('common_loading')}</span>
            </span>
          </td>
        </tr>
      {:else if data.length === 0}
        <tr>
          <td colspan={columnCount} class={placeholderCellClass}>
            {#if empty}
              {@render empty()}
            {:else}
              {uiM('data_table_empty')}
            {/if}
          </td>
        </tr>
      {:else}
        {#each sortedData as item (item[keyField])}
          <tr class='{rowClass} {onrowclick ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2' : ''}'
              tabindex={onrowclick ? 0 : undefined}
              onclick={(event) => {
                if (!(event.target instanceof Element && event.target.closest('.selection-cell')))
                  onrowclick?.(item)
              }}
              onkeydown={(event) => {
                if (onrowclick && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
                  event.preventDefault()
                  onrowclick(item)
                }
              }}
          >
            {#if selection}
              {@const key = rowKey(item)}
              {@const enabled = key !== undefined && selectableKeys.has(key)}
              {@const label = uiM('table_select_row', {
                key: String(key ?? ''),
              })}
              <td class='selection-cell sticky left-0 z-10 cursor-default text-center'>
                {#if selection === 'multiple'}
                  <Checkbox size='sm' {label} checked={enabled && selectedSet.has(key)} disabled={!enabled}
                            onchange={checked => key !== undefined && selectRows(checked, [key])} />
                {:else}
                  <input type='radio' class='radio radio-primary radio-sm' name={settingsId} aria-label={label}
                         checked={enabled && selectedKeys[0] === key} disabled={!enabled}
                         onchange={() => key !== undefined && selectRows(true, [key])} />
                {/if}
              </td>
            {/if}
            {#each visibleColumns as col (String(col.key))}
              <td style={getColumnStyle(col)} class={getAlignClass(col.align)}>
                {#if col.onclick}
                  <button
                    type='button'
                    class='block min-w-0 max-w-full cursor-pointer rounded-sm text-inherit hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary'
                    style={getContentStyle(col)}
                    onclick={(event) => {
                      event.stopPropagation()
                      col.onclick?.(item)
                    }}
                  >
                    {#if cell}
                      {@render cell(item, String(col.key))}
                    {:else}
                      <span class='block min-w-0 truncate' title={getValue(item, col)}>{getValue(item, col)}</span>
                    {/if}
                  </button>
                {:else if cell}
                  <div class='min-w-0' style={getContentStyle(col)}>
                    {@render cell(item, String(col.key))}
                  </div>
                {:else}
                  <div class='block min-w-0 truncate' style={getContentStyle(col)} title={getValue(item, col)}>{getValue(item, col)}</div>
                {/if}
              </td>
            {/each}
            {#if actions}
              <td class={actionCellClass}>
                <div class={actionWrapClass}>
                  {@render actions(item)}
                </div>
              </td>
            {/if}
          </tr>
        {/each}
      {/if}
    </tbody>
  </table>
</div>

<!-- 无操作列时，隐藏或移动末列会换掉表头按钮。浮层独立挂载，跟随新的按钮定位。 -->
{#if settingsOpen && columns.length}
  <Popover.Root bind:open={settingsOpen}>
    <Popover.Portal>
      <Popover.Content
        id={settingsId}
        role='dialog'
        aria-label={uiM('data_table_columns')}
        customAnchor={settingsTrigger}
        align='end'
        sideOffset={6}
        collisionPadding={8}
        trapFocus={false}
        onEscapeKeydown={() => settingsTrigger?.focus({ preventScroll: true })}
        onCloseAutoFocus={event => event.preventDefault()}
        class='hai-floating-surface z-[1200] w-68 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-base-content/10 bg-base-100 p-1.5 text-base-content shadow-lg shadow-base-content/10'
        style='max-height: min(22rem, var(--bits-popover-content-available-height));'
      >
        <div class='hai-table-columns'>
          <div class='mb-1 border-b border-base-content/10 pb-1'>
            <div class='flex items-center justify-between gap-1 pl-1.5'>
              <span class='text-sm font-medium'>{uiM('data_table_columns')}</span>
              <Button variant='ghost' size='xs' class='font-normal text-base-content/70' onclick={() => updatePreferences({ order: undefined, hidden: undefined })}>{uiM('data_table_reset_columns')}</Button>
            </div>
            {#if sortedColumn && activeSortDir}
              <p class='truncate px-1.5 py-0.5 text-xs text-base-content/65'>
                {uiM('toolbar_sort_summary', {
                  label: sortedColumn.label,
                  direction: uiM(activeSortDir === 'asc'
                    ? 'toolbar_sort_asc'
                    : 'toolbar_sort_desc'),
                })}
              </p>
            {/if}
          </div>
          <ul>
            {#each orderedColumns as col, index (String(col.key))}
              {@const key = String(col.key)}
              {@const visible = !hiddenKeys.has(key)}
              <li class='flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-base-content/5'>
                <div class='min-w-0 flex-1 text-sm [&>div]:max-w-full [&_label]:min-w-0 [&_label]:whitespace-normal [&_label]:text-base-content [&_span]:wrap-anywhere' class:opacity-75={!visible}>
                  <Checkbox
                    label={col.label}
                    size='sm'
                    checked={visible}
                    disabled={visible && visibleColumns.length === 1}
                    onchange={checked => setColumnVisible(key, checked)}
                  />
                </div>
                <IconButton variant='ghost' size='xs' ariaLabel={uiM('data_table_move_up', { label: col.label })} disabled={index === 0} onclick={() => moveColumn(index, -1)}>
                  <span class='icon-[tabler--arrow-up] size-3.5' aria-hidden='true'></span>
                </IconButton>
                <IconButton variant='ghost' size='xs' ariaLabel={uiM('data_table_move_down', { label: col.label })} disabled={index === orderedColumns.length - 1} onclick={() => moveColumn(index, 1)}>
                  <span class='icon-[tabler--arrow-down] size-3.5' aria-hidden='true'></span>
                </IconButton>
              </li>
            {/each}
          </ul>
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
{/if}

<style>
  /* 表头层级必须高于固定操作数据格，避免纵向滚动时操作按钮覆盖表头。 */
  thead {
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--color-base-100);
  }

  .selection-cell :global(label span) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .selection-cell :global(label) {
    justify-content: center;
    min-width: 1.5rem;
    min-height: 1.5rem;
  }

  @media (pointer: coarse) {
    .selection-cell :global(label) {
      min-width: 44px;
      min-height: 44px;
    }

    thead {
      --hai-table-settings-space: 3.5rem;
    }

    th:has(.hai-table-settings) {
      height: var(--hai-touch-target-min, 44px);
    }

    .hai-table-settings,
    .hai-table-columns :global(button),
    .hai-table-columns :global(label) {
      min-width: var(--hai-touch-target-min, 44px);
      min-height: var(--hai-touch-target-min, 44px);
    }
  }
</style>
