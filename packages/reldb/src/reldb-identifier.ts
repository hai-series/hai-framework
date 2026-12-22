/** 数据库 Schema 与运行时使用相同的 Rust 标识符校验。 */
import { wasm } from '../../../rust/bindings/generated/reldb.json'
import { compile, inputBuffer, instantiate } from '../../wasm.js'

/**
 * SQLite 线程复用同一编译结果，各自实例化，避免共享可变内存。
 * @example 模块内部上下文
 * ```ts
 * const module = sqliteModule
 * ```
 */
export const sqliteModule = compile(wasm)
const binding = instantiate<{
  wal_budget: (elapsed: number) => number
  wal_retry: (length: number, elapsed: number) => number
  upsert_action: (length: number, changes: number) => number
  tx_action: (phase: number, success: boolean) => number
  lifecycle: (event: number) => number
  input: () => number
  statement_slot: (size: number) => number
  identifier: (size: number) => number
}>(sqliteModule, [
  'wal_budget',
  'wal_retry',
  'input',
  'identifier',
  'statement_slot',
  'upsert_action',
  'tx_action',
  'lifecycle',
])
const { encode } = inputBuffer(binding)
// 只缓存已由 Rust 接受的短标识符，绝不缓存绑定值、SQL 或无效输入。
const identifiers = new Set<string>()

/**
 * 非字符串沿用 Node 正则匹配时的字符串转换。长度上界由 Rust 检查。
 * @example 模块内部上下文
 * ```ts
 * const valid = isIdentifier('orders')
 * ```
 */
export function isIdentifier(value: string): boolean {
  if (identifiers.has(value))
    return true
  if (!binding.identifier(encode(value)))
    return false
  if (identifiers.size < 512 && typeof value === 'string')
    identifiers.add(value)
  return true
}

/**
 * 仅传递 SQL 模板，参数始终由数据库驱动绑定。
 * @example 模块内部上下文
 * ```ts
 * const slot = statementSlot('SELECT ?')
 * ```
 */
export function statementSlot(sql: string): number {
  return binding.statement_slot(encode(sql))
}

/**
 * 仅向模块入口提供生命周期指令，不暴露 WASM 内存。
 * @example 模块内部上下文
 * ```ts
 * const dispatch = lifecycleBinding.lifecycle
 * ```
 */
export const lifecycleBinding = { lifecycle: binding.lifecycle }

/**
 * Rust 选择提交、回滚或故障收尾，驱动只执行已选定的回调。
 * @example 模块内部上下文
 * ```ts
 * const action = transactionAction('work', true)
 * ```
 */
export function transactionAction(phase: 'work' | 'commit' | 'rollback', success: boolean) {
  const code = binding.tx_action({ work: 0, commit: 1, rollback: 2 }[phase], success)
  return ([
    'work',
    'commit',
    'rollback',
    'return',
    'discard',
    'cleanupError',
  ] as const)[code]
}

/**
 * 只传递当前步骤需要的错误码或影响行数，原始 HaiResult 留在执行驱动的闭包内。
 * @example 模块内部上下文
 * ```ts
 * const next = upsertAction('insert', 'hai:reldb:007')
 * ```
 */
export function upsertAction(...step: ['insert', string] | ['update', number | undefined]) {
  const action = step[0] === 'insert'
    ? binding.upsert_action(encode(step[1]), Number.NaN)
    : binding.upsert_action(-1, step[1] ?? Number.NaN)
  return ['inserted', 'update', 'updated'][action]
}
