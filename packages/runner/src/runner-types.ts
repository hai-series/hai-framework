import type { HaiResult } from '@h-ai/core'
import type { Readable, Writable } from 'node:stream'
import type { z } from 'zod'
import type { json, RunnerConfigInput, RunnerEnvironment, submitSchema } from './runner-config.js'
import { core } from '@h-ai/core'

/**
 * 持久执行错误定义。业务处理失败另记录为执行终态。
 * @example
 * ```ts
 * import { HaiRunnerError } from '@h-ai/runner'
 * const key = HaiRunnerError.CONFLICT
 * ```
 */
export const HaiRunnerError = core.error.buildHaiErrorsDef('runner', {
  NOT_INITIALIZED: '010:503',
  ALREADY_INITIALIZED: '011:409',
  INVALID: '020:400',
  NOT_FOUND: '021:404',
  CONFLICT: '022:409',
  UNAVAILABLE: '023:503',
  CAPACITY: '024:429',
  LEASE_LOST: '025:409',
  CLEANUP_UNCONFIRMED: '026:503',
  EVENT_LIMIT: '027:413',
  STORED_REQUEST_INVALID: '028:500',
  EVENT_REPLAY_UNSUPPORTED: '029:501',
  EVENT_DELIVERY_FAILED: '030:503',
})

/**
 * 可持久化的输入、事件和输出：对象、数组、字符串、有限数字、布尔或 null。
 * 单条事件受 maxEventBytes 限制（默认 512 KiB），单次提交上限 512 KiB，事件累计上限 16 MiB。
 * @example
 * ```ts
 * import type { RunnerJson } from '@h-ai/runner'
 * const event: RunnerJson = { step: 'ready', parts: [1, 2] }
 * ```
 */
export type RunnerJson = z.infer<typeof json>

/**
 * 由可信应用确定的任务主体。Runner 用它隔离查询、取消、事件和核验，调用方只能传当前登录身份对应的值。
 * @example
 * ```ts
 * import type { RunnerScope } from '@h-ai/runner'
 * const scope: RunnerScope = { tenantId: 'engineering', userId: 'alice' }
 * ```
 */
export type RunnerScope = RunnerSubmit['scope']

/**
 * 不含密钥或本机文件路径的持久提交参数。可选 locale 由可信宿主提供，使用 1–64 个字符的语言标签；
 * 同一幂等任务沿用首条记录的语言。queueTimeoutMs 和 runTimeoutMs 都默认 300000 毫秒；
 * retentionMode 默认 auto。选择 manual 后由可信服务在结算后调用 purge 清理，重发时保持首次模式。
 * 传 parentId 表示控制子任务，此时只允许本类型的公开子集字段。
 * `capacityClass: 'host-tool'` 为可信工具服务预留独立并发，不能指定容器环境或资源覆盖。
 * @example
 * ```ts
 * import type { RunnerSubmit } from '@h-ai/runner'
 * const task: RunnerSubmit = { scope: { tenantId: 'team', userId: 'alice' }, kind: 'reports.v1', input: { page: 1 }, locale: 'en-US' }
 * ```
 */
export type RunnerSubmit = z.input<typeof submitSchema>

/**
 * 当前执行者的启动代次；节点重启后代次会变化，旧代次不能再领取或续租。
 * @example
 * ```ts
 * import type { RunnerOwner } from '@h-ai/runner'
 * function node(owner: RunnerOwner) { return owner.nodeId }
 * ```
 */
export interface RunnerOwner {
  nodeId: string
  generation: string
}

/**
 * 跨实例可读取的执行状态和结果。
 * - status：queued 已受理、running 执行中、cancelling 停止中、succeeded/failed/cancelled 已结算、unknown 需原节点核验。
 * - owner 只在节点和代次都登记后出现；output 是处理器返回的 JSON；failure 是结算原因。
 * - createdAt、updatedAt、reconciledAt 都是数据库写入的 UTC 文本（YYYY-MM-DDTHH:mm:ss.SSSZ）。
 * @example
 * ```ts
 * import type { RunnerExecution } from '@h-ai/runner'
 * function isDone(execution: RunnerExecution) { return execution.status === 'succeeded' }
 * ```
 */
export interface RunnerExecution {
  id: string
  /** 此次执行的公开标识，同一幂等键被清理后重建时改变。 */
  revision: string
  status: 'queued' | 'running' | 'cancelling' | 'cancelled' | 'succeeded' | 'failed' | 'unknown'
  owner?: RunnerOwner
  environmentId?: string
  output?: RunnerJson
  failure?: 'queue-timeout' | 'run-timeout' | 'handler-failed' | 'owner-lost' | 'parent-ended' | 'cleanup-unconfirmed' | 'event-storage'
  createdAt: string
  updatedAt: string
  /** 运维核验容器和本地暂存已清理的时间；未知业务副作用仍保留。 */
  reconciledAt?: string
}

/**
 * 可信服务端枚举的已存任务，不含结果、事件与执行环境。时间均为 UTC 文本（YYYY-MM-DDTHH:mm:ss.SSSZ）。
 * @example
 * ```ts
 * import type { RunnerStoredInput } from '@h-ai/runner'
 * function retained(item: RunnerStoredInput) { return item.retentionMode === 'manual' }
 * ```
 */
export interface RunnerStoredInput extends Pick<RunnerExecution, 'id' | 'status' | 'createdAt' | 'updatedAt' | 'reconciledAt'> {
  kind: string
  executionToken: string
  input: RunnerJson
  retentionMode: NonNullable<RunnerSubmit['retentionMode']>
}

/**
 * 由可信管理入口取得的核验责任人及工单原因。
 * Runner 会再次核对原节点、原引擎和暂存身份；hostResourcesStopped 只用于宿主进程已停止，
 * 或缺少完整容器 ID 时确认创建尝试已收尾的情况。
 * @example
 * ```ts
 * import type { RunnerReconciliation } from '@h-ai/runner'
 * const review: RunnerReconciliation = { operatorId: 'ops-1', reason: 'INC-47: verified engine cleanup' }
 * ```
 */
export interface RunnerReconciliation {
  operatorId: string
  reason: string
  /** 核对宿主处理器资源均已停止，或原节点的容器创建尝试已收尾且未留下容器。 */
  hostResourcesStopped?: true
}

/**
 * 已登记离线固定工具的集群预热目标及容量边界。
 * minReady 是就绪容器目标数，maxRunning 是同一池同时运行的上限，
 * maxTotal 连同启动、就绪、清理中和未核验的占用一起计数。
 * @example
 * ```ts
 * import type { RunnerWarmPool } from '@h-ai/runner'
 * const pool: RunnerWarmPool = { key: 'docs', kind: 'docs.v1', environmentId: 'docs', minReady: 1, maxRunning: 2, maxTotal: 3 }
 * ```
 */
export interface RunnerWarmPool {
  key: string
  kind: string
  environmentId: string
  /** 就绪容器的目标数，可以与其他节点不同。 */
  minReady: number
  maxRunning: number
  maxTotal: number
}

/**
 * 持久事件游标从 1 开始，按执行内递增；同一执行内事件顺序与提交顺序一致。
 * @example
 * ```ts
 * import type { RunnerEvent } from '@h-ai/runner'
 * function nextCursor(event: RunnerEvent) { return event.sequence }
 * ```
 */
export interface RunnerEvent {
  sequence: number
  data: RunnerJson
  createdAt: string
}

/**
 * 提交给可信宿主的最小事件。sequence 从 1 开始，createdAt 为数据库 UTC 文本（YYYY-MM-DDTHH:mm:ss.SSSZ）。
 * 同一 executionToken 和 sequence 重试必须原子去重，不得重复产生业务效果。
 * @example
 * ```ts
 * import type { RunnerDelivery } from '@h-ai/runner'
 * function key(event: RunnerDelivery) { return [event.executionId, event.executionToken, event.sequence] }
 * ```
 */
export interface RunnerDelivery extends RunnerEvent {
  scope: RunnerScope
  kind: string
  executionId: string
  executionToken: string
  generation: string
  /** 展示分类，不参与授权或决定投递目标。 */
  type: string
}

/**
 * API 和执行端共同声明的宿主交付契约。id 标识同一持久目标及协议版本。
 * kinds 列出自行注册并选用外置的任务。受管服务在注册时声明本身的路由。
 * publish 必须在持久提交或核实同一记录后返回 committed，内容冲突返回 conflict。
 * read 只读取已确认的连续源事件。仅保存产品投影时省略 read。
 * @example
 * ```ts
 * import type { RunnerEventSink } from '@h-ai/runner'
 * function replayable(sink: RunnerEventSink) { return !!sink.read }
 * ```
 */
export interface RunnerEventSink {
  id: string
  kinds?: readonly string[]
  publish: (event: RunnerDelivery, signal: AbortSignal) => Promise<'committed' | 'retry' | 'conflict'>
  read?: (request: Pick<RunnerDelivery, 'scope' | 'kind' | 'executionId' | 'executionToken'> & {
    after: number
    limit: number
    through: number
  }, signal: AbortSignal) => Promise<{ items: RunnerDelivery[], minRetainedSequence: number }>
}

/**
 * 单次执行的事件元数据。latestSequence 只包含连续确认的事件，pending 和 blocked 仅用于外置执行。
 * @example
 * ```ts
 * import type { RunnerEventStatus } from '@h-ai/runner'
 * function caughtUp(status: RunnerEventStatus) { return !status.pending && !status.blocked }
 * ```
 */
export interface RunnerEventStatus extends Pick<RunnerEventPage, 'state' | 'executionToken' | 'latestSequence'> {
  /** 与回执对应的执行标识，不授予任何操作权限。 */
  revision: string
  mode: 'internal' | 'external' | 'projection'
  pending: boolean
  blocked: boolean
}

/**
 * 同一快照中的事件和续读位置。保存最后已处理的序号和 executionToken，过期时丢弃本地进度。
 * @example
 * ```ts
 * import type { RunnerEventPage } from '@h-ai/runner'
 * function resume(page: RunnerEventPage) { return !page.cursorExpired && page.executionToken }
 * ```
 */
export interface RunnerEventPage {
  items: RunnerEvent[]
  executionToken: string
  minRetainedSequence: number
  latestSequence: number
  state: RunnerExecution['status']
  cursorExpired: boolean
}

/**
 * 仅限可信处理器调用。工作目录默认 /workspace，配置文件置于 /state；
 * inputs 分配只读 /input 和 /output，workspace 初始化私有可写工作区。
 * 每个任务最多启动一次，命令由处理器选择，参数受字节和数量限制。
 * @example
 * ```ts
 * import type { RunnerLaunch } from '@h-ai/runner'
 * const launch: RunnerLaunch = {
 *   command: './scripts/check.sh',
 *   workspace: { 'scripts/check.sh': 'IyEvYmluL3NoCmV4aXQgMAo=' },
 *   workspaceExecutables: ['scripts/check.sh'],
 * }
 * ```
 */
export interface RunnerLaunch {
  command: string
  args?: string[]
  env?: Record<string, string>
  files?: Record<string, string>
  /** 规范 Base64 输入文件；提供空对象时也会分配 /input 与 /output。 */
  inputs?: Record<string, string>
  /** 规范 Base64 普通文件树，按相对路径初始化私有可写 /workspace。 */
  workspace?: Record<string, string>
  /** 冷容器中可执行的工作区文件。每个相对路径须唯一且存在于 workspace。 */
  workspaceExecutables?: string[]
  cwd?: string
}

/**
 * 容器标准流与经过核验的停止操作。
 * wait 返回退出码和信号；artifact 只能读取 /output 的普通文件；snapshot 抓取 /workspace；
 * close 可重试，释放未确认时返回 CLEANUP_UNCONFIRMED，任务不会被误标为成功。
 * @example
 * ```ts
 * import type { RunnerProcess } from '@h-ai/runner'
 * async function stop(process: RunnerProcess) { return process.close() }
 * ```
 */
export interface RunnerProcess {
  stdin: Writable
  stdout: Readable
  stderr: Readable
  wait: () => Promise<{ code: number | null, signal: NodeJS.Signals | null }>
  /** 从仍运行的工具容器读取一个受限普通文件，返回规范 Base64。 */
  artifact: (name: string, maxBytes: number) => Promise<HaiResult<string>>
  /** 从已配置工作区的运行容器获取有界普通文件树；镜像提供 Node.js。 */
  snapshot: (maxBytes: number) => Promise<HaiResult<Record<string, string>>>
  close: () => Promise<HaiResult<void>>
}

/**
 * 处理器只在当前租约拥有者内执行，启动和事件都经过持久代次检查。
 * signal 在取消、超时或失租时触发；locale 来自首次提交；maxResultBytes 是返回值字节预算。
 * @example
 * ```ts
 * import type { RunnerContext } from '@h-ai/runner'
 * async function accepted(context: RunnerContext) { return context.emit({ id: context.id }) }
 * ```
 */
export interface RunnerContext {
  id: string
  /** 本次领取的执行代次。私有制品按此隔离，不作为访问凭证。 */
  executionToken: string
  scope: RunnerScope
  owner: RunnerOwner
  parentId?: string
  /** 首次提交时保存的语言供处理器按需使用；较早记录或提交时省略语言的任务无此字段。 */
  locale?: RunnerSubmit['locale']
  /** 持久任务结果序列化为 JSON 后的 UTF-8 字节预算。 */
  maxResultBytes?: number
  signal: AbortSignal
  /** 本次执行已固定使用宿主交付。内部事件始终留在 Runner，不占宿主源序号。 */
  readonly externalEvents?: boolean
  emit: (data: RunnerJson, options?: { internal?: true }) => Promise<HaiResult<void>>
  start: (launch: RunnerLaunch) => Promise<HaiResult<RunnerProcess>>
}

/**
 * 可信服务器代码注册的处理器；输入需要由业务再次校验，返回值必须是可持久化 JSON 且不超过 512 KiB。
 * 抛错或返回不可序列化的值会让任务以 handler-failed 结束。
 * @example
 * ```ts
 * import type { RunnerHandler } from '@h-ai/runner'
 * const handler: RunnerHandler = async (input) => ({ echoed: input })
 * ```
 */
export type RunnerHandler = (input: RunnerJson, context: RunnerContext) => Promise<RunnerJson>

/**
 * 注入 ACP 或工具服务的受管执行对象。
 * @example
 * ```ts
 * import type { RunnerFunctions } from '@h-ai/runner'
 * async function ready(instance: RunnerFunctions) { return instance.init({ nodeId: 'east' }) }
 * ```
 */
export interface RunnerFunctions {
  /** 管理端按需查询。数据量来自共享库，清理计数仅反映本实例本次启动。 */
  stats: () => Promise<HaiResult<RunnerStats>>
  /** 当前实例已启动并承担执行角色。 */
  readonly isExecutor: boolean
  /** 本地已停止领取新的顶层任务。 */
  readonly isDraining: boolean
  /** 等待已开始的领取完成，保留在途任务、续租及其控制消息。 */
  drain: () => Promise<HaiResult<void>>
  /** 查询心跳仍有效的执行进程及共享节点额度。 */
  nodes: () => Promise<HaiResult<RunnerNode[]>>
  /** 启动前应先初始化 reldb。 */
  init: (config: RunnerConfigInput, options?: { eventSink?: RunnerEventSink }) => Promise<HaiResult<void>>
  /** 停止领取，取消本节点执行并核验清理。 */
  close: () => Promise<HaiResult<void>>
  /** 当前环境快照。 */
  environment: (id: string) => HaiResult<RunnerEnvironment>
  /** 注册处理器。注销时回收尚未交给任务的本地预热资源。 */
  register: (kind: string, handler: RunnerHandler, options?: { events: 'internal' | 'external' }) => HaiResult<() => void>
  /** 新提交的任务是否可以通过 Runner 回读源事件。 */
  eventMode: (kind: string) => 'internal' | 'external' | 'projection'
  /** API 和执行节点的环境及容量边界须一致。只有执行节点会预热。 */
  registerWarmPool: (pool: RunnerWarmPool) => HaiResult<() => void>
  /** 持久化接收，在可用节点领取。 */
  submit: (request: RunnerSubmit) => Promise<HaiResult<RunnerExecution>>
  /** 按业务幂等键定位既有执行。 */
  find: (scope: RunnerScope, kind: string, key: string) => Promise<HaiResult<RunnerExecution | undefined>>
  /** 根据可信主体读取任务。 */
  get: (scope: RunnerScope, id: string) => Promise<HaiResult<RunnerExecution>>
  /** 可信服务端按主体和类型一次读取回执、提交输入和执行代次。 */
  getWithInput: (scope: RunnerScope, kind: string, id: string) => Promise<HaiResult<{ execution: RunnerExecution, input: RunnerJson, executionToken: string }>>
  /** 按创建时间和 ID 升序枚举所有状态，每页 1–32 条。跨页不保证快照一致性。 */
  listInputs: (scope: RunnerScope, kind: string, page: { cursor?: string, limit: number }) => Promise<HaiResult<{ items: RunnerStoredInput[], nextCursor?: string }>>
  /** 仅删除该主体和类型下已结算、无子记录的手动保留执行。代次不一致返回 CONFLICT。 */
  purge: (scope: RunnerScope, kind: string, target: { id: string, executionToken: string }) => Promise<HaiResult<{ removed: boolean }>>
  /** 持久记录取消请求。传入授权时读取的执行代次时，任务已重建则返回 CONFLICT。 */
  cancel: (scope: RunnerScope, id: string, executionToken?: string) => Promise<HaiResult<RunnerExecution>>
  /** 原执行节点管理入口；核验环境或原宿主进程已释放并审计，仍保留未知业务结果。 */
  reconcileUnknown: (scope: RunnerScope, id: string, review: RunnerReconciliation) => Promise<HaiResult<RunnerExecution>>
  /** 不读取事件正文即可核实执行身份、连续确认位置与宿主交付状态。 */
  eventStatus: (scope: RunnerScope, id: string) => Promise<HaiResult<RunnerEventStatus>>
  /** 可信宿主完成冲突核验后恢复同一执行的待发记录，不重新执行作业。 */
  retryDelivery: (scope: RunnerScope, id: string, executionToken: string) => Promise<HaiResult<void>>
  /** 保存执行标识，重连时一并传回，避免同一幂等键重建后误用旧进度。 */
  eventsPage: (scope: RunnerScope, id: string, after?: number, limit?: number, executionToken?: string) => Promise<HaiResult<RunnerEventPage>>
  /** 分页读取保序事件。 */
  events: (scope: RunnerScope, id: string, after?: number, limit?: number) => Promise<HaiResult<RunnerEvent[]>>
}

/**
 * 执行库用量和本地清理进度。PostgreSQL 另外返回各表实际分配的空间和估计死元组数。
 * @example
 * ```ts
 * import type { RunnerStats } from '@h-ai/runner'
 * function backlog(stats: RunnerStats) { return stats.oldestDueAt }
 * ```
 */
export interface RunnerStats {
  executions: number
  events: number
  eventBytes: number
  /** 等待宿主确认的执行数、正文大小及停止自动重试的执行数。 */
  delivery: { pending: number, bytes: number, blocked: number }
  idempotencyKeys: number
  unresolved: number
  oldestDueAt: string | null
  oldestQueuedAt: string | null
  cleanup: { removed: number, failures: number, elapsedMs: number, perSecond: number }
  storage?: { table: string, tableBytes: number, indexBytes: number, deadTuples: number }[]
}

/**
 * 一个执行进程的心跳。active 按代次统计，slots 按节点汇总，包含未核验占位。
 * @example
 * ```ts
 * import type { RunnerNode } from '@h-ai/runner'
 * function idle(node: RunnerNode) { return node.draining && node.active === 0 }
 * ```
 */
export interface RunnerNode extends RunnerOwner {
  draining: boolean
  lastSeenAt: string
  expiresAt: string
  active: number
  slots: Record<'default' | 'tool' | 'host-tool' | 'control', { used: number, limit: number }>
}
