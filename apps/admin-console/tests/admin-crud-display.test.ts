import type { AuditLog } from '@h-ai/audit'
import { expect, it, vi } from 'vitest'
import * as m from '#lib/paraglide/messages.js'
import { auditLogCrud, createUserCrud, toAuditEntry } from '../src/lib/crud/admin-crud.js'

// 展示层只读取字段定义，不加载依赖浏览器的二次验证面板。
vi.mock('#lib/services/sensitive-actions.svelte.js', () => ({
  sensitiveFetch: vi.fn(),
}))

const log: AuditLog = {
  id: 'audit_1',
  userId: 'actor',
  action: 'login',
  resource: '/account?source=private',
  resourceId: null,
  details: 'raw details',
  ipAddress: null,
  userAgent: null,
  createdAt: new Date('2026-06-10T09:03:12Z'),
  severity: 'critical',
  category: 'system',
  outcome: 'denied',
}

it('阅读视图只保留摘要，严重事件归入错误且保留原始等级含义', () => {
  expect(toAuditEntry(log)).toEqual({
    id: log.id,
    time: expect.any(String),
    level: 'error',
    source: '/account',
    message: [
      m.activity_login(),
      m.audit_category_system(),
      m.audit_denied(),
      m.audit_critical(),
    ].join(' · '),
  })
  const warning = toAuditEntry({ ...log, action: 'custom.audit', severity: 'warning' })
  expect(warning.level).toBe('warning')
  expect(warning.message).toContain('custom.audit')
  expect(warning.message).not.toContain(m.audit_critical())
})

it('用户和审计列表按当前语言显示枚举并保留未知值', () => {
  const users = createUserCrud([]).toTableColumns()
  const logs = auditLogCrud.toTableColumns()
  expect(users.find(col => col.key === 'accountType')?.render?.({ accountType: 'permanent' })).toBe(m.account_permanent())
  expect(users.find(col => col.key === 'accountStatus')?.render?.({ accountStatus: 'active' })).toBe(m.account_active())
  expect(users.find(col => col.key === 'accountStatus')?.render?.({ accountStatus: 'other' })).toBe('other')
  expect(logs.find(col => col.key === 'outcome')?.render?.({ ...log })).toBe(m.audit_denied())
  expect(logs.find(col => col.key === 'severity')?.render?.({ ...log })).toBe(m.audit_critical())
})

it('认证来源可显示和筛选，不能在新建或编辑用户时指定', () => {
  const users = createUserCrud([])
  const column = users.toTableColumns().find(col => col.key === 'authSource')
  expect(column).toBeDefined()
  expect(column?.render?.({ authSource: 'local' })).toBe(m.iam_users_source_local())
  expect(column?.render?.({ authSource: 'ldap' })).toBe('LDAP')
  expect(users.getFilterFields()).toContainEqual(expect.objectContaining({ id: 'authSource' }))
  expect([
    ...users.getCreateFields(),
    ...users.getEditFields(),
  ].some(field => field.id === 'authSource')).toBe(false)
})
