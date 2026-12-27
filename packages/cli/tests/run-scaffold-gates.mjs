import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const pnpmEntry = Object.entries(process.env).find(([name]) => name.toLowerCase() === 'npm_execpath')?.[1]
if (!pnpmEntry)
  throw new Error('Run the scaffold gates through pnpm scripts')
const nodeEntry = /\.(?:c|m)?js$/i.test(pnpmEntry)
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(scriptDirectory, '../../..')
const vitestArgs = process.argv.slice(2)
const partitionIndex = vitestArgs.findIndex(arg => arg.startsWith('--ci-group='))
const partition = partitionIndex < 0
  ? undefined
  : vitestArgs.splice(partitionIndex, 1)[0].slice('--ci-group='.length)
const deployGate = vitestArgs.includes('--deploy')
const generateGate = vitestArgs.includes('--generate')
const i18nGate = vitestArgs.includes('--i18n')
const listGate = vitestArgs.includes('--list')
if (deployGate)
  vitestArgs.splice(vitestArgs.indexOf('--deploy'), 1)
if (generateGate)
  vitestArgs.splice(vitestArgs.indexOf('--generate'), 1)
if (i18nGate)
  vitestArgs.splice(vitestArgs.indexOf('--i18n'), 1)
if (listGate)
  vitestArgs.splice(vitestArgs.indexOf('--list'), 1)
if ([generateGate, deployGate, i18nGate].filter(Boolean).length > 1)
  throw new Error('Choose one of --generate, --deploy or --i18n')
const focusedGate = generateGate || i18nGate || listGate
const vitestCli = path.join(path.dirname(fileURLToPath(import.meta.resolve('vitest/package.json'))), 'vitest.mjs')
const archiveRoot = mkdtempSync(path.join(tmpdir(), 'hai-cli-local-packages-'))
const scenario = deployGate ? 'tests/deploy-docker-ssh.e2e.test.ts' : 'tests/scaffold-gates.e2e.test.ts'
const generateTestFiles = ['tests/generate-runtime.e2e.test.ts', 'tests/build-downloads.e2e.test.ts']
const lightTestFiles = ['tests/generate-i18n.test.ts', 'tests/command-locales.test.ts', 'tests/environment-output.test.ts']
const generatorSuite = [
  ...generateTestFiles,
  ...lightTestFiles,
]
const testFiles = deployGate
  ? [
      'tests/deploy-fixture-ownership.e2e.test.ts',
      'tests/deploy-nginx.e2e.test.ts',
      'tests/deploy-storage-proxy.e2e.test.ts',
      scenario,
      'tests/deploy-external-middlewares.e2e.test.ts',
    ]
  : generateGate
    ? generateTestFiles
    : i18nGate
      ? lightTestFiles
      : [scenario, ...generatorSuite]
// 两个重型文件同窗会争抢构建与安装资源；轻型进程门禁仍与 runtime 使用最多两个 worker。
// list 保持一次完整发现，便于直接消费 JSON，并覆盖所有默认门禁。
let batches = deployGate || focusedGate
  ? [testFiles]
  : [
      generatorSuite,
      [scenario],
    ]
// 真实生成门禁统一放在名称含 gates 的 suite 中；新增同族用例自动纳入，避免重跑文件内普通单测。
let namePattern = !deployGate && !vitestArgs.some(argument => /^(?:-t(?:=|$)|--testNamePattern(?:=|$))/.test(argument))
  ? ['--testNamePattern', '\\bgates\\b']
  : []
// 专项和其余场景互为补集，新增用例默认执行。不要拆开复用同一部署环境的前后步骤。
if (partition !== undefined) {
  if (generateGate || i18nGate || vitestArgs.some(arg => /^(?:-t|--testNamePattern|--ci-group)/.test(arg)))
    throw new Error('CI partitions cannot be combined with another test filter')
  const rest = testFiles.filter(file => file !== scenario)
  // 两个全栈工程分别与耗时较短的工程串行执行。其余场景取补集，避免维护第三份名单。
  const feedback = '(?:fullstack|api)-feedback scaffold'
  const mobileAndFullstack = '(?:mobile-app|h5|fullstack) scaffold'
  const groups = deployGate
    ? {
        'deploy': [rest, ''],
        'deploy-fullstack': [
          [scenario],
          'fullstack',
        ],
        'deploy-apps': [
          [scenario],
          '^(?!.*fullstack)',
        ],
      }
    : {
        'scaffold': [rest, '\\bgates\\b'],
        'scaffold-fullstack': [
          [scenario],
          feedback,
        ],
        'scaffold-mobile': [
          [scenario],
          mobileAndFullstack,
        ],
        'scaffold-web': [
          [scenario],
          `^(?!.*(?:${feedback}|${mobileAndFullstack}))`,
        ],
      }
  if (!Object.hasOwn(groups, partition))
    throw new Error(`Unknown gate partition: ${partition}`)
  const [files, pattern] = groups[partition]
  batches = [files]
  namePattern = pattern
    ? ['--testNamePattern', pattern]
    : []
}
// 与 CI 的 CPU 安装一致，避免在生成工程的安装阶段额外下载 CUDA 运行库。
const skipCuda = process.platform === 'linux'
  && process.env.ONNXRUNTIME_NODE_INSTALL_CUDA === undefined
  && process.env.npm_config_onnxruntime_node_install_cuda === undefined

let exitCode = 0
try {
  // 按真实依赖图顺序构建，复用刚通过的产物，避免重新清理共享 dist 干扰其他门禁。
  if (!focusedGate) {
    runPnpm([
      'exec',
      'turbo',
      'run',
      'build',
      '--filter=@h-ai/*',
      '--concurrency=4',
    ], repoRoot)
  }
  // 定向生成门禁复用仓库已安装依赖；不隐式升级为全模块构建与发布包安装验收。
  const { specifiers: packageSpecifiers, overrides: packageOverrides } = focusedGate
    ? { specifiers: {}, overrides: {} }
    : packPublicPackages(path.join(repoRoot, 'packages'), archiveRoot)

  for (const files of batches) {
    const result = spawnSync(
      process.execPath,
      [
        vitestCli,
        // 静态扫描无法展开 skipIf、each 和按工程循环注册的用例。
        ...(listGate
          ? ['list', '--no-static-parse']
          : ['run']),
        ...files,
        ...namePattern,
        ...(deployGate
          ? ['--no-file-parallelism']
          : []),
        '--testTimeout',
        '1800000',
        ...vitestArgs,
      ],
      {
        env: {
          ...process.env,
          ...(skipCuda && { ONNXRUNTIME_NODE_INSTALL_CUDA: 'skip' }),
          HAI_CLI_PACKAGE_SPECIFIERS: JSON.stringify(packageSpecifiers),
          HAI_CLI_PACKAGE_OVERRIDES: JSON.stringify(packageOverrides),
          HAI_CLI_RUN_SCAFFOLD_GATES: '1',
          ...(!deployGate && !i18nGate
            ? { HAI_CLI_RUN_GENERATE_GATES: '1' }
            : {}),
          ...(!deployGate && !generateGate
            ? { HAI_CLI_RUN_I18N_GATES: '1', HAI_CLI_RUN_LOCALE_GATES: '1', HAI_CLI_RUN_ENV_OUTPUT_GATES: '1' }
            : {}),
          ...(deployGate
            ? { HAI_DEPLOY_E2E: '1', HAI_CLI_RUN_EXTERNAL_MIDDLEWARE_GATES: '1' }
            : {}),
        },
        // 直接启动 Node，测试名中的空格/正则不能被 Windows shell 当成命令。
        shell: false,
        stdio: 'inherit',
      },
    )
    // 普通失败继续收集下一批，保留首个失败码；启动失败或信号中断停止后续批次。
    if (result.status !== 0)
      exitCode ||= result.status ?? 1
    if (result.error) {
      process.stderr.write(`${result.error.message}\n`)
      break
    }
    // Vitest 可把信号转换为退出码；Windows 控制台取消还可能返回 STATUS_CONTROL_C_EXIT。
    if (result.signal || [130, 143, 3221225786, -1073741510].includes(result.status))
      break
  }
}
finally {
  rmSync(archiveRoot, { recursive: true, force: true })
}

process.exit(exitCode)

function packPublicPackages(packagesRoot, destination) {
  const specifiers = {}
  const manifests = []
  for (const entry of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory())
      continue
    const packageDirectory = path.join(packagesRoot, entry.name)
    const manifestPath = path.join(packageDirectory, 'package.json')
    let manifest
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    }
    catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
        continue
      throw error
    }

    if (typeof manifest.name !== 'string')
      continue
    manifests.push(manifest)
    if (manifest.private === true)
      continue

    const before = new Set(readdirSync(destination))
    runPnpm(['pack', '--pack-destination', destination], packageDirectory, 'pipe')
    const archiveName = readdirSync(destination).find(name => !before.has(name) && name.endsWith('.tgz'))
    if (!archiveName)
      throw new Error(`pnpm pack did not create an archive for ${manifest.name}`)

    const archivePath = path.join(destination, archiveName).replaceAll('\\', '/')
    specifiers[manifest.name] = `file:${archivePath}`
  }

  // 复用本轮清单，只覆盖实际依赖边，避免把可选 peer 变成安装依赖。
  const overrides = {}
  for (const manifest of manifests) {
    for (const name of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
    })) {
      if (specifiers[name])
        overrides[`${manifest.name}>${name}`] = specifiers[name]
    }
  }
  return { specifiers, overrides }
}

function runPnpm(args, cwd, stdio = 'inherit') {
  const command = spawnSync(nodeEntry ? process.execPath : pnpmEntry, [
    ...(nodeEntry
      ? [pnpmEntry]
      : []),
    ...args,
  ], {
    cwd,
    shell: false,
    windowsHide: true,
    stdio,
  })
  if (command.error)
    throw command.error
  if (command.status !== 0) {
    if (stdio === 'pipe') {
      process.stderr.write(command.stdout ?? '')
      process.stderr.write(command.stderr ?? '')
    }
    throw new Error(`pnpm ${args.join(' ')} failed with exit code ${command.status ?? 1}`)
  }
}
