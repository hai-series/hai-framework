/** README 结构门禁：许可证只能出现一次、位于最后，功能内容不能追加到许可证正文。 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const moduleSections = {
  '': [
    '快速开始',
    '配置清单',
    '功能说明',
    '数据结构',
    '开发测试',
    '许可证',
  ],
  '.en': [
    'Quick Start',
    'Configuration Reference',
    'Features',
    'Data Structures',
    'Development and Testing',
    'License',
  ],
  '.ja': [
    'クイックスタート',
    '設定一覧',
    '機能',
    'データ構造',
    '開発とテスト',
    'ライセンス',
  ],
}

export function readmeIssues(content, path = '') {
  const headings = []
  const lines = content.split(/\r?\n/)
  let fence
  for (const [index, line] of lines.entries()) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence)
        fence = marker
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = undefined
      continue
    }
    if (!fence && /^#{1,6}\s/.test(line)) {
      headings.push({
        title: line.trim(),
        index,
      })
    }
  }
  const issues = []
  const licenses = headings.filter(({ title }) => /^#{1,6}\s+(?:📄\s*)?(?:许可证|License|ライセンス)\s*$/i.test(title))
  if (licenses.length > 1)
    issues.push('Duplicate license section')
  if (licenses.length) {
    const license = licenses[0]
    if (headings.at(-1) !== license)
      issues.push('License must be the final section')
    const body = lines.slice(license.index + 1).join('\n').trim()
    // 仓库统一 Apache-2.0；模板末尾可以关闭外层条件，但不能混入功能正文。
    const declaration = body.replace(/\{\{\/(?:if|unless|each|with)\}\}/g, '').trim()
    if (!/^(?:Apache(?: License 2\.0|-2\.0)|\[Apache-2\.0\]\([^)]+\))$/.test(declaration))
      issues.push('Move feature content out of the license section')
  }
  const seen = new Set()
  const sections = headings.filter(({ title }) => title.startsWith('## '))
  const module = /^packages\/([\w-]+)\/README(\.en|\.ja)?\.md$/.exec(path)
  if (module) {
    const [, name, locale = ''] = module
    const expected = moduleSections[locale]
    if (sections.length !== expected.length || sections.some(({ title }, index) => title !== `## ${expected[index]}`))
      issues.push(`Expected module sections: ${expected.join(' / ')}`)
    for (const [section, anchor] of [
      [0, 'module-dependencies'],
      [0, 'quick-start'],
      [2, 'api-reference'],
    ]) {
      const target = `../../docs/usage/function/${name}${locale}.md#${anchor}`
      if (!lines.slice(sections[section]?.index, sections[section + 1]?.index).join('\n').includes(`](${target})`))
        issues.push(`Missing ${target} in ${expected[section]}`)
    }
  }
  const entry = /^(?:packages\/[\w-]+\/)?README(\.en|\.ja)?\.md$/.exec(path)
  if (entry) {
    for (const [, target, suffix] of content.matchAll(/\]\(((?:\.\.\/)*docs\/usage\/[\w/-]+(\.en|\.ja)?\.md)(?:#[^)]*)?\)/g)) {
      if (suffix !== entry[1])
        issues.push(`Link to the same manual language: ${target}`)
    }
  }
  const development = sections.findIndex(({ title }) => /^##\s+(?:二次开发|开发测试|Development(?: and testing)?|開発(?:とテスト)?)$/i.test(title))
  if (development >= 0 && sections.slice(development + 1).some(heading => !licenses.includes(heading)))
    issues.push('Place feature sections before development/testing')
  for (const { title } of sections) {
    if (seen.has(title))
      issues.push(`Duplicate section: ${title}`)
    seen.add(title)
  }
  return issues
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const paths = [
    ...new Set(execFileSync('git', [
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
    ], { encoding: 'utf8' }).split(/\r?\n/)),
  ]
    .filter(path => /(?:^|\/)README(?:\.[\w-]+)?\.md(?:\.hbs)?$/i.test(path) && existsSync(path))
  const failures = paths.flatMap(path => readmeIssues(readFileSync(path, 'utf8'), path).map(issue => `${path}: ${issue}`))
  process.stdout.write(failures.length
    ? `${failures.join('\n')}\n`
    : `README structure valid: ${paths.length} files\n`)
  process.exitCode = failures.length ? 1 : 0
}
