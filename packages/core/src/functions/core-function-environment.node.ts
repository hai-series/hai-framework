/** 通用环境配置：来源合并、结构覆盖与无损 dotenv 编解码，不依赖业务模块。 */
import type { ZodType } from 'zod'
import type { HaiResult } from '../core-types.js'
import process from 'node:process'
import { parseEnv as nodeParseEnv } from 'node:util'
import { parse } from 'yaml'
import { control } from '../core-control.node.js'
import { err, HaiConfigError, ok } from '../core-types.js'
import { i18n } from '../i18n/core-i18n-utils.js'

/**
 * 仅供结构遍历的 JSON Schema 节点，不代替模块业务 Schema。
 * @example 模块内部上下文
 * ```ts
 * const shape: Shape = { type: 'object', properties: { name: { type: 'string' } } }
 * ```
 */
type Shape = Record<string, unknown>
/**
 * 单个环境来源中的字面变量，undefined 表示未设置。
 * @example 模块内部上下文
 * ```ts
 * const values: Environment = { HAI_APP_NAME: 'Example' }
 * ```
 */
type Environment = Record<string, string | undefined>

/**
 * Rust 要求宿主按需进行 YAML 转换，字段名以外的内容不进入诊断。
 * @example 模块内部上下文
 * ```ts
 * const page: Resolution = { parse: ['false'] }
 * ```
 */
interface Resolution {
  parse?: string[]
  value?: unknown
  invalid?: string
  missing?: string
}

function parseScalar(text: string): unknown {
  try {
    return parse(text) ?? null
  }
  catch { return text }
}

/**
 * 从低到高合并来源；高来源父项删除旧结构细项，同来源始终先父后子。
 * @example 模块内部上下文
 * ```ts
 * const values = mergeEnv([{ HAI_APP_NAME: 'base' }, { HAI_APP_NAME: 'test' }])
 * ```
 */
export function mergeEnv(layers: readonly Environment[]): Record<string, string> {
  return control('mergeEnv', layers)
}

/**
 * dotenv 使用 Node 字面规则，带行尾标记的值按 JSON 字符串解码。
 * @example 模块内部上下文
 * ```ts
 * const values = parseEnvironment('HAI_APP_NAME=Example\n')
 * ```
 */
export function parseEnvironment(text: string): Record<string, string> {
  // 未标记值由运行中的 Node 解码，保留该版本的 dotenv 字面量语义。
  const literals = control<Record<string, string>>('envLiterals', text)
  return {
    ...nodeParseEnv(text),
    ...literals,
  } as Record<string, string>
}

/**
 * 将字面值编码为 Node 或 Compose dotenv，排序让模块 JSON 位于细项之前。
 * @example 模块内部上下文
 * ```ts
 * const text = stringifyEnv({ HAI_APP_NAME: 'Example' })
 * ```
 */
export function stringifyEnv(values: Record<string, string>, options: { target?: 'node' | 'compose' } = {}): string {
  return control('stringifyEnv', values, options.target === 'compose')
}

/**
 * 在给定结构上解析环境变量；父对象提供基础值，具体路径继续覆盖。
 * @example 模块内部上下文
 * ```ts
 * const result = resolveEnvironment({ name: 'app', value: { name: 'Example' }, environment: { HAI_APP_NAME: 'Test' } })
 * ```
 */
export function resolveEnvironment(options: { name: string, value: unknown, environment?: Environment, schema?: ZodType, shape?: Readonly<Record<string, unknown>>, missing?: 'error' | 'empty' }): HaiResult<unknown> {
  const environment = options.environment ?? process.env
  let root: Shape
  try {
    root = options.schema
      ? options.schema.toJSONSchema({ io: 'input', unrepresentable: 'any' })
      : options.shape ?? {}
  }
  catch { root = {} }
  const source = { name: options.name, value: options.value }
  let failure: Resolution
  try {
    const keys = control<string[]>('envKeys', source, Object.keys(environment))
    const request = {
      ...source,
      schema: root,
      environment: Object.fromEntries(keys.map(key => [key, environment[key]])),
      empty: options.missing === 'empty',
    }
    // 不把运行环境的全部值传入 WASM。每次解析只保留当前配置需要的 YAML 结果。
    const parsed = Object.create(null) as Record<string, unknown>
    for (;;) {
      const reply = control<Resolution>('resolveEnv', request, parsed)
      if (reply.parse) {
        for (const text of reply.parse)
          parsed[text] = parseScalar(text)
        continue
      }
      if (!reply.invalid && !reply.missing)
        return ok(reply.value)
      failure = reply
      break
    }
  }
  catch {
    failure = {}
  }
  const key = failure.missing ?? failure.invalid
  const name = key && /^[A-Z_]\w*$/i.test(key)
    ? key
    : `HAI_${control<string>('segment', options.name)}`
  if (failure.missing === name) {
    return err(HaiConfigError.CONFIG_ENV_VAR_MISSING, i18n.coreM('core_configEnvVarMissing', {
      params: { varName: name },
    }))
  }
  return err(HaiConfigError.CONFIG_VALIDATION_ERROR, i18n.coreM('core_configValidationFailed'), {
    fields: [name],
  })
}

/**
 * 默认展开对象，数组与动态键字典保留 JSON；不做模块名称判断。
 * @example 模块内部上下文
 * ```ts
 * const values = toEnv({ prefix: 'HAI_APP', value: { name: 'Example', tags: ['demo'] } })
 * ```
 */
export function toEnv(options: { prefix: string, value: unknown, schema?: ZodType, shape?: Readonly<Record<string, unknown>> }): Record<string, string> {
  const root: Shape = options.schema
    ? options.schema.toJSONSchema({ io: 'input', unrepresentable: 'any' })
    : options.shape ?? {}
  return control('toEnv', options.prefix, { value: options.value }, root)
}
