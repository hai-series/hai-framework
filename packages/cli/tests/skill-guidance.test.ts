import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { ai, HaiAIError } from '@h-ai/ai'
import { core } from '@h-ai/core'
import { afterEach, expect, it, vi } from 'vitest'
import { skillExample } from './skill-example.js'
import { execute, fixtureEnv, isolateConfig } from './skill-runtime.js'

afterEach(() => {
  vi.unstubAllEnvs()
})

it('fullstack 登录只检查用例指定的账号，逐一匹配生成服务的凭据来源', async () => {
  const source = await readFile(new URL('../templates/apps/fullstack/packages/{{projectName}}-serv/src/server/infrastructure/runtime.ts.hbs', import.meta.url), 'utf8')
  const entries = [
    ...source.matchAll(/\['(\w+)', process\.env\.(HAI_\w+_PASSWORD)\]/g),
  ].map(match => [match[1], match[2]])
  const admin = source.match(/const password = process\.env\.(HAI_\w+_PASSWORD)/)?.[1]
  if (!admin)
    throw new Error('Missing administrator bootstrap')
  const keys = Object.fromEntries([
    ['admin', admin],
    ...entries,
  ])
  const roles = Object.keys(keys)
  expect(roles).toHaveLength(4)
  const check = (accounts: string[], env: Record<string, string>) => execute(
    `${skillExample('app-tests', 'function checkLoginAccounts(', 'validation')}\ncheckLoginAccounts(accounts, env)`,
    { accounts, env },
  )
  const complete = Object.fromEntries(roles.map(role => [
    keys[role],
    core.id.generate(),
  ]))
  await expect(check(roles, complete)).resolves.toBeUndefined()
  for (const role of roles) {
    const key = keys[role]
    await expect(check([role], { [key]: complete[key] })).resolves.toBeUndefined()
    await expect(check([role], {})).rejects.toThrow(key)
    await expect(check(roles, { ...complete, [key]: ' ' })).rejects.toThrow(key)
  }
})

function storeExample() {
  return `${skillExample('app-create', 'function createAiRuntime(', 'development')}
  const runtime = createAiRuntime(config, plan)
  const result = await runtime.start()
  if (result.success)
    expect((await runtime.close()).success).toBe(true)
  return result`
}

it('应用的 AI 开发指南只为默认持久化方案启动两种数据库，并把自定义 Store 交给 AI', async () => {
  const storeProvider = {}
  const config = {}
  for (const plan of [
    'database',
    { storeProvider },
  ]) {
    const steps: string[] = []
    const step = (name: string) => ({
      name,
      start: () => { steps.push(name) },
      close: () => { steps.push(`-${name}`) },
    })
    const init = vi.fn<(config: unknown, options?: { storeProvider: unknown }) => void>(step('ai').start)
    const result = await execute(storeExample(), {
      config,
      plan,
      expect,
      dbStep: step('db'),
      vectorStep: step('vecdb'),
    }, {
      '@h-ai/ai': {
        ai: { init, close: step('ai').close },
      },
    })
    expect(result).toMatchObject({ success: true })
    expect(init).toHaveBeenCalledOnce()
    expect(init.mock.calls[0][0]).toBe(config)
    expect(init.mock.calls[0][1]?.storeProvider).toBe(plan === 'database'
      ? undefined
      : storeProvider)
    expect(steps).toEqual(plan === 'database'
      ? [
          'db',
          'vecdb',
          'ai',
          '-ai',
          '-vecdb',
          '-db',
        ]
      : ['ai', '-ai'])
  }
})

it.each(['development', 'production'])('应用的 AI 未初始化数据库且未注入 Store 时按 %s 校验临时存储', async (environment) => {
  isolateConfig()
  vi.stubEnv('HAI_CORE_ENV', environment)
  vi.stubEnv('NODE_ENV', environment)
  try {
    const result = await execute(storeExample(), { config: {}, plan: 'development', expect }, {
      '@h-ai/ai': { ai },
    })
    if (environment === 'development') {
      expect(result).toMatchObject({ success: true })
    }
    else {
      expect(result).toMatchObject({
        success: false,
        error: {
          ext: { module: 'ai', phase: 'start', code: HaiAIError.CONFIGURATION_ERROR.code },
        },
      })
    }
    expect(ai.isInitialized).toBe(false)
  }
  finally {
    if (ai.isInitialized)
      await ai.close()
  }
})

it('模块范本加载共享 Vitest 配置并实际运行成功和失败两条断言', async () => {
  const base = await mkdtemp(path.join(process.cwd(), '.tmp-skill-vitest-'))
  try {
    const cwd = path.join(base, 'sample')
    await mkdir(path.join(cwd, 'tests'), { recursive: true })
    await copyFile(path.resolve('../vitest.base.ts'), path.join(base, 'vitest.base.ts'))
    await writeFile(path.join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
    await writeFile(path.join(cwd, 'vitest.config.ts'), skillExample('module-create', 'from \'../vitest.base'))
    await writeFile(path.join(cwd, 'tests/sample.test.ts'), `import { core } from '@h-ai/core'
      const input = 'ok', invalidInput = ''
      const service = {
        async create(value: string) {
          return value ? core.ok({ id: value }) : core.err(HaiCommonError.VALIDATION_ERROR, 'Empty value')
        },
      }
      ${skillExample('app-tests', 'service.create(invalidInput)')}`)
    const runner = path.join(path.dirname(fileURLToPath(import.meta.resolve('vitest/package.json'))), 'vitest.mjs')
    const result = spawnSync(process.execPath, [
      runner,
      'run',
      'tests/sample.test.ts',
      '--reporter=json',
      '--outputFile=report.json',
    ], {
      cwd,
      env: fixtureEnv(base),
      timeout: 20000,
      encoding: 'utf8',
    })
    if (result.error)
      throw result.error
    const output = await readFile(path.join(cwd, 'report.json'), 'utf8').catch(() => result.stderr)
    expect(result.status, output).toBe(0)
    expect(JSON.parse(output)).toMatchObject({ numTotalTests: 2, numPassedTests: 2, numPendingTests: 0 })
  }
  finally {
    await rm(base, { recursive: true, force: true })
  }
}, 30000)
