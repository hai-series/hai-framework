import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { cliM } from '../src/cli-i18n.js'
import { addModule } from '../src/commands/cli-add.js'

const install = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  execSync: install,
}))

describe('feedback 增量添加', () => {
  it('从仅有 core 的工程补齐 IAM 完整直接依赖、配置、环境与 skill', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'hai-add-feedback-'))
    try {
      await writeFile(path.join(directory, 'package.json'), JSON.stringify({
        name: 'feedback-add-sample',
        version: '0.1.0',
        dependencies: { '@h-ai/core': 'catalog:' },
      }))
      await addModule({ module: 'feedback', install: false, cwd: directory })
      const manifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'))
      for (const name of [
        'feedback',
        'crypto',
        'reldb',
        'cache',
        'iam',
      ])
        expect(manifest.dependencies[`@h-ai/${name}`]).toBe('catalog:')
      for (const module of [
        'feedback',
        'db',
        'cache',
        'iam',
      ])
        expect(await readFile(path.join(directory, 'config', `_${module}.yml`), 'utf8')).not.toBe('')
      for (const module of ['storage', 'reach']) {
        expect(manifest.dependencies[`@h-ai/${module}`]).toBeUndefined()
        await expect(readFile(path.join(directory, 'config', `_${module}.yml`), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
      }
      const feedback = await readFile(path.join(directory, 'config/_feedback.yml'), 'utf8')
      expect(feedback).toContain('HAI_FEEDBACK_APPID:my-app')
      expect(await readFile(path.join(directory, '.env.prod'), 'utf8')).toContain('HAI_CACHE_')
      expect(await readFile(path.join(directory, '.agents/skills/hai-feedback/SKILL.md'), 'utf8')).toContain('name: hai-feedback')
      expect(await readFile(path.join(directory, '.agents/skills/hai-iam/SKILL.md'), 'utf8')).toContain('name: hai-iam')
    }
    finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('首次与重复添加均保留已有 Reach/feedback 私有配置及环境值', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'hai-add-feedback-private-'))
    try {
      await writeFile(path.join(directory, 'package.json'), JSON.stringify({
        name: 'feedback-private-sample',
        version: '0.1.0',
        dependencies: { '@h-ai/core': 'catalog:' },
      }))
      await mkdir(path.join(directory, 'config'))
      const reach = '# Private provider mapping\nproviders:\n  - name: existing-email\n    type: console\n'
      const feedback = 'appId: private-app\n'
      await writeFile(path.join(directory, 'config/_reach.yml'), reach)
      await writeFile(path.join(directory, 'config/_feedback.yml'), feedback)
      await writeFile(path.join(directory, '.env.prod'), 'HAI_CACHE_HOST=private-cache.example.test\n')
      await addModule({ module: 'feedback', install: false, cwd: directory })
      await addModule({ module: 'feedback', install: false, cwd: directory })
      expect(await readFile(path.join(directory, 'config/_reach.yml'), 'utf8')).toBe(reach)
      expect(await readFile(path.join(directory, 'config/_feedback.yml'), 'utf8')).toBe(feedback)
      expect(await readFile(path.join(directory, '.env.prod'), 'utf8')).toContain('HAI_CACHE_HOST=private-cache.example.test')
    }
    finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('工作区安装失败后重试仍使用根 pnpm，补齐缺失配置', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-add-retry-'))
    try {
      const service = path.join(root, 'packages', 'shop-serv')
      await mkdir(service, { recursive: true })
      await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'shop' }))
      await writeFile(path.join(root, 'pnpm-workspace.yaml'), 'packages: [\'packages/*\']\ncatalog:\n  \'@h-ai/core\': 1.0.0-beta.6\n')
      await writeFile(path.join(service, 'package.json'), JSON.stringify({
        name: 'shop-serv',
        version: '0.1.0',
        dependencies: { '@h-ai/core': 'catalog:', '@h-ai/serv': 'catalog:' },
      }))
      install.mockImplementationOnce(() => {
        throw new Error('Registry unavailable')
      }).mockReturnValueOnce('')
      await expect(addModule({ cwd: service, module: 'feedback' })).rejects.toThrow('Registry unavailable')
      await rm(path.join(service, 'config/_feedback.yml'))
      const manifest = await readFile(path.join(service, 'package.json'), 'utf8')
      await addModule({ cwd: service, module: 'feedback' })
      expect(install).toHaveBeenCalledTimes(2)
      for (const args of install.mock.calls) {
        expect(args).toEqual([
          'pnpm install',
          expect.objectContaining({ cwd: root }),
        ])
      }
      expect(await readFile(path.join(service, 'package.json'), 'utf8')).toBe(manifest)
      expect(await readFile(path.join(service, 'config/_feedback.yml'), 'utf8')).toContain('appId:')
      expect(await readFile(path.join(root, '.env.prod'), 'utf8')).toContain('HAI_CACHE_TYPE=redis')
    }
    finally {
      install.mockReset()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('父工作区未包含工程时不写入父目录的 catalog', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'hai-add-standalone-'))
    try {
      const directory = path.join(root, 'examples', 'shop')
      await mkdir(directory, { recursive: true })
      const parentWorkspace = 'packages: [apps/*]\ncatalog:\n  zod: ^4.0.0\n'
      await writeFile(path.join(root, 'pnpm-workspace.yaml'), parentWorkspace)
      await writeFile(path.join(directory, 'package.json'), JSON.stringify({
        name: 'shop',
        dependencies: { '@h-ai/core': 'catalog:' },
      }))
      await addModule({ cwd: directory, module: 'feedback', install: false })
      expect(await readFile(path.join(root, 'pnpm-workspace.yaml'), 'utf8')).toBe(parentWorkspace)
      expect(await readFile(path.join(directory, 'pnpm-workspace.yaml'), 'utf8')).toContain('@h-ai/feedback')
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('未知模块报告可用模块，且不写入工程文件', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'hai-add-unknown-'))
    try {
      await writeFile(path.join(directory, 'package.json'), JSON.stringify({
        name: 'known-project',
        dependencies: { '@h-ai/core': 'catalog:' },
      }))
      await expect(addModule({ module: 'spelling-test', cwd: directory, install: false })).rejects.toThrow(cliM('cli_addUnknownModule', {
        params: { module: 'spelling-test' },
      }))
      expect(await readdir(directory)).toEqual(['package.json'])
    }
    finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
