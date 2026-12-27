import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { prepareBuildCache } from '../../.github/scripts/ci-build-cache.mjs'

it('完整和精简制品按任务分发，解压核对实际内容并拒绝损坏的归档', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'hai-ci-state-'))
  try {
    const runtime = [
      'packages/core/dist/index.js',
      'apps/api-service-contract/dist/index.js',
      '.turbo/cache/b123.tar.zst',
    ]
    const appOutputs = [
      'apps/framework-website/build/index.html',
      'apps/framework-website/build/.nojekyll',
      'apps/framework-website/.svelte-kit/output/server/index.js',
      '.turbo/cache/a123.tar.zst',
    ]
    for (const file of [
      ...runtime,
      ...appOutputs,
      '.env.local',
      'apps/framework-website/.env.local',
      'packages/core/src/private.ts',
    ]) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
      writeFileSync(path.join(root, file), file)
    }
    writeFileSync(path.join(root, '.turbo/package-cache.txt'), '.turbo/cache/b123.tar.zst')
    mkdirSync(path.join(root, 'out/ci-build'), { recursive: true })
    const workflow = parse(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'))
    const stage = parse(readFileSync(new URL('../../.github/workflows/ci-stage.yml', import.meta.url), 'utf8'))
    const command = workflow.jobs.build.steps.find(step => step.name === 'Pack build state').run
    for (const job of [
      'scaffold',
      'sdk',
      'deploy',
      'browsers',
      'startup',
    ])
      expect(workflow.jobs[job].with.build_artifact).toMatch(/^\$\{\{ needs\.build\.outputs\.runtime \}\}$/)
    for (const job of [
      'typecheck',
      'contracts',
      'unit',
      'unit_suites',
    ])
      expect(workflow.jobs[job].with.build_artifact).toMatch(/^\$\{\{ needs\.build\.outputs\.artifact \}\}$/)
    expect(workflow.jobs.build.outputs.runtime).not.toBe(workflow.jobs.build.outputs.artifact)
    const restore = stage.jobs.check.steps.find(step => step.name === 'Restore build and task cache').run
    const gitPath = execFileSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).trim()
    const bash = process.platform === 'win32'
      ? path.resolve(gitPath, '../../../usr/bin/bash.exe')
      : 'bash'
    if (process.platform === 'win32')
      expect(existsSync(bash)).toBe(true)
    const run = (cwd, script, temporary) => execFileSync(bash, [
      '--noprofile',
      '--norc',
      '-e',
      '-c',
      script,
    ], {
      cwd,
      env: {
        ...process.env,
        RUNNER_TEMP: temporary,
        BASH_ENV: '',
        ENV: '',
      },
      windowsHide: true,
      stdio: 'pipe',
      timeout: 10000,
    })
    run(root, command, 'out')
    for (const key of ['artifact', 'runtime']) {
      const upload = workflow.jobs.build.steps.find(step => step.with?.name === workflow.jobs.build.outputs[key])
      expect(upload.with['compression-level']).toBe(0)
      const source = upload.with.path.replace(/^\$\{\{ runner\.temp \}\}/, 'out')
      const archive = path.join(root, 'out/ci-build', path.basename(source))
      renameSync(path.join(root, source), archive)
      const packed = readFileSync(archive)
      // Zstandard 帧魔数。防止文件名改了，实际仍使用 gzip。
      expect(packed.readUInt32LE()).toBe(0xFD2FB528)
      const restored = path.join(root, key)
      mkdirSync(restored)
      run(restored, restore, '../out')
      for (const file of runtime)
        expect(readFileSync(path.join(restored, file), 'utf8')).toBe(file)
      for (const file of appOutputs)
        expect(existsSync(path.join(restored, file))).toBe(key === 'artifact')
      for (const file of ['.env.local', 'apps/framework-website/.env.local', 'packages/core/src'])
        expect(existsSync(path.join(restored, file))).toBe(false)
      writeFileSync(archive, packed.subarray(0, 12))
      expect(() => run(restored, restore, '../out')).toThrow()
    }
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
        { taskId: '@h-ai/core#build', hash: 'b123' },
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
    expect(readFileSync(path.join(root, '.turbo/package-cache.txt'), 'utf8')).toBe('.turbo/cache/b123.tar.zst')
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
