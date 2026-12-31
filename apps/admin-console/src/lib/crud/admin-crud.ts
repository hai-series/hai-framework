import type { AuditLog } from '@h-ai/audit'
import type { CrudFieldDef, CrudResourceDef } from '@h-ai/kit'
import type { LogEntry } from '@h-ai/ui'
import { kit } from '@h-ai/kit'
import { EMAIL_REGEX, SAFE_IDENTIFIER, USERNAME_REGEX } from '#lib/crud/account-rules.js'
import * as m from '#lib/paraglide/messages.js'
import { getLocale } from '#lib/paraglide/runtime.js'
import { sensitiveFetch } from '#lib/services/sensitive-actions.svelte.js'

type ApiResult<T>
  = | { success: true, data: T }
    | { success: false, error?: { message?: string } }

interface PermissionOptionItem {
  code: string
  name: string
}

type PermissionsByResource = Record<string, PermissionOptionItem[]>

async function emptyList() {
  return {
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  }
}

async function requestJson<T>(url: string, init: RequestInit, fallbackMessage: string, operation: string): Promise<T> {
  const response = await sensitiveFetch(operation, url, init)
  const result = await response.json() as ApiResult<T>
  if (!result.success) {
    // CRUD 的异常契约保留结构化错误，展示时统一做安全映射。
    throw result.error ?? new Error(fallbackMessage)
  }
  return result.data
}

function postJson<T>(url: string, data: Record<string, unknown>, fallbackMessage: string, operation: string): Promise<T> {
  return requestJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }, fallbackMessage, operation)
}

function putJson<T>(url: string, data: Record<string, unknown>, fallbackMessage: string, operation: string): Promise<T> {
  return requestJson<T>(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }, fallbackMessage, operation)
}

async function deleteJson(url: string, fallbackMessage: string, operation: string): Promise<void> {
  await requestJson<null>(url, { method: 'DELETE' }, fallbackMessage, operation)
}

function formatDateTime(value: string | Date): string {
  return new Date(value).toLocaleString(getLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function createPermissionOptions(permissions: PermissionsByResource) {
  return Object.entries(permissions).flatMap(([resource, perms]) =>
    perms.map(perm => ({
      label: `${resource} / ${perm.name}`,
      value: perm.code,
    })),
  )
}

function translateAuditAction(action: string): string {
  const translations: Record<string, () => string> = {
    login: m.activity_login,
    logout: m.activity_logout,
    register: m.activity_register,
    create: m.activity_create,
    read: m.activity_read,
    update: m.activity_update,
    delete: m.activity_delete,
    password_reset: m.activity_password_reset,
    password_reset_request: m.activity_password_reset_request,
  }
  return translations[action]?.() ?? action
}

function normalizeAccountInput(data: Record<string, unknown>): Record<string, unknown> {
  const { password, ...fields } = data
  if (password)
    fields.password = password
  // 缺省表示不更新；只有显式清空才传 null。
  const value = fields.accountExpiresAt
  if (value !== undefined) {
    fields.accountExpiresAt = value instanceof Date
      ? value.toISOString()
      : typeof value === 'string' && value
        ? new Date(value).toISOString()
        : null
  }
  return fields
}

/** 下拉选项与表格、详情共用同一套显示名称，提交值仍然是原始枚举。 */
function selectLabels(labels: Record<string, () => string>) {
  return {
    options: () => Object.entries(labels).map(([value, label]) => ({
      value,
      label: label(),
    })),
    render: (value: unknown) => {
      const key = String(value ?? '-')
      return Object.hasOwn(labels, key)
        ? labels[key]!()
        : key
    },
  }
}

/** 创建用户管理 CRUD 定义。 */
export function createUserCrud(roles: Array<{ id: string, code: string, name: string }>) {
  const roleOptions = () => roles.map(r => ({ label: r.name, value: r.id }))

  const fields: CrudFieldDef[] = [
    {
      id: 'accountType',
      hint: m.iam_rule_type,
      validation: { required: true },
      label: () => m.account_type(),
      type: 'select',
      defaultValue: 'permanent',
      ...selectLabels({ permanent: m.account_permanent, temporary: m.account_temporary }),
      order: 4,
    },
    {
      id: 'accountStatus',
      hint: m.iam_rule_status,
      validation: { required: true },
      label: () => m.account_state(),
      type: 'select',
      filterable: true,
      defaultValue: 'active',
      ...selectLabels({ active: m.account_active, dormant: m.account_dormant, closed: m.account_closed }),
      order: 5,
    },
    {
      id: 'accountExpiresAt',
      render: value => value
        ? formatDateTime(value as string | Date)
        : '—',
      hint: m.iam_rule_expires,
      validation: {
        validate: (value, values) => values.accountType === 'temporary' && !value
          ? m.iam_rule_expires_error()
          : undefined,
      },
      label: () => m.account_expires(),
      type: 'datetime',
      order: 6,
    },
    {
      id: 'lastLoginAt',
      render: value => value
        ? formatDateTime(value as string | Date)
        : '—',
      label: () => m.account_last_login(),
      type: 'datetime',
      inCreate: false,
      inEdit: false,
      order: 8,
    },
    {
      id: 'username',
      hint: m.iam_rule_username,
      label: () => m.iam_users_col_username(),
      type: 'string',
      validation: { required: true, pattern: USERNAME_REGEX.source, message: m.iam_rule_username },
      placeholder: () => m.iam_users_form_username_placeholder(),
      order: 1,
    },
    {
      id: 'email',
      hint: m.iam_rule_email,
      label: () => m.iam_users_col_email(),
      type: 'email',
      validation: { required: true, pattern: EMAIL_REGEX.source, message: m.iam_rule_email },
      placeholder: () => m.iam_users_form_email_placeholder(),
      order: 2,
    },
    {
      id: 'authSource',
      label: () => m.iam_users_col_auth_source(),
      type: 'select',
      filterable: true,
      inCreate: false,
      inEdit: false,
      ...selectLabels({ local: m.iam_users_source_local, ldap: m.iam_users_source_ldap, oauth2: m.iam_users_source_oauth2 }),
      render: (value: unknown) => (Array.isArray(value)
        ? value
        : [value]).map(item => item === 'ldap'
        ? m.iam_users_source_ldap()
        : item === 'oauth2'
          ? m.iam_users_source_oauth2()
          : m.iam_users_source_local()).join(' / '),
      order: 3,
    },
    {
      id: 'display_name',
      hint: m.iam_rule_display_name,
      label: () => m.iam_users_form_display_name(),
      type: 'string',
      inList: false,
      placeholder: () => m.iam_users_form_display_name_placeholder(),
      order: 4,
    },
    {
      id: 'password',
      hint: m.iam_rule_password,
      validation: { required: true },
      label: () => m.iam_users_form_password(),
      type: 'password',
      inList: false,
      inDetail: false,
      placeholder: () => m.iam_users_form_password_placeholder(),
      order: 3,
    },
    {
      id: 'roles',
      hint: m.iam_rule_roles,
      label: () => m.iam_users_col_roles(),
      type: 'multi-select',
      options: roleOptions,
      inList: true,
      inDetail: false,
      render: (_value, item) => {
        const roleNames = item.roleNames as string[] ?? []
        return roleNames.join(', ')
      },
      order: 4,
    },
    {
      id: 'role',
      label: () => m.iam_users_col_roles(),
      type: 'select',
      filterable: true,
      options: () => roles.map(role => ({ label: role.name, value: role.code })),
      inList: false,
      inCreate: false,
      inEdit: false,
      inDetail: false,
      order: 6,
    },
    {
      id: 'created_at',
      label: () => m.iam_users_col_created_at(),
      type: 'datetime',
      inCreate: false,
      inEdit: false,
      render: value => value
        ? new Date(value as string).toLocaleDateString(getLocale())
        : '-',
      order: 7,
    },
  ]

  const resource: CrudResourceDef = {
    name: 'user',
    label: m.iam_users_resource,
    keyField: 'id',
    fields,
    searchable: true,
    searchPlaceholder: () => m.iam_users_search_placeholder(),
    defaultPageSize: 20,
    api: {
      list: emptyList,
      create: data => postJson('/api/iam/users', normalizeAccountInput(data), m.iam_users_operation_failed(), 'iam.users.create'),
      update: (id, data) => putJson(`/api/iam/users/${id}`, normalizeAccountInput(data), m.iam_users_operation_failed(), 'iam.users.update'),
      remove: id => deleteJson(`/api/iam/users/${id}`, m.iam_users_delete_failed(), 'iam.users.delete'),
    },
  }

  const crud = kit.crud.define(resource)
  // 创建时要求邮箱和初始密码。编辑时可解绑邮箱，密码留空不发起重置。
  return {
    ...crud,
    getEditFields: () => crud.getEditFields().map((field) => {
      if (field.id !== 'password' && field.id !== 'email')
        return field
      return {
        ...field,
        hint: field.id === 'password'
          ? m.iam_rule_password_edit
          : m.iam_rule_email_edit,
        validation: { ...field.validation, required: false },
      }
    }),
  }
}

/** 创建角色管理 CRUD 定义。 */
export function createRoleCrud(permissions: PermissionsByResource = {}) {
  const permissionOptions = () => createPermissionOptions(permissions)

  const fields: CrudFieldDef[] = [
    {
      id: 'name',
      hint: m.iam_rule_role_name,
      label: () => m.iam_roles_form_name(),
      type: 'string',
      validation: { required: true, message: m.iam_rule_role_name },
      placeholder: () => m.iam_roles_form_name_placeholder(),
      order: 1,
    },
    {
      id: 'description',
      hint: m.iam_rule_role_description,
      label: () => m.iam_roles_form_description(),
      type: 'textarea',
      placeholder: () => m.iam_roles_form_description_placeholder(),
      inList: true,
      render: value => value
        ? String(value)
        : '-',
      order: 2,
    },
    {
      id: 'userCount',
      label: () => m.iam_roles_members(),
      type: 'number',
      inCreate: false,
      inEdit: false,
      render: value => String(value ?? 0),
      order: 3,
    },
    {
      id: 'permissions',
      hint: m.iam_rule_permissions,
      label: () => m.iam_roles_form_permissions(),
      type: 'multi-select',
      inList: true,
      // 详情中按资源展示完整权限树，列表保留紧凑预览。
      inDetail: false,
      options: permissionOptions,
      render: (value) => {
        const perms = value as string[] ?? []
        if (perms.length === 0)
          return '-'
        return perms.length <= 3
          ? perms.join(', ')
          : `${perms.slice(0, 3).join(', ')} +${perms.length - 3}`
      },
      order: 4,
    },
    {
      id: 'isSystem',
      label: () => m.iam_roles_type_label(),
      type: 'boolean',
      inList: true,
      inCreate: false,
      inEdit: false,
      render: value => value
        ? m.iam_roles_type_system()
        : m.iam_roles_type_custom(),
      order: 5,
    },
  ]

  const resource: CrudResourceDef = {
    name: 'role',
    label: m.iam_roles_resource,
    keyField: 'id',
    fields,
    searchable: true,
    searchPlaceholder: () => m.iam_roles_search_placeholder(),
    defaultPageSize: 20,
    api: {
      list: emptyList,
      create: data => postJson('/api/iam/roles', data, m.iam_roles_operation_failed(), 'iam.roles.create'),
      update: (id, data) => putJson(`/api/iam/roles/${id}`, data, m.iam_roles_operation_failed(), 'iam.roles.update'),
      remove: id => deleteJson(`/api/iam/roles/${id}`, m.iam_roles_delete_failed(), 'iam.roles.delete'),
    },
  }

  return kit.crud.define(resource)
}

/** 创建权限管理 CRUD 定义。 */
export function createPermissionCrud(permissionRolesMap: Record<string, string[]>) {
  const fields: CrudFieldDef[] = [
    {
      id: 'name',
      hint: m.iam_rule_permission_name,
      label: () => m.iam_permissions_col_name(),
      type: 'string',
      // 名称由提交接口按 resource:action 生成，不在生成前做必填校验。
      placeholder: () => m.iam_permissions_form_name_placeholder(),
      order: 1,
    },
    {
      id: 'code',
      label: () => m.iam_permissions_col_code(),
      type: 'string',
      inCreate: false,
      inEdit: false,
      render: value => String(value ?? '-'),
      order: 2,
    },
    {
      id: 'action',
      hint: m.iam_rule_permission_identifier,
      label: () => m.iam_permissions_form_action(),
      type: 'string',
      validation: { required: true, pattern: SAFE_IDENTIFIER.source, message: m.iam_rule_permission_identifier },
      placeholder: () => m.iam_permissions_form_action_placeholder(),
      inList: true,
      render: value => value
        ? String(value)
        : '-',
      order: 3,
    },
    {
      id: 'description',
      hint: m.iam_rule_permission_description,
      label: () => m.iam_permissions_col_description(),
      type: 'string',
      width: '200px',
      render: value => value
        ? String(value)
        : '-',
      order: 4,
    },
    {
      id: 'type',
      hint: m.iam_rule_permission_type,
      validation: { required: true },
      label: () => m.iam_permissions_col_type(),
      type: 'select',
      filterable: true,
      ...selectLabels({ menu: m.iam_permissions_type_menu, button: m.iam_permissions_type_button, api: m.iam_permissions_type_api }),
      defaultValue: 'api',
      order: 5,
    },
    {
      id: 'roles',
      label: () => m.iam_permissions_col_roles(),
      type: 'string',
      inCreate: false,
      inEdit: false,
      inDetail: false,
      render: (_value, item) => {
        const code = String(item.code ?? '')
        const roles = permissionRolesMap[code] ?? []
        return roles.length > 0
          ? roles.slice(0, 3).join(', ') + (roles.length > 3
            ? ` +${roles.length - 3}`
            : '')
          : '-'
      },
      order: 6,
    },
    {
      id: 'resource',
      hint: m.iam_rule_permission_identifier,
      label: () => m.iam_permissions_form_resource(),
      type: 'string',
      inList: false,
      validation: { required: true, pattern: SAFE_IDENTIFIER.source, message: m.iam_rule_permission_identifier },
      placeholder: () => m.iam_permissions_form_resource_placeholder(),
      order: 10,
    },
  ]

  const resource: CrudResourceDef = {
    name: 'permission',
    label: m.iam_permissions_resource,
    keyField: 'id',
    fields,
    searchable: true,
    searchPlaceholder: () => m.iam_permissions_search_placeholder(),
    defaultPageSize: 20,
    api: {
      list: emptyList,
      create: (data) => {
        const submitData = { ...data }
        if (submitData.resource && submitData.action) {
          submitData.name = `${submitData.resource}:${submitData.action}`
        }
        return postJson('/api/iam/permissions', submitData, m.iam_users_operation_failed(), 'iam.permissions.create')
      },
      remove: id => deleteJson(`/api/iam/permissions/${id}`, m.iam_users_delete_failed(), 'iam.permissions.delete'),
    },
  }

  return kit.crud.define(resource)
}

const categoryLabels = selectLabels({ system: m.audit_category_system, business: m.audit_category_business })
const outcomeLabels = selectLabels({ success: m.audit_success, failure: m.audit_failure, denied: m.audit_denied })
const severityLabels = selectLabels({
  info: m.audit_info,
  warning: m.audit_warning,
  error: m.audit_error,
  critical: m.audit_critical,
})

/** 只投影阅读所需字段，避免将操作者、请求参数或原始详情带入文本检索。 */
export function toAuditEntry(log: AuditLog): LogEntry {
  return {
    id: log.id,
    level: log.severity === 'critical'
      ? 'error'
      : log.severity,
    time: formatDateTime(log.createdAt),
    source: log.resource.split(/[?#]/)[0],
    message: [
      translateAuditAction(log.action),
      categoryLabels.render(log.category),
      outcomeLabels.render(log.outcome),
      log.severity === 'critical'
        ? severityLabels.render(log.severity)
        : '',
    ].filter(Boolean).join(' · '),
  }
}

const auditLogFields: CrudFieldDef[] = [
  {
    id: 'category',
    label: () => m.audit_category(),
    type: 'select',
    filterable: true,
    inCreate: false,
    inEdit: false,
    ...categoryLabels,
    order: 2,
  },
  {
    id: 'outcome',
    label: () => m.audit_outcome(),
    type: 'select',
    filterable: true,
    inCreate: false,
    inEdit: false,
    ...outcomeLabels,
    order: 3,
  },
  {
    id: 'severity',
    label: () => m.audit_severity(),
    type: 'select',
    filterable: true,
    inCreate: false,
    inEdit: false,
    ...severityLabels,
    order: 4,
  },
  {
    id: 'requestId',
    label: () => m.audit_request_id(),
    type: 'string',
    filterable: true,
    inList: false,
    inCreate: false,
    inEdit: false,
  },
  {
    id: 'traceId',
    label: () => m.audit_trace_id(),
    type: 'string',
    filterable: true,
    inList: false,
    inCreate: false,
    inEdit: false,
  },
  {
    id: 'scopeId',
    label: () => m.audit_scope(),
    type: 'string',
    filterable: true,
    inList: false,
    inCreate: false,
    inEdit: false,
  },
  {
    id: 'actorSnapshot',
    label: () => m.audit_actor_snapshot(),
    type: 'textarea',
    inList: false,
    inCreate: false,
    inEdit: false,
    render: value => value
      ? JSON.stringify(value)
      : '—',
  },
  {
    id: 'startDate',
    label: () => m.audit_start(),
    type: 'datetime',
    filterable: true,
    inList: false,
    inDetail: false,
    inCreate: false,
    inEdit: false,
  },
  {
    id: 'endDate',
    label: () => m.audit_end(),
    type: 'datetime',
    filterable: true,
    inList: false,
    inDetail: false,
    inCreate: false,
    inEdit: false,
  },
  {
    id: 'createdAt',
    label: () => m.logs_col_time(),
    type: 'datetime',
    inCreate: false,
    inEdit: false,
    render: value => formatDateTime(value as string | Date),
    order: 1,
  },
  {
    id: 'username',
    label: () => m.logs_col_user(),
    type: 'string',
    inCreate: false,
    inEdit: false,
    render: value => String(value ?? '-'),
    order: 2,
  },
  {
    id: 'action',
    filterable: true,
    label: () => m.logs_col_action(),
    type: 'string',
    inCreate: false,
    inEdit: false,
    render: value => translateAuditAction(String(value ?? '')),
    order: 3,
  },
  {
    id: 'resource',
    filterable: true,
    label: () => m.logs_col_resource(),
    type: 'string',
    inCreate: false,
    inEdit: false,
    order: 4,
  },
  {
    id: 'details',
    label: () => m.logs_col_detail(),
    type: 'string',
    inCreate: false,
    inEdit: false,
    render: value => value
      ? String(value)
      : '-',
    width: '200px',
    order: 5,
  },
  {
    id: 'ipAddress',
    label: () => m.logs_col_ip(),
    type: 'string',
    inCreate: false,
    inEdit: false,
    render: value => String(value ?? '-'),
    order: 6,
  },
]

const auditLogResource: CrudResourceDef = {
  name: 'audit-log',
  label: () => m.logs_title(),
  keyField: 'id',
  fields: auditLogFields,
  searchable: false,
  defaultPageSize: 20,
  api: { list: emptyList },
}

/** 审计日志为只读 CRUD，数据由 server load 提供。 */
export const auditLogCrud = kit.crud.define(auditLogResource)
