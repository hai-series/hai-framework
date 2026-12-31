import type { HaiError, HaiResult } from '@h-ai/core'
import type { DmlOperations, ReldbFunctions, ReldbTableDef } from '@h-ai/reldb'
import type { RunnerConfig, RunnerEnvironment, RunnerResources, submitSchema } from './runner-config.js'
import type { RunnerContainerIdentity } from './runner-container.js'
import type { PodmanAdmission } from './runner-podman.js'
import type { RunnerProcessIdentity } from './runner-process.js'
import type { RunnerContext, RunnerEventPage, RunnerEventSink, RunnerEventStatus, RunnerExecution, RunnerJson, RunnerNode, RunnerOwner, RunnerReconciliation, RunnerScope, RunnerStats, RunnerStoredInput, RunnerWarmPool } from './runner-types.js'
import { Buffer } from 'node:buffer'
import { createHash, randomUUID } from 'node:crypto'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { storedRequestSchema } from './runner-config.js'
import { createEventDelivery, DELIVERY, deliveryColumns } from './runner-delivery.js'
import { runnerM } from './runner-i18n.js'
import { checkTimeSchema, isoTime, readTime, runnerClock, timeColumns } from './runner-time.js'
import { HaiRunnerError } from './runner-types.js'

/**
 * 执行、事件与幂等键共用同一数据库。调度操作经 coordinated() 协调，
 * 独立入队走主体分片。执行令牌、代次与数据库时钟约束每次条件写入。
 */
const EXECUTIONS = 'hai_runner_executions'
const EVENTS = 'hai_runner_events'
const NODES = 'hai_runner_nodes'
const GATE = 'hai_runner_gate'
/** 根任务领取互斥但可与结算并行。其他调度操作独占，避免跨行状态变化与领取交错。 */
const POSTGRES_GATE_LOCK = {
  'exclusive': 'UPDATE',
  'claim-root': 'NO KEY UPDATE',
  'finish': 'KEY SHARE',
} as const
const ADMISSION_SHARDS = 16
const IDEMPOTENCY = 'hai_runner_idempotency'
const logger = core.logger.child({ module: 'runner', scope: 'store' })
/** 仍占用执行额度、可续租或可取消的状态；未核验的 unknown 继续占位。 */
const ACTIVE = '(state IN (\'running\', \'cancelling\') OR (state = \'unknown\' AND reconciled_at IS NULL))'
const RETENTION_STATES: readonly RunnerExecution['status'][] = [
  'succeeded',
  'failed',
  'cancelled',
  'unknown',
]
/** 单次清理最多删除的执行数，限制事务长度和数据库压力。 */
const RETENTION_BATCH = 128
/** 单次执行累计事件 JSON 字节上限；与单条事件字节一起在 emit 中判断。 */
const MAX_EVENT_BYTES = 16 * 1024 * 1024
/** 预热记录与任务必须属于同一环境、并发组和池上限，才能直接转交已启动的容器。 */
const SAME_WARM_POOL = `w.pool_fingerprint IS NOT NULL AND w.kind = q.kind AND w.environment_key = q.environment_key
  AND w.concurrency_key = q.concurrency_key AND w.concurrency_limit = q.concurrency_limit AND w.pool_limit = q.pool_limit`

/**
 * PostgreSQL 普通根任务共享本条语句的占用快照。主体只计同类根任务，并发组跨主体和类别。
 * 预热行参与公平排序和组上限计算，不消耗正在执行的名额。未核验的 unknown 仍按 ACTIVE 占位。
 */
const POSTGRES_ROOT_USAGE = {
  prefix: `WITH occupied AS (
    SELECT scope_key, capacity_class, parent_id, concurrency_key, concurrency_limit, warm_state
    FROM ${EXECUTIONS} WHERE ${ACTIVE}
  )`,
  joins: `
    LEFT JOIN (
      SELECT scope_key, capacity_class, COUNT(*) AS total, COUNT(*) FILTER (WHERE warm_state IS NULL) AS running
      FROM occupied WHERE parent_id IS NULL GROUP BY scope_key, capacity_class
    ) scopes ON scopes.scope_key = q.scope_key AND scopes.capacity_class = q.capacity_class
    LEFT JOIN (
      SELECT concurrency_key, MIN(concurrency_limit) AS ceiling, COUNT(*) FILTER (WHERE warm_state IS NULL) AS running
      FROM occupied WHERE concurrency_key IS NOT NULL GROUP BY concurrency_key
    ) limits ON limits.concurrency_key = q.concurrency_key`,
  scopeRunning: 'COALESCE(scopes.running, 0)',
  scopeTotal: 'COALESCE(scopes.total, 0)',
  groupRunning: 'COALESCE(limits.running, 0)',
  groupLimit: 'limits.ceiling',
}

/** 其他领取路径按候选行核对同一组指标，父、子任务分别计算主体占用。 */
function correlatedUsage(parentFilter: 'IS NULL' | 'IS NOT NULL') {
  const scope = `FROM ${EXECUTIONS} a WHERE a.scope_key = q.scope_key AND ${ACTIVE}
    AND a.capacity_class = q.capacity_class AND a.parent_id ${parentFilter}`
  const group = `FROM ${EXECUTIONS} a WHERE a.concurrency_key = q.concurrency_key AND ${ACTIVE}`
  return {
    prefix: '',
    joins: '',
    scopeRunning: `(SELECT COUNT(*) ${scope} AND a.warm_state IS NULL)`,
    scopeTotal: `(SELECT COUNT(*) ${scope})`,
    groupRunning: `(SELECT COUNT(*) ${group} AND a.warm_state IS NULL)`,
    groupLimit: `(SELECT MIN(a.concurrency_limit) ${group})`,
  }
}

/**
 * 每轮先处理父任务控制消息，再领取容器工具、宿主工具和普通任务。
 * @example 模块内部上下文
 * ```ts
 * const first = runnerCategories[0]
 * ```
 */
export const runnerCategories = [
  'control',
  'tool',
  'host-tool',
  'default',
] as const
/**
 * 领取类别使用独立的节点和主体并发预算。
 * @example 模块内部上下文
 * ```ts
 * const category: RunnerCategory = 'host-tool'
 * ```
 */
export type RunnerCategory = typeof runnerCategories[number]

function queueCategory(category: RunnerCategory) {
  return category === 'control'
    ? 'default'
    : category
}
const text = { type: 'TEXT', notNull: true } as const
const nullableText = { type: 'TEXT' } as const
const integer = { type: 'BIGINT', notNull: true } as const
const payload = { type: 'JSON' } as const

/** 执行主表：状态、归属、租约、容量预留、结果与核验凭据都在同一行，领取和结算因此可以原子提交。 */
const executions: ReldbTableDef = {
  id: { ...text, primaryKey: true },
  execution_token: text,
  manual_retention: { ...integer, defaultValue: 0 },
  scope_key: text,
  reuse_key: { ...nullableText, unique: true },
  request_key: text,
  kind: text,
  request_json: payload,
  environment_key: nullableText,
  state: text,
  reason: nullableText,
  owner_node: nullableText,
  owner_generation: nullableText,
  owner_process_json: payload,
  pinned_node: nullableText,
  pinned_generation: nullableText,
  parent_id: nullableText,
  leased_until: integer,
  queue_until: integer,
  run_until: integer,
  event_sequence: integer,
  event_bytes: { ...integer, defaultValue: 0 },
  cpu_milli: integer,
  memory_mib: integer,
  pids: integer,
  scratch_mib: integer,
  nested_podman: { ...integer, defaultValue: 0 },
  result_json: payload,
  created_at: integer,
  updated_at: integer,
  container_json: payload,
  reconciliation_json: payload,
  reconciled_at: { type: 'BIGINT' },
  capacity_class: text,
  concurrency_key: nullableText,
  concurrency_limit: integer,
  pool_fingerprint: nullableText,
  pool_limit: { type: 'BIGINT' },
  warm_state: nullableText,
}

/**
 * 持久执行保存受信提交的业务输入、语言、环境快照和已检查限额。
 * @example 模块内部上下文
 * ```ts
 * function maxMillis(plan: StoredRequest) { return plan.runTimeoutMs }
 * ```
 */
type StoredRequest = ReturnType<typeof storedRequestSchema.parse>

/**
 * 事务使用的执行记录；时钟字段从 SQL 返回并在公开投影时转换。
 * @example 模块内部上下文
 * ```ts
 * function publicView(row: ExecutionRow) { return project(row) }
 * ```
 */
interface ExecutionRow {
  id: string
  execution_token: string
  manual_retention: number | string
  scope_key: string
  request_key: string
  kind: string
  request_json: StoredRequest | string
  state: RunnerExecution['status']
  reason: RunnerExecution['failure'] | null
  owner_node: string | null
  owner_generation: string | null
  owner_process_json: RunnerProcessIdentity | string | null
  environment_key: string | null
  parent_id: string | null
  leased_until: string | number
  run_until: string | number
  result_json: { value: RunnerJson } | string | null
  created_at: string | number
  updated_at: string | number
  container_json: RunnerContainerIdentity | string | null
  reconciled_at: string | number | null
  pool_fingerprint: string | null
}

/**
 * 状态轮询所需列，避免为每次读取传输原始输入。
 * @example 模块内部上下文
 * ```ts
 * function status(row: ExecutionSummary) { return row.state }
 * ```
 */
type ExecutionSummary = Pick<ExecutionRow, 'id' | 'execution_token' | 'state' | 'reason' | 'owner_node' | 'owner_generation' | 'result_json' | 'created_at' | 'updated_at' | 'reconciled_at'>

/**
 * 输入枚举所需列。只在按 ID 查询时另外取结果和执行者。
 * @example 模块内部上下文
 * ```ts
 * function mode(row: InputRow) { return Number(row.manual_retention) }
 * ```
 */
type InputRow = Pick<ExecutionRow, 'id' | 'kind' | 'execution_token' | 'manual_retention' | 'request_json' | 'state' | 'created_at' | 'updated_at' | 'reconciled_at'>

/**
 * 单次执行标识。重用幂等键时，同一进程也可能再次领取相同 ID。
 * @example 模块内部上下文
 * ```ts
 * function token(lease: RunnerLease) { return lease.executionToken }
 * ```
 */
export type RunnerLease = Pick<RunnerContext, 'id' | 'executionToken'>

/**
 * 当前领取只供本节点调用其注册的处理器。
 * @example 模块内部上下文
 * ```ts
 * function input(claimed: RunnerClaim) { return claimed.request.input }
 * ```
 */
export interface RunnerClaim extends RunnerLease {
  kind: string
  parentId?: string
  warmId?: string
  request: StoredRequest
}

/**
 * 执行生命周期的存储操作，无进程级锁替代数据库原子提交。
 * @example 模块内部上下文
 * ```ts
 * async function read(store: RunnerStore) { return store.get({ tenantId: 'work', userId: 'alice' }, '123') }
 * ```
 */
export type RunnerStore = ReturnType<typeof makeStore>

/** 对已校验 JSON 递归排序属性后序列化；重试时属性顺序变化不会改变幂等身份。 */
function canonical(value: RunnerJson): string {
  if (Array.isArray(value))
    return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object')
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

/** 对规范化 JSON 取 sha256；执行 ID、复用键、请求指纹和事件 ID 都由它派生。 */
function hash(value: RunnerJson) {
  return createHash('sha256').update(canonical(value)).digest('hex')
}

/** 预热目标只决定待命数量，不参与持久池配置和请求身份。 */
function warmPoolPolicy({ kind, key, environmentId, maxRunning, maxTotal }: RunnerWarmPool) {
  return {
    kind,
    key,
    environmentId,
    maxRunning,
    maxTotal,
  }
}

/** 池执行约束与环境的快照指纹，不含就绪目标。 */
function warmPoolFingerprint(pool: RunnerWarmPool, environment: RunnerEnvironment) {
  return hash({
    pool: warmPoolPolicy(pool),
    environment,
  })
}

/** MySQL 可能把 JSON 列作为字符串返回，读取时统一解析成对象。 */
function databaseValue<T>(value: T | string): T {
  return typeof value === 'string'
    ? JSON.parse(value) as T
    : value
}

/** 主体与请求快照必须相符。缺少 input 和合法的 JSON null 必须区分。 */
function readStoredRequest(row: InputRow, scope: RunnerScope) {
  try {
    const saved = storedRequestSchema.safeParse(databaseValue(row.request_json))
    if (saved.success && saved.data.scope.tenantId === scope.tenantId && saved.data.scope.userId === scope.userId
      && /^[a-f0-9]{32}$/u.test(row.execution_token) && [0, 1].includes(Number(row.manual_retention))) {
      return saved.data
    }
  }
  catch {
    // 驱动可能直接返回损坏的 JSON 字符串，不能跳过该行或把输入当作空值。
  }
  return undefined
}

function invalidStoredRequest() {
  return core.err(HaiRunnerError.STORED_REQUEST_INVALID, runnerM('runner_storedRequestInvalid'))
}

/** 投影成公开回执；只有节点和启动代次都写入时才暴露 owner，output 从 value 包装中展开。 */
function project(row: ExecutionSummary, environmentId?: string): RunnerExecution {
  return {
    id: row.id,
    revision: hash(['revision', row.execution_token]),
    status: row.state,
    owner: row.owner_node && row.owner_generation
      ? { nodeId: row.owner_node, generation: row.owner_generation }
      : undefined,
    environmentId,
    output: row.result_json === null
      ? undefined
      : databaseValue<{ value: RunnerJson }>(row.result_json).value,
    failure: row.reason ?? undefined,
    createdAt: isoTime(row.created_at),
    updatedAt: isoTime(row.updated_at),
    reconciledAt: row.reconciled_at === null
      ? undefined
      : isoTime(row.reconciled_at),
  }
}

/** 公开回执额外带上环境 ID，调用方据此确认任务使用的是哪个容器环境。 */
function projectRequest(row: ExecutionRow) {
  return project(row, databaseValue<StoredRequest>(row.request_json).environment?.id)
}

/** 以下错误统一映射持久层失败、租约丢失、记录不存在、条件冲突和额度不足，避免 SQL 细节泄漏给调用方。 */
function unavailable() {
  return core.err(HaiRunnerError.UNAVAILABLE, runnerM('runner_unavailable'))
}

function lost() {
  return core.err(HaiRunnerError.LEASE_LOST, runnerM('runner_leaseLost'))
}

function eventLimit() {
  return core.err(HaiRunnerError.EVENT_LIMIT, runnerM('runner_eventLimit'))
}

function missing() {
  return core.err(HaiRunnerError.NOT_FOUND, runnerM('runner_notFound'))
}

function conflict() {
  return core.err(HaiRunnerError.CONFLICT, runnerM('runner_conflict'))
}

function overflow() {
  return core.err(HaiRunnerError.CAPACITY, runnerM('runner_capacity'))
}

/** 数据库失败抛给事务包装以触发回滚。 */
function data<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error('Runner database operation failed', { cause: result.error })
  return result.data
}

/**
 * tx.wrap 保留回调异常，data 和外置暂存把 RelDB 失败放在其 cause 中。
 * 只取已知的错误码和追踪编号，事件正文、执行令牌和驱动异常不进入 Runner 日志。
 */
function databaseDiagnostic(error: HaiError, phase = 'transaction') {
  const failure = error.cause instanceof Error
    ? error.cause.cause
    : undefined
  const database = failure && typeof failure === 'object' && 'code' in failure
    && typeof failure.code === 'string' && /^hai:reldb:\d{3}$/.test(failure.code)
    ? failure
    : error
  const traceId = 'traceId' in database
    ? database.traceId
    : undefined
  return {
    phase: database === error
      ? 'transaction'
      : phase,
    databaseErrorCode: database.code,
    traceId: typeof traceId === 'string' && /^[\w.:-]{1,128}$/.test(traceId)
      ? traceId
      : undefined,
  }
}

/**
 * PostgreSQL 只串行化需要核算同一份容量的领取。普通根任务结算只释放或保留占用，
 * 因此可与根任务领取并行。子任务领取、关联受理和维护保持独占，避免父子状态越过提交边界。
 * 所有路径先锁协调行，再锁执行行。遇到竞争的后台操作释放连接，交给原有调度周期处理。
 */
async function coordinated<T>(
  action: (sql: DmlOperations) => Promise<HaiResult<T>>,
  whenBusy?: HaiResult<T>,
  operation: keyof typeof POSTGRES_GATE_LOCK = 'exclusive',
): Promise<HaiResult<T>> {
  const database = reldb.config?.type
  const response = await reldb.tx.wrap(async (tx) => {
    if (database === 'postgresql' || (database === 'mysql' && whenBusy)) {
      const strength = database === 'postgresql'
        ? POSTGRES_GATE_LOCK[operation]
        : 'UPDATE'
      const gate = `SELECT id FROM ${GATE} WHERE id = 1`
      const locked = data(await tx.get(`${gate} FOR ${strength}${whenBusy ? ' SKIP LOCKED' : ''}`))
      if (!locked) {
        if (!whenBusy || (database === 'postgresql' && operation === 'finish' && !data(await tx.get(gate))))
          return unavailable()
        return whenBusy
      }
    }
    // PostgreSQL 已持有所需行锁，额外更新 revision 会把共享结算重新升级为排他写入。
    if (database !== 'postgresql') {
      const gate = data(await tx.execute(`UPDATE ${GATE} SET revision = revision + 1 WHERE id = 1`))
      if (gate.changes !== 1)
        return unavailable()
    }
    return action(tx)
  })
  if (response.success)
    return response.data
  if (operation !== 'finish')
    return unavailable()
  return core.err({
    ...HaiRunnerError.UNAVAILABLE,
    message: runnerM('runner_unavailable'),
    traceId: databaseDiagnostic(response.error).traceId,
  })
}

/** 按执行 ID 和主体哈希读取整行；主体不匹配等价于记录不存在。 */
async function find(sql: DmlOperations, id: string, scopeKey: string) {
  return data(await sql.get<ExecutionRow>(`SELECT * FROM ${EXECUTIONS} WHERE id = ? AND scope_key = ?`, [id, scopeKey]))
}

/** 把资源对象换算成调度用的库列；CPU 存毫核，未指定资源时四个列都写 0，但仍计入并发任务数。 */
function columns(resources: RunnerResources | undefined): [number, number, number, number] {
  return resources
    ? [
        Math.ceil(resources.cpu * 1000),
        resources.memoryMiB,
        resources.pids,
        resources.scratchMiB,
      ]
    : [0, 0, 0, 0]
}

/** 判断覆盖后的资源是否全部落在环境上限内；超出时提交返回 CAPACITY。 */
function within(actual: RunnerResources, ceiling: RunnerResources) {
  return actual.cpu <= ceiling.cpu && actual.memoryMiB <= ceiling.memoryMiB
    && actual.pids <= ceiling.pids && actual.scratchMiB <= ceiling.scratchMiB
}

const indexes: [string, string, string[]][] = [
  [
    EXECUTIONS,
    'hai_runner_queue_idx',
    ['state', 'kind', 'created_at'],
  ],
  [
    EXECUTIONS,
    'hai_runner_owner_idx',
    ['owner_node', 'state', 'leased_until'],
  ],
  [
    EXECUTIONS,
    'hai_runner_scope_idx',
    ['scope_key', 'capacity_class', 'state'],
  ],
  [
    EXECUTIONS,
    'hai_runner_input_idx',
    [
      'scope_key',
      'kind',
      'created_at',
      'id',
    ],
  ],
  [
    EXECUTIONS,
    'hai_runner_concurrency_idx',
    ['concurrency_key', 'state'],
  ],
  [
    EXECUTIONS,
    'hai_runner_parent_idx',
    ['parent_id'],
  ],
  [
    EXECUTIONS,
    'hai_runner_retention_idx',
    [
      'manual_retention',
      'state',
      'reconciled_at',
      'updated_at',
      'id',
    ],
  ],
  [
    EXECUTIONS,
    'hai_runner_queue_due_idx',
    ['state', 'queue_until'],
  ],
  [
    EXECUTIONS,
    'hai_runner_lease_due_idx',
    ['state', 'leased_until'],
  ],
  [
    EXECUTIONS,
    'hai_runner_run_due_idx',
    ['state', 'run_until'],
  ],
  [
    DELIVERY,
    'hai_runner_delivery_due_idx',
    [
      'sink_id',
      'replay',
      'blocked',
      'retry_at',
    ],
  ],
  [
    EVENTS,
    'hai_runner_event_cursor_idx',
    ['execution_id', 'sequence_number'],
  ],
  [
    IDEMPOTENCY,
    'hai_runner_idempotency_execution_idx',
    ['execution_id'],
  ],
]

/**
 * 初始化可重复执行；SQLite 用于单机，所有后端都使用同一套事务门闩。
 * @example 模块内部上下文
 * ```ts
 * async function buildTables() { return readyStore() }
 * ```
 */
export async function readyStore(): Promise<HaiResult<void>> {
  if (!reldb.isInitialized)
    return unavailable()
  const type = reldb.config?.type
  const initialized = await reldb.prepareSchema('hai:runner:schema', async (db) => {
    if (type === 'mysql')
      return readySchema(db)
    const pg = type === 'postgresql'
    const before = await checkTimeSchema(db.sql, pg)
    if (!before.success)
      return before
    const ready = await readySchema(db)
    if (!ready.success || before.data)
      return ready
    // 仅在首次建空表的事务内固定排序规则。运行账号对已建表只做校验。
    if (pg) {
      for (const [name, fields] of Object.entries(timeColumns)) {
        const columns = Object.keys(fields).map(field => `ALTER COLUMN ${field} TYPE TEXT COLLATE "C"`)
        const result = await db.sql.execute(`ALTER TABLE ${name} ${columns.join(', ')}`)
        if (!result.success)
          return result
      }
    }
    const checked = await checkTimeSchema(db.sql, pg)
    return checked.success
      ? core.ok(undefined)
      : checked
  })
  if (initialized.success || initialized.error.code === HaiRunnerError.UNAVAILABLE.code)
    return initialized
  return core.err(HaiRunnerError.UNAVAILABLE, runnerM('runner_unavailable'), initialized.error)
}

/**
 * 幂等创建持久表和索引，并核对已有表包含所有必需列；最后写入 id=1 的协调行。
 * MySQL 缺少 CREATE INDEX IF NOT EXISTS，失败时改为核对实际列组成。
 */
async function readySchema({ ddl, sql }: Pick<ReldbFunctions, 'ddl' | 'sql'>): Promise<HaiResult<void>> {
  const type = reldb.config?.type
  for (const [name, def] of [
    [
      GATE,
      {
        id: { ...integer, primaryKey: true },
        revision: integer,
      },
    ],
    [
      NODES,
      {
        generation: { ...text, primaryKey: true },
        node_id: text,
        draining: integer,
        seen_at: integer,
        expires_at: integer,
        limits_json: payload,
      },
    ],
    [EXECUTIONS, executions],
    [DELIVERY, deliveryColumns],
    [
      IDEMPOTENCY,
      {
        id: { ...text, primaryKey: true },
        execution_id: {
          ...text,
          references: { table: EXECUTIONS, column: 'id', onDelete: 'CASCADE' },
        },
      },
    ],
    [
      EVENTS,
      {
        id: { ...text, primaryKey: true },
        execution_id: text,
        sequence_number: integer,
        event_json: payload,
        created_at: integer,
      },
    ],
  ] satisfies [string, ReldbTableDef][]) {
    const columns: ReldbTableDef = { ...def }
    if (type !== 'mysql') {
      for (const [field, required] of Object.entries(timeColumns[name] ?? {}))
        columns[field] = required ? text : nullableText
    }
    const result = await ddl.createTable(name, columns)
    if (!result.success && type === 'postgresql')
      return result
    const existing = await reldb.schemaColumns(name, sql)
    if (!existing.success || Object.keys(def).some(column => !existing.data.includes(column)))
      return unavailable()
  }

  for (const [table, name, fields] of indexes) {
    const result = await ddl.createIndex(table, name, { columns: fields })
    if (!result.success) {
      // MySQL 缺少 CREATE INDEX IF NOT EXISTS；并发初始化后核对索引实际列。
      if (type !== 'mysql')
        return result
      const existing = await sql.query<{ column_name: string }>(
        'SELECT COLUMN_NAME AS column_name FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? ORDER BY SEQ_IN_INDEX',
        [table, name],
      )
      if (!existing.success || JSON.stringify(existing.data.map(row => row.column_name)) !== JSON.stringify(fields))
        return unavailable()
    }
  }

  const syntax = type === 'mysql'
    ? ' ON DUPLICATE KEY UPDATE id = id'
    : ' ON CONFLICT (id) DO NOTHING'
  const seeds = Array.from({
    length: type === 'sqlite'
      ? 1
      : ADMISSION_SHARDS + 1,
  }, (_, index) => index + 1)
  const seed = await sql.execute(`INSERT INTO ${GATE} (id, revision) VALUES ${seeds.map(() => '(?, 0)').join(', ')}${syntax}`, seeds)
  return seed.success
    ? core.ok(undefined)
    : unavailable()
}

/**
 * 管理任务持久化、资源预留和条件提交。
 * @example 模块内部上下文
 * ```ts
 * function controller(config: RunnerConfig, owner: RunnerOwner) { return makeStore(config, owner, new Map()) }
 * ```
 */
export function makeStore(config: RunnerConfig, owner: RunnerOwner, podmanAdmission: PodmanAdmission, ownerProcess?: RunnerProcessIdentity, eventSink?: RunnerEventSink) {
  const envById = new Map(config.environments.map(item => [item.id, item]))
  const localEnvironments = config.environments.filter(item => !item.architecture || item.architecture === process.arch)
  const envKeys = localEnvironments.filter(item => !item.runtimeProfile).map(item => hash(item))
  const nestedEnvironments = localEnvironments.flatMap((item) => {
    const slots = podmanAdmission.get(item.id)
    return slots?.length
      ? [
          {
            key: hash(item),
            slots: item.network ? 1 : slots.length,
          },
        ]
      : []
  })
  const databaseType = reldb.config?.type
  // MySQL 的默认排序规则可能忽略大小写；任务类型按原始标识精确匹配。
  const kindFilter = databaseType === 'mysql'
    ? 'kind = CAST(? AS BINARY)'
    : 'kind = ?'
  const clock = runnerClock(databaseType)
  const { now, statementTime, extend, cutoff, empty } = clock
  const delivery = createEventDelivery(config, owner, clock, eventSink)
  const executionWrites = new Map<string, Promise<unknown>>()
  const resultValue = databaseType === 'postgresql'
    ? 'CAST(? AS JSONB)'
    : databaseType === 'mysql'
      ? 'CAST(CONVERT(? USING utf8mb4) AS JSON)'
      : '?'
  const processJson = ownerProcess
    ? JSON.stringify(ownerProcess)
    : null
  const environmentPath = reldb.json.extract('request_json', '$.environment.id')
  const environmentProjection = databaseType === 'mysql'
    ? `JSON_UNQUOTE(${environmentPath.sql})`
    : databaseType === 'postgresql'
      ? 'request_json #>> ?::text[]'
      : environmentPath.sql

  /**
   * PostgreSQL 到 COMMIT 完成才释放执行行。同代的事件、心跳和结算先在本机按到达顺序排队，
   * 避免等待自己的行锁，也让持续写事件的任务有机会续租。前一次失败不重放、不阻止后续检查。
   * 排队不占用连接，外置发布在队列之外。跨节点归属仍由取锁后的数据库时钟和条件写入判定。
   */
  function inExecutionOrder<T>(token: string, write: () => Promise<T>): Promise<T> {
    if (databaseType !== 'postgresql')
      return write()
    const previous = executionWrites.get(token)
    const pending = previous
      ? previous.then(write, write)
      : write()
    executionWrites.set(token, pending)
    return pending.finally(() => {
      if (executionWrites.get(token) === pending)
        executionWrites.delete(token)
    })
  }

  async function lockExecutionRow(sql: DmlOperations, id: string, skipLocked = false) {
    // PostgreSQL 可能在等待行锁前已求值 WHERE；先取锁再执行带存储端时钟的条件写入。
    if (databaseType !== 'postgresql' && !(databaseType === 'mysql' && skipLocked))
      return true
    const lock = skipLocked ? ' FOR UPDATE SKIP LOCKED' : ' FOR UPDATE'
    return !!data(await sql.get(`SELECT id FROM ${EXECUTIONS} WHERE id = ?${lock}`, [id]))
  }

  /**
   * PostgreSQL 先取行锁再执行带存储端时钟的条件写入。后台操作在 PostgreSQL 和 MySQL
   * 上遇到已锁行时可延后，不为这条任务占住连接。
   */
  async function withExecutionLock<T>(id: string, action: (sql: DmlOperations) => Promise<HaiResult<T>>, whenBusy?: HaiResult<T>): Promise<HaiResult<T>> {
    if (databaseType !== 'postgresql' && !(databaseType === 'mysql' && whenBusy))
      return action(reldb.sql)
    const result = await reldb.tx.wrap(async (sql) => {
      const locked = await lockExecutionRow(sql, id, whenBusy !== undefined)
      if (!locked && whenBusy) {
        const existing = data(await sql.get(`SELECT id FROM ${EXECUTIONS} WHERE id = ?`, [id]))
        return existing
          ? whenBusy
          : lost()
      }
      return action(sql)
    })
    return result.success
      ? result.data
      : unavailable()
  }

  /** 读取状态轮询需要的列；resolveAlias 为真时同时按幂等别名定位原执行。 */
  async function summary(id: string, scopeKey: string, resolveAlias = false) {
    const executionId = resolveAlias
      ? `(SELECT execution_id FROM ${IDEMPOTENCY} WHERE id = ?)`
      : '?'
    const row = data(await reldb.sql.get<ExecutionSummary & { environment_id: string | null }>(`
      SELECT id, execution_token, state, reason, owner_node, owner_generation, result_json, created_at, updated_at, reconciled_at,
        ${environmentProjection} AS environment_id
      FROM ${EXECUTIONS} WHERE id = ${executionId} AND scope_key = ?`, [...environmentPath.params, id, scopeKey]))
    return row
      ? project(row, row.environment_id ?? undefined)
      : undefined
  }

  /**
   * 判断父任务是否已结算或已核验，用于宿主任务核验前的证据检查。
   * 只认同主体下仍由同一节点和代次持有的父记录，避免父任务被替换后误放行。
   */
  async function parentSettled(sql: DmlOperations, row: ExecutionRow) {
    if (!row.parent_id)
      return true
    const parent = data(await sql.get<{ state: string, reconciled_at: number | string | null }>(`
      SELECT state, reconciled_at FROM ${EXECUTIONS}
      WHERE id = ? AND owner_node = ? AND owner_generation = ? AND scope_key = ?`, [
      row.parent_id,
      row.owner_node,
      row.owner_generation,
      row.scope_key,
    ]))
    return !!parent && (parent.state === 'unknown'
      ? parent.reconciled_at !== null
      : ['succeeded', 'failed', 'cancelled'].includes(parent.state))
  }

  /** 排队超时和旧租约都由数据库时钟判断。未知副作用保留原资源预留。 */
  async function sweep(sql: DmlOperations) {
    async function updateDue(changes: string, due: (time: string) => string) {
      // 持有调度协调行时不能等待某条执行的行锁。先锁定可处理的候选，再按实时时钟复核。
      // 跳过的执行保持原状态和资源占用，后续轮询仍可结算。
      const candidates = databaseType === 'postgresql'
        ? `id IN (SELECT id FROM ${EXECUTIONS} WHERE ${due(statementTime)} FOR UPDATE SKIP LOCKED) AND `
        : ''
      data(await sql.execute(`UPDATE ${EXECUTIONS} SET ${changes}, updated_at = ${now}
        WHERE ${candidates}${due(now)}`))
    }
    await updateDue('state = \'failed\', reason = \'queue-timeout\', reuse_key = NULL', time => `state = 'queued' AND queue_until <= ${time}`)
    await updateDue('state = \'unknown\', reason = \'owner-lost\'', time => `state IN ('running', 'cancelling') AND leased_until <= ${time}`)
    await updateDue('state = \'cancelling\', reason = \'run-timeout\'', time => `state = 'running' AND run_until <= ${time} AND leased_until > ${time}`)
  }

  /**
   * 取保留期过期的候选：已结算执行从 updated_at 起算，已核验 unknown 从 reconciled_at 起算；
   * 仍被未清理子记录引用的父任务暂不删除。各状态利用索引限量，交给数据库合并排序。
   */
  async function expired(sql: DmlOperations, limit: number) {
    const candidates = RETENTION_STATES.map((state) => {
      const endedAt = state === 'unknown'
        ? 'q.reconciled_at'
        : 'q.updated_at'
      return `SELECT * FROM (
        SELECT q.id, ${endedAt} AS ended_at, q.updated_at FROM ${EXECUTIONS} q
        WHERE q.manual_retention = 0 AND q.state = ? AND q.reconciled_at ${state === 'unknown'
          ? 'IS NOT NULL'
          : 'IS NULL'}
          AND ${endedAt} <= ${cutoff}
          AND NOT EXISTS (SELECT 1 FROM ${DELIVERY} pending WHERE pending.id = q.id AND pending.pending_json IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM ${EXECUTIONS} child WHERE child.parent_id = q.id)
        ORDER BY ${endedAt}, q.updated_at, q.id LIMIT ?
      ) AS ${state}_candidates`
    })
    const params = RETENTION_STATES.flatMap(state => [state, config.retentionMs, limit])
    return data(await sql.query<{ id: string, ended_at: number | string }>(`
      SELECT id, ended_at FROM (${candidates.join(' UNION ALL ')}) AS expired
      ORDER BY ended_at, updated_at, id LIMIT ?`, [...params, limit]))
  }

  /** 调用方已在协调事务内核对状态和子记录。删除行数异常须抛错回滚事件与级联删除的幂等映射。 */
  async function removeExecutions(sql: DmlOperations, ids: string[], manual?: { scopeKey: string, kind: string, executionToken: string }) {
    const keys = ids.map(() => '?').join(', ')
    data(await sql.execute(`DELETE FROM ${DELIVERY} WHERE id IN (${keys}) AND pending_json IS NULL`, ids))
    data(await sql.execute(`DELETE FROM ${EVENTS} WHERE execution_id IN (${keys})`, ids))
    const guard = manual
      ? 'manual_retention = 1 AND scope_key = ? AND kind = ? AND execution_token = ?'
      : 'manual_retention = 0'
    const params = manual
      ? [
          ...ids,
          manual.scopeKey,
          manual.kind,
          manual.executionToken,
        ]
      : ids
    const removed = data(await sql.execute(`DELETE FROM ${EXECUTIONS} WHERE id IN (${keys}) AND ${guard}`, params))
    if (removed.changes !== ids.length)
      throw new Error('Runner execution deletion count mismatch')
    return removed.changes
  }

  const cleanup = { removed: 0, failures: 0, elapsedMs: 0 }
  return {
    delivery,
    /** 用数据库时间记录独立代次，进程重启不会覆盖上一代的状态。 */
    async publishNode(draining: boolean): Promise<HaiResult<void>> {
      const update = databaseType === 'mysql'
        ? 'ON DUPLICATE KEY UPDATE draining = VALUES(draining), seen_at = VALUES(seen_at), expires_at = VALUES(expires_at)'
        : 'ON CONFLICT (generation) DO UPDATE SET draining = excluded.draining, seen_at = excluded.seen_at, expires_at = excluded.expires_at'
      const saved = await reldb.sql.execute(`INSERT INTO ${NODES} (generation, node_id, draining, seen_at, expires_at, limits_json)
        VALUES (?, ?, ?, ${now}, ${extend}, ${resultValue}) ${update}`, [
        owner.generation,
        owner.nodeId,
        Number(draining),
        config.leaseMs,
        JSON.stringify({
          'default': config.maxRunning,
          'tool': config.toolMaxRunning,
          'host-tool': config.hostToolMaxRunning,
          'control': config.maxControlRunning,
        }),
      ])
      return saved.success
        ? core.ok(undefined)
        : unavailable()
    },
    async retireNode() {
      return reldb.sql.execute(`DELETE FROM ${NODES} WHERE generation = ?`, [owner.generation])
    },
    async pruneNodes() {
      return reldb.sql.execute(`DELETE FROM ${NODES} WHERE expires_at <= ${statementTime}`)
    },
    async nodes(): Promise<HaiResult<RunnerNode[]>> {
      const rows = await reldb.sql.query<{
        generation: string
        node_id: string
        draining: number | string
        seen_at: number | string
        expires_at: number | string
        limits_json: Record<RunnerCategory, number> | string
        owner_generation: string | null
        category: RunnerCategory | null
        occupied: number | string | null
      }>(`SELECT n.*, used.owner_generation, used.category, used.occupied FROM ${NODES} n
        LEFT JOIN (SELECT owner_node, owner_generation,
          CASE WHEN parent_id IS NULL THEN capacity_class ELSE 'control' END AS category, COUNT(*) AS occupied
          FROM ${EXECUTIONS} WHERE ${ACTIVE} GROUP BY owner_node, owner_generation, capacity_class, parent_id) used
        ON used.owner_node = n.node_id WHERE n.expires_at > ${statementTime} ORDER BY n.node_id, n.generation`)
      if (!rows.success)
        return unavailable()
      const nodes = new Map<string, RunnerNode>()
      try {
        for (const row of rows.data) {
          const limits = databaseValue<Record<RunnerCategory, number>>(row.limits_json)
          const node = nodes.get(row.generation) ?? {
            nodeId: row.node_id,
            generation: row.generation,
            draining: !!Number(row.draining),
            lastSeenAt: isoTime(row.seen_at),
            expiresAt: isoTime(row.expires_at),
            active: 0,
            slots: {
              'default': { used: 0, limit: limits.default },
              'tool': { used: 0, limit: limits.tool },
              'host-tool': { used: 0, limit: limits['host-tool'] },
              'control': { used: 0, limit: limits.control },
            },
          }
          if (row.category)
            node.slots[row.category].used += Number(row.occupied)
          if (row.generation === row.owner_generation)
            node.active += Number(row.occupied)
          nodes.set(row.generation, node)
        }
        return core.ok([
          ...nodes.values(),
        ])
      }
      catch {
        return unavailable()
      }
    },
    /** 单独调用以免在热路径执行全表统计。监控信息不参与调度决策。 */
    async stats(): Promise<HaiResult<RunnerStats>> {
      try {
        const counts = data(await reldb.sql.get<Record<string, number | string | null>>(`
          SELECT COUNT(*) AS jobs, SUM(event_bytes) AS bytes_used,
            SUM(CASE WHEN state='unknown' AND reconciled_at IS NULL THEN 1 ELSE 0 END) AS unresolved,
            MIN(CASE WHEN state='queued' THEN created_at END) AS oldest,
            (SELECT COUNT(*) FROM ${EVENTS}) AS events_count,
            (SELECT COUNT(*) FROM ${IDEMPOTENCY}) AS keys_count
          FROM ${EXECUTIONS}`))
        if (!counts)
          return unavailable()
        const backlog = data(await reldb.sql.get<{ pending: number, bytes: number, blocked: number }>(`
          SELECT COUNT(*) AS pending, SUM(pending_bytes) AS bytes, SUM(blocked) AS blocked
          FROM ${DELIVERY} WHERE pending_json IS NOT NULL`))
        const oldest = (await expired(reldb.sql, 1))[0]
        const storage = databaseType === 'postgresql'
          ? data(await reldb.sql.query<{ name: string, allocated: string, indexes: string, dead: string }>(`
            SELECT relname AS name, pg_table_size(relid) AS allocated, pg_indexes_size(relid) AS indexes, n_dead_tup AS dead
            FROM pg_catalog.pg_stat_user_tables WHERE schemaname=current_schema() AND relname IN (?, ?, ?, ?, ?, ?) ORDER BY relname`, [
              DELIVERY,
              EXECUTIONS,
              EVENTS,
              IDEMPOTENCY,
              GATE,
              NODES,
            ])).map(row => ({
              table: row.name,
              tableBytes: Number(row.allocated),
              indexBytes: Number(row.indexes),
              deadTuples: Number(row.dead),
            }))
          : undefined
        return core.ok({
          executions: Number(counts.jobs),
          events: Number(counts.events_count),
          eventBytes: Number(counts.bytes_used),
          delivery: {
            pending: Number(backlog?.pending ?? 0),
            bytes: Number(backlog?.bytes ?? 0),
            blocked: Number(backlog?.blocked ?? 0),
          },
          idempotencyKeys: Number(counts.keys_count),
          unresolved: Number(counts.unresolved),
          oldestDueAt: oldest
            ? isoTime(readTime(oldest.ended_at) + config.retentionMs)
            : null,
          oldestQueuedAt: counts.oldest === null
            ? null
            : isoTime(counts.oldest),
          cleanup: { ...cleanup, perSecond: cleanup.removed * 1000 / Math.max(1, cleanup.elapsedMs) },
          storage,
        })
      }
      catch {
        return unavailable()
      }
    },
    /** 先做一次无锁预检，避免所有空轮询都去竞争协调行；确认有过期任务后再串行结算。 */
    async sweep(): Promise<HaiResult<void>> {
      const due = await reldb.sql.get<{ id: string }>(`
        SELECT id FROM ${EXECUTIONS} WHERE (state = 'queued' AND queue_until <= ${statementTime})
          OR (state IN ('running', 'cancelling') AND leased_until <= ${statementTime})
          OR (state = 'running' AND run_until <= ${statementTime}) LIMIT 1`)
      if (!due.success)
        return unavailable()
      if (!due.data)
        return core.ok(undefined)
      return coordinated(async (sql) => {
        await sweep(sql)
        return core.ok(undefined)
      }, core.ok(undefined))
    },

    /**
     * 保留期清理：先在事务外确认存在过期记录，再串行取一批。
     * 同一事务先删事件再删执行；附加幂等键由外键级联删除，删除父任务前已排除仍有子记录的行。
     */
    async prune(): Promise<HaiResult<number>> {
      const started = performance.now()
      const result = await this.pruneBatch()
      if (result.success)
        cleanup.removed += result.data
      else
        cleanup.failures++
      if (!result.success || result.data)
        cleanup.elapsedMs += performance.now() - started
      return result
    },
    async pruneBatch(): Promise<HaiResult<number>> {
      try {
        if (!(await expired(reldb.sql, 1)).length)
          return core.ok(0)
      }
      catch {
        return unavailable()
      }
      return coordinated(async (sql) => {
        const entries = await expired(sql, RETENTION_BATCH)
        if (!entries.length)
          return core.ok(0)
        return core.ok(await removeExecutions(sql, entries.map(entry => entry.id)))
      }, core.ok(0))
    },

    /** 只接受已核验的 unknown 或普通终态。不存在与主体、类型不匹配均按已删除处理。 */
    async purge(scope: RunnerScope, kind: string, { id, executionToken }: RunnerLease) {
      const scopeKey = hash([scope.tenantId, scope.userId])
      return coordinated<{ removed: boolean }>(async (sql) => {
        const row = data(await sql.get<Pick<ExecutionRow, 'kind' | 'execution_token' | 'manual_retention' | 'state' | 'reconciled_at'> & { has_children: number | boolean }>(`
          SELECT q.kind, q.execution_token, q.manual_retention, q.state, q.reconciled_at,
            (EXISTS (SELECT 1 FROM ${EXECUTIONS} child WHERE child.parent_id = q.id)
             OR EXISTS (SELECT 1 FROM ${DELIVERY} d WHERE d.id = q.id AND d.pending_json IS NOT NULL)) AS has_children
          FROM ${EXECUTIONS} q WHERE q.id = ? AND q.scope_key = ? AND q.kind = ?`, [id, scopeKey, kind]))
        if (!row || row.kind !== kind)
          return core.ok({ removed: false })
        if (row.execution_token !== executionToken || Number(row.manual_retention) !== 1 || Number(row.has_children)
          || !RETENTION_STATES.includes(row.state) || (row.state === 'unknown') !== (row.reconciled_at !== null)) {
          return conflict()
        }
        await removeExecutions(sql, [id], { scopeKey, kind, executionToken })
        return core.ok({ removed: true })
      })
    },

    /**
     * 持久受理一次提交。
     * - 执行 ID 由主体、kind 和 idempotencyKey 派生；带 reuseKey 时再按复用键找已有执行。
     * - 已存在记录时用请求指纹比对内容，一致才复用，否则 CONFLICT。
     * - 新建时校验环境、父任务、排队额度，并把父任务的节点和代次写入 pinned_*。
     */
    async submit(request: ReturnType<typeof submitSchema.parse>, pool?: RunnerWarmPool): Promise<HaiResult<RunnerExecution>> {
      const scopeKey = hash([request.scope.tenantId, request.scope.userId])
      const id = hash([scopeKey, request.kind, request.idempotencyKey ?? randomUUID()])
      const reuse = request.reuseKey === undefined
        ? null
        : hash([scopeKey, request.kind, request.reuseKey])
      // 界面语言可在重试时改变，执行仍沿用首次保存的语言。
      const requestKey = hash({
        retentionMode: request.retentionMode,
        kind: request.kind,
        input: request.input,
        environmentId: request.environmentId ?? null,
        resources: request.resources ?? null,
        parentId: request.parentId ?? null,
        nodeId: request.nodeId ?? null,
        queueTimeoutMs: request.queueTimeoutMs,
        capacityClass: request.capacityClass,
        concurrency: request.concurrency ?? null,
        warmPool: pool
          ? warmPoolPolicy(pool)
          : null,
        runTimeoutMs: request.runTimeoutMs,
      })

      const eventTarget = delivery.target(request.kind)
      const accept = async (sql: DmlOperations, parallel: boolean): Promise<HaiResult<RunnerExecution> | undefined> => {
        const keyed = await find(sql, id, scopeKey)
          ?? (request.idempotencyKey
            ? data(await sql.get<ExecutionRow>(`SELECT e.* FROM ${EXECUTIONS} e JOIN ${IDEMPOTENCY} k ON k.execution_id = e.id
              WHERE k.id = ? AND e.scope_key = ?`, [id, scopeKey]))
            : null)
        const existing = keyed
          ?? (reuse
            ? data(await sql.get<ExecutionRow>(`SELECT * FROM ${EXECUTIONS} WHERE reuse_key = ? AND scope_key = ?`, [reuse, scopeKey]))
            : null)
        if (existing) {
          if (existing.request_key !== requestKey)
            return conflict()
          if (request.idempotencyKey && !keyed)
            data(await sql.execute(`INSERT INTO ${IDEMPOTENCY} (id, execution_id) VALUES (?, ?)`, [id, existing.id]))
          return core.ok(projectRequest(existing))
        }

        const environment = request.environmentId
          ? envById.get(request.environmentId)
          : undefined
        if (request.warmPool && (!pool || !environment))
          return missing()
        if (request.environmentId && !environment)
          return missing()
        if (environment?.runtimeProfile && (request.capacityClass !== 'default' || request.warmPool || request.reuseKey
          || (request.resources?.scratchMiB !== undefined && request.resources.scratchMiB !== environment.resources.scratchMiB)
          || (request.resources?.pids !== undefined && request.resources.pids < 32)
          || (request.resources?.memoryMiB !== undefined && request.resources.memoryMiB < 256))) {
          return core.err(HaiRunnerError.INVALID, runnerM('runner_invalid'))
        }
        const resources = environment
          ? {
              ...environment.resources,
              ...request.resources,
            }
          : request.resources
            ? {
                cpu: 1,
                memoryMiB: 64,
                pids: 16,
                scratchMiB: 16,
                ...request.resources,
              }
            : undefined
        if (environment && resources && !within(resources, environment.resources))
          return overflow()

        const parent = request.parentId
          ? await find(sql, request.parentId, scopeKey)
          : null
        if (request.parentId && (!parent || parent.state !== 'running'))
          return conflict()
        const parentFilter = request.parentId ? 'IS NOT NULL' : 'IS NULL'
        const queued = data(await sql.get<{ total: number | string }>(`SELECT COUNT(*) AS total FROM ${EXECUTIONS} WHERE state = 'queued' AND parent_id ${parentFilter}`))
        if (Number(queued?.total) >= config.maxQueued)
          return overflow()

        // 快路径每片最多有一个未提交受理。剩余名额不足以容纳全部分片时，
        // 在首次写入前退出，释放分片后按统一顺序锁定全部受理行再做精确计数。
        if (parallel && Number(queued?.total) + ADMISSION_SHARDS > config.maxQueued)
          return undefined
        if (eventTarget) {
          // 已停止的执行也可能仍有待发事件。宿主持续不可用时拒绝新工作，保留核验依据。
          const backlog = data(await sql.get<{ total: number | string }>(`SELECT COUNT(*) AS total FROM ${DELIVERY}
            WHERE sink_id = ? AND pending_json IS NOT NULL`, [eventTarget.id]))
          if (Number(backlog?.total) >= config.maxQueued)
            return overflow()
        }
        const saved: StoredRequest = {
          eventTarget,
          scope: request.scope,
          input: request.input,
          locale: request.locale,
          environment,
          resources,
          runTimeoutMs: request.runTimeoutMs,
        }
        data(await sql.execute(`INSERT INTO ${EXECUTIONS}
          (id, execution_token, manual_retention, scope_key, reuse_key, request_key, kind, request_json, environment_key, state, pinned_node, pinned_generation, parent_id,
            leased_until, queue_until, run_until, event_sequence, cpu_milli, memory_mib, pids, scratch_mib, nested_podman, created_at, updated_at, capacity_class, concurrency_key, concurrency_limit, pool_fingerprint, pool_limit)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ${empty}, ${extend}, ${empty}, 0, ?, ?, ?, ?, ?, ${now}, ${now}, ?, ?, ?, ?, ?)`, [
          id,
          randomUUID().replaceAll('-', ''),
          Number(request.retentionMode === 'manual'),
          scopeKey,
          reuse,
          requestKey,
          request.kind,
          JSON.stringify(saved),
          environment
            ? hash(environment)
            : null,
          parent?.owner_node ?? request.nodeId ?? null,
          parent?.owner_generation ?? null,
          request.parentId ?? null,
          request.queueTimeoutMs,
          ...columns(resources),
          Number(!!environment?.runtimeProfile),
          request.capacityClass,
          request.concurrency
            ? hash([request.kind, request.concurrency.key])
            : null,
          request.concurrency?.limit ?? 0,
          pool && environment
            ? warmPoolFingerprint(pool, environment)
            : null,
          pool?.maxTotal ?? null,
        ]))
        const row = await find(sql, id, scopeKey)
        if (!row)
          throw new Error('Newly inserted execution could not be read')
        if (eventTarget) {
          data(await sql.execute(`INSERT INTO ${DELIVERY} (id, execution_token, sink_id, replay)
            VALUES (?, ?, ?, ?)`, [
            id,
            row.execution_token,
            eventTarget.id,
            Number(eventTarget.replay),
          ]))
        }
        return core.ok(projectRequest(row))
      }
      if (databaseType === 'sqlite')
        return coordinated(async sql => await accept(sql, false) ?? unavailable())

      // 父子、复用和外置投递还需和调度/清理互斥。普通根任务只锁主体分片。
      const coupled = !!(request.parentId || reuse || eventTarget)
      if (!coupled && config.maxQueued >= ADMISSION_SHARDS) {
        const attempted = await reldb.tx.wrap(async (tx) => {
          const shard = 2 + Number.parseInt(scopeKey[0]!, 16)
          if (!data(await tx.get(`SELECT id FROM ${GATE} WHERE id = ? FOR UPDATE`, [shard])))
            return unavailable()
          return accept(tx, true)
        })
        if (!attempted.success)
          return unavailable()
        if (attempted.data)
          return attempted.data
      }
      const exclusive = await reldb.tx.wrap(async (tx) => {
        const first = coupled ? 1 : 2
        const rows = data(await tx.query(`SELECT id FROM ${GATE} WHERE id BETWEEN ? AND ? ORDER BY id FOR UPDATE`, [first, ADMISSION_SHARDS + 1]))
        if (rows.length !== ADMISSION_SHARDS + 2 - first)
          return unavailable()
        return accept(tx, false)
      })
      return exclusive.success && exclusive.data
        ? exclusive.data
        : unavailable()
    },

    /** 按业务幂等键找执行；先查主 ID 派生结果，再查复用键补记的别名。查不到返回 undefined。 */
    async find(scope: RunnerScope, kind: string, key: string): Promise<HaiResult<RunnerExecution | undefined>> {
      try {
        const scopeKey = hash([scope.tenantId, scope.userId])
        const id = hash([scopeKey, kind, key])
        return core.ok(await summary(id, scopeKey) ?? await summary(id, scopeKey, true))
      }
      catch {
        return unavailable()
      }
    },

    /** 按可信主体读取回执；不存在或不属于该主体都返回 NOT_FOUND。 */
    async get(scope: RunnerScope, id: string): Promise<HaiResult<RunnerExecution>> {
      try {
        const found = await summary(id, hash([scope.tenantId, scope.userId]))
        return found
          ? core.ok(found)
          : missing()
      }
      catch {
        return unavailable()
      }
    },

    /** 通过一次查询取得同一代的输入与回执，避免两次读取间发生清理和重建。 */
    async getWithInput(scope: RunnerScope, kind: string, id: string) {
      const scopeKey = hash([scope.tenantId, scope.userId])
      const result = await reldb.sql.get<InputRow & ExecutionSummary>(`
        SELECT id, kind, execution_token, manual_retention, request_json, state, created_at, updated_at, reconciled_at,
          reason, owner_node, owner_generation, result_json
        FROM ${EXECUTIONS} WHERE id = ? AND scope_key = ? AND ${kindFilter}`, [id, scopeKey, kind])
      if (!result.success)
        return unavailable()
      const row = result.data
      if (!row || row.kind !== kind)
        return missing()
      const request = readStoredRequest(row, scope)
      if (!request)
        return invalidStoredRequest()
      try {
        return core.ok({
          execution: project(row, request.environment?.id),
          input: request.input,
          executionToken: row.execution_token,
        })
      }
      catch {
        return invalidStoredRequest()
      }
    },

    /** 游标校验值用于防止串用，访问范围始终由调用方提供的可信主体和类型限定。 */
    async listInputs(scope: RunnerScope, kind: string, { cursor, limit }: { cursor?: string, limit: number }) {
      const scopeKey = hash([scope.tenantId, scope.userId])
      const encode = (time: number, id: string) => `${time}.${id}.${hash([scopeKey, kind, time, id])}`
      const params: (string | number)[] = [scopeKey, kind]
      if (cursor !== undefined) {
        const match = /^(\d{1,16})\.([a-f0-9]{64})\.[a-f0-9]{64}$/u.exec(cursor)
        const time = Number(match?.[1])
        if (!match || !Number.isSafeInteger(time) || encode(time, match[2]) !== cursor)
          return core.err(HaiRunnerError.INVALID, runnerM('runner_invalid'))
        params.push(clock.bind(time), clock.bind(time), match[2])
      }
      const after = cursor === undefined
        ? ''
        : 'AND (created_at > ? OR (created_at = ? AND id > ?))'
      const result = await reldb.sql.query<InputRow>(`
        SELECT id, kind, execution_token, manual_retention, request_json, state, created_at, updated_at, reconciled_at
        FROM ${EXECUTIONS} WHERE scope_key = ? AND ${kindFilter} ${after}
        ORDER BY created_at, id LIMIT ?`, [...params, limit + 1])
      if (!result.success)
        return unavailable()
      const items: RunnerStoredInput[] = []
      for (const row of result.data.slice(0, limit)) {
        const request = readStoredRequest(row, scope)
        if (!request || row.kind !== kind)
          return invalidStoredRequest()
        items.push({
          id: row.id,
          kind: row.kind,
          executionToken: row.execution_token,
          input: request.input,
          status: row.state,
          createdAt: isoTime(row.created_at),
          updatedAt: isoTime(row.updated_at),
          reconciledAt: row.reconciled_at === null
            ? undefined
            : isoTime(row.reconciled_at),
          retentionMode: Number(row.manual_retention) === 1
            ? 'manual'
            : 'auto',
        })
      }
      const last = items[limit - 1]
      return core.ok({
        items,
        nextCursor: result.data.length > limit
          ? encode(readTime(last.createdAt), last.id)
          : undefined,
      })
    },

    /**
     * 持久记录取消：排队中的直接 cancelled，运行中的转 cancelling；
     * 同时把该执行的排队中子任务置为 cancelled、运行中子任务转 cancelling，原因记为 parent-ended。
     */
    async cancel(scope: RunnerScope, id: string, executionToken?: string): Promise<HaiResult<RunnerExecution>> {
      return coordinated(async (sql) => {
        const row = await find(sql, id, hash([scope.tenantId, scope.userId]))
        if (!row)
          return missing()
        if (executionToken !== undefined && executionToken !== row.execution_token)
          return conflict()
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelled', reuse_key = NULL, updated_at = ${now} WHERE id = ? AND state = 'queued'`, [id]))
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelling', updated_at = ${now} WHERE id = ? AND state = 'running'`, [id]))
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelled', reason = 'parent-ended', updated_at = ${now} WHERE parent_id = ? AND state = 'queued'`, [id]))
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelling', reason = 'parent-ended', updated_at = ${now} WHERE parent_id = ? AND state = 'running'`, [id]))
        const changed = await find(sql, id, row.scope_key)
        return changed
          ? core.ok(projectRequest(changed))
          : missing()
      })
    },

    /**
     * 尝试为预热池再预留一个待命容器。
     * 事务外先做无锁预检，事务内按最新的同池就绪数、池总量、节点工具并发和工具资源上限复核；
     * 新建记录直接写 running + warm_state=starting，容器启动成功后才由 markWarmReady 改为 ready。
     */
    async reserveWarm(pool: RunnerWarmPool): Promise<HaiResult<RunnerClaim | null>> {
      const environment = envById.get(pool.environmentId)
      if (!environment || !pool.minReady || !envKeys.includes(hash(environment)))
        return core.ok(null)
      const fingerprint = warmPoolFingerprint(pool, environment)
      const environmentKey = hash(environment)
      const key = hash([pool.kind, pool.key])
      const usage = columns(environment.resources)
      async function canReserve(sql: DmlOperations) {
        const [totalsResult, reservedResult] = await Promise.all([
          sql.get<{ total: string | number, warm: string | number, ceiling: string | number }>(`
            SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN state = 'running' AND pool_fingerprint IS NOT NULL
              AND environment_key = ? AND concurrency_limit = ? AND pool_limit = ?
              AND warm_state IN ('starting','ready') THEN 1 ELSE 0 END),0) AS warm,
              COALESCE(MIN(pool_limit), ?) AS ceiling
            FROM ${EXECUTIONS} WHERE concurrency_key = ? AND ${ACTIVE}`, [
            environmentKey,
            pool.maxRunning,
            pool.maxTotal,
            pool.maxTotal,
            key,
          ]),
          sql.get<{ active: string | number, cpu: string | number, memory: string | number, pids: string | number, scratch: string | number }>(`
            SELECT COUNT(*) AS active, COALESCE(SUM(cpu_milli),0) AS cpu, COALESCE(SUM(memory_mib),0) AS memory,
              COALESCE(SUM(pids),0) AS pids, COALESCE(SUM(scratch_mib),0) AS scratch
            FROM ${EXECUTIONS} WHERE owner_node = ? AND capacity_class = 'tool' AND ${ACTIVE}`, [owner.nodeId]),
        ])
        const totals = data(totalsResult)
        const reserved = data(reservedResult)
        if (!totals || !reserved || Number(totals.warm) >= pool.minReady
          || Number(totals.total) >= Math.min(pool.maxTotal, Number(totals.ceiling))
          || Number(reserved.active) >= config.toolMaxRunning) {
          return false
        }
        const capacity = columns(config.toolCapacity)
        const occupied = [
          Number(reserved.cpu),
          Number(reserved.memory),
          Number(reserved.pids),
          Number(reserved.scratch),
        ]
        return !usage.some((amount, index) => amount + occupied[index] > capacity[index])
      }
      try {
        if (!await canReserve(reldb.sql))
          return core.ok(null)
      }
      catch {
        return unavailable()
      }
      return coordinated(async (sql) => {
        if (!await canReserve(sql))
          return core.ok(null)
        const id = hash([
          owner.generation,
          randomUUID(),
        ])
        const executionToken = randomUUID().replaceAll('-', '')
        const request: StoredRequest = {
          scope: { tenantId: '@runner', userId: '@warm' },
          input: null,
          environment,
          resources: environment.resources,
          runTimeoutMs: 86_400_000,
        }
        data(await sql.execute(`INSERT INTO ${EXECUTIONS}
          (id, execution_token, scope_key, request_key, kind, request_json, environment_key, state, owner_node, owner_generation,
           leased_until, queue_until, run_until, event_sequence, cpu_milli, memory_mib, pids, scratch_mib,
           created_at, updated_at, capacity_class, concurrency_key, concurrency_limit, pool_fingerprint, pool_limit, warm_state)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ${extend}, ${empty}, ${extend}, 0, ?, ?, ?, ?,
            ${now}, ${now}, 'tool', ?, ?, ?, ?, 'starting')`, [
          id,
          executionToken,
          hash(['@runner', '@warm']),
          id,
          pool.kind,
          JSON.stringify(request),
          environmentKey,
          owner.nodeId,
          owner.generation,
          config.leaseMs,
          request.runTimeoutMs,
          ...usage,
          key,
          pool.maxRunning,
          fingerprint,
          pool.maxTotal,
        ]))
        return core.ok({
          id,
          executionToken,
          kind: pool.kind,
          request,
        })
      }, core.ok(null))
    },

    /** 待命容器就绪后把预热记录改为 ready；租约、运行期限或容器凭据任一失效都返回 LEASE_LOST。 */
    async markWarmReady({ id, executionToken }: RunnerLease): Promise<HaiResult<void>> {
      return withExecutionLock(id, async (sql) => {
        const result = await sql.execute(`UPDATE ${EXECUTIONS} SET warm_state = 'ready', updated_at = ${now}
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state = 'running' AND warm_state = 'starting'
            AND leased_until > ${now} AND run_until > ${now} AND container_json IS NOT NULL`, [id, executionToken, owner.generation])
        return result.success && result.data.changes === 1
          ? core.ok(undefined)
          : lost()
      })
    },

    /** 单次空探针查各类可派给当前代次的队列。各分支最多匹配一条记录。 */
    async queuedCategories(kinds: string[]): Promise<HaiResult<RunnerCategory[]>> {
      if (!kinds.length)
        return core.ok([])
      const branches = runnerCategories.map((category, index) => `CASE WHEN EXISTS (
        SELECT 1 FROM ${EXECUTIONS} WHERE state = 'queued' AND capacity_class = ?
          AND parent_id ${category === 'control'
            ? 'IS NOT NULL'
            : 'IS NULL'} AND queue_until > ${statementTime}
          AND kind IN (${kinds.map(() => '?').join(',')})
          AND (pinned_node IS NULL OR pinned_node = ?) AND (pinned_generation IS NULL OR pinned_generation = ?)
        ) THEN 1 ELSE 0 END AS category_${index}`)
      const params = runnerCategories.flatMap(category => [
        queueCategory(category),
        ...kinds,
        owner.nodeId,
        owner.generation,
      ])
      const result = await reldb.sql.get<Record<string, number | string>>(`SELECT ${branches.join(', ')}`, params)
      if (!result.success)
        return unavailable()
      return core.ok(runnerCategories.filter((_, index) => Number(result.data?.[`category_${index}`]) === 1))
    },

    /**
     * 领取一条可执行任务。按类别分别核对节点并发、同主体上限、
     * 环境与预热池匹配、并发组上限和资源余量；命中预热记录时在同一事务把容器凭据转给新任务，
     * 并把预热记录结算为 succeeded + transferred。领取条件全部使用存储端时钟。
     */
    async claim(kinds: string[], category: RunnerCategory, pools: RunnerWarmPool[], warmIds: string[], allowReclaim: boolean): Promise<HaiResult<RunnerClaim | { reclaimId: string } | null>> {
      if (!kinds.length)
        return core.ok(null)
      const capacityClass = queueCategory(category)
      const parentFilter = category === 'control'
        ? 'IS NOT NULL'
        : 'IS NULL'
      // 无锁预检和加锁后的复核各自读取最新占用，不跨语句复用计数。
      const usage = databaseType === 'postgresql' && category === 'default'
        ? POSTGRES_ROOT_USAGE
        : correlatedUsage(parentFilter)
      const maxRunning = {
        'control': config.maxControlRunning,
        'tool': config.toolMaxRunning,
        'host-tool': config.hostToolMaxRunning,
        'default': config.maxRunning,
      }[category]
      async function eligible(sql: DmlOperations, includeRequest: boolean, released: string[] = []) {
        const eligibleWarmIds = category === 'tool' && !released.length
          ? warmIds
          : []
        const releasing = released.length
          ? ` AND id NOT IN (${released.map(() => '?').join(',')})`
          : ''
        const reserved = data(await sql.get<{ active: number | string, cpu: number | string, memory: number | string, pids: number | string, scratch: number | string, nested: number | string }>(
          `SELECT COUNT(*) AS active, COALESCE(SUM(cpu_milli),0) AS cpu, COALESCE(SUM(memory_mib),0) AS memory,
             COALESCE(SUM(pids),0) AS pids, COALESCE(SUM(scratch_mib),0) AS scratch, COALESCE(SUM(nested_podman),0) AS nested
           FROM ${EXECUTIONS} WHERE owner_node = ? AND capacity_class = ? AND ${ACTIVE} AND parent_id ${parentFilter}${releasing}`,
          [owner.nodeId, capacityClass, ...released],
        ))
        if (!reserved || (Number(reserved.active) >= maxRunning && !eligibleWarmIds.length))
          return null

        const compatiblePools = category === 'tool'
          ? pools.flatMap((pool) => {
              const environment = envById.get(pool.environmentId)
              return environment
                && !environment.runtimeProfile
                ? [
                    [
                      hash(environment),
                      hash([pool.kind, pool.key]),
                      pool.maxRunning,
                      pool.maxTotal,
                    ],
                  ]
                : []
            })
          : []
        const eligiblePool = compatiblePools.length
          ? ` OR ${compatiblePools.map(() => '(q.environment_key = ? AND q.concurrency_key = ? AND q.concurrency_limit = ? AND q.pool_limit = ?)').join(' OR ')}`
          : ''
        const ready = eligibleWarmIds.length
          ? `EXISTS (SELECT 1 FROM ${EXECUTIONS} w WHERE w.id IN (${eligibleWarmIds.map(() => '?').join(',')})
            AND ${SAME_WARM_POOL} AND w.state = 'running' AND w.warm_state = 'ready'
            AND w.leased_until > ${now} AND w.run_until > ${now})`
          : '1 = 0'
        const canStartCold = Number(reserved.active) < maxRunning
        const eligibleKeys = category === 'default'
          ? [
              ...envKeys,
              ...nestedEnvironments.filter(item => item.slots > Number(reserved.nested)).map(item => item.key),
            ]
          : envKeys
        const eligibleEnvironment = eligibleKeys.length
          ? ` OR q.environment_key IN (${eligibleKeys.map(() => '?').join(',')})`
          : ''
        const [cpu, memory, pids, scratch] = columns(category === 'tool'
          ? config.toolCapacity
          : config.capacity)
        return data(await sql.get<ExecutionRow>(`
          ${usage.prefix}
          SELECT q.id${includeRequest ? ', q.execution_token, q.kind, q.request_json, q.parent_id, q.pool_fingerprint' : ''} FROM ${EXECUTIONS} q
          ${usage.joins}
          WHERE q.state = 'queued' AND q.capacity_class = ? AND q.queue_until > ${now} AND q.parent_id ${parentFilter}
          AND (q.pinned_node IS NULL OR q.pinned_node = ?) AND (q.pinned_generation IS NULL OR q.pinned_generation = ?)
          AND q.kind IN (${kinds.map(() => '?').join(',')}) AND (q.environment_key IS NULL${eligibleEnvironment})
          AND (q.pool_fingerprint IS NULL${eligiblePool})
          AND ((${ready}) OR (? = 1 AND q.cpu_milli <= ? AND q.memory_mib <= ? AND q.pids <= ? AND q.scratch_mib <= ?
            AND (q.pool_fingerprint IS NULL OR (
              NOT EXISTS (SELECT 1 FROM ${EXECUTIONS} w WHERE ${SAME_WARM_POOL}
                AND w.state = 'running' AND w.warm_state IN ('starting','ready') AND w.leased_until > ${now}
                AND w.run_until > ${now}
                AND (q.pinned_node IS NULL OR q.pinned_node = w.owner_node))
              AND (SELECT COUNT(*) FROM ${EXECUTIONS} a WHERE a.concurrency_key = q.concurrency_key AND ${ACTIVE})
                < ${reldb.config?.type === 'sqlite'
                  ? 'MIN'
                  : 'LEAST'}(q.pool_limit, COALESCE((SELECT MIN(a.pool_limit) FROM ${EXECUTIONS} a
                  WHERE a.concurrency_key = q.concurrency_key AND ${ACTIVE}), q.pool_limit))))))
          AND (q.parent_id IS NULL OR EXISTS (SELECT 1 FROM ${EXECUTIONS} p
            WHERE p.id = q.parent_id AND p.state = 'running' AND p.leased_until > ${now} AND p.run_until > ${now}))
          AND ${usage.scopeRunning} < ?
          AND (q.concurrency_key IS NULL OR (
            ${usage.groupRunning} < q.concurrency_limit
            AND ${usage.groupRunning} < COALESCE(${usage.groupLimit}, q.concurrency_limit)))
          ORDER BY ${usage.scopeTotal} ASC, q.created_at ASC, q.id ASC
          LIMIT 1
        `, [
          capacityClass,
          owner.nodeId,
          owner.generation,
          ...kinds,
          ...eligibleKeys,
          ...compatiblePools.flat(),
          ...eligibleWarmIds,
          Number(canStartCold),
          cpu - Number(reserved.cpu),
          memory - Number(reserved.memory),
          pids - Number(reserved.pids),
          scratch - Number(reserved.scratch),
          config.maxRunningPerScope,
        ]))
      }

      // 仅当释放同代、不匹配现有排队需求的待命容器确能恢复领取时，回收一份额度。
      async function reclaimable(sql: DmlOperations) {
        if (category !== 'tool' || !allowReclaim || !warmIds.length)
          return undefined
        const idle = data(await sql.query<{ id: string }>(`
          SELECT w.id FROM ${EXECUTIONS} w WHERE w.id IN (${warmIds.map(() => '?').join(',')})
          AND w.owner_generation = ? AND w.state = 'running' AND w.warm_state = 'ready'
          AND w.leased_until > ${now} AND w.run_until > ${now}
          AND NOT EXISTS (SELECT 1 FROM ${EXECUTIONS} q WHERE ${SAME_WARM_POOL}
            AND q.state = 'queued' AND q.queue_until > ${now}
            AND (q.pinned_node IS NULL OR q.pinned_node = w.owner_node)
            AND (q.pinned_generation IS NULL OR q.pinned_generation = w.owner_generation))
          ORDER BY w.created_at, w.id`, [...warmIds, owner.generation]))
        if (idle.length && await eligible(sql, false, idle.map(row => row.id)))
          return idle[0]!.id
        return undefined
      }
      try {
        if (!await eligible(reldb.sql, false) && !await reclaimable(reldb.sql))
          return core.ok(null)
      }
      catch {
        return unavailable()
      }
      return coordinated<RunnerClaim | { reclaimId: string } | null>(async (sql) => {
        const row = await eligible(sql, true)
        if (!row) {
          const reclaimId = await reclaimable(sql)
          if (!reclaimId)
            return core.ok(null)
          if (!await lockExecutionRow(sql, reclaimId, true))
            return core.ok(null)
          const marked = data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelling', updated_at = ${now}
            WHERE id = ? AND owner_generation = ? AND state = 'running' AND warm_state = 'ready'
              AND leased_until > ${now} AND run_until > ${now}`, [reclaimId, owner.generation]))
          return core.ok(marked.changes === 1
            ? { reclaimId }
            : null)
        }
        const request = databaseValue<StoredRequest>(row.request_json)
        if (request.eventTarget && !delivery.compatible(row.kind, request.eventTarget)) {
          data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'failed', reason = 'event-storage', reuse_key = NULL, updated_at = ${now}
            WHERE id = ? AND execution_token = ? AND state = 'queued'`, [row.id, row.execution_token]))
          return core.ok(null)
        }
        const standby = row.pool_fingerprint && warmIds.length
          ? data(await sql.get<ExecutionRow>(`
          SELECT w.id, w.container_json FROM ${EXECUTIONS} w JOIN ${EXECUTIONS} q ON q.id = ?
          WHERE w.id IN (${warmIds.map(() => '?').join(',')}) AND ${SAME_WARM_POOL}
            AND w.state = 'running' AND w.warm_state = 'ready' AND w.leased_until > ${now} AND w.run_until > ${now}
            ORDER BY w.created_at, w.id LIMIT 1`, [row.id, ...warmIds]))
          : null
        if (!await lockExecutionRow(sql, row.id, true) || (standby && !await lockExecutionRow(sql, standby.id, true)))
          return core.ok(null)
        const changed = data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'running', owner_node = ?, owner_generation = ?,
          container_json = ${resultValue}, owner_process_json = ${resultValue}, leased_until = ${extend}, run_until = ${extend}, updated_at = ${now}
          WHERE id = ? AND state = 'queued' AND queue_until > ${now}`, [
          owner.nodeId,
          owner.generation,
          standby?.container_json
            ? JSON.stringify(databaseValue<RunnerContainerIdentity>(standby.container_json))
            : null,
          request.environment ? null : processJson,
          config.leaseMs,
          request.runTimeoutMs,
          row.id,
        ]))
        if (changed.changes === 1 && standby) {
          const transferred = data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'succeeded', warm_state = 'transferred', updated_at = ${now}
            WHERE id = ? AND owner_generation = ? AND state = 'running' AND warm_state = 'ready'
              AND leased_until > ${now} AND run_until > ${now}`, [standby.id, owner.generation]))
          if (transferred.changes !== 1)
            throw new Error('Warm container reservation expired')
        }
        return core.ok(changed.changes === 1
          ? {
              id: row.id,
              executionToken: row.execution_token,
              kind: row.kind,
              parentId: row.parent_id ?? undefined,
              warmId: standby?.id,
              request,
            }
          : null)
      }, core.ok(null), category === 'default'
        ? 'claim-root'
        : 'exclusive')
    },

    /** 本节点主动停止一条已领取执行时使用；只对仍持有有效租约的 running 记录生效。 */
    async cancelOwned({ id, executionToken }: RunnerLease, skipLocked = false): Promise<HaiResult<void>> {
      return withExecutionLock(id, async (sql) => {
        const result = await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelling', updated_at = ${now}
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state = 'running' AND leased_until > ${now}`, [id, executionToken, owner.generation])
        if (!result.success)
          return unavailable()
        if (result.data.changes === 1)
          return core.ok(undefined)
        const observed = await sql.get<{ id: string }>(`SELECT id FROM ${EXECUTIONS} WHERE id = ? AND execution_token = ? AND owner_generation = ?
          AND ((state = 'cancelling' AND leased_until > ${now}) OR state IN ('succeeded', 'failed', 'cancelled'))`, [id, executionToken, owner.generation])
        if (!observed.success)
          return unavailable()
        return observed.data
          ? core.ok(undefined)
          : lost()
      }, skipLocked
        ? unavailable()
        : undefined)
    },

    /**
     * 记录容器创建尝试或完整身份；previous 作为条件值，保证只把同一尝试补记为完整 ID，
     * 避免两个并发创建互相覆盖。条件不满足说明任务已失租或已被别人改写，返回 LEASE_LOST。
     */
    async recordContainer({ id, executionToken }: RunnerLease, container: RunnerContainerIdentity, previous?: RunnerContainerIdentity): Promise<HaiResult<void>> {
      return withExecutionLock(id, async (sql) => {
        const expected = previous
          ? `container_json = ${resultValue}`
          : 'container_json IS NULL'
        const result = await sql.execute(`UPDATE ${EXECUTIONS} SET container_json = ${resultValue}
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state = 'running' AND ${expected}
            AND leased_until > ${now} AND run_until > ${now}`, [
          JSON.stringify(container),
          id,
          executionToken,
          owner.generation,
          ...(previous
            ? [
                JSON.stringify(previous),
              ]
            : []),
        ])
        return result.success && result.data.changes === 1
          ? core.ok(undefined)
          : lost()
      })
    },

    /**
     * 收集核验证据：只有原节点、状态为 unknown、尚未核验且仍持有代次的记录可以核验；
     * 容器任务的引擎必须与本节点一致，宿主任务还要求父任务已结算，否则返回 CONFLICT。
     */
    async reconciliation(scope: RunnerScope, id: string) {
      try {
        const row = await find(reldb.sql, id, hash([scope.tenantId, scope.userId]))
        if (!row)
          return missing()
        if (row.state !== 'unknown' || row.owner_node !== owner.nodeId || row.reconciled_at !== null
          || !row.owner_generation) {
          return conflict()
        }
        const executionToken = row.execution_token
        if (row.container_json) {
          const container = databaseValue<RunnerContainerIdentity>(row.container_json)
          return container.engine === config.engine
            ? core.ok({ executionToken, container, generation: row.owner_generation })
            : conflict()
        }
        if (row.environment_key !== null || !row.owner_process_json || !await parentSettled(reldb.sql, row))
          return conflict()
        return core.ok({
          executionToken,
          container: undefined,
          process: databaseValue<RunnerProcessIdentity>(row.owner_process_json),
          generation: row.owner_generation,
        })
      }
      catch {
        return unavailable()
      }
    },

    /**
     * 写入核验结果：条件更新同时匹配核验证据（容器身份或宿主进程凭据），失败说明证据已变化；
     * 成功后清空复用键并登记 reconciled_at，保留占用只有在这一步才真正释放。
     */
    async reconcile(scope: RunnerScope, { id, executionToken }: RunnerLease, generation: string, review: RunnerReconciliation, container?: RunnerContainerIdentity): Promise<HaiResult<RunnerExecution>> {
      return coordinated(async (sql) => {
        const scopeKey = hash([scope.tenantId, scope.userId])
        if (!container) {
          const row = await find(sql, id, scopeKey)
          if (!review.hostResourcesStopped || !row || !await parentSettled(sql, row))
            return conflict()
        }
        const proof = container
          ? `container_json = ${resultValue}`
          : 'container_json IS NULL AND environment_key IS NULL AND owner_process_json IS NOT NULL'
        const result = data(await sql.execute(`UPDATE ${EXECUTIONS}
          SET reconciled_at = ${now}, reconciliation_json = ${resultValue}, reuse_key = NULL, updated_at = ${now}
          WHERE id = ? AND execution_token = ? AND scope_key = ? AND owner_node = ? AND owner_generation = ? AND state = 'unknown'
            AND reconciled_at IS NULL AND ${proof}`, [
          JSON.stringify(review),
          id,
          executionToken,
          scopeKey,
          owner.nodeId,
          generation,
          ...(container
            ? [
                JSON.stringify(container),
              ]
            : []),
        ]))
        if (result.changes !== 1)
          return conflict()
        const row = await find(sql, id, scopeKey)
        return row
          ? core.ok(projectRequest(row))
          : missing()
      })
    },

    /**
     * 续租并返回下一步状态：先按存储端时钟延长 leased_until，再判断运行期限和父任务是否还在；
     * 超出 run_until 或父任务已停时返回 cancelling，让执行器停止实际工作并结算。
     */
    async renew({ id, executionToken }: RunnerLease, skipLocked = false): Promise<HaiResult<'running' | 'cancelling' | 'busy'>> {
      const write = () => withExecutionLock<void | 'busy'>(id, async (sql) => {
        const renewed = await sql.execute(`UPDATE ${EXECUTIONS} SET leased_until = ${extend}, updated_at = ${now}
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state IN ('running', 'cancelling') AND leased_until > ${now}`, [
          config.leaseMs,
          id,
          executionToken,
          owner.generation,
        ])
        if (!renewed.success)
          return unavailable()
        return renewed.data.changes === 1
          ? core.ok(undefined)
          : lost()
      }, skipLocked
        ? core.ok('busy')
        : undefined)
      const renewal = skipLocked
        ? await inExecutionOrder(executionToken, write)
        : await write()
      if (!renewal.success)
        return renewal
      if (renewal.data === 'busy')
        return core.ok('busy')
      // 续租允许清理跨越运行期限；提交后用存储时钟重新判定是否能启动处理器或容器。
      const row = await reldb.sql.get<{ state: 'running' | 'cancelling', parent_stopped: number }>(`
        SELECT CASE WHEN q.run_until <= ${now} THEN 'cancelling' ELSE q.state END AS state,
          CASE WHEN q.parent_id IS NOT NULL AND p.id IS NULL THEN 1 ELSE 0 END AS parent_stopped
        FROM ${EXECUTIONS} q LEFT JOIN ${EXECUTIONS} p ON p.id = q.parent_id
          AND p.owner_generation = q.owner_generation AND p.state = 'running' AND p.leased_until > ${now} AND p.run_until > ${now}
        WHERE q.id = ? AND q.execution_token = ? AND q.owner_generation = ? AND q.state IN ('running', 'cancelling') AND q.leased_until > ${now}`, [id, executionToken, owner.generation])
      if (!row.success)
        return unavailable()
      if (!row.data)
        return lost()
      if (row.data.parent_stopped) {
        const cancelled = await this.cancelOwned({ id, executionToken }, skipLocked)
        return cancelled.success
          ? core.ok('cancelling')
          : cancelled
      }
      return core.ok(row.data.state)
    },

    /**
     * 追加一条持久事件。命中条件要求持有租约、未超运行期限、父任务仍运行，
     * 且事件序号与累计字节都不超限；租约失效返回 LEASE_LOST，触及额度返回 EVENT_LIMIT。
     * 事件插入与执行行的计数更新在同一事务，读取端不会看到缺号。
     */
    async emit(claim: RunnerClaim, value: RunnerJson, signal: AbortSignal, internal?: true): Promise<HaiResult<void>> {
      const { id, executionToken } = claim
      const encoded = JSON.stringify({ value })
      const bytes = Buffer.byteLength(encoded)
      let phase = 'lock'
      const result = await inExecutionOrder(executionToken, () => reldb.tx.wrap(async (sql) => {
        if (databaseType === 'postgresql' && signal.aborted)
          return lost()
        await lockExecutionRow(sql, id)
        if (databaseType === 'postgresql' && signal.aborted)
          return lost()
        phase = 'reserve'
        const changed = data(await sql.execute(`UPDATE ${EXECUTIONS} SET event_sequence = event_sequence + 1, event_bytes = event_bytes + ?
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state = 'running' AND leased_until > ${now}
            AND run_until > ${now} AND event_sequence < ? AND event_bytes <= ?`, [
          bytes,
          id,
          executionToken,
          owner.generation,
          config.maxEvents,
          MAX_EVENT_BYTES - bytes,
        ]))
        if (changed.changes !== 1) {
          const current = data(await sql.get<{ event_sequence: number | string, event_bytes: number | string }>(`SELECT q.event_sequence, q.event_bytes
            FROM ${EXECUTIONS} q LEFT JOIN ${EXECUTIONS} p ON p.id = q.parent_id
            WHERE q.id = ? AND q.execution_token = ? AND q.owner_generation = ? AND q.state = 'running' AND q.leased_until > ${now} AND q.run_until > ${now}
              AND (q.parent_id IS NULL OR (p.state = 'running' AND p.owner_generation = q.owner_generation
                AND p.leased_until > ${now} AND p.run_until > ${now}))`, [id, executionToken, owner.generation]))
          return current && (Number(current.event_sequence) >= config.maxEvents || Number(current.event_bytes) > MAX_EVENT_BYTES - bytes)
            ? eventLimit()
            : lost()
        }
        if (claim.request.eventTarget && !internal) {
          phase = 'stage'
          return core.ok(await delivery.stage(sql, claim, value, bytes))
        }
        phase = 'append'
        const row = data(await sql.get<{ event_sequence: number | string }>(`SELECT event_sequence FROM ${EXECUTIONS} WHERE id = ?`, [id]))
        const sequence = Number(row?.event_sequence)
        const published = data(await sql.execute(`INSERT INTO ${EVENTS} (id, execution_id, sequence_number, event_json, created_at)
          SELECT ?, ?, ?, ${resultValue}, ${now} FROM ${EXECUTIONS} q LEFT JOIN ${EXECUTIONS} p ON p.id = q.parent_id
          WHERE q.id = ? AND q.leased_until > ${now} AND q.run_until > ${now}
          AND (q.parent_id IS NULL OR (p.state = 'running' AND p.owner_generation = q.owner_generation
            AND p.leased_until > ${now} AND p.run_until > ${now}))`, [
          hash([id, sequence]),
          id,
          sequence,
          encoded,
          id,
        ]))
        if (published.changes !== 1)
          throw new Error('Event owner lost')
        return core.ok(undefined)
      }))
      if (!result.success) {
        logger.warn('Runner event persistence failed', {
          executionId: id,
          errorCode: HaiRunnerError.UNAVAILABLE.code,
          ...databaseDiagnostic(result.error, phase),
        })
        return unavailable()
      }
      if (!result.data.success)
        return result.data
      return result.data.data === undefined
        ? core.ok(undefined)
        : delivery.confirm(claim, result.data.data, signal)
    },

    /** 无需访问宿主即可核验身份和回读能力。 */
    async eventStatus(scope: RunnerScope, id: string): Promise<HaiResult<RunnerEventStatus>> {
      const result = await reldb.sql.get<{
        state: RunnerExecution['status']
        token: string
        latest: number | string
        replay: number | string | null
        pending: number | string
        blocked: number | string
      }>(`SELECT q.state, q.execution_token AS token, COALESCE(d.acknowledged, q.event_sequence) AS latest,
          d.replay, d.pending_bytes AS pending, d.blocked
        FROM ${EXECUTIONS} q LEFT JOIN ${DELIVERY} d ON d.id=q.id AND d.execution_token=q.execution_token
        WHERE q.id = ? AND q.scope_key = ?`, [
        id,
        hash([scope.tenantId, scope.userId]),
      ])
      if (!result.success)
        return unavailable()
      if (!result.data)
        return missing()
      const row = result.data
      return core.ok({
        state: row.state,
        executionToken: row.token,
        revision: hash(['revision', row.token]),
        latestSequence: Number(row.latest),
        mode: row.replay === null
          ? 'internal'
          : Number(row.replay)
            ? 'external'
            : 'projection',
        pending: Number(row.pending) > 0,
        blocked: Number(row.blocked) > 0,
      })
    },

    /** 仅在宿主核对接纳结果后重新开放同一待发槽。 */
    async retryDelivery(scope: RunnerScope, id: string, executionToken: string): Promise<HaiResult<void>> {
      if (!eventSink)
        return unavailable()
      const result = await reldb.sql.execute(`UPDATE ${DELIVERY} SET blocked = 0, attempts = 0, retry_at = ${now}
        WHERE id = ? AND execution_token = ? AND blocked = 1 AND pending_json IS NOT NULL AND sink_id = ? AND replay = ?
        AND EXISTS (SELECT 1 FROM ${EXECUTIONS} q WHERE q.id = ? AND q.scope_key = ? AND q.execution_token = ?)`, [
        id,
        executionToken,
        eventSink.id,
        Number(!!eventSink.read),
        id,
        hash([scope.tenantId, scope.userId]),
        executionToken,
      ])
      if (!result.success)
        return unavailable()
      return result.data.changes === 1
        ? core.ok(undefined)
        : conflict()
    },

    /** 单个语句读取归属、执行标识和事件，避免两次读之间发生清理或重建。 */
    async eventsPage(scope: RunnerScope, id: string, after: number, limit: number, expected?: string): Promise<HaiResult<RunnerEventPage>> {
      const page = await reldb.sql.query<{
        state: RunnerExecution['status']
        token: string
        sink_id: string | null
        generation: string | null
        kind: string
        replay: number | string
        latest: number | string
        earliest: number | string | null
        sequence_number: number | string | null
        event_json: { value: RunnerJson } | string
        created_at: number | string
      }>(
        `SELECT q.state, COALESCE(d.acknowledged, q.event_sequence) AS latest, q.execution_token AS token,
          q.kind, q.owner_generation AS generation, d.sink_id, d.replay,
          (SELECT MIN(h.sequence_number) FROM ${EVENTS} h WHERE h.execution_id=q.id) AS earliest,
          e.sequence_number, e.event_json, e.created_at
          FROM ${EXECUTIONS} q LEFT JOIN ${DELIVERY} d ON d.id=q.id AND d.execution_token=q.execution_token
          LEFT JOIN ${EVENTS} e ON d.id IS NULL AND e.execution_id=q.id AND e.sequence_number > ?
          WHERE q.id = ? AND q.scope_key = ? ORDER BY e.sequence_number ASC LIMIT ?`,
        [
          after,
          id,
          hash([scope.tenantId, scope.userId]),
          limit,
        ],
      )
      if (!page.success)
        return unavailable()
      const first = page.data[0]
      if (!first)
        return missing()
      try {
        const executionToken = first.token
        const latestSequence = Number(first.latest)
        if (first.sink_id !== null) {
          return delivery.page({
            scope,
            id,
            token: executionToken,
            latest: latestSequence,
            generation: first.generation,
            kind: first.kind,
            state: first.state,
            sinkId: first.sink_id,
            replay: !!Number(first.replay),
            after,
            limit,
            expected,
          })
        }
        const minRetainedSequence = Number(first.earliest ?? latestSequence + 1)
        const changed = expected !== undefined && expected !== executionToken
        return core.ok({
          executionToken,
          state: first.state,
          minRetainedSequence,
          latestSequence,
          cursorExpired: changed || after < minRetainedSequence - 1 || after > latestSequence,
          items: changed || first.sequence_number === null
            ? []
            : page.data.map(row => ({
                sequence: Number(row.sequence_number),
                data: databaseValue<{ value: RunnerJson }>(row.event_json).value,
                createdAt: isoTime(row.created_at),
              })),
        })
      }
      catch {
        return unavailable()
      }
    },

    /**
     * 结算一条执行。释放未确认时转入 unknown + cleanup-unconfirmed；
     * 超运行期限记 failed + run-timeout；父任务已停记 cancelled + parent-ended；
     * 正常完成按是否有输出记 succeeded/failed。同一事务把该执行的排队子任务取消、
     * 运行子任务转为 cancelling（parent-ended），避免子任务在父任务消失后继续运行。
     */
    async finish({ id, executionToken }: RunnerLease, output: RunnerJson | undefined, stopped: boolean): Promise<HaiResult<void | 'busy'>> {
      const busy: HaiResult<'busy'> = databaseType === 'postgresql'
        ? core.ok('busy')
        : unavailable()
      async function commit(sql: DmlOperations) {
        if (!await lockExecutionRow(sql, id, true)) {
          const existing = data(await sql.get(`SELECT id FROM ${EXECUTIONS} WHERE id = ? AND execution_token = ? AND owner_generation = ?`, [id, executionToken, owner.generation]))
          return existing
            ? busy
            : lost()
        }
        if (!stopped) {
          const changed = data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'unknown', reason = 'cleanup-unconfirmed', updated_at = ${now}
            WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state IN ('running', 'cancelling') AND leased_until > ${now}`, [id, executionToken, owner.generation]))
          if (changed.changes === 1)
            return core.ok(undefined)
        }
        const child = data(await sql.get<Pick<ExecutionRow, 'state' | 'reason' | 'parent_id'>>(
          `SELECT state, reason, parent_id FROM ${EXECUTIONS} WHERE id = ? AND execution_token = ? AND owner_generation = ?`,
          [id, executionToken, owner.generation],
        ))
        if (!child)
          return lost()
        // 网络故障可能让提交结果未知。已落库的同代终态表明重试无需再写。
        if (['succeeded', 'failed', 'cancelled'].includes(child.state)
          || (child.state === 'unknown' && child.reason === 'cleanup-unconfirmed' && !stopped)) {
          return core.ok(undefined)
        }
        if (!stopped || child.state === 'unknown')
          return lost()
        if (child.parent_id && !await lockExecutionRow(sql, child.parent_id, true)) {
          const exists = data(await sql.get(`SELECT id FROM ${EXECUTIONS} WHERE id = ?`, [child.parent_id]))
          if (exists)
            return busy
        }
        const parent = child.parent_id
          ? data(await sql.get<ExecutionRow>(
              `SELECT state, owner_generation, leased_until, run_until FROM ${EXECUTIONS} WHERE id = ?`,
              [child.parent_id],
            ))
          : null
        const parentUntil = child.parent_id
          ? parent?.state === 'running' && parent.owner_generation === owner.generation
            ? clock.bind(Math.min(readTime(parent.leased_until), readTime(parent.run_until)))
            : clock.bind(0)
          : databaseType !== 'mysql'
            ? '9999-12-31T23:59:59.999Z'
            : Number.MAX_SAFE_INTEGER
        const changed = data(await sql.execute(`UPDATE ${EXECUTIONS}
          SET result_json = CASE WHEN state = 'running' AND run_until > ${now} AND ? > ${now} THEN ${resultValue} ELSE NULL END,
            reason = CASE WHEN reason = 'run-timeout' OR run_until <= ${now} THEN 'run-timeout'
              WHEN ? <= ${now} THEN 'parent-ended' WHEN state = 'cancelling' THEN reason ELSE ? END,
            state = CASE WHEN reason = 'run-timeout' OR run_until <= ${now} THEN 'failed'
              WHEN state = 'cancelling' OR ? <= ${now} THEN 'cancelled' ELSE ? END,
            reuse_key = NULL, updated_at = ${now}
          WHERE id = ? AND execution_token = ? AND owner_generation = ? AND state IN ('running', 'cancelling') AND leased_until > ${now}`, [
          parentUntil,
          output === undefined
            ? null
            : JSON.stringify({ value: output }),
          parentUntil,
          output === undefined
            ? 'handler-failed'
            : null,
          parentUntil,
          output === undefined
            ? 'failed'
            : 'succeeded',
          id,
          executionToken,
          owner.generation,
        ]))
        if (changed.changes !== 1)
          return lost()
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelled', reason = 'parent-ended', updated_at = ${now} WHERE parent_id = ? AND state = 'queued'`, [id]))
        data(await sql.execute(`UPDATE ${EXECUTIONS} SET state = 'cancelling', reason = 'parent-ended', updated_at = ${now} WHERE parent_id = ? AND state = 'running'`, [id]))
        return core.ok(undefined)
      }
      return inExecutionOrder(executionToken, () => coordinated<void | 'busy'>(commit, busy, 'finish'))
    },
  }
}
