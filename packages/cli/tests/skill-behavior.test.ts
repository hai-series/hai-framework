import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import * as cacheModule from '@h-ai/cache'
import { core, HaiCommonError, HaiConfigError } from '@h-ai/core'
import * as iamModule from '@h-ai/iam'
import * as reachModule from '@h-ai/reach'
import * as database from '@h-ai/reldb'
import { scheduler } from '@h-ai/scheduler'
import { ServConfigSchema } from '@h-ai/serv'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { skillExample } from './skill-example.js'
import { execute, fixtureEnv, isolateConfig } from './skill-runtime.js'

const { reldb } = database

beforeEach(isolateConfig)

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
  const initialized = await reldb.init({ type: 'sqlite', database: ':memory:' })
  expect(initialized.success, 'article in-memory database initialization').toBe(true)
  const schema = await execute(`${skillExample('app-create', 'const BUSINESS_SCHEMA')}\nreturn BUSINESS_SCHEMA`)
  expect(typeof schema).toBe('string')
  for (const sql of String(schema).split(';').filter(statement => statement.trim()))
    expect((await reldb.sql.execute(sql)).success).toBe(true)

  return [
    skillExample('app-create', 'interface CreateArticleInput'),
    skillExample('app-create', 'function createArticle('),
  ].join('\n')
}

it.each(['NODE_ENV', 'HAI_CORE_ENV'])('内存夹具隔离宿主生产标记 %s', async (key) => {
  vi.stubEnv(key, 'production')
  vi.stubEnv('HAI_E2E', undefined)
  vi.stubEnv('HAI_E2E_MOCK', undefined)
  expect(core.module.requiresSharedState(process.env)).toBe(true)
  isolateConfig()
  expect(core.module.requiresSharedState(process.env), 'fixture still requires shared state').toBe(false)
  expect((await reldb.init({ type: 'sqlite', database: ':memory:' })).success).toBe(true)
})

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

it('文章分页按请求的页码和页大小返回不重复的记录', async () => {
  const service = await prepareArticleService()
  const ids = ['a', 'b']
  for (const id of ids) {
    const inserted = await reldb.sql.execute('INSERT INTO articles (id, title, author_id) VALUES (?, ?, ?)', [id, id, 'alice'])
    expect(inserted.success).toBe(true)
  }
  const pages = await execute(`${service}
    const pages = []
    for (const page of [1, 2]) {
      const result = await listArticles({ page, pageSize: 1 })
      if (!result.success) throw new Error(result.error.message)
      const { items, total, pageSize } = result.data
      pages.push({ page: result.data.page, total, pageSize, ids: items.map(item => item.id) })
    }
    return pages
  `)
  expect(pages, 'pagination metadata or item count').toEqual([1, 2].map(page => ({
    page,
    total: 2,
    pageSize: 1,
    ids: [
      expect.any(String),
    ],
  })))
  // 查询没有指定排序，按集合比对两页的实际记录。
  expect(pages, 'pagination records must be distinct').toEqual(expect.arrayContaining(
    ids.map(id => expect.objectContaining({
      ids: [id],
    })),
  ))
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

it('转录示例只把临时和最终文本交给界面', async () => {
  const updateTranscript = vi.fn()
  const events = [
    { type: 'speech_started' },
    { type: 'transcript', text: '你', final: false },
    { type: 'transcript', text: '你好', final: true },
    { type: 'speech_stopped' },
  ]
  await execute(skillExample('ai', 'ai.audio.transcribeStream(', 'guide'), {
    ai: {
      audio: {
        transcribeStream: () => events,
      },
    },
    micChunks: [],
    updateTranscript,
  })
  expect(updateTranscript.mock.calls).toEqual([
    ['你', false],
    ['你好', true],
  ])
})

it.each([false, true])('使用 Serv 校验后的端口，配置无效时不启动监听，模拟外部覆盖 %s', async (overrideEnv) => {
  const configDir = await mkdtemp(path.join(tmpdir(), 'hai-skill-serv-'))
  const listen = vi.fn()
  const serv = {
    listen,
    createApp: vi.fn(),
    createIamProcedures: vi.fn(),
    createAiProcedures: vi.fn(),
    createStorageProcedures: vi.fn(),
  }
  try {
    if (overrideEnv) {
      vi.stubEnv('HAI_SERV_SERVER_PORT', '18080')
    }
    isolateConfig()
    for (const [port, override] of [
      [3000, '4321'],
      [3000, '4322'],
      [3210, undefined],
      [-1, undefined],
    ] as const) {
      vi.stubEnv('PORT', override)
      await writeFile(path.join(configDir, '_serv.yml'), `server:\n  port: ${port}\n`)
      core.init({
        configDir,
        configSchemas: { serv: ServConfigSchema },
      })
      const boot = execute(skillExample('serv', 'serv.listen(app,'), {
        closeApp: vi.fn(),
      }, {
        '@h-ai/api-contract': {
          apiContract: {
            create: vi.fn(),
          },
        },
        '@h-ai/serv': { serv, ServConfigSchema },
        '@h-ai/iam': {},
        '@h-ai/storage': {},
        '@h-ai/ai': {},
      })
      if (port > 0) {
        await boot
        expect(listen).toHaveBeenLastCalledWith(undefined, expect.objectContaining({
          port: Number(override ?? port),
        }))
      }
      else {
        const validation = core.config.validate('serv', ServConfigSchema)
        if (validation.success)
          throw new Error('Expected invalid port')
        await expect(boot).rejects.toMatchObject({
          cause: { code: validation.error.code, message: validation.error.message },
        })
      }
    }
    expect(serv.createApp).toHaveBeenCalledTimes(3)
    expect(listen).toHaveBeenCalledTimes(3)
  }
  finally {
    await rm(configDir, { recursive: true, force: true })
  }
})

it.each(['', '/console'])('服务端挂载目录 %j 传入已有 transport 并保留其他配置', async (basePath) => {
  const settings = { crypto: {}, guards: [] }
  const transport = { keyStore: {}, crypto: {} }
  const createHandle = vi.fn()
  await execute(skillExample('build', 'kit.createHandle(', 'paths'), { settings, transport, basePath }, {
    '@h-ai/kit': {
      kit: { createHandle },
    },
  })
  expect(createHandle).toHaveBeenCalledExactlyOnceWith({
    ...settings,
    transport: { ...transport, basePath },
  })
})

it.each(['register', 'report', 'listen'])('推送示例在 %s 阶段取消后不再投递通知', async (stage) => {
  const controller = new AbortController()
  const { signal } = controller
  const failure = core.err(HaiCommonError.INTERNAL_ERROR, 'Cancelled')
  const register = vi.fn(async (options?: { signal?: AbortSignal }) => {
    if (stage === 'register')
      controller.abort()
    return options?.signal?.aborted
      ? failure
      : core.ok({ token: 'example' })
  })
  const reportDevice = vi.fn(async () => {
    if (stage === 'report')
      controller.abort()
    return core.ok(undefined)
  })
  const callbacks = {
    onReceived: vi.fn(),
  }
  const subscribers = new Set<() => void>()
  const listen = vi.fn(async ({ onReceived }: typeof callbacks, options?: { signal?: AbortSignal }) => {
    if (options?.signal?.aborted)
      return failure
    subscribers.add(onReceived)
    const cleanup = () => subscribers.delete(onReceived)
    options?.signal?.addEventListener('abort', cleanup, { once: true })
    return core.ok(cleanup)
  })
  const result = await execute(`${skillExample('capacitor', 'function setupPush(')}
    return setupPush(reportDevice, callbacks, signal)`, { reportDevice, callbacks, signal }, {
    '@h-ai/capacitor': {
      capacitor: {
        isNative: () => true,
        getPlatform: () => 'ios',
        push: { register, listen },
      },
    },
  })
  expect(register).toHaveBeenCalledExactlyOnceWith({ signal })
  expect(reportDevice).toHaveBeenCalledTimes(stage === 'register'
    ? 0
    : 1)
  if (stage === 'register')
    expect(listen).not.toHaveBeenCalled()
  else
    expect(listen).toHaveBeenCalledExactlyOnceWith(callbacks, { signal })
  if (stage === 'listen') {
    expect(result).toMatchObject({ success: true })
    expect(subscribers.size).toBe(1)
    controller.abort()
  }
  else {
    expect(result).toEqual(failure)
  }
  expect(subscribers.size).toBe(0)
})

it('推送示例传递监听失败，页面重新挂载后仅保留一个回调', async () => {
  const code = skillExample('capacitor', 'function setupPush(')
  const failure = {
    success: false,
    error: { code: 'listen_failed' },
  }
  const subscribers = new Set<() => void>()
  const listen = vi.fn().mockResolvedValueOnce(failure).mockImplementation(({ onReceived }: { onReceived: () => void }) => {
    subscribers.add(onReceived)
    return core.ok(async () => {
      subscribers.delete(onReceived)
      return core.ok(undefined)
    })
  })
  const capacitor = {
    isNative: () => true,
    getPlatform: () => 'ios',
    push: {
      register: async () => core.ok({ token: 'example' }),
      listen,
    },
  }
  const start = (onReceived: () => void) => execute(`${code}
    const active = await setupPush(reportDevice, { onReceived })
    if (!active?.success) return active
    deliver()
    return active.data()
  `, {
    reportDevice: async () => core.ok(undefined),
    onReceived,
    deliver: () => subscribers.forEach(receive => receive()),
  }, {
    '@h-ai/capacitor': { capacitor },
  })
  expect(await start(vi.fn())).toEqual(failure)
  const first = vi.fn()
  const second = vi.fn()
  expect(await start(first)).toEqual(core.ok(undefined))
  expect(await start(second)).toEqual(core.ok(undefined))
  expect(first).toHaveBeenCalledOnce()
  expect(second).toHaveBeenCalledOnce()
  expect(subscribers.size).toBe(0)

  const cleanupFailure = core.err(HaiCommonError.INTERNAL_ERROR, 'Cleanup failed')
  const cleanup = vi.fn().mockResolvedValueOnce(cleanupFailure).mockResolvedValueOnce(core.ok(undefined))
  listen.mockResolvedValueOnce(core.ok(cleanup))
  const retried = await execute(`${code}
    const active = await setupPush(reportDevice, {})
    if (!active?.success) return active
    return [await active.data(), await active.data()]
  `, {
    reportDevice: async () => core.ok(undefined),
  }, {
    '@h-ai/capacitor': { capacitor },
  })
  expect(retried).toEqual([
    cleanupFailure,
    core.ok(undefined),
  ])
})

it.each([false, true])('运行 Playwright 示例时选择测试模式和独立数据目录，模拟外部覆盖 %s', async (overrideEnv) => {
  const config = skillExample('app-tests', 'webServer:')
  const command = await execute(`${config}\nreturn exports.default.webServer.command`, { URL }, {
    'node:process': { env: {} },
    '@playwright/test': {
      defineConfig: (value: unknown) => value,
    },
  })
  const preview = String(command).split('&&').map(part => part.trim().split(/\s+/)).find(([tool, task]) => tool === 'pnpm' && task === 'preview')
  if (!preview)
    throw new Error('Missing preview command')
  const envDir = await mkdtemp(path.join(tmpdir(), 'hai-skill-preview-'))
  try {
    if (overrideEnv) {
      vi.stubEnv('HAI_DB_DATABASE', path.join(envDir, 'outside.db'))
    }
    isolateConfig()
    // 让 Vite 自己处理重复参数，配置加载后立即退出，不监听端口或运行文档内的 shell。
    await writeFile(path.join(envDir, 'vite.config.mjs'), `import { writeFileSync } from 'node:fs'
      export default ({ mode, isPreview }) => {
        if (!isPreview) throw new Error('Expected preview')
        writeFileSync('mode.txt', mode)
        process.exit(0)
      }`)
    const vite = path.join(path.dirname(fileURLToPath(import.meta.resolve('vite/package.json'))), 'bin/vite.js')
    execFileSync(process.execPath, [
      vite,
      ...preview.slice(1),
    ], {
      cwd: envDir,
      env: fixtureEnv(envDir),
      timeout: 10000,
    })
    const mode = await readFile(path.join(envDir, 'mode.txt'), 'utf8')
    expect(mode).toBe('test')
    for (const name of ['prod', 'test']) {
      await writeFile(path.join(envDir, `.env.${name}`), [
        `HAI_DB_DATABASE=./data/${name}/app.db`,
        `HAI_STORAGE_ROOT=./data/${name}/uploads`,
        `HAI_VECDB_PATH=./data/${name}/vecdb`,
      ].join('\n'))
    }
    const loaded = core.config.loadEnvFiles({ mode, envDir })
    expect(loaded).toMatchObject({
      success: true,
      data: {
        HAI_DB_DATABASE: './data/test/app.db',
        HAI_STORAGE_ROOT: './data/test/uploads',
        HAI_VECDB_PATH: './data/test/vecdb',
      },
    })
  }
  finally {
    await rm(envDir, { recursive: true, force: true })
  }
})

it('审查 PR 时排除分叉后目标分支独有的改动', async () => {
  const guide = await readFile(new URL('../templates/skills/hai-app-review/differential.md', import.meta.url), 'utf8')
  const range = guide.match(/git diff --name-status --find-renames (<base>[. ]+<head>)/)?.[1]
  expect(range).toBeDefined()
  const cwd = await mkdtemp(path.join(tmpdir(), 'hai-skill-diff-'))
  const outside = await mkdtemp(path.join(tmpdir(), 'hai-skill-staged-'))
  const gitIn = (directory: string) => (...args: string[]) => execFileSync('git', [
    '-c',
    'user.name=Example',
    '-c',
    'user.email=author@example.test',
    '-c',
    'commit.gpgsign=false',
    '-c',
    'core.hooksPath=disabled-hooks',
    ...args,
  ], {
    cwd: directory,
    env: fixtureEnv(directory),
    encoding: 'utf8',
  }).trim()
  async function initialize(directory: string) {
    const git = gitIn(directory)
    git('init', '-q', '-b', 'main')
    expect(await realpath(git('rev-parse', '--show-toplevel'))).toBe(await realpath(directory))
    expect(await realpath(git('rev-parse', '--absolute-git-dir'))).toBe(await realpath(path.join(directory, '.git')))
    return git
  }
  try {
    const other = await initialize(outside)
    other('commit', '-qm', 'outside', '--allow-empty')
    const staged = path.join(outside, 'staged.md')
    await writeFile(staged, 'staged')
    other('add', 'staged.md')
    await writeFile(staged, 'modified')
    const snapshot = async () => ({
      head: other('rev-parse', 'HEAD'),
      branches: other('branch', '--list'),
      index: other('ls-files', '--stage'),
      status: other('status', '--porcelain'),
      worktree: await readFile(staged, 'utf8'),
    })
    const before = await snapshot()
    const otherGit = path.join(outside, '.git')
    vi.stubEnv('GIT_DIR', otherGit)
    vi.stubEnv('GIT_WORK_TREE', outside)
    vi.stubEnv('GIT_INDEX_FILE', path.join(otherGit, 'index'))
    vi.stubEnv('GIT_OBJECT_DIRECTORY', path.join(otherGit, 'objects'))
    const git = await initialize(cwd)
    git('commit', '-qm', 'base', '--allow-empty')
    git('branch', 'feature')
    for (const branch of ['main', 'feature']) {
      git('switch', '-q', branch)
      await writeFile(path.join(cwd, `${branch}.md`), branch)
      git('add', `${branch}.md`)
      git('commit', '-qm', branch)
    }
    const head = git('rev-parse', 'feature')
    const changes = () => {
      const args = String(range).replace('<base>', git('rev-parse', 'main')).replace('<head>', head).split(' ')
      return git('diff', '--name-status', '--find-renames', ...args)
    }
    expect(changes()).toBe('A\tfeature.md')
    git('switch', '-q', 'main')
    await writeFile(path.join(cwd, 'next.md'), 'next')
    git('add', 'next.md')
    git('commit', '-qm', 'next')
    expect(changes()).toBe('A\tfeature.md')
    expect(await snapshot()).toEqual(before)
  }
  finally {
    await rm(outside, { recursive: true, force: true })
    await rm(cwd, { recursive: true, force: true })
  }
})
