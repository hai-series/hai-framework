<!--
  @component CrudPage
  通用 CRUD 页面组件

  基于声明式资源定义，自动生成列表 + 搜索过滤 + 分页 + 详情查看 + 编辑/新建面板 + 删除确认。

  使用 Svelte 5 Runes ($props, $state, $derived, $effect)
  使用 compounds 组件：DataTable, PageHeader, Pagination, Drawer, Modal

  @example
  ```svelte
  <script lang="ts">
    import { CrudPage, type CrudPageProps, ui } from '@h-ai/ui'

    const crud = ui.defineCrud({ name: 'users', label: '用户', fields: [{ id: 'email', label: '邮箱', type: 'email', validation: { required: true } }], api: { list: async () => ({ items: [{ id: 'u1', email: 'ada@example.com' }], total: 1, page: 1, pageSize: 20 }) } })
    const props: CrudPageProps = { crud, data: { items: [{ id: 'u1', email: 'ada@example.com' }], total: 1, page: 1, pageSize: 20 }, permissions: { create: true, update: true, delete: false } }
  </script>
  <CrudPage {...props} responsiveCards cardFields={['email']} />
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes, FilterControlContext } from '../../../types.js'
  import type { WorkspaceContext } from '../../../workspace-context.js'
  import type { CrudFieldDef } from './crud-controller.svelte.js'
  import type { CrudDensity, CrudFormConfig, CrudPageProps, CrudPaginationConfig } from './crud-types.js'
  import type { NavAdapter } from './nav-adapter.js'
  import { getContext, onDestroy, untrack } from 'svelte'
  import { MediaQuery, SvelteURLSearchParams } from 'svelte/reactivity'
  import { uiM } from '../../../messages.js'
  import { errorMessage as operationErrorMessage, toast, useToastFeedback } from '../../../toast.svelte.js'
  import { getDataAttributes } from '../../../utils.js'
  import { workspaceContextKey } from '../../../workspace-context.js'
  import { clearTableSort } from '../../compounds/data-table-preferences.js'
  import DataTable from '../../compounds/DataTable.svelte'
  import PageHeader from '../../compounds/PageHeader.svelte'
  import Pagination from '../../compounds/Pagination.svelte'
  import Button from '../../primitives/Button.svelte'
  import IconButton from '../../primitives/IconButton.svelte'
  import { formatCrudValue } from './crud-field-display.js'
  import { isCrudValueChanged } from './crud-form-validation.js'
  import CrudDeleteConfirm from './CrudDeleteConfirm.svelte'
  import CrudDetailPanel from './CrudDetailPanel.svelte'
  import CrudEditPanel from './CrudEditPanel.svelte'
  import CrudFilterBar from './CrudFilterBar.svelte'
  import { createBrowserNavAdapter } from './nav-adapter.js'

  // ─── 类型定义 ───

  /**
   * 详情/列表对字段定义的局部视图，不是独立的公开资源模型。
   *
   * @example 模块内部上下文
   * ```ts
   * const example: FieldDef = { id: 'email', label: '邮箱', type: 'email', inDetail: true }
   * ```
   */
  type FieldDef = CrudFieldDef

  // 使用 method shorthand 语法（双向协变）以兼容来自 @h-ai/kit 的 CrudOperations 类型
  // 详见：https://www.typescriptlang.org/docs/handbook/release-notes/typescript-2-6.html#strict-function-types
  /**
   * CrudPage 使用的异步资源操作集合。
   *
   * @example 模块内部上下文
   * ```ts
   * const api: CrudApi = { list: async () => ({ items: [{ id: 'u1' }], total: 1, page: 1, pageSize: 20 }) }
   * const page = await api.list({ page: 1 })
   * ```
   */
  type CrudApi = {
    /** 获取当前分页、筛选和排序结果。 */
    list(params: Record<string, unknown>): Promise<{ items: Record<string, unknown>[], total: number, page: number, pageSize: number }>
    /** 按主键获取一条记录。 */
    get?(id: string): Promise<Record<string, unknown> | null>
    /** 创建一条记录。 */
    create?(data: Record<string, unknown>): Promise<Record<string, unknown>>
    /** 更新一条记录。 */
    update?(id: string, data: Record<string, unknown>): Promise<Record<string, unknown>>
    /** 删除一条记录。 */
    remove?(id: string): Promise<void>
  }

  /**
   * 声明式 CRUD 资源及字段转换能力。
   *
   * @example 模块内部上下文
   * ```ts
   * const definition: CrudDef = crud
   * const fields = definition.getListFields()
   * ```
   */
  type CrudDef = {
    /** 资源元信息与后端 API。 */
    resource: {
      /** 资源名称，用于识别当前业务实体。 */
      name: string
      /** 资源标题文案。 */
      label: string | (() => string)
      /** 记录主键字段，默认使用 id。 */
      keyField?: string
      /** 资源字段定义。 */
      fields: FieldDef[]
      /** 默认分页条数。 */
      defaultPageSize?: number
      /** 是否显示搜索框。 */
      searchable?: boolean
      /** 搜索框占位文案。 */
      searchPlaceholder?: string | (() => string)
      /** 资源 CRUD API。 */
      api: CrudApi
    }
    /** 获取列表字段。 */
    getListFields: () => FieldDef[]
    /** 获取筛选字段。 */
    getFilterFields: () => FieldDef[]
    /** 获取新建字段。 */
    getCreateFields: () => FieldDef[]
    /** 获取编辑字段。 */
    getEditFields: () => FieldDef[]
    /** 获取详情字段。 */
    getDetailFields: () => FieldDef[]
    /** 转换为 DataTable 列定义。 */
    toTableColumns: () => Array<{ key: string, label: string, width?: string, align?: string, render?: (item: Record<string, unknown>) => string }>
    /** 生成新建表单默认值。 */
    getDefaultValues: () => Record<string, unknown>
    /** API 操作代理。 */
    api: CrudApi
  }

  // ─── Props ───

  let {
    crud,
    data,
    permissions = {},
    form = {},
    pagination = {},
    density = 'normal',
    rowClickDetail = true,
    detailColumns = [],
    showHeader,
    title,
    description,
    showCreate = true,
    showEdit = true,
    showDelete = true,
    filtersExpanded = $bindable(false),
    filterControl,
    listItemActions,
    tableCell,
    onrowclick,
    editFormExtra,
    detailExtra,
    headerActions,
    toolbarLeading,
    toolbarActions,
    card,
    responsiveCards = false,
    cardFields: cardFieldIds,
    quickFilter,
    sortableColumns = [],
    tablePreferencesKey,
    selection,
    selectedKeys = $bindable([]),
    isRowSelectable,
    onselectionchange,
    batchActions,
    filterSummary,
    showResultCount = false,
    onbeforedelete,
    onaftersubmit,
    onafterdelete,
    onerror,
    basePath = '',
    nav = createBrowserNavAdapter(),
    loading = false,
    loaded = true,
    error,
    onRetry,
    keepPreviousData = true,
    class: className = '',
    ...restProps
  }: {
    /** CRUD 资源定义及其 API 操作。 */
    crud: CrudDef
    /** 当前页数据与服务端分页元数据。 */
    data: { items: Record<string, unknown>[], total: number, page: number, pageSize: number, filters?: Record<string, unknown> }
    /** 新建、编辑、删除权限；未设置的权限默认跟随 API 是否存在。 */
    permissions?: { create?: boolean, update?: boolean, delete?: boolean }
    /** 新建/编辑面板展示配置。 */
    form?: CrudFormConfig
    /** 分页栏展示配置。 */
    pagination?: CrudPaginationConfig
    /** 列表密度，影响行高、操作按钮和面板控件尺寸。 */
    density?: CrudDensity
    /** 点击详情图标是否打开详情面板。 */
    rowClickDetail?: boolean
    /** 点击后打开详情的列 key。 */
    detailColumns?: string[]
    /** 工作区导航已有标题时默认隐藏；可显式开启，独立使用时默认显示。 */
    showHeader?: boolean
    /** 页面标题，省略使用资源名，传 false 隐藏。 */
    title?: string | false
    /** 标题下的说明，允许单独显示。 */
    description?: string
    /** 是否展示默认新建按钮，仍受权限和 API 限制。 */
    showCreate?: boolean
    /** 是否展示列表和详情中的默认编辑按钮。 */
    showEdit?: boolean
    /** 是否展示默认删除按钮。 */
    showDelete?: boolean
    /** 筛选区是否展开，可双向绑定。 */
    filtersExpanded?: boolean
    /** 自定义指定字段的筛选输入，其余项可沿用默认控件。 */
    filterControl?: Snippet<[FilterControlContext]>
    /** 每行额外操作按钮插槽。 */
    listItemActions?: Snippet<[Record<string, unknown>]>
    /** 自定义表格与自动名片中的字段内容，参数依次为行记录和字段 id。 */
    tableCell?: Snippet<[Record<string, unknown>, string]>
    /** 点击表格行时的回调。 */
    onrowclick?: (item: Record<string, unknown>) => void
    /** 编辑表单额外字段插槽。 */
    editFormExtra?: Snippet<[Record<string, unknown> | null, 'create' | 'edit']>
    /** 详情面板额外内容插槽。 */
    detailExtra?: Snippet<[Record<string, unknown>]>
    /** 页面标题右侧额外操作插槽。 */
    headerActions?: Snippet
    /** 查询栏上方左侧内容插槽，可用于放置页面标题或说明。 */
    toolbarLeading?: Snippet
    /** 页面右侧自定义操作插槽。 */
    toolbarActions?: Snippet
    /** 覆盖自动名片，复用本行操作与详情入口。单独传入时固定显示卡片。 */
    card?: CrudPageProps['card']
    /** 按列表字段自动生成名片，排除密码。窄屏默认名片，支持手动切换。启用行选择时保留表格。 */
    responsiveCards?: boolean
    /** 自动名片的字段 id 与顺序。默认沿用列表字段，显式配置时独立于 inList。 */
    cardFields?: readonly string[]
    /** 切换单个已提交的筛选条件。 */
    quickFilter?: CrudPageProps['quickFilter']
    /** 后端支持的可排序列；为空时不显示排序按钮。 */
    sortableColumns?: Array<{ key: string, label: string }>
    /** 表格偏好默认按资源名隔离，传空串关闭列设置和浏览器记忆。 */
    tablePreferencesKey?: string
    /** 表格行选择模式；省略时不显示选择列。 */
    selection?: 'single' | 'multiple'
    /** 按 keyField 选中的键，允许包含其他页的键，不写入浏览器。 */
    selectedKeys?: (string | number)[]
    /** 返回 false 时禁用此行，本页全选会跳过它。 */
    isRowSelectable?: (item: Record<string, unknown>) => boolean
    /** 行选择变化时返回完整键集合。 */
    onselectionchange?: (keys: (string | number)[]) => void
    /** 已选中时的操作，可访问绑定的 selectedKeys。 */
    batchActions?: Snippet
    /** 应用提供已提交条件、来源和清除来源的操作。 */
    filterSummary?: Snippet
    /** 在筛选区显示查询结果总数。 */
    showResultCount?: boolean
    /** 删除前钩子，返回 false 时取消删除。 */
    onbeforedelete?: (item: Record<string, unknown>) => Promise<boolean> | boolean
    /** 新建或编辑成功后的回调。 */
    onaftersubmit?: (item: Record<string, unknown>, mode: 'create' | 'edit') => void
    /** 删除成功后的回调。 */
    onafterdelete?: (item: Record<string, unknown>) => void
    /** 自定义错误回调。 */
    onerror?: (error: string) => void
    /** 列表路由基础路径。 */
    basePath?: string
    /**
     * 路由适配器：用于读取当前 pathname、同步过滤参数到 URL、列表刷新。
     * 默认使用 `createBrowserNavAdapter()`（基于 `globalThis.location`）。
     * SvelteKit 应用应传入 `createSvelteKitNavAdapter()`（来自 `@h-ai/kit/client`），
     * 以获得客户端跳转 + invalidateAll 体验。
     */
    nav?: NavAdapter
    /** 列表是否正在加载；由外部控制器（`createCrudController`）提供，用于展示查询中占位。 */
    loading?: boolean
    /**
     * 是否至少成功加载过一次。仅当 `loaded && total === 0` 时展示空状态，
     * 避免首次请求未回时误显示“暂无数据”。默认 true 以兼容 SvelteKit SSR（数据随页面就绪）。
     */
    loaded?: boolean
    /** 最新一轮加载错误；无可用数据时展示错误信息与重试按钮。 */
    error?: Error | string
    /** 点击“重试”回调；通常传入控制器的 `reload`。 */
    onRetry?: () => void
    /** 失败或刷新时是否保留旧数据（默认 true）；为 false 时加载中展示查询中占位而非旧列表。 */
    keepPreviousData?: boolean
    /** 根节点自定义 class。 */
    class?: string
  } & DataAttributes = $props()

  /** 透传到根节点的 data-* 属性。 */
  const dataAttributes = $derived(getDataAttributes(restProps))
  const workspace = getContext<WorkspaceContext | undefined>(workspaceContextKey)

  // ─── 加载 / 空 / 错误展示态 ───

  /** 是否已有可展示的数据行。 */
  const hasItems = $derived(data.items.length > 0)
  /** 加载失败且无可保留数据：整块替换为错误信息 + 重试。 */
  const showErrorState = $derived(!!error && (!hasItems || !keepPreviousData))
  /** 首次查询（或不保留旧数据时）尚无数据：展示查询中占位，避免误显示空状态。 */
  const showQuerying = $derived(loading && !showErrorState && (!hasItems || !keepPreviousData))
  /** 常规列表区块（含空状态）；仅此区块内才可能出现“暂无数据”。 */
  const showListRegion = $derived(!showErrorState && !showQuerying)
  /** 列表可见但仍在刷新（保留旧数据）：顶部细进度条提示。 */
  const showRefreshing = $derived(showListRegion && loading && hasItems)
  /** 保留旧数据时的错误细条 + 重试，不打断浏览已有列表。 */
  const showErrorBanner = $derived(showListRegion && !!error && hasItems)
  // ─── 状态 ───

  /** 表格行的主键字段。 */
  const keyField = $derived(crud.resource.keyField ?? 'id')
  /** 编辑面板及提交时共用的字段定义。 */
  const editFields = $derived(crud.getEditFields() as FieldDef[])
  /** 当前资源的本地化标题。 */
  const resourceLabel = $derived(resolveText(crud.resource.label))
  /** 同名导航已显示标题时，将页面操作并入筛选工具栏。 */
  const headerTitle = $derived(title === false
    ? ''
    : (title ?? resourceLabel).trim())
  const effectiveShowHeader = $derived((showHeader ?? (!workspace?.title || title !== undefined || !!description?.trim()))
    && (!!description?.trim() || (!!headerTitle && headerTitle !== workspace?.title)))
  /** 根据权限和 API 能力判断是否显示新建入口。 */
  const canCreate = $derived(showCreate && permissions.create !== false && Boolean(crud.api.create))
  /** 根据权限和 API 能力判断是否显示编辑入口。 */
  const canUpdate = $derived(showEdit && permissions.update !== false && Boolean(crud.api.update))
  /** 根据权限和 API 能力判断是否显示删除入口。 */
  const canDelete = $derived(showDelete && permissions.delete !== false && Boolean(crud.api.remove))
  const hasRowActions = $derived(rowClickDetail || canUpdate || canDelete || !!listItemActions)
  /** 当前资源是否支持关键字搜索。 */
  const searchable = $derived(crud.resource.searchable !== false)
  /** 是否使用紧凑列表密度。 */
  const isCompact = $derived(density === 'compact')
  /** 行内操作按钮尺寸。 */
  const actionButtonSize = $derived(isCompact ? 'xs' : 'sm')
  /** 行内操作图标尺寸。 */
  const actionIconClass = $derived(isCompact ? 'size-3.5' : 'size-4')
  /** 分页组件尺寸。 */
  const paginationSize = $derived(isCompact ? 'xs' : 'sm')
  // 表单展示配置（抽屉 / 弹窗）
  /** 编辑/新建面板类型。 */
  const formVariant = $derived(form.variant ?? 'drawer')
  /** 抽屉尺寸预设。 */
  const formDrawerSize = $derived(form.drawerSize ?? '2xl')
  /** 抽屉自定义宽度。 */
  const formDrawerWidth = $derived(form.drawerWidth)
  /** 是否允许拖动并记忆抽屉宽度。 */
  const formDrawerResizable = $derived(form.drawerResizable !== false)
  /** 同一资源的详情与编辑抽屉共享宽度记忆。 */
  const formDrawerWidthStorageKey = $derived(`hai-ui:crud:${crud.resource.name}:drawer-width`)
  /** 弹窗尺寸预设。 */
  const formModalSize = $derived(form.modalSize ?? '2xl')
  /** 弹窗自定义宽度。 */
  const formModalWidth = $derived(form.modalWidth)
  /** 弹窗自定义高度。 */
  const formModalHeight = $derived(form.modalHeight)

  // 分页栏配置
  /** 是否显示每页条数选择器。 */
  const paginationShowSizeChanger = $derived(pagination.showSizeChanger !== false)
  /** 分页多于一页时默认显示跳页输入框。 */
  const paginationShowJumper = $derived(pagination.showJumper ?? (data.total > data.pageSize))
  /** 是否显示记录总数。 */
  const paginationShowTotal = $derived(pagination.showTotal !== false)
  /** 是否显示当前页 / 总页数文案。 */
  const paginationShowPageInfo = $derived(pagination.showPageInfo !== false)
  /** 超过两页时默认显示首页和末页按钮。 */
  const paginationShowFirstLast = $derived(pagination.showFirstLast ?? (data.total > data.pageSize * 2))
  /** 每页条数候选项。 */
  const paginationPageSizeOptions = $derived(pagination.pageSizeOptions ?? [10, 20, 50, 100])

  // 视图状态
  /** 当前打开的详情/编辑面板模式。 */
  let panelMode = $state<'detail' | 'edit' | 'create' | null>(null)
  /** 当前选中的列表记录。 */
  let selectedItem = $state<Record<string, unknown> | null>(null)
  /** 编辑面板的草稿数据。 */
  let formData = $state<Record<string, unknown>>({})
  /** 新建或编辑请求是否进行中。 */
  let submitting = $state(false)
  /** 当前表单错误文案。 */
  let formError = $state('')
  /** 删除确认框是否打开。 */
  let deleteConfirmOpen = $state(false)
  /** 等待确认删除的记录。 */
  let deletingItem = $state<Record<string, unknown> | null>(null)
  /** 删除请求是否进行中。 */
  let deleting = $state(false)
  let deleteError = $state('')
  /** 确认序号及进行中的检查，防止旧确认作用于当前记录。 */
  let deleteConfirmation = 0
  let confirmationPending = false

  onDestroy(() => {
    deleteConfirmation++
  })

  // 过滤状态
  /** 搜索框当前值；提交时才同步到路由。 */
  const appliedSearch = $derived(String(data.filters?.search ?? ''))
  let searchValue = $derived(appliedSearch)
  /** 筛选字段的当前草稿；查询时才提交。 */
  let filterValues = $state<Record<string, unknown>>({})

  // 直接读取已提交的排序，表格挂载时不会用客户端偏好覆盖显式查询条件。
  /** 当前服务端排序字段。 */
  let sortBy = $derived(String(data.filters?.sortBy ?? ''))
  /** 当前服务端排序方向。 */
  let sortDirection = $derived<'asc' | 'desc'>(data.filters?.sortDirection === 'asc'
    ? 'asc'
    : 'desc')
  /** 跨页勾选由页面持有，不参与查询与浏览器偏好。 */
  function updateSelection(keys: (string | number)[]) {
    selectedKeys = keys
    onselectionchange?.(keys)
  }
  const listFields = $derived(crud.getListFields())
  // 显式选择只从资源声明中解析，不读取记录的任意键，也不继承表格的个人列偏好。
  const cardFields = $derived.by(() => {
    if (cardFieldIds === undefined)
      return listFields.filter(field => field.inList !== false && field.type !== 'password')

    const byId = new Map(crud.resource.fields.map(field => [field.id, field]))
    return [
      ...new Set(cardFieldIds),
    ]
      .map(id => byId.get(id))
      .filter((field): field is FieldDef => !!field && field.type !== 'password')
  })
  const cardTitle = $derived(cardFields[0])
  const cardContact = $derived(['email', 'tel', 'url'].includes(cardFields[1]?.type)
    ? cardFields[1]
    : undefined)
  const cardAttributes = $derived(cardFields.slice(cardContact ? 2 : 1))
  const switchable = $derived(responsiveCards && !selection && (!!card || !!cardTitle))
  const narrow = $derived(switchable && typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? new MediaQuery('(max-width: 47.999rem)')
    : undefined)
  let preferCards = $state<boolean>()
  const showCards = $derived(responsiveCards
    ? switchable && (preferCards ?? narrow?.current ?? false)
    : !!card)
  const selectedCount = $derived(!showCards && selection
    ? selectedKeys.length
    : 0)
  /** 列设置与查询重置使用同一表格标识。 */
  const preferenceId = $derived(tablePreferencesKey?.trim() ?? `crud:${crud.resource.name}`)

  // 基础路径
  /** 用于生成列表查询 URL 的基础路径。 */
  const currentBasePath = $derived(basePath || nav.pathname)

  // ─── 工具函数 ───

  /** 解析静态或延迟读取的显示文案。 */
  function resolveText(text: string | (() => string)): string {
    return typeof text === 'function'
      ? text()
      : text
  }

  // 仅在已提交条件改变时覆盖草稿，翻页和排序不能清掉尚未提交的输入。
  const hasAppliedFilters = $derived(!!appliedSearch.trim() || Object.entries(data.filters ?? {}).some(([key, val]) =>
    ![
      'page',
      'pageSize',
      'sortBy',
      'sortDirection',
      'search',
    ].includes(key) && val != null && String(val).trim() !== '',
  ))

  // 排序与分页更新不会替换正在编辑的筛选草稿。
  let lastApplied = ''
  $effect(() => {
    const filters = data.filters ?? {}
    const key = JSON.stringify(Object.entries(filters).filter(([name]) => ![
      'search',
      'page',
      'pageSize',
      'sortBy',
      'sortDirection',
    ].includes(name)))
    if (key === lastApplied)
      return
    lastApplied = key
    const fv: Record<string, unknown> = {}
    for (const f of untrack(() => crud.getFilterFields())) {
      if (filters[f.id] !== undefined) {
        fv[f.id] = filters[f.id]
      }
      if (f.type.trim().toLowerCase() === 'date-range') {
        const startKey = f.startKey ?? `${f.id}Start`
        const endKey = f.endKey ?? `${f.id}End`
        if (filters[startKey] !== undefined)
          fv[startKey] = filters[startKey]
        if (filters[endKey] !== undefined)
          fv[endKey] = filters[endKey]
      }
    }
    filterValues = fv
  })

  // ─── 表格列 ───

  /** 资源定义生成的基础列表列。 */
  const tableColumns = $derived(crud.toTableColumns())
  // ─── 导航 ───

  // 路由导航已交付新列表时不再重复取数；内存控制器仍通过 refresh 执行查询。
  async function navigateList(url: string) {
    // 路由导航可能被会话检查暂时拦截。异步宿主负责加载，
    // 同步控制器只更新查询参数，需要显式取数。
    const navigation = nav.navigate(url)
    if (navigation === undefined)
      await nav.refresh?.()
    else
      await navigation
  }

  /** 合并搜索、筛选、排序和分页状态，并交给宿主导航器刷新列表。 */
  function navigateWithParams(overrides: Record<string, string | number>, conditions: Record<string, unknown> = data.filters ?? {}) {
    /** 只包含有效值的查询参数容器。 */
    const params = new SvelteURLSearchParams()
    /** 当前状态与本次覆盖值合并后的完整查询对象。 */
    const merged: Record<string, unknown> = {
      ...conditions,
      search: data.filters?.search ?? '',
      page: data.page,
      pageSize: data.pageSize,
      sortBy,
      sortDirection,
      ...overrides,
    }

    for (const [key, val] of Object.entries(merged)) {
      if (val == null)
        continue
      if (Array.isArray(val)) {
        for (const token of new Set(val.map(String)))
          params.append(key, token)
        continue
      }
      /** 统一转换后的查询值。 */
      const strVal = String(val)
      const isDefaultPageSize = key === 'pageSize' && val === crud.resource.defaultPageSize
      if (strVal && !(key === 'page' && strVal === '1') && !isDefaultPageSize) {
        params.set(key, strVal)
      }
    }

    /** 序列化后的查询字符串。 */
    const qs = params.toString()
    /** 交给宿主路由的目标 URL。 */
    const url = `${currentBasePath}${qs
      ? `?${qs}`
      : ''}`
    void navigateList(url)
  }

  /** 提交关键字搜索并回到第一页。 */
  function handleSearch(search: string) {
    navigateWithParams({ search, page: 1 }, filterValues)
  }

  /** 不把查询表单中尚未提交的草稿合并到快捷筛选。 */
  function handleQuickFilter(key: string, value: string) {
    navigateWithParams({
      [key]: value,
      page: 1,
      sortDirection: sortBy ? sortDirection : '',
    })
  }

  /** 切换页码。 */
  function handlePageChange(newPage: number) {
    navigateWithParams({ page: newPage })
  }

  /** 修改每页条数并回到第一页。 */
  function handlePageSizeChange(newPageSize: number) {
    navigateWithParams({ pageSize: newPageSize, page: 1 })
  }

  /** 清空搜索、筛选、排序并恢复默认分页。 */
  function handleResetFilters() {
    searchValue = ''
    filterValues = {}
    sortBy = ''
    sortDirection = 'desc'
    if (!card || responsiveCards)
      clearTableSort(preferenceId)
    void navigateList(currentBasePath)
  }

  /** 提交服务端排序条件。 */
  function handleSort(key: string, direction: 'asc' | 'desc') {
    sortBy = key
    sortDirection = direction
    navigateWithParams({ sortBy: key, sortDirection: direction, page: 1 })
  }

  // ─── 打开/关闭抽屉 ───

  /** 打开记录详情面板。 */
  function openDetail(item: Record<string, unknown>) {
    selectedItem = item
    panelMode = 'detail'
  }

  /** 打开新建面板并填充默认值。 */
  function openCreate() {
    selectedItem = null
    formData = {
      ...crud.getDefaultValues(),
    }
    formError = ''
    panelMode = 'create'
  }

  /** 打开编辑面板并复制当前记录作为草稿。 */
  function openEdit(item: Record<string, unknown>) {
    // 保留打开时的值，列表刷新不能改变当前草稿的比较基准。
    selectedItem = $state.snapshot(item)
    formData = { ...item }
    formError = ''
    panelMode = 'edit'
  }

  /** 关闭详情或编辑面板并清理临时状态。 */
  function closePanel() {
    panelMode = null
    selectedItem = null
    formError = ''
  }

  /** 将详情面板切换为当前记录的编辑面板。 */
  function switchToEdit() {
    if (selectedItem) {
      openEdit(selectedItem)
    }
  }

  // ─── 提交 ───

  /** 面板已过滤不可写字段，这里只提交相对打开时发生的变化。 */
  function changedFields(original: Record<string, unknown>, submitted: Record<string, unknown>) {
    const fields = new Map(editFields.map(field => [field.id, field]))
    return Object.fromEntries(Object.entries(submitted).filter(([key, value]) =>
      isCrudValueChanged(fields.get(key), original[key], value)))
  }

  /** 根据当前面板模式调用新建或更新 API。 */
  async function handleSubmit(submitData: Record<string, unknown>) {
    formError = ''
    submitting = true

    try {
      if (panelMode === 'create' && crud.api.create) {
        /** 创建 API 返回的记录；空返回时传递空对象以保持回调稳定。 */
        const result = await crud.api.create(submitData)
        const submitted = (result ?? {}) as Record<string, unknown>
        closePanel()
        toast.success(uiM('crud_submit_success'))
        onaftersubmit?.(submitted, 'create')
        await nav.refresh?.()
      }
      else if (panelMode === 'edit' && crud.api.update && selectedItem) {
        /** 当前编辑记录的稳定主键。 */
        const id = String(selectedItem[keyField])
        const changes = changedFields(selectedItem, submitData)
        if (!Object.keys(changes).length) {
          closePanel()
          return
        }
        /** 更新 API 返回的记录。 */
        const result = await crud.api.update(id, changes)
        const submitted = (result ?? {}) as Record<string, unknown>
        closePanel()
        toast.success(uiM('crud_submit_success'))
        onaftersubmit?.(submitted, 'edit')
        await nav.refresh?.()
      }
    }
    catch (e) {
      /** 未知异常只显示本地化操作提示与关联编号。 */
      const msg = operationErrorMessage(e, uiM('crud_submit_failed'))
      formError = msg
      onerror?.(msg)
    }
    finally {
      submitting = false
    }
  }

  // ─── 删除 ───

  /** 打开删除确认框并记录待删除项。 */
  function requestDelete(item: Record<string, unknown>) {
    if (deleting)
      return
    deleteConfirmation++
    confirmationPending = false
    deleteError = ''
    deletingItem = item
    deleteConfirmOpen = true
  }

  /** 执行删除前钩子、删除请求和刷新流程。 */
  async function confirmDelete(): Promise<boolean> {
    const item = deletingItem
    const api = crud.api
    if (!deleteConfirmOpen || !item || !api.remove || confirmationPending)
      return false

    const confirmation = deleteConfirmation
    const id = String(item[keyField])
    confirmationPending = true
    deleteError = ''
    try {
      if (onbeforedelete) {
        const proceed = await onbeforedelete(item)
        if (confirmation !== deleteConfirmation)
          return false
        if (!proceed) {
          cancelDelete()
          return false
        }
      }

      deleting = true
      await api.remove(id)
      if (confirmation !== deleteConfirmation)
        return false
      deleteConfirmOpen = false
      deletingItem = null
      // 如果删除的是当前详情/编辑中的项，关闭抽屉
      if (selectedItem && String(selectedItem[keyField]) === id) {
        closePanel()
      }
      toast.success(uiM('crud_delete_success'))
      onafterdelete?.(item)
      await nav.refresh?.()
      return confirmation === deleteConfirmation
    }
    catch (e) {
      if (confirmation === deleteConfirmation) {
        deleteError = operationErrorMessage(e, uiM('crud_delete_failed'))
        onerror?.(deleteError)
      }
      return false
    }
    finally {
      if (confirmation === deleteConfirmation) {
        confirmationPending = false
        deleting = false
      }
    }
  }

  /** 取消删除并清理确认状态。 */
  function cancelDelete() {
    deleteConfirmation++
    confirmationPending = false
    deleteError = ''
    deleteConfirmOpen = false
    deletingItem = null
  }

  // 搜索占位符
  /** 搜索框最终显示的占位文案。 */
  const searchPlaceholderText = $derived(
    crud.resource.searchPlaceholder
      ? resolveText(crud.resource.searchPlaceholder)
      : uiM('crud_search_placeholder'),
  )

  // 构建编辑/新建字段
  /** 新建面板字段。 */
  const createFields = $derived(crud.getCreateFields() as FieldDef[])
  /** 详情面板字段。 */
  const detailFields = $derived(crud.getDetailFields() as FieldDef[])
  /** 工具栏筛选字段。 */
  const filterFields = $derived(crud.getFilterFields() as FieldDef[])

  /** 新建操作与查询共享首行，工具栏补充操作仍可独立渲染。 */
  const hasQuery = $derived(searchable || filterFields.length > 0 || selectedCount > 0)
  const showToolbarActions = $derived(!!toolbarActions && !toolbarLeading)

  /** 当前详情/编辑面板标题。 */
  const panelTitle = $derived(
    panelMode === 'create'
      ? uiM('crud_create_title', { resource: resourceLabel })
      : panelMode === 'edit'
      ? uiM('crud_edit_title', { resource: resourceLabel })
      : uiM('crud_detail_title', { resource: resourceLabel }),
  )

  // 面板 open 状态
  /** 详情面板开关。 */
  const detailOpen = $derived(panelMode === 'detail')
  /** 编辑/新建面板开关。 */
  const editOpen = $derived(panelMode === 'create' || panelMode === 'edit')

  // 用于 DataTable 的 columns（含自定义渲染）
  /** DataTable 列定义，补充受控排序所需的列元数据。 */
  const timeKeys = $derived(new Set(listFields.filter(field =>
    field.type === 'date' || field.type === 'datetime').map(field => field.id)))
  const dtColumns = $derived(
    tableColumns.map(col => ({
      key: col.key,
      label: col.label,
      width: col.width ?? (timeKeys.has(col.key)
        ? 'max-content'
        : undefined),
      align: col.align as 'left' | 'center' | 'right' | undefined,
      sortable: sortableColumns.some(column => column.key === col.key),
      render: col.render
        ? (item: Record<string, unknown>) => col.render!(item)
        : undefined,
      onclick: detailColumns.includes(col.key)
        ? (item: Record<string, unknown>) => openDetail(item)
        : undefined,
    })),
  )
  useToastFeedback(() => error
    ? typeof error === 'string'
      ? error
      : uiM('crud_load_failed')
    : '')
  useToastFeedback(() => deleteError)
</script>

{#snippet rowActions(item: Record<string, unknown>)}
  {#if rowClickDetail}
    <IconButton
      class='max-sm:min-h-11 max-sm:min-w-11'
      variant='ghost'
      size={actionButtonSize}
      tooltip={uiM('crud_detail')}
      onclick={(event) => {
        event.stopPropagation()
        openDetail(item)
      }}
    >
      <span class='icon-[tabler--eye] {actionIconClass}'></span>
    </IconButton>
  {/if}
  {#if canUpdate}
    <IconButton
      variant='ghost'
      size={actionButtonSize}
      class='max-sm:min-h-11 max-sm:min-w-11'
      tooltip={uiM('crud_edit')}
      onclick={(event) => {
        event.stopPropagation()
        openEdit(item)
      }}
    >
      <span class='icon-[tabler--edit] {actionIconClass}'></span>
    </IconButton>
  {/if}
  {#if canDelete}
    <IconButton
      variant='ghost'
      size={actionButtonSize}
      tooltip={uiM('crud_delete')}
      onclick={(event) => {
        event.stopPropagation()
        requestDelete(item)
      }}
      class='max-sm:min-h-11 max-sm:min-w-11 text-error/85 hover:bg-error/8 hover:text-error'
    >
      <span class='icon-[tabler--trash] {actionIconClass}'></span>
    </IconButton>
  {/if}
  {#if listItemActions}
    {@render listItemActions(item)}
  {/if}
{/snippet}

{#snippet cardValue(item: Record<string, unknown>, field: FieldDef)}
  {#if tableCell}
    {@render tableCell(item, field.id)}
  {:else}
    {field.render
      ? field.render(item[field.id], item)
      : formatCrudValue(field, item[field.id])}
  {/if}
{/snippet}

{#snippet cardField(item: Record<string, unknown>, field: FieldDef)}
  {#if detailColumns.includes(field.id)}
    <button type='button' class='max-w-full cursor-pointer rounded-field text-start hover:underline'
            onclick={() => openDetail(item)}>{@render cardValue(item, field)}</button>
  {:else}
    {@render cardValue(item, field)}
  {/if}
{/snippet}

{#snippet defaultCard(item: Record<string, unknown>)}
  <article class={[
    'hai-crud-card',
    { 'is-compact': isCompact },
  ]}>
    <div class='hai-crud-card-heading'>
      <h3>{@render cardField(item, cardTitle)}</h3>
      {#if cardContact}
        <div class='hai-crud-contact'>{@render cardField(item, cardContact)}</div>
      {/if}
      {#if hasRowActions}
        <div class='hai-crud-card-actions'>{@render rowActions(item)}</div>
      {/if}
    </div>
    {#if cardAttributes.length}
      <dl>
        {#each cardAttributes as field (field.id)}
          <dt>{resolveText(field.label)}</dt>
          <dd>{@render cardField(item, field)}</dd>
        {/each}
      </dl>
    {/if}
  </article>
{/snippet}

{#snippet listEmpty()}
  {#if hasAppliedFilters}
    <div class='flex flex-wrap items-center justify-center gap-2'>
      <span>{uiM('crud_no_match')}</span>
      <button type='button' class='btn btn-ghost btn-sm hai-fg-primary' onclick={handleResetFilters}>{uiM('crud_clear_search')}</button>
    </div>
  {:else}
    <div class='flex flex-wrap items-center justify-center gap-2'>
      <span>{uiM('data_table_empty')}</span>
      {#if canCreate}<Button variant='outline' size='sm' onclick={openCreate}>{uiM('crud_create_title', { resource: resourceLabel })}</Button>{/if}
    </div>
  {/if}
{/snippet}

{#snippet viewSwitch()}
  <div class='hai-crud-view ml-auto flex shrink-0 rounded-field bg-base-200 p-1' role='group' aria-label={uiM('crud_view')}>
    <button type='button' title={uiM('crud_table_view')} aria-label={uiM('crud_table_view')} aria-pressed={!showCards} onclick={() => preferCards = false}>
      <span class='icon-[tabler--list] size-5' aria-hidden='true'></span>
    </button>
    <button type='button' title={uiM('crud_card_view')} aria-label={uiM('crud_card_view')} aria-pressed={showCards} onclick={() => preferCards = true}>
      <span class='icon-[tabler--layout-grid] size-5' aria-hidden='true'></span>
    </button>
  </div>
{/snippet}

{#snippet headerWithView()}
  {@render headerActions?.()}
  {@render viewSwitch()}
{/snippet}

<div {...dataAttributes} class='hai-crud-page flex h-full min-h-0 min-w-0 flex-1 flex-col gap-4 {className}'>
  {#if effectiveShowHeader}
    <PageHeader title={headerTitle} description={description?.trim()} actions={switchable && !toolbarLeading
      ? headerWithView
      : headerActions} class='mb-0 shrink-0' />
  {/if}

  {#if toolbarLeading || (switchable && !effectiveShowHeader)}
    <div class='flex min-w-0 shrink-0 flex-wrap items-center gap-2'>
      {#if toolbarLeading}<div class='min-w-0 flex-1'>{@render toolbarLeading()}</div>{/if}
      {#if toolbarLeading && toolbarActions}<div class='flex max-w-full flex-wrap items-center gap-2'>{@render toolbarActions()}</div>{/if}
      {#if switchable}{@render viewSwitch()}{/if}
    </div>
  {/if}

  <!-- 列表与工作区共用一个平面。短列表自然收尾，长列表仅在数据区滚动。 -->
  <div class='hai-crud-list flex min-h-0 min-w-0 flex-1 flex-col'>
    {#if hasQuery || canCreate || showToolbarActions || (!effectiveShowHeader && headerActions)}
      <div class='hai-crud-query flex min-w-0 shrink-0 flex-wrap items-start gap-2 pb-3 sm:gap-3 sm:pb-4'>
        {#if canCreate || showToolbarActions || (!effectiveShowHeader && headerActions)}
          <div class='flex max-w-full flex-wrap items-center gap-2'>
            {#if canCreate}
              <Button variant='primary' size='sm' class='min-h-9 shadow-none' onclick={openCreate}>
                <span class='icon-[tabler--plus] size-4' aria-hidden='true'></span>{uiM('crud_create')}
              </Button>
            {/if}
            {#if !effectiveShowHeader}{@render headerActions?.()}{/if}
            {#if showToolbarActions}{@render toolbarActions?.()}{/if}
          </div>
        {/if}
        {#if hasQuery}
          <CrudFilterBar {filterControl} bind:expanded={filtersExpanded} class='min-w-0 flex-[1_1_13rem] sm:flex-[1_1_28rem]'
                         {selectedCount} {batchActions} onclearselection={() => updateSelection([])}
                         {searchable} searchPlaceholder={searchPlaceholderText} bind:searchValue {filterFields} bind:filterValues onsearch={handleSearch} onreset={handleResetFilters} />
        {/if}
      </div>
    {/if}
    {#if quickFilter?.options.length}
      <div role='group' aria-label={quickFilter.label} class='hai-crud-quick flex min-w-0 shrink-0 flex-wrap items-center gap-1.5 pb-3'>
        {#each quickFilter.options as option (option.value)}
          <button type='button' aria-pressed={String(data.filters?.[quickFilter.key] ?? '') === option.value}
                  onclick={() => quickFilter && handleQuickFilter(quickFilter.key, option.value)}>
            {option.label}
          </button>
        {/each}
      </div>
    {/if}
    {#if filterSummary || (showResultCount && loaded)}
      <div class='flex min-w-0 shrink-0 flex-wrap items-center gap-2 text-sm text-base-content/80 has-[>*]:pb-3 [overflow-wrap:anywhere]'>
        {@render filterSummary?.()}
        {#if showResultCount && loaded}
          <span role='status' class='ml-auto tabular-nums'>{uiM('pagination_total', { count: data.total })}</span>
        {/if}
      </div>
    {/if}
    {#if showQuerying}
      <!-- 首次查询：展示查询中占位，避免请求未回时误显示“暂无数据” -->
      <div class='flex min-h-40 flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-sm text-base-content/80'>
        <span class='loading loading-spinner loading-md text-base-content/40'></span>
        <span>{uiM('crud_loading')}</span>
      </div>
    {:else if showErrorState}
      <!-- 空数据区域保留可恢复状态，具体失败原因由 Toast 展示。 -->
      <div class='flex min-h-40 flex-1 flex-col items-center justify-center gap-3 px-4 py-10 text-sm'>
        <span class='icon-[tabler--alert-triangle] size-8 text-error/70'></span>
        <p class='max-w-md text-center text-base-content/80'>{uiM('crud_load_failed')}</p>
        {#if onRetry}
          <Button size={actionButtonSize} onclick={() => onRetry?.()}>
            <span class='icon-[tabler--refresh] mr-1 size-4'></span>
            {uiM('crud_retry')}
          </Button>
        {/if}
      </div>
    {:else}
      {#if showErrorBanner}
        <!-- 保留旧数据时仍提供原地重试入口。 -->
        <div role='status' class='flex items-center justify-between gap-3 border-b border-base-content/8 px-3 py-2 text-sm'>
          <span>{uiM('crud_previous')}</span>
          {#if onRetry}
            <button type='button' class='shrink-0 font-medium underline underline-offset-2' onclick={() => onRetry?.()}>{uiM('crud_retry')}</button>
          {/if}
        </div>
      {/if}
      {#if showRefreshing}
        <!-- 保留旧数据的刷新态：顶部细进度提示 -->
        <div class='h-0.5 w-full overflow-hidden'>
          <div class='h-full w-1/3 animate-pulse rounded-full bg-primary/60'></div>
        </div>
      {/if}
      {#if showCards}
        <!-- 卡片视图使用独立滚动容器，分页栏始终保留在容器外。 -->
        <div class='hai-crud-cards min-h-0 flex-initial overflow-auto'>
          {#if hasItems}
            <div class={[
              'grid min-h-full grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] content-start',
              isCompact
                ? 'gap-2 pb-3'
                : 'gap-3 pb-4',
            ]}>
              {#each data.items as item (String(item[keyField]))}
                {#snippet itemActions()}
                  {@render rowActions(item)}
                {/snippet}
                {#if card}
                  {@render card(item, itemActions, rowClickDetail || detailColumns.length
                    ? () => openDetail(item)
                    : undefined)}
                {:else}
                  {@render defaultCard(item)}
                {/if}
              {/each}
            </div>
          {:else if loaded}
            <div class='flex min-h-full items-center justify-center px-4 text-sm text-base-content/80'>
              {@render listEmpty()}
            </div>
          {:else}
            <!-- 惰性页签尚未激活：既未加载也无数据，留白不显示空状态 -->
            <div class='min-h-full'></div>
          {/if}
        </div>
      {:else if loaded || hasItems}
        <!-- DataTable 自身同时承接横向和纵向滚动，确保 sticky 表头与数据行共享滚动上下文。 -->
        <DataTable
          data={data.items}
          columns={dtColumns}
          preferencesKey={preferenceId}
          {selection} {selectedKeys} {isRowSelectable} onselectionchange={updateSelection}
          keyField={keyField}
          loading={false}
          striped={false}
          sortKey={sortBy || undefined}
          sortDir={sortBy ? sortDirection : null}
          onsort={handleSort}
          class='hai-crud-scroll min-h-0 min-w-0 flex-initial overflow-auto'
          {density}
          cell={tableCell}
          empty={listEmpty}
          {onrowclick}
          actions={hasRowActions ? rowActions : undefined}
        />
      {:else}
        <!-- 惰性页签未激活：既未加载也无数据，留白不显示空状态 -->
        <div class='min-h-40 flex-1'></div>
      {/if}

      <div class='hai-crud-pagination shrink-0 border-t border-base-content/10 pt-3'>
        <Pagination
          page={data.page}
          total={data.total}
          pageSize={data.pageSize}
          size={paginationSize}
          showTotal={paginationShowTotal}
          showJumper={paginationShowJumper}
          showSizeChanger={paginationShowSizeChanger}
          showPageInfo={paginationShowPageInfo}
          showFirstLast={paginationShowFirstLast}
          pageSizeOptions={paginationPageSizeOptions}
          onchange={handlePageChange}
          onpagesizechange={handlePageSizeChange}
        />
      </div>
    {/if}
  </div>
</div>

<!-- 详情：抽屉或弹窗 -->
<CrudDetailPanel
  open={detailOpen}
  item={selectedItem}
  fields={detailFields}
  {density}
  title={panelTitle}
  variant={formVariant}
  size={formDrawerSize}
  drawerWidth={formDrawerWidth}
  drawerResizable={formDrawerResizable}
  drawerWidthStorageKey={formDrawerWidthStorageKey}
  modalSize={formModalSize}
  modalWidth={formModalWidth}
  modalHeight={formModalHeight}
  canEdit={canUpdate}
  onedit={switchToEdit}
  onclose={closePanel}
  {detailExtra}
/>

<!-- 编辑/新建：抽屉或弹窗 -->
<CrudEditPanel
  open={editOpen}
  mode={panelMode === 'create'
    ? 'create'
    : 'edit'}
  fields={panelMode === 'create'
    ? createFields
    : editFields}
  {density}
  bind:formData
  title={panelTitle}
  variant={formVariant}
  size={formDrawerSize}
  drawerWidth={formDrawerWidth}
  drawerResizable={formDrawerResizable}
  drawerWidthStorageKey={formDrawerWidthStorageKey}
  modalSize={formModalSize}
  modalWidth={formModalWidth}
  modalHeight={formModalHeight}
  {submitting}
  error={formError}
  columns={form?.columns}
  labelPosition={form?.labelPosition}
  labelWidth={form?.labelWidth}
  errorDisplay={form?.errorDisplay}
  passwordPolicy={form?.passwordPolicy}
  onsubmit={handleSubmit}
  onclose={closePanel}
  {editFormExtra}
  editingItem={selectedItem}
/>

<!-- 删除确认对话框 -->
<CrudDeleteConfirm
  bind:open={deleteConfirmOpen}
  loading={deleting}
  onconfirm={confirmDelete}
  oncancel={cancelDelete}
/>

<style>
  .hai-crud-card {
    container: crud-card / inline-size;
    min-width: 0;
    padding: 1rem;
    border: 1px solid color-mix(in srgb, var(--color-base-content) 14%, transparent);
    border-radius: min(var(--radius-box), .625rem);
    background: var(--color-base-100);
    font-size: .875rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .hai-crud-card.is-compact {
    padding: .75rem;
    font-size: .8125rem;
  }
  .hai-crud-card:focus-within {
    border-color: var(--color-primary);
  }
  .hai-crud-card-heading {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: .25rem .75rem;
  }
  .hai-crud-card h3 {
    font-size: 1.125em;
    line-height: 1.4;
    font-weight: 600;
  }
  .hai-crud-contact {
    grid-column: 1;
  }
  .hai-crud-contact, .hai-crud-card dt {
    color: color-mix(in srgb, var(--color-base-content) 72%, transparent);
  }
  .hai-crud-card-actions {
    grid-area: 1 / 2;
    display: flex;
    flex-wrap: wrap;
    justify-content: end;
    align-items: center;
    gap: .25rem;
    /* 为三个触控按钮保留一行，额外操作可继续换行。 */
    max-width: max(8.75rem, 45cqi);
  }
  .hai-crud-contact + .hai-crud-card-actions {
    grid-row: 1 / span 2;
  }
  .hai-crud-card-actions:empty {
    display: none;
  }
  .hai-crud-card dl {
    display: grid;
    grid-template-columns: fit-content(40%) minmax(0, 1fr);
    gap: .5rem 1rem;
    align-items: baseline;
    margin-top: .875em;
    border-top: 1px solid color-mix(in srgb, var(--color-base-content) 10%, transparent);
    padding-top: .875em;
  }
  .hai-crud-card dd {
    text-align: end;
    font-variant-numeric: tabular-nums;
  }
  @container crud-card (width < 20rem) {
    .hai-crud-contact + .hai-crud-card-actions {
      grid-row: 1;
    }
    .hai-crud-contact {
      grid-column: 1 / -1;
    }
  }
  @container crud-card (width < 12rem) {
    .hai-crud-card-heading h3 {
      grid-column: 1 / -1;
    }
    .hai-crud-card-heading .hai-crud-card-actions {
      grid-area: auto / 1 / auto / -1;
      max-width: 100%;
    }
  }
  .hai-crud-view button, .hai-crud-quick button {
    display: grid;
    place-items: center;
    min-height: 2rem;
    border-radius: var(--radius-field);
    color: color-mix(in srgb, var(--color-base-content) 78%, transparent);
    cursor: pointer;
  }
  .hai-crud-view button {
    width: 2.5rem;
    border-radius: max(.125rem, calc(var(--radius-field) - .15rem));
  }
  .hai-crud-quick button {
    min-width: 0;
    padding: .5rem 1rem;
    font-size: .875rem;
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .hai-crud-view button:hover, .hai-crud-quick button:hover {
    background-color: color-mix(in srgb, var(--color-primary) 8%, transparent);
  }
  .hai-crud-view button[aria-pressed='true'] {
    background: var(--color-base-100);
    box-shadow: 0 1px 4px rgb(0 0 0 / 12%);
    color: var(--color-base-content);
  }
  .hai-crud-quick button[aria-pressed='true'] {
    font-weight: 650;
    color: var(--color-primary-content);
    background-color: var(--color-primary);
  }
  @media (max-width: 40rem) {
    .hai-crud-quick button {
      flex: 1 1 auto;
      padding-inline: .5rem;
    }
    .hai-crud-page:has(.hai-crud-view) {
      gap: .5rem;
    }
  }
  @media (pointer: coarse) {
    .hai-crud-view button, .hai-crud-quick button {
      min-width: 2.75rem;
      min-height: 2.75rem;
    }
  }
</style>
