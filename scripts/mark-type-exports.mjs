/**
 * tsup 合并声明分块时可能把函数的 export type 恢复成值导出。
 * 入口 JS 是实际运行时契约，只标记声明中没有对应运行值的具名导出。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import ts from 'typescript'

function exportsOf(path) {
  const file = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest)
  const names = []
  for (const node of file.statements) {
    if (!ts.isExportDeclaration(node) || node.isTypeOnly)
      continue
    if (!node.exportClause || !ts.isNamedExports(node.exportClause))
      throw new Error(`Expected explicit named exports in ${path}`)
    for (const element of node.exportClause.elements) {
      if (!element.isTypeOnly) {
        names.push({
          name: element.name.text,
          start: element.getStart(file),
        })
      }
    }
  }
  return { names, text: file.text }
}

if (process.env.HAI_DOCKER_PROD_BUILD !== 'true') {
  for (const entry of process.argv.slice(2)) {
    const path = `dist/${entry}.d.ts`
    const runtime = new Set(exportsOf(`dist/${entry}.js`).names.map(item => item.name))
    const { text, names } = exportsOf(path)
    if (!runtime.size || ![...runtime].every(name => names.some(item => item.name === name)))
      throw new Error(`Runtime and declaration exports disagree in ${entry}`)
    let output = text
    for (const item of names.reverse()) {
      if (!runtime.has(item.name))
        output = `${output.slice(0, item.start)}type ${output.slice(item.start)}`
    }
    if (output !== text)
      writeFileSync(path, output)
  }
}
