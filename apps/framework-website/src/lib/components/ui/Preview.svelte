<script lang='ts'>
  import type { AiMindMapChangePayload, AiTableEditorChangePayload, ArtifactSummary, FilterControlContext, GuideProgress } from '@h-ai/ui'
  import type { CodeWorkspaceActionContext, CodeWorkspaceInspectorContext } from '@h-ai/ui/components/scenes/code/index'
  import type { Component, Snippet } from 'svelte'
  import type { UiField } from '../../ui-catalog.js'
  import type { Values } from './examples.js'
  import type { DemoMode } from './scenarios.js'
  import { core } from '@h-ai/core'
  import { DataTable, FormField, Pagination, SplitPane } from '@h-ai/ui/components/compounds/index'
  import { Badge, Button, Input } from '@h-ai/ui/components/primitives/index'
  import { MetricCard } from '@h-ai/ui/components/scenes/charts/index'
  import { isWeekend, parseDate } from '@internationalized/date'
  import { onDestroy, untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import * as m from '#lib/paraglide/messages.js'
  import { createArtifacts } from './artifact-example.js'
  import { demoActions, demoConfig } from './auth-demo.js'
  import { createProject } from './code-project.js'
  import CredentialProgressExample from './CredentialProgressExample.svelte'
  import CredentialTableExample from './CredentialTableExample.svelte'
  import { createMemberList } from './crud-example.js'
  import NavigationExample from './NavigationExample.svelte'

  import { fileLimits, guideOptions, memberLabels, sampleDocuments, taskLabels, usesHostAction } from './scenarios.js'

  import { createTaskTables } from './table-example.svelte.js'
  import { createWorkReport } from './table-report.js'

  const { Demo, ui, name, fields, values, content, mode, update, report }: {
    mode?: DemoMode
    Demo: Component<Values>
    ui?: typeof import('@h-ai/ui').ui
    name: string
    fields: UiField[]
    values: Values
    content: string
    update: (key: string, value: unknown) => void
    report: (event: string) => void
  } = $props()

  const title = m.ui_title()
  const body = m.ui_design_text()
  let tablePage = $state(1)
  let tablePageSize = $state(untrack(() => mode === 'large'
    ? 25
    : 3))
  const work = untrack(() => mode === 'pages' || mode === 'large'
    ? createWorkReport(mode === 'large'
      ? 10000
      : 6)
    : undefined)
  const tasks = untrack(() => mode === 'details' || mode === 'asyncDetails'
    ? createTaskTables(taskLabels(), values.data as { id: number, name: string }[])
    : undefined)
  const guide = untrack(() => {
    if (name !== 'GuideHost' || !ui)
      return
    const options = guideOptions(mode)
    if (mode !== 'accountProgress')
      return ui.createGuide(options)
    // 本地模拟用户资料，只记录回调名称。
    const records = new SvelteMap<string, GuideProgress>()
    return ui.createGuide({
      ...options,
      async loadProgress({ scope, tourId }) {
        report('loadProgress')
        return records.get(JSON.stringify([scope, tourId])) ?? null
      },
      onProgressChange({ scope, tourId, progress }) {
        report('onProgressChange')
        const key = JSON.stringify([scope, tourId])
        if (progress)
          records.set(key, progress)
        else
          records.delete(key)
      },
    })
  })
  const helpGuide = untrack(() => name === 'HelpCenter' && values.tours
    ? ui?.createGuide({ tours: values.tours as import('@h-ai/ui').GuideTour[], persistence: 'memory' })
    : undefined)
  const recovery = untrack(() => name === 'SessionRecoveryDialog'
    ? ui?.createSessionRecovery()
    : undefined)
  onDestroy(() => {
    guide?.stop()
    helpGuide?.stop()
    recovery?.cancel()
  })

  let visible = $state(false)
  // 确认弹窗在提交期间会禁用取消和 Esc，演示结束后须恢复退出操作。
  $effect(() => {
    if (!values.open || !values.loading)
      return
    const timer = setTimeout(update, 1800, 'loading', false)
    return () => clearTimeout(timer)
  })
  const documents = untrack(() => name === 'ArtifactWorkspace'
    ? createArtifacts(values.artifacts as ArtifactSummary[], sampleDocuments())
    : undefined)

  function handle(event: string, payload?: unknown) {
    // 仅记事件名，表单、文件与认证数据不进入日志或代码区。
    report(event)
    if (['onclose', 'oncancel', 'onconfirm'].includes(event) && 'open' in values)
      update('open', false)
    if (event === 'onselect' && name === 'ActionSheet')
      update('open', false)
    if (event === 'onback' && name === 'MasterDetail')
      update('active', false)
    if (event === 'onback' || event === 'onhome' || event === 'onsubmit')
      return
    if (event === 'onselectionchange' && Array.isArray(payload))
      update('selectedKeys', payload)
    if (event === 'onchange' && (name === 'Calendar' || name === 'DatePicker')) {
      update('value', payload
        ? String(payload)
        : undefined)
    }
    if (event === 'oninput' && payload instanceof Event && ['Input', 'BareInput', 'Textarea'].includes(name)
      && (payload.target instanceof HTMLTextAreaElement || (payload.target instanceof HTMLInputElement && !['password', 'file'].includes(payload.target.type)))) {
      update('value', payload.target.value)
    }
    if (event === 'onchange' || event === 'onselect') {
      const keys: Record<string, string> = {
        ThemeToggle: 'currentTheme',
        ThemeSelector: 'currentTheme',
        LanguageSwitch: 'currentLanguage',
        Tabs: 'active',
        BottomNav: 'active',
        SettingsLayout: 'active',
        Pagination: 'page',
        Switch: 'checked',
        Checkbox: 'checked',
        ToggleCheckbox: 'checked',
        ToggleInput: 'checked',
        ToggleRadio: 'checked',
        AcpSessionList: 'currentId',
        Steps: 'current',
        TagInput: 'tags',
        Select: 'value',
        Radio: 'value',
        Range: 'value',
        Rating: 'value',
        Combobox: 'value',
        Accordion: 'value',
        TreeView: 'selected',
        ArtifactWorkspace: 'selectedId',
        CronExpressionBuilder: 'value',
        ScheduleInput: 'value',
        ThemeColorPicker: 'value',
      }
      if (keys[name] && !(payload instanceof Event))
        update(keys[name], payload)
    }
  }

  const actions = demoActions(event => report(event))
  const statuses = memberLabels().statuses
  const members = untrack(() => name === 'CrudPage' && ui
    ? createMemberList(ui, memberLabels(), mode === 'minimal', mode === 'timestamps')
    : undefined)
  const record = {
    id: '1',
    body,
    status: 'pending',
    updatedAt: 1770000000000,
  }
  const feedback = {
    list: async () => core.ok({
      items: [record],
      total: 1,
      page: 1,
      pageSize: 10,
    }),
    get: async () => core.ok({ report: record, attachments: [] }),
    listMessages: async () => core.ok({
      items: [],
      total: 0,
      page: 1,
      pageSize: 10,
    }),
    addMessage: async () => core.ok({ ...record, attachments: [] }),
    setStatus: async ({ status }: { status: string }) => {
      record.status = status
      report('setStatus')
      return core.ok({ ...record })
    },
  }
  // 改显示选项时保持数据源身份，保留用户打开的标签页。
  const project = untrack(() => name === 'CodeWorkspace'
    ? createProject(m.ui_code_note(), mode === 'markdown'
      ? `# ${m.ui_team()}\n\n${m.ui_slash_hint()}`
      : undefined)
    : undefined)
  const local: Record<string, Values> = {
    AuthPanel: {
      actions,
      onauthenticated: () => report('onauthenticated'),
    },
    SessionRecoveryDialog: {
      recovery,
      actions: {
        ...actions,
        login: async () => {
          report('login')
          return core.ok({
            user: { id: '1' },
          })
        },
      },
    },
    GuideHost: { guide },
    HelpCenter: {
      onstart: (id: string) => {
        report('onstart')
        void helpGuide?.start(id)
      },
    },
    EncryptedInput: {
      onencrypt: async () => m.ui_mock_output(),
    },
    SettingsModal: {
      onthemechange: (theme: string) => {
        update('currentTheme', theme)
        report('onthemechange')
      },
      onlanguagechange: (language: string) => {
        update('currentLanguage', language)
        report('onlanguagechange')
      },
    },
    SensitiveOperationsForm: {
      onsubmit: async () => {
        report('onsubmit')
        return core.ok(undefined)
      },
    },
    FeedbackList: { actions: feedback },
    FeedbackDetail: { actions: feedback },
    FeedbackForm: {
      onsubmit: async () => {
        report('onsubmit')
        return core.ok(record)
      },
    },
    FeedbackModal: {
      getLimits: untrack(() => mode === 'limits'
        ? async () => core.ok(fileLimits)
        : undefined),
      onsubmit: async () => {
        report('onsubmit')
        return core.ok(record)
      },
    },
    ToolWorkspace: {
      onrun: async () => {
        report('onrun')
        return { id: 'demo', status: 'succeeded', result: body }
      },
    },
    ArtifactWorkspace: {
      onread: documents?.onread,
      onsave: untrack(() => mode === 'save'
        ? documents?.onsave
        : undefined),
    },
    AiMindMapEditor: {
      onchange: ({ data }: AiMindMapChangePayload) => {
        report('onchange')
        update('data', data)
      },
    },
    AiTableEditor: {
      ontablechange: ({ nextData }: AiTableEditorChangePayload) => {
        report('ontablechange')
        update('tableData', nextData)
      },
    },
    AcpConfigOptions: {
      onchange: (id: string, value: string | boolean) => {
        report('onchange')
        update('options', (values.options as Values[]).map(option => option.id === id
          ? { ...option, value }
          : option))
      },
    },
    InfiniteScroll: {
      onloadmore: async () => {
        report('onloadmore')
        update('hasMore', false)
      },
    },
    Pagination: {
      onpagesizechange: (size: number) => {
        report('onpagesizechange')
        update('pageSize', size)
        update('page', 1)
      },
    },
  }

  const properties = $derived.by(() => {
    const props: Values = {}
    for (const field of fields) {
      const key = field.name
      if (field.kind === 'event' && (field.required || usesHostAction(name, key, values) || /^(?:onclick|onchange|oninput|onselect|onsubmit|onclose|oncancel|onconfirm|onrefresh|onstop|onback|onhome|onopen|onrowclick|onrespond|onPrimaryAction|onsearch|onreset)$/.test(key)))
        props[key] = (value: unknown) => handle(key, value)
    }
    if (name !== 'TableToolbar' && name !== 'Empty' && fields.some(field => field.name === 'children'))
      props.children = block
    if (mode === 'weekdays')
      props.isDateUnavailable = (date: ReturnType<typeof parseDate>) => isWeekend(date, 'en-US')
    if (name === 'MessageBoxDialog') {
      props.item = {
        id: 'demo',
        title,
        message: content,
        type: mode === 'confirm'
          ? 'confirm'
          : 'alert',
        cancelText: m.ui_reencrypt_cancel(),
        iconType: 'info',
        confirmText: m.ui_back(),
        confirmVariant: 'primary',
        showClose: true,
        resolve: () => { visible = false },
      }
    }
    if (name === 'Popover')
      props.triggerContent = trigger
    if (mode === 'footer')
      Object.assign(props, { children: drawerContent, footer: drawerFooter })
    if (mode === 'customFilter' && name !== 'CrudPage')
      props.filterControl = customFilter
    if (name === 'WorkspaceSidebar')
      props.header = sidebarTitle
    if (name === 'PageLayout')
      Object.assign(props, { header: first, footer: last })
    if (name === 'MasterDetail')
      Object.assign(props, { list, detail: block })
    if (name === 'PermGuard')
      props.fallback = denied
    if (name === 'DataTable' || name === 'CrudPage')
      props.onselectionchange = (keys: unknown) => handle('onselectionchange', keys)
    Object.assign(props, local[name], values)
    for (const field of fields) {
      const value = values[field.name]
      if (field.type === 'DateValue' && typeof value === 'string')
        props[field.name] = parseDate(value)
    }
    return props
  })

  function splitWidth() {
    return typeof values.width === 'number'
      ? values.width
      : undefined
  }
  function splitState() {
    return values.collapsed === 'first' || values.collapsed === 'second'
      ? values.collapsed
      : 'none'
  }
  function changeState(value: string) {
    report('bind:collapsed')
    update('collapsed', value)
  }
  function launch() {
    report('open')
    if (name === 'ToastContainer') {
      if (mode === 'error')
        ui?.toast.error(content)
      else ui?.toast.success(content)
    }
    else if (name === 'MessageContainer') {
      if (mode === 'error')
        ui?.message.error(content)
      else ui?.message.info(content)
    }
    else if (name === 'MessageBoxContainer') {
      if (mode === 'confirm')
        void ui?.messageBox.confirm(content)
      else void ui?.messageBox.alert(content)
    }
    else if (guide) {
      guide.openHelp()
    }
    else if (recovery) {
      recovery.configure(mode === 'phone'
        ? {
          ...demoConfig,
          login: { ...demoConfig.login, sms: true },
        }
        : demoConfig, { id: '1', username: content })
      void recovery.recover()
    }
    else if (name === 'MessageBoxDialog') {
      visible = true
    }
    else {
      update('open', true)
    }
  }
</script>

{#snippet inspector({ file, selection, reveal }: CodeWorkspaceInspectorContext)}
  <div class='space-y-3 p-3 text-sm'>
    <strong>{file.node.name}</strong>
    {#each file.annotations ?? [] as note (note)}
      <button class='block cursor-pointer text-start text-primary hover:underline' type='button' onclick={() => reveal(note.range)}>{note.label}</button>
    {/each}
    {#if selection}<pre class='whitespace-pre-wrap break-all'>{selection.text}</pre>{/if}
  </div>
{/snippet}
{#snippet selectionActions({ openInspector }: CodeWorkspaceActionContext)}
  <button type='button' class='btn btn-xs' onclick={openInspector}>{m.ui_file_inspector()}</button>
{/snippet}

{#snippet denied()}<span class='text-sm text-base-content/65'>{m.ui_access_denied()}</span>{/snippet}
{#snippet first()}<div class='flex flex-1 items-center bg-base-200 p-5 font-semibold'>{title}</div>{/snippet}
{#snippet last()}<div class='border-t border-base-300 p-4 text-sm'>© hai / studio</div>{/snippet}
{#snippet trigger()}<span class='btn btn-sm'>{m.ui_open()}</span>{/snippet}
{#snippet list()}<div class='p-4'><Button onclick={() => update('active', true)}>{m.ui_design()}</Button></div>{/snippet}
{#snippet sidebarTitle()}{m.ui_title()}{/snippet}
{#snippet block()}
  {#if name === 'WorkspaceSidebar'}
    <nav aria-label={m.site_navigation()} class='space-y-1 p-3'>
      <a href='#api' aria-current='page'>{content}</a>
      <a href='#api'>{m.ui_settings()}</a>
    </nav>
  {:else if name === 'IconButton'}
    <span class='icon-[tabler--settings] size-5' title={content}></span>
  {:else if name === 'FormLayout' || name === 'Form'}
    <FormField label={m.ui_name()}><Input disabled={Boolean(values.disabled)} placeholder={content} /></FormField>
    <FormField label={m.ui_account()}><Input disabled={Boolean(values.disabled)} placeholder='Yuki' /></FormField>
  {:else if name === 'FormField'}
    <Input placeholder={content} />
  {:else if name === 'DashboardGrid' || name === 'ReportCard'}
    <MetricCard title={content} value={28} />
    {#if name === 'DashboardGrid'}
      <MetricCard title={m.ui_tasks()} value={12} />
      <MetricCard title={m.ui_members()} value={6} />
    {/if}
  {:else if name === 'AuthShell'}
    <div class='space-y-4'><Input placeholder={m.ui_name()} /><Button variant='primary'>{content}</Button></div>
  {:else if name === 'Dropdown' || name === 'Tooltip'}
    <span class='btn btn-sm'>{content}</span>
  {:else if [
    'SplitPane',
    'MasterDetail',
    'PageLayout',
    'WorkspaceLayout',
  ].includes(name)}
    <div class='min-h-40 p-5'>{content}</div>
  {:else}
    {content}
  {/if}
{/snippet}

{#snippet drawerContent()}
  <div class='space-y-4 text-sm leading-6'>
    {#each [
      m.ui_design(),
      m.ui_release(),
      m.ui_team(),
    ] as heading, i (heading)}
      <section>
        <h4 class='mb-1 font-semibold'>{heading}</h4>
        <p>{[
          m.ui_design_text(),
          m.ui_release_text(),
          m.ui_team_text(),
        ][i]}</p>
      </section>
    {/each}
  </div>
{/snippet}

{#snippet drawerFooter()}
  <Button variant='primary' onclick={() => handle('onclose')}>{m.ui_demo_close()}</Button>
{/snippet}

{#snippet customFilter({ field, controlId, value, setValue, defaultControl }: FilterControlContext)}
  {#if (field.id === 'status' || field.id === 'service') && Array.isArray(field.options)}
    {@const selected = Array.isArray(value)
      ? value.map(String)
      : []}
    <div class='inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-base-content/15 bg-base-100 p-0.5'>
      {#each field.options as option, i (option.value)}
        {@const status = String(option.value)}
        <button type='button' id={i === 0
          ? controlId
          : undefined} aria-label={status} aria-pressed={selected.includes(status)}
                class='min-h-8 flex-1 whitespace-nowrap rounded-md px-2 text-[13px] text-base-content/75 hover:bg-base-200 aria-pressed:bg-primary/10 aria-pressed:font-medium aria-pressed:text-primary pointer-coarse:min-h-11'
                onclick={() => setValue(selected.includes(status)
                  ? selected.filter(item => item !== status)
                  : [...selected, status])}>
          {status}
        </button>
      {/each}
    </div>
  {:else}
    {@render defaultControl()}
  {/if}
{/snippet}

{#snippet memberCard(item: Record<string, unknown>, actions: Snippet, openDetail: (() => void) | undefined)}
  <article class='rounded-box border border-base-content/15 p-4'>
    <button type='button' onclick={openDetail} class='font-semibold'>{String(item.name)}</button>
    <p>{String(item.status)}</p>
    <div class='flex justify-end'>{@render actions()}</div>
  </article>
{/snippet}
{#snippet memberCell(item: Record<string, unknown>, key: string)}
  {#if key === 'status'}
    <Badge size='sm' variant={item.status === statuses[0]
      ? 'success'
      : item.status === statuses[1]
      ? 'warning'
      : 'ghost'}>{String(item.status)}</Badge>
  {:else}
    <span class={key === 'name'
      ? 'font-medium whitespace-nowrap'
      : 'whitespace-nowrap text-base-content/80'}>{String(item[key] ?? '')}</span>
  {/if}
{/snippet}

<div class='demo-host' data-preview={name} class:wide={[
  'SplitPane',
  'SettingsLayout',
  'FormLayout',
  'WorkspaceLayout',
  'WorkspaceNavigation',
  'MasterDetail',
  'AuthShell',
  'DataTable',
  'CrudPage',
  'PageLayout',
  'Chart',
  'CodeWorkspace',
  'AiDocumentEditor',
  'AiTableEditor',
  'ArtifactWorkspace',
  'ToolWorkspace',
  'AiMindMapEditor',
  'Progress',
  'AppBar',
  'Tabs',
  'Timeline',
  'Accordion',
].includes(name)}
     onpointerdowncapture={() => report('pointerdown')} onkeydowncapture={() => report('keydown')}>
  {#if ('open' in values && !['AcpThought', 'Popover', 'AcpToolCard'].includes(name)) || guide || recovery || [
    'MessageBoxDialog',
    'ToastContainer',
    'MessageContainer',
    'MessageBoxContainer',
  ].includes(name)}
    <Button data-guide={guide ? 'ui-help' : undefined} variant='primary' onclick={launch}>{m.ui_open()}</Button>
  {/if}
  {#if project}
    <!-- 单独传入稳定的 source，避免解构整个参数对象时重置文件树和标签页。 -->
    <Demo source={project.source} markdown={project.markdown} initialFile={project.initialFile} initialAncestors={project.initialAncestors}
          size={values.size} toolbarSize={values.toolbarSize} contextMenuSize={values.contextMenuSize} selectionMenuSize={values.selectionMenuSize}
          target={values.target} options={values.options} theme={values.theme} height={values.height} label={values.label}
          inspector={values.target ? inspector : undefined} selectionActions={values.target ? selectionActions : undefined}
          onlocationchange={() => report('onlocationchange')} />
  {:else if helpGuide}
    <Demo {...properties} data-guide='ui-help' />
    {#await import('@h-ai/ui/components/scenes/guide/index') then module}
      <module.GuideHost guide={helpGuide} />
    {/await}
  {:else if name === 'WorkspaceNavigation'}
    <NavigationExample {values} {report} />
  {:else if name === 'SplitPane'}
    <SplitPane {...values} {first} children={block} bind:width={splitWidth, value => update('width', value)} bind:collapsed={splitState, changeState} />
  {:else if name === 'CrudPage' && members}
    <Demo {...properties} crud={members.crud} data={members.controller.data} nav={members.controller.nav}
          card={values.responsiveCards ? memberCard : undefined}
          tableCell={memberCell} filterControl={mode === 'customFilter'
            ? customFilter
            : undefined}
          bind:filtersExpanded={() => values.filtersExpanded, expanded => update('filtersExpanded', expanded)} />
  {:else if name === 'DataTable' && tasks}
    <Demo {...properties} data={mode === 'details'
      ? tasks.rows
      : undefined} loadPage={mode === 'asyncDetails'
      ? tasks.loadPeople
      : undefined}
          bind:density={() => values.density ?? 'normal', value => update('density', value)} onexpandedchange={(keys: (string | number)[]) => {
            update('expandedKeys', keys)
            report('onexpandedchange')
          }}>
      {#snippet rowDetail(item: (typeof tasks.rows)[number])}
        {@const id = item.id}
        <h3 class='sr-only'>{m.ui_table_detail_title({ name: item.name })}</h3>
        <!-- hai-allow CRUD001 -- 官网按所选组件动态切换预览，独立演示 DataTable 的展开行等能力 -->
        <DataTable keyField='id' data={mode === 'details'
          ? (tasks.directions[id] === 'desc'
            ? [...item.tasks].reverse()
            : item.tasks)
          : undefined} striped={false}
                   loadPage={mode === 'asyncDetails'
                     ? item.loadTasks
                     : undefined} pageSize={2}
                   pagination={mode === 'details'
                     ? { showFirstLast: false, showPageInfo: false }
                     : {
                       showFirstLast: false,
                       showJumper: true,
                       showSizeChanger: true,
                       pageSizeOptions: [2, 4],
                     }}
                   columns={[
                     {
                       key: 'name',
                       label: m.ui_tasks(),
                     },
                     {
                       key: 'hours',
                       label: m.ui_table_hours(),
                       align: 'right',
                       sortable: true,
                     },
                   ]}
                   sortKey='hours' sortDir={tasks.directions[id] ?? 'asc'} onsort={(_, dir) => tasks.directions[id] = dir}>
          {#snippet actions(task)}
            <Button size='sm' variant='ghost' class='font-medium text-[color-mix(in_oklab,var(--color-primary)_65%,var(--color-base-content))]' ariaLabel={task.completed
              ? m.ui_table_undo()
              : m.ui_table_done()} onclick={() => tasks.toggle(id, task.id)}>
              <span class={task.completed ? 'icon-[tabler--rotate-2] size-4' : 'icon-[tabler--circle-check] size-4'} aria-hidden='true'></span>
              <span class='task-label'>
                {task.completed
                  ? m.ui_table_undo()
                  : m.ui_table_done()}
              </span>
            </Button>
          {/snippet}
        </DataTable>
      {/snippet}
    </Demo>
  {:else if name === 'DataTable' && work}
    <Demo {...properties} data={work.page(tablePage, tablePageSize)} loadAggregates={work.loadAggregates}
          bind:density={() => values.density ?? 'normal', value => update('density', value)}
          bind:selectionScope={() => values.selectionScope, value => update('selectionScope', value)} />
    <Pagination class='px-4 py-3' size={values.density === 'compact'
      ? 'xs'
      : values.density === 'comfortable'
      ? 'md'
      : 'sm'} total={work.total} pageSize={tablePageSize} bind:page={tablePage}
                showFirstLast={false} showPageInfo={mode === 'large'} showSizeChanger={mode === 'large'}
                pageSizeOptions={[10, 25, 50, 100]} onpagesizechange={(size) => {
                  tablePageSize = size
                  tablePage = 1
                }} />
  {:else if name === 'TreeView'}
    <Demo {...properties} bind:expanded={() => values.expanded, value => update('expanded', value)}
          bind:query={() => values.query ?? '', value => update('query', value)} />
  {:else if name === 'AiDocumentEditor' && values.editable}
    <Demo {...properties} bind:content={() => values.content, value => update('content', value)}
          onpreviewinput={() => report('onpreviewinput')} onpreviewblur={() => report('onpreviewblur')} />
  {:else if name === 'Progress'}
    <CredentialProgressExample {properties} {report} />
  {:else if name === 'CrudFilterBar'}
    <Demo {...properties} bind:filterValues={() => values.filterValues, value => update('filterValues', value)}
          bind:expanded={() => values.expanded, expanded => update('expanded', expanded)} />
  {:else if name === 'TableToolbar'}
    <CredentialTableExample {properties} {report} {update} />
  {:else if name !== 'MessageBoxDialog' || visible}
    <Demo {...properties} />
  {/if}
</div>

<style>
  .demo-host { max-width: 100%; min-width: 0; }
  .wide, [data-preview='TableToolbar'], [data-preview='DashboardGrid'], [data-preview='CrudFilterBar'] { width: 100%; }
  [data-preview$='Form'], [data-preview='FormLayout'], [data-preview='UserProfile'], [data-preview='Skeleton'] { width: min(100%, 26rem); }
  [data-preview='BottomNav'], [data-preview='AppBar'] { transform: translateZ(0); min-height: 6rem; width: 100%; }
  [data-preview='AuthPanel'] { width: min(100%, 24rem); }
  [data-preview='Input'], [data-preview='BareInput'], [data-preview='Textarea'],
  [data-preview='PasswordInput'], [data-preview='EncryptedInput'], [data-preview='Combobox'],
  [data-preview='Select'], [data-preview='DatePicker'] { width: min(100%, 22rem); }
  [data-preview='CronExpressionBuilder'], [data-preview='ScheduleInput'] { width: min(100%, 32rem); }
  [data-preview='Breadcrumb'] :global(.breadcrumbs > ul) {
    flex-wrap: wrap;
    gap: .5rem 0;
    white-space: normal;
    padding-inline: 0;
  }
  [data-preview='Tabs'] :global([role='tablist']) { flex-wrap: wrap; }
  [data-preview='Tabs'] :global([role='tab']) { flex: 1 1 0; padding-inline: .375rem; min-width: 0; height: auto; min-height: 2.75rem; overflow-wrap: anywhere; text-align: center; }
  @container (max-width: 20rem) {
    .task-label { display: none; }
  }
  [data-preview='CrudPage'] {
    background: var(--color-base-100);
    padding: clamp(.75rem, 1.7vw, 1.5rem);
  }
  [data-preview='DataTable'] {
    background: var(--color-base-100);
    padding-block: .75rem;
  }
  [data-preview='TreeView'] {
    width: min(100%, 28rem);
    padding: clamp(.75rem, 2vw, 1.25rem);
    background: var(--color-base-100);
    border: 1px solid color-mix(in oklab, var(--color-base-content) 12%, transparent);
    border-radius: var(--radius-box);
    box-shadow: var(--shadow-soft);
  }
  [data-preview='AiDocumentEditor'] { height: clamp(24rem, 60svh, 35rem); }
  [data-preview='Alert'], [data-preview='FileList'], [data-preview='FileUpload'],
  [data-preview='TagInput'], [data-preview='Range'] { width: min(100%, 26rem); }
  [data-preview='Steps'] { width: min(100%, 42rem); }
  [data-preview='Steps'] :global(.steps) { width: 100%; }
  .demo-host :global(.min-h-screen) { min-height: 22rem; }
</style>
