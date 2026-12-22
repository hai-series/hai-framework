/** 汇总构建产物。只计一次磁盘文件，运行码包含全部内联 WASM，按文件独立 gzip。 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { gzipSync } from 'node:zlib'
import { root } from './tests/fixture.mjs'

function report(directory) {
  const rows = {}
  const total = { dist: 0, runtime: 0, gzip: 0 }
  for (const name of ['core', 'reldb', 'cache']) {
    const dist = join(directory, name, 'dist')
    const row = { dist: 0, runtime: 0, gzip: 0 }
    for (const path of readdirSync(dist, { recursive: true })) {
      const file = join(dist, path)
      const info = statSync(file)
      if (!info.isFile())
        continue
      row.dist += info.size
      if (/\.m?js$/.test(path)) {
        row.runtime += info.size
        row.gzip += gzipSync(readFileSync(file)).length
      }
    }
    rows[name] = row
    for (const key of Object.keys(total))
      total[key] += row[key]
  }
  return { ...rows, total }
}

if (process.argv[2])
  process.stdout.write(`baseline ${JSON.stringify(report(resolve(process.argv[2])))}\n`)
process.stdout.write(`Rust ${JSON.stringify(report(process.env.HAI_BENCH_PACKAGES ?? join(root, 'packages')))}\n`)
