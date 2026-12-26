import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { prepareBuildCache } from '../../.github/scripts/ci-build-cache.mjs'

it('共享构建包包含应用契约、静态目录和构建元数据，不夹带工作区私有源文件', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'hai-ci-state-'))
  try {
    const outputs = [
      'packages/core/dist/index.js',
      'apps/api-service-contract/dist/index.js',
      'apps/framework-website/build/index.html',
      'apps/framework-website/build/.nojekyll',
      'apps/framework-website/.svelte-kit/output/server/index.js',
      '.turbo/cache/task.tar.zst',
    ]
    for (const file of [
      ...outputs,
      '.env.local',
      'apps/framework-website/.env.local',
      'packages/core/src/private.ts',
    ]) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
      writeFileSync(path.join(root, file), file)
    }
    mkdirSync(path.join(root, 'out'))
    const workflow = parse(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'))
    const command = workflow.jobs.build.steps.find(step => step.name === 'Pack build state').run
    const gitPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).trim()
    const bash = process.platform === 'win32'
      ? path.resolve(gitPath, '../../../usr/bin/bash.exe')
      : 'bash'
    if (process.platform === 'win32')
      expect(existsSync(bash)).toBe(true)
    execFileSync(bash, ['--noprofile', '--norc', '-c', command], {
      cwd: root,
      env: {
        ...process.env,
        RUNNER_TEMP: 'out',
        BASH_ENV: '',
        ENV: '',
      },
      windowsHide: true,
      timeout: 10000,
    })
    const members = execFileSync('tar', [
      '-tf',
      path.join(root, 'out/build-state.tgz'),
    ], { encoding: 'utf8', windowsHide: true }).split(/\r?\n/)
    for (const file of outputs)
      expect(members).toContain(file)
    expect(members.some(file => file.includes('.env.local') || file.includes('/src/'))).toBe(false)
  }
  finally {
    if (path.dirname(root) === path.resolve(tmpdir()) && path.basename(root).startsWith('hai-ci-state-'))
      rmSync(root, { recursive: true, force: true })
  }
})

it('官网提交与本次构建匹配才允许分发，保留当前命中和新构建的任务并排除历史任务', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'hai-ci-state-'))
  try {
    const sha = 'a'.repeat(40)
    for (const dir of ['apps/framework-website/build', '.turbo/cache', '.turbo/runs'])
      mkdirSync(path.join(root, dir), { recursive: true })
    writeFileSync(path.join(root, 'apps/framework-website/build/build-metadata.json'), JSON.stringify({ commit: sha }))
    writeFileSync(path.join(root, '.turbo/runs/current.json'), JSON.stringify({
      tasks: [
        { taskId: 'framework-website#build', hash: 'a123' },
        { taskId: 'lib#build', hash: 'b123' },
      ],
    }))
    const cache = path.join(root, '.turbo/cache')
    const kept = [
      'a123-meta.json',
      'a123-manifest.json',
      'a123.tar.zst',
      'b123.tar.zst',
    ]
    for (const file of [...kept, 'c123.tar.zst', 'a123.env'])
      writeFileSync(path.join(cache, file), file)
    expect(() => prepareBuildCache(root, 'b'.repeat(40))).toThrow(/SHA/)
    expect(existsSync(path.join(cache, 'c123.tar.zst'))).toBe(true)
    prepareBuildCache(root, sha)
    for (const file of kept)
      expect(readFileSync(path.join(cache, file), 'utf8')).toBe(file)
    expect(existsSync(path.join(cache, 'c123.tar.zst'))).toBe(false)
    expect(existsSync(path.join(cache, 'a123.env'))).toBe(false)
  }
  finally {
    if (path.dirname(root) === path.resolve(tmpdir()) && path.basename(root).startsWith('hai-ci-state-'))
      rmSync(root, { recursive: true, force: true })
  }
})
