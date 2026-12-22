/** 每次使用本次构建的三个包，临时应用仅复用已安装的外部依赖。 */
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const root = join(here, '../../..')

export function prepare(directory, script = 'consumer.mjs', packages = join(root, 'packages')) {
  const modules = join(directory, 'node_modules')
  const scope = join(modules, '@h-ai')
  mkdirSync(scope, { recursive: true })
  cpSync(join(here, script), join(directory, 'consumer.mjs'))
  for (const name of ['core', 'reldb', 'cache']) {
    const source = join(packages, name)
    const target = join(scope, name)
    cpSync(join(source, 'dist'), join(target, 'dist'), { recursive: true })
    cpSync(join(source, 'package.json'), join(target, 'package.json'))
    const manifest = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'))
    for (const dep of Object.keys({
      ...manifest.dependencies,
      ...manifest.optionalDependencies,
    })) {
      if (dep.startsWith('@h-ai/') || existsSync(join(modules, dep)))
        continue
      const local = join(root, 'packages', name, 'node_modules', dep)
      const path = existsSync(local)
        ? local
        : join(root, 'node_modules', dep)
      if (existsSync(path))
        symlinkSync(path, join(modules, dep), 'dir')
    }
  }
}
