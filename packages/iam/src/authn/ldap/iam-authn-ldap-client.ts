/** LDAP 默认客户端，应用只需配置连接信息；每次认证独立连接并释放。 */
import type { LdapClientFactory } from './iam-authn-ldap-strategy.js'
import { Buffer } from 'node:buffer'
import { core } from '@h-ai/core'
import { iamM } from '../../iam-i18n.js'
import { HaiIamError } from '../../iam-types.js'

/**
 * 启用 LDAP 时加载可选 SDK；自定义 ldapClientFactory 不经过此入口。
 * @returns 使用 ldapts 创建独立连接的工厂；缺少可选 SDK 或导入失败会拒绝 Promise。
 * @internal
 * @example 模块内部上下文
 * ```ts
 * // 应用已安装 ldapts；默认工厂每次创建独立连接。
 * const factory = await loadLdapClientFactory()
 * async function connect(config: Parameters<LdapClientFactory>[0]) {
 *   const opened = await factory(config)
 *   if (!opened.success)
 *     return opened
 *   return opened.data.unbind()
 * }
 * ```
 */
export async function loadLdapClientFactory(): Promise<LdapClientFactory> {
  const { Client } = await import('ldapts')
  return async (config) => {
    const client = new Client({ url: config.url, connectTimeout: config.connectTimeout, timeout: config.connectTimeout })
    try {
      if (config.useTls && config.url.startsWith('ldap://'))
        await client.startTLS({ minVersion: 'TLSv1.2' })
      return core.ok({
        async bind(dn, password) {
          // 空密码的 simple bind 可能被服务器当作匿名认证，必须先拒绝。
          if (!password)
            return core.err(HaiIamError.INVALID_CREDENTIALS, iamM('iam_passwordWrong'))
          try {
            await client.bind(dn, password)
            return core.ok(undefined)
          }
          catch (error) {
            return core.err(HaiIamError.LDAP_BIND_FAILED, iamM('iam_passwordWrong'), error)
          }
        },
        async search(base, filter, attributes) {
          try {
            const result = await client.search(base, {
              scope: 'sub',
              filter,
              attributes,
              explicitBufferAttributes: config.identityAttribute === 'objectGUID'
                ? ['objectGUID']
                : [],
            })
            return core.ok(result.searchEntries.map((entry) => {
              const values: Record<string, string | string[]> = {}
              const returned = new Map(Object.entries(entry).map(([name, value]) => [
                name.toLowerCase(),
                value,
              ]))
              for (const attribute of attributes) {
                const value = returned.get(attribute.toLowerCase())
                const decode = (item: string | Buffer) => Buffer.isBuffer(item) && attribute === 'objectGUID'
                  ? item.toString('hex')
                  : String(item)
                if (typeof value === 'string')
                  values[attribute] = value
                else if (Array.isArray(value))
                  values[attribute] = value.map(decode)
                else if (value !== undefined)
                  values[attribute] = decode(value)
              }
              return { dn: entry.dn, attributes: values }
            }))
          }
          catch (error) {
            return core.err(HaiIamError.LDAP_SEARCH_FAILED, iamM('iam_ldapSearchFailed'), error)
          }
        },
        async unbind() {
          try {
            await client.unbind()
            return core.ok(undefined)
          }
          catch (error) {
            return core.err(HaiIamError.LDAP_CONNECTION_FAILED, iamM('iam_ldapConnectionFailed'), error)
          }
        },
      })
    }
    catch (error) {
      await client.unbind().catch(() => {})
      return core.err(HaiIamError.LDAP_CONNECTION_FAILED, iamM('iam_ldapConnectionFailed'), error)
    }
  }
}
