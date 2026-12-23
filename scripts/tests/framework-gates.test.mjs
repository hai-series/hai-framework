import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { runPnpmTestCommand } from '../../packages/cli/tests/helpers/deploy-test-command.ts'

it('the scaffold runner discovers each explicitly enabled generation and external middleware e2e', () => {
  const root = new URL('../../packages/cli/tests/', import.meta.url)
  const runner = readFileSync(new URL('run-scaffold-gates.mjs', root), 'utf8')
  for (const name of readdirSync(root).filter(name => name.endsWith('.e2e.test.ts'))) {
    const source = readFileSync(new URL(name, root), 'utf8')
    if (/HAI_CLI_RUN_(?:GENERATE|EXTERNAL_MIDDLEWARE)_GATES/.test(source))
      expect(runner, name).toContain(`tests/${name}`)
  }
  expect(runner).toContain('HAI_CLI_RUN_EXTERNAL_MIDDLEWARE_GATES: \'1\'')
  expect(runner).not.toContain('shell: true')
})

it('real Storage browser tests are enabled in CI and their switch changes the Turbo cache identity', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/ci-stage.yml', import.meta.url), 'utf8')
  const turbo = parse(readFileSync(new URL('../../turbo.json', import.meta.url), 'utf8'))
  expect(workflow).toContain('HAI_STORAGE_RUN_BROWSER_GATES:')
  expect(turbo.tasks.test.env).toContain('HAI_STORAGE_RUN_BROWSER_GATES')
})

it('根目录的模型命令能列出实际模型，缺少名称时分别提示构建和运行用法', async () => {
  const output = await runPnpmTestCommand(['model:list'], { timeoutMs: 10_000 })
  for (const name of ['faster-whisper-large-v3', 'indextts-2.5', 'qwen3-4b'])
    expect(output).toContain(name)

  // 不传名称，在下载权重、构建镜像及启动容器之前验证公开入口的失败分支。
  for (const [script, action] of [
    ['model', 'build'],
    ['model:run', 'run'],
  ]) {
    await expect(runPnpmTestCommand([script], { timeoutMs: 10_000 })).rejects.toMatchObject({
      reason: 'exit',
      exitCode: 1,
      message: expect.stringContaining(`models/build.mjs ${action} <name>`),
    })
  }
}, 35_000)
