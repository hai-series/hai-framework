/**
 * 框架和生成工程共用的应用检查。只读取源码，不执行应用配置或业务代码。
 * 单文件基础规则仍由 ESLint 承担，跨文件检查在此统一收集。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, relative, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const read = path => readFileSync(path, 'utf8')
const locales = ['zh-CN', 'en-US', 'ja-JP']
const localeFile = /^[a-z]{2}(?:-[A-Z]{2})?\.json$/
const slash = name => name.replaceAll('\\', '/')

function changedFiles(root, base) {
  const git = (...args) => execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'pipe',
    maxBuffer: 32 * 1024 * 1024,
  })
  const id = git('rev-parse', '--verify', '--end-of-options', `${base}^{commit}`).trim()
  const files = git('diff', '--relative', '--no-renames', '--name-only', '-z', id, '--', '.') + git('ls-files', '--others', '--exclude-standard', '-z', '--', '.')
  return files.split('\0').filter(Boolean)
}

function children(dir) {
  return existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.') && d.name !== 'node_modules').map(d => join(dir, d.name))
    : []
}

function sources(dir) {
  if (!existsSync(dir))
    return []
  const files = readdirSync(dir, { withFileTypes: true }).filter(d => d.isFile() && /\.(?:svelte|[jt]sx?)$/.test(d.name) && !/\.(?:d|test|spec)\.[jt]s$/.test(d.name))
  return [
    ...files.map(f => join(dir, f.name)),
    ...children(dir).filter(p => basename(p) !== 'paraglide').flatMap(sources),
  ]
}

// 比较插值和 Paraglide 分支条件。允许通用消息的空兜底分支。
function signature(value) {
  if (typeof value === 'string') {
    return value.trim()
      ? (value.match(/\{\w+\}/g) ?? []).sort()
      : null
  }
  if (!Array.isArray(value) || !value.length)
    return null
  if (value.some(branch => !branch?.match || typeof branch.match !== 'object' || !Object.keys(branch.match).length))
    return null
  const branches = value.map(({ match, ...rest }) => [
    rest,
    Object.keys(match ?? {}).sort().map(k => [
      k,
      match[k] === '' && k.endsWith('=*')
        ? ''
        : signature(match[k]),
    ]),
  ])
  return branches.some(([, variants]) => variants.some(([, value]) => value === null))
    ? null
    : branches
}

function checkResources(dir, report) {
  const folder = join(dir, 'messages')
  if (!existsSync(folder))
    return
  const data = []
  const files = [
    ...new Set([
      ...locales.map(l => `${l}.json`),
      ...readdirSync(folder).filter(f => localeFile.test(f)),
    ]),
  ]
  for (const name of files) {
    const file = join(folder, name)
    try {
      const values = JSON.parse(read(file))
      if (!values || Array.isArray(values) || typeof values !== 'object')
        throw new Error('Expected message object')
      data.push({ file, values })
    }
    catch {
      report(file, 1, 'I18N003', '语言资源缺失或 JSON 无效')
    }
  }
  const keys = new Set(data.flatMap(d => Object.keys(d.values)))
  for (const key of keys) {
    if (key === '$schema')
      continue
    const expected = JSON.stringify(signature(data[0].values[key]))
    for (const { file, values } of data) {
      const actual = JSON.stringify(signature(values[key]))
      if (actual === 'null' || actual !== expected)
        report(file, 1, 'I18N003', `${key} 缺少非空译文或插值、分支不一致`)
    }
  }
  return keys
}

// 只绑定本包已解析的脚本。按声明辨认 getter，避免把同名参数或外部字典当成本包文案。
function checkMessageGetters(dir, trees, calls) {
  if (!calls.length || !Array.from(trees.values()).some(tree => tree.text.includes('createMessageGetter')))
    return
  const options = {
    noLib: true,
    noResolve: true,
    types: [],
    allowJs: true,
    module: ts.ModuleKind.ESNext,
  }
  const host = ts.createCompilerHost(options)
  host.getSourceFile = file => trees.get(file)
  host.fileExists = file => trees.has(file)
  const checker = ts.createProgram(Array.from(trees.keys()), options, host).getTypeChecker()
  const declaration = node => checker.getSymbolAtLocation(node)?.declarations?.[0]
  const messages = resolve(dir, 'messages')
  function isLocalResource(property) {
    if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.initializer))
      return false
    const binding = declaration(property.initializer)
    if (!binding || !ts.isImportClause(binding))
      return false
    const path = binding.parent.moduleSpecifier.text
    return path.startsWith('.') && localeFile.test(basename(path))
      && dirname(resolve(dirname(binding.getSourceFile().fileName), path)) === messages
  }
  function isLocalGetter(binding) {
    const init = binding?.initializer
    if (!init || !ts.isCallExpression(init) || !ts.isPropertyAccessExpression(init.expression))
      return false
    const access = init.expression.expression
    if (init.expression.name.text !== 'createMessageGetter' || !ts.isPropertyAccessExpression(access) || access.name.text !== 'i18n')
      return false
    const core = declaration(access.expression)
    if (!core || !ts.isImportSpecifier(core) || (core.propertyName ?? core.name).text !== 'core'
      || ts.findAncestor(core, ts.isImportDeclaration)?.moduleSpecifier.text !== '@h-ai/core') {
      return false
    }
    const arg = init.arguments[0]
    const dict = arg && ts.isIdentifier(arg)
      ? declaration(arg)?.initializer
      : arg
    return dict && ts.isObjectLiteralExpression(dict) && dict.properties.length > 0 && dict.properties.every(isLocalResource)
  }
  for (const { callee, offset, key, reference } of calls) {
    const symbol = checker.getSymbolAtLocation(callee)
    const target = symbol && (symbol.flags & ts.SymbolFlags.Alias)
      ? checker.getAliasedSymbol(symbol)
      : symbol
    if (isLocalGetter(target?.valueDeclaration))
      reference(offset, key)
  }
}

function checkSource(file, keys, report, trees, calls) {
  const text = read(file)
  const lines = text.split(/\r?\n/)
  const page = file.endsWith('.svelte')
  const tags = []
  const scripts = []
  const refs = []
  const from = slash(file)
  function flag(offset, code, message, review = false) {
    const line = text.slice(0, offset).split('\n').length
    const allow = lines[line - 2]?.trim().replace(/(?:-->|\*\/)$/, '').trimEnd().match(/^(?:\/\/|<!--|\/\*)\s*hai-allow ([A-Z]+\d+) -- (.+)$/)
    const reason = review && allow?.[1] === code && allow[2].trim().length >= 12
      ? allow[2]
      : ''
    report(file, line, code, reason || message, reason
      ? 'ALLOWED'
      : review ? 'REVIEW' : 'ERROR')
  }
  function literal(offset, value) {
    if (typeof value === 'string' && /\p{L}/u.test(value))
      flag(offset, 'I18N001', '用户可见文案应从消息资源读取')
  }
  function reference(offset, key) {
    if (!keys?.has(key))
      flag(offset, 'I18N004', `找不到语言键 ${key}`)
  }
  function dependency(offset, target) {
    const normalized = target.startsWith('.')
      ? slash(resolve(dirname(file), target))
      : target
    const domain = from.match(/\/modules\/([^/]+)\//)?.[1]
    const other = normalized.match(/\/modules\/([^/]+)\//)?.[1]
    if ((page && /\/server\/|\.server\.|^@h-ai\/(?:reldb|serv)$/.test(target))
      || (/\/(?:services|server)\//.test(from) && target.endsWith('.svelte'))
      || (/\/[^/]+-contract\/src\//.test(from) && /-serv(?:\/|$)|-shared(?:\/|$)/.test(target))
      || (/\/server\/common\//.test(from) && other)
      || (domain && other && domain !== other && /repository/.test(normalized))) {
      flag(offset, 'ARCH001', '模块依赖方向错误，请通过公开服务或契约访问')
    }
  }
  function template(node) {
    if (!node || typeof node !== 'object')
      return
    if (node.type === 'RegularElement' || node.type === 'Component') {
      tags.push(node)
      const name = node.name
      for (const a of node.attributes) {
        if (a.type !== 'Attribute')
          continue
        if ([
          'title',
          'aria-label',
          'placeholder',
          'label',
          'alt',
        ].includes(a.name)) {
          const value = a.value?.[0]?.data ?? a.value?.expression?.value
          if (typeof value === 'string' && /[\u3040-\u30FF\u3400-\u9FFF]|^[A-Za-z][a-z]+(?: [A-Za-z]+)+[.!?]?$/.test(value))
            literal(a.start, value)
        }
      }
      if (!['code', 'pre', 'script', 'style'].includes(name)) {
        for (const part of node.fragment.nodes) {
          if (part.type === 'ExpressionTag' && part.expression.type === 'Literal' && /[\u3040-\u30FF\u3400-\u9FFF]/.test(part.expression.value))
            literal(part.start, part.expression.value)
          if (part.type === 'Text' && (/[\u3040-\u30FF\u3400-\u9FFF]/.test(part.data) || ([
            'Button',
            'button',
            'label',
            'title',
            'h1',
          ].includes(name) && /[a-z]{2}/.test(part.data)))) {
            literal(part.start, part.data)
          }
        }
      }
    }
    if (node.type === 'ImportExpression' && typeof node.source?.value === 'string')
      dependency(node.start, node.source.value)
    if (node.type === 'CallExpression') {
      const callee = text.slice(node.callee.start, node.callee.end)
      refs.push({ callee, offset: node.start, value: node.arguments[0]?.value })
      if (/(?:toast\.(?:success|info|warning|error)|notify(?:Error|Info|Success|Warning))$/.test(callee))
        literal(node.start, node.arguments[0]?.value)
      if (callee.endsWith('toast.add')) {
        for (const prop of node.arguments[0]?.properties ?? []) {
          if ((prop.key?.name ?? prop.key?.value) === 'position') {
            const dynamic = prop.value?.type !== 'Literal'
            flag(node.start, dynamic ? 'UI002' : 'UI001', '在应用根容器统一设置提示位置', dynamic)
          }
          if ((prop.key?.name ?? prop.key?.value) === 'message')
            literal(node.start, prop.value?.value)
        }
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === 'loc' || key === 'metadata')
        continue
      if (Array.isArray(child))
        child.forEach(template)
      else if (child && typeof child === 'object')
        template(child)
    }
  }
  if (page) {
    // 纯 API 工程没有 Svelte 依赖。
    const ast = require('svelte/compiler').parse(text, { modern: true })
    for (const script of [ast.module, ast.instance]) {
      if (script) {
        scripts.push([
          script.content.start,
          text.slice(script.content.start, script.content.end),
        ])
      }
    }
    template(ast.fragment)
  }
  else {
    scripts.push([0, text])
  }

  const namespaces = new Set()
  const translators = new Set(['serverM', 'desktopM', 'authMessage'])
  const aliases = new Map()
  for (const [start, source] of scripts) {
    const scriptPath = page
      ? `${file}.${start}.ts`
      : file
    const tree = ts.createSourceFile(scriptPath, source, ts.ScriptTarget.Latest, true, file.endsWith('x')
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS)
    trees.set(tree.fileName, tree)
    const collections = new Set()
    function visit(node) {
      const at = () => start + node.getStart(tree)
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier))
        dependency(at(), node.moduleSpecifier.text)
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal))
        dependency(at(), node.argument.literal.text)
      if (ts.isImportDeclaration(node)) {
        const target = node.moduleSpecifier.text
        const bindings = node.importClause?.namedBindings
        if (bindings && ts.isNamespaceImport(bindings) && /paraglide\/messages/.test(target))
          namespaces.add(bindings.name.text)
        if (bindings && ts.isNamedImports(bindings) && /paraglide\/messages/.test(target)) {
          for (const entry of bindings.elements) reference(at(), entry.propertyName?.text ?? entry.name.text)
        }
        if (bindings && ts.isNamedImports(bindings)) {
          for (const entry of bindings.elements) {
            if (translators.has(entry.propertyName?.text ?? entry.name.text))
              translators.add(entry.name.text)
          }
        }
        if (bindings && ts.isNamedImports(bindings) && target.startsWith('@h-ai/ui')) {
          for (const e of bindings.elements) aliases.set(e.name.text, e.propertyName?.text ?? e.name.text)
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        const entries = node.properties.filter(ts.isPropertyAssignment)
        if (entries.filter(p => locales.includes(p.name.text) && (ts.isObjectLiteralExpression(p.initializer) || (ts.isStringLiteralLike(p.initializer) && p.initializer.text && !p.name.text.startsWith(p.initializer.text)))).length >= 2)
          flag(at(), 'I18N002', '将内联多语言文案移入 messages/*.json')
      }
      if (ts.isCallExpression(node)) {
        const call = node.expression.getText(tree)
        const [first, second] = node.arguments
        if (/(?:^|\.)(?:toast\.(?:success|info|warning|error)|notify(?:Success|Info|Warning|Error))$/.test(call) && first && ts.isStringLiteralLike(first))
          literal(at(), first.text)
        if (call.endsWith('toast.add') && first && ts.isObjectLiteralExpression(first)) {
          for (const entry of first.properties) {
            if (ts.isShorthandPropertyAssignment(entry) && entry.name.text === 'position')
              flag(at(), 'UI002', '核实动态提示位置，业务操作应沿用根容器位置', true)
            if (!ts.isPropertyAssignment(entry))
              continue
            if (entry.name.text === 'position') {
              const dynamic = !ts.isStringLiteralLike(entry.initializer)
              flag(at(), dynamic ? 'UI002' : 'UI001', '在应用根容器统一设置提示位置', dynamic)
            }
            if (entry.name.text === 'message' && ts.isStringLiteralLike(entry.initializer))
              literal(at(), entry.initializer.text)
          }
        }
        if (call.endsWith('toast.add') && first && !ts.isObjectLiteralExpression(first))
          flag(at(), 'UI002', '核实外部提示参数中的位置和消息来源', true)
        if (call === 'core.err' && second && ts.isStringLiteralLike(second) && second.text.trim()) {
          if (/[\u3040-\u30FF\u3400-\u9FFF]/.test(second.text))
            literal(at(), second.text)
          else
            flag(at(), 'I18N005', '核实业务错误是否返回用户，使用请求语言', true)
        }
        if (namespaces.has(call.split('.')[0]) && call.includes('.'))
          reference(at(), call.split('.')[1])
        if (first && ts.isStringLiteralLike(first)) {
          if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
            dependency(at(), first.text)
          }
          else if (translators.has(call)) {
            reference(at(), first.text)
          }
          else if (ts.isIdentifier(node.expression)) {
            calls.push({
              callee: node.expression,
              offset: at(),
              key: first.text,
              reference,
            })
          }
        }
        if (call.endsWith('.slice') && second && (collections.has(call.split('.')[0]) || /\.(?:findAll|query|list|select)\(/.test(call)))
          flag(at(), 'DATA001', '核实全量读取后切片，优先按权限在数据源分页', true)
      }
      if (ts.isVariableDeclaration(node) && node.initializer && /\.(?:findAll|query|list|select)\(/.test(node.initializer.getText(tree)))
        collections.add(node.name.getText(tree))
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  for (const { callee, offset, value } of refs) {
    const [name, key] = callee.split('.')
    if (namespaces.has(name) && key)
      reference(offset, key)
    if (translators.has(name) && typeof value === 'string')
      reference(offset, value)
  }
  const find = (...names) => tags.find(t => names.includes(aliases.get(t.name) ?? t.name))
  const crud = find('CrudPage')
  const paging = find('Pagination')
  const container = find('ToastContainer')
  if (container && /\/\+page\.svelte$/.test(from))
    flag(container.start, 'UI003', '确认业务页与上层布局只挂载一个有效的提示容器', true)
  for (const t of tags) {
    if (['table', 'DataTable'].includes(aliases.get(t.name) ?? t.name) && (paging || find('TableToolbar', 'FilterBar') || /\b(?:nextPage|prevPage|previousPage)\b/.test(text)))
      flag(t.start, 'CRUD001', '核对 CrudPage 的分页、筛选、插槽和控制器', true)
  }
  if (crud) {
    const extra = find('FilterBar', 'CrudFilterBar', 'TableToolbar', 'Pagination')
    if (extra)
      flag(extra.start, 'CRUD002', '核实 CrudPage 外是否存在重复筛选或分页', true)
  }
  for (const tag of tags.filter(t => ['Modal', 'Drawer'].includes(t.name))) {
    if ((crud || find('DataTable', 'table')) && (tags.some(t => t.name === 'form' && t.start > tag.start && t.end < tag.end) || /edit|detail/i.test(text.slice(tag.start, tag.fragment.start))))
      flag(tag.start, 'CRUD003', '核对内置编辑、详情及独立面板', true)
  }
}

export function checkApp(root, base) {
  const results = []
  function report(file, line, code, message, level = 'ERROR') {
    results.push({
      file: slash(relative(root, file)),
      line,
      code,
      message,
      level,
    })
  }
  const changed = base
    ? changedFiles(root, base)
    : null
  const framework = existsSync(join(root, 'packages/cli/templates/shared/check-app.mjs'))
  const dirs = framework
    ? children(join(root, 'apps'))
    : [
        root,
        ...children(join(root, 'apps')),
        ...children(join(root, 'packages')),
      ]
  const all = !changed || changed.some(p => !/(?:^|\/)src\//.test(p))
  for (const dir of dirs) {
    const files = sources(join(dir, 'src'))
    if (!files.length && !existsSync(join(dir, 'messages')))
      continue
    if (!all && !changed.some(p => p.startsWith(slash(`${relative(root, join(dir, 'src'))}/`))))
      continue
    const keys = checkResources(dir, report)
    const trees = new Map()
    const calls = []
    for (const file of files) checkSource(file, keys, report, trees, calls)
    checkMessageGetters(dir, trees, calls)
  }
  return results.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length && (args.length !== 2 || args[0] !== '--base' || !args[1]))
    throw new Error('Usage: check:app [--base <git-ref>]')
  const results = checkApp(process.cwd(), args[1])
  for (const x of results) {
    process.stdout.write(`${[
      x.level,
      x.code,
      `${x.file}:${x.line}`,
      x.message,
    ].join(' ')}\n`)
  }
  const pending = results.filter(r => r.level !== 'ALLOWED').length
  process.stdout.write(`check:app pending=${pending} allowed=${results.length - pending}\n`)
  if (pending)
    process.exitCode = 1
}
