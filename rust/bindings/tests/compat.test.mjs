/** 用构建后的包与独立原生程序对照，测试应用不安装 Rust 或额外绑定包。 */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { it } from 'vitest'
import { prepare, root } from './fixture.mjs'

function application(test, script) {
  const cwd = mkdtempSync(join(tmpdir(), 'hai-rust-'))
  try {
    prepare(cwd, script)
    test({
      cwd,
      encoding: 'utf8',
      env: { ...process.env, NODE_PATH: '' },
    })
  }
  finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

it('独立 Rust 与安装后 Node 的业务结果和错误码一致', () => {
  application((options) => {
    const rust = JSON.parse(execFileSync(join(root, 'rust/target/release/hai-pilot'), options))
    const output = execFileSync(process.execPath, ['consumer.mjs'], options)
    const line = output.split('\n').find(text => text.startsWith('RESULT '))
    assert.ok(line, 'Missing application result')
    assert.deepEqual(JSON.parse(line.slice(7)), rust)
  })
})

it('核对四组公开错误的完整名称、编号与 HTTP 状态', () => {
  application((options) => {
    const expected = JSON.parse(execFileSync(join(root, 'rust/target/release/error_codes'), options))
    const actual = execFileSync(process.execPath, ['--input-type=module', '-e', `
      import { HaiCommonError, HaiConfigError } from '@h-ai/core'
      import { HaiCacheError } from '@h-ai/cache'
      import { HaiReldbError } from '@h-ai/reldb'
      const groups = { HaiCommonError, HaiConfigError, HaiCacheError, HaiReldbError }
      const project = entries => Object.fromEntries(Object.entries(entries)
        .map(([name, error]) => [name, [error.code, error.httpStatus]]))
      process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(groups)
        .map(([name, entries]) => [name, project(entries)]))))
    `], options)
    assert.deepEqual(JSON.parse(actual), expected)
  })
})

it('浏览器条件入口同步运行 Rust，校验长输入和随机源边界', () => {
  application((options) => {
    execFileSync(process.execPath, [
      '--conditions=browser',
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict'
      import { core } from '@h-ai/core'
      assert.equal(core.id.isValidUUID(core.id.uuid()), true)
      assert.equal(core.auth.matchPermission('orders:read', ['orders:*']), true)
      assert.equal(core.auth.matchPermission('orders:read', ['order:*']), false)
      const session = await core.auth.verifySession(async () => core.ok({ userId: '1', data: { _tokenPair: {}, name: 'Ada' } }), '')
      assert.deepEqual(session.data.data, { name: 'Ada' })
      const anonymous = await core.auth.verifySession(async () => ({ success: false, error: { httpStatus: 401 } }), '')
      assert.equal(anonymous.success, true)
      assert.equal(anonymous.data, undefined)
      const unavailable = await core.auth.verifySession(async () => ({ success: false, error: { httpStatus: 503 } }), '')
      assert.equal(unavailable.error.httpStatus, 503)
      assert.equal(unavailable.error.code, 'hai:common:500')
      for (const prefix of ['', 'order_', 'user_', 'x_amz_', 'xamz', 'api_', 'one_time_', 'access_']) {
        for (const field of ['private_key', 'api_key', 'sessionid', 'code', 'id', 'secret', 'securitytoken', 'signature', 'value', 'ticket', 'key_id', 'otp', 'token_count', 'access_key_secret', 'password_hash', 'signing_key']) {
          const name = prefix + field
          assert.equal(core.sanitize.isSensitiveKey(name), core.sanitize.defaultSensitiveKeyRegex.test(name), name)
        }
      }
      for (const length of [0, 1, 65535, 65536, 65537, 131073]) {
        const id = core.id.generate(length)
        assert.equal(id.length, length)
        assert.equal(core.id.isValidNanoId(id, length), true)
        assert.equal(core.id.isValidNanoId(id + '!', length + 1), false)
        assert.equal(core.id.isValidNanoId(id + '!', length), false)
      }
      assert.equal(core.id.isValidNanoId('a'.repeat(65535) + '中', 65535), false)
    `,
    ], options)
  })
})

it('缺少 WASM 执行能力时明确失败，禁止切回 JS 业务实现', () => {
  application((options) => {
    for (const name of ['core', 'reldb', 'cache']) {
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
        globalThis.WebAssembly = undefined
        await import('@h-ai/${name}')
      `], options)
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /WASM|WebAssembly|Instance/)
    }
  })
})

it('预编译产物的 ABI 版本错误或缺失导出时拒绝加载', () => {
  application((options) => {
    // 每个模拟环境放在新进程里，不能影响其他用例或污染 Vitest 的全局对象。
    for (const version of [0, 1]) {
      execFileSync(process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict'
        const Instance = WebAssembly.Instance
        WebAssembly.Instance = class {
          constructor(module) {
            const valid = new Instance(module).exports
            this.exports = ${version} === 0
              ? { ...valid, abi: () => 0 }
              : { abi: valid.abi, memory: valid.memory }
          }
        }
        await assert.rejects(import('@h-ai/core'), /Incompatible hai WASM module/)
      `], options)
    }
  })
})

it('缺少 Map.getOrInsert 的宿主可保留引用、稀疏数组和重复值语义', () => {
  application((options) => {
    execFileSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict'
      import { core } from '@h-ai/core'
      delete Map.prototype.getOrInsert
      const first = { id: 1 }
      const second = { id: 1 }
      const items = [first, , first, second, -0, 0, NaN, NaN]
      const result = core.array.unique(items)
      assert.deepEqual(result, [first, undefined, second, 0, NaN])
      assert.equal(result[0], first)
      assert.equal(result[2], second)
      assert.equal(1 in items, false)
      assert.deepEqual(core.array.intersection(items, [first, undefined]), [first, first])
      assert.deepEqual(core.array.difference(items, [first, NaN]), [second, -0, 0])
    `], options)
  })
})

it('内存扩容、重入写入和重新初始化不会串用实例或缓冲区', () => {
  application((options) => {
    execFileSync(process.execPath, ['--input-type=module', '-e', `
      import assert from 'node:assert/strict'
      import { cache } from '@h-ai/cache'
      assert.ok((await cache.init({ type: 'memory' })).success)
      const old = cache.kv
      const text = '测🦀'.repeat(100000)
      const value = { toJSON() { void old.set('inner', 42); return { text } } }
      assert.ok((await old.set('outer', value)).success)
      assert.equal((await old.get('inner')).data, 42)
      assert.deepEqual((await old.get('outer')).data, { text })
      const circular = {}
      circular.loop = circular
      assert.equal((await old.set('outer', circular)).error.code, 'hai:cache:003')
      assert.deepEqual((await old.get('outer')).data, { text })
      await cache.close()
      assert.ok((await cache.init({ type: 'memory' })).success)
      assert.equal((await old.get('outer')).success, false)
      assert.equal((await cache.kv.get('outer')).data, null)
      await cache.close()
    `], options)
  })
})

it('同步及 Worker 连接复用预编译语句时核对 SQL 并重新绑定参数', () => {
  application((options) => {
    execFileSync(process.execPath, ['consumer.mjs'], options)
    execFileSync(process.execPath, ['--input-type=module', '-e', 'await import(\'./consumer.mjs\')'], options)
  }, 'worker.mjs')
})

it('浏览器没有 Node 内置解压器或原生 Base64 时也可同步加载', () => {
  application((options) => {
    execFileSync(process.execPath, [
      '--conditions=browser',
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict'
      const saved = globalThis.process
      try {
        globalThis.process = undefined
        Uint8Array.fromBase64 = undefined
        const { core } = await import('@h-ai/core')
        assert.equal(core.string.camelCase('hello-world'), 'helloWorld')
        assert.deepEqual(core.array.unique([3, 1, 3, 1, 7]), [3, 1, 7])
      } finally {
        globalThis.process = saved
      }
    `,
    ], options)
  })
})
