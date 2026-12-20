import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import * as cacheModule from '@h-ai/cache'
import { core, HaiCommonError, HaiConfigError } from '@h-ai/core'
import * as iamModule from '@h-ai/iam'
import * as reachModule from '@h-ai/reach'
import * as database from '@h-ai/reldb'
import { scheduler } from '@h-ai/scheduler'
import { afterEach, expect, it, vi } from 'vitest'
import { skillExample } from './skill-example.js'
import { execute, isolateConfig } from './skill-runtime.js'

const { reldb } = database

afterEach(async () => {
  try {
    vi.restoreAllMocks()
    for (const module of [iamModule.iam, scheduler]) {
      if (module.isInitialized)
        await module.close()
    }
    if (reachModule.reach.isInitialized)
      await reachModule.reach.close()
    if (cacheModule.cache.isInitialized)
      expect((await cacheModule.cache.close()).success).toBe(true)
    if (reldb.isInitialized)
      expect((await reldb.close()).success).toBe(true)
  }
  finally {
    core.config.clear()
    vi.unstubAllEnvs()
  }
})

async function prepareArticleService() {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  const schema = await execute(`${skillExample('app-create', 'const BUSINESS_SCHEMA')}\nreturn BUSINESS_SCHEMA`)
  expect(typeof schema).toBe('string')
  for (const sql of String(schema).split(';').filter(statement => statement.trim()))
    expect((await reldb.sql.execute(sql)).success).toBe(true)

  return [
    skillExample('app-create', 'interface CreateArticleInput'),
    skillExample('app-create', 'function createArticle('),
  ].join('\n')
}

it('文章示例写入完整数据并按同一模型读取数据库默认值', async () => {
  const service = await prepareArticleService()
  // 第一条保留数据库默认值，第二条让两个时间有可观测的差异。
  expect((await reldb.sql.execute(`CREATE TRIGGER article_clock AFTER INSERT ON articles WHEN NEW.content IS NULL
    BEGIN UPDATE articles SET updated_at = datetime(NEW.created_at, '+1 day') WHERE id = NEW.id; END`)).success).toBe(true)
  for (const [index, content] of ['Text', undefined].entries()) {
    const input = { title: 'Test', authorId: 'alice', content }
    const created = await execute(`${service}\nreturn createArticle(input)`, { input })
    expect(created).toMatchObject({ success: true })
    if (!created || typeof created !== 'object' || !('data' in created))
      throw new Error('Missing article')
    const row = await reldb.sql.get<{ created_at: string, updated_at: string }>('SELECT created_at, updated_at FROM articles WHERE author_id = ? AND content IS ?', [input.authorId, content ?? null])
    if (!row.success || !row.data)
      throw new Error('Missing raw timestamps')
    const utc = (time: string) => Date.parse(`${time.replace(' ', 'T')}Z`)
    expect(utc(row.data.updated_at) - utc(row.data.created_at)).toBe(index * 86_400_000)
    expect(created.data).toEqual({
      ...input,
      id: expect.any(String),
      content: content ?? null,
      status: 'draft',
      createdAt: row.data.created_at,
      updatedAt: row.data.updated_at,
    })
    const page = await execute(`${service}\nreturn listArticles({ page: 1, pageSize: 10 })`)
    expect(page).toMatchObject({
      success: true,
      data: {
        total: index + 1,
        items: expect.arrayContaining([created.data]),
      },
    })
  }
  expect(await reldb.sql.get('SELECT COUNT(*) AS total FROM articles')).toEqual({
    success: true,
    data: { total: 2 },
  })
})

it('异常数据库行返回失败结果，创建回读失败会回滚，分页不会抛出解析异常', async () => {
  const service = await prepareArticleService()
  // SQLite 非 STRICT 表允许在 TEXT 列写入 BLOB。模拟旧数据和写入时的字段转换。
  const trigger = await reldb.sql.execute(`CREATE TRIGGER legacy_content AFTER INSERT ON articles
    BEGIN UPDATE articles SET content = X'00' WHERE id = NEW.id; END`)
  expect(trigger.success).toBe(true)
  const invalid = {
    success: false,
    error: { code: HaiCommonError.INTERNAL_ERROR.code },
  }
  const input = { title: 'Old', authorId: 'alice' }
  expect(await execute(`${service}\nreturn createArticle(input)`, { input })).toMatchObject(invalid)
  expect(await reldb.sql.get('SELECT COUNT(*) AS total FROM articles')).toEqual({
    success: true,
    data: { total: 0 },
  })

  const inserted = await reldb.sql.execute('INSERT INTO articles (id, title, author_id) VALUES (?, ?, ?)', ['old', input.title, input.authorId])
  expect(inserted.success).toBe(true)
  expect(await execute(`${service}\nreturn listArticles({ page: 1, pageSize: 10 })`)).toMatchObject(invalid)
})

it('按邮箱查询使用与主键查询一致的字段和日期映射，未命中返回 null', async () => {
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
  const code = skillExample('reldb', 'class UserRepository')
  const email = 'alice@example.test'
  const results = await execute(`${code}
    const users = new UserRepository(db)
    const missing = await users.findByEmail(email)
    const created = await users.create({ name: 'Alice', email })
    const byId = await users.findById(1)
    const byEmail = await users.findByEmail(email)
    expect(byEmail).toEqual(byId)
    let queriedInTransaction = false
    const inTransaction = await db.tx.wrapResult(tx => users.findByEmail(email, {
      ...tx,
      query(...args) {
        queriedInTransaction = true
        return tx.query(...args)
      },
    }))
    expect(inTransaction).toEqual(byId)
    expect(queriedInTransaction).toBe(true)
    return { missing, created, byId, byEmail }
  `, { db: reldb, email, expect })
  const user = {
    id: 1,
    name: 'Alice',
    email,
    createdAt: expect.any(Date),
    updatedAt: expect.any(Date),
  }
  expect(results).toMatchObject({
    missing: { success: true, data: null },
    created: { success: true },
    byId: { success: true, data: user },
    byEmail: { success: true, data: user },
  })
  const failed = core.err(HaiCommonError.INIT_FAILED, 'Schema unavailable')
  const db = {
    config: reldb.config,
    crud: reldb.crud,
    ddl: {
      createTable: async () => failed,
    },
  }
  expect(await execute(`${code}\nreturn new UserRepository(db).findByEmail(email)`, { db, email })).toEqual(failed)
})

it.each([false, true])('缺少 Reach 配置时释放已启动的数据库和缓存，补齐配置可再次启动并关闭，模拟外部覆盖 %s', async (overrideEnv) => {
  const configDir = await mkdtemp(path.join(tmpdir(), 'hai-skill-reach-'))
  try {
    const outside = path.join(configDir, 'outside.sqlite')
    const db = new DatabaseSync(outside)
    try {
      db.exec('CREATE TABLE sentinel(value TEXT); INSERT INTO sentinel VALUES (\'original\')')
    }
    finally {
      db.close()
    }
    const before = await readFile(outside)
    if (overrideEnv) {
      vi.stubEnv('HAI_DB_DATABASE', outside)
      vi.stubEnv('HAI_CACHE_TYPE', 'external')
    }
    isolateConfig()
    await writeFile(path.join(configDir, '_db.yml'), 'type: sqlite\ndatabase: ":memory:"\n')
    await writeFile(path.join(configDir, '_cache.yml'), 'type: memory\n')
    function loadConfig() {
      core.init({ configDir })
      expect(core.config.getOrThrow('db')).toMatchObject({ type: 'sqlite', database: ':memory:' })
      expect(core.config.getOrThrow('cache')).toMatchObject({ type: 'memory' })
    }
    loadConfig()
    const cache = cacheModule.cache
    const run = () => execute(skillExample('reach', 'reach.init('), {}, {
      '@h-ai/cache': cacheModule,
      '@h-ai/reach': reachModule,
    })
    await expect(run()).rejects.toMatchObject({
      cause: {
        code: HaiCommonError.INIT_FAILED.code,
        ext: { module: 'reach', phase: 'start', code: HaiConfigError.CONFIG_NOT_LOADED.code },
      },
    })
    expect(cache.isInitialized).toBe(false)
    expect(reldb.isInitialized).toBe(false)
    await writeFile(path.join(configDir, '_reach.yml'), 'providers:\n  - name: dev\n    type: console\n')
    loadConfig()
    await run()
    expect(await readFile(outside)).toEqual(before)
    expect(reachModule.reach.isInitialized).toBe(false)
    expect(cache.isInitialized).toBe(false)
    expect(reldb.isInitialized).toBe(false)
  }
  finally {
    await rm(configDir, { recursive: true, force: true })
  }
})

it.each(['iam', 'scheduler'])('%s 启动失败时依次关闭当前模块和它拥有的依赖', async (name) => {
  isolateConfig()
  const configDir = await mkdtemp(path.join(tmpdir(), 'hai-skill-runtime-'))
  const { iam } = iamModule
  const { cache } = cacheModule
  const closed: string[] = []
  const modules = name === 'iam'
    ? { iam, cache, reldb }
    : { scheduler, reldb }
  for (const [key, module] of Object.entries(modules)) {
    const close = module.close.bind(module)
    vi.spyOn(module, 'close').mockImplementation(() => {
      closed.push(key)
      return close()
    })
  }
  const init = reldb.init.bind(reldb)
  const run = () => execute(skillExample(name, `${name}.init(`), {}, {
    '@h-ai/core': {
      core: {
        ...core,
        init: () => core.init({
          configDir,
          configSchemas: { iam: iamModule.IamConfigSchema },
        }),
      },
    },
    '@h-ai/reldb': {
      reldb: {
        init: () => init({ type: 'sqlite', database: ':memory:' }),
        close: () => reldb.close(),
      },
    },
    '@h-ai/cache': cacheModule,
    '@h-ai/iam': iamModule,
    '@h-ai/scheduler': { scheduler },
  })
  try {
    const file = path.join(configDir, '_iam.yml')
    await writeFile(file, 'session:\n  maxAge: -1\n')
    if (name === 'scheduler')
      vi.spyOn(scheduler, 'init').mockResolvedValueOnce(core.err(HaiCommonError.INIT_FAILED, 'Start failed'))
    await expect(run()).rejects.toMatchObject({
      cause: {
        code: HaiCommonError.INIT_FAILED.code,
        ext: {
          module: name,
          phase: 'start',
          code: name === 'iam'
            ? HaiConfigError.CONFIG_VALIDATION_ERROR.code
            : HaiCommonError.INIT_FAILED.code,
        },
      },
    })
    const order = Object.keys(modules)
    expect(closed).toEqual(order)
    for (const module of Object.values(modules))
      expect(module.isInitialized).toBe(false)
    await writeFile(file, '{}\n')
    closed.length = 0
    await run()
    expect(closed).toEqual(order)
    for (const module of Object.values(modules))
      expect(module.isInitialized).toBe(false)
  }
  finally {
    await rm(configDir, { recursive: true, force: true })
  }
})

it('环境变量补充 Schema 声明过的可选键，未提供结构时只覆盖已有路径', async () => {
  const code = skillExample('app-create', 'core.config.resolve(')
  expect(await execute(`${code}\nreturn { withSchema, withoutSchema }`, {}, { '@h-ai/cache': cacheModule })).toEqual({
    withSchema: {
      success: true,
      data: { type: 'redis', connectTimeout: 1234 },
    },
    withoutSchema: {
      success: true,
      data: { type: 'redis' },
    },
  })
})
