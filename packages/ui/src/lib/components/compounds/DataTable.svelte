<!--
  @component DataTable
  通用数据表格组件，支持主从表、排序、列设置、跨页选择和按列统计。

  @prop {T[]} data - 静态表格数据
  @prop {Function} loadPage - 按页异步加载，返回 items 与 total
  @prop {boolean | object} pagination - 内置分页，异步模式默认开启
  @prop {number} page - 当前页，从 1 开始
  @prop {number} pageSize - 每页条数
  @prop {boolean} defaultExpanded - 默认展开首次出现的可展开行
  @prop {boolean} showExpandAll - 显示本页展开或收起全部明细的按钮
  @prop {Column<T>[]} columns - 列配置
  @prop {keyof T} keyField - 用于唯一标识行的字段
  @prop {string} preferencesKey - 非空时启用列设置和浏览器偏好，按表隔离
  @prop {Snippet<[T, string]>} cell - 单元格内容插槽
  @prop {Snippet<[T]>} rowDetail - 展开的详情，可放独立子表和分页
  @prop {Snippet<[T]>} actions - 操作按钮插槽
  @prop {(item: T) => void} onrowclick - 行点击回调
  @prop {(item: T) => void} columns[].onclick - 指定列的单元格点击回调
  @prop {Snippet} empty - 空状态插槽
  @prop {boolean} loading - 是否加载中
  @prop {boolean} striped - 是否斑马纹
  @prop {boolean} hoverable - 是否悬停高亮
  @prop {'normal' | 'compact' | 'comfortable'} density - 显示密度
  @prop {boolean} showDensity - 在表头显示密度菜单
  @prop {string} maxHeight - 可滚动区域的 CSS 最大高度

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
<script module lang='ts'>
  const densityKey = Symbol('DataTable.density')
</script>

<script lang='ts' generics='T'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes, PaginationProps } from '../../types.js'
  import type { TableAggregate } from './data-table-aggregate.js'
  import type { TablePreferences } from './data-table-preferences.js'
  import { Popover } from 'bits-ui'
  import { getContext, setContext, untrack } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { floatingTooltip, tableTooltipKey } from '../../internal/floating-tooltip.svelte.js'
  import { getUILocale, uiM } from '../../messages.js'
  import { getDataAttributes } from '../../utils.js'
  import Button from '../primitives/Button.svelte'
  import Checkbox from '../primitives/Checkbox.svelte'
  import IconButton from '../primitives/IconButton.svelte'
  import { aggregateColumn } from './data-table-aggregate.js'
  import { readTablePreferences, resolveTableColumns, saveTablePreferences } from './data-table-preferences.js'
  import Dropdown from './Dropdown.svelte'

  import Pagination from './Pagination.svelte'

  setContext(tableTooltipKey, true)
  const parentDensity = getContext<() => 'normal' | 'compact' | 'comfortable'>(densityKey)

  let {
    data: inputData = [],
    loadPage,
    pagination,
    page = $bindable(1),
    pageSize = $bindable(10),
    selection,
    selectionScope = $bindable('page'),
    allSelectableKeys,
    loadAggregates,
    aggregateKey,
    rowDetail,
    expandedKeys = $bindable(),
    defaultExpanded = false,
    showExpandAll = false,
    isRowExpandable,
    onexpandedchange,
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
    loading: busy = false,
    striped = true,
    hoverable = true,
    density: ownDensity = $bindable(),
    showDensity = false,
    maxHeight,
    sortKey,
    sortDir,
    onsort,
    class: className = '',
    ...restProps
  }: {
    /** 表格行选择模式；省略时不显示选择列。 */
    selection?: 'single' | 'multiple'
    /** 全选和统计共用范围。切换统计范围不会增删已选键。 */
    selectionScope?: 'page' | 'all'
    /** 当前筛选结果中所有页允许选择的主键。提供时用户可切换全选范围。 */
    allSelectableKeys?: readonly (string | number)[]
    /** 按当前筛选条件请求全部记录的统计值，键为列名和统计方法。 */
    loadAggregates?: (request: { columns: { key: string, methods: TableAggregate[] }[], signal: AbortSignal }) => Promise<Record<string, Partial<Record<TableAggregate, number | null>>>>
    /** 筛选条件、权限范围或源数据改变时更新此值，翻页时保持不变。 */
    aggregateKey?: string | number
    /** 主记录下的详情内容，可独立挂载子表、分页和操作。 */
    rowDetail?: Snippet<[T]>
    /** 已展开的稳定主键，随排序和翻页保留。 */
    expandedKeys?: (string | number)[]
    /** 首次出现时展开允许展开的行，显式 expandedKeys 优先。 */
    defaultExpanded?: boolean
    /** 在表头显示仅控制本页明细的展开或收起按钮。 */
    showExpandAll?: boolean
    /** 返回 false 时不提供该行的展开操作。 */
    isRowExpandable?: (item: T) => boolean
    /** 展开或收起后返回完整的展开键集合。 */
    onexpandedchange?: (keys: (string | number)[]) => void
    /** 按 keyField 选中的键，允许包含其他页的键，不写入浏览器。 */
    selectedKeys?: (string | number)[]
    /** 返回 false 时禁用此行，本页全选会跳过它。 */
    isRowSelectable?: (item: T) => boolean
    /** 行选择变化时返回完整键集合。 */
    onselectionchange?: (keys: (string | number)[]) => void
    /** 静态行，提供 loadPage 时优先使用异步结果。 */
    data?: T[]
    /** 加载当前页，服务端执行排序；翻页、重试或卸载会中止旧请求。 */
    loadPage?: (request: { page: number, pageSize: number, sortKey?: string, sortDir?: 'asc' | 'desc' | null, signal: AbortSignal }) => Promise<{ items: T[], total: number }>
    /** 内置分页，异步模式默认开启。可直接配置分页栏控件。 */
    pagination?: boolean | Pick<PaginationProps, 'showTotal' | 'showJumper' | 'showSizeChanger' | 'showPageInfo' | 'showFirstLast' | 'pageSizeOptions' | 'labels'>
    /** 当前页，从 1 开始，可双向绑定。 */
    page?: number
    /** 每页条数，与表格密度无关。 */
    pageSize?: number
    /** 字段、显示、排序、点击和统计配置。 */
    columns: Column[]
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
    /** 紧凑、标准、宽松三档行距。 */
    density?: 'normal' | 'compact' | 'comfortable'
    /** 显示表头密度菜单，切换后可通过 bind:density 读取。 */
    showDensity?: boolean
    /** 限高滚动区域，表头和统计行固定在该区域内。 */
    maxHeight?: string
    /** 受控排序字段（提供 onsort 时由外部驱动，通常用于服务端排序） */
    sortKey?: string
    /** 受控排序方向 */
    sortDir?: 'asc' | 'desc' | null
    /** 受控排序回调；启用偏好且未传 sortKey 时，会请求恢复一次有效的已存排序。省略回调则只排序当前 data。 */
    onsort?: (key: string, dir: 'asc' | 'desc') => void
    class?: string
  } & DataAttributes = $props()

  const density = $derived(ownDensity ?? parentDensity?.() ?? 'normal')
  setContext(densityKey, () => density)
  const pagerSize = $derived(({ compact: 'xs', normal: 'sm', comfortable: 'md' } as const)[density])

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
    /** 同一列可配置多个统计项。本页取原始字段值，全部由 loadAggregates 提供。 */
    aggregate?: TableAggregate | readonly TableAggregate[]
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
  const columnCount = $derived(visibleColumns.length + Number(!!actions) + Number(!!selection) + Number(!!rowDetail))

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
    if (loadPage || pagination)
      page = 1
    onsort?.(key, nextDir)
  }

  // 每个表格实例独立管理请求，收起明细会销毁子表并中止请求。
  const showPager = $derived(pagination ?? !!loadPage)
  let result = $state.raw<{ items: T[], total: number }>()
  let pageState = $state<'loading' | 'error' | 'ready'>('loading')
  let pageRetries = $state(0)
  const loading = $derived(busy || (!!loadPage && pageState === 'loading'))
  const total = $derived(loadPage
    ? result?.total ?? 0
    : inputData.length)
  const limit = $derived(Number.isSafeInteger(pageSize) && pageSize > 0
    ? pageSize
    : 10)
  const currentPage = $derived(Number.isSafeInteger(page) && page > 0
    ? page
    : 1)

  $effect(() => {
    const load = loadPage
    if (!load) {
      result = undefined
      pageState = 'loading'
      if (showPager && currentPage > Math.max(1, Math.ceil(total / limit)))
        page = Math.max(1, Math.ceil(total / limit))
      return
    }
    void pageRetries
    const controller = new AbortController()
    const params = {
      page: currentPage,
      pageSize: limit,
      sortKey: activeSortKey,
      sortDir: activeSortDir,
      signal: controller.signal,
    }
    pageState = 'loading'
    untrack(async () => {
      try {
        const value = await load(params)
        if (params.signal.aborted)
          return
        if (!Array.isArray(value.items) || !Number.isSafeInteger(value.total) || value.total < 0) {
          pageState = 'error'
          return
        }
        const last = Math.max(1, Math.ceil(value.total / params.pageSize))
        if (params.page > last) {
          page = last
          return
        }
        result = value
        pageState = 'ready'
      }
      catch {
        if (!params.signal.aborted)
          pageState = 'error'
      }
    })
    return () => controller.abort()
  })

  // 静态数据先排序再切页，异步结果已由服务端排序和分页。
  const orderedData = $derived.by(() => {
    if (loadPage) {
      return pageState === 'ready' && result
        ? result.items
        : []
    }
    if (controlled || !selectedSort)
      return inputData
    /** 已确定的排序字段和方向。 */
    const { key, dir } = selectedSort
    /** 复制输入数组，避免客户端排序改变父组件数据。 */
    const copy = [...inputData]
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

  const data = $derived(showPager && !loadPage
    ? orderedData.slice((currentPage - 1) * limit, currentPage * limit)
    : orderedData)

  const summaryColumns = $derived(visibleColumns.map(({ key, aggregate }) => ({
    key: String(key),
    methods: Array.from(new Set(typeof aggregate === 'string'
      ? [aggregate]
      : aggregate)),
  })))
  const aggregateColumns = $derived(summaryColumns.filter(column => column.methods.length > 0))
  const acrossPages = $derived(selectionScope === 'all')
  const canSwitchSummary = $derived(!!loadAggregates || !!allSelectableKeys || acrossPages)
  const summaryLabel = $derived(uiM(acrossPages ? 'table_summary_all' : 'table_summary_page'))
  let remote = $state.raw<Awaited<ReturnType<NonNullable<typeof loadAggregates>>> | 'loading' | 'error'>('loading')
  let retries = $state(0)

  // 主表翻页不改变统计范围。只在范围、查询标识、统计列或加载函数改变时重查。
  const aggregateSignature = $derived(aggregateColumns.length
    ? JSON.stringify(aggregateColumns)
    : '')
  $effect(() => {
    const load = loadAggregates
    if (!acrossPages || !load || !aggregateSignature)
      return
    void aggregateKey
    void retries
    const controller = new AbortController()
    const { signal } = controller
    const columns = untrack(() => aggregateColumns)
    remote = 'loading'
    async function request(loader: NonNullable<typeof loadAggregates>) {
      try {
        const values = await loader({ columns, signal })
        if (!signal.aborted)
          remote = values
      }
      catch {
        if (!signal.aborted)
          remote = 'error'
      }
    }
    untrack(() => void request(load))
    return () => controller.abort()
  })

  const totals = $derived(summaryColumns.map(({ key, methods }) => {
    if (!methods.length)
      return []
    if (!acrossPages)
      return aggregateColumn(data, key as keyof T, methods)
    const values = loadAggregates && typeof remote === 'object'
      ? remote[key]
      : undefined
    return methods.map((method) => {
      const value = values?.[method]
      return {
        method,
        value: typeof value === 'number' && Number.isFinite(value)
          ? value
          : undefined,
      }
    })
  }))
  const numberFormat = $derived(new Intl.NumberFormat(getUILocale(), { maximumFractionDigits: 6 }))

  // 显式传入展开键时，初始状态完全由调用方决定。
  const useDefaults = untrack(() => expandedKeys === undefined)
  // 展开键未传入时，即使父级重建展开属性对象也保留已访问页的选择。
  let localExpanded = $state.raw<(string | number)[]>([])
  const seen = new SvelteSet<string | number>()
  const expandableKeys = $derived(rowDetail
    ? data.flatMap((item) => {
      const key = rowKey(item)
      return key === undefined || isRowExpandable?.(item) === false
        ? []
        : [key]
    })
    : [])
  const expanded = $derived.by(() => {
    const keys = new SvelteSet(expandedKeys ?? localExpanded)
    if (useDefaults && defaultExpanded) {
      for (const key of expandableKeys) {
        if (!seen.has(key))
          keys.add(key)
      }
    }
    return keys
  })
  const allExpanded = $derived(expandableKeys.length > 0 && expandableKeys.every(key => expanded.has(key)))

  $effect(() => {
    if (!useDefaults || !defaultExpanded)
      return
    const keys = expandableKeys
    untrack(() => {
      if (keys.some(key => !seen.has(key))) {
        localExpanded = [...expanded]
        expandedKeys = localExpanded
        for (const key of keys)
          seen.add(key)
      }
    })
  })

  function toggleDetails(keys: (string | number)[], close: boolean) {
    const next = new SvelteSet(expanded)
    for (const key of keys) {
      if (close)
        next.delete(key)
      else
        next.add(key)
    }
    localExpanded = [...next]
    expandedKeys = localExpanded
    onexpandedchange?.(expandedKeys)
  }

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
  // 跨页只使用宿主明确给出的可选键，不从页数、记录总数或访问过的页面猜测。
  const allKeys = $derived.by(() => {
    const keys = new SvelteSet(allSelectableKeys)
    for (const row of data) {
      const key = rowKey(row)
      if (key !== undefined && !selectableKeys.has(key))
        keys.delete(key)
    }
    return keys
  })
  function selectedCount(keys: ReadonlySet<string | number>) {
    let count = 0
    for (const key of keys.size < selectedSet.size
      ? keys
      : selectedSet) {
      if (keys.has(key) && selectedSet.has(key))
        count++
    }
    return count
  }
  const pageCount = $derived(selectedCount(selectableKeys))
  const allCount = $derived(selectedCount(allKeys))
  const pageFull = $derived(pageCount > 0 && pageCount === selectableKeys.size)
  const allFull = $derived(allCount > 0 && allCount === allKeys.size)
  const missingKeys = $derived(acrossPages && !allSelectableKeys)
  const scopeKeys = $derived(acrossPages ? allKeys : selectableKeys)
  const scopeCount = $derived(acrossPages ? allCount : pageCount)
  const selectAllLabel = $derived(uiM('table_select_total', { count: allKeys.size }))
  const selectionNote = $derived(allFull
    ? uiM('table_selected_all', { count: allCount })
    : pageFull && pageCount === allCount
    ? uiM('table_selected_page', { count: pageCount })
    : uiM('table_selected', { count: allCount }))
  const selectionMenu = $derived([
    {
      key: 'page',
      label: uiM('table_select_page'),
      disabled: loading || !selectableKeys.size,
    },
    { key: 'all', label: selectAllLabel, disabled: loading || !allKeys.size },
    {
      key: 'clear-page',
      label: uiM('table_clear_page'),
      disabled: loading || !pageCount,
    },
    {
      key: 'clear-all',
      label: uiM('table_clear'),
      disabled: loading || !allCount,
    },
  ])
  function selectScope(action: string) {
    if (loading)
      return
    const all = action === 'all' || action === 'clear-all'
    selectionScope = action === 'all'
      ? 'all'
      : 'page'
    selectRows(action === 'all' || action === 'page', all ? allKeys : selectableKeys)
  }

  /** 单行、整页和跨页都只增减指定范围内的键，保留筛选范围外的选择。 */
  function selectRows(checked: boolean, keys: Iterable<string | number>) {
    const next = new SvelteSet(selection === 'single'
      ? []
      : selectedSet)
    for (const key of keys) {
      if (checked)
        next.add(key)
      else
        next.delete(key)
    }
    selectedKeys = [...next]
    onselectionchange?.(selectedKeys)
  }

  const densityItems = $derived([
    {
      key: 'compact',
      label: uiM('table_compact'),
    },
    {
      key: 'normal',
      label: uiM('table_normal'),
    },
    {
      key: 'comfortable',
      label: uiM('table_comfortable'),
    },
  ].map(item => ({
    ...item,
    icon: item.key === density
      ? 'icon-[tabler--check]'
      : undefined,
  })))

  /** 表头字号样式；分隔线由每个表头单元格独立绘制，避免 sticky 列形成不同的层叠效果。 */
  const headerRowClass = $derived(
    density === 'compact'
      ? 'text-[11px] text-base-content/80'
      : 'text-[12px] text-base-content/80',
  )

  /** 所有表头单元格共用同一条分隔线，确保普通列与 sticky 操作列的颜色和位置完全一致。 */
  const headerCellDividerClass = `after:absolute after:inset-x-0 after:-bottom-px after:h-px after:bg-base-300 after:content-['']`

  /** 承载横向滚动的容器；固定操作列只在此容器中可能遮挡其他列。 */
  let scrollContainer = $state<HTMLDivElement>()
  // 限高表格切页后，从新页第一行继续浏览。行内容或勾选状态变化时保留滚动位置。
  const firstKey = $derived(data.length
    ? rowKey(data[0]!)
    : undefined)
  $effect(() => {
    if (maxHeight && scrollContainer && firstKey !== undefined)
      scrollContainer.scrollTop = 0
  })

  /** 表格尺寸变化时需重新判断固定操作列是否已脱离其自然位置。 */
  let tableElement = $state<HTMLTableElement>()
  /** 仅在固定操作列覆盖滚动内容时显示其左侧分隔阴影。 */
  let showActionColumnShadow = $state(false)

  /**
   * 固定列在滚动起点和终点都处于自然位置，不应产生视觉分割；
   * 仅在横向滚动的中间区间覆盖其他列时才显示阴影，避免静态表格多出竖线。
   */
  let wideActions = $state(false)

  function syncActionColumnShadow() {
    if (!scrollContainer || !actions) {
      showActionColumnShadow = false
      return
    }

    // 仅当操作区会遮住半屏以上时，才让它跟随内容滚动。
    const actionsWidth = tableElement?.querySelector('.action-heading')?.getBoundingClientRect().width ?? 0
    wideActions = actionsWidth > scrollContainer.clientWidth / 2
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
    `sticky right-0 z-10 w-[1%] whitespace-nowrap text-center font-medium ${showActionColumnShadow ? 'shadow-[-1px_0_0_color-mix(in_srgb,var(--color-base-content)_10%,transparent)]' : ''}`,
  )
  /** 操作列表头复用统一分隔线，并保持不透明背景以遮挡横向滚动内容。 */
  const actionHeaderClass = $derived(`${actionColumnClass} ${headerCellDividerClass} bg-base-100`)
  /** 数据操作格的背景由主行样式统一下发，确保默认、斑马纹和 hover 状态一致且不透明。 */
  const actionCellClass = $derived(actionColumnClass)
  /** 操作按钮保持单行的固有宽度，既不强制填满单元格，也不会被其它列挤压。 */
  const actionWrapClass = $derived(density === 'compact'
    ? 'inline-flex flex-nowrap items-center justify-center gap-0.5'
    : 'inline-flex flex-nowrap items-center justify-center gap-1')
  /** 加载和空数据占位单元格样式。 */
  const placeholderCellClass = $derived(density === 'compact'
    ? 'text-center py-6 text-base-content/80'
    : 'text-center py-8 text-base-content/80')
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
    if (col.width === 'max-content')
      return 'width: 1%; white-space: nowrap; font-variant-numeric: tabular-nums;'
    if (!col.width) {
      return 'width: auto; min-width: var(--hai-table-col-min, 7rem);'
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
    if (col.width === 'max-content')
      return 'width: max-content; max-width: none; white-space: nowrap;'
    const maxWidth = col.width
      ? `min(${col.width}, 20vw)`
      : defaultContentMaxWidth
    return `max-width: ${maxWidth};`
  }
</script>

{#snippet settingsButton()}
  {#if showDensity}
    <Dropdown items={densityItems} align='end' triggerClass='hai-table-density btn btn-ghost btn-xs btn-square text-base-content/80'
              onselect={key => ownDensity = key === 'compact' || key === 'comfortable'
                ? key
                : 'normal'}>
      <span class='icon-[tabler--line-height] size-4' aria-hidden='true'></span>
      <span class='sr-only'>{uiM('table_density')} {uiM(`table_${density}`)}</span>
    </Dropdown>
  {/if}
  {#if preferenceId}
    <button
      bind:this={settingsTrigger}
      type='button'
      class='hai-table-settings btn btn-ghost btn-xs btn-square text-base-content/80 hover:text-base-content'
      aria-label={uiM('data_table_columns')}
      title={uiM('data_table_columns')}
      aria-haspopup='dialog'
      aria-expanded={settingsOpen}
      aria-controls={settingsOpen ? settingsId : undefined}
      onclick={() => settingsOpen = !settingsOpen}
    >
      <span class='icon-[tabler--table-options] size-4' aria-hidden='true'></span>
    </button>
  {/if}
{/snippet}

<div {...dataAttributes} bind:this={scrollContainer} class='overflow-x-auto {className}' style:max-height={maxHeight} onscroll={syncActionColumnShadow}>
  <table bind:this={tableElement} class={[
    'table w-full table-auto',
    { 'wide-actions': actions && visibleColumns.length >= 3, 'oversized-actions': actions && wideActions },
  ]} data-density={density} aria-busy={loading}>
    <thead>
      <tr class={headerRowClass}>
        {#if selection}
          <th scope='col' class='selection-cell sticky left-0 z-10 w-12 bg-base-100 text-center {headerCellDividerClass}'>
            {#if selection === 'multiple'}
              <div class='selection-control' title={uiM(acrossPages ? 'table_select_all' : 'table_select_page')}>
                <Checkbox size='sm' label={uiM(selectionScope === 'page'
                  ? 'table_select_page'
                  : 'table_select_all')} disabled={!scopeKeys.size || loading}
                          checked={scopeCount > 0 && scopeCount === scopeKeys.size}
                          indeterminate={scopeCount > 0 && scopeCount < scopeKeys.size}
                          onchange={checked => selectRows(checked, scopeKeys)} />
                {#if allSelectableKeys}
                  <Dropdown items={selectionMenu} align='start' triggerClass='table-scope' onselect={selectScope}>
                    <span class='icon-[tabler--chevron-down] size-3.5' aria-hidden='true'></span>
                    <span class='sr-only'>{uiM('table_scope')}</span>
                  </Dropdown>
                {/if}
              </div>
            {:else}
              <span class='sr-only'>{uiM('table_select')}</span>
            {/if}
          </th>
        {/if}
        {#if rowDetail}
          <th scope='col' class='detail-cell relative text-center {headerCellDividerClass}'>
            {#if showExpandAll}
              {const label = $derived(uiM(allExpanded ? 'table_collapse_all' : 'table_expand_all'))}
              <button type='button' class='details-toggle hai-fg-primary' aria-label={label} aria-expanded={allExpanded}
                      {@attach node => floatingTooltip(node, () => ({ content: label, delay: 250 }))}
                      disabled={loading || !expandableKeys.length} onclick={() => toggleDetails(expandableKeys, allExpanded)}>
                <span class='icon-[tabler--chevrons-down] size-4' aria-hidden='true'></span>
                <span class='toggle-text'>{uiM(allExpanded ? 'table_collapse_all_short' : 'table_expand_all_short')}</span>
              </button>
            {:else}
              <span class='sr-only'>{uiM('table_details')}</span>
            {/if}
          </th>
        {/if}
        {#each visibleColumns as col, index (String(col.key))}
          {const withSettings = $derived((preferenceId || showDensity) && !actions && index === visibleColumns.length - 1)}
          {const isSorted = $derived(activeSortKey === String(col.key) && !!activeSortDir)}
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
            style:padding-right={withSettings
              ? (preferenceId && showDensity
                ? 'calc(2 * var(--hai-table-settings-space))'
                : 'var(--hai-table-settings-space)')
              : undefined}
            class='{getAlignClass(col.align)} {headerCellDividerClass} relative font-medium'
          >
            {#if col.sortable}
              <button
                type='button'
                class='group inline-flex max-w-full min-w-0 select-none items-center gap-1 rounded-md px-1.5 py-0.5 -mx-1.5 font-semibold transition-colors hover:bg-base-content/5 {isSorted ? 'text-base-content' : ''}'
                style={getContentStyle(col)}
                onclick={() => toggleSort(col)}
              >
                <span class='min-w-0 truncate'>{col.label}</span>
                {#if isSorted && activeSortDir === 'asc'}
                  <span class='icon-[tabler--arrow-narrow-up] size-3.5 text-base-content/70'></span>
                {:else if isSorted && activeSortDir === 'desc'}
                  <span class='icon-[tabler--arrow-narrow-down] size-3.5 text-base-content/70'></span>
                {:else}
                  <span class='icon-[tabler--arrows-sort] size-3.5 text-base-content/60 group-hover:text-base-content'></span>
                {/if}
              </button>
            {:else}
              <div class='block min-w-0 truncate' style={getContentStyle(col)} title={col.label}>{col.label}</div>
            {/if}
            {#if withSettings}
              <span class='table-tools absolute right-2 top-1/2 flex -translate-y-1/2 items-center'>{@render settingsButton()}</span>
            {/if}
          </th>
        {/each}
        {#if actions}
          <th scope='col' aria-label={uiM('data_table_actions')} class='action-heading {actionHeaderClass} z-20'>
            {uiM('data_table_actions')}
            {#if (preferenceId || showDensity) && columns.length}
              {@render settingsButton()}
            {/if}
          </th>
        {/if}
      </tr>
      {#if selection === 'multiple' && (missingKeys || (allSelectableKeys && allCount > 0))}
        <tr>
          <td colspan={columnCount} class='selection-note'>
            <div class='selection-summary'>
              {#if missingKeys}
                <span role='status'>{uiM('table_scope_missing')}</span>
                <button type='button' class='hai-fg-primary' onclick={() => selectionScope = 'page'}>{uiM('table_scope_page')}</button>
              {:else}
                <span role='status'>{selectionNote}</span>
                {#if pageFull && !allFull}
                  <button type='button' class='hai-fg-primary' disabled={loading} onclick={() => selectScope('all')}>{selectAllLabel}</button>
                {/if}
                {#if pageCount && allCount > pageCount}
                  <button type='button' class='hai-fg-primary' disabled={loading} onclick={() => selectScope('clear-page')}>{uiM('table_clear_page')}</button>
                {/if}
                <button type='button' class={[
                  'clear-scope',
                  { 'page-only': pageFull && !allFull && allCount === pageCount },
                ]}
                        disabled={loading} onclick={() => selectScope('clear-all')}>{uiM('table_clear')}</button>
              {/if}
            </div>
          </td>
        </tr>
      {/if}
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
      {:else if loadPage && pageState === 'error'}
        <tr>
          <td colspan={columnCount} class={placeholderCellClass}>
            <span role='alert'>{uiM('crud_load_failed')}</span>
            <button type='button' class='btn btn-ghost btn-sm hai-fg-primary' onclick={() => pageRetries++}>{uiM('crud_retry')}</button>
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
        {#each data as item, index (item[keyField])}
          {const key = $derived(rowKey(item))}
          {const expandable = $derived(rowDetail && key !== undefined && isRowExpandable?.(item) !== false)}
          {const open = $derived(expandable && expanded.has(key))}
          {const detailId = $derived(`${settingsId}-detail-${index}`)}
          <tr class={[
            `data-row border-b border-base-content/5 last:border-b-0 ${onrowclick ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2' : ''}`,
            { striped: striped && index % 2 === 1, hoverable },
          ]}
              tabindex={onrowclick ? 0 : undefined}
              onclick={(event) => {
                if (!(event.target instanceof Element && event.target.closest('.selection-cell, .detail-cell, .action-cell')))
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
              {const enabled = $derived(key !== undefined && selectableKeys.has(key))}
              {const label = $derived(uiM('table_select_row', {
                key: String(key ?? ''),
              }))}
              <td class={[
                'selection-cell sticky left-0 z-10 cursor-default text-center',
                { 'with-menu': selection === 'multiple' && !!allSelectableKeys },
              ]}>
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
            {#if rowDetail}
              <td class='detail-cell text-center'>
                {#if expandable}
                  {const label = $derived(uiM(open ? 'table_collapse_row' : 'table_expand_row', {
                    key: String(key),
                  }))}
                  <button type='button' class='detail-button' aria-label={label} title={label}
                          aria-expanded={!!open} aria-controls={open ? detailId : undefined}
                          onclick={() => toggleDetails([key], !!open)}>
                    <span class='icon-[tabler--chevron-right] size-4' aria-hidden='true'></span>
                  </button>
                {/if}
              </td>
            {/if}
            {#each visibleColumns as col (String(col.key))}
              <td style={getColumnStyle(col)} class={[
                getAlignClass(col.align),
                { fluid: !col.width },
              ]}>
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
              <td class='action-cell {actionCellClass}'>
                <div class={actionWrapClass}>
                  {@render actions(item)}
                </div>
              </td>
            {/if}
          </tr>
          {#if rowDetail && open}
            <tr class='detail-row'>
              <td colspan={columnCount}>
                <div id={detailId} class='detail-panel'>
                  {@render rowDetail(item)}
                </div>
              </td>
            </tr>
          {/if}
        {/each}
      {/if}
    </tbody>
    {#if !loading && data.length && totals.some(items => items.length)}
      <tfoot aria-label={summaryLabel} aria-live='polite' aria-busy={acrossPages && !!loadAggregates && remote === 'loading'}>
        <tr>
          {#each totals as items, index (String(visibleColumns[index]!.key))}
            <td colspan={index === 0
              ? 1 + Number(!!rowDetail) + Number(!!selection)
              : 1} class={getAlignClass(visibleColumns[index]!.align)}>
              {#if index === 0}
                {#if canSwitchSummary}
                  <Dropdown align='start' position='top' triggerClass='summary-trigger' items={[
                    {
                      key: 'page',
                      label: uiM('table_summary_page'),
                    },
                    {
                      key: 'all',
                      label: uiM('table_summary_all'),
                    },
                  ]} onselect={key => selectionScope = key === 'page'
                    ? 'page'
                    : 'all'}>
                    <span class='sr-only'>{summaryLabel}</span>
                    <span aria-hidden='true' class='full-scope'>{summaryLabel}</span>
                    <span aria-hidden='true' class='short-scope'>{uiM(acrossPages ? 'table_short_all' : 'table_short_page')}</span>
                    <span class='icon-[tabler--chevron-down] size-3.5 shrink-0' aria-hidden='true'></span>
                  </Dropdown>
                {:else}
                  <div class='summary-label'>{summaryLabel}</div>
                {/if}
              {/if}
              {#each items as item (item.method)}
                <div class='aggregate'>
                  <span>{uiM(`table_stat_${item.method}`)}</span>
                  <strong>{item.value === undefined
                    ? '—'
                    : numberFormat.format(item.value)}</strong>
                </div>
              {/each}
            </td>
          {/each}
          {#if actions}<td class='sticky right-0'></td>{/if}
        </tr>
        {#if acrossPages && (!loadAggregates || typeof remote === 'string')}
          <tr>
            <td class='summary-state' colspan={columnCount}>
              {#if !loadAggregates}
                {uiM('table_summary_missing')}
              {:else if remote === 'error'}
                {uiM('table_summary_failed')}
                <button type='button' class='hai-fg-primary' onclick={() => retries++}>{uiM('crud_retry')}</button>
              {:else}
                {uiM('common_loading')}
              {/if}
            </td>
          </tr>
        {/if}
      </tfoot>
    {/if}
  </table>
</div>
{#if showPager && (!loadPage || result)}
  <Pagination {...typeof pagination === 'object'
    ? pagination
    : {}}
              class='px-3 pt-3' size={pagerSize} {total} pageSize={limit} page={currentPage}
              onchange={value => page = value} onpagesizechange={(value) => {
                pageSize = value
                page = 1
              }} />
{/if}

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
              <Button variant='ghost' size='xs' class='font-normal text-base-content/80' onclick={() => updatePreferences({ order: undefined, hidden: undefined })}>{uiM('data_table_reset_columns')}</Button>
            </div>
            {#if sortedColumn && activeSortDir}
              <p class='truncate px-1.5 py-0.5 text-xs text-base-content/80'>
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
              {const key = $derived(String(col.key))}
              {const visible = $derived(!hiddenKeys.has(key))}
              <li class='flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 hover:bg-base-content/5'>
                <div class={[
                  'min-w-0 flex-1 text-sm [&>div]:max-w-full [&_label]:min-w-0 [&_label]:whitespace-normal [&_label]:text-base-content [&_span]:wrap-anywhere',
                  { 'opacity-75': !visible },
                ]}>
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
  /* 条纹跟随排序后的主记录序号，插入明细行不会改变相邻主行的底色。 */
  table {
    --hai-table-settings-space: 2.5rem;
    --table-x: 1rem;
    --table-row-height: 2.75rem;
    font-size: .8125rem;
    --table-header: color-mix(in oklab, var(--color-base-200) 82%, var(--color-base-100));
    --table-divider: color-mix(in oklab, var(--color-base-content) 10%, transparent);
    --table-muted: color-mix(in oklab, var(--color-base-content) 82%, var(--color-base-100));
    font-variant-numeric: tabular-nums;
  }
  @media (pointer: fine) {
    table[data-density='normal'] { --table-row-height: 2.5rem; }
  }
  table[data-density='compact'] {
    --table-x: .75rem;
    --table-row-height: 2rem;
    font-size: .75rem;
  }
  table[data-density='comfortable'] {
    --table-x: 1.25rem;
    --table-row-height: 3.5rem;
    font-size: .875rem;
  }
  .data-row > td, thead > tr > th {
    padding: .125rem var(--table-x);
    height: var(--table-row-height);
  }
  thead > tr > th {
    height: clamp(2.25rem, var(--table-row-height), 3rem);
    background: var(--table-header);
    color: var(--table-muted);
    text-transform: none;
    font-weight: 600;
    letter-spacing: normal;
  }
  .data-row { --row-bg: var(--color-base-100); }
  .data-row.striped { --row-bg: color-mix(in oklab, var(--color-base-200) 75%, var(--color-base-100)); }
  .data-row:has(> .selection-cell :global(input:checked)) {
    --row-bg: color-mix(in oklab, var(--color-primary) 6%, var(--color-base-100));
  }
  .data-row > td { background-color: var(--row-bg); }
  .data-row.hoverable:hover > td, .data-row:has(:global(:focus-visible)) > td {
    background-color: color-mix(in oklab, var(--color-base-content) 4%, var(--row-bg));
  }
  .selection-cell {
    width: 1%;
    padding-inline: .625rem !important;
  }
  .selection-control, .selection-summary, .detail-button {
    display: flex;
    align-items: center;
  }
  .selection-cell.with-menu { text-align: start; }
  .short-scope { display: none; }
  .selection-control { justify-content: center; }
  .selection-control :global(.table-scope), tfoot :global(.summary-trigger) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    min-height: 1.75rem;
    min-width: 1.375rem;
    border-radius: var(--radius-field);
  }
  .selection-control :global(.table-scope:hover), tfoot :global(.summary-trigger:hover),
  .detail-button:hover {
    background: color-mix(in oklab, var(--color-base-content) 6%, transparent);
  }
  .selection-control :global(.table-scope:focus-visible), tfoot :global(.summary-trigger:focus-visible),
  .selection-summary button:focus-visible, .details-toggle:focus-visible, .detail-button:focus-visible {
    outline: 2px solid var(--hai-focus-color);
    outline-offset: 1px;
  }
  .selection-note {
    padding: 0 var(--table-x);
    background: color-mix(in oklab, var(--color-primary) 5%, var(--color-base-100));
    border-bottom: 1px solid var(--table-divider);
  }
  .selection-summary {
    flex-wrap: wrap;
    gap: 0 .875rem;
    min-height: 2.25rem;
    font-size: .8125rem;
    font-weight: 400;
    color: var(--color-base-content);
  }
  .selection-summary button, .summary-state button {
    min-height: 2rem;
    cursor: pointer;
    font-weight: 500;
  }
  .selection-summary .clear-scope { margin-inline-start: auto; color: var(--table-muted); }
  .selection-summary button:hover, .summary-state button:hover { text-decoration: underline; }
  .detail-button {
    cursor: pointer;
    border-radius: var(--radius-field);
  }
  .detail-cell { width: 3rem; padding-inline: .5rem !important; }
  .detail-button {
    margin: auto;
    justify-content: center;
    min-width: 1.75rem;
    min-height: 1.75rem;
    padding: 0;
    color: var(--table-muted);
  }
  .details-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: .25rem;
    min-height: 1.75rem;
    min-width: 1.75rem;
    padding-inline: .375rem;
    font: inherit;
    white-space: nowrap;
    border-radius: var(--radius-field);
    cursor: pointer;
  }
  .details-toggle:is(:hover, :focus-visible):enabled {
    background: color-mix(in oklab, var(--color-primary) 10%, transparent);
  }
  .details-toggle:disabled { color: var(--table-muted); opacity: .5; cursor: default; }
  .details-toggle[aria-expanded='true'] > [aria-hidden] { transform: rotate(180deg); }
  .detail-button[aria-expanded='true'] { color: var(--color-base-content); }
  .detail-button[aria-expanded='true'] span { transform: rotate(90deg); }
  .detail-row > td {
    background: var(--color-base-100);
    padding: 0 1rem .875rem 1.5rem !important;
    border-bottom: 1px solid var(--table-divider);
  }
  .detail-panel {
    min-width: 0;
    container-type: inline-size;
    border-inline-start: 1px solid color-mix(in oklab, var(--color-base-content) 17%, transparent);
    padding-inline-start: 1.5rem;
    white-space: normal;
  }
  .detail-panel :global(thead > tr > th) { background: var(--color-base-100); }
  .detail-panel :global(.data-row > td) { border-bottom: 1px solid var(--table-divider); }
  tfoot {
    position: sticky;
    bottom: 0;
    z-index: 15;
    box-shadow: 0 -1px var(--table-divider);
  }
  tfoot > tr > td {
    background: var(--table-header);
    vertical-align: middle;
    padding: .5rem var(--table-x);
    font-size: .8125rem;
    font-weight: 400;
  }
  tfoot :global(.summary-trigger) {
    gap: .25rem;
    font-weight: 500;
    color: var(--color-base-content);
    white-space: normal;
    text-align: start;
  }
  tfoot .summary-state {
    color: var(--table-muted);
    white-space: normal;
    padding-block: .25rem;
  }
  .summary-state button { margin-inline-start: .75rem; }
  .aggregate, .summary-label { color: color-mix(in oklab, var(--color-base-content) 82%, transparent); line-height: 1.75; }
  .aggregate strong { color: var(--color-base-content); margin-inline-start: .5rem; font-variant-numeric: tabular-nums; }
  .summary-label { font-weight: 600; }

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

  @media (max-width: 35rem) {
    table[data-density] { --hai-table-col-min: 3.25rem; --table-x: .375rem; }
    /* 操作列很宽时允许整表横向浏览，避免覆盖相邻字段或拆开邮箱。 */
    table.wide-actions { --hai-table-col-min: 7rem; }
    table.wide-actions .data-row > td.fluid > :global(div.truncate) {
      white-space: nowrap;
      overflow-wrap: normal;
    }
    /* 窄屏固定列被内容包围时，使用渐隐边界提示下方仍有可滚动的列。 */
    .wide-actions:not(.oversized-actions) :is(.action-heading, .action-cell)::before {
      content: '';
      position: absolute;
      inset: 0 100% 0 auto;
      width: .75rem;
      pointer-events: none;
      background: linear-gradient(to right, transparent, color-mix(in srgb, var(--color-base-content) 9%, transparent));
    }
    .oversized-actions :is(.action-heading, .action-cell) { inset-inline-end: auto; position: relative; box-shadow: none; }
    .selection-cell { padding-inline: .125rem !important; }
    .detail-row > td { padding: 0 .5rem .75rem .875rem !important; }
    .detail-panel { padding-inline-start: .5rem; }
    .data-row > td.fluid > :global(div.truncate) { white-space: normal; overflow-wrap: anywhere; }
    .selection-summary { padding: 0 .25rem; gap: 0 .5rem; font-size: .75rem; }
    .selection-summary :is(button,span) { white-space: normal; }
    .selection-summary .clear-scope { margin-inline-start: 0; }
    .selection-note { padding-inline: .25rem; }
    .selection-summary .clear-scope.page-only { display: none; }
    .aggregate { white-space: normal; word-break: normal; overflow-wrap: normal; }
    .detail-cell { padding-inline: .125rem !important; }
    .details-toggle .toggle-text { display: none; }
    .full-scope { display: none; }
    .short-scope { display: inline; }
    tfoot :global(.summary-trigger) { gap: .125rem; white-space: nowrap; }
    thead .table-tools { right: .125rem; }
    tfoot > tr > td { font-size: .75rem; }
    .aggregate strong { margin-inline-start: .25rem; }
  }

  @media (pointer: coarse) {
    .selection-control, .selection-cell :global(label) {
      min-width: 44px;
      min-height: 44px;
    }

    thead {
      --hai-table-settings-space: 3rem;
    }

    th:has(.hai-table-settings), .data-row > td {
      height: max(var(--table-row-height), var(--hai-touch-target-min, 44px));
    }

    .selection-control :global(.table-scope),
    tfoot :global(.summary-trigger),
    thead :global(.hai-table-density),
    .detail-button,
    .details-toggle,
    .selection-summary button,
    .hai-table-settings,
    .hai-table-columns :global(button),
    .hai-table-columns :global(label) {
      min-width: var(--hai-touch-target-min, 44px);
      min-height: var(--hai-touch-target-min, 44px);
    }
  }
</style>
