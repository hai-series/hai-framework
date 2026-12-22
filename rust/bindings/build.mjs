import { Buffer } from 'node:buffer'
/** 从仓库根目录运行 node rust/bindings/build.mjs。产物随 npm 包内联，消费方不执行 Cargo。 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

import { fileURLToPath } from 'node:url'
import { brotliCompressSync, deflateRawSync } from 'node:zlib'
import binaryen from 'binaryen'

// 编译期去掉不可达路径、合并函数。每次释放 Binaryen 的临时堆，不引入运行期编译器。
function optimize(source) {
  const module = binaryen.readBinary(source)
  try {
    // 限定为 rustc 的 wasm32-unknown-unknown 目标特性，避免优化器引入实验性指令。
    const features = binaryen.Features
    module.setFeatures(features.BulkMemory | features.BulkMemoryOpt | features.Multivalue
      | features.MutableGlobals | features.NontrappingFPToInt | features.ReferenceTypes | features.SignExt)
    binaryen.setOptimizeLevel(2)
    binaryen.setShrinkLevel(2)
    module.optimize()
    const result = Buffer.from(module.emitBinary())
    if (!module.validate() || !WebAssembly.validate(result))
      throw new Error('Invalid WASM artifact')
    return result
  }
  finally {
    module.dispose()
  }
}

const workspace = fileURLToPath(new URL('../', import.meta.url))
const output = join(workspace, 'bindings', 'generated')
const target = 'wasm32-unknown-unknown'
const check = process.argv.includes('--check')
mkdirSync(output, { recursive: true })
for (const module of [
  'core',
  'reldb',
  'cache',
  'memory',
  'sql',
  'text',
  'control',
]) {
  // 短输入的高频校验保留速度优先的代码布局，较大模块进一步压缩体积。
  const level = ['core', 'cache', 'reldb', 'memory'].includes(module)
    ? 's'
    : 'z'
  execFileSync('cargo', [
    'build',
    '--locked',
    '--profile',
    'wasm',
    '--target',
    target,
    '--target-dir',
    join(workspace, 'target'),
    '-p',
    'hai-wasm',
    '--features',
    module,
  ], {
    cwd: workspace,
    stdio: 'inherit',
    env: { ...process.env, CARGO_PROFILE_WASM_OPT_LEVEL: level },
  })
  const first = optimize(readFileSync(join(workspace, 'target', target, 'wasm/hai_wasm.wasm')))
  // 大模块在重新编码后还能合并相同的函数体。小模块跳过第二轮。
  const bytes = ['memory', 'sql', 'text'].includes(module)
    ? optimize(first)
    : first
  const artifact = join(output, `${module}.json`)
  // 在 Redis 内提交的原子操作与 Rust 原生后端共用一份 Lua 源码。
  const scripts = module === 'cache'
    ? Object.fromEntries(['cas', 'lock', 'append', 'read'].map(name =>
        [
          name,
          readFileSync(join(workspace, 'cache', 'src', 'providers', 'redis', `${name}.lua`), 'utf8'),
        ]))
    : undefined
  const data = `${JSON.stringify({
    scripts,
    lockPrefix: module === 'cache'
      ? readFileSync(join(workspace, 'cache', 'src', 'lock_prefix.txt'), 'utf8').trimEnd()
      : undefined,
    patterns: module === 'text'
      ? Object.fromEntries(['credential', 'key', 'url'].map(name => [
          name,
          readFileSync(join(workspace, 'core', 'src', `${name}.regex`), 'utf8').trim(),
        ]))
      : undefined,
    wasm: (['memory', 'sql', 'control'].includes(module)
      ? brotliCompressSync(bytes)
      : module === 'text'
        ? deflateRawSync(bytes, { level: 9 })
        : bytes).toString('base64'),
  })}\n`
  if (check) {
    if (data !== readFileSync(artifact, 'utf8'))
      throw new Error(`Stale WASM artifact for ${module}`)
  }
  else {
    writeFileSync(artifact, data)
  }
  process.stdout.write(`${module} ${bytes.length} bytes\n`)
}
