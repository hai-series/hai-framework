import type { UiField } from '../../ui-catalog.js'
import type { DemoMode } from './scenarios.js'
import * as m from '#lib/paraglide/messages.js'
import artifactSource from './artifact-example.ts?raw'
import { demoConfig } from './auth-demo.js'
import projectSource from './code-project.ts?raw'
import documentSource from './document-example.ts?raw'
import { fileLimits, guideOptions, sampleDocuments } from './scenarios.js'

export type Values = Record<string, unknown>

export function colorPresets() {
  return [
    {
      label: m.ui_indigo(),
      value: '#4f46e5',
    },
    {
      label: m.ui_jade(),
      value: '#0f766e',
    },
    {
      label: m.ui_amber(),
      value: '#d97706',
    },
  ]
}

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
    Combobox: { options, placeholder: title, value: '0' },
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
      value: '0',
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
      selectedKeys: [],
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
        level: ['info', 'warning', 'error'][i],
        time: `10:0${i}`,
      })),
    },
    Tabs: {
      items: items.map(item => ({ key: item.id, label: item.label })),
      active: '0',
    },
    Steps: {
      items: entries.map(({ title, description }) => ({ title, description })),
      current: 1,
      clickable: true,
    },
    Pagination: {
      page: 2,
      total: 88,
      pageSize: 10,
      pageSizeOptions: [10, 20, 50],
      labels: {},
    },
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
    ActionSheet: {
      title,
      items,
      open: false,
      cancelText: m.ui_reencrypt_cancel(),
    },
    Confirm: { title, message: description, open: false },
    AppBar: { title, fixed: false },
    BottomNav: {
      items: items.map(item => ({ ...item, iconClass: 'icon-[tabler--star]' })),
      active: '0',
    },
    SwipeCell: {
      actions: items.slice(0, 1),
    },
    InfiniteScroll: {
      hasMore: false,
      loadingText: m.ui_busy(),
      noMoreText: m.ui_show_all(),
    },
    SplitPane: { width: 240, breakpoint: 540 },
    MasterDetail: { class: 'h-52' },
    PageLayout: { class: 'min-h-64 flex flex-col' },
    PageHeader: { title, description },
    WorkspaceLayout: { title },
    SettingsLayout: {
      sections: items,
      active: '0',
      title: m.ui_settings(),
    },
    SettingsModal: {
      open: false,
      currentLanguage: 'zh-CN',
      currentTheme: 'light',
      languages: [
        { value: 'zh-CN', label: '简体中文' },
        { value: 'en-US', label: 'English' },
        { value: 'ja-JP', label: '日本語' },
      ],
      themes: [
        {
          value: 'light',
          label: m.ui_light(),
        },
        {
          value: 'dark',
          label: m.ui_dark(),
        },
        {
          value: 'liquid-glass',
          label: m.ui_glass(),
        },
      ],
    },
    FilterBar: { activeCount: 1 },
    TableToolbar: {
      filterValues: {},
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
    LoginForm: {
      showTitle: true,
      showRegisterLink: false,
      showForgotPassword: false,
      methods: ['password'],
      errors: {},
      directories: [
        {
          id: 'staff',
          label: m.ui_directory_staff(),
        },
        {
          id: 'partners',
          label: m.ui_directory_partners(),
        },
      ],
    },
    RegisterForm: {
      showTitle: true,
      showLoginLink: false,
      errors: {},
      passwordPolicy: demoConfig.password,
      fields: [
        'username',
        'email',
        'password',
        'confirmPassword',
      ],
    },
    ForgotPasswordForm: { showBackLink: false, errors: {} },
    ResetPasswordForm: { showBackLink: false, errors: {}, passwordPolicy: demoConfig.password },
    ChangePasswordForm: { errors: {}, passwordPolicy: demoConfig.password },
    ReauthenticationDialog: { open: false },
    SensitiveOperationsForm: {
      operations: ['account.update'],
    },
    UserProfile: {
      user: { id: '1', username: 'Yuki', displayName: 'Yuki Lin' },
      fields: [
        'avatar',
        'username',
        'displayName',
        'email',
        'bio',
      ],
      fieldConstraints: {
        displayName: { maxlength: 40 },
      },
      errors: {},
    },
    LanguageSwitch: {
      languages: [
        { value: 'zh-CN', label: '简体中文', flag: 'CN' },
        { value: 'en-US', label: 'English', flag: 'US' },
        { value: 'ja-JP', label: '日本語', flag: 'JP' },
      ],
    },
    ThemeSelector: {
      currentTheme: 'light',
      themeIds: ['light', 'dark', 'liquid-glass'],
    },
    ThemeToggle: { currentTheme: 'light', labels: {} },
    ThemeColorPicker: {
      value: '#4f46e5',
      presets: colorPresets(),
    },
    CronExpressionBuilder: {
      value: '0 9 * * 1-5',
      presets: [
        {
          expression: '0 9 * * 1-5',
          label: m.ui_design(),
        },
        {
          expression: '0 18 * * 5',
          label: m.ui_release(),
        },
      ],
      labels: {},
    },
    ScheduleInput: {
      config: {
        kind: 'schedule',
        timezone: 'Asia/Shanghai',
        precision: 'minute',
        allowCron: true,
      },
      modeLabels: { cron: 'Cron' },
    },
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
    HashDisplay: {
      truncateLength: 10,
      value: 'a84b74a394f2ae1958cb74a395ed1354',
      labels: {
        copyHash: m.ui_copy(),
      },
    },
    SignatureDisplay: {
      signature: 'ZXhhbXBsZQ==',
      publicKey: 'ZGVtby1wdWJsaWMta2V5',
      verified: true,
      labels: {
        copySignature: m.ui_copy(),
      },
    },
    JsonViewer: {
      value: { title, data },
    },
    MarkdownRenderer: { content: markdown, fontSize: '1rem', remoteImages: false },
    AiDocumentDownloadMenu: { content: markdown, title },
    AiDocumentEditor: {
      title,
      content: `# ${title}\n\n${description}\n\n## ${m.ui_team()}\n\n${m.ui_team_text()}`,
      remoteImages: false,
      editable: false,
      class: 'h-96',
      fontSize: '1rem',
    },
    CodeWorkspace: {
      theme: 'inherit',
      options: {
        lineNumbers: true,
        minimap: true,
        breadcrumbs: true,
        wordWrap: false,
      },
      height: '26rem',
    },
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
        {
          id: '2',
          kind: 'markdown',
          title: m.ui_team(),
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
      allowed: ['text', 'button', 'stack', 'input'],
    },
    ToolWorkspace: {
      tools: [
        {
          name: 'demo',
          title,
          description,
          inputSchema: {
            type: 'object',
            properties: {
              file: { type: 'string', format: 'artifact-id' },
              format: {
                type: 'string',
                enum: ['JSON', 'CSV'],
                default: 'JSON',
              },
            },
          },
        },
      ],
      resources: [
        { id: 'report', title: 'report.csv' },
        { id: 'data', title: 'data.json' },
      ],
    },
    Chart: {
      data: labels.map((label, i) => ({ label, count: [15, 28, 21][i], target: [24, 20, 26][i] })),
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
      selectedKeys: [],
      detailColumns: ['name', 'status'],
      sortableColumns: [
        {
          key: 'name',
          label: m.ui_name(),
        },
      ],
      pagination: {
        showTotal: true,
        showSizeChanger: true,
        pageSizeOptions: [10, 20, 50],
      },
      form: { variant: 'drawer', columns: 1 },
      data: {
        items: data,
        total: data.length,
        page: 1,
        pageSize: 10,
      },
    },
    CrudFilterBar: {
      searchable: true,
      expanded: true,
      filterValues: {},
      filterFields: [
        {
          id: 'name',
          type: 'text',
          label: m.ui_name(),
        },
        {
          id: 'status',
          type: 'select',
          label: m.ui_status(),
          options,
        },
      ],
    },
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
    FeedbackForm: {
      limits: {
        maxBodyLength: 500,
        maxFiles: 3,
        maxFileBytes: 1048576,
        maxTotalFileBytes: 3145728,
      },
    },
    FeedbackModal: { open: false },
    HelpCenter: {
      articles: entries.map(({ id, title, description }) => ({
        id,
        title,
        description,
        content: markdown,
      })),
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
    AcpSessionList: {
      sessions: entries.map(({ id, title }) => ({ id, title })),
    },
    AcpTerminal: { output: '$ pnpm build\n✔ 128 modules transformed.\n✓ built in 2.8s', exitCode: 0 },
    AcpThought: { content: description, open: true },
    AcpToolCard: {
      title,
      input: '{"id":1}',
      output: description,
    },
  }
  return demo[name] ?? {}
}

/** 类型已声明、组件还未消费的字段保留在配置表里。 */
export function isReserved(name: string, key: string) {
  const reserved: Record<string, string[]> = {
    AiDocumentEditor: [
      'eyebrow',
      'metaText',
      'saveState',
      'statusText',
      'versionActionLabel',
    ],
    Avatar: ['placeholder', 'ring'],
    Breadcrumb: ['separator'],
    FormField: ['name'],
    Progress: ['step', 'striped', 'animated'],
    UserProfile: ['avatarUploadUrl'],
  }
  return reserved[name]?.includes(key) ?? false
}

/** 只开放展示用数据，导航地址、宿主节点、权限开关与持久化键不可从预览注入。 */
export function editable(fields: UiField[], values: Values, name: string) {
  const controls: UiField[] = []
  for (const field of fields) {
    if (isReserved(name, field.name) || ['snippet', 'event'].includes(field.kind)
      || /Url|Href|Host|Ref|StorageKey|PreferencesKey|^preferencesKey|^src|^href|^class|^allowUnsafe|^allowHtml|^remoteImages|^autocomplete$|^id$|^target$|^captureKey$/.test(field.name)
      || (field.name === 'form' && typeof values.form !== 'object')) {
      continue
    }
    if (field.type === 'CodeWorkspaceDisplay') {
      for (const key of [
        'lineNumbers',
        'minimap',
        'breadcrumbs',
        'wordWrap',
      ]) {
        controls.push({
          ...field,
          name: `options.${key}`,
          kind: key === 'lineNumbers'
            ? 'enum'
            : 'boolean',
          choices: key === 'lineNumbers'
            ? [true, 'relative', false]
            : undefined,
        })
      }
    }
    else if (field.kind !== 'object' || field.type === 'DateValue' || Object.hasOwn(values, field.name)) {
      controls.push(field)
    }
  }
  // 先展示能改变外观的控制项，大块数据留在下方。
  const priority = (field: UiField) => {
    if ([
      'resizable',
      'handlePosition',
      'editable',
      'sourceKind',
      'showToolbar',
      'showOutline',
      'showOutlineNumbering',
      'fontSize',
      'filterable',
      'multiple',
      'selection',
    ].includes(field.name)) {
      return 0
    }
    if (field.name === 'content' || (field.kind === 'object' && typeof values[field.name] === 'object'))
      return 2
    return 1
  }
  return controls.sort((a, b) => priority(a) - priority(b))
}

export function controlValue(values: Values, field: UiField) {
  const options = values.options
  if (field.name.startsWith('options.') && options && typeof options === 'object')
    return (options as Values)[field.name.slice('options.'.length)]
  return values[field.name] ?? displayDefault(field)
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
  const initial = prop.initial?.split(' as ')[0] ?? ''
  if (initial.startsWith('$bindable(') || initial.startsWith('uiM('))
    return ''
  return initial.replace(/^['"]|['"]$/g, '')
}

const messageCalls: Record<string, string> = {
  ToastContainer: 'toast.success',
  MessageContainer: 'message.info',
  MessageBoxContainer: 'messageBox.alert',
}

/** 没有文本属性的宿主改用真实调用参数，避免给组件伪造属性。 */
export function exampleText(name: string, fields: UiField[]) {
  if (name === 'Empty' || name === 'TableToolbar')
    return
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

/** 单独示范无法在控件里输入的回调、绑定和插槽。其余必填项交给父组件传入。 */
export function parameterExample(name: string, field: UiField, label: string) {
  const key = field.name
  const source = name.startsWith('Acp')
    ? '@h-ai/ui/acp'
    : '@h-ai/ui'
  const lines = [
    '<script lang="ts">',
    '  import type { ComponentProps } from \'svelte\'',
    `  import { ${name} } from '${source}'`,
    `  type Props = ComponentProps<typeof ${name}>`,
    field.required
      ? `  type Rest = Omit<Props, '${key}'>`
      : '  type Rest = Props',
  ]
  const end = '</script>\n'
  if (field.kind === 'snippet') {
    const text = JSON.stringify(label).replaceAll('<', '\\u003c')
    lines.push('  const { props }: { props: Rest } = $props()', end, `<${name} {...props}>`, `  {#snippet ${key}()}<span>{${text}}</span>{/snippet}`, `</${name}>`)
  }
  else if (field.binding) {
    lines.push(`  let { props, value = $bindable() }: { props: Rest, value: Props['${key}'] } = $props()`, end, `<${name} {...props} bind:${key}={value} />`)
  }
  else {
    const variable = field.kind === 'event'
      ? key
      : 'value'
    lines.push(`  const { props, ${variable} }: { props: Rest, ${variable}: NonNullable<Props['${key}']> } = $props()`, end, `<${name} {...props} ${key}={${variable}} />`)
  }
  return lines.join('\n')
}

/** 使用方注入的行为通过组件入参显式声明，生成的示例不序列化任何函数。 */
export function exampleCode(name: string, fields: UiField[], values: Values, content: string, mode?: DemoMode) {
  const source = name.startsWith('Acp')
    ? '@h-ai/ui/acp'
    : '@h-ai/ui'
  const literal = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')
  if (messageCalls[name]) {
    const method = mode === 'confirm'
      ? 'messageBox.confirm'
      : mode === 'error'
        ? name === 'ToastContainer'
          ? 'toast.error'
          : 'message.error'
        : messageCalls[name]
    return `<script lang="ts">
  import { Button, ${name}, ui } from '@h-ai/ui'
</script>

<${name} />
<Button onclick={() => { void ui.${method}(${literal(content)}) }}>{${literal(m.ui_open())}}</Button>`
  }
  if (name === 'SessionRecoveryDialog') {
    return `<script lang="ts">
  import type { AuthPanelActions, AuthPanelConfig } from '@h-ai/ui'
  import { Button, SessionRecoveryDialog, ui } from '@h-ai/ui'
  const { actions, config }: { actions: AuthPanelActions, config: AuthPanelConfig } = $props()
  const recovery = ui.createSessionRecovery()
  function open() {
    recovery.configure(${mode === 'phone'
      ? '{ ...config, login: { ...config.login, sms: true } }'
      : 'config'}, { id: '1', username: ${literal(content)} })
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

<MasterDetail bind:active${['class', 'handlePosition', 'resizable'].filter(key => values[key] !== undefined).map(key => ` ${key}={${literal(values[key])}}`).join('')}>
  {#snippet list()}<div class="p-4"><Button onclick={() => active = true}>{${literal(m.ui_design())}}</Button></div>{/snippet}
  {#snippet detail()}{${literal(content)}}{/snippet}
</MasterDetail>`
  }
  const attrs: string[] = []
  const snippets: string[] = []
  const script = [`  import { ${name} } from '${source}'`]
  const handled = new Set<string>()
  const include = (raw: string) => script.push(raw.trim().replace('export function ', 'function ').replace(/^/gm, '  '))
  if (name === 'GuideHost') {
    script.push('  import { ui } from \'@h-ai/ui\'', `  const guide = ui.createGuide(${literal(guideOptions(mode))})`)
    attrs.push('{guide}')
    handled.add('guide')
  }
  if (name === 'HelpCenter' && values.tours) {
    script.push('  import { GuideHost, ui, type GuideTour } from \'@h-ai/ui\'', `  const tours: GuideTour[] = ${literal(values.tours)}`, '  const guide = ui.createGuide({ tours, persistence: \'memory\' })')
    attrs.push('{tours}', 'data-guide="ui-help"', 'onstart={id => { void guide.start(id) }}')
    handled.add('tours')
  }
  if (values.open && values.loading) {
    script.push('  import { onMount } from \'svelte\'', '  let loading = $state(true)', '  onMount(() => {', '    const timer = setTimeout(() => loading = false, 1800)', '    return () => clearTimeout(timer)', '  })')
    attrs.push('{loading}')
    handled.add('loading')
  }
  if (mode === 'limits') {
    script.push('  import { core } from \'@h-ai/core\'')
    attrs.push(`getLimits={async () => core.ok(${literal(fileLimits)})}`)
  }
  if (name === 'ArtifactWorkspace') {
    include(artifactSource)
    script.push(`  const artifacts: ArtifactSummary[] = ${literal(values.artifacts)}`, `  const { onread${mode === 'save'
      ? ', onsave'
      : ''} } = createArtifacts(artifacts, ${literal(sampleDocuments())})`)
    attrs.push('{artifacts}', '{onread}')
    if (mode === 'save')
      attrs.push('{onsave}')
    handled.add('artifacts')
    handled.add('onread')
  }
  if (name === 'AiDocumentEditor' && values.editable) {
    include(documentSource)
    script.push(`  let content = $state(${literal(values.content)})`, '  let unsupported = $state(false)', '  const { onpreviewinput, onpreviewblur } = documentInput(text => content = text, value => unsupported = value)')
    attrs.push('{content}', '{onpreviewinput}', '{onpreviewblur}')
    handled.add('content')
  }
  if (name === 'AiTableEditor' || name === 'AiMindMapEditor' || name === 'AcpConfigOptions') {
    const table = name === 'AiTableEditor'
    const config = name === 'AcpConfigOptions'
    const key = table
      ? 'tableData'
      : config ? 'options' : 'data'
    const type = table
      ? 'AiTableData'
      : config ? 'AcpConfigOption' : 'AiMindMapData'
    script.push(`  import type { ${type} } from '${source}'`, `  let ${key} = $state<${type}${config ? '[]' : ''}>(${literal(values[key])})`)
    attrs.push(`{${key}}`, table
      ? 'ontablechange={({ nextData }) => { tableData = nextData }}'
      : config ? 'onchange={(id, value) => { options = options.map(item => item.id === id && typeof item.value === typeof value ? { ...item, value } as AcpConfigOption : item) }}' : 'onchange={event => { data = event.data }}')
    handled.add(key)
    if (config)
      handled.add('onchange')
  }
  if (name === 'InfiniteScroll') {
    script.push(`  let hasMore = $state(${Boolean(values.hasMore)})`)
    attrs.push('{hasMore}', 'onloadmore={async () => { hasMore = false }}')
    handled.add('hasMore')
  }
  const dates = fields.filter(field => field.type === 'DateValue' && values[field.name]).map(field => field.name)
  const imports = [
    ...dates.length
      ? ['parseDate']
      : [],
    ...mode === 'weekdays'
      ? ['isWeekend']
      : [],
  ]
  if (imports.length)
    script.push(`  import { ${imports.join(', ')} } from '@internationalized/date'`)
  if (mode === 'weekdays')
    attrs.push('isDateUnavailable={date => isWeekend(date, \'en-US\')}')
  if (name === 'CodeWorkspace') {
    include(projectSource)
    script.push(`  const { source, initialFile, initialAncestors${values.target ? ', target' : ''} } = createProject(${literal(m.ui_code_note())})`)
    handled.add('source')
    handled.add('target')
    attrs.push('{source}', '{initialFile}', '{initialAncestors}')
    if (values.target) {
      attrs.push('{target}')
      snippets.push(`  {#snippet inspector({ file, selection, reveal })}
    <div class="p-3">
      <strong>{file.node.name}</strong>
      {#each file.annotations ?? [] as note}
        <button type="button" onclick={() => reveal(note.range)}>{note.label}</button>
      {/each}
      {#if selection}<pre>{selection.text}</pre>{/if}
    </div>
  {/snippet}
  {#snippet selectionActions({ openInspector })}
    <button type="button" onclick={openInspector}>{${literal(m.ui_file_inspector())}}</button>
  {/snippet}`)
    }
  }
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || handled.has(key))
      continue
    const expression = dates.includes(key)
      ? `parseDate(${literal(value)})`
      : literal(value)
    attrs.push(value === true
      ? key
      : `${key}={${expression}}`)
  }
  const host = fields.filter(field => (field.required || (name === 'EncryptedInput' && field.name === 'onencrypt') || (field.name === 'onPrimaryAction' && values.primaryActionLabel)) && field.kind !== 'snippet' && values[field.name] === undefined
    && !handled.has(field.name))
  if (host.length) {
    const keys = host.map(field => field.name)
    script.unshift('  import type { ComponentProps } from \'svelte\'')
    script.push(`  const { ${keys.join(', ')} }: Pick<ComponentProps<typeof ${name}>, ${keys.map(key => `'${key}'`).join(' | ')}> = $props()`)
    attrs.push(...keys.map(key => name === 'MessageBoxDialog' && key === 'item'
      ? `item={{ ...item, type: '${mode === 'confirm'
        ? 'confirm'
        : 'alert'}', message: ${literal(content)} }}`
      : `{${key}}`))
  }
  const opening = [`<${name}`, ...attrs].join('\n  ')
  if (name === 'SplitPane')
    snippets.push(`  {#snippet first()}{${literal(m.ui_title())}}{/snippet}`)
  if (name === 'PageLayout') {
    snippets.push(`  {#snippet header()}<header>{${literal(m.ui_title())}}</header>{/snippet}`)
    snippets.push('  {#snippet footer()}<footer>© hai / studio</footer>{/snippet}')
  }
  if (name === 'Popover')
    snippets.push(`  {#snippet triggerContent()}{${literal(m.ui_open())}}{/snippet}`)
  if (name === 'PermGuard')
    snippets.push(`  {#snippet fallback()}{${literal(m.ui_access_denied())}}{/snippet}`)
  if (name === 'DashboardGrid' || name === 'ReportCard') {
    script.push('  import { MetricCard } from \'@h-ai/ui\'')
    snippets.push(`  <MetricCard title={${literal(content)}} value={28} />`)
    if (name === 'DashboardGrid') {
      snippets.push(`  <MetricCard title={${literal(m.ui_tasks())}} value={12} />`)
      snippets.push(`  <MetricCard title={${literal(m.ui_members())}} value={6} />`)
    }
  }
  else if (name === 'FormLayout' || name === 'Form') {
    script.push('  import { FormField, Input } from \'@h-ai/ui\'')
    const disabled = values.disabled ? ' disabled' : ''
    snippets.push(`  <FormField label={${literal(m.ui_name())}}><Input${disabled} placeholder={${literal(content)}} /></FormField>`)
    snippets.push(`  <FormField label={${literal(m.ui_account())}}><Input${disabled} placeholder="Yuki" /></FormField>`)
  }
  else if (name === 'FormField' || name === 'AuthShell') {
    script.push('  import { Input } from \'@h-ai/ui\'')
    if (name === 'FormField') {
      snippets.push(`  <Input placeholder={${literal(content)}} />`)
    }
    else {
      script.push('  import { Button } from \'@h-ai/ui\'')
      snippets.push(`  <Input placeholder={${literal(m.ui_name())}} /><Button variant="primary">{${literal(content)}}</Button>`)
    }
  }
  else if (name === 'IconButton') {
    snippets.push(`  <span class="icon-[tabler--settings] size-5" title={${literal(content)}}></span>`)
  }
  else if (name !== 'Empty' && name !== 'TableToolbar' && fields.some(field => field.name === 'children')) {
    snippets.push(`  {${literal(content)}}`)
  }
  const body = snippets.length
    ? `>\n${snippets.join('\n')}\n</${name}>`
    : ' />'
  const after = name === 'HelpCenter' && values.tours
    ? '\n<GuideHost {guide} />'
    : name === 'GuideHost'
      ? `\n<button type="button" data-guide="ui-help" onclick={() => guide.openHelp()}>{${literal(m.ui_open())}}</button>`
      : name === 'AiDocumentEditor' && values.editable
        ? `\n{#if unsupported}<p role="status">{${literal(m.ui_document_unsupported())}}</p>{/if}`
        : ''
  return `<script lang="ts">\n${script.join('\n')}\n</script>\n\n${opening}${body}${after}`
}
