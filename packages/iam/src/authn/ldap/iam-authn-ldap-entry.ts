import type { LdapConfig } from '../../iam-config.js'

const entryUuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu
const objectGuid = /^[a-f\d]{32}$/iu
/**
 * 把 OpenLDAP UUID 或 AD 的 16 字节十六进制值规范化为数据库标识，无效格式返回 undefined。
 * @example 模块内部上下文
 * ```ts
 * const entry = ldapEntryId('entryUUID', '550e8400-e29b-41d4-a716-446655440000')
 * ```
 */
export function ldapEntryId(attribute: LdapConfig['identityAttribute'], value: string | undefined) {
  const valid = attribute === 'entryUUID'
    ? entryUuid
    : objectGuid
  return value && valid.test(value)
    ? value.toLowerCase()
    : undefined
}
