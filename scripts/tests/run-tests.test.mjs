import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { testGroups } from '../run-tests.mjs'

it('应用和包均只执行一次；容器依赖进入串行组，其他目录和无测试入口的包不参与', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hai-test-plan-'))
  try {
    const manifests = [
      [
        'packages/unit',
        {
          name: 'unit',
          scripts: { test: 'vitest run' },
        },
      ],
      [
        'apps/web',
        {
          name: 'web',
          scripts: { test: 'vitest run' },
        },
      ],
      ...['dependencies', 'devDependencies', 'optionalDependencies'].map((dependency, index) => [
        `packages/container-${index}`,
        {
          name: `container-${index}`,
          scripts: { test: 'vitest run' },
          [dependency]: { testcontainers: '*' },
        },
      ]),
      [
        'apps/contract',
        { name: 'contract' },
      ],
    ]
    for (const [path, manifest] of manifests) {
      mkdirSync(join(directory, path), { recursive: true })
      writeFileSync(join(directory, path, 'package.json'), JSON.stringify(manifest))
    }
    const notes = join(directory, 'apps', 'notes')
    mkdirSync(notes)
    expect(testGroups(directory)).toEqual([
      {
        names: ['unit', 'web'],
        concurrency: 4,
      },
      {
        names: ['container-0', 'container-1', 'container-2'],
        concurrency: 1,
      },
    ])
    writeFileSync(join(notes, 'package.json'), '{')
    expect(() => testGroups(directory)).toThrow(SyntaxError)
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it.each(['--continue=always', '--continue'])('根测试拒绝可能越过失败依赖的选项 %s', (argument) => {
  const script = fileURLToPath(new URL('../run-tests.mjs', import.meta.url))
  const result = spawnSync(process.execPath, [script, argument, '--dry=json'], {
    encoding: 'utf8',
    windowsHide: true,
  })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('Root tests must skip tasks with failed dependencies')
})
