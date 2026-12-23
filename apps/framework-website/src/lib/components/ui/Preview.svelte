<script lang='ts'>
  import type { AiMindMapChangePayload, AiTableEditorChangePayload, ArtifactSummary } from '@h-ai/ui'
  import type { CodeWorkspaceActionContext, CodeWorkspaceInspectorContext } from '@h-ai/ui/components/scenes/code/index'
  import type { Component } from 'svelte'
  import type { UiField } from '../../ui-catalog.js'
  import type { Values } from './examples.js'
  import type { DemoMode } from './scenarios.js'
  import { core } from '@h-ai/core'
  import { FormField, SplitPane } from '@h-ai/ui/components/compounds/index'
  import { Button, Input } from '@h-ai/ui/components/primitives/index'
  import { MetricCard } from '@h-ai/ui/components/scenes/charts/index'
  import { isWeekend, parseDate } from '@internationalized/date'
  import { onDestroy, untrack } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { createArtifacts } from './artifact-example.js'
  import { demoActions, demoConfig } from './auth-demo.js'
  import { createProject } from './code-project.js'
  import CredentialProgressExample from './CredentialProgressExample.svelte'
  import CredentialTableExample from './CredentialTableExample.svelte'

  import { documentInput } from './document-example.js'
  import { fileLimits, guideOptions, sampleDocuments, usesHostAction } from './scenarios.js'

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
  const guide = untrack(() => name === 'GuideHost'
    ? ui?.createGuide(guideOptions(mode))
    : undefined)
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
  let unsupported = $state(false)
  const editor = documentInput(text => update('content', text), value => unsupported = value)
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
  const columns = [
    {
      key: 'name',
      label: m.ui_name(),
    },
    {
      key: 'status',
      label: m.ui_status(),
    },
  ]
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
    ? createProject(m.ui_code_note())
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
    CrudPage: {
      crud: {
        resource: {
          name: 'preview',
          label: title,
          searchable: false,
          fields: columns,
          api: {},
        },
        api: {},
        getListFields: () => columns,
        getFilterFields: () => [],
        getDetailFields: () => columns.map(column => ({ id: column.key, label: column.label, type: 'text' })),
        getEditFields: () => [],
        getCreateFields: () => [],
        toTableColumns: () => columns,
        getDefaultValues: () => ({}),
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
    if (name === 'AiDocumentEditor' && values.editable) {
      props.onpreviewinput = (event: Event) => {
        report('onpreviewinput')
        editor.onpreviewinput(event)
      }
      props.onpreviewblur = () => {
        report('onpreviewblur')
        editor.onpreviewblur()
      }
    }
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
{#snippet block()}
  {#if name === 'IconButton'}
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

<div class='demo-host' data-preview={name} class:wide={[
  'SplitPane',
  'SettingsLayout',
  'FormLayout',
  'WorkspaceLayout',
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
  'TreeView',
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
    <Demo source={project.source} initialFile={project.initialFile} initialAncestors={project.initialAncestors}
          target={values.target} options={values.options} theme={values.theme} height={values.height} label={values.label}
          inspector={values.target ? inspector : undefined} selectionActions={values.target ? selectionActions : undefined}
          onlocationchange={() => report('onlocationchange')} />
  {:else if helpGuide}
    <Demo {...properties} data-guide='ui-help' />
    {#await import('@h-ai/ui/components/scenes/guide/index') then module}
      <module.GuideHost guide={helpGuide} />
    {/await}
  {:else if name === 'SplitPane'}
    <SplitPane {...values} {first} children={block} bind:width={splitWidth, value => update('width', value)} bind:collapsed={splitState, changeState} />
  {:else if name === 'Progress'}
    <CredentialProgressExample {properties} {report} />
  {:else if name === 'TableToolbar'}
    <CredentialTableExample {properties} {report} {update} />
  {:else if name !== 'MessageBoxDialog' || visible}
    <Demo {...properties} />
    {#if unsupported}<p class='mt-2 text-sm text-warning' role='status'>{m.ui_document_unsupported()}</p>{/if}
  {/if}
</div>

<style>
  .demo-host { max-width: 100%; min-width: 0; }
  .wide, [data-preview='TableToolbar'], [data-preview='DashboardGrid'], [data-preview='CrudFilterBar'] { width: 100%; }
  [data-preview$='Form'], [data-preview='FormLayout'], [data-preview='UserProfile'], [data-preview='Skeleton'] { width: min(100%, 26rem); }
  [data-preview='BottomNav'], [data-preview='AppBar'] { transform: translateZ(0); min-height: 6rem; width: 100%; }
  [data-preview='AuthPanel'] { width: min(100%, 24rem); }
  [data-preview='Alert'], [data-preview='FileList'], [data-preview='FileUpload'],
  [data-preview='TagInput'], [data-preview='Range'] { width: min(100%, 26rem); }
  [data-preview='Steps'] { width: min(100%, 42rem); }
  [data-preview='Steps'] :global(.steps) { width: 100%; }
  .demo-host :global(.min-h-screen) { min-height: 22rem; }
</style>
