/** 用独立进程测量发布包。可选参数为含三个旧版包的对照目录。 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { prepare } from './tests/fixture.mjs'

const startup = process.argv.includes('--startup')
const baseline = process.argv.slice(2).find(arg => arg !== '--startup')

function run(label, packages) {
  const cwd = mkdtempSync(join(tmpdir(), 'hai-bench-'))
  try {
    prepare(cwd, startup ? 'startup.mjs' : 'operations.mjs', packages)
    process.stdout.write(`Node ${process.version} ${label}\n`)
    execFileSync(process.execPath, ['consumer.mjs'], {
      cwd,
      stdio: 'inherit',
      env: { ...process.env, NODE_PATH: '' },
    })
  }
  finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
if (baseline)
  run('baseline', resolve(baseline))
run('Rust', process.env.HAI_BENCH_PACKAGES)
