#!/usr/bin/env node

/** 将根版本同步到工作区 manifest 和 CLI 基础模板。 */
import { chmodSync, lstatSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'

const root = resolve(import.meta.dirname, '..')
const baseTemplate = 'packages/cli/templates/base/package.json.hbs'
const versionPattern = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-z-][\da-z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-z-][\da-z-]*))*)?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i

function readManifest(path) {
  const source = readFileSync(join(root, path), 'utf8')
  let manifest
  try {
    manifest = JSON.parse(source)
  }
  catch {
    throw new Error(`Invalid JSON in ${path}.`)
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    throw new Error(`Expected a JSON object in ${path}.`)
  return manifest
}

function requireVersion(version, path) {
  if (typeof version !== 'string' || !versionPattern.test(version))
    throw new Error(`Expected a valid version in ${path}.`)
  return version
}

function planUpdates() {
  const version = requireVersion(readManifest('package.json').version, 'package.json')
  const paths = ['packages', 'apps'].flatMap(workspace => readdirSync(join(root, workspace), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => `${workspace}/${entry.name}/package.json`))

  const updates = []
  for (const path of paths) {
    const manifest = readManifest(path)
    if (manifest.version !== version) {
      updates.push({
        path,
        content: `${JSON.stringify({ ...manifest, version }, null, 2)}\n`,
      })
    }
  }

  // 只同步模板的项目版本。框架依赖仍由 Handlebars 注入。
  const source = readFileSync(join(root, baseTemplate), 'utf8')
  const fields = [
    ...source.matchAll(/("version"\s*:\s*)(?:"([^"\r\n]*)")?/g),
  ]
  if (fields.length !== 1)
    throw new Error(`Expected exactly one version field in ${baseTemplate}.`)
  const [matched, prefix, previous] = fields[0]
  if (requireVersion(previous, baseTemplate) !== version) {
    updates.push({
      path: baseTemplate,
      content: source.replace(matched, `${prefix}"${version}"`),
    })
  }

  return updates.map(({ path, content }) => {
    const stat = lstatSync(join(root, path))
    if (!stat.isFile())
      throw new Error(`Expected a regular file at ${path}.`)
    return { path, content, mode: stat.mode & 0o777 }
  })
}

function writeUpdate({ path, content, mode }) {
  const target = join(root, path)
  const staging = mkdtempSync(join(dirname(target), '.hai-sync-version-'))
  try {
    const replacement = join(staging, 'manifest')
    writeFileSync(replacement, content)
    chmodSync(replacement, mode)
    renameSync(replacement, target)
  }
  finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

try {
  const updates = planUpdates()
  for (const update of updates)
    writeUpdate(update)
  process.stdout.write(`Updated ${updates.length} files.\n`)
}
catch (error) {
  process.stderr.write(`Version synchronization failed: ${error.message}\n`)
  process.exitCode = 1
}
