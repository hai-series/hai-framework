import { isAbsolute, normalize } from 'node:path'
import { z } from 'zod'

/** 节点、环境和池标识：1–100 个 ASCII 字母、数字、下划线、点或连字符。 */
const id = z.string().min(1).max(100).regex(/^[\w.-]+$/u)
/** 调度和运行期限：1 毫秒到 24 小时。 */
const timeout = z.number().int().min(1).max(86_400_000)
/** 单次执行的资源上限；CPU 为核心数，其余为 MiB 或进程数。 */
const resources = z.strictObject({
  cpu: z.number().finite().positive().max(1024),
  memoryMiB: z.number().int().min(16).max(2_097_152),
  pids: z.number().int().min(1).max(1_048_576),
  scratchMiB: z.number().int().min(3).max(2_097_152),
})

/**
 * 容器资源限制；CPU 为核心数，内存和临时盘使用 MiB。
 * @example
 * ```ts
 * import type { RunnerResources } from '@h-ai/runner'
 * const resources: RunnerResources = { cpu: 1, memoryMiB: 256, pids: 32, scratchMiB: 64 }
 * ```
 */
export type RunnerResources = z.infer<typeof resources>

/**
 * 已登记且固定镜像的执行环境。
 * @example
 * ```ts
 * import type { RunnerEnvironment } from '@h-ai/runner'
 * function resolveImage(environment: RunnerEnvironment) { return environment.image }
 * ```
 */
export type RunnerEnvironment = z.infer<typeof environment>

/**
 * 已登记且固定镜像的执行环境。
 * `image` 只接受本地镜像 ID 或带摘要的引用；`networkPolicy=offline` 不能带网络名，
 * `internal` 必须带引擎里已有的内部网络名，并拒绝 host/bridge 等保留名称。
 * 环境内 `pids` 至少为 2，给容器入口和实际命令各留一个进程。
 */
const environment = z.strictObject({
  id,
  image: z.string().max(255).regex(/^(?:[\w.:/-]+@)?sha256:[a-f\d]{64}$/u),
  backend: z.literal('container').default('container'),
  architecture: z.enum(['x64', 'arm64']).optional(),
  runtimeProfile: z.literal('nested-rootless-podman').optional(),
  capabilities: z.array(id).max(64).default([]),
  resources: resources.extend({
    pids: resources.shape.pids.min(2),
  }),
  networkPolicy: z.enum(['offline', 'internal']).default('offline'),
  network: id.optional(),
}).refine(value => value.networkPolicy === 'offline'
  ? !value.network
  : !!value.network && ![
      'host',
      'bridge',
      'none',
      'default',
      'podman',
    ].includes(value.network)).refine(value => !value.runtimeProfile || (value.resources.pids >= 32 && value.resources.memoryMiB >= 256 && value.resources.scratchMiB >= 256))

/**
 * Runner 启动配置 Schema。执行节点 ID 在部署中保持唯一。
 * 额外约束：`pollMs × 3 < leaseMs` 保证轮询间隔足够续租；环境 ID 不得重复。
 * @example
 * ```ts
 * import { RunnerConfigSchema } from '@h-ai/runner'
 * const result = RunnerConfigSchema.safeParse({ nodeId: 'api', executor: false })
 * ```
 */
export const RunnerConfigSchema = z.strictObject({
  nodeId: id,
  executor: z.boolean().default(true),
  engine: z.enum(['podman', 'docker']).default('podman'),
  capacity: resources.default({
    cpu: 4,
    memoryMiB: 4096,
    pids: 512,
    scratchMiB: 2048,
  }),
  /** 每个执行节点独立预留给工具作业的资源；宿主总预算须同时覆盖 capacity 和本项。 */
  toolCapacity: resources.default({
    cpu: 1,
    memoryMiB: 1024,
    pids: 128,
    scratchMiB: 512,
  }),
  /** 每个执行节点的工具作业总并发，包括等待清理及未核验的作业，默认 4。 */
  toolMaxRunning: z.number().int().min(1).max(1000).default(4),
  /** 每个执行节点不使用容器的工具作业总并发，默认 4。 */
  hostToolMaxRunning: z.number().int().min(1).max(1000).default(4),
  leaseMs: z.number().int().min(1000).max(120_000).default(10_000),
  pollMs: z.number().int().min(10).max(1000).default(50),
  maxRunning: z.number().int().min(1).max(1000).default(8),
  maxRunningPerScope: z.number().int().min(1).max(1000).default(4),
  maxControlRunning: z.number().int().min(1).max(1000).default(8),
  maxQueued: z.number().int().min(1).max(100_000).default(5000),
  /** 由部署者独占挂载的限额文件系统，执行节点专用。 */
  podmanStorageSlots: z.array(z.string().max(512).refine(path =>
    /^[\w./-]+$/u.test(path) && isAbsolute(path) && normalize(path) === path && !path.endsWith('/'))).max(32).default([]),
  /** 单条事件序列化为 UTF-8 JSON 后的字节上限，不影响输入和结果。 */
  maxEventBytes: z.number().int().min(1).max(524_288).default(524_288),
  /** 控制新执行的对外事件。外置时必须同时注入可信宿主端口。 */
  eventStorage: z.strictObject({
    mode: z.enum(['internal', 'external']).default('internal'),
  }).default({ mode: 'internal' }),
  maxEvents: z.number().int().min(1).max(100_000).default(10_000),
  /** 已结算任务、事件和幂等键的保留期限。未核验的 unknown 不受该期限影响。 */
  retentionMs: z.number().int().min(3_600_000).max(365 * 86_400_000).default(7 * 86_400_000),
  closeTimeoutMs: z.number().int().min(100).max(120_000).default(20_000),
  environments: z.array(environment).max(1000).default([]),
}).refine(value => value.pollMs * 3 < value.leaseMs
  && new Set(value.environments.map(entry => entry.id)).size === value.environments.length
  && new Set(value.podmanStorageSlots).size === value.podmanStorageSlots.length
  && (!value.podmanStorageSlots.length || (value.engine === 'podman' && value.executor))
  && value.environments.every(environment => !environment.runtimeProfile || !environment.network
    || value.environments.filter(candidate => candidate.network === environment.network).length === 1))

/**
 * 启动参数；默认执行角色，API 节点可单独关闭执行。
 * @example
 * ```ts
 * import type { RunnerConfigInput } from '@h-ai/runner'
 * const config: RunnerConfigInput = { nodeId: 'api-east', executor: false }
 * ```
 */
export type RunnerConfigInput = z.input<typeof RunnerConfigSchema>

/**
 * 配置解析后的默认值。
 * @example 模块内部上下文
 * ```ts
 * function interval(config: RunnerConfig) { return config.pollMs }
 * ```
 */
export type RunnerConfig = z.infer<typeof RunnerConfigSchema>

/**
 * 持久 JSON 字段的校验，包括有限数值。
 * @example 模块内部上下文
 * ```ts
 * const value = json.safeParse({ message: 'ready' })
 * ```
 */
export const json = z.json()

/**
 * 任务提交校验。
 * - `parentId` 非空时只允许控制子任务字段，节点、环境、资源、复用键和并发组必须省略。
 * - `warmPool` 只能与容器工具类别、环境、并发键一起使用，且不能覆盖单任务资源。
 * - `host-tool` 使用宿主工具并发，不能指定容器或资源覆盖。
 * - 带环境时 `pids` 覆盖不得低于 2。
 * @example 模块内部上下文
 * ```ts
 * const value = submitSchema.safeParse({ scope: { tenantId: 'work', userId: 'alice' }, kind: 'report', input: null })
 * ```
 */
export const submitSchema = z.strictObject({
  scope: z.strictObject({
    tenantId: z.string().min(1).max(200),
    userId: z.string().min(1).max(200),
  }),
  kind: id,
  input: json,
  locale: z.string().max(64).regex(/^[A-Za-z]+(?:-[A-Za-z0-9]+)*$/u).optional(),
  /** 手动保留只停用过期删除，仍参与超时、取消与失联核验。 */
  retentionMode: z.enum(['auto', 'manual']).default('auto'),
  idempotencyKey: z.string().min(1).max(200).optional(),
  environmentId: id.optional(),
  resources: resources.partial().optional(),
  nodeId: id.optional(),
  parentId: z.string().regex(/^[\da-f]{64}$/u).optional(),
  /** 仅可信服务提交工具类别；容器和宿主工具均与普通 Worker 分开核算。 */
  capacityClass: z.enum(['default', 'tool', 'host-tool']).default('default'),
  /** 使用已登记服务的单次预热池。 */
  warmPool: z.literal(true).optional(),
  /** 同一 kind + key 的跨节点并发上限；多个活动上限取最小值。 */
  concurrency: z.strictObject({
    key: id,
    limit: z.number().int().min(1).max(1000),
  }).optional(),
  reuseKey: z.string().min(1).max(200).optional(),
  queueTimeoutMs: timeout.default(300_000),
  runTimeoutMs: timeout.default(300_000),
}).refine(value => !value.parentId || (!value.nodeId && !value.environmentId && !value.resources && !value.reuseKey && value.capacityClass === 'default' && !value.concurrency)).refine(value => !value.warmPool || (value.capacityClass === 'tool' && value.environmentId && value.concurrency && !value.resources)).refine(value => value.capacityClass !== 'host-tool' || (!value.environmentId && !value.resources), {
  path: ['capacityClass'],
}).refine(value => !value.environmentId || value.resources?.pids === undefined || value.resources.pids >= 2, {
  path: ['resources', 'pids'],
})

/**
 * 已存请求使用提交时的完整环境与有效资源，读取时无需查询当前节点的配置。
 * @example 模块内部上下文
 * ```ts
 * const saved = storedRequestSchema.safeParse({ scope: { tenantId: 'team', userId: 'alice' }, input: null, runTimeoutMs: 300000 })
 * ```
 */
export const storedRequestSchema = z.object({
  scope: submitSchema.shape.scope,
  eventTarget: z.strictObject({
    id,
    replay: z.boolean(),
  }).optional(),
  input: json,
  locale: submitSchema.shape.locale,
  environment: environment.optional(),
  resources: resources.optional(),
  runTimeoutMs: timeout,
})

/**
 * 验证仅由部署方登记的预热池。
 * @example 模块内部上下文
 * ```ts
 * const pool = warmPoolSchema.parse({ key: 'docs', kind: 'docs.v1', environmentId: 'docs', minReady: 1, maxRunning: 2, maxTotal: 3 })
 * ```
 */
export const warmPoolSchema = z.strictObject({
  key: id,
  kind: id,
  environmentId: id,
  minReady: z.number().int().min(0).max(1000),
  maxRunning: z.number().int().min(1).max(1000),
  maxTotal: z.number().int().min(1).max(1000),
}).refine(value => value.minReady <= value.maxTotal && value.maxRunning <= value.maxTotal)

/**
 * 可信执行器注册名称校验。
 * @example 模块内部上下文
 * ```ts
 * const valid = runnerKind.safeParse('reports.v1').success
 * ```
 */
export const runnerKind = id
