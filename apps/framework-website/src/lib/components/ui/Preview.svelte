<script lang='ts'>
  import type { Component } from 'svelte'
  import type { UiField } from '../../ui-catalog.js'
  import type { Values } from './examples.js'
  import { core } from '@h-ai/core'
  import { SplitPane } from '@h-ai/ui/components/compounds/index'
  import { Button, Input } from '@h-ai/ui/components/primitives/index'
  import { MetricCard } from '@h-ai/ui/components/scenes/charts/index'
  import { onDestroy, untrack } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { demoActions, demoConfig } from './auth-demo.js'

  import CredentialProgressExample from './CredentialProgressExample.svelte'
  import CredentialTableExample from './CredentialTableExample.svelte'

  const { Demo, ui, name, fields, values, content, update, report }: {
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
    ? ui?.createGuide({
      tours: [],
      persistence: 'memory',
      articles: [
        { id: 'demo', title, content: body },
      ],
    })
    : undefined)
  const recovery = untrack(() => name === 'SessionRecoveryDialog'
    ? ui?.createSessionRecovery()
    : undefined)
  onDestroy(() => {
    guide?.stop()
    recovery?.cancel()
  })

  let visible = $state(false)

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
    if (event === 'oninput' && payload instanceof Event && name === 'Input' && payload.target instanceof HTMLInputElement && payload.target.type !== 'password')
      update('value', payload.target.value)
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
        Steps: 'current',
        TagInput: 'tags',
        Select: 'value',
        Radio: 'value',
        Range: 'value',
        Rating: 'value',
        Combobox: 'value',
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
  }
  const file = { kind: 'file', id: 'hello', name: 'hello.ts' }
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
    FeedbackList: { actions: feedback },
    FeedbackDetail: { actions: feedback },
    FeedbackForm: {
      onsubmit: async () => {
        report('onsubmit')
        return core.ok(record)
      },
    },
    FeedbackModal: {
      onsubmit: async () => {
        report('onsubmit')
        return core.ok(record)
      },
    },
    CodeWorkspace: {
      source: {
        listChildren: () => [file],
        readFile: () => ({ text: 'export const hello = "hai"', language: 'typescript' }),
      },
      initialFile: file,
    },
    ToolWorkspace: {
      onrun: async () => {
        report('onrun')
        return {
          content: [
            { type: 'text', text: body },
          ],
        }
      },
    },
    ArtifactWorkspace: {
      onread: async () => ({
        id: '1',
        title,
        kind: 'markdown',
        version: 1,
        content: body,
      }),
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
      if (field.kind === 'event' && (field.required || /^(?:onclick|onchange|oninput|onselect|onsubmit|onclose|oncancel|onconfirm|onrefresh|onstop|onback|onhome|onopen|onrowclick|onrespond|onPrimaryAction|onsearch|onreset)$/.test(key)))
        props[key] = (value: unknown) => handle(key, value)
    }
    if (name !== 'TableToolbar' && fields.some(field => field.name === 'children'))
      props.children = block
    if (name === 'MessageBoxDialog') {
      props.item = {
        id: 'demo',
        title,
        message: content,
        type: 'alert',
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
    return {
      ...props,
      ...local[name],
      ...values,
    }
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
      ui?.toast.success(content)
    }
    else if (name === 'MessageContainer') {
      ui?.message.info(content)
    }
    else if (name === 'MessageBoxContainer') {
      void ui?.messageBox.alert(content)
    }
    else if (guide) {
      guide.openHelp()
    }
    else if (recovery) {
      recovery.configure(demoConfig, { id: '1', username: content })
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

{#snippet first()}<div class='flex flex-1 items-center bg-base-200 p-5 font-semibold'>{title}</div>{/snippet}
{#snippet last()}<div class='border-t border-base-300 p-4 text-sm'>© hai / studio</div>{/snippet}
{#snippet trigger()}<span class='btn btn-sm'>{m.ui_open()}</span>{/snippet}
{#snippet list()}<Button onclick={() => update('active', true)}>{m.ui_design()}</Button>{/snippet}
{#snippet block()}
  {#if name === 'IconButton'}
    <span class='icon-[tabler--settings] size-5' title={content}></span>
  {:else if name === 'FormField' || name === 'Form' || name === 'FormLayout'}
    <Input placeholder={content} />
  {:else if name === 'DashboardGrid' || name === 'ReportCard'}
    <MetricCard title={content} value={28} />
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
    <Button variant='primary' onclick={launch}>{m.ui_open()}</Button>
  {/if}
  {#if name === 'SplitPane'}
    <SplitPane {...values} {first} children={block} bind:width={splitWidth, value => update('width', value)} bind:collapsed={splitState, changeState} />
  {:else if name === 'Progress'}
    <CredentialProgressExample {properties} {report} />
  {:else if name === 'TableToolbar'}
    <CredentialTableExample {properties} {report} />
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
  .demo-host :global(.min-h-screen) { min-height: 22rem; }
</style>
