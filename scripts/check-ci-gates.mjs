/**
 * 比较 Vitest 实际收集的本地全量和 CI 矩阵，防止改名、移动或新增用例时重复、漏跑。
 * 在已安装依赖和容器运行时的工作区执行 pnpm exec node scripts/check-ci-gates.mjs。
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const cli = fileURLToPath(new URL('../packages/cli/', import.meta.url))
const { jobs } = parse(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'))

function collect(kind, stage) {
  const args = ['tests/run-scaffold-gates.mjs', '--list', '--json']
  if (kind === 'deploy')
    args.push('--deploy')
  if (stage)
    args.push(`--ci-group=${stage}`)
  const data = JSON.parse(execFileSync(process.execPath, args, {
    cwd: cli,
    encoding: 'utf8',
    timeout: 120_000,
    stdio: ['ignore', 'pipe', 'inherit'],
  }))
  if (!Array.isArray(data) || !data.length || data.some(item => !item.file || !item.name))
    throw new Error(`Empty or invalid test inventory for ${stage ?? kind}`)
  return data.map(item => `${relative(cli, item.file)} > ${item.name}`)
}

for (const kind of ['scaffold', 'deploy']) {
  const expected = collect(kind).sort()
  const stages = jobs[kind].strategy.matrix.stage
  const actual = stages.flatMap((stage) => {
    const cases = collect(kind, stage)
    process.stdout.write(`${stage}: ${cases.length} cases\n`)
    return cases
  }).sort()
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    const mismatch = actual.findIndex((entry, index) => entry !== expected[index])
    const position = mismatch < 0
      ? actual.length
      : mismatch
    throw new Error(`${kind} partition mismatch at ${position}: expected ${expected[position]}, got ${actual[position]}`)
  }
  process.stdout.write(`${kind}: all ${expected.length} cases preserved in ${stages.length} jobs.\n`)
}
