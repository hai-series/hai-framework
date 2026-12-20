/** 在临时副本中执行真实用例。每次只引入一个错误，避免把其它失败当成回归保护。 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const behavior = 'tests/skill-behavior.test.ts'
const transport = 'tests/skill-transport.test.ts'
const mobile = 'templates/skills/hai-capacitor/reference.md'
const serv = 'templates/skills/hai-serv/reference.md'
const cases = [
  {
    file: behavior,
    title: /文章分页按请求的页码/,
    source: 'templates/skills/hai-app-create/reference.md',
    from: 'articles.findPage({ pagination: params })',
    to: 'articles.findPage({ pagination: { page: 1, pageSize: 10 } })',
    reason: /pagination metadata or item count/,
  },
  {
    file: behavior,
    title: /文章分页按请求的页码/,
    source: 'templates/skills/hai-app-create/reference.md',
    from: 'core.ok({ ...page.data, items: items.data })',
    to: 'core.ok({ ...page.data, items: items.data.map(item => ({ ...item, id: \'a\' })) })',
    reason: /pagination records must be distinct/,
  },
  {
    file: behavior,
    title: /文章分页按请求的页码/,
    source: behavior,
    from: 'beforeEach(isolateConfig)',
    to: '',
    env: { HAI_CORE_ENV: 'production' },
    reason: /article in-memory database initialization.*false to be true/,
  },
  {
    file: behavior,
    title: /内存夹具隔离宿主生产标记 NODE_ENV/,
    source: 'tests/skill-runtime.ts',
    from: 'vi.stubEnv(\'NODE_ENV\', \'test\')',
    to: '',
    reason: /fixture still requires shared state.*true to be false/,
  },
  {
    file: behavior,
    title: /内存夹具隔离宿主生产标记 HAI_CORE_ENV/,
    source: 'tests/skill-runtime.ts',
    from: 'key.startsWith(\'HAI_\')',
    to: '(key !== \'HAI_CORE_ENV\' && key.startsWith(\'HAI_\'))',
    reason: /fixture still requires shared state.*true to be false/,
  },
  {
    file: transport,
    title: /原生环境 true，限流 true/,
    source: mobile,
    from: 'baseUrl: apiBase,',
    to: 'baseUrl: apiBase.replace(\':7319/\', \':1/\'),',
    reason: /login API origin.*localhost:1'.*localhost:7319/,
  },
  {
    file: transport,
    title: /原生环境 false，限流 true/,
    source: mobile,
    from: 'baseUrl: apiBase,',
    to: 'baseUrl: apiBase.replace(\'/shop/api/v2\', \'/api/v1\'),',
    reason: /login API path.*\/api\/v1\/auth\/login.*\/shop\/api\/v2\/auth\/login/,
  },
  {
    file: transport,
    title: /原生环境 false，限流 true/,
    source: serv,
    from: '\n  store: core.access.createCacheRateLimitStore(cache, { namespace: \'orders\', allowMemory: true })',
    to: '\n  store: core.access.createCacheRateLimitStore(cache, { namespace: \'orders\' })',
    reason: /login status and rate limit.*503/,
  },
  {
    file: transport,
    title: /serv 示例 const .*在开发环境计数/,
    source: serv,
    from: '\n      store: core.access.createCacheRateLimitStore(cache, { namespace: \'orders\', allowMemory: true })',
    to: '\n      store: core.access.createCacheRateLimitStore(cache, { namespace: \'orders\' })',
    reason: /first request with development cache.*503/,
  },
  {
    file: 'scripts/tests/check-skill-contracts.test.mjs',
    title: /excludes YAML metadata .*#setup-1 with 1 headings/,
    source: 'scripts/check-skill-contracts.mjs',
    from: 'marked.lexer(body)',
    to: 'marked.lexer(content)',
    reason: /anchors must come from Markdown body: expected \[\]/,
  },
]

function selectedTest(target, { exit, report }, failed) {
  assert.equal(exit, failed ? 1 : 0, 'Unexpected Vitest exit status')
  assert.equal(report.success, !failed)
  assert.equal(report.numFailedTests, failed ? 1 : 0)
  assert.equal(report.numPassedTests, failed ? 0 : 1)
  assert.equal(report.testResults.length, 1)
  const [suite] = report.testResults
  assert.equal(suite.name, target.file)
  assert.equal(suite.status, failed ? 'failed' : 'passed')
  const active = suite.assertionResults.filter(test => test.status !== 'skipped')
  assert.equal(active.length, 1)
  assert.equal(active[0].status, suite.status)
  assert.match(active[0].fullName, target.title)
  return active[0]
}

export function verifyOutcome(target, baseline, changed) {
  const control = selectedTest(target, baseline, false)
  const failed = selectedTest(target, changed, true)
  assert.equal(failed.fullName, control.fullName)
  assert.equal(failed.failureMessages.length, 1)
  const [diagnostic] = failed.failureMessages
  const [summary] = diagnostic.split('\n')
  assert.match(summary, /^AssertionError:/)
  assert.match(summary, target.reason)
}

async function run(dir, target) {
  const runner = fileURLToPath(new URL('vitest.mjs', import.meta.resolve('vitest/package.json')))
  const output = join(dir, 'report.json')
  await rm(output, { force: true })
  // 即使故意撤掉隔离钩子，子进程也只接收本样本所需的框架环境变量。
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('HAI_')))
  const result = spawnSync(process.execPath, [
    runner,
    'run',
    target.file,
    '-t',
    target.title.source,
    '--reporter=json',
    `--outputFile=${output}`,
  ], {
    cwd: dir,
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      ...env,
      ...target.env,
    },
  })
  if (result.error)
    throw result.error
  assert.doesNotMatch(result.stderr + result.stdout, /unhandled (?:error|rejection)|uncaught exception/iu)
  const report = JSON.parse(await readFile(output, 'utf8'))
  for (const suite of report.testResults)
    suite.name = relative(dir, suite.name).replaceAll('\\', '/')
  return { exit: result.status, report }
}

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const cli = join(root, 'packages/cli')
  const dir = await mkdtemp(join(cli, '.tmp-skill-regressions-'))
  try {
    for (const path of [
      behavior,
      transport,
      'tests/skill-example.ts',
      'tests/skill-runtime.ts',
      'templates/skills',
      'templates/apps/api/apps/{{projectName}}-serv/config',
      'scripts/check-skill-contracts.mjs',
      'scripts/tests/check-skill-contracts.test.mjs',
    ]) {
      await cp(join(path.startsWith('scripts/')
        ? root
        : cli, path), join(dir, path), { recursive: true })
    }
    for (const target of cases) {
      const path = join(dir, target.source)
      const original = await readFile(path, 'utf8')
      const content = original.replaceAll('\r\n', '\n')
      assert.equal(content.split(target.from).length, 2, `Expected one mutation site in ${target.source}`)
      const baseline = await run(dir, target)
      await writeFile(path, content.replace(target.from, target.to))
      const changed = await run(dir, target)
      await writeFile(path, original)
      verifyOutcome(target, baseline, changed)
      process.stdout.write(`Verified ${target.source} — ${target.title.source} — ${target.reason.source}\n`)
    }
  }
  finally {
    await rm(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main()
