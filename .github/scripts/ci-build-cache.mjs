/** 只分发本轮 Turbo 构建实际使用的缓存，历史记录留在本机工作目录。 */
import { linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export function prepareBuildCache(root, sha) {
  const metadata = JSON.parse(readFileSync(join(root, 'apps/framework-website/build/build-metadata.json'), 'utf8'))
  if (!/^[a-f\d]{40}$/.test(sha) || metadata.commit !== sha)
    throw new Error('Website metadata does not match the checked out SHA')

  const turbo = join(root, '.turbo')
  const runs = join(turbo, 'runs')
  const reports = readdirSync(runs).filter(file => file.endsWith('.json'))
  if (reports.length !== 1)
    throw new Error('Expected one Turbo build summary on a clean CI runner')
  const { tasks } = JSON.parse(readFileSync(join(runs, reports[0]), 'utf8'))
  if (!tasks.some(task => task.taskId === 'framework-website#build'))
    throw new Error('Website build missing from Turbo summary')
  const hashes = new Set(tasks.map(task => task.hash))
  const cache = join(turbo, 'cache')
  const previous = join(mkdtempSync(join(turbo, 'previous-')), 'cache')
  renameSync(cache, previous)
  mkdirSync(cache)
  for (const file of readdirSync(previous)) {
    const match = /^([a-f\d]+)(?:\.tar\.zst|-(?:meta|manifest)\.json)$/.exec(file)
    if (match && hashes.has(match[1]))
      linkSync(join(previous, file), join(cache, file))
  }
  process.stdout.write(`Retained ${readdirSync(cache).length} cache files for ${hashes.size} task hashes.\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  prepareBuildCache(process.cwd(), process.env.GITHUB_SHA)
