import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const manifest = 'package.json'
const cli = 'packages/cli/package.json'
const app = 'apps/demo/package.json'
const template = 'packages/cli/templates/base/package.json.hbs'
const oldManifest = '{"name":"workspace","version":"1.0.0"}'
const oldTemplate = '{\n  "version": "1.0.0",\n  "name": "{{projectName}}",\n  "dependencies": { "@h-ai/core": "{{haiPackageSpecifier}}" }\n}\n'
let root

function write(path, content) {
  const target = join(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content)
}

function read(path) {
  return readFileSync(join(root, path), 'utf8')
}

function run(...nodeArgs) {
  const runner = join(root, 'scripts/sync-versions.mjs')
  return spawnSync(process.execPath, [...nodeArgs, runner], {
    encoding: 'utf8',
    windowsHide: true,
  })
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hai sync versions '))
  mkdirSync(join(root, 'scripts'))
  copyFileSync(new URL('../sync-versions.mjs', import.meta.url), join(root, 'scripts/sync-versions.mjs'))
  write(manifest, '{"version":"1.2.3-beta.4"}')
  write(cli, oldManifest)
  write(app, oldManifest)
  write(template, oldTemplate)
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

describe('release version synchronization', () => {
  it.each([
    [manifest, undefined],
    [manifest, '{}'],
    [manifest, '{"version":"invalid"}'],
    [app, 'invalid JSON'],
    [app, '[]'],
    [app, undefined],
    [template, '{"name":"{{projectName}}"}'],
    [template, '{"version":"invalid"}'],
    [template, '{"version":"1.0.0","version":"1.0.1"}'],
    [template, undefined],
  ])('fails before rewriting any other target when %s has invalid or missing content (%s)', (path, content) => {
    if (content === undefined)
      rmSync(join(root, path))
    else
      write(path, content)

    const result = run()
    expect(result.status).toBe(1)
    expect(result.stderr.replaceAll('\\', '/')).toContain(path)
    expect(read(cli)).toBe(oldManifest)
    if (path !== app)
      expect(read(app)).toBe(oldManifest)
    if (path !== template)
      expect(read(template)).toBe(oldTemplate)
  })

  it('repairs drift after a failed validation and skips already synchronized files on rerun', () => {
    write(template, '{}')
    expect(run().status).toBe(1)

    write(template, oldTemplate)
    const result = run()
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(read(cli))).toEqual({ name: 'workspace', version: '1.2.3-beta.4' })
    expect(JSON.parse(read(app))).toEqual({ name: 'workspace', version: '1.2.3-beta.4' })
    expect(read(template)).toBe(oldTemplate.replace('1.0.0', '1.2.3-beta.4'))

    const retry = run()
    expect(retry.status, retry.stderr).toBe(0)
    expect(retry.stdout).toContain('Updated 0 files')
  })

  it('cleans up a failed replacement and completes the remaining files on rerun', () => {
    const fault = 'fail-replacement.mjs'
    write(fault, `
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
const rename = fs.renameSync
fs.renameSync = (source, target) => {
  if (target.endsWith(join('apps', 'demo', 'package.json')))
    throw new Error('Fixture replacement failure')
  rename(source, target)
}
syncBuiltinESMExports()
`)

    const failure = run('--import', pathToFileURL(join(root, fault)).href)
    expect(failure.status).toBe(1)
    expect(failure.stderr).toContain('Fixture replacement failure')
    expect(JSON.parse(read(cli)).version).toBe('1.2.3-beta.4')
    expect(read(app)).toBe(oldManifest)
    expect(readdirSync(join(root, dirname(app)))).toEqual(['package.json'])
    expect(read(template)).toBe(oldTemplate)

    const retry = run()
    expect(retry.status, retry.stderr).toBe(0)
    expect(retry.stdout).toContain('Updated 2 files')
    expect(JSON.parse(read(app)).version).toBe('1.2.3-beta.4')
    expect(read(template)).toBe(oldTemplate.replace('1.0.0', '1.2.3-beta.4'))
  })

  it.skipIf(process.platform === 'win32')('preserves manifest permissions with a restrictive umask', () => {
    const target = join(root, cli)
    chmodSync(target, 0o755)
    const preload = 'set-umask.mjs'
    write(preload, 'process.umask(0o077)\n')

    const result = run('--import', pathToFileURL(join(root, preload)).href)
    expect(result.status, result.stderr).toBe(0)
    expect(statSync(target).mode & 0o777).toBe(0o755)
  })
})
