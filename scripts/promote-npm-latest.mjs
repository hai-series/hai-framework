/** 仅调整 npm 标签；包名来自不可变发布 tag，不重新构建或发布版本。 */
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { missingPackages, readLatest, releasePackages, releaseVersion } from './release-status.mjs'

/** 自动发布只推进已验证祖先之后的来源，未知/分叉默认版本保守保留，不依赖历史命名的 SemVer 顺序。 */
function canAdvanceDefaults(root, version, defaults) {
  const git = (...args) => execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
    windowsHide: true,
  }).trim()
  try {
    const target = git('rev-parse', '--verify', `refs/tags/v${version}^{commit}`)
    for (const current of new Set(defaults)) {
      if (current === undefined || current === version)
        continue
      if (typeof current !== 'string' || !releaseVersion.test(current))
        return false
      const previous = git('rev-parse', '--verify', `refs/tags/v${current}^{commit}`)
      git('merge-base', '--is-ancestor', previous, target)
    }
    return true
  }
  catch {
    return false
  }
}

// 首次发包时，npm 可能先把 latest 指向占位版本。版本可见与标签刷新共用同一个等待期限。
async function waitForRegistry(packages, fetcher) {
  const deadline = Date.now() + 30 * 60_000
  for (;;) {
    const missing = await missingPackages(packages, fetcher)
    let pending = missing.map(pkg => pkg.name)
    if (!missing.length) {
      const tags = await readLatest(packages, fetcher)
      pending = []
      for (const [name, version] of tags) {
        if (version === '0.0.0-stage')
          pending.push(`${name} (${version})`)
      }
      if (!pending.length)
        return tags
    }
    if (Date.now() >= deadline)
      throw new Error(`Release is incomplete: ${pending.join(', ')}`)
    process.stdout.write(`Waiting for npm registry: ${pending.join(', ')}\n`)
    await new Promise(resolve => setTimeout(resolve, Math.min(10_000, deadline - Date.now())))
  }
}

async function githubDefaults(root) {
  const repository = process.env.GITHUB_REPOSITORY
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? ''))
    throw new Error('GITHUB_REPOSITORY is required for automatic default promotion')
  // 另一个 CI 可能在本 job checkout 后完成发布；读取当前远端 tag，不能使用旧 checkout 的 tag 集合。
  execFileSync('git', ['fetch', '--tags', 'origin'], {
    cwd: root,
    stdio: 'pipe',
    windowsHide: true,
    timeout: 60000,
  })
  const response = await fetch(`${process.env.GITHUB_API_URL ?? 'https://api.github.com'}/repos/${repository}/releases/latest`, {
    headers: {
      Accept: 'application/vnd.github+json',
      ...(process.env.GITHUB_TOKEN
        ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
        : {}),
    },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok && response.status !== 404)
    throw new Error(`Unable to verify GitHub Latest: HTTP ${response.status}`)
  const latest = response.status === 404
    ? undefined
    : (await response.json()).tag_name
  if (latest === undefined)
    return []
  return [
    typeof latest === 'string' && latest.startsWith('v')
      ? latest.slice(1)
      : 'unverified-release-source',
  ]
}

export async function promoteLatest(packages, options = {}) {
  if (packages.length === 0 || packages.some(pkg => !/^@h-ai\/[a-z0-9-]+$/.test(pkg.name) || pkg.version !== packages[0].version))
    throw new Error('Expected public framework packages from one release')
  const fetcher = options.fetcher ?? fetch
  const before = await waitForRegistry(packages, fetcher)
  if (options.automatic) {
    const { root, additionalDefaults } = options.automatic
    const github = additionalDefaults ?? await githubDefaults(root)
    if (!canAdvanceDefaults(root, packages[0].version, [
      ...before.values(),
      ...github,
    ])) {
      return 0
    }
  }
  if (options.checkOnly)
    return packages.length
  const addTag = options.addTag ?? ((pkg) => {
    execFileSync('npm', [
      'dist-tag',
      'add',
      `${pkg.name}@${pkg.version}`,
      'latest',
      '--registry=https://registry.npmjs.org',
    ], { stdio: 'inherit', timeout: 60000 })
  })
  for (const pkg of packages) {
    if (before.get(pkg.name) !== pkg.version)
      await addTag(pkg)
  }
  const after = await readLatest(packages, fetcher)
  if (packages.some(pkg => after.get(pkg.name) !== pkg.version))
    throw new Error('npm latest verification failed; rerun promotion to repair partial progress')
  return packages.length
}

async function main() {
  const root = resolve(import.meta.dirname, '..')
  const version = process.argv[2] ?? ''
  const flags = process.argv.slice(3)
  if (flags.length !== 1 || !['--automatic', '--check-automatic', '--allow-downgrade'].includes(flags[0]))
    throw new Error('Choose --automatic, --check-automatic or explicit --allow-downgrade')
  const packages = releasePackages(root, version)
  const checkOnly = flags[0] === '--check-automatic'
  if (checkOnly && !process.env.GITHUB_OUTPUT)
    throw new Error('GITHUB_OUTPUT is required for the automatic promotion decision')
  const count = await promoteLatest(packages, {
    automatic: flags[0] === '--allow-downgrade'
      ? undefined
      : { root },
    checkOnly,
  })
  if (checkOnly) {
    const promote = count > 0
    appendFileSync(process.env.GITHUB_OUTPUT, `promote=${promote}\n`)
    process.stdout.write(promote ? 'Verified default release source ordering.\n' : 'Preserving default tags: current defaults are not verified ancestors of this release.\n')
    return
  }
  if (count === 0) {
    process.stdout.write('Preserved newer or unverified default release tags.\n')
    return
  }
  process.stdout.write(`Verified npm latest for ${count} packages at ${version}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch((error) => {
    process.stderr.write(`${error instanceof Error
      ? error.message
      : String(error)}\n`)
    process.exitCode = 1
  })
}
