/** 按本轮运行标记和构建账本定向回收测试镜像。 */
import { execFileSync } from 'node:child_process'
import { Worker } from 'node:worker_threads'

export const TEST_IMAGE_OWNER_LABEL = 'org.h-ai.test.image-run'

function command(runtime, args) {
  return execFileSync(runtime, args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 120_000,
    maxBuffer: 32 * 1024 ** 2,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

/** 全局 teardown 不能阻塞 Vitest 主循环；保持原同步算法，在独立 Worker 中执行并等待退出。 */
export function cleanupTestImagesAsync(options) {
  return new Promise((resolveResult, reject) => {
    let outcome
    let failure
    // 文件 Worker 自行按 .mjs 加载，不能继承 eval/STDIN 宿主的 input-type 等入口专用参数。
    const worker = new Worker(new URL('./test-image-cleanup-worker.mjs', import.meta.url), { workerData: options, execArgv: [] })
    worker.once('message', (message) => {
      outcome = message
    })
    worker.once('error', (error) => {
      failure = error
    })
    worker.once('exit', (code) => {
      if (failure)
        reject(failure)
      else if (code !== 0 || !outcome)
        reject(new Error('Test image cleanup worker exited without a complete result'))
      else if (!outcome.success)
        reject(new Error(outcome.error))
      else
        resolveResult(outcome.report)
    })
  })
}

/** 使用 inspect 的真实 tag；Podman ls 的 RepoTags 可能为空，且每个 alias 会重复一行。 */
function inspectImages(runtime, run, owner) {
  const ids = [
    ...new Set(run(runtime, [
      'image',
      'ls',
      '--all',
      '--quiet',
      '--no-trunc',
      '--filter',
      `label=${TEST_IMAGE_OWNER_LABEL}=${owner}`,
    ]).trim().split(/\s+/).filter(Boolean)),
  ]
  const images = []
  for (let index = 0; index < ids.length; index += 64) {
    images.push(...JSON.parse(run(runtime, [
      'image',
      'inspect',
      ...ids.slice(index, index + 64),
    ])))
  }
  return images
}

/** 子镜像先于父镜像处理，--no-prune 保证不顺带删除账本外的父镜像。 */
function imageRemovalOrder(images) {
  const byId = new Map(images.map(image => [
    image.Id.replace(/^sha256:/, ''),
    image,
  ]))
  const result = []
  const seen = new Set()
  function visit(image) {
    if (seen.has(image.Id))
      return
    seen.add(image.Id)
    for (const child of images) {
      if (child.Parent?.replace(/^sha256:/, '') === image.Id.replace(/^sha256:/, ''))
        visit(child)
    }
    result.push(image)
  }
  for (const image of byId.values())
    visit(image)
  return result
}

/** 回收时复核镜像标记和账本中的 tag，并确认删除结果。 */
export function cleanupTestImages({ runtime = 'podman', owner, imageRefs = [], apply = false, run = command }) {
  if (!['podman', 'docker'].includes(runtime))
    throw new Error('Unsupported container runtime')
  if (!/^[a-f0-9-]{36}$/.test(owner ?? ''))
    throw new Error('An explicit test image run ID is required')
  const report = {
    runtime,
    owner,
    apply,
    startedAt: new Date().toISOString(),
    candidates: [],
    removed: [],
    preserved: [],
    failures: [],
  }
  const refs = new Set(imageRefs)
  const images = inspectImages(runtime, run, owner)
  const candidates = images.filter((image) => {
    const tags = image.RepoTags ?? []
    return (image.Config?.Labels ?? image.Labels)?.[TEST_IMAGE_OWNER_LABEL] === owner
      && (!tags.length || tags.some(tag => refs.has(tag)))
  })
  const ordered = imageRemovalOrder(candidates)
  const entryFor = image => ({
    id: image.Id,
    tags: image.RepoTags ?? [],
    history: image.NamesHistory ?? [],
    size: image.Size,
    reason: 'current-test-run',
  })
  report.candidates = ordered.map(entryFor)
  const removals = apply
    ? ordered
    : []
  for (let index = 0; index < removals.length; index += 32) {
    const batch = removals.slice(index, index + 32)
    try {
      // 小批量复核与删除，避免 Windows 远程引擎为每个历史层启动两次客户端。
      const current = JSON.parse(run(runtime, [
        'image',
        'inspect',
        ...batch.map(image => image.Id),
      ]))
      const plans = []
      for (const image of batch) {
        const found = current.find(item => item.Id === image.Id)
        const tags = found?.RepoTags ?? []
        if (!found || (found.Config?.Labels ?? found.Labels)?.[TEST_IMAGE_OWNER_LABEL] !== owner
          || (!image.RepoTags?.length && tags.length)) {
          report.preserved.push({
            ...entryFor(image),
            reason: 'ownership-changed',
          })
          continue
        }
        const targets = image.RepoTags?.length
          ? image.RepoTags.filter(tag => refs.has(tag) && tags.includes(tag))
          : [image.Id]
        if (targets.length) {
          plans.push({
            ...entryFor(image),
            targets,
          })
        }
      }
      if (!plans.length)
        continue
      let detail
      try {
        // 仅显式 ID/tag；不强删、不隐式删父镜像。单项被占用不会阻止同批其他项。
        run(runtime, [
          'image',
          'rm',
          '--no-prune',
          ...plans.flatMap(plan => plan.targets),
        ])
      }
      catch (error) {
        detail = String(error.stderr ?? error.message ?? error).trim()
      }
      // 即使引擎返回非零也逐项核验，报告不把部分成功误写成全部失败。
      const remainingIds = new Set(run(runtime, [
        'image',
        'ls',
        '--all',
        '--quiet',
        '--no-trunc',
      ]).trim().split(/\s+/).filter(Boolean).map(id => id.replace(/^sha256:/, '')))
      const survivors = plans.filter(plan => remainingIds.has(plan.id.replace(/^sha256:/, '')))
      const remaining = survivors.length
        ? JSON.parse(run(runtime, [
            'image',
            'inspect',
            ...survivors.map(plan => plan.id),
          ]))
        : []
      for (const plan of plans) {
        const found = remaining.find(image => image.Id === plan.id)
        if (plan.targets.every(target => target === plan.id
          ? !found
          : !found?.RepoTags?.includes(target))) {
          report.removed.push(plan)
        }
        else {
          report.failures.push({ ...plan, error: detail ?? 'Image removal was not confirmed' })
        }
      }
    }
    catch (error) {
      const detail = String(error.stderr ?? error.message ?? error).trim()
      report.failures.push(...batch.map(image => ({
        ...entryFor(image),
        error: detail,
      })))
    }
  }
  report.finishedAt = new Date().toISOString()
  return report
}
