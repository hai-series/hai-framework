/** 从已知的纯 JS 提交提取源码，对两组使用相同的 tsup 配置。仅写入私有临时目录。 */
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { root } from './tests/fixture.mjs'

const here = join(root, 'rust', 'bindings')
const ref = '73e586335'
const names = ['core', 'reldb', 'cache']
const work = mkdtempSync(join(tmpdir(), 'hai-compare-'))
const baseline = join(work, 'js')
const candidate = join(work, 'rust')
const packages = join(baseline, 'packages')
const environment = { ...process.env, HAI_DOCKER_PROD_BUILD: 'false' }
const maxBuffer = 32 * 1024 * 1024

function copy(path, to) {
  cpSync(join(root, path), join(to, path), { recursive: true })
}

function build(directory) {
  // 同一份编译器、类型声明、驱动及依赖。各组在自己的目录生成 dist。
  symlinkSync(join(root, 'node_modules'), join(directory, 'node_modules'), 'junction')
  for (const file of ['tsconfig.json', 'packages/tsconfig.base.json', 'packages/tsup.base.ts'])
    copy(file, directory)
  for (const name of names) {
    const path = join('packages', name)
    const cwd = join(directory, path)
    const local = join(root, path, 'node_modules')
    if (existsSync(local))
      symlinkSync(local, join(cwd, 'node_modules'), 'junction')
    copy(join(path, 'tsup.config.ts'), directory)
    const require = createRequire(join(cwd, 'package.json'))
    const manifest = require.resolve('tsup/package.json')
    const cli = join(dirname(manifest), JSON.parse(readFileSync(manifest, 'utf8')).bin.tsup)
    execFileSync(process.execPath, [cli], { cwd, env: environment, stdio: 'inherit' })
  }
}

function compare(script, ...args) {
  const stdout = execFileSync(process.execPath, [
    join(here, script),
    packages,
    ...args,
  ], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...environment,
      HAI_BENCH_PACKAGES: join(candidate, 'packages'),
    },
  })
  process.stdout.write(stdout)
  return stdout
}

// 只汇总两组均完整的样本。独立进程的框架日志不进入统计。
function measure(rounds, ...flags) {
  const series = new Map()
  for (let sample = 0; sample < rounds; sample++) {
    let group
    for (const line of compare('bench.mjs', ...flags).split('\n')) {
      const version = /^Node \S+ (baseline|Rust)$/.exec(line)
      if (version) {
        group = version[1]
        continue
      }
      const operation = /^(\S+) (\d+) ns\/op$/.exec(line)
      if (operation)
        record(operation[1], group, Number(operation[2]), 'ns/op')
      if (line.startsWith('startup ')) {
        for (const [, key, value] of line.matchAll(/(\w+)=([\d.]+)/g)) {
          if (key === 'rss')
            record(key, group, Number(value) / 1024 ** 2, 'MiB')
          else
            record(key, group, Number(value), 'ms')
        }
      }
    }
  }
  if (!series.size)
    throw new Error('No benchmark results')
  function record(metric, group, value, unit) {
    const row = series.get(metric) ?? { baseline: [], Rust: [], unit }
    row[group].push(value)
    series.set(metric, row)
  }
  function median(values) {
    if (values.length !== rounds || !values.every(Number.isFinite))
      throw new Error('Incomplete benchmark pair')
    return values.sort((a, b) => a - b)[Math.floor(rounds / 2)]
  }
  return Array.from(series, ([name, row]) => {
    const js = median(row.baseline)
    const rust = median(row.Rust)
    return [
      name,
      row.unit,
      js.toFixed(2),
      rust.toFixed(2),
      (100 * (rust / js - 1)).toFixed(1),
    ].join('\t')
  })
}

try {
  mkdirSync(baseline)
  const source = execFileSync('git', [
    'archive',
    ref,
    ...names.map(name => `packages/${name}`),
  ], { cwd: root, maxBuffer })
  execFileSync('tar', ['xf', '-', '-C', baseline], { input: source })
  for (const name of names) {
    for (const file of [
      'src',
      'messages',
      'package.json',
      'tsconfig.json',
      'scripts',
    ]) {
      const path = join('packages', name, file)
      if (existsSync(join(root, path)))
        copy(path, candidate)
    }
  }
  for (const path of ['packages/wasm.ts', 'packages/wasm.node.ts', 'rust/bindings/generated'])
    copy(path, candidate)
  build(baseline)
  build(candidate)
  compare('size.mjs')
  const results = [
    ...measure(5),
    ...measure(9, '--startup'),
  ]
  process.stdout.write(['Metric\tUnit\tJS median\tRust median\tChange (%)', ...results, ''].join('\n'))
}
finally {
  rmSync(work, { recursive: true, force: true })
}
