/**
 * @h-ai/iam — 初始化与生命周期测试
 *
 * 覆盖范围：
 * - 未初始化守卫：auth/user/authz/session/apiKey/ticket 均返回 NOT_INITIALIZED
 * - 缺少依赖：db/cache 缺失时返回 CONFIG_ERROR
 * - 正常初始化、重复 init 重建状态、close 生命周期
 * - seedDefaultData: false 时不创建默认角色/权限
 * - 自定义密码/session 配置后 config 反映正确值
 */

import { cache } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { describe, expect, it, vi } from 'vitest'
import { ZodError } from 'zod'
import { HaiIamError } from '../src/iam-types.js'
import { iam } from '../src/index.js'
import { defineIamEnvSuite, sqliteMemoryEnv } from './helpers/iam-test-suite.js'

describe('iam.init', () => {
  const defineCommon = () => {
    it('未初始化时全部业务入口返回 NOT_INITIALIZED', async () => {
      await iam.close()
      expect(iam.isInitialized).toBe(false)
      expect(iam.config).toBeNull()
      const results = await Promise.all([
        iam.auth.login({ identifier: 'admin', password: 'x' }),
        iam.user.register({ username: 'test', password: 'x' }),
        iam.authz.checkPermission('x', 'read'),
        iam.session.get('any-token'),
        iam.user.validatePassword('Password123'),
        iam.apiKey.verifyApiKey('any-key'),
        iam.ticket.issue({ subjectId: 'test', purpose: 'test' }),
      ])
      for (const result of results) {
        expect(result).toMatchObject({
          success: false,
          error: { code: HaiIamError.NOT_INITIALIZED.code },
        })
      }
    })

    it('缺少任一依赖都拒绝初始化，依赖恢复后可重试', async () => {
      await iam.close()
      await cache.close()
      await reldb.close()
      expect(await iam.init({})).toMatchObject({
        success: false,
        error: { code: HaiIamError.CONFIG_ERROR.code },
      })
      expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
      expect(await iam.init({})).toMatchObject({
        success: false,
        error: { code: HaiIamError.CONFIG_ERROR.code },
      })
      expect(iam.isInitialized).toBe(false)
      await reldb.close()
      expect((await cache.init({ type: 'memory' })).success).toBe(true)
      expect(await iam.init({})).toMatchObject({
        success: false,
        error: { code: HaiIamError.CONFIG_ERROR.code },
      })
      expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
      expect((await iam.init({})).success).toBe(true)
      await iam.close()
    })

    it('配置校验失败不会关闭已初始化的 IAM', async () => {
      expect((await iam.init({ seedDefaultData: false })).success).toBe(true)
      const sessions = iam.session
      expect(await iam.init({
        session: { maxAge: -1 },
      })).toMatchObject({
        success: false,
        error: { code: HaiIamError.CONFIG_ERROR.code },
      })
      expect(iam.isInitialized).toBe(true)
      expect(iam.session).toBe(sessions)
    })

    it('正常初始化应成功', async () => {
      await iam.close()
      const result = await iam.init({})
      expect(result.success).toBe(true)
      expect(iam.isInitialized).toBe(true)
      expect(iam.config).not.toBeNull()
      await iam.close()
    })

    it('配置失败返回字段摘要并以结构化日志保留原因，不回显配置值', async () => {
      await iam.close()
      const records: unknown[] = []
      const stop = core.logger.observe(record => records.push(record))
      try {
        const result = await iam.init({
          externalProviders: {
            ldap: {
              kind: 'ldap',
              label: 'Directory',
              credentialRef: 'staff',
              url: 'https://PRIVATE_LDAP_URL.example.com',
              searchBase: 'PRIVATE_SEARCH_BASE',
            },
          },
        })
        expect(result.success).toBe(false)
        if (result.success)
          throw new Error('Expected invalid LDAP configuration')
        expect(result.error.code).toBe(HaiIamError.CONFIG_ERROR.code)
        expect(result.error.message).toContain('externalProviders.ldap.url')
        expect(result.error.message).not.toContain('[')
        expect(result.error.ext).toMatchObject({
          fields: ['externalProviders.ldap.url'],
        })
        expect(result.error.cause).toBeInstanceOf(ZodError)
        expect(records).toContainEqual(expect.objectContaining({
          level: 'error',
          message: 'IAM config validation failed',
          context: expect.objectContaining({
            issues: [
              expect.objectContaining({
                path: 'externalProviders.ldap.url',
                code: 'custom',
                message: expect.any(String),
              }),
            ],
          }),
        }))
        for (const value of [
          'PRIVATE_LDAP_URL',
          'PRIVATE_BIND_DN',
          'PRIVATE_BIND_PASSWORD',
          'PRIVATE_SEARCH_BASE',
        ]) {
          expect(JSON.stringify(records)).not.toContain(value)
          expect(result.error.message).not.toContain(value)
        }
        expect(iam.isInitialized).toBe(false)
      }
      finally {
        stop()
      }
    })

    it('重复初始化应重新建立可用的模块状态', async () => {
      await iam.close()
      await iam.init({})
      const result = await iam.init({})
      expect(result.success).toBe(true)
      await iam.close()
    })

    it('close 后应恢复未初始化状态', async () => {
      await iam.init({})
      expect(iam.isInitialized).toBe(true)

      await iam.close()
      expect(iam.isInitialized).toBe(false)
      expect(iam.config).toBeNull()

      const result = await iam.auth.login({ identifier: 'x', password: 'x' })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.code).toBe(HaiIamError.NOT_INITIALIZED.code)
      }
    })

    it.each([false, true])('关闭等待已开始的初始化（原有运行期：%s）', async (reinitialize) => {
      await iam.close()
      if (reinitialize)
        expect((await iam.init({ seedDefaultData: false })).success).toBe(true)

      const entered = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const createTable = reldb.ddl.createTable.bind(reldb.ddl)
      const ddl = vi.spyOn(reldb.ddl, 'createTable').mockImplementationOnce(async (...args) => {
        entered.resolve()
        await release.promise
        return createTable(...args)
      })
      const startup = iam.init({
        seedDefaultData: false,
        accounts: { dormantAfterDays: 90 },
      })
      try {
        await Promise.race([
          entered.promise,
          startup.then(() => { throw new Error('IAM finished before repository initialization') }),
        ])
        const closing = iam.close()
        const closingAgain = iam.close()
        expect(await iam.init({ seedDefaultData: false })).toMatchObject({
          success: false,
          error: { code: HaiIamError.CONFIG_ERROR.code },
        })
        release.resolve()
        expect((await startup).success).toBe(true)
        await Promise.all([closing, closingAgain])
        expect(iam.isInitialized).toBe(false)
        expect(await iam.session.get('unused-token')).toMatchObject({
          success: false,
          error: { code: HaiIamError.NOT_INITIALIZED.code },
        })
        expect((await iam.init({ seedDefaultData: false })).success).toBe(true)
      }
      finally {
        release.resolve()
        await startup
        ddl.mockRestore()
        await iam.close()
      }
    })

    it('seedDefaultData: false 时初始化应成功且不触发种子流程', async () => {
      await iam.close()
      await reldb.close()
      expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
      const result = await iam.init({ seedDefaultData: false })
      expect(result.success).toBe(true)
      expect(iam.isInitialized).toBe(true)
      expect(iam.config?.seedDefaultData).toBe(false)
      const roles = await iam.authz.getAllRoles()
      const permissions = await iam.authz.getAllPermissions()
      expect(roles.success).toBe(true)
      expect(permissions.success).toBe(true)
      if (roles.success)
        expect(roles.data.items).toEqual([])
      if (permissions.success)
        expect(permissions.data.items).toEqual([])
      await iam.close()
    })

    it('自定义密码配置后 config 应反映正确值', async () => {
      await iam.close()
      const result = await iam.init({
        password: { minLength: 12, requireUppercase: true, requireNumber: true },
      })
      expect(result.success).toBe(true)
      expect(iam.config?.password.minLength).toBe(12)
      expect(iam.config?.password.requireUppercase).toBe(true)
      expect(iam.config?.password.requireNumber).toBe(true)
      await iam.close()
    })

    it('自定义 session 配置后 config 应反映正确值', async () => {
      await iam.close()
      const result = await iam.init({
        session: { maxAge: 7200, sliding: true },
      })
      expect(result.success).toBe(true)
      expect(iam.config?.session.maxAge).toBe(7200)
      expect(iam.config?.session.sliding).toBe(true)
      await iam.close()
    })

    it('拒绝带内嵌凭证的提供方 URL', async () => {
      await iam.close()
      const result = await iam.init({
        externalProviders: {
          staff: {
            kind: 'ldap',
            label: 'Directory',
            credentialRef: 'staff',
            url: 'ldap://admin:secret@example.com',
            searchBase: 'dc=test',
          },
        },
      })
      expect(result.success).toBe(false)
    })
  }

  defineIamEnvSuite('sqlite+memory', sqliteMemoryEnv(), () => defineCommon())

  defineIamEnvSuite('schema sqlite+memory', sqliteMemoryEnv(), () => {
    it('用户表缺少当前字段时拒绝初始化并保留现有记录', async () => {
      await iam.close()
      const table = 'hai_iam_users'
      expect((await reldb.ddl.dropTable(table, true)).success).toBe(true)
      expect((await reldb.ddl.createTable(table, {
        id: { type: 'TEXT', primaryKey: true },
        username: { type: 'TEXT', notNull: true },
      })).success).toBe(true)
      expect((await reldb.sql.execute('INSERT INTO hai_iam_users (id, username) VALUES (?, ?)', ['existing', 'member'])).success).toBe(true)
      expect(await iam.init({})).toMatchObject({
        success: false,
        error: { code: HaiIamError.CONFIG_ERROR.code },
      })
      expect(iam.isInitialized).toBe(false)
      expect(await reldb.schemaColumns(table)).toMatchObject({
        success: true,
        data: ['id', 'username'],
      })
      expect(await reldb.sql.get('SELECT username FROM hai_iam_users WHERE id=?', ['existing'])).toMatchObject({
        success: true,
        data: { username: 'member' },
      })
    })
  })
})
