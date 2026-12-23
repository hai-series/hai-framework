import type { UiField } from '../ui-catalog.js'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'svelte/compiler'
import ts from 'typescript'

/** 从发布包里的 Svelte 源码读取解构默认值，仅展示表达式，不执行示例。 */
function defaults(file: string) {
  const source = readFileSync(file.replace(/\.d\.ts$/, ''), 'utf8')
  const script = parse(source, { modern: true }).instance?.content
  let code = ''
  if (script) {
    const start = 'start' in script && script.start
    const end = 'end' in script && script.end
    if (typeof start !== 'number' || typeof end !== 'number')
      throw new TypeError('Missing component script positions')
    code = source.slice(start, end)
  }
  const ast = ts.createSourceFile('props.ts', code, ts.ScriptTarget.Latest, true)
  const result = new Map<string, { initial?: string, binding: boolean }>()
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement))
      continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isObjectBindingPattern(declaration.name) || !declaration.initializer?.getText().startsWith('$props('))
        continue
      for (const element of declaration.name.elements) {
        const value = element.initializer
        const binding = Boolean(value && ts.isCallExpression(value) && value.expression.getText() === '$bindable')
        const initial = binding && value && ts.isCallExpression(value)
          ? value.arguments[0]?.getText()
          : value?.getText()
        result.set((element.propertyName ?? element.name).getText().replace(/['"]/g, ''), { initial, binding })
      }
    }
  }
  return result
}

function inspect() {
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    strictNullChecks: true,
    types: [],
  }
  const inputs = ['@h-ai/ui', '@h-ai/ui/acp'].map((entry) => {
    const file = ts.resolveModuleName(entry, resolve('src/index.ts'), options, ts.sys).resolvedModule
    if (!file)
      throw new Error(`Missing UI package: ${entry}`)
    return file.resolvedFileName
  })
  const program = ts.createProgram(inputs, options)
  const checker = program.getTypeChecker()
  const result = new Map<string, { entry: string, fields: UiField[] }>()
  for (const file of inputs) {
    const root = program.getSourceFile(file)
    const mod = root && checker.getSymbolAtLocation(root)
    if (!mod)
      throw new Error(`Missing UI declarations: ${file}`)
    for (const item of checker.getExportsOfModule(mod)) {
      if (!(item.flags & ts.SymbolFlags.Alias))
        continue
      const component = checker.getAliasedSymbol(item)
      const node = component.valueDeclaration
      if (!node?.getSourceFile().fileName.includes('/components/') || !node.getSourceFile().fileName.endsWith('.svelte.d.ts'))
        continue
      const signature = checker.getTypeOfSymbolAtLocation(component, node).getCallSignatures()[0]
      const param = signature?.parameters[1]
      if (!param)
        throw new Error(`Missing UI props: ${item.name}`)
      const values = defaults(node.getSourceFile().fileName)
      const fields = checker.getTypeOfSymbolAtLocation(param, node).getProperties().map((prop): UiField => {
        const declared = checker.getTypeOfSymbolAtLocation(prop, node)
        const type = declared.getNonNullableType()
        const label = checker.typeToString(type, node, ts.TypeFormatFlags.NoTruncation).replace(/import\("[^"]+"\)\./g, '')
        const literals = type.isUnion()
          ? type.types
          : [type]
        // 联合类型保留字面量的原始类型。编辑器的自定义主题对象由宿主提供。
        const options = label === 'CodeWorkspaceTheme'
          ? literals.filter(value => value.isStringLiteral())
          : literals
        const choices = label !== 'boolean' && options.length && options.every(value =>
          value.isStringLiteral() || value.isNumberLiteral() || Boolean(value.flags & ts.TypeFlags.BooleanLiteral))
          ? options.map(value => value.isStringLiteral() || value.isNumberLiteral()
              ? value.value
              : checker.typeToString(value) === 'true')
          : undefined
        const kind = label.includes('Snippet')
          ? 'snippet'
          : type.getCallSignatures().length
            ? 'event'
            : choices
              ? 'enum'
              : label === 'FormText' || label === 'string | number'
                ? 'string'
                : label === 'boolean' || label === 'number' || label === 'string'
                  ? label
                  : 'object'
        const data = values.get(prop.name)
        const shape = checker.getIndexTypeOfType(type, ts.IndexKind.Number) ?? type
        const fields = kind === 'object' && !shape.isUnion() && !shape.getCallSignatures().length
          && !checker.isArrayType(shape) && !(shape.flags & ts.TypeFlags.StringLike)
          // DOM 引用与数字等内建类型的原型成员不是组件配置项。
          ? shape.getProperties().filter(field => !field.name.startsWith('__')
            && !field.declarations?.every(declaration => program.isSourceFileDefaultLibrary(declaration.getSourceFile()))).map((field) => {
              const member = checker.getTypeOfSymbolAtLocation(field, node)
              return `${field.name}${field.flags & ts.SymbolFlags.Optional
                ? '?'
                : ''}: ${checker.typeToString(member, node).replace(/import\("[^"]+"\)\./g, '')}`
            })
          : undefined
        return {
          name: prop.name,
          type: declared.flags & ts.TypeFlags.Unknown
            ? 'unknown'
            : declared.isUnion() && declared.types.some(member => member.flags & ts.TypeFlags.Null)
              ? `${label} | null`
              : label,
          required: !(prop.flags & ts.SymbolFlags.Optional),
          binding: data?.binding ?? false,
          kind,
          choices,
          initial: data?.initial,
          fields,
        }
      })
      const entry = item.name.startsWith('Acp')
        ? 'acp'
        : /\/components\/(?:scenes\/)?([^/]+)\//.exec(node.getSourceFile().fileName)?.[1]
      if (!entry)
        throw new Error(`Unknown component group: ${item.name}`)
      result.set(item.name, { entry, fields })
    }
  }
  return result
}

let cache: ReturnType<typeof inspect> | undefined

/** 单次构建只提取一次，缓存不保留 TypeScript 的依赖图。 */
export function uiApi() {
  cache ??= inspect()
  return cache
}
