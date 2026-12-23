import type { UiField } from '../../ui-catalog.js'
import type { Values } from './examples.js'
import * as m from '#lib/paraglide/messages.js'
import { createProject } from './code-project.js'

interface Scenario {
  label: string
  props: Values
  content?: string
}

function preset(label: string, props: Values, content?: string): Scenario {
  return { label, props, content }
}

/** 每个场景都从初始数据开始，避免上个场景留下互斥选项。 */
export function scenarios(name: string, fields: UiField[], original: Values): Scenario[] {
  switch (name) {
    case 'SplitPane':
    case 'MasterDetail':
    case 'SettingsLayout':
      return [
        preset(m.ui_fixed_width(), { resizable: false, handlePosition: 'top' }),
        preset(m.ui_hide_handle(), { handlePosition: 'hidden' }),
      ]
    case 'AuthShell':
      return [
        preset(m.ui_card(), { variant: 'card' }),
        preset(m.ui_fixed_width(), { resizable: false, handlePosition: 'bottom' }),
      ]
    case 'CodeWorkspace':
      return [
        preset(m.ui_review(), {
          target: createProject(m.ui_code_note()).target,
          theme: 'github-dark',
          options: {
            lineNumbers: 'relative',
            minimap: false,
            breadcrumbs: true,
            wordWrap: true,
          },
        }),
        preset(m.ui_read_mode(), {
          options: {
            lineNumbers: false,
            minimap: false,
            breadcrumbs: false,
            wordWrap: true,
          },
        }),
      ]
    case 'Chart':
      return [
        preset(m.ui_multi_series(), {
          preset: 'grouped-bar',
          series: [
            {
              key: 'count',
              label: m.ui_design(),
            },
            {
              key: 'target',
              label: m.ui_release(),
            },
          ],
        }),
        preset('line', { type: 'line', showPoints: true, showCrosshair: true }),
        preset('donut', { type: 'pie', preset: 'donut' }),
      ]
    case 'DataTable':
    case 'CrudPage':
      return [
        preset(m.ui_multi_select(), {
          selection: 'multiple',
          selectedKeys: [1, 2],
        }),
        preset(m.ui_compact(), {
          density: 'compact',
          selection: 'single',
          selectedKeys: [0],
        }),
      ]
    case 'Accordion':
    case 'Combobox':
      return [
        preset(m.ui_multi_select(), {
          multiple: true,
          value: ['0', '2'],
        }),
      ]
    case 'Calendar':
    case 'DatePicker':
      return [
        preset('minValue – maxValue', { value: '2026-05-12', minValue: '2026-05-04', maxValue: '2026-05-22' }),
      ]
    case 'Pagination':
      return [
        preset(m.ui_advanced(), {
          showJumper: true,
          showSizeChanger: true,
          showFirstLast: true,
          showPageInfo: true,
          total: 248,
        }),
      ]
    case 'LoginForm':
      return [
        preset('LDAP + OTP', {
          methods: ['password', 'ldap', 'email', 'sms'],
        }),
        preset(m.ui_validation(), {
          errors: {
            username: m.ui_validation_text(),
          },
        }),
      ]
    case 'AuthPanel':
      return [
        preset(m.ui_register(), { initialMode: 'register' }),
        preset(m.ui_forgot(), { initialMode: 'forgot' }),
      ]
    case 'Card':
      return [
        preset('shadow · lg', { shadow: 'lg', padding: 'lg' }),
        preset('bordered', { shadow: false, bordered: true }),
      ]
    case 'ToolWorkspace':
      return [
        preset(m.ui_done(), {
          initialRun: {
            id: 'preview',
            status: 'succeeded',
            result: { rows: 28 },
          },
        }),
      ]
    case 'TreeView':
      return [
        preset(m.ui_design(), {
          query: m.ui_design(),
          selected: '0',
        }),
      ]
    case 'ScheduleInput':
      return [
        preset('Cron', { value: '0 9 * * 1-5' }),
      ]
    case 'JsonViewer':
      return [
        preset(m.ui_compact(), { defaultExpandedDepth: 1, maxScalarLength: 8 }),
      ]
    case 'AcpTerminal':
      return [
        preset('exitCode · 1', { output: '$ pnpm test\n✗ 1 failed', exitCode: 1 }),
      ]
    case 'AcpPlan':
      return [
        preset('Markdown', { entries: [], markdown: `- [x] ${m.ui_design()}\n- [ ] ${m.ui_release()}` }),
      ]
    case 'AiDocumentEditor':
    case 'MarkdownRenderer':
      return [
        preset('TypeScript', { content: '```ts\nexport const pageSize = 20\n```', enableHighlight: true, showCopyButton: true }),
      ]
    case 'Avatar':
      return [
        preset('shape · square', { shape: 'square', ring: true }),
        preset('64 px', { size: 64 }),
      ]
    case 'ArtifactWorkspace':
      return [
        preset(m.ui_team(), { selectedId: '2' }),
      ]
    case 'ActionSheet':
      return [
        preset('destructive', {
          items: [
            {
              id: 'remove',
              label: m.ui_clear(),
              destructive: true,
            },
          ],
        }),
      ]
    case 'BottomNav':
      return [
        preset(m.ui_compact(), { centered: true, maxWidth: 'sm', active: '1' }),
      ]
    case 'Breadcrumb':
      return [
        preset(m.ui_compact(), {
          items: [
            {
              label: m.ui_title(),
              icon: '⌂',
            },
            {
              label: m.ui_members(),
            },
          ],
        }),
      ]
    case 'ErrorPage':
      return [403, 500].map(status => preset(String(status), { status }))
    case 'DashboardGrid':
    case 'FormLayout':
      return [
        preset(m.ui_alt_layout(), {
          columns: name === 'DashboardGrid'
            ? 1
            : 2,
        }),
      ]
    case 'FeedbackForm':
      return [
        preset(m.ui_reply(), { reply: true }),
        preset('preparing', { preparing: true }),
      ]
    case 'FeedbackDetail':
      return [
        preset(m.ui_reply(), { canReply: true }),
      ]
    case 'FeedbackList':
      return [
        preset(m.ui_detail(), { initialId: '1' }),
      ]
    case 'FeedbackModal':
    case 'SettingsModal':
      return [
        preset('open', { open: true }),
      ]
    case 'GuideHost':
      return [
        preset(m.ui_tour(), { autoStart: 'demo' }),
      ]
    case 'HelpCenter':
      return [
        preset(m.ui_release(), { selectedId: '1' }),
      ]
    case 'LogViewer':
      return [
        preset(m.ui_show_errors(), { level: 'error' }),
        preset('state · pending', { state: 'pending' }),
      ]
    case 'MessageContainer':
    case 'MessageBoxContainer':
    case 'MessageBoxDialog':
    case 'ToastContainer':
      return [
        preset(m.ui_long_message(), {}, `${m.ui_release_text()} ${m.ui_team_text()}`),
      ]
    case 'SessionRecoveryDialog':
      return [
        preset('Email', {}, 'yuki@example.com'),
      ]
    case 'SensitiveOperationsForm':
      return [
        preset(m.ui_advanced(), {
          operations: ['account.update', 'orders.approve', 'orders.cancel'],
        }),
      ]
    case 'PageHeader':
      return [
        preset(m.ui_title_only(), { description: '' }),
      ]
    case 'WorkspaceLayout':
    case 'AppBar':
      return [
        preset(m.ui_inbox(), {
          title: m.ui_inbox(),
        }, m.ui_design_text()),
      ]
    case 'PermGuard':
      return [
        preset(m.ui_access_denied(), { permission: 'demo.manage' }),
      ]
    case 'PrototypePreview':
      return [
        preset(m.ui_alt_layout(), {
          pageId: 'actions',
          input: {
            version: 'ui/prototype/v1',
            catalog: 'hai-basic-1',
            pages: [
              { id: 'actions', root: 'row' },
            ],
            nodes: [
              {
                id: 'row',
                kind: 'stack',
                direction: 'row',
                children: ['name', 'button'],
              },
              {
                id: 'name',
                kind: 'text',
                text: m.ui_tasks(),
              },
              {
                id: 'button',
                kind: 'button',
                label: m.ui_open(),
              },
            ],
          },
        }),
      ]
    case 'ThemeToggle':
      return [
        preset('dark', { currentTheme: 'dark' }),
      ]
  }
  // 简单组件直接使用公开枚举或状态开关，避免再维护一份选项表。
  const result: Scenario[] = []
  if (fields.some(field => field.name === 'error' && field.type === 'FormText')) {
    result.push(preset(m.ui_validation(), {
      error: m.ui_validation_text(),
    }))
  }
  const keys = name === 'Tabs'
    ? ['type']
    : [
        'variant',
        'position',
        'direction',
        'size',
        'layout',
        'status',
      ]
  const variant = keys.map(key => fields.find(field => field.name === key && field.choices?.length)).find(Boolean)
  if (variant?.choices) {
    const base = original[variant.name] ?? variant.initial?.replaceAll('\'', '')
    for (const choice of variant.choices.filter(option => option !== base).slice(0, 2))
      result.push(preset(`${variant.name} · ${choice}`, { [variant.name]: choice }))
  }
  for (const key of [
    'loading',
    'disabled',
    'pending',
    'striped',
    'outline',
    'compact',
    'readonly',
    'truncated',
    'showPreview',
    'expanded',
    'showLabel',
    'dark',
    'editable',
    'mobile',
    'truncate',
    'showPublicKey',
    'open',
  ]) {
    const field = fields.find(field => field.name === key && field.kind === 'boolean')
    if (field)
      result.push(preset(key, { [key]: !(original[key] ?? (field.initial === 'true')) }))
  }
  return result.slice(0, 3)
}
