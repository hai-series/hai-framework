import type { UiField } from '../../ui-catalog.js'
import type { Values } from './examples.js'
import * as m from '#lib/paraglide/messages.js'
import { optionLabel, parameterText } from '../../ui-catalog.js'
import { createProject } from './code-project.js'

export type DemoMode = 'footer' | 'accountProgress' | 'timestamps' | 'customFilter' | 'minimal' | 'details' | 'asyncDetails' | 'pages' | 'large' | 'weekdays' | 'confirm' | 'error' | 'steps' | 'limits' | 'phone' | 'save' | 'markdown'

// 回调由宿主提供。预览只记录事件名，复制的代码显式接收同一回调。
export function usesHostAction(name: string, key: string, values: Values) {
  if (name === 'AiDocumentEditor' && key === 'onhistory')
    return Boolean(values.historyActionLabel || values.versionActionLabel)
  return name === 'UserProfile' && key === 'onavatarchange' && Boolean(values.avatarUploadUrl)
}

export const fileLimits = {
  limits: {
    maxBodyLength: 120,
    maxFiles: 2,
    maxFileBytes: 1048576,
    maxTotalFileBytes: 1048576,
  },
  capture: {
    windowSeconds: 60,
    maxLogEntries: 100,
    maxLogBytes: 65536,
    maxReplayBytes: 524288,
    maxReplayEvents: 500,
    maxRecordingSeconds: 30,
  },
}

export function memberLabels() {
  return {
    title: m.ui_members(),
    name: m.ui_name(),
    email: m.ui_crud_email(),
    created: m.ui_crud_created(),
    updated: m.ui_crud_updated(),
    status: m.ui_status(),
    statuses: [
      m.ui_active(),
      m.ui_pending_review(),
      m.ui_disabled(),
    ],
  }
}

export function taskLabels() {
  return [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
    m.ui_members(),
  ]
}

export function navigationProjects() {
  return [
    m.ui_nav_studio(),
    m.ui_nav_insights(),
    m.ui_nav_mobile(),
    m.ui_nav_store(),
    m.ui_nav_catalog(),
    m.ui_nav_orders(),
    m.ui_nav_stock(),
    m.ui_nav_support(),
    m.ui_nav_api(),
    m.ui_nav_account(),
    m.ui_nav_audit(),
    m.ui_nav_alerts(),
    m.ui_nav_handbook(),
    m.ui_nav_migration(),
    m.ui_nav_training(),
    m.ui_nav_review(),
  ].map((label, index) => ({ label, href: `#project-${index + 1}` }))
}

export function navigationSample(count: number, mode = 'auto') {
  const pages = navigationProjects().slice(0, count)
  const categories = [
    m.ui_nav_product(),
    m.ui_nav_operations(),
    m.ui_nav_platform(),
    m.ui_nav_delivery(),
  ]
  const items = count === 16
    ? categories.map((label, index) => ({
        label,
        children: pages.slice(index * 4, index * 4 + 4),
      }))
    : pages
  return {
    label: m.ui_nav_projects(),
    mode,
    current: pages[0].href,
    items,
  }
}

export function sampleDocuments() {
  return { 1: `# ${m.ui_title()}\n\n${m.ui_design_text()}`, 2: `# ${m.ui_team()}\n\n${m.ui_team_text()}` }
}

export function guideOptions(mode?: DemoMode) {
  const steps = [
    {
      target: 'ui-help',
      title: m.ui_title(),
      description: m.ui_design_text(),
    },
  ]
  if (mode === 'steps') {
    steps.push({
      target: 'ui-help',
      title: m.ui_release(),
      description: m.ui_release_text(),
    })
  }
  return {
    tours: [
      {
        id: 'demo',
        title: m.ui_title(),
        steps,
      },
    ],
    persistence: 'memory' as const,
    articles: [
      {
        id: 'demo',
        title: m.ui_title(),
        content: m.ui_design_text(),
      },
    ],
  }
}

interface Scenario {
  mode?: DemoMode
  label: string
  props: Values
  content?: string
}

function detailColumns() {
  return [
    {
      key: 'name',
      label: m.ui_name(),
      sortable: true,
    },
    {
      key: 'progress',
      label: m.ui_table_progress(),
      align: 'right',
    },
    {
      key: 'hours',
      label: m.ui_table_hours(),
      align: 'right',
      sortable: true,
    },
  ]
}

function preset(label: string, props: Values, content?: string, mode?: DemoMode): Scenario {
  return { label, props, content, mode }
}

/** 每个场景都从初始数据开始，避免上个场景留下互斥选项。 */
export function scenarios(name: string, fields: UiField[], original: Values): Scenario[] {
  const options = (key: string) => fields.find(field => field.name === key)?.choices ?? []
  const label = (key: string) => parameterText(name, key).label
  switch (name) {
    case 'Accordion':
    case 'Combobox':
      return [
        ...(name === 'Accordion'
          ? [
              preset(optionLabel('variant', 'joined'), {
                icon: 'plus',
                variant: 'joined',
                divider: true,
                value: '1',
              }),
            ]
          : [
              preset(m.ui_compact(), {
                multiple: true,
                maxVisibleTags: 1,
                value: ['0', '1', '2'],
              }),
              preset(m.ui_disabled(), { disabled: true }),
            ]),
        preset(m.ui_multi_select(), {
          multiple: true,
          value: ['0', '2'],
        }),
      ]
    case 'AcpCommandMenu':
      return [
        preset(m.ui_more_choices(), {
          commands: [
            {
              name: 'review',
              description: m.ui_design(),
              inputHint: '[file]',
            },
            {
              name: 'release',
              description: m.ui_release(),
            },
          ],
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'AcpConfigOptions':
      return [
        preset(m.ui_item_group(), {
          options: [
            {
              id: 'view',
              type: 'select',
              value: '0',
              label: m.ui_overview(),
              options: [
                {
                  group: m.ui_tasks(),
                  value: '0',
                  label: m.ui_design(),
                },
                {
                  group: m.ui_tasks(),
                  value: '1',
                  label: m.ui_release(),
                },
                {
                  group: m.ui_notes(),
                  value: '2',
                  label: m.ui_team(),
                },
              ],
            },
          ],
        }),
        preset(m.ui_busy(), { pending: 'preview' }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'AcpDiff':
      return [
        preset(m.ui_new_file(), { oldText: null, newText: 'export const pageSize = 20' }),
        preset(label('truncated'), { truncated: true }),
      ]
    case 'AcpElicitation':
      return [
        preset(m.ui_more_choices(), {
          agentName: m.ui_team(),
          request: {
            id: 'review',
            mode: 'form',
            message: m.ui_design(),
            fields: [
              {
                type: 'boolean',
                name: 'review',
                label: m.ui_release(),
              },
              {
                type: 'string',
                name: 'name',
                label: m.ui_name(),
              },
            ],
          },
        }),
        preset(m.ui_busy(), { pending: true }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'AcpPermission':
      return [
        preset(m.ui_busy(), { pending: '0' }),
        ...['approved', 'denied', 'expired'].map(status => preset(optionLabel('status', status), {
          status,
          resolvedSummary: optionLabel('status', status),
        })),
      ]
    case 'AcpPlan':
      return [
        preset(optionLabel('status', 'in_progress'), {
          entries: [
            {
              content: m.ui_design(),
              status: 'completed',
            },
            {
              content: m.ui_release(),
              status: 'in_progress',
            },
          ],
        }),
        preset('Markdown', { entries: [], markdown: `- [x] ${m.ui_design()}\n- [ ] ${m.ui_release()}` }),
      ]
    case 'AcpSessionList':
      return [
        preset(m.ui_selected(), { currentId: '1' }),
        preset(label('loading'), { loading: true }),
        preset(m.ui_no_data(), { sessions: [] }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'AcpStopButton':
      return [
        preset(m.ui_busy(), { pending: true }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'AcpTerminal':
      return [
        preset(label('truncated'), { truncated: true }),
        preset(m.ui_failure(), { output: '$ pnpm test\n✗ 1 failed', exitCode: 1 }),
      ]
    case 'AcpThought':
      return [
        preset(m.ui_collapsed(), { open: false }),
        preset('Markdown', { content: `**${m.ui_team()}**\n\n- ${m.ui_design()}\n- ${m.ui_release()}` }),
      ]
    case 'AcpToolCard':
      return [
        'pending',
        'in_progress',
        'completed',
        'failed',
      ].map(status => preset(optionLabel('status', status), {
        status,
        open: true,
        output: status === 'failed'
          ? m.ui_retry()
          : optionLabel('status', status),
      }))
    case 'ActionSheet':
      return [
        preset(m.ui_attention(), {
          open: true,
          items: [
            {
              id: 'remove',
              label: m.ui_clear(),
              destructive: true,
            },
          ],
        }),
        preset(m.ui_disabled(), {
          open: true,
          items: [
            {
              id: 'save',
              label: m.ui_save(),
            },
            {
              id: 'remove',
              label: m.ui_clear(),
              disabled: true,
            },
          ],
        }),
      ]
    case 'AiDocumentDownloadMenu':
      return [
        preset(m.ui_text_button(), {
          showLabel: true,
          iconOnly: false,
          triggerLabel: m.ui_download(),
          showChevron: true,
        }),
        preset('TypeScript', {
          sourceKind: 'code',
          content: 'export const pageSize = 20',
          codeLanguage: 'typescript',
          filename: 'paging.ts',
          showLabel: true,
          iconOnly: false,
          triggerLabel: 'paging.ts',
        }),
      ]
    case 'AiDocumentEditor': {
      const content = `# ${m.ui_team()}\n\n${m.ui_team_text()}\n\n## ${m.ui_design()}\n\n${m.ui_design_text()}\n\n## ${m.ui_release()}\n\n${m.ui_release_text()}`
      return [
        preset(m.ui_visual_edit(), {
          size: 'sm',
          minimap: true,
          editable: true,
          sourceKind: 'document',
          showToolbar: true,
          showOutline: true,
          initialOutlineCollapsed: true,
          content,
        }),
        preset(m.ui_slash_commands(), {
          editable: true,
          sourceKind: 'document',
          showOutline: false,
          remoteImages: true,
          size: 'sm',
          toolbarActions: [],
          editToolbarActions: [
            'undo',
            'redo',
            'bold',
            'italic',
            'table',
            'copy',
            'download',
          ],
          content: `# ${m.ui_team()}\n\n${m.ui_slash_hint()}`,
        }),
        preset(m.ui_document_table(), {
          editable: true,
          sourceKind: 'document',
          showToolbar: true,
          showOutline: false,
          eyebrow: m.ui_visual_edit(),
          content: `## ${m.ui_team()}\n\n| ${m.ui_tasks()} | ${m.ui_status()} |\n| --- | --- |\n| ${m.ui_design()} | ${m.ui_active()} |\n| ${m.ui_release()} | ${m.ui_pending_review()} |\n\n${m.ui_team_text()}`,
        }),
        preset(m.ui_document_blocks(), {
          editable: true,
          sourceKind: 'document',
          showToolbar: true,
          showOutline: false,
          remoteImages: true,
          eyebrow: m.ui_document_blocks(),
          content: [
            `## ${m.ui_design()}`,
            '',
            '```mermaid',
            'flowchart LR',
            `  A["${m.ui_design()}"] --> B["${m.ui_release()}"]`,
            '```',
            '',
            '```typescript',
            'const progress = (done: number, total: number) => done / total',
            '```',
          ].join('\n'),
        }),
        preset(m.ui_document_status(), {
          showToolbar: true,
          showOutline: false,
          eyebrow: m.ui_team(),
          metaText: m.ui_design(),
          statusText: m.ui_read_only(),
          saveState: m.ui_document_saved(),
          versionActionLabel: m.ui_document_versions(),
        }),
        preset(m.ui_outline_numbers(), { showOutline: true, showOutlineNumbering: true, content }),
        preset(m.ui_read_mode(), {
          showToolbar: false,
          showOutline: false,
          fontSize: '1.2rem',
          content,
        }),
        preset('TypeScript', {
          sourceKind: 'code',
          codeLanguage: 'typescript',
          content: 'export interface Page {\n  total: number\n}\n\nexport const pageSize = 20',
          enableHighlight: true,
          showOutline: false,
          showCopyButton: true,
        }),
      ]
    }
    case 'AiMindMapEditor':
      return [
        preset(m.ui_left_right(), {
          data: { ...original.data as Values, layout: 'both' },
          editable: true,
        }),
        preset(m.ui_dark(), { dark: true }),
        preset(m.ui_read_only(), { editable: false }),
      ]
    case 'AiTableEditor':
      return [
        preset(m.ui_multiple_columns(), {
          editable: true,
          tableData: {
            table_columns: [
              {
                key: 'name',
                label: m.ui_name(),
                type: 'text',
              },
              {
                key: 'task',
                label: m.ui_tasks(),
                type: 'text',
              },
            ],
            table_rows: [
              {
                row_id: '1',
                name: 'Yuki',
                task: m.ui_design(),
              },
              {
                row_id: '2',
                name: 'Lin',
                task: m.ui_release(),
              },
            ],
          },
        }),
        preset(m.ui_read_only(), {
          editable: false,
          title: m.ui_members(),
        }),
      ]
    case 'Alert':
      return [
        preset(optionLabel('variant', 'info'), {
          variant: 'info',
          title: m.ui_notice(),
        }),
        preset(m.ui_thin(), { title: '', dismissible: false }),
      ]
    case 'ArtifactWorkspace':
      return [
        preset(m.ui_team(), { selectedId: '2' }),
        preset(m.ui_local_save(), {
          artifacts: (original.artifacts as Values[]).map(item => ({ ...item, editable: true })),
        }, undefined, 'save'),
      ]
    case 'AuthPanel':
      return [
        preset(m.ui_renew(), { initialMode: 'renew' }),
        preset(m.ui_inline_labels(), { embedded: false, labelPosition: 'left' }),
        preset(m.ui_register(), { initialMode: 'register' }),
        preset(m.ui_forgot(), { initialMode: 'forgot' }),
      ]
    case 'AuthShell':
      return [
        preset(m.ui_card(), { variant: 'card' }),
        preset(m.ui_hide_handle(), { handlePosition: 'hidden' }),
        preset(m.ui_fixed_width(), { resizable: false, handlePosition: 'bottom' }),
      ]
    case 'Avatar':
      return [
        preset(label('placeholder'), { placeholder: 'YK', ring: true }),
        preset(optionLabel('shape', 'square'), { shape: 'square' }),
        preset('64 px', { size: 64 }),
      ]
    case 'AvatarUpload':
      return [
        preset(m.ui_compact(), { size: 'sm', fallback: 'Y' }),
        preset('PNG', { size: 'xl', accept: 'image/png', maxSize: 1048576 }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Badge':
    case 'Button':
    case 'Tag':
      return [
        preset(optionLabel('variant', 'outline'), { outline: true, variant: 'primary' }),
        preset(m.ui_compact(), { size: 'sm', variant: 'secondary' }),
        ...(name === 'Button'
          ? [
              preset(m.ui_submitting(), { type: 'submit', loading: true }),
              preset(m.ui_disabled(), { disabled: true }),
            ]
          : []),
        ...(name === 'Tag'
          ? [
              preset(m.ui_pending_review(), {
                text: m.ui_pending_review(),
                variant: 'warning',
                closable: false,
              }),
            ]
          : []),
      ]
    case 'BareButton':
      return [
        preset(m.ui_selected(), { role: 'tab', ariaSelected: true, class: 'btn btn-primary btn-sm' }, m.ui_overview()),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'BareInput':
    case 'Input':
      return [
        preset(optionLabel('type', 'number'), {
          type: 'number',
          min: 0,
          max: 100,
          step: 5,
          value: '25',
        }),
        preset(m.ui_read_only(), { readonly: true, value: 'Yuki' }),
        ...(name === 'Input'
          ? [
              preset(m.ui_validation(), {
                error: m.ui_validation_text(),
              }),
            ]
          : []),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'BottomNav':
      return [
        preset(m.ui_notice(), {
          items: [
            {
              id: '0',
              iconClass: 'icon-[tabler--home]',
              label: m.ui_overview(),
            },
            {
              id: '1',
              iconClass: 'icon-[tabler--bell]',
              label: m.ui_notice(),
              badge: 3,
            },
          ],
        }),
        preset(m.ui_compact(), { centered: true, maxWidth: 'sm', active: '1' }),
      ]
    case 'Breadcrumb':
      return [
        preset(label('separator'), { separator: '/' }),
        preset(m.ui_with_description(), {
          items: [
            {
              label: m.ui_title(),
            },
            {
              label: m.ui_members(),
            },
            { label: 'Yuki' },
            {
              label: m.ui_settings(),
            },
          ],
        }),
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
    case 'Calendar':
    case 'DatePicker':
      return [
        preset(m.ui_date_limits(), { value: '2026-05-12', minValue: '2026-05-04', maxValue: '2026-05-22' }),
        preset(optionLabel('weekStartsOn', 0), { weekStartsOn: 0, value: '2026-05-17' }),
        preset(m.ui_weekdays(), { value: '2026-05-15' }, undefined, 'weekdays'),
        preset(m.ui_disabled(), { disabled: true, value: '2026-05-12' }),
      ]
    case 'Card':
      return [
        preset(label('shadow'), { shadow: 'lg', padding: 'lg' }),
        preset(label('bordered'), { shadow: false, bordered: true }),
      ]
    case 'ChangePasswordForm':
    case 'ResetPasswordForm':
    case 'RegisterForm':
    case 'ForgotPasswordForm': {
      const special: Record<string, Scenario> = {
        ChangePasswordForm: preset(m.ui_thin(), { requireOldPassword: false, showPasswordStrength: false }),
        ResetPasswordForm: preset(m.ui_no_code(), { showCode: false, showTitle: true }),
        RegisterForm: preset(m.ui_special_fields(), {
          fields: ['email', 'password'],
          requireConfirmPassword: false,
          agreements: {
            userAgreementMarkdown: m.ui_demo(),
          },
        }),
        ForgotPasswordForm: preset(m.ui_phone_mode(), { mode: 'phone', showTitle: true, showDescription: true }),
      }
      return [
        special[name],
        preset(m.ui_inline_labels(), { labelPosition: 'left', labelWidth: '7rem' }),
        preset(m.ui_submitting(), { loading: true }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    }
    case 'Chart':
      return [
        preset(optionLabel('preset', 'stacked-area'), {
          type: 'area',
          preset: 'stacked-area',
          y: ['count', 'target'],
        }),
        preset(optionLabel('orientation', 'horizontal'), { orientation: 'horizontal' }),
        preset(optionLabel('type', 'scatter'), { type: 'scatter', x: 'target' }),
        preset(m.ui_no_data(), { empty: true }),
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
        preset(optionLabel('type', 'line'), { type: 'line', showPoints: true, showCrosshair: true }),
        preset(optionLabel('preset', 'donut'), { type: 'pie', preset: 'donut' }),
      ]
    case 'Checkbox':
      return [
        preset(label('indeterminate'), { indeterminate: true, checked: false }),
        preset(m.ui_read_only(), { readonly: true }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'CodeWorkspace':
      return [
        preset(m.ui_markdown_workspace(), {
          height: '34rem',
          size: 'sm',
        }, undefined, 'markdown'),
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
    case 'Confirm':
    case 'CrudDeleteConfirm':
      return [
        preset(m.ui_confirmation(), {
          open: true,
          ...name === 'Confirm'
            ? {
                variant: 'error',
                confirmText: m.ui_clear(),
                cancelText: m.ui_back(),
              }
            : {},
        }),
        preset(m.ui_submitting(), { open: true, loading: true }),
      ]
    case 'CronExpressionBuilder':
      return [
        preset(m.ui_weekdays(), {
          value: '0 9 * * 1,2,3,4,5',
          weekdayOptions: [1, 2, 3, 4, 5, 6, 0].map(day => ({
            value: String(day),
            label: optionLabel('weekStartsOn', day),
          })),
        }),
        preset(m.ui_release(), { value: '0 18 * * 5' }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'CrudDetailPanel':
    case 'CrudEditPanel':
      return [
        preset(optionLabel('variant', 'drawer'), {
          open: true,
          variant: 'drawer',
          drawerWidth: '32rem',
          drawerResizable: false,
        }),
        preset(optionLabel('variant', 'modal'), {
          open: true,
          variant: 'modal',
          modalSize: 'md',
          density: 'compact',
        }),
        ...(name === 'CrudEditPanel'
          ? [
              preset(m.ui_account_rules(), {
                title: m.ui_account_sample(),
                open: true,
                mode: 'create',
                variant: 'drawer',
                drawerWidth: '30rem',
                errorDisplay: 'inline',
                formData: {},
                passwordPolicy: {
                  minLength: 8,
                  maxLength: 128,
                  requireNumber: true,
                  requireLowercase: true,
                  requireUppercase: false,
                  requireSpecialChar: false,
                },
                fields: [
                  {
                    id: 'username',
                    label: m.ui_account_id(),
                    type: 'text',
                    hint: m.ui_account_hint(),
                    validation: {
                      required: true,
                      pattern: '^[A-Za-z0-9_]{3,20}$',
                      message: m.ui_account_hint(),
                    },
                  },
                  {
                    id: 'email',
                    label: m.ui_crud_email(),
                    type: 'email',
                    hint: m.ui_account_mail(),
                    validation: {
                      required: true,
                      message: m.ui_account_mail(),
                    },
                  },
                  {
                    id: 'password',
                    label: m.ui_account_password(),
                    type: 'password',
                    validation: { required: true },
                  },
                ],
              }),
              preset(m.ui_edit_mode(), {
                open: true,
                mode: 'edit',
                editingItem: { id: 1, name: 'Yuki' },
                labelPosition: 'left',
                error: m.ui_retry(),
              }),
            ]
          : [
              preset(m.ui_edit_mode(), { open: true, canEdit: true }),
            ]),
      ]
    case 'CrudFilterBar': {
      const filterFields = [
        {
          id: 'name',
          label: m.ui_name(),
          type: 'text',
        },
        {
          id: 'status',
          label: m.ui_status(),
          type: 'select',
          filterMultiple: true,
          options: memberLabels().statuses.map(value => ({ label: value, value })),
        },
      ]
      return [
        preset(m.ui_crud_filters(), {
          expanded: true,
          filterFields,
          filterValues: {
            status: memberLabels().statuses.slice(0, 2),
          },
        }),
        preset(m.ui_crud_custom(), { expanded: true, filterFields }, undefined, 'customFilter'),
        preset(m.ui_entry_filter(), {
          expanded: true,
          filterValues: { status: '1' },
          searchValue: 'Yuki',
          resultCount: 1,
        }),
        preset(m.ui_collapsed(), { expanded: false }),
        preset(m.ui_batch(), { selectedCount: 2 }),
      ]
    }
    case 'DashboardGrid':
      return [
        preset(m.ui_stacked(), { columns: 1 }),
        preset(m.ui_multiple_columns(), { columns: 3 }),
      ]
    case 'FeedbackForm':
      return [
        preset(m.ui_reply(), { reply: true }),
        preset(label('preparing'), { preparing: true }),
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
        ...(name === 'DataTable'
          ? [
              preset(m.ui_table_detail(), {
                expandedKeys: [0],
                showExpandAll: true,
                columns: detailColumns(),
              }, undefined, 'details'),
              preset(m.ui_table_async(), {
                data: [
                  'Yuki',
                  'Lin',
                  'Sam',
                  'Aya',
                  'Leo',
                  'Mei',
                ].map((name, id) => ({ name, id })),
                defaultExpanded: true,
                showExpandAll: true,
                showDensity: true,
                pageSize: 2,
                pagination: {
                  showJumper: true,
                  showSizeChanger: true,
                  pageSizeOptions: [2, 4, 6],
                },
                columns: detailColumns(),
              }, undefined, 'asyncDetails'),
              preset(m.ui_table_pages(), {
                selection: 'multiple',
                selectionScope: 'page',
                allSelectableKeys: [0, 1, 2, 3, 4, 5],
                columns: [
                  {
                    key: 'name',
                    label: m.ui_name(),
                    aggregate: 'count',
                  },
                  {
                    key: 'hours',
                    label: m.ui_table_hours(),
                    align: 'right',
                    aggregate: ['sum', 'avg'],
                  },
                ],
              }, undefined, 'pages'),
              preset(m.ui_table_large(), {
                density: 'compact',
                maxHeight: '23rem',
                showDensity: true,
                selectionScope: 'page',
                columns: [
                  { key: 'id', label: 'ID' },
                  {
                    key: 'name',
                    label: m.ui_name(),
                    aggregate: 'count',
                  },
                  {
                    key: 'hours',
                    label: m.ui_table_hours(),
                    align: 'right',
                    aggregate: ['sum', 'avg'],
                  },
                  {
                    key: 'points',
                    label: m.ui_table_points(),
                    align: 'right',
                    aggregate: ['min', 'max'],
                  },
                ],
              }, undefined, 'large'),
              preset(m.ui_table_totals(), {
                data: (original.data as Values[]).map((row, index) => ({ ...row, hours: 4 + index * 2, points: 82 + 5 * index })),
                columns: [
                  {
                    key: 'name',
                    label: m.ui_name(),
                    sortable: true,
                    aggregate: 'count',
                  },
                  {
                    key: 'hours',
                    label: m.ui_table_hours(),
                    align: 'right',
                    sortable: true,
                    aggregate: ['sum', 'avg'],
                  },
                  {
                    key: 'points',
                    label: m.ui_table_points(),
                    align: 'right',
                    sortable: true,
                    aggregate: ['min', 'max'],
                  },
                ],
              }),
              preset(m.ui_table_plain(), { striped: false }),
              preset(m.ui_table_sort(), {
                sortKey: 'name',
                sortDir: 'desc',
                data: [...original.data as Values[]].sort((a, b) => String(b.name).localeCompare(String(a.name))),
              }),
              preset(m.ui_no_data(), { data: [] }),
            ]
          : [
              preset(m.ui_crud_full(), { title: false, description: '' }, undefined, 'timestamps'),
              preset(m.ui_crud_cards(), {
                responsiveCards: true,
                quickFilter: {
                  key: 'status',
                  label: m.ui_status(),
                  options: [
                    {
                      label: m.ui_show_all(),
                      value: '',
                    },
                    ...memberLabels().statuses.map(value => ({ label: value, value })),
                  ],
                },
              }),
              preset(m.ui_crud_card_fields(), {
                responsiveCards: true,
                cardFields: ['name', 'email', 'status'],
              }, undefined, 'timestamps'),
              preset(m.ui_crud_modal(), {
                form: {
                  variant: 'modal',
                  modalWidth: 'min(32rem, 100%)',
                  columns: 1,
                  errorDisplay: 'inline',
                },
              }),
              preset(m.ui_crud_drawer(), {
                form: {
                  variant: 'drawer',
                  drawerWidth: '30rem',
                  columns: 1,
                  errorDisplay: 'inline',
                },
              }),
              preset(m.ui_crud_dates(), {}, undefined, 'timestamps'),
              preset(m.ui_crud_filters(), { filtersExpanded: true }),
              preset(m.ui_crud_custom(), { filtersExpanded: true }, undefined, 'customFilter'),
              preset(m.ui_crud_actions(), { title: false, description: '' }),
              preset(m.ui_crud_minimal(), {
                title: false,
                description: '',
                showCreate: false,
                showEdit: false,
                showDelete: false,
                rowClickDetail: false,
                detailColumns: [],
              }, undefined, 'minimal'),
              preset(m.ui_read_only(), {
                rowClickDetail: false,
                permissions: { create: false, update: false, delete: false },
                showResultCount: true,
              }),
              preset(m.ui_failure(), {
                error: m.ui_retry(),
                loaded: false,
                keepPreviousData: false,
              }),
            ]),
        preset(label('loading'), { loading: true }),
      ]
    case 'Drawer':
      return [
        preset(m.ui_drawer_footer(), { open: true, safeArea: true, width: '28rem' }, undefined, 'footer'),
        preset(optionLabel('position', 'left'), {
          open: true,
          position: 'left',
          width: '20rem',
          resizable: true,
        }),
        preset(optionLabel('position', 'bottom'), { open: true, position: 'bottom', size: 'sm' }),
      ]
    case 'Empty':
      return [
        preset(optionLabel('icon', 'search'), {
          icon: 'search',
          title: m.ui_empty(),
          description: m.ui_retry(),
        }),
        preset(m.ui_thin(), { icon: 'file', size: 'sm' }),
      ]
    case 'EncryptedInput':
      return [
        preset(label('showEncrypted'), {
          showEncrypted: true,
          value: m.ui_demo(),
        }),
        preset(m.ui_disabled(), {
          disabled: true,
          placeholder: m.ui_demo(),
        }),
      ]
    case 'ErrorPage':
      return [403, 500].map(status => preset(String(status), { status }))
    case 'FeedbackDetail':
      return [
        preset(m.ui_edit_mode(), { canReply: true, canProcess: true }),
        preset(m.ui_reply(), { canReply: true }),
      ]
    case 'FeedbackList':
      return [
        preset(m.ui_read_only(), { initialId: '1', canReply: false }),
        preset(m.ui_detail(), { initialId: '1' }),
      ]
    case 'FeedbackModal':
      return [
        preset(m.ui_open_sheet(), { open: true }),
        preset(m.ui_file_limit(), { open: true }, undefined, 'limits'),
      ]
    case 'FileList':
      return [
        preset(optionLabel('layout', 'grid'), {
          layout: 'grid',
          files: [
            ...original.files as Values[],
            {
              id: '2',
              name: 'notes.txt',
              type: 'text/plain',
              size: 540,
            },
          ],
        }),
        preset(m.ui_read_only(), { showDelete: false, showDownload: false, showPreview: false }),
        preset(m.ui_no_data(), { files: [] }),
        preset(label('loading'), { loading: true }),
      ]
    case 'FileUpload':
      return [
        preset(m.ui_file_limit(), {
          accept: '.pdf,.txt',
          multiple: true,
          maxFiles: 3,
          maxSize: 1048576,
        }),
        preset(m.ui_thin(), { dragDrop: false, showList: false }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'FilterBar':
      return [
        preset(m.ui_expanded(), { expanded: true, resultCount: 28 }),
        preset(m.ui_no_data(), { resultCount: 0, activeCount: 0 }),
      ]
    case 'Form':
    case 'FormLayout':
      return [
        preset(m.ui_multiple_columns(), { columns: 2 }),
        preset(m.ui_inline_labels(), { labelPosition: 'left', labelWidth: '6rem' }),
        ...(name === 'Form'
          ? [
              preset(m.ui_disabled(), { disabled: true }),
              preset(m.ui_submitting(), { loading: true }),
            ]
          : []),
      ]
    case 'FormField':
      return [
        preset(m.ui_crud_inline(), {
          errorDisplay: 'inline',
          error: m.ui_validation_text(),
        }),
        preset(label('name'), {
          name: 'displayName',
          hint: m.ui_field_name_hint(),
        }),
        preset(m.ui_validation(), {
          error: m.ui_validation_text(),
          required: true,
        }),
        preset(m.ui_inline_labels(), { labelPosition: 'left', labelWidth: '5rem', required: true }),
      ]
    case 'GuideHost':
      return [
        preset(m.ui_guide_account(), { autoStart: 'demo', scope: 'example' }, undefined, 'accountProgress'),
        preset(m.ui_tour(), { autoStart: 'demo' }),
        preset(m.ui_more_choices(), { autoStart: 'demo' }, undefined, 'steps'),
      ]
    case 'HashDisplay':
      return [
        preset(m.ui_show_all(), { truncate: false }),
        preset(m.ui_compact(), {
          truncateLength: 8,
          label: m.ui_ref_number(),
          copyable: false,
        }),
      ]
    case 'HelpCenter':
      return [
        preset(m.ui_tour(), {
          tours: [
            {
              id: 'demo',
              title: m.ui_design(),
              description: m.ui_design_text(),
              steps: [
                {
                  target: 'ui-help',
                  title: m.ui_title(),
                  description: m.ui_team_text(),
                },
              ],
            },
          ],
        }),
        preset(m.ui_release(), { selectedId: '1' }),
      ]
    case 'IconButton':
      return [
        preset(label('tooltip'), {
          tooltip: m.ui_settings(),
          variant: 'primary',
          size: 'lg',
        }),
        preset(m.ui_busy(), { loading: true }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'ImageUpload':
      return [
        preset('16 ∶ 9', {
          aspectRatio: '16/9',
          width: '18rem',
          placeholder: m.ui_upload_hint(),
        }),
        preset(m.ui_fixed_size(), { width: '8rem', height: '8rem', accept: 'image/png' }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'InfiniteScroll':
      return [
        preset(label('hasMore'), { hasMore: true, threshold: 40 }, m.ui_team_text()),
        preset(m.ui_disabled(), { disabled: true, hasMore: true }),
      ]
    case 'JsonViewer':
      return [
        preset(m.ui_show_all(), { defaultExpandedDepth: 4, showCopy: false }),
        preset(m.ui_compact(), { defaultExpandedDepth: 1, maxScalarLength: 8 }),
      ]
    case 'LanguageSwitch':
      return [
        preset(m.ui_compact(), { compact: true, align: 'start' }),
        preset('日本語', { currentLanguage: 'ja-JP' }),
      ]
    case 'LoginForm':
      return [
        preset(m.ui_contact(), {
          methods: ['email', 'sms'],
          otpLength: 4,
          resendInterval: 30,
        }),
        preset(m.ui_with_description(), {
          agreements: {
            userAgreementMarkdown: m.ui_demo(),
            privacyPolicyMarkdown: m.ui_local(),
          },
        }),
        preset('LDAP + OTP', {
          methods: ['password', 'ldap', 'email', 'sms'],
        }),
        preset(m.ui_validation(), {
          errors: {
            username: m.ui_validation_text(),
          },
        }),
      ]
    case 'LogViewer':
      return [
        preset(m.ui_show_errors(), { level: 'error' }),
        preset(optionLabel('state', 'pending'), { state: 'pending', entries: [] }),
      ]
    case 'MarkdownRenderer':
      return [
        preset(m.ui_read_mode(), { fontSize: '1.25rem', breaks: false, content: `${m.ui_team_text()}\n${m.ui_release_text()}` }),
        preset(m.ui_multiple_columns(), { content: `| ${m.ui_name()} | ${m.ui_tasks()} |\n| --- | --- |\n| Yuki | ${m.ui_design()} |\n| Lin | ${m.ui_release()} |` }),
        preset('TypeScript', { content: '```ts\nexport const pageSize = 20\n```', enableHighlight: true, showCopyButton: true }),
      ]
    case 'MessageContainer':
    case 'ToastContainer':
    case 'MessageBoxContainer':
    case 'MessageBoxDialog':
      return [
        ...(name === 'ToastContainer'
          ? [
              preset(optionLabel('position', 'top-center'), { position: 'top-center' }),
            ]
          : []),
        preset(m.ui_long_message(), {}, `${m.ui_release_text()} ${m.ui_team_text()}`),
        ...name.startsWith('MessageBox')
          ? [
              preset(m.ui_confirmation(), {}, m.ui_release_text(), 'confirm'),
            ]
          : [
              preset(m.ui_failure(), {}, m.ui_retry(), 'error'),
            ],
      ]
    case 'MetricCard':
      return [
        preset(m.ui_attention(), {
          trend: -12,
          trendTone: 'warning',
          trendLabel: m.ui_team(),
          unit: '%',
          value: 68,
        }),
        preset(m.ui_with_description(), {
          description: m.ui_team_text(),
        }),
        preset(label('loading'), { loading: true }),
      ]
    case 'Modal':
      return [
        preset(m.ui_open_sheet(), { open: true }),
        preset(m.ui_fixed_size(), {
          open: true,
          width: '21rem',
          height: '18rem',
          bodyOverflow: 'auto',
        }),
        preset(m.ui_confirmation(), { open: true, size: 'sm', closeOnBackdrop: false }),
      ]
    case 'PageHeader':
      return [
        preset(m.ui_team(), {
          title: m.ui_team(),
          description: m.ui_team_text(),
        }),
        preset(m.ui_title_only(), { description: '' }),
      ]
    case 'PageLayout':
      return [
        preset(m.ui_phone(), { mobile: true }),
        preset(m.ui_thin(), { mainClass: 'bg-base-200 p-3' }, m.ui_team_text()),
      ]
    case 'Pagination':
      return [
        preset(m.ui_compact(), {
          size: 'xs',
          showFirstLast: false,
          showTotal: false,
          showPageInfo: false,
        }),
        preset(m.ui_advanced(), {
          showJumper: true,
          showSizeChanger: true,
          showFirstLast: true,
          showPageInfo: true,
          total: 248,
        }),
      ]
    case 'PasswordInput':
      return [
        preset(m.ui_thin(), { showStrength: false, showToggle: false }),
        preset(m.ui_validation(), {
          required: true,
          error: m.ui_validation_text(),
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'PermGuard':
      return [
        preset(optionLabel('mode', 'all'), {
          permissions: ['demo.read', 'demo.manage'],
          mode: 'all',
        }),
        preset(m.ui_access_denied(), { permission: 'demo.manage' }),
      ]
    case 'Popover':
    case 'Dropdown':
      return [
        preset(optionLabel('trigger', 'hover'), { trigger: 'hover', position: 'top' }),
        preset(optionLabel('align', 'end'), { position: 'right', align: 'end' }),
        ...(name === 'Popover'
          ? [
              preset(m.ui_expanded(), { open: true, offset: 16 }),
            ]
          : []),
      ]
    case 'Progress':
      return [
        preset(label('step'), { value: 67, step: 10, striped: true }),
        preset(label('animated'), { animated: true, size: 'xl' }),
        preset(m.ui_quota(), { max: 230, value: 230, variant: 'success' }),
        preset(m.ui_thin(), { size: 'xs', value: 24, showLabel: false }),
        preset(m.ui_attention(), { variant: 'warning', value: 85 }),
      ]
    case 'PrototypePreview':
      return [
        preset(m.ui_title_only(), {
          input: {
            version: 'ui/prototype/v1',
            catalog: 'hai-basic-1',
            pages: [
              { id: 'intro', root: 'title' },
            ],
            nodes: [
              {
                id: 'title',
                kind: 'text',
                text: m.ui_welcome(),
              },
            ],
          },
          pageId: 'intro',
          allowed: ['text'],
        }),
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
    case 'PullRefresh':
      return [
        preset(`${label('threshold')} · 40 px`, { threshold: 40 }, m.ui_updates()),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Radio':
      return [
        preset(optionLabel('direction', 'horizontal'), { direction: 'horizontal', value: '1' }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Range':
      return [
        preset(label('showSteps'), { step: 10, value: 40, showSteps: true }),
        preset(optionLabel('variant', 'success'), {
          value: 8,
          min: 0,
          max: 10,
          variant: 'success',
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Rating':
      return [
        preset(label('half'), { half: true, value: 3.5, clearable: true }),
        preset(m.ui_read_only(), {
          max: 10,
          value: 8,
          color: 'primary',
          readonly: true,
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'ReauthenticationDialog':
      return [
        preset(m.ui_open_sheet(), { open: true }),
        preset(m.ui_failure(), {
          open: true,
          error: m.ui_retry(),
        }),
        preset(m.ui_submitting(), { open: true, loading: true }),
      ]
    case 'ReportCard':
      return [
        preset(m.ui_no_data(), { empty: true }),
        preset(label('loading'), { loading: true }),
        preset(m.ui_thin(), { minHeight: 100, description: '' }),
      ]
    case 'Result':
      return options('status').filter(status => status !== original.status).map(status => preset(optionLabel('status', status), {
        status,
        title: optionLabel('status', status),
        description: status === 'error'
          ? m.ui_retry()
          : m.ui_release_text(),
      }))
    case 'SafeArea':
      return ['top', 'bottom'].map(position => preset(optionLabel('position', position), { position }, position === 'top'
        ? m.ui_title()
        : m.ui_notes()))
    case 'ScheduleInput':
      return [
        preset('Cron', {
          value: '0 9 * * 1-5',
          cronHint: m.ui_weekdays(),
        }),
        preset(m.ui_time_format(), {
          config: { ...original.config as Values, allowCron: false },
          required: true,
        }),
        preset(m.ui_validation(), {
          error: m.ui_validation_text(),
        }),
      ]
    case 'Select':
      return [
        preset(label('filterable'), { filterable: true, clearable: true }),
        preset(m.ui_validation(), {
          error: m.ui_validation_text(),
          value: '',
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'SensitiveOperationsForm':
      return [
        preset(m.ui_thin(), { operations: [] }),
        preset(m.ui_advanced(), {
          operations: ['account.update', 'orders.approve', 'orders.cancel'],
        }),
      ]
    case 'SessionRecoveryDialog':
      return [
        preset(optionLabel('mode', 'email'), {}, 'yuki@example.com'),
        preset(m.ui_phone_mode(), {}, '13800000000', 'phone'),
      ]
    case 'SettingsModal':
      return [
        preset(m.ui_open_sheet(), { open: true }),
        preset(m.ui_dark(), { open: true, currentTheme: 'dark', currentLanguage: 'ja-JP' }),
      ]
    case 'SignatureDisplay':
      return [
        preset(m.ui_public_key(), { showPublicKey: true }),
        preset(m.ui_failure(), { verified: false }),
        preset(m.ui_thin(), { verified: undefined, copyable: false }),
      ]
    case 'Skeleton':
      return [
        preset(m.ui_more_choices(), { count: 3, width: '14rem' }),
        preset(optionLabel('variant', 'avatar'), { variant: 'avatar', circle: true }),
        preset(optionLabel('variant', 'thumbnail'), { variant: 'thumbnail', animation: false }),
      ]
    case 'Spinner':
      return [
        preset(m.ui_compact(), { size: 'sm', variant: 'primary' }),
        preset(m.ui_attention(), { variant: 'warning', size: 'xl' }),
      ]
    case 'SplitPane':
    case 'MasterDetail':
    case 'SettingsLayout':
      return [
        preset(m.ui_fixed_width(), { resizable: false, handlePosition: 'top' }),
        preset(m.ui_hide_handle(), { handlePosition: 'hidden' }),
        ...(name === 'SplitPane'
          ? [
              preset(m.ui_main_pane(), { collapsed: 'first' }),
              preset(m.ui_stacked(), { compact: 'stack', breakpoint: 1200 }),
            ]
          : []),
        ...(name === 'SettingsLayout'
          ? [
              preset(m.ui_with_description(), {
                description: m.ui_team_text(),
                active: '2',
              }),
            ]
          : []),
      ]
    case 'Steps':
      return [
        preset(optionLabel('direction', 'vertical'), { direction: 'vertical', current: 2 }),
        preset(m.ui_compact(), { size: 'xs', current: 0, clickable: false }),
      ]
    case 'SwipeCell':
      return [
        preset(m.ui_more_choices(), {
          actions: [
            {
              id: 'save',
              label: m.ui_save(),
              variant: 'primary',
            },
            {
              id: 'remove',
              label: m.ui_clear(),
              variant: 'error',
            },
          ],
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Switch':
    case 'ToggleCheckbox':
    case 'ToggleRadio':
    case 'ToggleInput':
      return [
        preset(m.ui_unselected(), { checked: false }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'TableToolbar':
      return [
        preset(m.ui_crud_custom(), {
          expanded: true,
          filterFields: (original.filterFields as Values[]).map(field => ({ ...field, filterMultiple: true })),
        }, undefined, 'customFilter'),
        preset(m.ui_crud_filters(), {
          expanded: true,
          filterFields: (original.filterFields as Values[]).map(field => ({ ...field, filterMultiple: true })),
          filterValues: {
            service: ['ldap', 'gitlab'],
          },
        }),
        preset(m.ui_expanded(), { expanded: true }),
        preset(m.ui_entry_filter(), {
          expanded: true,
          filterValues: { service: 'postgresql' },
        }),
        preset(m.ui_more_choices(), {
          showViewSwitch: true,
          primaryActionLabel: m.ui_save(),
        }),
      ]
    case 'Tabs':
      return [
        preset(optionLabel('type', 'card'), { type: 'card', active: '1' }),
        preset(optionLabel('type', 'pills'), { type: 'pills', active: '2', size: 'sm' }),
      ]
    case 'TagInput':
      return [
        preset(m.ui_quota(), { maxTags: 3 }),
        preset(label('allowDuplicates'), {
          allowDuplicates: true,
          tags: [
            m.ui_tasks(),
            m.ui_tasks(),
          ],
        }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'Textarea':
      return [
        preset(label('autoResize'), {
          autoResize: true,
          rows: 2,
          value: [
            m.ui_team_text(),
            m.ui_design_text(),
            m.ui_release_text(),
          ].join('\n'),
        }),
        preset(m.ui_validation(), {
          required: true,
          error: m.ui_validation_text(),
        }),
        preset(m.ui_read_only(), {
          readonly: true,
          value: m.ui_team_text(),
        }),
      ]
    case 'ThemeColorPicker':
      return [
        preset(m.ui_jade(), { value: '#0f766e' }),
        preset(m.ui_customize(), { value: '#be185d', presets: [] }),
        preset(m.ui_disabled(), { disabled: true }),
      ]
    case 'ThemeSelector':
      return [
        preset(m.ui_compact(), { compact: true, showPreview: false }),
        preset(m.ui_dark(), { currentTheme: 'dark', align: 'start' }),
        preset(m.ui_glass(), { currentTheme: 'liquid-glass', grouped: false }),
      ]
    case 'ThemeToggle':
      return [
        preset(m.ui_dark(), { currentTheme: 'dark' }),
        preset(m.ui_glass(), {
          lightTheme: 'liquid-glass',
          currentTheme: 'dark',
          labels: {
            switchToLight: m.ui_glass(),
          },
        }),
      ]
    case 'Timeline':
      return [
        preset(optionLabel('direction', 'horizontal'), { direction: 'horizontal', responsive: true }),
        preset(optionLabel('position', 'alternate'), { position: 'alternate', boxed: true }),
        preset(m.ui_compact(), { compact: true, position: 'start' }),
      ]
    case 'Tooltip':
      return ['left', 'right', 'bottom'].map(position => preset(optionLabel('position', position), { position, delay: 0 }))
    case 'ToolWorkspace':
      return [
        preset(m.ui_busy(), {
          initialRun: { id: 'preview', status: 'running', progress: 0.6 },
        }),
        preset(m.ui_failure(), {
          initialRun: {
            id: 'preview',
            status: 'failed',
            message: m.ui_retry(),
          },
        }),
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
        preset(m.ui_collapsed(), { expanded: [], searchable: false }),
        preset(m.ui_design(), {
          query: m.ui_design(),
          selected: '0',
        }),
      ]
    case 'UserProfile':
      return [
        preset(label('avatarUploadUrl'), {
          editable: true,
          alwaysEditable: true,
          fields: ['avatar'],
          avatarUploadUrl: '/api/profile/avatar',
        }),
        preset(m.ui_edit_mode(), { editable: true, alwaysEditable: true }),
        preset(m.ui_contact(), {
          editable: true,
          alwaysEditable: true,
          fields: ['email', 'phone'],
          columns: 2,
          fieldConstraints: {
            email: { required: true },
          },
        }),
        preset(label('loading'), { loading: true, editable: true, alwaysEditable: true }),
      ]
    case 'WorkspaceNavigation':
      return [
        preset(m.ui_nav_few(), navigationSample(3)),
        preset(m.ui_nav_one(), navigationSample(1)),
        preset(m.ui_nav_many(), navigationSample(8)),
        preset(m.ui_nav_nested(), navigationSample(16)),
        preset(m.ui_nav_row(), navigationSample(8, 'horizontal')),
        preset(m.ui_nav_column(), navigationSample(3, 'vertical')),
        preset(m.ui_nav_tree(), navigationSample(16, 'tree')),
      ]
    case 'WorkspaceSidebar':
      return [
        preset(m.ui_team(), {}, m.ui_team()),
        preset(m.ui_inbox(), {}, m.ui_inbox()),
      ]
    case 'WorkspaceLink':
      return [
        preset(m.ui_design(), {
          label: m.ui_design(),
          description: m.ui_design_text(),
          layout: 'tile',
        }),
        preset(m.ui_inbox(), {
          label: m.ui_inbox(),
          description: '',
          layout: 'row',
        }),
      ]
    case 'WorkspaceLayout':
    case 'AppBar':
      return [
        preset(m.ui_team(), {
          title: m.ui_team(),
        }, m.ui_team_text()),
        preset(m.ui_inbox(), {
          title: m.ui_inbox(),
        }, m.ui_design_text()),
      ]
  }
  return []
}
