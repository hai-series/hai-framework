import { cache } from '@h-ai/cache'
import { reldb } from '@h-ai/reldb'
import { expect, it } from 'vitest'
import { mysqlEnv, postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { iam } from '../src/index.js'
import { TEST_PASSWORD } from './helpers/iam-test-suite.js'

for (const [backend, setup] of [
  ['sqlite', sqliteMemoryEnv],
  ['postgresql', postgresEnv],
  ['mysql', mysqlEnv],
] as const) {
  it(`${backend} 用户、权限和 API Key 搜索按字面匹配通配符和转义符`, async () => {
    const env = await setup()
    try {
      expect((await reldb.init(env.config)).success).toBe(true)
      expect((await cache.init({ type: 'memory' })).success).toBe(true)
      expect((await iam.init({
        login: { apikey: true },
      })).success).toBe(true)
      const name = 'sample!%_\\end'
      const other = 'sample!ABCx\\end'
      const owner = await iam.user.createUser({ username: 'needle', displayName: name, password: TEST_PASSWORD })
      expect(owner.success).toBe(true)
      if (!owner.success)
        return
      const userId = owner.data.user.id
      expect((await iam.user.createUser({ username: 'other', displayName: other, password: TEST_PASSWORD })).success).toBe(true)
      for (const [index, label] of [name, other].entries()) {
        expect((await iam.authz.createPermission({ code: `search:${index}`, name: label })).success).toBe(true)
        expect((await iam.apiKey.createApiKey(userId, { name: label })).success).toBe(true)
      }
      for (const search of ['sample', '!%_', '%_', '_\\end', name]) {
        const expected = search === 'sample'
          ? 2
          : 1
        const page = {
          success: true,
          data: { total: expected },
        }
        expect(await iam.user.listUsers({ search })).toMatchObject(page)
        expect(await iam.authz.getAllPermissions({ search })).toMatchObject(page)
        expect(await iam.apiKey.listApiKeys(userId, { search })).toMatchObject(page)
      }
    }
    finally {
      try {
        await iam.close()
        await cache.close()
        await reldb.close()
      }
      finally { await env.release?.() }
    }
  }, 150_000)
}
