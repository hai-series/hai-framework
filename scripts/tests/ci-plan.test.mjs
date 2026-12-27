import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { assertChecksPassed, assertLeakScanPassed, baselineFromChecks, canReuseStage, createStageProof, environmentFingerprint, stageFingerprint, stageIds } from '../../.github/scripts/ci-plan.mjs'

const base = [
  {
    path: 'packages/ui/src/button.ts',
    mode: '100644',
    object: 'a'.repeat(40),
  },
  {
    path: 'apps/admin-console/e2e/ui-gallery-scenes.spec.ts',
    mode: '100644',
    object: 'b'.repeat(40),
  },
  {
    path: 'apps/h5-app/e2e/app.spec.ts',
    mode: '100644',
    object: 'c'.repeat(40),
  },
  {
    path: '.github/workflows/ci.yml',
    mode: '100644',
    object: 'd'.repeat(40),
  },
  {
    path: 'packages/cli/tests/run-scaffold-gates.mjs',
    mode: '100644',
    object: 'e'.repeat(40),
  },
]
function change(path) {
  return base.map(file => file.path === path
    ? {
        ...file,
        object: 'f'.repeat(40),
      }
    : file)
}
const fingerprint = stageFingerprint('unit', base)
const identity = {
  event: 'push',
  ref: 'refs/heads/main',
  repository: 'hai-series/hai-framework',
  sha: '1'.repeat(40),
  runId: 123,
  environment: 'e'.repeat(64),
}
const proof = () => createStageProof({ ...identity, stage: 'unit', fingerprint })
function reusable(overrides) {
  return canReuseStage({
    ...identity,
    stage: 'unit',
    fingerprint,
    baseline: {
      sha: identity.sha,
      stages: ['unit'],
    },
    cacheHit: true,
    force: false,
    proof: proof(),
    ...overrides,
  })
}

describe('ci 阶段输入与独立结果复用', () => {
  it('显式容器引擎进入 Turbo 测试环境与缓存身份', () => {
    const config = JSON.parse(readFileSync(new URL('../../turbo.json', import.meta.url), 'utf8'))
    for (const task of ['test', 'test:e2e'])
      expect(config.tasks[task].env).toContain('HAI_TEST_CONTAINER_ENGINE')
  })

  it('仅改 Admin 浏览器用例不使单元、类型与其他浏览器结果失效', () => {
    const updated = change('apps/admin-console/e2e/ui-gallery-scenes.spec.ts')
    for (const stage of [
      'unit',
      'typecheck',
      'contracts',
      'scaffold',
      'sdk',
      'deploy',
      'browser-h5-app',
    ])
      expect(stageFingerprint(stage, updated)).toBe(stageFingerprint(stage, base))
    for (const stage of ['lint', 'browser-admin-console'])
      expect(stageFingerprint(stage, updated)).not.toBe(stageFingerprint(stage, base))
  })

  it('agent 浏览器用例的变化使两个分片都重新验证', () => {
    const files = [
      ...base,
      {
        path: 'apps/agent/e2e/workbench.spec.ts',
        mode: '100644',
        object: 'e'.repeat(40),
      },
    ]
    for (const stage of ['browser-agent', 'browser-agent-shard-2'])
      expect(stageFingerprint(stage, files)).not.toBe(stageFingerprint(stage, base))
    expect(stageFingerprint('unit', files)).toBe(fingerprint)
  })

  it.each([
    'packages/ui/src/button.ts',
    '.github/workflows/ci.yml',
    'packages/cli/tests/run-scaffold-gates.mjs',
  ])('公共实现或流水线变化使所有检查失效：%s', (path) => {
    for (const stage of stageIds)
      expect(stageFingerprint(stage, change(path))).not.toBe(stageFingerprint(stage, base))
  })

  it.each([
    '.agents/skills/hai-module-create/reference.md',
    'scripts/check-module-jsdoc.mjs',
  ])('修改 CLI 跨目录读取的 %s 同时影响 Turbo 测试和单元阶段的复用', (path) => {
    const config = JSON.parse(readFileSync(new URL('../../packages/cli/turbo.json', import.meta.url), 'utf8'))
    expect(config.tasks.test.inputs).toContain(`$TURBO_ROOT$/${path}`)
    const files = [
      ...base,
      {
        path,
        mode: '100644',
        object: 'e'.repeat(40),
      },
    ]
    expect(stageFingerprint('unit', files)).not.toBe(fingerprint)
  })

  it('未知应用、共享 helper 和新增文件保守纳入验证，不按名称猜测无影响', () => {
    for (const path of ['apps/new-app/e2e/flow.spec.ts', 'apps/admin-console/e2e/helpers.ts', 'pnpm-lock.yaml']) {
      expect(stageFingerprint('unit', [
        ...base,
        {
          path,
          mode: '100644',
          object: 'e'.repeat(40),
        },
      ])).not.toBe(fingerprint)
    }
  })

  it('文件顺序不影响指纹，路径、内容及可执行权限变化均使结果失效', () => {
    expect(stageFingerprint('unit', [...base].reverse())).toBe(fingerprint)
    for (const altered of [
      { path: 'packages/ui/src/renamed.ts' },
      { mode: '100755' },
      {
        object: 'e'.repeat(40),
      },
    ]) {
      expect(stageFingerprint('unit', [
        {
          ...base[0],
          ...altered,
        },
        ...base.slice(1),
      ])).not.toBe(fingerprint)
    }
    expect(() => stageFingerprint('unknown', base)).toThrow()
  })

  it('独立通过记录可复用，不要求该轮其他阶段也成功', () => {
    expect(reusable()).toBe(true)
  })

  it.each([
    { event: 'pull_request', ref: 'refs/pull/2/merge' },
    { ref: 'refs/heads/feature' },
    { force: true },
    { cacheHit: false },
    { proof: null },
    { proof: {} },
    {
      fingerprint: '2'.repeat(64),
    },
    { repository: 'other/repository' },
    {
      environment: '3'.repeat(64),
    },
    { baseline: null },
    {
      baseline: {
        sha: '2'.repeat(40),
        stages: ['unit'],
      },
    },
  ])('不可信来源、强制全量或缺失证据必须重新运行：%j', (overrides) => {
    expect(reusable(overrides)).toBe(false)
  })

  it('拒绝另一阶段、过期格式和不完整的来源记录', () => {
    for (const altered of [
      { stage: 'lint' },
      { schema: 0 },
      { runId: 0 },
      { sha: 'invalid' },
      { event: 'pull_request' },
    ]) {
      expect(reusable({
        proof: {
          ...proof(),
          ...altered,
        },
      })).toBe(false)
    }
    expect(() => createStageProof({
      ...identity,
      event: 'pull_request',
      stage: 'unit',
      fingerprint,
    })).toThrow()
  })
})

describe('ci 基线最新检查', () => {
  const check = {
    head_sha: identity.sha,
    app: { slug: 'github-actions' },
    name: 'Unit and container tests / Check unit',
    status: 'completed',
    conclusion: 'success',
  }
  const baseline = overrides => baselineFromChecks(identity.sha, {
    total_count: 1,
    check_runs: [
      {
        ...check,
        ...overrides,
      },
    ],
  })

  it('只复用上次main头的独立成功阶段', () => {
    expect(reusable({
      baseline: baseline(),
    })).toBe(true)
  })

  it.each([
    'failure',
    'cancelled',
    'skipped',
    'timed_out',
  ])('最新%s不能被旧缓存通过遮蔽', (conclusion) => {
    expect(reusable({
      baseline: baseline({ conclusion }),
    })).toBe(false)
  })

  it('检查未完成、来自其他应用或来源不匹配时重新执行', () => {
    for (const invalid of [
      { status: 'in_progress' },
      {
        app: { slug: 'other' },
      },
      {
        head_sha: '2'.repeat(40),
      },
    ]) {
      expect(reusable({
        baseline: baseline(invalid),
      })).toBe(false)
    }
  })

  it('aPI缺少完整证据时不复用', () => {
    for (const body of [
      null,
      { total_count: 100, check_runs: [] },
      {
        total_count: 2,
        check_runs: [check],
      },
    ]) {
      expect(reusable({
        baseline: baselineFromChecks(identity.sha, body),
      })).toBe(false)
    }
  })

  it('传递复用结果时保留原始执行来源', () => {
    const original = proof()
    const carried = createStageProof({
      ...identity,
      sha: '2'.repeat(40),
      runId: 456,
      stage: 'unit',
      fingerprint,
      executionSha: original.sha,
      executionRunId: original.runId,
    })
    expect(carried.sha).toBe('2'.repeat(40))
    expect(carried.executionSha).toBe(original.sha)
    expect(carried.executionRunId).toBe(123)
  })
})

describe('ci 环境边界', () => {
  const environment = {
    os: 'Linux',
    arch: 'X64',
    imageOS: 'ubuntu24',
    imageVersion: '20261029.1',
    nodeVersion: 'v24.22.1',
    day: '2026-10-29',
  }
  it.each([
    'arch',
    'imageVersion',
    'nodeVersion',
    'day',
  ])('环境或日期变化不能复用：%s', (field) => {
    expect(environmentFingerprint({ ...environment, [field]: 'changed' })).not.toBe(environmentFingerprint(environment))
  })
  it('缺失环境身份时不生成可复用键', () => {
    expect(environmentFingerprint({ ...environment, imageVersion: undefined })).toBeNull()
  })
})

describe('ci 最终汇总守卫', () => {
  const success = () => Object.fromEntries([
    'plan',
    'build',
    'lint',
    'typecheck',
    'contracts',
    'unit',
    'unit_suites',
    'scaffold',
    'sdk',
    'deploy',
    'browsers',
    'startup',
    'windows',
  ].map(stage => [
    stage,
    { result: 'success' },
  ]))

  it('所有必需阶段成功才允许发布', () => {
    expect(() => assertChecksPassed(success())).not.toThrow()
  })

  it.each(['failure', 'cancelled', 'skipped'])('不能把 %s 当作通过', (result) => {
    expect(() => assertChecksPassed({
      ...success(),
      unit: { result },
    })).toThrow('unit')
  })

  it('缺少必需阶段时拒绝放行', () => {
    const results = success()
    delete results.deploy
    expect(() => assertChecksPassed(results)).toThrow('deploy')
  })

  it('后来加入的阶段失败也不能被旧必需列表忽略', () => {
    expect(() => assertChecksPassed({
      ...success(),
      newGate: { result: 'failure' },
    })).toThrow('newGate')
  })
})

describe('ci 发布扫描门禁', () => {
  const scan = {
    head_sha: identity.sha,
    name: 'Scan Changed Content',
    app: { slug: 'github-actions' },
    status: 'completed',
    conclusion: 'success',
  }
  const body = altered => ({
    total_count: 1,
    check_runs: [
      {
        ...scan,
        ...altered,
      },
    ],
  })

  it('同一提交扫描成功才允许发布', () => {
    expect(() => assertLeakScanPassed(identity.sha, body())).not.toThrow()
  })
  it.each([
    { conclusion: 'failure' },
    { conclusion: 'cancelled' },
    { status: 'in_progress' },
    {
      head_sha: '2'.repeat(40),
    },
    {
      app: { slug: 'other' },
    },
  ])('拒绝失败、未完成或不匹配的扫描 %j', (altered) => {
    expect(() => assertLeakScanPassed(identity.sha, body(altered))).toThrow()
  })
  it('扫描缺失或列表不完整不能视为通过', () => {
    expect(() => assertLeakScanPassed(identity.sha, { total_count: 0, check_runs: [] })).toThrow()
    expect(() => assertLeakScanPassed(identity.sha, {
      ...body(),
      total_count: 2,
    })).toThrow()
  })
})

describe('ci 真实workflow依赖图', () => {
  const workflow = parse(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'))
  const stage = parse(readFileSync(new URL('../../.github/workflows/ci-stage.yml', import.meta.url), 'utf8'))

  it('构建与lint独立，单元与重型E2E可在独立runner并行', () => {
    expect(workflow.jobs.build.needs).toBe('plan')
    expect(workflow.jobs.lint.needs).toBe('plan')
    expect(workflow.jobs.unit.needs).toEqual(['plan', 'build'])
    for (const job of [
      'scaffold',
      'sdk',
      'deploy',
      'browsers',
      'startup',
    ]) {
      expect(workflow.jobs[job].needs).toEqual(expect.arrayContaining([
        'build',
        'lint',
        'typecheck',
        'contracts',
      ]))
      expect(workflow.jobs[job].needs).not.toContain('unit')
      expect(workflow.jobs[job].uses).toBe('./.github/workflows/ci-stage.yml')
    }
    expect(workflow.jobs.windows['runs-on']).toBe('windows-latest')
    expect(workflow.jobs.windows.steps.some(step => step.run?.includes('ai-acp-process.test.ts'))).toBe(true)
    expect(workflow.jobs.windows.steps.some(step => step.run?.includes('storage-local-boundaries.test.ts'))).toBe(true)
    expect(workflow.jobs.windows.steps.some(step => step.run?.includes('storage-local-metadata.test.ts'))).toBe(true)
    expect(workflow.jobs.windows.steps.some(step => step.run?.includes('deploy-test-command.test.ts'))).toBe(true)
    expect(workflow.jobs.quality.needs).toContain('windows')
    expect(workflow.jobs.browsers.strategy['fail-fast']).toBe(false)
  })

  it('在 Windows 使用根脚本配置执行启动 Job、托管运行器与默认启动回归', () => {
    const startup = workflow.jobs.windows.steps.find(step => step.run?.includes('scripts/tests/startup-process.test.mjs'))
    expect(startup?.run).toContain('pnpm exec vitest run --config scripts/vitest.config.ts')
    for (const file of [
      'startup-process',
      'run-e2e',
      'startup-baseline',
    ])
      expect(startup.run).toContain(`scripts/tests/${file}.test.mjs`)
  })

  it('浏览器矩阵覆盖全部已登记应用，最终汇总与发布没有绕过阶段', () => {
    const applications = readdirSync('apps', { withFileTypes: true }).filter(entry => entry.isDirectory()).filter((entry) => {
      const manifest = JSON.parse(readFileSync(`apps/${entry.name}/package.json`, 'utf8'))
      return manifest.scripts?.dev && (manifest.scripts.start || manifest.scripts.preview)
    }).map(entry => `startup-${entry.name}`).sort()
    expect(stageIds.filter(id => id.startsWith('startup-')).sort()).toEqual(applications)
    const browsers = workflow.jobs.browsers
    const browserMatrix = browsers.strategy.matrix.include
    expect(browserMatrix.map(({ app, check }) => `browser-${check ?? app}`).sort()).toEqual(stageIds.filter(id => id.startsWith('browser-')).sort())
    expect(browserMatrix.filter(({ app }) => app === 'agent')).toEqual([
      { app: 'agent', shard: '1/2' },
      { app: 'agent', check: 'agent-shard-2', shard: '2/2' },
    ])
    expect(browsers.with.command).toContain('format(\'--shard={0}\', matrix.shard)')
    expect(workflow.jobs.startup.strategy.matrix.app.map(app => `startup-${app}`).sort()).toEqual(stageIds.filter(id => id.startsWith('startup-')).sort())
    const results = Object.fromEntries(workflow.jobs.quality.needs.map(job => [
      job,
      { result: 'success' },
    ]))
    expect(() => assertChecksPassed(results)).not.toThrow()
    expect(workflow.jobs.quality.if).toBe('always()')
    expect(workflow.jobs.release.needs).toBe('quality')
    expect(workflow.jobs.startup.with.browser).toContain('matrix.app !=')
    expect(workflow.jobs.startup.with.browser).toContain('api-service')
    const evidence = stage.jobs.check.steps.find(step => step.uses?.startsWith('actions/upload-artifact@') && step.with.path?.includes('error-context.md'))
    expect(evidence.with.path).toContain('apps/*/test-results/**/startup*.json')
    expect(evidence.with.path).toContain('apps/*/test-results/**/startup*.log')
    expect(evidence.if).toContain('startsWith(inputs.stage, \'startup-\')')
  })

  it.runIf(process.platform === 'linux')('预装 Chrome 冷启动超时后先复测现有浏览器，避免直接触发系统安装', () => {
    const prepare = stage.jobs.check.steps.find(step => step.name === 'Prepare Chrome for browser tests')
    const cwd = mkdtempSync(join(tmpdir(), 'hai-chrome-probe-'))
    try {
      // 执行工作流原脚本，用临时 pnpm 模拟第一次启动超时、第二次启动成功。
      writeFileSync(join(cwd, 'pnpm'), `#!/bin/sh
case "$*" in
  *"playwright install"*) echo install ;;
  *"exec node"*) echo probe; test -f warm || { touch warm; exit 124; } ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 })
      const output = execFileSync('bash', ['-e', '-c', prepare.run], {
        cwd,
        env: { ...process.env, PATH: `${cwd}:${process.env.PATH}` },
        encoding: 'utf8',
      })
      expect(output.trim().split('\n')).toEqual(['probe', 'probe'])
    }
    finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  it.runIf(process.platform === 'linux')('固定镜像只在缺失时拉取，临时错误有限重试，最终检查失败仍阻断', () => {
    const images = stage.jobs.check.steps.find(step => step.name === 'Prepare fixed external middleware images')
    expect(images.if).toContain('browser-admin-console')
    const cwd = mkdtempSync(join(tmpdir(), 'hai-ci-images-'))
    try {
      // 在隔离的 Bash 进程中执行工作流原命令，不访问镜像仓库或宿主 Docker。
      writeFileSync(join(cwd, 'docker'), `#!/bin/sh
echo "$*" >> calls
if [ "$1" = image ]; then
  if [ "$MODE" = cached ] || { [ -f pulled ] && [ "$MODE" != invalid ]; }; then
    echo sha256:ready
    exit 0
  fi
  if [ "$MODE" = offline ]; then echo 'Cannot connect to the Docker daemon' >&2; exit 1; fi
  echo "Error response from daemon: No such image: $3" >&2
  exit 1
fi
if [ "$MODE" = denied ]; then echo 'unauthorized: authentication required' >&2; exit 1; fi
if [ "$MODE" = outage ] || { [ "$MODE" = recover ] && [ ! -f first ]; }; then
  touch first
  echo 'TLS handshake timeout' >&2
  exit 1
fi
touch pulled
`, { mode: 0o755 })
      writeFileSync(join(cwd, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      for (const [mode, pulls, success] of [
        ['cached', 0, true],
        ['offline', 0, false],
        ['recover', 2, true],
        ['outage', 3, false],
        ['denied', 1, false],
        ['invalid', 1, false],
      ]) {
        rmSync(join(cwd, 'pulled'), { force: true })
        writeFileSync(join(cwd, 'calls'), '')
        const result = spawnSync('bash', ['-e', '-c', images.run], {
          cwd,
          env: {
            ...process.env,
            PATH: `${cwd}:${process.env.PATH}`,
            CI_STAGE: 'browser-admin-console',
            MODE: mode,
          },
          timeout: 5000,
        })
        expect(result.status, mode).toBe(success ? 0 : 1)
        const calls = readFileSync(join(cwd, 'calls'), 'utf8').trim().split('\n')
        expect(calls.filter(line => line.startsWith('pull ')), mode).toEqual(Array.from({ length: pulls }).fill('pull docker.io/osixia/openldap:1.5.0'))
        if (success || mode === 'invalid')
          expect(calls.at(-1), mode).toContain('image inspect')
      }
    }
    finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })

  it('调度器在独立 PostgreSQL 验证后才记录成功，桌面打包前执行 Rust 测试', () => {
    const steps = stage.jobs.check.steps
    const images = steps.find(step => step.name === 'Prepare fixed external middleware images')
    expect(images.if).toContain('inputs.stage == \'unit-data\'')
    expect(images.if).toContain('inputs.stage == \'deploy\'')
    expect(images.run).toContain('docker.io/library/postgres:16.15-alpine')
    expect(images.run).toContain('docker pull "$image"')
    expect(steps.indexOf(images)).toBeLessThan(steps.findIndex(step => step.name === 'Execute verification'))
    const pg = steps.find(step => step.name === 'Verify scheduler coordination on isolated PostgreSQL')
    expect(pg.if).toBe('steps.proof.outputs.run == \'true\' && inputs.stage == \'unit-data\'')
    expect(pg.run).toContain('export HAI_SCHEDULER_TEST_POSTGRES=')
    expect(pg.run).toContain('--no-file-parallelism tests/scheduler-definition-postgres.test.ts tests/scheduler-multinode.test.ts')
    expect(steps.indexOf(pg)).toBeLessThan(steps.findIndex(step => step.name === 'Record verified stage result'))
    const native = parse(readFileSync(new URL('../../.github/workflows/native.yml', import.meta.url), 'utf8')).jobs.package.steps
    const rust = native.findIndex(step => step.run?.startsWith('cargo test '))
    expect(rust).toBeGreaterThanOrEqual(0)
    expect(native[rust].if).toBe('matrix.platform == \'windows\'')
    expect(rust).toBeLessThan(native.findIndex(step => step.name === 'Package Windows NSIS installer'))
  })

  it('浏览器验证先启动 Chrome，安装后仍须通过同一探测', () => {
    const steps = stage.jobs.check.steps
    const prepare = steps.find(step => step.name === 'Prepare Chrome for browser tests')
    expect(prepare.if).toBe('steps.proof.outputs.run == \'true\' && inputs.browser')
    expect(prepare.run).toContain('chromium.launch({ channel: \'chrome\'')
    expect(prepare.run).toContain('if chrome_ready; then')
    expect(prepare.run.indexOf('if chrome_ready; then')).toBeLessThan(prepare.run.indexOf('playwright install'))
    expect(prepare.run).toContain('playwright install --with-deps chrome && chrome_ready; then')
    expect(steps.indexOf(prepare)).toBeLessThan(steps.findIndex(step => step.name === 'Execute verification'))
  })

  it('通过记录精确恢复，写入限定可信main，命令失败不写入记录', () => {
    const steps = stage.jobs.check.steps
    const restore = steps.find(step => step.id === 'proof_cache')
    expect(restore.with['restore-keys']).toBeUndefined()
    expect(restore.if).toContain('github.event_name == \'push\'')
    expect(stage.jobs.check.env.CI_BASE_SHA).toContain('fromJSON(inputs.baseline).sha')
    expect(restore.if).toContain('env.CI_BASE_SHA != \'\'')
    expect(restore.with.key).toContain('env.CI_BASE_SHA')
    const save = steps.find(step => step.uses?.startsWith('actions/cache/save@'))
    expect(save.if).toContain('success()')
    expect(save.if).toContain('github.ref == \'refs/heads/main\'')
    expect(steps.findIndex(step => step.name === 'Execute verification')).toBeLessThan(steps.indexOf(save))
    expect(restore.with.key).toContain('steps.environment.outputs.fingerprint')
  })
})

describe('native delivery 触发范围', () => {
  it('main 推送与 PR 共用原生构建输入的路径筛选，并保留手工触发', () => {
    const { on: triggers } = parse(readFileSync(new URL('../../.github/workflows/native.yml', import.meta.url), 'utf8'))
    expect(triggers).toHaveProperty('workflow_dispatch')
    expect(triggers.push).toEqual({
      branches: ['main'],
      paths: triggers.pull_request.paths,
    })
    expect(triggers.push.paths).toEqual(expect.arrayContaining([
      'apps/desktop-app/**',
      'apps/mobile-app/**',
      'apps/api-service-contract/**',
      'packages/**',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      '.github/workflows/native.yml',
    ]))
  })
})

it('分组矩阵保持独立复用凭证和必需结果，单项失败不取消同组其他检查', () => {
  const { jobs } = parse(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'))
  for (const [name, prefix] of Object.entries({ unit_suites: 'unit', scaffold: 'scaffold', deploy: 'deploy' })) {
    const job = jobs[name]
    const expected = stageIds.filter(id => id.startsWith(`${prefix}-`) || (prefix !== 'unit' && id === prefix))
    expect(job.strategy.matrix.stage.toSorted()).toEqual(expected.toSorted())
    expect(job.strategy['fail-fast']).toBe(false)
    const expression = '$' + '{{ matrix.stage }}'
    expect(job.with.command).toContain(`--ci-group=${expression}`)
    expect(job.with.fingerprint).toContain('[matrix.stage]')
    expect(job.with.stage).toBe(expression)
    expect(jobs.quality.needs).toContain(name)
    const results = Object.fromEntries(jobs.quality.needs.map(id => [
      id,
      {
        result: id === name
          ? 'failure'
          : 'success',
      },
    ]))
    expect(() => assertChecksPassed(results)).toThrow(name)
  }
})

it('三语测试不等构建，其余脚本在契约阶段执行，脚本失败须保留非零退出状态', () => {
  const { jobs } = parse(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8'))
  const test = 'scripts/tests/i18n-messages.test.mjs'
  expect(jobs.lint.with.command).toContain(`${test} || status=1`)
  expect(jobs.lint.with.command).toContain('pnpm lint || status=1')
  expect(jobs.lint.with.command).toContain('exit "$status"')
  expect(jobs.contracts.with.command).toContain(`vitest run --config scripts/vitest.config.ts --exclude ${test} || status=1`)
  expect(jobs.contracts.with.command).toContain('exit "$status"')
})
