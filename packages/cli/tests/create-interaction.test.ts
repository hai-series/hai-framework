import type { CreateProjectOptions } from '../src/cli-types.js'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { PassThrough } from 'node:stream'
import { stripVTControlCharacters } from 'node:util'
import { core } from '@h-ai/core'
import stringWidth from 'fast-string-width'
import prompts from 'prompts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cliM } from '../src/cli-i18n.js'
import { createProject } from '../src/commands/cli-create.js'
import * as templateEngine from '../src/commands/cli-template-engine.js'

const commandMocks = vi.hoisted(() => ({
  execSync: vi.fn(),
}))
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  execSync: commandMocks.execSync,
}))

const temporaryRoots: string[] = []
const originalColumns = Object.getOwnPropertyDescriptor(process.stdout, 'columns')
// prompts 按平台选择符号；在同一宿主覆盖 Unicode 与 Windows 符号触发的不同换行分支。
const require = createRequire(import.meta.url)
const promptFigures: Record<string, string> = require('prompts/lib/util/figures')

const originalFigures = { ...promptFigures }
afterEach(async () => {
  vi.restoreAllMocks()
  core.i18n.setGlobalLocale('zh-CN')
  if (originalColumns)
    Object.defineProperty(process.stdout, 'columns', originalColumns)
  else
    Reflect.deleteProperty(process.stdout, 'columns')
  commandMocks.execSync.mockReset()
  Object.assign(promptFigures, originalFigures)
  await Promise.all(temporaryRoots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('create 用户输出', () => {
  it.each([
    {
      option: { appType: 'webiste' },
      message: 'cli_createInvalidType',
    },
    {
      option: { packageManager: 'npn' },
      message: 'cli_createInvalidManager',
    },
    {
      option: {
        frontends: ['web', 'deskop'],
      },
      message: 'cli_createInvalidFrontends',
    },
    {
      option: { git: true, gitRemote: 'https://' },
      message: 'cli_createRemoteInvalid',
    },
  ] as const)('无效选项 $option 在写盘前中断', async ({ option, message }) => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-invalid-option-'))
    temporaryRoots.push(root)
    const flags = option as Partial<CreateProjectOptions>
    await expect(createProject({
      cwd: root,
      name: 'invalid-options',
      appType: 'fullstack',
      defaults: true,
      git: false,
      install: false,
      ...flags,
    })).rejects.toThrow(cliM(message, {
      params: { type: 'webiste' },
    }))
    expect(await readdir(root)).toEqual([])
    expect(commandMocks.execSync).not.toHaveBeenCalled()
  })

  it.each([
    '../escape',
    'my app',
    'MY_APP',
    'my.app',
    'nested\\name',
  ])('非法名称 %s 应拒绝且不产生工程文件', async (name) => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-invalid-'))
    temporaryRoots.push(root)
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    await expect(createProject({
      name,
      appType: 'api',
      defaults: true,
      install: false,
      git: false,
      packageManager: 'pnpm',
      cwd: root,
    })).rejects.toThrow()
    expect(stderr).toHaveBeenCalled()
    expect(await readdir(root)).toEqual([])
    expect(commandMocks.execSync).not.toHaveBeenCalled()
  })

  it.each([
    { locale: 'zh-CN', exitCode: '退出码: 1' },
    { locale: 'en-US', exitCode: 'Exit code: 1' },
    { locale: 'ja-JP', exitCode: '終了コード: 1' },
  ])('安装失败向 stderr 显示子进程原因与退出码 ($locale)', async ({ locale, exitCode }) => {
    core.i18n.setGlobalLocale(locale)
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-error-'))
    temporaryRoots.push(root)
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    commandMocks.execSync.mockImplementation(() => {
      throw Object.assign(new Error('Command failed'), { status: 1, stdout: 'Install progress', stderr: 'ERR_PNPM_TEST_FAILURE: registry unavailable' })
    })

    await expect(createProject({
      name: 'install-error',
      appType: 'fullstack',
      frontends: ['web'],
      defaults: true,
      install: true,
      git: false,
      packageManager: 'pnpm',
      cwd: root,
    })).rejects.toThrow('registry unavailable')
    const errorOutput = stderr.mock.calls.map(([message]) => String(message)).join('')
    expect(errorOutput).toContain('ERR_PNPM_TEST_FAILURE: registry unavailable')
    expect(errorOutput).toContain(exitCode)
    expect(errorOutput).toContain('pnpm install')
    expect(stdout.mock.calls.map(([message]) => String(message)).join('')).not.toContain('"level":')
    expect(await readdir(root)).toEqual(['install-error'])
  })

  it('模板失败后释放暂存文件，同名项目可重新创建', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-retry-'))
    temporaryRoots.push(root)
    vi.spyOn(templateEngine, 'generateFromTemplates').mockRejectedValueOnce(new Error('Template unavailable'))
    const options = {
      name: 'retry',
      appType: 'website',
      packageManager: 'pnpm',
      defaults: true,
      install: false,
      git: false,
      cwd: root,
    } as const
    await expect(createProject(options)).rejects.toThrow('Template unavailable')
    expect(await readdir(root)).toEqual([])
    await createProject(options)
    expect(await readdir(root)).toEqual(['retry'])
    expect(await readFile(path.join(root, 'retry', 'README.md'), 'utf8')).toContain('# retry')
  })

  it.each([
    [
      'pnpm',
      'pnpm-lock.yaml',
      'pnpm',
      'pnpm build --target image',
    ],
    [
      'npm',
      'package-lock.json',
      'npm run',
      'npm run build -- --target image',
    ],
    [
      'yarn',
      'yarn.lock',
      'yarn',
      'yarn build --target image',
    ],
  ] as const)('单包项目使用 %s 的脚本、锁文件和构建命令', async (packageManager, lockFile, runner, build) => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-manager-'))
    temporaryRoots.push(root)
    await createProject({
      name: 'shop',
      appType: 'website',
      packageManager,
      defaults: true,
      install: false,
      git: false,
      cwd: root,
    })
    const project = path.join(root, 'shop')
    const manifest = JSON.parse(await readFile(path.join(project, 'package.json'), 'utf8'))
    expect(manifest.packageManager).toMatch(new RegExp(`^${packageManager}@`))
    expect(manifest.scripts.compile).toContain(`${runner} paraglide:compile`)
    expect(await readFile(path.join(project, 'playwright.config.ts'), 'utf8')).toContain(`command: '${runner} build`)
    expect(await readFile(path.join(project, 'images', 'web.Dockerfile'), 'utf8')).toContain(lockFile)
    expect(await readFile(path.join(project, 'README.md'), 'utf8')).toContain(build)
    expect((await readdir(project)).includes('pnpm-workspace.yaml')).toBe(packageManager === 'pnpm')
  })

  it.each([60, 80, 120].flatMap(columns => ['zh-CN', 'ja-JP'].flatMap(locale => ['unicode', 'windows'].map(symbols => ({ columns, locale, symbols })))))('$locale select/multiselect 在 $columns 列终端重绘与确认时清除全部行 ($symbols)', async ({ columns, locale, symbols }) => {
    Object.assign(promptFigures, symbols === 'unicode'
      ? {
          radioOn: '◉',
          radioOff: '◯',
          tick: '✔',
          cross: '✖',
          ellipsis: '…',
          pointerSmall: '›',
          pointer: '❯',
        }
      : {
          radioOn: '(*)',
          radioOff: '( )',
          tick: '√',
          cross: '×',
          ellipsis: '...',
          pointerSmall: '»',
          pointer: '>',
        })
    core.i18n.setGlobalLocale(locale)
    Object.defineProperty(process.stdout, 'columns', { value: columns, configurable: true })
    const root = await mkdtemp(path.join(tmpdir(), 'hai-create-prompt-'))
    temporaryRoots.push(root)
    const select = vi.spyOn(prompts.prompts, 'select').mockImplementation(() => 'fullstack')
    const multiselect = vi.spyOn(prompts.prompts, 'multiselect').mockImplementation(() => ['web', 'app', 'desktop'])
    // 问题已收集后终止文件生成，重绘仍使用下方真实 prompts；工程生成由独立门禁验证。
    const promptsCollected = new Error('Prompt fixture stops before template generation')
    vi.spyOn(templateEngine, 'generateFromTemplates').mockRejectedValueOnce(promptsCollected)
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    await expect(createProject({
      name: 'prompt-test',
      install: false,
      git: false,
      packageManager: 'pnpm',
      cwd: root,
    })).rejects.toBe(promptsCollected)
    const questions = [select.mock.calls[0][0], multiselect.mock.calls[0][0]]
    select.mockRestore()
    multiselect.mockRestore()

    for (const question of questions) {
      const stdin = new PassThrough()
      const stdout = Object.assign(new PassThrough(), { columns })
      const frames: string[] = []
      stdout.on('data', chunk => frames.push(String(chunk)))
      const answer = prompts({ ...question, stdin, stdout })
      const message = String(question.message)
      let previous = frames.find(frame => frame.includes(message))!
      expect(previous).toBeDefined()
      for (const name of [
        'down',
        'down',
        'down',
        'down',
        'down',
        'return',
      ]) {
        const start = frames.length
        stdin.emit('keypress', '', { name })
        const next = frames.slice(start).find(frame => frame.includes(message))!
        expect(next).toBeDefined()
        const physicalRows = stripVTControlCharacters(previous).split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(stringWidth(line) / columns)), 0)
        expect(frames.slice(start).join('').split('\u001B[2K').length - 1, JSON.stringify({
          message,
          previous: stripVTControlCharacters(previous),
          key: name,
        })).toBe(physicalRows)
        previous = next
      }
      await answer
      const finalText = stripVTControlCharacters(previous)
      expect(finalText).not.toContain('mini 管理系统')
      expect(finalText).not.toContain('浏览器 Web 应用')
      stdin.destroy()
      stdout.destroy()
    }
  })
})
