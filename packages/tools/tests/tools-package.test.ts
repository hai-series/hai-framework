import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'

it.each(['pnpm', 'npm'])('%s 打包保留预览镜像的安装输入，排除宿主依赖和 Python 缓存', (manager) => {
  const directory = mkdtempSync(join(tmpdir(), 'hai-tools-pack-'))
  try {
    const windows = process.platform === 'win32'
    const command = windows
      ? `${manager}.cmd`
      : manager
    execFileSync(command, [
      'pack',
      '--silent',
      '--pack-destination',
      directory,
    ], {
      shell: windows,
      windowsHide: true,
      timeout: 60_000,
    })
    const archives = readdirSync(directory).filter(file => file.endsWith('.tgz'))
    expect(archives).toHaveLength(1)
    execFileSync('tar', [
      '-xzf',
      join(directory, archives[0]!),
      '-C',
      directory,
    ])
    const root = join(directory, 'package')
    const files = readdirSync(join(root, 'jobs'), { recursive: true })
    expect(files.find(file => /(?:^|[/\\])(?:node_modules|__pycache__)(?:[/\\]|$)|\.pyc$/.test(file))).toBeUndefined()
    // Dockerfile 从 jobs 目录复制整个预览工程，npm ci 必须能读到和源码相同的锁文件。
    for (const name of [
      'Dockerfile',
      'build.mjs',
      'operation.py',
      'package.json',
      'npm-shrinkwrap.json',
    ]) {
      const file = join('jobs', 'preview_build', name)
      expect(readFileSync(join(root, file))).toEqual(readFileSync(file))
    }
  }
  finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 })
  }
}, 90_000)
