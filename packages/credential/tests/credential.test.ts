import type { HaiResult } from '@h-ai/core'
import { Buffer } from 'node:buffer'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { mysqlEnv, postgresEnv, sqliteMemoryEnv } from '../../reldb/tests/helpers/reldb-test-suite.js'
import { credential, CredentialConfigSchema, HaiCredentialError } from '../src/index.js'

function data<T>(result: HaiResult<T>) {
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

/** 用独立进程占据 SQLite 写事务，确认拿锁后才发起凭证操作。 */
async function withConcurrentWriter<T>(database: string, write: () => Promise<HaiResult<T>>) {
  const child = spawn(process.execPath, [
    '--input-type=module',
    '--eval',
    `
      import { DatabaseSync } from 'node:sqlite'
      const db = new DatabaseSync(process.argv[1])
      db.exec('BEGIN IMMEDIATE; INSERT INTO other_writes DEFAULT VALUES')
      process.stdout.write('locked')
      setTimeout(() => {
        db.exec('COMMIT')
        db.close()
      }, 160)
    `,
    database,
  ], {
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true,
  })
  const closed = once(child, 'close')
  try {
    const [signal] = await Promise.race([
      once(child.stdout, 'data'),
      closed,
    ])
    expect(String(signal)).toBe('locked')
    const result = await write()
    expect(await closed).toEqual([0, null])
    return data(result)
  }
  finally {
    if (child.exitCode === null)
      child.kill()
    await closed
  }
}

it('当 SQLite 有其他进程写入时，轮换、吊销和重加密各提交一次', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hai-credential-'))
  const database = join(directory, 'credentials.db')
  const keys = {
    a: randomBytes(32).toString('base64'),
    b: randomBytes(32).toString('base64'),
  }
  const id = 'reports'
  const value = {
    type: 'token' as const,
    token: randomBytes(24).toString('hex'),
  }
  try {
    data(await reldb.init({ type: 'sqlite', database }))
    data(await reldb.ddl.raw('CREATE TABLE other_writes (id INTEGER PRIMARY KEY)'))
    data(await credential.init({ activeKeyId: 'a', keys }))
    data(await credential.create({
      id,
      name: 'Reports',
      service: 'gitlab',
      target: 'https://git.example.org',
      purpose: 'read',
      value,
    }))
    await withConcurrentWriter(database, () => credential.rotate({ id, value }))
    await withConcurrentWriter(database, () => credential.revoke(id, 1))
    await credential.close()
    data(await credential.init({ activeKeyId: 'b', keys }))
    const batch = await withConcurrentWriter(database, () => credential.reencrypt({ fromKeyId: 'a' }))
    expect(batch).toMatchObject({ processed: 2, remaining: 0 })
    const { versions } = data(await credential.list({ id })).items[0]
    expect(versions).toHaveLength(2)
    expect(versions.every(version => version.keyId === 'b')).toBe(true)
    expect(versions.find(version => version.version === 1)?.revokedAt).toEqual(expect.any(Number))
    expect(data(await reldb.sql.query('SELECT id FROM other_writes'))).toHaveLength(3)
  }
  finally {
    await credential.close()
    await reldb.close()
    await rm(directory, { recursive: true, force: true })
  }
})

for (const [name, env] of [
  ['sqlite', sqliteMemoryEnv],
  ['postgres', postgresEnv],
  ['mysql', mysqlEnv],
] as const) {
  describe(name, () => {
    let release: (() => Promise<void>) | undefined
    const keys = {
      a: randomBytes(32).toString('base64'),
      b: randomBytes(32).toString('base64'),
    }
    const scope = {
      id: 'reports',
      service: 'postgresql',
      target: 'db.example.org:5432/reports',
      purpose: 'read',
    }
    const password = randomBytes(24).toString('hex')
    const value = { type: 'password' as const, username: 'reports-reader', password }
    const read = () => credential.use(scope, async secret => core.ok(secret))
    beforeAll(async () => {
      const db = await env()
      release = db.release
      data(await reldb.init(db.config))
      data(await credential.init({ activeKeyId: 'a', keys }))
    }, 150000)
    afterAll(async () => {
      await credential.close()
      await reldb.close()
      await release?.()
    })
    it('各类凭证限定消费范围，元数据和错误响应均不携带凭证值', async () => {
      const secret = randomBytes(32).toString('base64')
      const values = [
        { type: 'usernameToken', username: 'service', token: secret },
        { type: 'token', token: secret },
        { type: 'clientSecret', clientId: 'client', clientSecret: secret },
        { type: 'key', key: secret },
        {
          type: 'keyPair',
          privateKey: secret,
          publicKey: 'fixture-public',
          passphrase: 'fixture-passphrase',
        },
      ] as const
      for (const value of values) {
        const service = {
          ...scope,
          service: 'gitlab',
          id: value.type.toLowerCase(),
          target: 'https://git.example.org',
        }
        data(await credential.create({ ...service, name: 'Git', value }))
        data(await credential.authorize(service.id, true))
        const consume = vi.fn(async () => core.ok(true))
        for (const mismatch of [
          { purpose: 'write' },
          { service: 'other' },
          { target: 'other' },
        ]) {
          expect((await credential.use({
            ...service,
            ...mismatch,
          }, consume)).success).toBe(false)
        }
        expect(consume).not.toHaveBeenCalled()
        data(await credential.use(service, consume))
        expect(consume).toHaveBeenCalledWith(value, 1)
        data(await credential.authorize(service.id, false))
        expect((await credential.use(service, consume)).success).toBe(false)
        expect(consume).toHaveBeenCalledTimes(1)
      }
      const rows = data(await reldb.sql.query('SELECT * FROM hai_credential_versions'))
      expect(JSON.stringify(rows)).not.toContain(secret)
      expect(JSON.stringify(data(await credential.list()))).not.toContain(secret)
    })
    it('通过服务端配置换钥后能读旧值，轮换只用新编号，列表只含版本元数据', async () => {
      const entry = { ...scope, id: 'key-rotation' }
      const value = {
        type: 'usernameToken' as const,
        username: '报表服务',
        token: randomBytes(24).toString('hex'),
      }
      data(await credential.create({ ...entry, name: 'Daily reports', value }))
      data(await credential.authorize(entry.id, true))
      await credential.close()
      try {
        // 复用示例应用的 YAML 初值和私有环境覆盖方式，只在当前测试内生成密钥。
        const config = data(core.config.resolve({
          name: 'credential',
          value: { activeKeyId: 'v1', keys: {} },
          environment: {
            HAI_CREDENTIAL_ACTIVEKEYID: 'b',
            HAI_CREDENTIAL_KEYS: JSON.stringify(keys),
          },
          schema: CredentialConfigSchema,
        }))
        data(await credential.init(config))
        const consume = vi.fn(async () => core.ok(true))
        data(await credential.use(entry, consume))
        expect(consume).toHaveBeenCalledWith(value, 1)
        data(await credential.rotate({ id: entry.id, value }))
        data(await credential.use(entry, consume))
        expect(consume).toHaveBeenLastCalledWith(value, 2)

        const rows = data(await reldb.sql.query<{ key_id: string, payload: string }>(
          'SELECT key_id, payload FROM hai_credential_versions WHERE credential_id=? ORDER BY version',
          [entry.id],
        ))
        expect(rows.map(row => row.key_id)).toEqual(['a', 'b'])
        // 解开存储层的 Base64 后仍为二进制密文，长度包含 12 字节 IV 和 16 字节认证标签。
        for (const row of rows) {
          const bytes = Buffer.from(row.payload, 'base64')
          expect(bytes.length).toBe(12 + 16 + Buffer.byteLength(JSON.stringify(value)))
          expect(bytes.includes(value.username)).toBe(false)
          expect(bytes.includes(value.token)).toBe(false)
        }
        const [metadata] = data(await credential.list({ id: entry.id })).items
        expect(metadata.versions.map(version => version.keyId)).toEqual(['b', 'a'])
        for (const version of metadata.versions)
          expect(version).not.toHaveProperty('payload')
      }
      finally {
        await credential.close()
        data(await credential.init({ activeKeyId: 'a', keys }))
      }
    })

    describe('重加密', () => {
      let fromKeyId: string
      const targetKeys = { b: keys.b }
      async function restart(activeKeyId = 'b', ring: Record<string, string> = { ...targetKeys, [fromKeyId]: keys.a }) {
        await credential.close()
        data(await credential.init({ activeKeyId, keys: ring }))
      }

      beforeEach(async () => {
        // 每个用例使用独立来源编号。即使上一个用例中途失败，批次也不会选中它留下的版本。
        fromKeyId = randomBytes(8).toString('hex')
        await restart(fromKeyId)
      })
      afterEach(() => restart('a', keys))

      const snapshot = async () => data(await reldb.sql.query<{ payload: string, key_id: string }>(
        'SELECT * FROM hai_credential_versions ORDER BY credential_id, version',
      ))

      it('全库按编号统计去重凭证和全部版本，包括缺失、未引用和当前写入的密钥', async () => {
        const id = 'usage'
        const unused = 'unused'
        data(await credential.create({ ...scope, id, name: 'Usage', value }))
        data(await credential.rotate({ id, value, validFrom: Date.now() + 60_000 }))
        data(await credential.revoke(id, 1))
        data(await credential.create({
          ...scope,
          id: 'usage-off',
          name: 'Off',
          value,
        }))
        data(await credential.setEnabled('usage-off', false))
        const before = await snapshot()
        await restart('b', { ...targetKeys, [unused]: keys.a })
        const usage = data(await credential.keyUsage())
        expect(usage[0]).toMatchObject({ keyId: 'b', active: true, configured: true })
        expect(usage.filter(item => item.active)).toHaveLength(1)
        expect(usage.find(item => item.keyId === unused)).toEqual({
          keyId: unused,
          active: false,
          configured: true,
          credentialCount: 0,
          versionCount: 0,
        })
        expect(usage.find(item => item.keyId === fromKeyId)).toEqual({
          keyId: fromKeyId,
          active: false,
          configured: false,
          credentialCount: 2,
          versionCount: 3,
        })
        expect(JSON.stringify(usage)).not.toContain(keys.a)
        expect(JSON.stringify(usage)).not.toContain(password)
        expect(await snapshot()).toEqual(before)
        await restart()
        data(await credential.reencrypt({ fromKeyId, batchSize: 1 }))
        const after = data(await credential.keyUsage())
        expect(after.find(item => item.keyId === fromKeyId)).toEqual({
          keyId: fromKeyId,
          active: false,
          configured: true,
          credentialCount: 2,
          versionCount: 2,
        })
        expect(after[0].versionCount).toBe(usage[0].versionCount + 1)
        expect(after[0].credentialCount).toBe(usage[0].credentialCount + 1)
      })

      it('预览只统计引用，校验参数和旧密钥，失败时不返回凭证内容', async () => {
        const id = 'preview'
        data(await credential.create({ ...scope, id, name: 'Reports', value }))
        const before = await snapshot()
        expect(await credential.reencrypt({ fromKeyId })).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.INVALID_INPUT.code },
        })
        await restart('b', targetKeys)
        for (const batchSize of [0, -1, 1.5, 501]) {
          expect(await credential.reencrypt({ fromKeyId, batchSize })).toMatchObject({
            success: false,
            error: { code: HaiCredentialError.INVALID_INPUT.code },
          })
        }
        expect(await credential.reencrypt({ fromKeyId: 'invalid id' })).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.INVALID_INPUT.code },
        })
        // 即使误删密钥，预览仍应能发现残留引用。
        expect(data(await credential.reencrypt({ fromKeyId, dryRun: true, batchSize: 500 }))).toEqual({
          fromKeyId,
          toKeyId: 'b',
          processed: 0,
          remaining: 1,
        })
        for (const ring of [
          targetKeys,
          {
            ...targetKeys,
            [fromKeyId]: randomBytes(32).toString('base64'),
          },
        ]) {
          await restart('b', ring)
          const result = await credential.reencrypt({ fromKeyId })
          expect(result).toMatchObject({
            success: false,
            error: { code: HaiCredentialError.UNAVAILABLE.code },
          })
          expect(JSON.stringify(result)).not.toContain(password)
          expect(JSON.stringify(result)).not.toContain(keys.b)
        }
        expect(await snapshot()).toEqual(before)
      })

      it('按版本分批，删除旧密钥重启后可用，保留授权、时效、吊销和创建信息', async () => {
        const account = { ...scope, id: 'history' }
        const { id } = account
        const future = {
          ...value,
          password: randomBytes(32).toString('base64'),
        }
        const other = { ...scope, id: 'inactive' }
        const token = {
          type: 'token' as const,
          token: randomBytes(24).toString('hex'),
        }
        const now = Date.now()
        const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
        try {
          await core.context.run({ userId: 'owner' }, async () => {
            data(await credential.create({
              ...account,
              name: 'Reports',
              value,
              expiresAt: now + 1000,
            }))
            data(await credential.authorize(id, true))
            data(await credential.rotate({ id, value }))
            data(await credential.rotate({ id, value: future, validFrom: now + 5000 }))
            data(await credential.rotate({ id, value, validFrom: now + 7000 }))
            data(await credential.revoke(id, 4))
            data(await credential.create({ ...other, name: 'Inactive', value: token }))
            data(await credential.setEnabled(other.id, false))
          })
          const metadata = async () => data(await credential.list({ id })).items[0]
          const original = await metadata()
          clock.mockReturnValue(now + 2000)
          await restart()
          const migrate = (batchSize?: number) => core.context.run({ userId: 'operator' }, () =>
            credential.reencrypt({ fromKeyId, batchSize }))
          expect(data(await migrate(2))).toEqual({
            fromKeyId,
            toKeyId: 'b',
            processed: 2,
            remaining: 3,
          })
          expect((await metadata()).versions.map(v => v.keyId)).toEqual([fromKeyId, fromKeyId, 'b', 'b'])
          expect(data(await migrate())).toEqual({
            fromKeyId,
            toKeyId: 'b',
            processed: 3,
            remaining: 0,
          })
          const updated = { updatedAt: now + 2000, updatedBy: 'operator' }
          expect(await metadata()).toEqual({
            ...original,
            ...updated,
            versions: original.versions.map(v => ({
              ...v,
              ...updated,
              keyId: 'b',
            })),
          })
          expect(data(await credential.list({ id: other.id })).items[0]).toMatchObject({
            ...updated,
            enabled: false,
            authorized: false,
          })
          const after = await snapshot()
          expect(after.some(row => row.key_id === fromKeyId)).toBe(false)
          expect(data(await migrate())).toMatchObject({ processed: 0, remaining: 0 })
          expect(await snapshot()).toEqual(after)
          await restart('b', targetKeys)
          expect(data(await credential.reencrypt({ fromKeyId, dryRun: true })).remaining).toBe(0)
          const consume = vi.fn(async () => core.ok(true))
          expect((await credential.use(other, consume)).success).toBe(false)
          data(await credential.setEnabled(other.id, true))
          expect((await credential.use(other, consume)).success).toBe(false)
          data(await credential.authorize(other.id, true))
          data(await credential.use(other, consume))
          expect(consume).toHaveBeenCalledWith(token, 1)
          data(await credential.use(account, consume))
          expect(consume).toHaveBeenLastCalledWith(value, 2)
          clock.mockReturnValue(now + 5000)
          data(await credential.use(account, consume))
          expect(consume).toHaveBeenLastCalledWith(future, 3)
          clock.mockReturnValue(now + 7000)
          expect((await credential.use(account, consume)).success).toBe(false)
          expect(consume).toHaveBeenCalledTimes(3)
        }
        finally { clock.mockRestore() }
      })

      it('同批含无法认证的版本时回滚，修复后可以重试', async () => {
        const id = 'bad-tag'
        data(await credential.create({ ...scope, id, name: 'Tag', value }))
        // 让第一个事务跨多条 SQL，在该批最后一行失败，确认前面写入的密文不会提前提交。
        for (let version = 2; version <= 101; version++)
          data(await credential.rotate({ id, value }))
        await restart()
        const change = 'UPDATE hai_credential_versions SET expires_at=? WHERE credential_id=? AND version=100'
        data(await reldb.sql.execute(change, [Date.now() + 60000, id]))
        const before = await snapshot()
        expect(await credential.reencrypt({ fromKeyId })).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.UNAVAILABLE.code },
        })
        expect(await snapshot()).toEqual(before)
        data(await reldb.sql.execute(change, [null, id]))
        expect(data(await credential.reencrypt({ fromKeyId }))).toMatchObject({ processed: 100, remaining: 1 })
        expect(data(await credential.reencrypt({ fromKeyId }))).toMatchObject({ processed: 1, remaining: 0 })
      })

      it('写入主记录失败时撤销整批版本更新，已提交的前一批不受影响', async () => {
        for (const id of ['commit-1', 'commit-2', 'commit-3'])
          data(await credential.create({ ...scope, id, name: id, value }))
        await restart()
        expect(data(await credential.reencrypt({ fromKeyId, batchSize: 1 }))).toMatchObject({ processed: 1, remaining: 2 })
        const before = await snapshot()
        const records = async () => data(await credential.list({ keyword: 'commit-' }))
        const previous = await records()
        // 仅阻止主表最后一次审计写入，确保真实数据库已执行的版本更新也会回滚。
        const block = name === 'sqlite'
          ? `CREATE TRIGGER reject_reencrypt BEFORE UPDATE ON hai_credentials
             WHEN NEW.updated_by='blocked' BEGIN SELECT RAISE(ABORT, 'blocked'); END`
          : `ALTER TABLE hai_credentials ADD CONSTRAINT reject_reencrypt CHECK (updated_by <> 'blocked')`
        const unblock = {
          sqlite: 'DROP TRIGGER reject_reencrypt',
          postgres: 'ALTER TABLE hai_credentials DROP CONSTRAINT reject_reencrypt',
          mysql: 'ALTER TABLE hai_credentials DROP CHECK reject_reencrypt',
        }
        data(await reldb.ddl.raw(block))
        try {
          const result = await core.context.run({ userId: 'blocked' }, () => credential.reencrypt({ fromKeyId }))
          expect(result).toMatchObject({
            success: false,
            error: { code: HaiCredentialError.OPERATION_FAILED.code },
          })
          expect(JSON.stringify(result)).not.toContain(password)
          expect(await snapshot()).toEqual(before)
          expect(await records()).toEqual(previous)
        }
        finally { data(await reldb.ddl.raw(unblock[name])) }
        expect(data(await credential.reencrypt({ fromKeyId }))).toMatchObject({ processed: 2, remaining: 0 })
      })

      it('并发确认同一预览只提交一次，拒绝已变化的目标及数量，恢复后所有凭证都可读', async () => {
        const entries = Array.from({ length: 7 }, (_, i) => ({ ...scope, id: `guard-${i}` }))
        for (const entry of entries) {
          data(await credential.create({ ...entry, name: 'Reports', value }))
          data(await credential.authorize(entry.id, true))
        }
        await restart()
        const expected = { toKeyId: 'b', remaining: entries.length }
        const input = { fromKeyId, batchSize: 3, expected }
        const stale = {
          success: false,
          error: { code: HaiCredentialError.CONFLICT.code },
        }
        expect(await credential.reencrypt({
          ...input,
          expected: { ...expected, toKeyId: 'c' },
        })).toMatchObject(stale)
        const check = { fromKeyId, dryRun: true, expected }
        expect(data(await credential.reencrypt(check))).toMatchObject({ processed: 0, remaining: entries.length })
        const results = await Promise.all(Array.from({ length: 4 }, () => credential.reencrypt(input)))
        expect(results.filter(result => result.success)).toHaveLength(1)
        for (const result of results) {
          if (!result.success)
            expect(result).toMatchObject(stale)
        }
        const before = await snapshot()
        expect(await credential.reencrypt(check)).toMatchObject(stale)
        expect(await credential.reencrypt(input)).toMatchObject(stale)
        expect(await snapshot()).toEqual(before)
        for (const remaining of [4, 1]) {
          const result = data(await credential.reencrypt({
            ...input,
            expected: { ...expected, remaining },
          }))
          expect(result.remaining).toBe(Math.max(0, remaining - input.batchSize))
        }
        expect(await credential.reencrypt(input)).toMatchObject(stale)
        await restart('b', targetKeys)
        const verified = await credential.reencrypt({
          fromKeyId,
          dryRun: true,
          expected: { toKeyId: 'b', remaining: 0 },
        })
        expect(data(verified)).toMatchObject({ processed: 0, remaining: 0 })
        for (const entry of entries)
          expect(data(await credential.use(entry, async v => core.ok(v.type === 'password' && v.password === password)))).toBe(true)
        expect(data(await credential.keyUsage()).find(item => item.keyId === fromKeyId)).toBeUndefined()
      })

      it('多任务并发换钥、轮换、读取和吊销时不重复处理或覆盖状态', async () => {
        const entry = { ...scope, id: 'concurrent' }
        const { id } = entry
        data(await credential.create({ ...entry, name: 'Reports', value }))
        data(await credential.authorize(id, true))
        for (let i = 0; i < 7; i++)
          data(await credential.rotate({ id, value }))
        await restart()
        const [batches, rotated, revoked, used] = await Promise.all([
          Promise.all(Array.from({ length: 6 }, () => credential.reencrypt({ fromKeyId }))),
          credential.rotate({ id, value }),
          credential.revoke(id, 2),
          credential.use(entry, async secret => core.ok(secret.type === 'password' && secret.password === password)),
        ])
        data(rotated)
        data(revoked)
        expect(data(used)).toBe(true)
        expect(batches.reduce((total, batch) => total + data(batch).processed, 0)).toBe(8)
        expect(data(await credential.reencrypt({ fromKeyId, dryRun: true })).remaining).toBe(0)
        await restart('b', targetKeys)
        const { versions } = data(await credential.list({ id })).items[0]
        expect(versions).toHaveLength(9)
        expect(versions.every(v => v.keyId === 'b')).toBe(true)
        expect(versions.find(v => v.version === 2)?.revokedAt).toEqual(expect.any(Number))
        expect(data(await credential.use(entry, async (_, version) => core.ok(version)))).toBe(9)
      })
    })

    it('操作者来自服务端上下文，轮换和吊销同步更新主记录，失败不改审计字段', async () => {
      const id = 'audited'
      const readMetadata = async () => data(await credential.list({ id })).items[0]
      data(await core.context.run({ userId: 'owner' }, () =>
        credential.create({
          ...scope,
          id,
          name: 'Daily reports',
          value,
        })))
      const created = await readMetadata()
      expect(created).toMatchObject({
        createdAt: expect.any(Number),
        updatedAt: created.createdAt,
        createdBy: 'owner',
        updatedBy: 'owner',
        versions: [
          {
            createdBy: 'owner',
            updatedBy: 'owner',
            createdAt: created.createdAt,
            updatedAt: created.createdAt,
          },
        ],
      })
      data(await core.context.run({ userId: 'approver' }, () => credential.authorize(id, true)))
      expect(await readMetadata()).toMatchObject({ createdBy: 'owner', updatedBy: 'approver', authorized: true })
      data(await credential.setEnabled(id, false))
      expect(await readMetadata()).toMatchObject({ updatedBy: null, enabled: false })

      // 两个独立任务并发轮换同一条记录，最后一次提交的操作人要和最新版本一致。
      for (const result of await Promise.all(['task-a', 'task-b'].map(userId =>
        core.context.run({ userId }, () => credential.rotate({ id, value }))))) {
        data(result)
      }
      const rotated = await readMetadata()
      expect(rotated.versions.map(v => v.createdBy).sort()).toEqual(['owner', 'task-a', 'task-b'])
      expect(rotated.updatedBy).toBe(rotated.versions[0].createdBy)
      expect(rotated.updatedAt).toBe(rotated.versions[0].createdAt)
      data(await core.context.run({ userId: 'operator' }, () => credential.revoke(id, 2)))
      const revoked = await readMetadata()
      expect(revoked).toMatchObject({ createdAt: created.createdAt, createdBy: 'owner', updatedBy: 'operator' })
      expect(revoked.versions[1]).toEqual({
        ...rotated.versions[1],
        updatedBy: 'operator',
        updatedAt: revoked.updatedAt,
        revokedAt: revoked.updatedAt,
      })
      expect(await credential.revoke(id, 2)).toMatchObject({
        success: false,
        error: { code: HaiCredentialError.UNAVAILABLE.code },
      })
      expect(await readMetadata()).toEqual(revoked)
    })

    it('按凭证分页，先组合过滤，再返回当页完整版本和去重总数', async () => {
      const query = { service: 'gitlab', purpose: 'sync', type: 'token' } as const
      const target = 'https://git.example.org/Team'
      const token = randomBytes(24).toString('hex')
      const secret = { type: 'token', token } as const
      // 倒序创建以验证稳定排序。第 21 条保留两个版本，不能被版本行数挤到下一页。
      for (let index = 23; index > 0; index--) {
        const suffix = String(index).padStart(2, '0')
        const id = `sync-${suffix}`
        data(await credential.create({
          id,
          name: index === 21
            ? 'Group!%_A'
            : `Group ${suffix}`,
          service: query.service,
          purpose: query.purpose,
          target,
          value: secret,
        }))
      }
      data(await credential.rotate({ id: 'sync-21', value: secret }))
      data(await credential.authorize('sync-21', true))
      data(await credential.setEnabled('sync-22', false))
      const first = data(await credential.list(query))
      expect(first).toMatchObject({ page: 1, pageSize: 20, total: 23 })
      expect(first.items).toHaveLength(20)
      expect(first.items[0].id).toBe('sync-01')
      const last = data(await credential.list({ ...query, page: 2, keyword: 'GROUP' }))
      expect(last.total).toBe(23)
      expect(last.items.map(item => item.id)).toEqual(['sync-21', 'sync-22', 'sync-23'])
      expect(last.items[0].versions.map(item => item.version)).toEqual([2, 1])
      expect(JSON.stringify(last)).not.toContain(token)
      expect(JSON.stringify(last)).not.toContain('payload')
      expect(data(await credential.list({ ...query, page: 3 }))).toEqual({
        page: 3,
        pageSize: 20,
        total: 23,
        items: [],
      })
      const match = data(await credential.list({
        ...query,
        enabled: false,
        authorized: false,
        target,
        pageSize: 1,
      }))
      expect(match).toMatchObject({
        total: 1,
        items: [
          { id: 'sync-22' },
        ],
      })
      expect(data(await credential.list({
        ...query,
        target: target.toLowerCase(),
      })).total).toBe(0)
      expect(data(await credential.list({
        ...query,
        keyword: '!%_',
        keywordIds: ['sync-22', 'sync-21'],
      })).total).toBe(2)
      expect(data(await credential.list({ ...query, keyword: '_', authorized: true })).total).toBe(1)
      expect(data(await credential.list({ ...query, keyword: '%' })).total).toBe(1)
      expect(data(await credential.list({ ...query, keyword: token })).total).toBe(0)
      expect(data(await credential.list({ ...query, id: 'sync-21', type: 'password' })).total).toBe(0)
      for (const input of [
        { page: 0 },
        { pageSize: 101 },
        { pageSize: 1.5 },
        { page: Number.MAX_SAFE_INTEGER },
      ]) {
        const bad = await credential.list(input)
        expect(bad).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.INVALID_INPUT.code },
        })
      }
    })
    it('按已生效的最高版本筛选，区分启停、授权、待生效、过期和吊销', async () => {
      const id = 'schedule'
      const now = Date.now()
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
      try {
        data(await credential.create({
          ...scope,
          id,
          name: 'Schedule',
          value,
          validFrom: now + 1,
        }))
        expect(data(await credential.list({ id, status: 'pending' })).total).toBe(1)
        data(await credential.rotate({
          id,
          value,
          validFrom: now + 2,
          expiresAt: now + 3,
        }))
        clock.mockReturnValue(now + 1)
        expect(data(await credential.list({ id, status: 'active', authorized: false })).total).toBe(1)
        clock.mockReturnValue(now + 3)
        expect(data(await credential.list({ id, status: 'active' })).total).toBe(0)
        expect(data(await credential.list({ id, status: 'expired' })).total).toBe(1)
        data(await credential.revoke(id, 2))
        expect(data(await credential.list({ id, status: 'revoked' })).total).toBe(1)
        expect(data(await credential.list({ id, status: 'expired' })).total).toBe(0)
      }
      finally { clock.mockRestore() }
    })
    it('同一凭证并发轮换保留全部版本，独立读取不会混入其它凭证', async () => {
      const id = 'parallel'
      data(await credential.create({
        ...scope,
        id,
        name: 'Parallel',
        value,
      }))
      const changes = await Promise.all(Array.from({ length: 8 }, () =>
        credential.rotate({
          id,
          value: {
            ...value,
            password: randomBytes(24).toString('hex'),
          },
        })))
      for (const result of changes)
        data(result)
      const results = await Promise.all(Array.from({ length: 16 }, () => credential.list({ id, status: 'active' })))
      for (const result of results) {
        const page = data(result)
        expect(page.total).toBe(1)
        expect(page.items[0].versions.map(v => v.version)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1])
      }
    })
    it('关闭期间等待消费结束且拒绝重启，关闭完毕可重新加载密钥环', async () => {
      const item = { ...scope, id: 'shutdown' }
      data(await credential.create({ ...item, name: 'Shutdown', value }))
      data(await credential.authorize(item.id, true))
      const entered = Promise.withResolvers<void>()
      const leave = Promise.withResolvers<void>()
      const running = credential.use(item, async () => {
        entered.resolve()
        await leave.promise
        return core.ok(true)
      })
      await entered.promise
      const closing = credential.close()
      try {
        expect(credential.isInitialized).toBe(false)
        expect(await credential.init({ activeKeyId: 'a', keys })).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.CONFLICT.code },
        })
        expect(await credential.list()).toMatchObject({
          success: false,
          error: { code: HaiCredentialError.NOT_INITIALIZED.code },
        })
      }
      finally {
        leave.resolve()
        await closing
        data(await credential.init({ activeKeyId: 'a', keys }))
      }
      expect(data(await running)).toBe(true)
    })
    it('密文、用途隔离、换钥、定时轮换、过期和吊销', async () => {
      data(await credential.create({ ...scope, name: 'Reports', value }))
      expect((await read()).success).toBe(false)
      data(await credential.authorize(scope.id, true))
      expect(data(await read())).toEqual(value)
      expect(JSON.stringify(data(await reldb.sql.query('SELECT * FROM hai_credential_versions')))).not.toContain(password)
      expect(JSON.stringify(data(await credential.list()))).not.toContain(value.username)
      expect((await credential.use({ ...scope, target: 'other' }, async () => core.ok(true))).success).toBe(false)
      await credential.close()
      data(await credential.init({
        activeKeyId: 'b',
        keys: { b: keys.b },
      }))
      expect((await read()).success).toBe(false)
      await credential.close()
      data(await credential.init({ activeKeyId: 'b', keys }))
      expect(data(await read())).toEqual(value)
      const now = Date.now()
      const next = {
        ...value,
        password: randomBytes(24).toString('hex'),
      }
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
      try {
        data(await credential.rotate({
          id: scope.id,
          value: next,
          validFrom: now + 1000,
          expiresAt: now + 2000,
        }))
        expect(data(await read())).toEqual(value)
        clock.mockReturnValue(now + 1000)
        expect(data(await read())).toEqual(next)
        data(await credential.setEnabled(scope.id, false))
        expect((await read()).success).toBe(false)
        data(await credential.setEnabled(scope.id, true))
        clock.mockReturnValue(now + 2000)
        expect((await read()).success).toBe(false)
        data(await credential.rotate({ id: scope.id, value }))
        data(await credential.revoke(scope.id, 3))
        expect((await read()).success).toBe(false)
      }
      finally { clock.mockRestore() }
    })
  })
}
