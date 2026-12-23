import type { UiField } from '../../ui-catalog.js'
import * as m from '#lib/paraglide/messages.js'
import { demoConfig } from './auth-demo.js'

export type Values = Record<string, unknown>

/** 预览用的 JSON 初值与可复制的示例共享。含行为的接口由预览宿主单独注入。 */
export function exampleValues(name: string): Values {
  const title = m.ui_title()
  const description = m.ui_design_text()
  const labels = [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
  ]
  const items = labels.map((label, index) => ({
    id: String(index),
    label,
  }))
  const options = labels.map((label, index) => ({
    value: String(index),
    label,
  }))
  const data = ['Yuki', 'Lin', 'Sam'].map((user, id) => ({
    name: user,
    id,
    status: m.ui_active(),
  }))
  const columns = [
    {
      key: 'name',
      label: m.ui_name(),
      sortable: true,
    },
    {
      key: 'status',
      label: m.ui_status(),
    },
  ]
  const entries = labels.map((label, i) => ({
    id: String(i),
    title: label,
    description,
    time: `10:0${i}`,
  }))
  const markdown = `# ${title}\n\n${description}\n\n${labels.map(label => `- ${label}`).join('\n')}`
  const demo: Record<string, Values> = {
    Avatar: { name: 'Yuki Lin', size: 'lg' },
    AvatarUpload: { fallback: 'YL' },
    Alert: { variant: 'success', title, dismissible: true },
    Button: { variant: 'primary', size: 'md' },
    Badge: { variant: 'success' },
    BareButton: { class: 'btn btn-sm' },
    BareInput: {
      class: 'input',
      placeholder: m.ui_name(),
    },
    IconButton: {
      label: m.ui_settings(),
    },
    Input: {
      placeholder: m.ui_name(),
      value: '',
    },
    Radio: { options, value: '0' },
    Combobox: { options, placeholder: title },
    Select: { options, value: '0', clearable: true },
    Switch: {
      label: m.ui_notice(),
      checked: true,
    },
    Checkbox: {
      label: m.ui_tasks(),
      checked: true,
    },
    PasswordInput: {
      placeholder: m.ui_demo(),
      showStrength: true,
    },
    Textarea: { placeholder: description, rows: 3 },
    ToggleCheckbox: { checked: true },
    ToggleRadio: { checked: true },
    ToggleInput: { checked: true },
    Tag: {
      text: m.ui_active(),
      variant: 'success',
      closable: true,
    },
    TagInput: { tags: labels },
    Range: { value: 48 },
    Rating: { value: 3 },
    Progress: { value: 66, showLabel: true, variant: 'primary' },
    Card: { title },
    FormField: {
      label: m.ui_name(),
      hint: m.ui_demo(),
    },
    Accordion: {
      items: entries.map(item => ({ id: item.id, title: item.title, content: item.description })),
    },
    Breadcrumb: {
      items: labels.map(label => ({ label })),
    },
    DataTable: {
      data,
      columns,
      keyField: 'id',
      striped: true,
    },
    TreeView: {
      nodes: [
        { id: 'root', label: title, children: items },
      ],
      searchable: true,
      expanded: ['root'],
    },
    Timeline: { items: entries },
    LogViewer: {
      entries: labels.map((message, i) => ({
        id: String(i),
        message,
        level: 'info',
        time: `10:0${i}`,
      })),
    },
    Tabs: {
      items: items.map(item => ({ key: item.id, label: item.label })),
      active: '0',
    },
    Steps: { items: entries, current: 1, clickable: true },
    Pagination: { page: 2, total: 88, pageSize: 10 },
    Result: {
      status: 'success',
      title: m.ui_done(),
      description,
    },
    Empty: {
      title: m.ui_empty(),
    },
    ErrorPage: { status: 404, showHome: false, showBack: false },
    Tooltip: { content: description },
    Popover: { position: 'bottom' },
    Dropdown: {
      items: items.map(item => ({ key: item.id, label: item.label })),
    },
    Modal: { title, open: false },
    Drawer: { title, open: false },
    ActionSheet: { title, items, open: false },
    Confirm: { title, message: description, open: false },
    AppBar: { title, fixed: false },
    BottomNav: {
      items: items.map(item => ({ ...item, iconClass: 'icon-[tabler--star]' })),
      active: '0',
    },
    SwipeCell: {
      actions: items.slice(0, 1),
    },
    InfiniteScroll: { hasMore: false },
    SplitPane: { width: 240, breakpoint: 540 },
    PageLayout: { class: 'min-h-64 flex flex-col' },
    PageHeader: { title, description },
    WorkspaceLayout: { title },
    SettingsLayout: {
      sections: items,
      active: '0',
      title: m.ui_settings(),
    },
    SettingsModal: { open: false, currentTheme: 'light' },
    FilterBar: { activeCount: 1 },
    TableToolbar: {
      searchable: true,
      searchPlaceholder: m.ui_credential_search(),
      filterFields: [
        {
          id: 'service',
          type: 'select',
          label: m.ui_credential_service(),
          options: ['ldap', 'postgresql', 'gitlab'].map(value => ({ value, label: value })),
        },
      ],
    },
    AuthShell: {
      title: m.ui_welcome(),
      variant: 'split',
      brandTitle: title,
      brandText: description,
      class: 'min-h-96',
    },
    AuthPanel: {
      config: {
        ...demoConfig,
        login: { ...demoConfig.login, ldap: true },
        externalProviders: [
          {
            id: 'staff',
            kind: 'ldap',
            label: m.ui_directory_staff(),
          },
          {
            id: 'partners',
            kind: 'ldap',
            label: m.ui_directory_partners(),
          },
        ],
      },
      embedded: true,
      initialMode: 'login',
    },
    LoginForm: { showTitle: true, showRegisterLink: false, showForgotPassword: false },
    RegisterForm: { showTitle: true, showLoginLink: false },
    ForgotPasswordForm: { showBackLink: false },
    ResetPasswordForm: { showBackLink: false },
    ReauthenticationDialog: { open: false },
    SensitiveOperationsForm: {
      operations: ['account.update'],
    },
    UserProfile: {
      user: { id: '1', username: 'Yuki', displayName: 'Yuki Lin' },
    },
    ThemeSelector: {
      currentTheme: 'light',
      themeIds: ['light', 'dark', 'liquid-glass'],
    },
    ThemeToggle: { currentTheme: 'light' },
    ThemeColorPicker: { value: '#2563eb' },
    CronExpressionBuilder: { value: '0 9 * * 1-5' },
    FileList: {
      files: [
        {
          id: '1',
          name: 'report.pdf',
          size: 81920,
          type: 'application/pdf',
        },
      ],
    },
    FileUpload: { autoUpload: false },
    HashDisplay: { value: 'a84b74a394f2ae1958cb74a395ed1354' },
    SignatureDisplay: { signature: 'ZXhhbXBsZQ==', verified: true },
    JsonViewer: {
      value: { title, data },
    },
    MarkdownRenderer: { content: markdown },
    AiDocumentDownloadMenu: { content: markdown, title },
    AiDocumentEditor: { title, content: markdown, class: 'h-96' },
    AiMindMapEditor: {
      artifactKey: 'sample',
      data: {
        kind: 'mind/v1',
        layout: 'right',
        root: {
          id: '0',
          text: title,
          children: labels.map((text, i) => ({ id: `n${i}`, text, children: [] })),
        },
      },
    },
    AiTableEditor: {
      title,
      tableData: {
        table_columns: [
          {
            key: 'name',
            label: m.ui_name(),
            type: 'text',
          },
        ],
        table_rows: data.map(row => ({
          row_id: String(row.id),
          name: row.name,
        })),
      },
    },
    ArtifactWorkspace: {
      artifacts: [
        {
          id: '1',
          kind: 'markdown',
          title,
          version: 1,
        },
      ],
    },
    PrototypePreview: {
      input: {
        version: 'ui/prototype/v1',
        catalog: 'hai-basic-1',
        pages: [
          { id: 'form', root: 'layout' },
        ],
        nodes: [
          {
            id: 'layout',
            kind: 'stack',
            direction: 'column',
            children: ['intro', 'field', 'action'],
          },
          { id: 'intro', kind: 'text', text: title },
          {
            id: 'field',
            kind: 'input',
            placeholder: m.ui_name(),
          },
          {
            id: 'action',
            kind: 'button',
            label: m.ui_open(),
          },
        ],
      },
      pageId: 'form',
    },
    ToolWorkspace: {
      tools: [
        {
          name: 'demo',
          title,
          description,
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    },
    Chart: {
      data: labels.map((label, i) => ({ label, count: [15, 28, 21][i] })),
      x: 'label',
      y: 'count',
      type: 'bar',
    },
    DashboardGrid: { label: title },
    ReportCard: { title, description },
    MetricCard: {
      title,
      value: 128,
      trend: 12,
      trendTone: 'success',
    },
    CrudPage: {
      data: {
        items: data,
        total: data.length,
        page: 1,
        pageSize: 10,
      },
    },
    CrudFilterBar: { searchable: true, expanded: true },
    CrudEditPanel: {
      title,
      fields: [
        {
          id: 'name',
          label: m.ui_name(),
          type: 'text',
        },
      ],
      formData: { name: 'Yuki' },
      open: false,
    },
    CrudDetailPanel: {
      title,
      fields: columns.map(column => ({ id: column.key, label: column.label, type: 'text' })),
      item: data[0],
      open: false,
    },
    CrudDeleteConfirm: { title, message: description, open: false },
    FeedbackDetail: { id: '1', canReply: false },
    FeedbackModal: { open: false },
    HelpCenter: {
      articles: entries.map(entry => ({ ...entry, content: markdown })),
    },
    AcpCommandMenu: {
      commands: [
        { name: 'review', description },
      ],
    },
    AcpConfigOptions: {
      options: [
        {
          id: 'preview',
          type: 'boolean',
          label: title,
          value: true,
        },
      ],
    },
    AcpDiff: { path: 'app.ts', oldText: 'const limit = 20', newText: 'const limit = 50' },
    AcpElicitation: {
      request: {
        id: '1',
        mode: 'form',
        message: title,
        fields: [
          {
            type: 'string',
            name: 'name',
            label: m.ui_name(),
          },
        ],
      },
    },
    AcpPermission: {
      title,
      description,
      options: items.slice(0, 2),
    },
    AcpPlan: {
      entries: labels.map((content, i) => ({
        content,
        status: i ? 'pending' : 'completed',
      })),
    },
    AcpSessionList: { sessions: entries },
    AcpTerminal: { output: '$ pnpm build\n✔ 128 modules transformed.\n✓ built in 2.8s', exitCode: 0 },
    AcpThought: { content: description, open: true },
    AcpToolCard: {
      title,
      input: { id: 1 },
      output: description,
    },
  }
  return demo[name] ?? {}
}

/** 只开放展示用数据，导航地址、宿主节点、权限开关与持久化键不可从预览注入。 */
export function editable(fields: UiField[], values: Values) {
  return fields.filter(field => !['snippet', 'event'].includes(field.kind)
    && !/Url|Href|Host|Ref|StorageKey|PreferencesKey|^preferencesKey|^src|^href|^class|^allowUnsafe|^allowHtml|^remoteImages|^form$|^autocomplete$|^id$/.test(field.name)
    && (field.kind !== 'object' || Object.hasOwn(values, field.name)))
}

export function displayDefault(prop: UiField) {
  if (prop.kind === 'boolean')
    return prop.initial === 'true'
  if (prop.kind === 'number') {
    return prop.initial && Number.isFinite(Number(prop.initial))
      ? Number(prop.initial)
      : ''
  }
  if (prop.initial === 'undefined')
    return ''
  return prop.initial?.replace(/^['"]|['"]$/g, '') ?? ''
}

const messageCalls: Record<string, string> = {
  ToastContainer: 'toast.success',
  MessageContainer: 'message.info',
  MessageBoxContainer: 'messageBox.alert',
}

/** 没有文本属性的宿主改用真实调用参数，避免给组件伪造属性。 */
export function exampleText(name: string, fields: UiField[]) {
  if (name === 'MasterDetail') {
    return {
      key: 'detail',
      value: m.ui_demo(),
    }
  }
  if (name === 'SessionRecoveryDialog')
    return { key: 'user.username', value: 'Yuki' }
  if (name === 'MessageBoxDialog') {
    return {
      key: 'item.message',
      value: m.ui_design_text(),
    }
  }
  if (messageCalls[name]) {
    return {
      key: 'message',
      value: name === 'ToastContainer'
        ? m.ui_done()
        : m.ui_design_text(),
    }
  }
  if (fields.some(field => field.name === 'children')) {
    return {
      key: 'children',
      value: name === 'AuthShell'
        ? m.ui_login()
        : m.ui_demo(),
    }
  }
}

/** 使用方注入的行为通过组件入参显式声明，生成的示例不序列化任何函数。 */
export function exampleCode(name: string, fields: UiField[], values: Values, content: string) {
  const source = name.startsWith('Acp')
    ? '@h-ai/ui/acp'
    : '@h-ai/ui'
  const literal = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')
  if (messageCalls[name]) {
    return `<script lang="ts">
  import { Button, ${name}, ui } from '@h-ai/ui'
</script>

<${name} />
<Button onclick={() => { void ui.${messageCalls[name]}(${literal(content)}) }}>{${literal(m.ui_open())}}</Button>`
  }
  if (name === 'SessionRecoveryDialog') {
    return `<script lang="ts">
  import type { AuthPanelActions, AuthPanelConfig } from '@h-ai/ui'
  import { Button, SessionRecoveryDialog, ui } from '@h-ai/ui'
  const { actions, config }: { actions: AuthPanelActions, config: AuthPanelConfig } = $props()
  const recovery = ui.createSessionRecovery()
  function open() {
    recovery.configure(config, { id: '1', username: ${literal(content)} })
    void recovery.recover()
  }
</script>

<SessionRecoveryDialog {recovery} {actions} />
<Button onclick={open}>{${literal(m.ui_open())}}</Button>`
  }
  if (name === 'MasterDetail') {
    return `<script lang="ts">
  import { Button, MasterDetail } from '@h-ai/ui'
  let active = $state(${Boolean(values.active)})
</script>

<MasterDetail bind:active>
  {#snippet list()}<Button onclick={() => active = true}>{${literal(m.ui_design())}}</Button>{/snippet}
  {#snippet detail()}{${literal(content)}}{/snippet}
</MasterDetail>`
  }
  const attrs = Object.entries(values).filter(([, value]) => value !== undefined).map(([key, value]) =>
    value === true
      ? key
      : `${key}={${literal(value)}}`)
  const host = fields.filter(field => field.required && field.kind !== 'snippet' && values[field.name] === undefined)
  const script = [`  import { ${name} } from '${source}'`]
  if (host.length) {
    const keys = host.map(field => field.name)
    script.unshift('  import type { ComponentProps } from \'svelte\'')
    script.push(`  const { ${keys.join(', ')} }: Pick<ComponentProps<typeof ${name}>, ${keys.map(key => `'${key}'`).join(' | ')}> = $props()`)
    attrs.push(...keys.map(key => name === 'MessageBoxDialog' && key === 'item'
      ? `item={{ ...item, message: ${literal(content)} }}`
      : `{${key}}`))
  }
  const opening = [`<${name}`, ...attrs].join('\n  ')
  const snippets: string[] = []
  if (name === 'SplitPane')
    snippets.push(`  {#snippet first()}{${literal(m.ui_title())}}{/snippet}`)
  if (name === 'PageLayout') {
    snippets.push(`  {#snippet header()}<header>{${literal(m.ui_title())}}</header>{/snippet}`)
    snippets.push('  {#snippet footer()}<footer>© hai / studio</footer>{/snippet}')
  }
  if (name === 'Popover')
    snippets.push(`  {#snippet triggerContent()}{${literal(m.ui_open())}}{/snippet}`)
  if (fields.some(field => field.name === 'children'))
    snippets.push(`  {${literal(content)}}`)
  const body = snippets.length
    ? `>\n${snippets.join('\n')}\n</${name}>`
    : ' />'
  return `<script lang="ts">\n${script.join('\n')}\n</script>\n\n${opening}${body}`
}
