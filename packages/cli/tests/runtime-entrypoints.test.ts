import { appendFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'
import { createProject } from '../src/commands/cli-create.js'
import { runPnpmTestCommand } from './helpers/deploy-test-command.js'

// 完整创建流程还会写入配置文件，单独渲染模板无法验证 Vite 实际依赖。
async function createRuntimeProject(cwd: string, appType: 'admin' | 'api' | 'mobile-app' | 'fullstack') {
  const name = 'runtime-entrypoints'
  await createProject({
    cwd,
    name,
    appType,
    defaults: true,
    install: false,
    git: false,
    frontends: appType === 'fullstack'
      ? ['web', 'app', 'desktop']
      : undefined,
    packageManager: 'pnpm',
  })
  return path.join(cwd, name)
}

it.each(['admin', 'api', 'fullstack'] as const)('%s 生成工程的公开 start:test 脚本读取模式公共文件', async (appType) => {
  const root = await mkdtemp(path.join(process.cwd(), '.tmp-runtime-entrypoints-'))
  try {
    const directory = await createRuntimeProject(root, appType)
    const service = appType === 'admin'
      ? directory
      : path.join(directory, appType === 'api'
          ? 'apps'
          : 'packages', 'runtime-entrypoints-serv')
    const environmentDirectory = appType === 'api'
      ? service
      : directory
    const outputDirectory = path.join(service, appType === 'admin'
      ? 'build'
      : 'dist')
    await mkdir(outputDirectory, { recursive: true })
    await mkdir(path.join(service, 'node_modules/@h-ai'), { recursive: true })
    const require = createRequire(import.meta.url)
    const coreDirectory = path.dirname(path.dirname(require.resolve('@h-ai/core')))
    await symlink(coreDirectory, path.join(service, 'node_modules/@h-ai/core'), 'junction')
    // 本例只验证公开启动脚本的环境边界，完整应用的HTTP行为由脚手架门禁验证。
    await writeFile(path.join(outputDirectory, 'index.js'), 'process.stdout.write("startup-sentinel:" + process.env.HAI_STARTUP_SENTINEL)\n')
    await writeFile(path.join(environmentDirectory, '.env'), 'HAI_STARTUP_SENTINEL=base\n')
    await writeFile(path.join(environmentDirectory, '.env.test'), 'HAI_STARTUP_SENTINEL=mode-public\n')
    const output = await runPnpmTestCommand(['start:test'], {
      cwd: service,
      env: { HAI_STARTUP_SENTINEL: undefined },
      timeoutMs: 15_000,
    })
    expect(output).toContain('startup-sentinel:mode-public')
    await writeFile(path.join(environmentDirectory, '.env.test'), 'HAI_STARTUP_SENTINEL=first\nHAI_STARTUP_SENTINEL=duplicate\n')
    await expect(runPnpmTestCommand(['start:test'], {
      cwd: service,
      env: { HAI_STARTUP_SENTINEL: undefined },
      timeoutMs: 15_000,
    })).rejects.toMatchObject({ reason: 'exit', localTermination: 'confirmed', exitCode: 1 })
  }
  finally { await rm(root, { recursive: true, force: true }) }
}, 45_000)

it.each(['admin', 'mobile-app', 'fullstack'] as const)('%s 的 E2E Vite 入口仍读取公共环境文件并拒绝文件错误', async (appType) => {
  const root = await mkdtemp(path.join(process.cwd(), '.tmp-runtime-entrypoints-'))
  try {
    const directory = await createRuntimeProject(root, appType)
    const targets = appType === 'fullstack'
      ? ['web', 'app', 'desktop'].map(target => path.join(directory, 'apps', `runtime-entrypoints-${target}`))
      : [directory]
    await appendFile(path.join(directory, '.env'), '\nHAI_STARTUP_SENTINEL=from-public-file\n')
    // 让 Vite 加载生成的原配置及全部插件。每次使用新进程，避免上次的环境或模块缓存掩盖错误。
    const load = (cwd: string) => runPnpmTestCommand([
      'exec',
      'node',
      '--input-type=module',
      '--eval',
      `import { loadConfigFromFile } from 'vite'
       await loadConfigFromFile({ command: 'serve', mode: 'dev' }, 'vite.config.ts')
       process.stdout.write('loaded:' + process.env.HAI_STARTUP_SENTINEL)`,
    ], {
      cwd,
      env: { HAI_E2E: '1', HAI_STARTUP_SENTINEL: undefined },
      timeoutMs: 10_000,
    })
    for (const target of targets)
      expect(await load(target)).toContain('loaded:from-public-file')

    await appendFile(path.join(directory, '.env.dev'), '\nHAI_STARTUP_SENTINEL=first\nHAI_STARTUP_SENTINEL=duplicate\n')
    for (const target of targets)
      await expect(load(target)).rejects.toMatchObject({ reason: 'exit', localTermination: 'confirmed', exitCode: 1 })
  }
  finally { await rm(root, { recursive: true, force: true }) }
}, 30_000)
