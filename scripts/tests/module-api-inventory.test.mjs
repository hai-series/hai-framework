/** 公开 API 清单必须来自发布产物，并保持条件、类型转发和真实导出绑定。 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { expandPackageExports, inspectModuleApi, inspectSourceModuleApi } from '../module-api-inventory.mjs'

function fixture(run, parent = tmpdir()) {
  const root = mkdtempSync(join(parent, 'hai-api-inventory-'))
  const put = (path, value) => {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, value)
  }
  try {
    return run(root, put)
  }
  finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function snapshotFixture(run) {
  const parent = fileURLToPath(new URL('../../tmp/', import.meta.url))
  mkdirSync(parent, { recursive: true })
  return fixture((root, put) => {
    mkdirSync(join(root, 'packages'))
    mkdirSync(join(root, 'scripts', 'generated'), { recursive: true })
    const script = join(root, 'scripts', 'module-api-inventory.mjs')
    copyFileSync(new URL('../module-api-inventory.mjs', import.meta.url), script)
    const invoke = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', windowsHide: true })
    return run(root, put, invoke)
  }, parent)
}

describe('published module API inventory', () => {
  it('拒绝条件入口和子路径中的独立工厂、重导出及运行对象', () => fixture((root, put) => {
    put('packages/example/package.json', JSON.stringify({
      name: '@h-ai/example',
      exports: {
        '.': { browser: './dist/browser.js', import: './dist/node.js' },
        './client': './dist/client/index.js',
      },
    }))
    put('packages/example/tsup.config.ts', 'export default { entry: { node: "src/index.ts", browser: "src/browser.ts", "client/index": "src/client/index.ts" } }')
    put('tsconfig.json', JSON.stringify({
      compilerOptions: {
        paths: {
          '@h-ai/example/client': ['./packages/example/src/client/internal.ts'],
        },
      },
    }))
    put('packages/example/src/index.ts', 'export const example = { create: () => ({ close() {} }) }; export const ExampleSchema = { parse: (value: unknown) => value }; export type { make } from "./client/internal.js"')
    put('packages/example/src/browser.ts', 'export const createClient = () => ({}); export const legacyClient = { send() {} }')
    put('packages/example/src/client/index.ts', 'export { make as leakedFactory } from "./internal.js"')
    put('packages/example/src/client/internal.ts', 'export function make() { return {} }')
    const result = inspectSourceModuleApi(root)
    expect(result.packages).toBe(1)
    expect(result.entries).toBe(3)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringContaining('createClient: runtime operations must belong to example'),
      expect.stringContaining('legacyClient: runtime operations must belong to example'),
      expect.stringContaining('leakedFactory: runtime operations must belong to example'),
      expect.stringContaining('TypeScript alias must point to a public source entry'),
    ]))
    expect(result.errors.some(error => error.includes('ExampleSchema'))).toBe(false)
    expect(result.errors.some(error => error.includes('make:'))).toBe(false)
  }))

  it('发布产物也检查声明中的可调用值，而不只检查 function 关键字', () => fixture((root, put) => {
    put('packages/example/package.json', JSON.stringify({
      name: '@h-ai/example',
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
      },
    }))
    put('packages/example/dist/index.js', 'export const example = { create: () => ({}) }; export const factory = () => ({}); export const SchemaFactory = () => ({})')
    put('packages/example/dist/index.d.ts', 'export declare const example: { create(): object }; export declare const factory: () => object; export declare const SchemaFactory: () => object')
    const result = inspectModuleApi(root)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringContaining('factory: runtime operations must belong to example'),
      expect.stringContaining('SchemaFactory: runtime operations must belong to example'),
    ]))
  }))

  it('生成清单拒绝硬链接，不覆盖缓存目录外文件，并保留正常增量生成', () => snapshotFixture((root, put, invoke) => {
    const target = join(root, 'scripts/generated/module-api-inventory.json')
    const outside = join(root, 'outside.json')
    put('outside.json', 'do-not-overwrite')
    linkSync(outside, target)
    const rejected = invoke()
    expect(readFileSync(outside, 'utf8')).toBe('do-not-overwrite')
    expect(rejected.status).toBe(1)
    expect(rejected.stderr).toContain('Unsafe API inventory file')
    rmSync(target)
    expect(invoke().status).toBe(0)
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({ packages: [], errors: [] })
    const modified = statSync(target).mtimeMs
    expect(invoke().status).toBe(0)
    expect(statSync(target).mtimeMs).toBe(modified)
  }))

  it.each(['missing build', 'invalid source contract'])('%s leaves both API snapshots untouched', issue => snapshotFixture((root, put, invoke) => {
    const json = 'scripts/generated/module-api-inventory.json'
    const markdown = 'scripts/generated/module-api-inventory.md'
    put(json, '{}\n')
    put(markdown, '# Previous inventory\n')
    put('packages/example/package.json', JSON.stringify({ name: '@h-ai/example', exports: './dist/index.js' }))
    put('packages/example/tsup.config.ts', 'export default { entry: { index: "src/index.ts" } }')
    const missingBuild = issue === 'missing build'
    put('packages/example/src/index.ts', missingBuild ? 'export {}' : 'export function factory() { return {} }')
    if (!missingBuild)
      put('packages/example/dist/index.js', 'export {}')
    const diagnostic = missingBuild ? 'missing ./dist/index.js' : 'factory: runtime operations must belong to example'

    const generated = invoke()
    expect(generated.status).toBe(1)
    expect(generated.stderr).toContain(diagnostic)
    expect(readFileSync(join(root, json), 'utf8')).toBe('{}\n')
    expect(readFileSync(join(root, markdown), 'utf8')).toBe('# Previous inventory\n')

    const checked = invoke('--check')
    expect(checked.status).toBe(1)
    expect(checked.stderr).toContain(diagnostic)
    for (const snapshot of [json, markdown]) {
      expect(checked.stderr).toContain(`API inventory is stale: ${snapshot}`)
    }
    expect(readFileSync(join(root, json), 'utf8')).toBe('{}\n')
    expect(readFileSync(join(root, markdown), 'utf8')).toBe('# Previous inventory\n')
  }))

  it('preserves conditional entries and expands only real wildcard files', () => fixture((root, put) => {
    put('dist/button.js', 'export const Button = 1')
    put('dist/button.d.ts', 'export declare const Button: number')
    put('dist/private.txt', 'not exported')
    const entries = expandPackageExports(root, {
      '.': { types: './dist/index.d.ts', browser: './dist/browser.js', import: './dist/index.js' },
      './component/*': { import: './dist/*.js' },
      './blocked': null,
    })
    expect(entries.map(({ subpath, conditions, target }) => ({ subpath, conditions, target }))).toEqual([
      {
        subpath: '.',
        conditions: ['types'],
        target: './dist/index.d.ts',
      },
      {
        subpath: '.',
        conditions: ['browser'],
        target: './dist/browser.js',
      },
      {
        subpath: '.',
        conditions: ['import'],
        target: './dist/index.js',
      },
      {
        subpath: './component/button',
        conditions: ['import'],
        target: './dist/button.js',
      },
    ])
    expect(expandPackageExports(root, './dist/button.js')[0].subpath).toBe('.')
    expect(() => expandPackageExports(root, { '.': '../private.js' })).toThrow('Invalid export target')
    expect(() => expandPackageExports(root, { '.': './dist/../../private.js' })).toThrow('Invalid export target')
  }))

  it('follows aliases and stars while distinguishing type-only values and ambiguous bindings', () => fixture((root, put) => {
    const base = 'packages/example/'
    put(`${base}package.json`, JSON.stringify({
      name: '@test/example',
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
      },
    }))
    put(`${base}dist/a.js`, 'export const value = 1; export const conflict = 2')
    put(`${base}dist/a.d.ts`, 'export declare const value: number; export declare const conflict: number; export interface Options { enabled: boolean }')
    put(`${base}dist/b.js`, 'export const conflict = 3')
    put(`${base}dist/b.d.ts`, 'export declare const conflict: number')
    put(`${base}dist/internal.d.ts`, 'export declare function internal(): void')
    put(`${base}dist/internal.js`, 'export function internal() {}')
    put(`${base}dist/index.d.ts`, 'export * as namespace from \'./a.js\'; export { value as renamed } from \'./a.js\'; export type { Options } from \'./a.js\'; export type * from \'./internal.js\'; export * from \'./a.js\'; export * from \'./b.js\'')
    put(`${base}dist/index.js`, 'export * as namespace from \'./a.js\'; export { value as renamed } from \'./a.js\'; export * from \'./a.js\'; export * from \'./b.js\'')
    const result = inspectModuleApi(root)
    expect(result.errors).toEqual([])
    const symbols = result.packages[0].entries[0].symbols
    expect(symbols).toContainEqual({
      name: 'namespace',
      kind: 'value',
      declaration: 'a.d.ts',
      declarationKind: 'SourceFile',
    })
    expect(symbols).toContainEqual({
      name: 'renamed',
      kind: 'value',
      declaration: 'value',
      declarationKind: 'VariableDeclaration',
    })
    expect(symbols.find(item => item.name === 'Options')?.kind).toBe('type')
    expect(symbols.find(item => item.name === 'internal')?.kind).toBe('type')
    expect(symbols.find(item => item.name === 'conflict')?.kind).toBe('type')
  }))

  it('reports missing artifacts instead of replacing them with source declarations', () => fixture((root, put) => {
    put('packages/example/package.json', JSON.stringify({
      name: '@test/example',
      exports: { browser: './dist/browser.js' },
    }))
    put('packages/example/src/browser.ts', 'export const browser = true')
    const result = inspectModuleApi(root)
    expect(result.errors).toEqual(['@test/example [browser]: missing ./dist/browser.js'])
    expect(result.packages[0].entries[0]).toMatchObject({ exists: false, symbols: [] })
  }))
})
