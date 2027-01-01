/** 实际创建/增量添加与 YAML 消费，验证生产 profile 确实选择共享后端。 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { parseEnv } from 'node:util'
import { runInNewContext } from 'node:vm'
import { CacheConfigSchema } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { ReldbConfigSchema } from '@h-ai/reldb'
import { StorageConfigSchema } from '@h-ai/storage'
import { VecdbConfigSchema } from '@h-ai/vecdb'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addModule } from '../src/commands/cli-add.js'
import { generateConfigFile, generateProductionEnvironment } from '../src/commands/cli-config-templates.js'
import { createProject } from '../src/commands/cli-create.js'
import { buildTemplateContext, generateFromTemplates } from '../src/commands/cli-template-engine.js'
import { loadConfigText } from './helpers/config.js'

const roots: string[] = []

/** 执行真实生成的启动代码，仅用模块边界注入可控失败。 */
function runtimeHarness(source: string) {
  const calls: string[] = []
  const state = { vectorFailure: false, cleanupFailure: false }
  const modules = Object.fromEntries([
    'ai',
    'audit',
    'cache',
    'crypto',
    'feedback',
    'iam',
    'reach',
    'reldb',
    'scheduler',
    'storage',
    'telemetry',
    'vecdb',
  ].map(name => [
    name,
    {
      init: async () => {
        calls.push(`${name}.init`)
        return state.vectorFailure && name === 'vecdb'
          ? {
              success: false,
              error: { message: 'Vector unavailable' },
            }
          : { success: true }
      },
      close: async () => {
        calls.push(`${name}.close`)
        return state.cleanupFailure && name === 'vecdb'
          ? {
              success: false,
              error: { message: 'Cleanup unavailable' },
            }
          : { success: true }
      },
      authz: {
        getRoleByCode: async () => ({
          success: true,
          data: { id: 'existing-role' },
        }),
      },
      user: {
        listUsers: async () => ({
          success: true,
          data: { total: 1 },
        }),
      },
    },
  ]))
  const configs: Record<string, unknown> = {
    db: { type: 'postgresql', database: 'hai' },
    vecdb: { type: 'qdrant', url: 'http://vecdb:6333' },
    core: { name: 'test' },
    serv: { transport: false },
    ai: {
      llm: { apiKey: 'test-only' },
    },
  }
  const schema = {
    parse: (value: unknown) => value,
  }
  const exported: { initApp?: () => Promise<void>, initializeModules?: () => Promise<void>, closeApp?: () => Promise<void>, closeModules?: () => Promise<void> } = {}
  const nativeRequire = createRequire(import.meta.url)
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports: exported,
    module: { exports: exported },
    require: (name: string) => {
      if (name.startsWith('node:'))
        return nativeRequire(name)
      if (name === '../modules/settings/business-settings.js') {
        return {
          initBusinessSettings: async () => ({ success: true, data: undefined }),
        }
      }
      if (name === '../modules/users/security-roles.js') {
        return {
          seedAppDuties: async () => ({ success: true, data: undefined }),
          bootstrapDutyAccount: async () => ({ success: true, data: undefined }),
        }
      }
      if (name === '../modules/audit/audit-jobs.js') {
        return {
          startAuditJobs: async () => ({ success: true, data: undefined }),
        }
      }
      if (name === '../common/messages.js') {
        return {
          serverM: () => 'test',
        }
      }
      if (name === './kit-config.js') {
        return {
          getKitConfig: () => ({ a2a: false }),
        }
      }
      if (name === '@h-ai/core') {
        return {
          core: {
            module: core.module,
            telemetry: modules.telemetry,
            init: () => undefined,
            config: {
              get: (key: string) => configs[key] ?? {},
              getOrThrow: (key: string) => configs[key] ?? {},
              validate: (key: string) => ({ success: true, data: configs[key] ?? {} }),
            },
            logger: {
              info: () => undefined,
              error: () => undefined,
              warn: () => undefined,
            },
          },
        }
      }
      const moduleName = name.slice('@h-ai/'.length)
      return {
        [moduleName]: modules[moduleName],
        AIConfigSchema: schema,
        VecdbConfigSchema: schema,
        ReldbConfigSchema: schema,
        CacheConfigSchema: schema,
        StorageConfigSchema: schema,
        IamConfigSchema: schema,
        AuditInitConfigSchema: schema,
        ServConfigSchema: schema,
        ReachConfigSchema: schema,
      }
    },
  })
  const initialize = exported.initApp ?? exported.initializeModules
  const close = exported.closeApp ?? exported.closeModules
  if (!initialize || !close)
    throw new Error('Generated runtime must expose initialization and close')
  return { calls, state, initialize, close }
}

/** 执行真实入口，验证初始化成功后的 transport/app 创建失败仍等待清理。 */
async function expectEntrypointCleanup(source: string): Promise<void> {
  const calls: string[] = []
  const processState = { exitCode: 0 }
  const logger = {
    error: vi.fn(),
    info: vi.fn(),
    child: () => logger,
  }
  await runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports: {},
    require: (name: string) => {
      if (name === 'node:process')
        return processState
      if (name === '@h-ai/core') {
        return {
          core: {
            logger,
            config: {
              getOrThrow: () => ({
                server: { host: '127.0.0.1', port: 0 },
              }),
            },
          },
        }
      }
      if (name === '@h-ai/serv') {
        return {
          serv: {
            listen: vi.fn(),
          },
        }
      }
      if (name === './lib/server/init.js') {
        return {
          initApp: async () => { calls.push('init') },
          closeApp: async () => {
            await Promise.resolve()
            calls.push('close')
          },
        }
      }
      if (name === './app.js') {
        return new Proxy({}, {
          get: () => () => {
            calls.push('create')
            throw new Error('Transport credentials invalid')
          },
        })
      }
      throw new Error(`Unexpected entrypoint import: ${name}`)
    },
  })
  expect(calls).toEqual(['init', 'create', 'close'])
  expect(processState.exitCode).toBe(1)
  expect(logger.error).toHaveBeenCalledOnce()
}
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('shared production configuration', () => {
  it.each([
    'admin-console',
    'api-service',
    'corporate-website',
    'h5-app',
    'ai-playground',
  ])('%s实际生产文件通过core插值和模块Schema消费', async (appName) => {
    const app = path.resolve('..', '..', 'apps', appName)
    const values = parseEnv(await readFile(path.join(app, '.env.prod'), 'utf8'))
    for (const [key, value] of Object.entries(values))
      vi.stubEnv(key, value)
    vi.stubEnv('HAI_STORAGE_ACCESSKEYID', 'test-only-key')
    vi.stubEnv('HAI_STORAGE_SECRETACCESSKEY', 'test-only-secret')
    const config = (name: string) => readFile(path.join(app, 'config', `_${name}.yml`), 'utf8')
    expect(ReldbConfigSchema.parse(loadConfigText('db', await config('db')))).toMatchObject({ type: 'postgresql', host: 'db', database: 'hai' })
    expect(CacheConfigSchema.parse(loadConfigText('cache', await config('cache')))).toMatchObject({ type: 'redis', host: 'cache' })
    if (values.HAI_STORAGE_TYPE)
      expect(StorageConfigSchema.parse(loadConfigText('storage', await config('storage')))).toMatchObject({ type: 's3', endpoint: 'http://storage:9000', forcePathStyle: true })
    if (values.HAI_VECDB_TYPE)
      expect(VecdbConfigSchema.parse(loadConfigText('vecdb', await config('vecdb')))).toMatchObject({ type: 'qdrant', url: 'http://vecdb:6333' })
  })

  it('实际生成的生产环境可直接消费全部共享连接分支，公开文件不保存凭据', () => {
    const production = generateProductionEnvironment([
      'db',
      'cache',
      'storage',
      'ai',
      'vecdb',
      'reach',
    ])
    const values = parseEnv(production)
    expect(values).not.toHaveProperty('HAI_DB_PASSWORD')
    expect(values).not.toHaveProperty('HAI_STORAGE_SECRETACCESSKEY')
    expect(values.HAI_REACH_PROVIDERS).toBe('[]')
    for (const [key, value] of Object.entries(values))
      vi.stubEnv(key, value)
    vi.stubEnv('HAI_STORAGE_ACCESSKEYID', 'test-only-key')
    vi.stubEnv('HAI_STORAGE_SECRETACCESSKEY', 'test-only-secret')
    expect(ReldbConfigSchema.parse(loadConfigText('db', generateConfigFile('db')))).toMatchObject({
      type: 'postgresql',
      host: 'db',
      database: 'hai',
      port: 5432,
    })
    expect(CacheConfigSchema.parse(loadConfigText('cache', generateConfigFile('cache')))).toMatchObject({ type: 'redis', host: 'cache' })
    expect(StorageConfigSchema.parse(loadConfigText('storage', generateConfigFile('storage')))).toMatchObject({ type: 's3', endpoint: 'http://storage:9000', forcePathStyle: true })
    expect(VecdbConfigSchema.parse(loadConfigText('vecdb', generateConfigFile('vecdb')))).toMatchObject({ type: 'qdrant', url: 'http://vecdb:6333' })
    expect(parseEnv(generateProductionEnvironment(['db'], {
      db: { type: 'mysql', database: 'business' },
    }))).toMatchObject({ HAI_DB_TYPE: 'mysql', HAI_DB_PORT: '3306', HAI_DB_DATABASE: 'business' })
    expect(parseEnv(generateProductionEnvironment([]))).not.toHaveProperty('HAI_DB_TYPE')
  })

  it.each(['website', 'api', 'fullstack'] as const)('%s 显式接入 AI 后保留共享后端与失败清理', async (appType) => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const root = await mkdtemp(path.join(tmpdir(), 'hai-production-create-'))
    roots.push(root)
    const name = `production-${appType}`
    await createProject({
      name,
      appType,
      defaults: true,
      install: false,
      git: false,
      deploy: false,
      packageManager: 'pnpm',
      frontends: ['web'],
      cwd: root,
    })
    const project = path.join(root, name)
    const service = appType === 'api'
      ? path.join(project, 'apps', `${name}-serv`)
      : appType === 'fullstack'
        ? path.join(project, 'packages', `${name}-serv`)
        : project
    // 默认工程不预装 AI；这里显式生成接入后的工程，保留 AI 生命周期的独立覆盖。
    const context = buildTemplateContext({
      name,
      appType,
      features: ['ai', 'cache'],
      packageManager: 'pnpm',
      frontends: ['web'],
      deploy: false,
    })
    await generateFromTemplates(project, context)
    for (const module of ['db', 'cache', 'ai', 'vecdb'])
      await writeFile(path.join(service, 'config', `_${module}.yml`), generateConfigFile(module))
    const envRoot = appType === 'api'
      ? service
      : project
    await writeFile(path.join(envRoot, '.env.prod'), generateProductionEnvironment(['ai', 'cache']))
    const pkg = JSON.parse(await readFile(path.join(service, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    expect(pkg.dependencies).toHaveProperty('@h-ai/ai')
    expect(pkg.dependencies).toHaveProperty('@h-ai/reldb')
    expect(pkg.dependencies).toHaveProperty('@h-ai/vecdb')
    expect(await readFile(path.join(service, 'config', '_vecdb.yml'), 'utf8')).toContain('HAI_VECDB_URL')
    expect(parseEnv(await readFile(path.join(envRoot, '.env.prod'), 'utf8'))).toMatchObject({ HAI_DB_TYPE: 'postgresql', HAI_VECDB_TYPE: 'qdrant' })
    expect(context.features).toMatchObject({ ai: true, db: true, vecdb: true })
    expect(context.haiCatalogPackages).toHaveProperty('@h-ai/vecdb')
    const runtimeFile = appType === 'fullstack'
      ? 'src/server/infrastructure/runtime.ts'
      : 'src/lib/server/init.ts'
    const workspace = path.resolve('..', '..')
    const compileFiles = [
      path.join(service, runtimeFile),
    ]
    if (appType === 'website') {
      // 独立类型检查只加载启动链路，补齐 svelte-kit sync 为无动态参数页面生成的声明。
      const routeTypes = path.join(project, 'static-route-types.d.ts')
      await writeFile(routeTypes, 'declare module \'$app/types\' { interface AppTypes { RouteParams(): Record<never, never> } }\n')
      compileFiles.push(routeTypes)
    }
    const program = ts.createProgram(compileFiles, {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['node'],
      typeRoots: [
        path.join(workspace, 'node_modules', '@types'),
      ],
      paths: {
        'zod': [
          path.join(workspace, 'node_modules/zod/index.d.ts'),
        ],
        '@h-ai/core': [
          path.join(workspace, 'packages/core/dist/node.d.ts'),
        ],
        '@h-ai/storage': [
          path.join(workspace, 'packages/storage/dist/node.d.ts'),
        ],
        '@h-ai/*': [
          path.join(workspace, 'packages', '*', 'dist', 'index.d.ts'),
        ],
      },
    })
    const diagnostics = ts.getPreEmitDiagnostics(program)
    expect(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: filename => filename,
      getCurrentDirectory: () => service,
      getNewLine: () => '\n',
    })).toBe('')
    const runtime = runtimeHarness(await readFile(path.join(service, runtimeFile), 'utf8'))
    runtime.state.vectorFailure = true
    runtime.state.cleanupFailure = true
    await expect(runtime.initialize()).rejects.toMatchObject({
      cause: {
        ext: {
          module: 'vecdb',
          phase: 'start',
          cleanup: { module: 'vecdb', phase: 'close' },
        },
      },
    })
    expect(runtime.calls).toContain('telemetry.init')
    expect(runtime.calls).not.toContain('reldb.close')
    expect(runtime.calls).not.toContain('ai.init')
    runtime.state.vectorFailure = false
    runtime.state.cleanupFailure = false
    await Promise.all([
      runtime.initialize(),
      runtime.initialize(),
    ])
    expect(runtime.calls.indexOf('vecdb.init')).toBeGreaterThan(runtime.calls.indexOf('reldb.init'))
    expect(runtime.calls.lastIndexOf('ai.init')).toBeGreaterThan(runtime.calls.lastIndexOf('vecdb.init'))
    const closedBefore = runtime.calls.filter(call => call === 'ai.close').length
    await Promise.all([
      runtime.close(),
      runtime.close(),
    ])
    expect(runtime.calls.filter(call => call === 'ai.close')).toHaveLength(closedBefore + 1)
    expect(runtime.calls.at(-1)).toBe('telemetry.close')
    if (appType === 'api')
      await expectEntrypointCleanup(await readFile(path.join(service, 'src/index.ts'), 'utf8'))
  }, 20_000)

  it('实际 API 示例在 transport/app 创建失败后等待 closeApp 再结束失败入口', async () => {
    await expectEntrypointCleanup(await readFile(path.resolve('..', '..', 'apps/api-service/src/index.ts'), 'utf8'))
  })

  it('add db 使用与创建项目一致的模块名，未知名称不写入项目', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const root = await mkdtemp(path.join(tmpdir(), 'hai-production-db-'))
    roots.push(root)
    const manifest = path.join(root, 'package.json')
    const original = JSON.stringify({
      name: 'existing',
      dependencies: { '@h-ai/core': '0.1.0-test' },
    })
    await writeFile(manifest, original)
    await expect(addModule({ module: 'reldb', install: false, cwd: root })).rejects.toThrow('reldb')
    expect(await readFile(manifest, 'utf8')).toBe(original)
    await addModule({ module: 'db', install: false, cwd: root })
    expect(JSON.parse(await readFile(manifest, 'utf8')).dependencies).toHaveProperty('@h-ai/reldb')
    expect(await readFile(path.join(root, 'config', '_db.yml'), 'utf8')).toContain('HAI_DB_TYPE')
  })

  it('add ai 同时添加 db/vecdb 包与可消费配置，并保留既有生产私有连接选择', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const root = await mkdtemp(path.join(tmpdir(), 'hai-production-add-'))
    roots.push(root)
    await writeFile(path.join(root, 'package.json'), JSON.stringify({
      name: 'existing',
      dependencies: { '@h-ai/core': '0.1.0-test' },
    }))
    await writeFile(path.join(root, '.env.prod'), 'HAI_DB_HOST=private-db.internal\n')
    await addModule({ module: 'ai', install: false, cwd: root })
    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    expect(pkg.dependencies).toHaveProperty('@h-ai/reldb')
    expect(pkg.dependencies).toHaveProperty('@h-ai/vecdb')
    expect(await readFile(path.join(root, 'config', '_vecdb.yml'), 'utf8')).toContain('HAI_VECDB_URL')
    expect(parseEnv(await readFile(path.join(root, '.env.prod'), 'utf8'))).toMatchObject({ HAI_DB_HOST: 'private-db.internal', HAI_VECDB_TYPE: 'qdrant' })
  })

  it('仅 crypto 的真实 API 工程选择 Cache registry，模板依赖不引入数据库', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const root = await mkdtemp(path.join(tmpdir(), 'hai-production-crypto-'))
    roots.push(root)
    await createProject({
      name: 'crypto-api',
      appType: 'api',
      defaults: true,
      install: false,
      git: false,
      deploy: false,
      packageManager: 'pnpm',
      cwd: root,
    })
    const service = path.join(root, 'crypto-api', 'apps', 'crypto-api-serv')
    const app = await readFile(path.join(service, 'src', 'app.ts'), 'utf8')
    expect(app).toContain('crypto.transport.createKeyStore')
    expect(app).toContain('from \'@h-ai/cache\'')
    const context = buildTemplateContext({
      name: 'crypto-api',
      appType: 'api',
      features: ['crypto'],
      packageManager: 'pnpm',
    })
    expect(context.features.cache).toBe(true)
    expect(context.features.db).not.toBe(true)
  })
})
