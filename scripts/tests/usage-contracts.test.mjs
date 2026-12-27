import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ACPAgentSchema } from '@h-ai/ai'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { marked } from 'marked'
import ts from 'typescript'
import { expect, it } from 'vitest'

const locales = ['', '.en', '.ja']
function manual(section, name, suffix) {
  return readFileSync(`docs/usage/${section}/${name}${suffix}.md`, 'utf8').replaceAll('\r\n', '\n')
}

it('三语最小接入及可独立导入的示例通过公开类型检查，Runner 参数与声明一致', () => {
  const snippets = new Map()
  for (const entry of readdirSync('packages', { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.'))
      continue
    const name = entry.name
    for (const suffix of locales) {
      const text = manual('function', name, suffix)
      const start = text.search(/^## (?:快速开始|Quick start|クイックスタート)$/m)
      const end = text.search(/^## (?:接口参考|API Reference|API リファレンス)$/m)
      const dependencies = text.indexOf('<a id="module-dependencies">')
      expect(dependencies, name).toBeGreaterThanOrEqual(0)
      expect(start, name).toBeGreaterThan(dependencies)
      expect(end, name).toBeGreaterThan(start)
      for (const match of text.matchAll(/^```(?:ts|typescript)[ \t]*\n([\s\S]*?)^```/gm)) {
        const code = match[1]
        // 路由、同目录契约和应用别名依赖宿主。最小接入必须自足，始终纳入检查。
        const quickStart = match.index >= start && match.index < end
        const standalone = /^import /m.test(code) && !/from ['"](?:[.$]|@sveltejs)/.test(code)
        const kitLocals = name === 'kit' && code.startsWith('declare global {')
        if (!quickStart && !standalone && !kitLocals)
          continue
        const line = text.slice(0, match.index).split('\n').length + 1
        snippets.set(resolve(`docs/usage/function/${name}${suffix}.md-L${line}.mts`), code)
      }
    }
  }
  const options = {
    strict: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: ['node'],
    noEmit: true,
  }
  // 每个示例在独立虚拟模块中编译，避免示例之间共享变量或导入。
  const host = ts.createCompilerHost(options)
  const load = host.getSourceFile
  host.getSourceFile = (file, lang, ...args) => snippets.has(resolve(file))
    ? ts.createSourceFile(file, snippets.get(resolve(file)), lang, true)
    : load(file, lang, ...args)
  const program = ts.createProgram([
    ...snippets.keys(),
  ], options, host)
  const errors = []
  for (const file of snippets.keys()) {
    const source = program.getSourceFile(file)
    errors.push(...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source))
  }
  expect(ts.formatDiagnostics(errors, host)).toBe('')
  const checker = program.getTypeChecker()
  const example = program.getSourceFiles().find(file => file.fileName.includes('runner.md-L') && file.text.includes('checkWorkerDrain('))
  const binding = example.statements.flatMap(statement => statement.importClause?.namedBindings?.elements ?? []).find(item => item.name.text === 'runner')
  const api = checker.getTypeAtLocation(binding.name)
  const runnerPages = locales.map(suffix => manual('function', 'runner', suffix))
  // 嵌套入口不会单独出现在 package.json 的 exports 中。按公开声明检查参数顺序和可选性。
  for (const prop of api.getProperties()) {
    const type = checker.getTypeOfSymbolAtLocation(prop, binding)
    const [signature] = type.getCallSignatures()
    const params = signature?.getParameters().map(param => param.name + (param.valueDeclaration?.questionToken ? '?' : ''))
    const usage = `runner.${prop.name}${params
      ? `(${params.join(', ')})`
      : ''}`
    for (const page of runnerPages)
      expect(page).toContain(`| \`${usage}\` |`)
  }
}, 30000)

it('受管节点字段的约束和回复类型与示例一致', () => {
  const agent = {
    id: 'coder',
    name: 'Coder',
    mode: 'embedded',
    adapter: 'codex',
    modelIds: ['coding'],
    defaultModelId: 'coding',
  }
  const parse = nodeId => ACPAgentSchema.safeParse({
    ...agent,
    defaults: {
      execution: { nodeId },
    },
  })
  expect(parse('worker-1').data?.defaults.execution.nodeId).toBe('worker-1')
  expect(parse('a'.repeat(100)).success).toBe(true)
  for (const invalid of [
    '',
    'worker 1',
    'a'.repeat(101),
  ])
    expect(parse(invalid).success).toBe(false)
  for (const suffix of locales) {
    expect(manual('configuration', 'ai', suffix)).toContain('`acp.agents[].defaults.execution.nodeId`')
    const text = manual('function', 'ai', suffix)
    for (const entry of ['approvals', 'elicitations']) {
      const row = text.split('\n').find(line => line.startsWith(`| \`scoped.${entry}.respond(`))
      expect(row).toContain('HaiResult<{ id: string, acceptedAt: number }>')
    }
    expect(text).toContain('export async function decline(')
    expect(manual('function', 'runner', suffix)).toContain('export async function checkWorkerDrain(')
  }
})

function checked(result) {
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}

it('runner 三语数据库总览与字段表覆盖共享库中的实际表、列、可空性和默认值', async () => {
  checked(await reldb.init({ type: 'sqlite', database: ':memory:' }))
  try {
    checked(await runner.init({ nodeId: 'docs', executor: false }))
    try {
      const tables = checked(await reldb.sql.query('SELECT name FROM sqlite_master WHERE type=\'table\' AND name LIKE \'hai_runner_%\''))
      expect(tables.length).toBeGreaterThan(0)
      const names = tables.map(row => row.name).sort()
      for (const suffix of locales) {
        const text = manual('data', 'runner', suffix)
        const overview = [
          ...text.matchAll(/^\| \[`(hai_runner_\w+)`\]/gm),
        ].map(match => match[1])
        expect(overview.sort()).toEqual(names)
        for (const name of names) {
          const columns = checked(await reldb.sql.query('SELECT * FROM pragma_table_info(?)', [name]))
          const section = text.split(`### \`${name}\``)[1].split('\n###')[0]
          // 同一小节可能先介绍状态转换，按类型列表头识别字段表，忽略 Markdown 的对齐空格。
          const schema = marked.lexer(section).find(token => token.type === 'table' && ['类型', 'Type', '型'].includes(token.header[1]?.text))
          expect(schema, name).toBeDefined()
          const fields = schema.rows.map((row) => {
            const [field, type, nullable, defaultValue] = row.map(cell => cell.text.replaceAll('`', ''))
            // SQLite 把两种文本类型都映射成 TEXT，MySQL 需要 LONGTEXT 才能保存完整信封。
            if (name === 'hai_runner_event_delivery' && field === 'pending_json')
              expect(type).toBe('LONGTEXT')
            expect(['是', '否', 'Yes', 'No', '可', '不可']).toContain(nullable)
            return {
              field,
              type: ({ BIGINT: 'INTEGER', JSON: 'TEXT', LONGTEXT: 'TEXT' })[type] ?? type,
              nullable: ['是', 'Yes', '可'].includes(nullable),
              defaultValue: defaultValue === '—'
                ? null
                : defaultValue,
            }
          })
          expect(fields, name).toEqual(columns.map(row => ({
            field: row.name,
            type: row.type,
            // SQLite 的 INTEGER PRIMARY KEY 是 rowid 别名，PRAGMA 不单列 NOT NULL。
            nullable: !(row.notnull || (row.pk && row.type === 'INTEGER')),
            defaultValue: row.dflt_value,
          })))
        }
      }
    }
    finally {
      checked(await runner.close())
    }
  }
  finally {
    checked(await reldb.close())
  }
})
