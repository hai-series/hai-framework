/** 以 UTF-16 码元传输 JS 文本，保留孤立代理项。单次调用同步完成，不持有调用方引用。 */
import { inflateSync } from 'fflate/browser'
import { wasm } from '../../../rust/bindings/generated/text.json'
import { compile, instantiate } from '../../wasm.js'

// Node 使用内置解压器。浏览器在首次同步调用前解码相同的紧凑产物。
// eslint-disable-next-line node/prefer-global/process -- 浏览器共用入口不能静态导入 node:process。
const { process: node } = globalThis
const compiled = compile(wasm, data => node?.getBuiltinModule?.('node:zlib')?.inflateRawSync(data) ?? inflateSync(data))
const binding = instantiate<{
  log_limit: (kind: number) => number
  validation: (len: number, flags: number) => number
  public_error: (status: number) => number
  message: (split: number, length: number) => number
  pool_options: (workers: number, queued: number, idle: number, provided: number) => number
  accepts: (busy: number, max: number, queued: number, limit: number) => number
  verification_status: (status: number) => number
  permission: (split: number, length: number) => number
  attempts: (limit: number) => number
  worker_count: (length: number, concurrency: number) => number
  throttle: (now: number, last: number, interval: number) => number
  chunk_count: (length: number, size: number) => number
  array_reserve: (length: number) => number
  array_op: (op: number, split: number, length: number) => number
  array_result: () => number
  field_op: (op: number, units: number) => number
  http_check: (op: number, units: number) => number
  text_reserve: (units: number) => number
  text_op: (opcode: number, split: number, units: number, amount: number) => number
  text_result: () => number
  elapsed: (milliseconds: number) => number
  elapsed_unit: () => number
  format_date: (length: number, ...parts: number[]) => number
}>(compiled, [
  'log_limit',
  'validation',
  'public_error',
  'message',
  'pool_options',
  'accepts',
  'permission',
  'verification_status',
  'attempts',
  'worker_count',
  'throttle',
  'chunk_count',
  'array_reserve',
  'array_op',
  'array_result',
  'field_op',
  'http_check',
  'text_reserve',
  'text_op',
  'text_result',
  'elapsed',
  'elapsed_unit',
  'format_date',
])

function put(text: string, extra = '') {
  const length = text.length + extra.length
  const offset = binding.text_reserve(Math.max(length, 1))
  if (!offset)
    throw new RangeError('WASM allocation failed')
  const buffer = new Uint16Array(binding.memory.buffer, offset, length)
  for (let i = 0; i < text.length; i++)
    buffer[i] = text.charCodeAt(i)
  for (let i = 0; i < extra.length; i++)
    buffer[text.length + i] = extra.charCodeAt(i)
  return length
}

function read(length: number) {
  if (length < 0)
    throw new RangeError('Invalid string length')
  const output = new Uint16Array(binding.memory.buffer, binding.text_result(), length)
  let value = ''
  for (let i = 0; i < length; i += 8192)
    value += String.fromCharCode(...output.subarray(i, i + 8192))
  return value
}

const op = {
  capitalize: 0,
  kebabCase: 1,
  snakeCase: 2,
  camelCase: 3,
  pascalCase: 4,
  truncate: 5,
  trim: 6,
  padStart: 7,
  padEnd: 8,
  equal: 9,
}

/**
 * 将字符串和 Date 的宿主数据传给 Rust。
 * @example 模块内部上下文
 * ```ts
 * const title = textBinding.run('capitalize', 'hello')
 * ```
 */
export const textBinding = {
  run(method: Exclude<keyof typeof op, 'equal'>, text: string, length = 0, extra = '') {
    return read(binding.text_op(op[method], text.length, put(text, extra), length))
  },
  matchPermission(required: string, granted: string) {
    return Boolean(binding.permission(required.length, put(required, granted)))
  },
  verificationStatus: binding.verification_status,
  validation(code: string | undefined, target: string | undefined, format: string | undefined, message: string, flags: number) {
    const count = binding.validation(put([code, target, format, message].join('\0')), flags)
    return count
      ? read(count).split('\0')
      : []
  },
  publicError(status?: number) {
    const flags = binding.public_error(typeof status === 'number'
      ? status
      : Number.NaN)
    return {
      httpStatus: flags & 0xFFFF,
      validation: Boolean(flags & 0x10000),
      internal: Boolean(flags & 0x20000),
    }
  },
  validTrace(id: string) {
    return binding.field_op(6, put(id)) === 1
  },
  formatMessage(message: string, id: string) {
    return read(binding.message(message.length, put(message, id)))
  },
  locale(locale: string, supported = false) {
    return read(binding.field_op(supported ? 8 : 7, put(locale)))
  },
  poolOptions(workers: number, queued: number, idle?: number) {
    const numeric = (v?: number) => typeof v === 'number'
      ? v
      : Number.NaN
    return binding.pool_options(numeric(workers), numeric(queued), numeric(idle), Number(idle !== undefined))
  },
  accepts: binding.accepts,
  attempts: binding.attempts,
  workerCount: binding.worker_count,
  throttle: binding.throttle,
  chunkCount: binding.chunk_count,
  logLimit: binding.log_limit,
  logJson(text: string, depth: number) {
    return text.length <= binding.log_limit(1) && binding.text_op(10, text.length, put(text), depth) === 1
  },
  maskedCredential(value: string) {
    return binding.field_op(12, put(value)) === 1
  },
  logLevel(level: string) {
    return binding.field_op(9, put(level))
  },
  redactPath(path: string) {
    const value = read(binding.field_op(10, put(path)))
    return value
      ? value.split('\0')
      : []
  },
  prettyUnavailable(message: string) {
    return binding.field_op(11, put(message)) === 1
  },
  normalizeKey(key: string) {
    return read(binding.field_op(0, put(key)))
  },
  field(rule: 'sensitive' | 'url' | 'protected' | 'log' | 'session', key: string) {
    return binding.field_op({
      sensitive: 1,
      url: 2,
      protected: 3,
      log: 4,
      session: 5,
    }[rule], put(key)) === 1
  },
  http(rule: 'endpoint' | 'token' | 'origin', value: string) {
    return Boolean(binding.http_check({ endpoint: 0, token: 1, origin: 2 }[rule], put(value)))
  },
  equal(a: string, b: string) {
    return binding.text_op(op.equal, a.length, put(a, b), 0) === 1
  },
  formatDate(format: string, date: Date) {
    const parts = [
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    ]
    return read(binding.format_date(put(format), ...parts.map(value => Number.isNaN(value)
      ? -2147483648
      : value)))
  },
  elapsed(ms: number) {
    const n = binding.elapsed(ms)
    return {
      n,
      unit: binding.elapsed_unit(),
    }
  },
}

const arrayMethods = {
  unique: 0,
  intersection: 1,
  difference: 2,
  shuffle: 3,
  groupBy: 4,
  secretOrder: 5,
  compact: 6,
}

/**
 * 返回独立的索引快照。调用方取回对象时可能触发 getter，不能继续持有 WASM 视图。
 * @example 模块内部上下文
 * ```ts
 * const indices = arrayBinding('unique', [0, 0, 1])
 * ```
 */
export function arrayBinding(method: keyof typeof arrayMethods, ids: number[] | Uint32Array, split = ids.length): Uint32Array {
  const offset = binding.array_reserve(Math.max(1, ids.length))
  if (!offset)
    throw new RangeError('WASM allocation failed')
  const input = new Uint32Array(binding.memory.buffer, offset, ids.length)
  input.set(ids)
  const count = binding.array_op(arrayMethods[method], split, ids.length)
  if (count < 0)
    throw new RangeError('Invalid array length')
  const result = new Uint32Array(binding.memory.buffer, binding.array_result(), count)
  if (ids instanceof Uint32Array && count <= ids.length) {
    // 编号数组由桥接层独占，取回时可直接复用；绝不把 WASM 视图交给上层。
    // 所有编号均为首次出现时，输入本身已是 Rust 返回的单调位置序列。
    if (method !== 'unique' || count !== ids.length)
      ids.set(result)
    return count === ids.length
      ? ids
      : ids.subarray(0, count)
  }
  return result.slice()
}

/**
 * 每个模块运行时只保存自己的步骤索引，编译结果可共享。
 * @example 模块内部上下文
 * ```ts
 * const steps = createStepBinding()
 * steps.begin_steps(true, 2)
 * ```
 */
export function createStepBinding() {
  return instantiate<{
    begin_steps: (start: boolean, count: number) => void
    step_action: () => number
    step_complete: (success: boolean, enabled: boolean) => void
    step_ready: () => number
  }>(compiled, [
    'begin_steps',
    'step_action',
    'step_complete',
    'step_ready',
  ])
}
