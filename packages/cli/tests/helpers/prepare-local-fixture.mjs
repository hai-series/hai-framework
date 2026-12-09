import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import process from 'node:process'
import { parse, stringify } from 'yaml'

const [project, prepared] = process.argv.slice(2)
const config = join(project, 'pnpm-workspace.yaml')
const workspace = parse(readFileSync(config, 'utf8'))
const archives = join(project, '.hai-fixture-packages')
mkdirSync(archives)
const manifests = new Map(readdirSync('packages', { withFileTypes: true }).filter(entry => entry.isDirectory()).map((entry) => {
  const directory = join('packages', entry.name)
  const manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
  return [
    manifest.name,
    { directory, manifest },
  ]
}))
const packages = new Map()
const pending = new Set(Object.keys(workspace.catalog).filter(name => name.startsWith('@h-ai/')))
const overrides = workspace.overrides ?? {}
// Set 在迭代时会继续访问追加的传递依赖。
for (const name of pending) {
  const { directory, manifest } = manifests.get(name)
  const archive = `${name.slice(1).replace('/', '-')}-${manifest.version}.tgz`
  execFileSync('pnpm', ['pack', '--pack-destination', archives], { cwd: directory, stdio: 'inherit' })
  packages.set(name, archive)
  for (const dependency of Object.keys({
    ...manifest.dependencies,
    ...manifest.optionalDependencies,
  })) {
    const local = manifests.get(dependency)?.manifest
    if (local) {
      const file = `${dependency.slice(1).replace('/', '-')}-${local.version}.tgz`
      overrides[`${name}>${dependency}`] = `file:.hai-fixture-packages/${file}`
      pending.add(dependency)
    }
  }
  delete workspace.catalog[name]
}
workspace.overrides = overrides
writeFileSync(config, stringify(workspace))

const paths = [
  'package.json',
  ...readdirSync(join(project, 'apps')).map(app => `apps/${app}/package.json`),
]
for (const path of paths) {
  const file = join(project, path)
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  for (const dependencies of [manifest.dependencies, manifest.devDependencies]) {
    for (const name of Object.keys(dependencies ?? {})) {
      const archive = packages.get(name)
      if (archive)
        dependencies[name] = `file:${relative(dirname(file), join(archives, archive))}`
    }
  }
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
  mkdirSync(dirname(join(prepared, path)), { recursive: true })
  copyFileSync(file, join(prepared, path))
}

copyFileSync(config, join(prepared, 'pnpm-workspace.yaml'))
cpSync(archives, join(prepared, '.hai-fixture-packages'), { recursive: true })
