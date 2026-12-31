# @h-ai/runner 数据结构

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.md)

[最小接入](../function/runner.md#quick-start) · [接口参考](../function/runner.md#api-reference) · [配置](../configuration/runner.md)

<a id="runner-数据结构"></a>

Alice 在 `demo` 租户生成 2026 年 11 月的报表。API 节点保存提交并返回执行 ID，执行节点领取任务、记录进度和最终结果。页面断线重连后，用同一主体和执行 ID 从上次的事件序号继续读。生成报表的宿主处理器无需容器，且这次执行没有父任务。

同一批表也保存 ACP 会话、会话消息和文档工具作业。它们和报表共用状态、事件和保留规则，只是部分字段的取值不同，[这些字段对应哪些业务场景](#field-scenarios)有对照。

执行回执、事件、外置交付、心跳和统计中的绝对时间统一使用 `YYYY-MM-DDTHH:mm:ss.SSSZ`。PostgreSQL 和 SQLite 存储 UTC 文本，MySQL 物理列保留毫秒。旧表不自动转换，结构不符时初始化失败。 执行表的租约、运行截止和核验时间在尚未发生时为 `NULL`。预热记录没有排队截止，空交付槽没有待发或重试时间。实际 Unix 起点保存为 `1970-01-01T00:00:00.000Z`。时长、序号、修订号仍为数字。以下时间列展示 PostgreSQL 和 SQLite 的结构。

<a id="report-receipt"></a>

## 从报表回执查看执行和进度

以下代码在已初始化的服务端运行，执行节点已登记 `report.v1`。示例用固定主体显示服务器从认证结果取得的范围。页面重试时使用同一个业务幂等键。 [最小接入和处理器示例](../function/runner.md#quick-start)

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 以示例主体提交本月报表。成功时得到含 id 的回执，失败时没有可用回执。
const accepted = await runner.submit({
  scope,
  kind: 'report.v1',
  input: { month: '2026-11' },
  idempotencyKey: 'report-2026-11',
  reuseKey: 'monthly-report-2026-11',
  locale: 'en-US',
})
if (!accepted.success)
  throw new Error(accepted.error.message)
const id = accepted.data.id
```

首次提交返回 `success: true` 时，`data` 中已有以下执行回执。`queued` 表示数据库已保存任务。处理器成功返回后，由 Runner 提交输出。时间是示例数据库记录的 UTC 文本。

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "status": "queued",
  "createdAt": "2026-12-01T00:00:00.000Z",
  "updatedAt": "2026-12-01T00:00:00.000Z"
}
```

用 `runner.get(scope, id)` 读取最新回执。调用成功时，按 `data.status` 判断报表进度。只有节点 ID 和代次都已登记时才有 `owner`。容器任务还会带 `environmentId`，核验过的未知任务会带 `reconciledAt`。

| `status` | 此时能读到什么 | 下一步 |
| --- | --- | --- |
| `queued` | 已受理的 ID 和时间，无输出和事件。 | 保存 ID 并轮询，或调用 `runner.cancel(scope, id)` 撤销排队。 |
| `running` | 当前执行者和已提交的事件。 | 分页读取事件，继续查询最终结果。 |
| `cancelling` | 停止请求已登记，之前提交的事件仍可读。`failure` 可能已显示超时或父任务结束。 | 等停止和清理结果，期间仍占用容量。 |
| `succeeded` | 报表结果在 `output` 中，例如 `{"month":"2026-11","rows":120}`。处理器返回 JSON `null` 时，`output` 也为 `null`。 | 使用结果，并按业务需要另存报表。 |
| `failed` | 可读原因，如 `queue-timeout`、`run-timeout` 或 `handler-failed`。已提交事件仍可读。 | 核对失败原因和已有业务效果，按业务规则决定是否发起新执行。 |
| `cancelled` | 任务已经结束。可读取此前提交的事件，控制子任务可能有 `parent-ended` 原因。 | 停止轮询，按需保留记录。 |
| `unknown` | `owner-lost` 或 `cleanup-unconfirmed`。`reconciledAt` 记录已核验资源的时间，业务结果仍待核对。 | 保留原 ID，由运维在原执行节点核验和释放资源。 |

<a id="event-write-failure"></a>

### 业务已写入，完成事件却没有保存

例如处理器先提交月报，再调用 `context.emit()` 记录完成事件。如果 PostgreSQL 等待执行行的锁超时，事件可能没有写入。处理器检查失败结果并抛错后，回执可以是 `failed`，原因为 `handler-failed`。已经提交的月报仍可能存在。

按执行 ID 查询回执和事件，再按业务编号查询已生成的文件。在原记录保留期间，用相同主体、类型、参数和[幂等键](../function/runner.md#keys)提交会取回原执行。确认没有产生业务效果后再决定是否新建任务。

在 Runner 日志中按 `executionId` 查找 `Runner event persistence failed`。用已有的 `traceId` 对照 RelDB 错误。例如 PostgreSQL 等待行锁超时时，Runner 记录 `errorCode=hai:runner:023` 和 `databaseErrorCode=hai:reldb:002`，RelDB 记录 `55P03`。

`phase` 标明失败步骤。依次检查执行行锁（`lock`）、事件序号和容量预留（`reserve`），以及内置事件写入（`append`）或外置事件暂存（`stage`）。`transaction` 表示只有事务层的错误信息。外置事件暂存失败时，先查 `runner.eventStatus(scope, id)`，仅有待交付事件时才考虑补交。

同一执行的后台续租、事件写入和结算事务在 Worker 内按到达顺序处理，排队期间不占用数据库连接。外置发布在事务提交后进行，等待宿主确认时仍可续租。其他事务持有执行行锁时，写入仍可能超时。用 `pg_blocking_pids` 和 `pg_stat_activity` 查阻塞方及其提交等待，不能只凭语句耗时判定锁等待时长。

过期扫尾用 `FOR UPDATE SKIP LOCKED` 跳过已锁行。原任务保留状态和名额，其他节点可以处理无关任务。后续轮询取得锁后按数据库时钟重新核对，已失租的执行进入 `unknown`，不会自动重放。

<a id="tables"></a>
<a id="database"></a>

## 数据库

Runner 在共享 RelDB 中使用六张表，分别保存任务、事件、外置交付状态、别名、排队锁和节点心跳。初始化创建缺失的表和索引，并检查已有表包含所有必需列；列缺失时初始化失败。时间与截止点统一使用数据库时钟和 UTC 文本，字段表中的 `—` 表示未声明数据库默认值。 [RelDB 数据结构](reldb.md)

| 表名 | 记什么（一句话） | 谁写入 | 什么时候删 |
| --- | --- | --- | --- |
| [`hai_runner_executions`](#table-hai-runner-executions) | 每个任务一张单：输入、状态、被谁领走、预留了多少资源、结果和失败原因 | 提交、领取、续租和结算的 Runner 节点 | 自动到期或显式调用 `purge` 时删除 |
| [`hai_runner_event_delivery`](#table-hai-runner-event-delivery) | 外置执行的交付状态和一个待发槽 | Runner 提交端和执行端 | 无待发事件时随执行清理 |
| [`hai_runner_events`](#table-hai-runner-events) | 任务执行中的进度消息，按任务和序号排队 | 执行节点的处理器（`context.emit`） | 跟随所属任务一起删除 |
| [`hai_runner_idempotency`](#table-hai-runner-idempotency) | 别名索引：某个业务幂等键指向哪张任务单 | 用 `reuseKey` 复用已有执行时，提交节点补记 | 跟随原任务一起删除（外键级联） |
| [`hai_runner_gate`](#table-hai-runner-gate) | 调度与入队的事务锁 | 提交、领取、取消、结算和核验 | 持久保留，SQLite 1 行，PostgreSQL 和 MySQL 17 行 |
| [`hai_runner_nodes`](#table-hai-runner-nodes) | 当前代次的心跳、排空标记及并发上限 | 执行进程 | 正常关闭或清理过期心跳 |

以月报为例，内置模式下五张表在一次任务里的分工是：

1. 提交（带 `idempotencyKey`）→ `executions` 写入一行 `queued`，执行 ID 由主体、`kind` 和该键算出。
2. 执行节点领取 → 同一行补上 `owner_node`、`owner_generation`、租约和 `run_until`，状态变 `running`。
3. 处理器 `context.emit` → `events` 追加一行，`executions` 的 `event_sequence` 和 `event_bytes` 在同一事务里增加。
4. 换一个幂等键重试（同时带 `reuseKey`）→ `idempotency` 补一行别名，指向第 1 步的任务单。
5. 结算 → `executions` 写入 `state`、`result_json` 或 `reason`。
6. 自动清理或手动 `purge` → 在同一事务中先删事件，再删执行行，别名随之级联删除。
7. 第 1 步按主体选择入队分片。第 2、4、5 步还需要协调调度状态。
8. 执行期间，`nodes` 按代次更新心跳。执行表的 `owner_generation` 标识领取任务的进程。

<a id="table-hai-runner-executions"></a>

### `hai_runner_executions`
| 字段 | 类型 | 可空 | 数据库默认值 | 用途 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 执行主键。带业务幂等键时，由主体、任务类型和该键派生；不带时随机生成。 | `<report-id>` |
| `execution_token` | `TEXT` | 否 | — | 单次执行代次，32 位小写十六进制。续租、事件和结算都要匹配。 | `0123456789abcdef0123456789abcdef` |
| `manual_retention` | `BIGINT` | 否 | `0` | `0` 按期限自动清理，`1` 保留至手动删除。 | `1` |
| `scope_key` | `TEXT` | 否 | — | 租户 ID 和用户 ID 的哈希，用于约束任务查询和写入。 | `<scope-hash>` |
| `reuse_key` | `TEXT` | 是 | — | 主体、任务类型和复用键的哈希，非空值唯一。用于按业务对象复用现有执行，终结或核验后释放。 | `<reuse-hash>` |
| `request_key` | `TEXT` | 否 | — | 请求指纹，同一幂等键或复用键再次提交时用它比对内容是否一致。JSON 对象属性顺序不影响结果；改输入、超时、环境、资源等字段会改变指纹并得到 `CONFLICT`，只改 `locale` 不会。 | `<request-hash>` |
| `kind` | `TEXT` | 否 | — | 执行节点登记的处理器类型。 | `report.v1` |
| `request_json` | `JSON` | 是 | — | Runner 写入请求快照，包含主体、输入、运行超时和可选语言、环境与有效资源。 | `{"input":{"month":"2026-11"},"locale":"en-US"}`（节选） |
| `environment_key` | `TEXT` | 是 | — | 容器环境快照哈希，用于核对可执行节点。 | `NULL` |
| `state` | `TEXT` | 否 | — | 执行状态，新提交写入 `queued`，对应回执 `status`。 | `queued` |
| `reason` | `TEXT` | 是 | — | 可用的失败、停止或失租原因，对应回执 `failure`。 | `run-timeout` |
| `owner_node` | `TEXT` | 是 | — | 领取任务的执行节点。 | `reports-01` |
| `owner_generation` | `TEXT` | 是 | — | 该节点当次启动的代次。 | `<generation-uuid>` |
| `owner_process_json` | `JSON` | 是 | — | 宿主任务领取时可保存原执行进程的 PID、宿主证明和启动标识。 | `{"pid":4121,"hostKey":"<host-hash>","started":"312345"}` |
| `pinned_node` | `TEXT` | 是 | — | 显式指定或从父任务继承的目标节点。 | `NULL` |
| `pinned_generation` | `TEXT` | 是 | — | 控制子任务从父任务继承的目标代次。 | `NULL` |
| `parent_id` | `TEXT` | 是 | — | 控制子任务关联的父执行 ID。ACP 会话里，用户的下一条消息用它指向会话执行。Runner 在应用层维护此关联。 | `NULL` |
| `leased_until` | `TEXT` | 是 | — | 所有者的当前租约截止时间。首次入队写入 `NULL`，领取后设置并续租。 | `NULL` |
| `queue_until` | `TEXT` | 是 | — | 接收提交时按 `queueTimeoutMs` 算出的排队截止时间。 | `2026-12-01T00:05:00.000Z` |
| `run_until` | `TEXT` | 是 | — | 领取时按保存的 `runTimeoutMs` 算出的运行截止时间。首次入队写入 `NULL`。 | `NULL` |
| `event_sequence` | `BIGINT` | 否 | — | 最近一次成功提交的事件序号。Runner 首次写入 `0`。 | `1` |
| `event_bytes` | `BIGINT` | 否 | `0` | 本次执行已经保存的事件 JSON 字节数，计入 `value` 包装。 | `29` |
| `cpu_milli` | `BIGINT` | 否 | — | 调度预留的 CPU 毫核数。 | `0` |
| `memory_mib` | `BIGINT` | 否 | — | 调度预留的内存 MiB。 | `0` |
| `pids` | `BIGINT` | 否 | — | 调度预留的进程数。 | `0` |
| `scratch_mib` | `BIGINT` | 否 | — | 调度预留的临时写入空间 MiB。 | `0` |
| `nested_podman` | `BIGINT` | 否 | `0` | 双层 Podman 任务为 `1`。领取时计入节点磁盘预留，未核验的 `unknown` 继续占位。 | `1` |
| `result_json` | `JSON` | 是 | — | 成功提交的结果以 `value` 保存，读取回执时展开为 `output`。 | `{"value":{"month":"2026-11","rows":120}}` |
| `created_at` | `TEXT` | 否 | — | 执行记录首次写入的时间。 | `2026-12-01T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 最近一次更新记录时写入的时间，例如续租或写入终态。 | `2026-12-01T00:00:02.000Z` |
| `container_json` | `JSON` | 是 | — | 容器创建和清理凭据，包含引擎、暂存身份，以及创建尝试或完整容器 ID。 | `NULL` |
| `reconciliation_json` | `JSON` | 是 | — | 原执行节点记录的核验人、原因和适用时的资源停止声明。 | `{"operatorId":"ops-1","reason":"Report worker stopped","hostResourcesStopped":true}` |
| `reconciled_at` | `TEXT` | 是 | — | 写入资源核验结果的时间。 | `NULL` |
| `capacity_class` | `TEXT` | 否 | — | 调度容量类别，提交参数默认 `default`，可信工具作业可用 `tool`。 | `default` |
| `concurrency_key` | `TEXT` | 是 | — | 任务类型和并发键派生的共享并发组标识。例如同一 MCP 文档服务的所有作业共用一个组。 | `NULL` |
| `concurrency_limit` | `BIGINT` | 否 | — | 并发组的运行上限，无并发分组时写入 `0`。 | `0` |
| `pool_fingerprint` | `TEXT` | 是 | — | 预热池和环境的快照指纹，供请求核对。实际领取匹配环境、并发分组及上限，`minReady` 用于调度预热目标。 | `NULL` |
| `pool_limit` | `BIGINT` | 是 | — | 预热池总量上限 `maxTotal`。 | `NULL` |
| `warm_state` | `TEXT` | 是 | — | 预热记录使用 `starting`、`ready` 或 `transferred`，普通执行为空。MCP 工具的预热池就是用这三个状态跟踪容器。 | `NULL` |

`container_json.podmanDisk` 保存任务磁盘的路径和 `dev:ino` 证明。原节点核对创建尝试、外层容器与磁盘挂载，清理专属目录后再释放预留。使用该结构部署时初始化新的 Runner 数据库存储。

执行主键和非空复用键分别由主键、唯一约束保护。其他索引用于领取、配额和清理。

| 索引 | 列顺序 |
| --- | --- |
| `hai_runner_queue_idx` | `state`, `kind`, `created_at` |
| `hai_runner_owner_idx` | `owner_node`, `state`, `leased_until` |
| `hai_runner_scope_idx` | `scope_key`, `capacity_class`, `state` |
| `hai_runner_concurrency_idx` | `concurrency_key`, `state` |
| `hai_runner_parent_idx` | `parent_id` |
| `hai_runner_input_idx` | `scope_key`, `kind`, `created_at`, `id` |
| `hai_runner_retention_idx` | `manual_retention`, `state`, `reconciled_at`, `updated_at`, `id` |
| `hai_runner_queue_due_idx` | `state`, `queue_until` |
| `hai_runner_lease_due_idx` | `state`, `leased_until` |
| `hai_runner_run_due_idx` | `state`, `run_until` |

<a id="field-scenarios"></a>

#### 这些字段对应哪些业务场景

只看字段名不容易知道存的是什么。本工程主要有三类执行，同一组字段的取值可以直接对照：

| 字段 | 报表、导出（普通任务） | ACP 会话（父任务 + 控制子任务） | 工具作业（工具任务） |
| --- | --- | --- | --- |
| `parent_id`、`pinned_node`、`pinned_generation` | 空 | 控制子任务必填：指向会话执行 ID，并锁定原节点和启动代次 | 空 |
| `capacity_class` | `default` | `default`（会话 worker 与控制消息） | `tool` |
| `concurrency_key`、`concurrency_limit` | 空、`0` | 空、`0` | 例如同一文档服务的并发组和上限 |
| `pool_fingerprint`、`pool_limit`、`warm_state` | 空 | 空 | 预热池指纹、总上限和容器状态 |
| `request_json` 里的 `environment` | 空 | 有值时进容器跑 agent 镜像 | 工具镜像及其资源快照 |
| `container_json` | 空 | 容器任务才有，供原节点清理核验 | 同左 |
| `result_json` | 报表 JSON | 这条消息的回复 | 工具有界结果或产物引用 |

三类执行共用 `hai_runner_executions`，所以容量、保留期和核验规则对它们一致；区别只在写入的字段值和处理器读写的 `input`、`output`。

<a id="example-data"></a>
<a id="示例--一次待运行或运行中的任务"></a>

#### 示例 · 报表刚排队时的记录

下面是与上述回执对应的数据库字段节选。`<report-id>` 在字段表和后续示例中均代指此执行 ID。示例应用未请求显式资源，所以四个容量字段写入 `0`，运行时仍计入并发任务数。`queue_until` 按默认的 `300000` 毫秒加到接收时间。

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "kind": "report.v1",
  "request_json": {
    "scope": { "tenantId": "demo", "userId": "alice" },
    "input": { "month": "2026-11" },
    "locale": "en-US",
    "runTimeoutMs": 300000
  },
  "state": "queued",
  "owner_node": null,
  "queue_until": "2026-12-01T00:05:00.000Z",
  "event_sequence": 0,
  "event_bytes": 0
}
```

处理器从 `RunnerContext.locale` 读取首次提交保存的语言。重试改用其他语言仍取得已有执行。读取缺少 `locale` 的记录时，处理器上下文中的语言为 `undefined`，宿主自行选择默认语言。执行 ID 和附加幂等键的查询始终使用服务端提供的主体。

<a id="table-hai-runner-event-delivery"></a>

### `hai_runner_event_delivery`

`pending_json` 使用 RelDB 的 `LONGTEXT` 保存完整事件信封。MySQL 使用 `LONGTEXT` 列，SQLite 和 PostgreSQL 使用 `TEXT` 列。

| 字段 | 类型 | 可空 | 数据库默认值 | 用途 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 执行主键 | `<report-id>` |
| `execution_token` | `TEXT` | 否 | — | 执行实例 | `<token>` |
| `sink_id` | `TEXT` | 否 | — | 固定宿主目标 | `reports.v1` |
| `replay` | `BIGINT` | 否 | 0 | 支持回读时为 1 | `1` |
| `acknowledged` | `BIGINT` | 否 | 0 | 已连续确认的源序号 | `3` |
| `pending_json` | `LONGTEXT` | 是 | — | 单条待交付信封，确认后清空 | `NULL` |
| `pending_at` | `TEXT` | 是 | — | 受理时间 | `NULL` |
| `pending_bytes` | `BIGINT` | 否 | 0 | 计入预算的载荷字节 | `0` |
| `retry_at` | `TEXT` | 是 | — | 下次可领取时间 | `NULL` |
| `attempts` | `BIGINT` | 否 | 0 | 当前记录的尝试次数 | `0` |
| `blocked` | `BIGINT` | 否 | 0 | 冲突或耗尽重试时为 1 | `0` |

`hai_runner_delivery_due_idx (sink_id, replay, blocked, retry_at)`. 绝对时间使用数据库时钟生成的 UTC 文本。待发正文可能在故障期间保留，未确认时阻止过期删除和手工清理。已外置的事件不写入 `hai_runner_events`。源序号与产品序号分开计数。 [由宿主保存事件](../function/runner.md#event-delivery)

<a id="events"></a>
<a id="table-hai-runner-events"></a>

### `hai_runner_events`

| 字段 | 类型 | 可空 | 数据库默认值 | 用途 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 由执行 ID 和序号派生的事件主键。 | `<event-id>` |
| `execution_id` | `TEXT` | 否 | — | 产生事件的执行 ID，由 Runner 关联。 | `<report-id>` |
| `sequence_number` | `BIGINT` | 否 | — | 执行内递增的序号，第一条为 `1`。 | `1` |
| `event_json` | `JSON` | 是 | — | Runner 用 `value` 包装并保存处理器传给 `context.emit` 的 JSON。 | `{"value":{"phase":"reading"}}` |
| `created_at` | `TEXT` | 否 | — | 事件成功提交的数据库时间。 | `2026-12-01T00:00:01.100Z` |

`hai_runner_event_cursor_idx` 按 `(execution_id, sequence_number)` 建索引。Runner 在同一事务中更新执行的事件计数并插入事件。单条事件数据最多 512 KiB，单次执行受 `maxEvents` 和 16 MiB 事件 JSON 总量限制，默认事件数上限为 10,000。执行清理时在同一事务中删除关联事件。 [Runner 配置清单](../configuration/runner.md#configuration-fields)

<a id="任务运行中留下的顺序消息"></a>
<a id="示例--任务运行中留下的顺序消息"></a>
<a id="example-event"></a>

#### 示例 · 断线后接着读报表事件

处理器读取报表数据时发出 `{"phase":"reading"}`。第一条已提交的事件记录节选如下。

```json
{
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "sequence_number": 1,
  "event_json": { "value": { "phase": "reading" } },
  "created_at": "2026-12-01T00:00:01.100Z"
}
```

初次用 `runner.events(scope, id, 0, 100)`，成功时 `data` 为升序的事件数组。该记录返回 `{ sequence: 1, data: { phase: 'reading' }, createdAt: "2026-12-01T00:00:01.100Z" }`。消费后保存 `sequence: 1`，重连时传 `after: 1` 获取序号更大的事件。空数组表示当前没有更多已提交事件，用 `runner.get` 判断任务是否结束。

<a id="table-hai-runner-idempotency"></a>

### `hai_runner_idempotency`

这张表只有一个职责：**记住“一个后补的业务幂等键”指向哪张任务单**，让同一个业务请求换键重试时不会生成第二张任务单。

为什么不是所有幂等键都在这里？执行 ID 本身就是 `hash(主体, kind, idempotencyKey)`：第一次提交时，键已经“长在”任务单的 ID 里，按同一个键重试会算出同一个 ID，直接查 `executions` 就能命中。只有调用方**换了一个新键**、又通过 `reuseKey` 复用已有任务时，新键算出的 ID 在 `executions` 里并不存在，才需要在这里补一条映射：

| 重试方式 | 需要这张表吗 | 原因 |
| --- | --- | --- |
| 同一个 `idempotencyKey` 重试 | 不需要 | 执行 ID 相同，直接命中 `executions` |
| 带 `reuseKey`、换一个新 `idempotencyKey` | 需要 | 新键派生的执行 ID 不存在，要补记“新键 → 原任务单” |
| 带 `reuseKey`、沿用原键 | 不需要 | 按 `reuse_key` 直接找到原任务单 |

行里的两个字段正好对应这件事：`id` 是“新键”派生的哈希（算法与执行 ID 相同，所以看起来也像执行 ID，但 `executions` 里没有这一行），`execution_id` 指向真正的任务单。每接受一个新键就多一行；同一个键重试只会用到原行。别名和复用判断在同一个受理事务里写入，重试不会看到“任务已复用但别名还没写”的状态。

读取路径：`runner.find(scope, kind, key)` 先按 ID 查 `executions`，查不到再用这张表 JOIN 出原任务单；`get`、`events`、`cancel` 只接受真正的执行 ID，所以用别名键定位后，要拿 `find` 返回的 `id` 去查询或取消。

| 字段 | 类型 | 可空 | 数据库默认值 | 用途 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 主键，由主体、任务类型和后补的业务幂等键派生（算法与执行 ID 相同）。 | `<retry-key-hash>` |
| `execution_id` | `TEXT` | 否 | — | 指向真正的任务单，外键引用 `hai_runner_executions.id`；原执行删除时级联删除。 | `<report-id>` |

`hai_runner_idempotency_execution_idx` 索引 `execution_id`。下面的映射表示：新键 `report-2026-11-retry` 指向 2026 年 11 月那张报表任务单。

```json
{
  "id": "6a04517c9663a70069ea8eb9513fc8a8a0d5f6cffd32f75960fe7ed7e29dee29",
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd"
}
```

`find` 命中后返回的仍是原任务单，`data.id` 为 `<report-id>`，不是别名哈希。用已受理的键提交不同业务内容返回 `CONFLICT`；`find` 没有匹配时返回成功，`data` 为 `undefined`。

别名行随任务单一起删除（外键级联）。执行行被删除后，这个键也会“忘记”原任务，再用它会创建新任务；这是保留期的正常结果，需要更长的业务去重周期时由应用自己保存。不要单独删除这张表：执行表只记得第一个键，已受理的别名无法重建，重新初始化空表也恢复不了。排查时从 `execution_id` 回到任务单即可，表里没有业务内容。

<a id="table-hai-runner-gate"></a>

### `hai_runner_gate`

PostgreSQL 的普通根任务用 `FOR NO KEY UPDATE` 锁住第 1 行后复核容量，保证两个领取者不会同时分配最后一个名额。结算用 `FOR KEY SHARE` 锁住同一行，再锁执行行，子任务需要核对父任务时还会锁父行。多个结算可以并行，也可以和普通根任务领取并行。子任务领取、关联提交和维护仍用 `FOR UPDATE` 独占调度行。

无锁预检与锁内复核分别汇总当前占用。普通根任务先按主体和任务类别计算名额，再按并发组核对所有主体中最小的活动上限。未核验的 `unknown` 继续占位。可领取的任务按主体占用数、创建时间、执行 ID 升序排列。

结算遇到忙锁时，只退避重试同一次写入。退避达到上限后仍受阻，会记录一次 `Managed execution finalization still waiting for a lock`。协调行缺失或数据库操作失败时，首次失败就记录 `Managed execution final state could not be committed`。用执行 ID 和可用的追踪编号核对数据库日志，先查已提交的结果，避免重复执行业务。

`id = 1` 协调领取、取消、结算、核验、预热和清理。SQLite 的提交也使用这一行。PostgreSQL 和 MySQL 还会在初始化时写入 16 个入队分片（`id = 2–17`）。

- 普通根任务按租户和用户的摘要选择一个分片，在同一事务内以 `FOR UPDATE` 锁住该行，检查幂等键和容量，再写入任务。
- 每个分片最多有一次尚未提交的受理。若剩余名额不足 16 个，先释放单片锁，再按 ID 升序锁住全部分片，重新计算可用名额。`maxQueued` 小于 16 时直接使用全部分片。
- 带父任务、复用键或外部事件投递的请求还要先锁定第 1 行。所有副本使用相同的队列上限。

| 字段       | 类型     | 可空 | 数据库默认值 | 用途                                                                             | 示例 |
| ---------- | -------- | ---- | ------------ | -------------------------------------------------------------------------------- | ---- |
| `id`       | `BIGINT` | 否   | —            | 主键。1 用于调度，2 至 17 用于入队。                                             | `1`  |
| `revision` | `BIGINT` | 否   | —            | 初始为 0。SQLite 和 MySQL 的串行调度递增第 1 行。PostgreSQL 只取行锁，计数不变。 | `2`  |

`get`、`events` 和 `find` 只读。续租、写事件和记录容器依靠执行行上的条件更新，无需经过调度行。

<a id="多个节点一起核对剩余资源"></a>
<a id="示例--多个节点一起核对剩余资源"></a>
<a id="example-gate"></a>

#### 示例 · 两个节点同时提交同一份报表

两个 API 节点使用相同主体、任务类型和幂等键提交报表。A 先锁定对应分片并写入任务。B 在同一分片等待，A 提交后 B 返回相同的执行 ID。其他分片在容量充足时仍能受理任务。

备份时保留所有协调行。所需行缺失时，受理或取消会返回 `UNAVAILABLE`。隔离写入并核对数据后重新初始化 Runner。升级前排空旧版提交，避免两套锁协议同时运行。

<a id="table-hai-runner-nodes"></a>

### `hai_runner_nodes`

一个执行进程每次启动写入一个新 `generation`。按 `node_id` 和该代次核对 [`runner.nodes()`](../function/runner.md#drain) 的结果。下表是同一条示例心跳。

| 字段 | 类型 | 可空 | 数据库默认值 | 用途 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `generation` | `TEXT` | 否 | — | 进程代次主键，每次启动需区分 | `38be7f17-b70c-4931-ad32-0f8b9c583e82` |
| `node_id` | `TEXT` | 否 | — | 业务部署指定的节点标识 | `report-worker` |
| `draining` | `BIGINT` | 否 | — | 应用写入 `0` 或 `1`，API 映射为布尔值 | `1` |
| `seen_at` | `TEXT` | 否 | — | 数据库时钟记录的最近心跳，UTC 文本 | `2026-11-17T00:00:00.000Z` |
| `expires_at` | `TEXT` | 否 | — | 心跳截止时间，写入时按 `leaseMs` 计算 | `2026-11-17T00:00:10.000Z` |
| `limits_json` | `JSON` | 是 | — | 进程写入各类并发上限，正常心跳提供完整值 | `{"default":8,"tool":4,"host-tool":4,"control":8}` |

示例租期为 10,000 毫秒。到期后查询会排除该代次，过期行由后台清理。正常退出按代次删除。`active` 从执行表按代次计算，`slots` 汇总同名节点所有代次的占用，包含未核验的占位。

<a id="size-and-retention"></a>

## 保留期和 `unknown` 的容量

- 执行节点仅对 `auto` 按数据库时间分批清理，每批最多 128 条执行记录。`succeeded`、`failed`、`cancelled` 从 `updated_at` 起算，已核验的 `unknown` 从 `reconciled_at` 起算。`retentionMs` 默认七天，可设为一小时至 365 天。父任务在子记录尚存时继续保留。 [保留时间设置](../configuration/runner.md#configuration-fields)
- `manual` 在调用 `runner.purge` 前持续保留，连同其事件和别名计入总量。`runner.stats()` 返回的 `oldestDueAt` 和 `cleanup` 只反映自动清理，不显示业务回收积压。通过 `listInputs` 分页统计手动任务并检查最早创建时间。
- 清理随执行节点的轮询运行。成功删除记录后，至少间隔 250 毫秒再检查。无记录或清理失败时，至少间隔 1 秒。实际进度受轮询间隔、数据库和任务负载影响。仅部署 API 节点或执行节点中断期间，过期记录继续积压，待执行节点恢复后分批处理。
- 清理一条执行时，同一事务删除其事件；附加幂等键由外键级联删除。之后 `find` 返回空，`get` 和 `events` 返回 `NOT_FOUND`。用原业务幂等键再次提交可获新执行，即使算出的执行 ID 与原记录一样。需要保留更久的报表或业务幂等约束由应用保存。
- `queued` 达到排队期限后由执行节点标为 `failed`，再从失败时间计算保留期。`running` 达到运行期限时先请求停止。`running`、`cancelling` 和未核验的 `unknown` 仍计入相应的执行容量。失租或清理未确认可进入 `unknown`。未核验时保留占用和复用键，核验成功才登记 `reconciledAt`、释放预留并开始计算保留期。 [原执行节点核验入口](../function/runner.md#reconciliation)

<a id="capacity-limits"></a>

### 容量上限和估算

Runner 的配置限制待领取数量、活跃并发和单次载荷。数据库的累计行数和磁盘占用由任务量、保留期、附加键数量和清理延迟共同决定，当前没有全库字节配额。持续未核验的 `unknown` 可一直保留，其事件和附加键随执行记录保留。

| 限制 | 计量范围 |
| --- | --- |
| `maxQueued` | 无父任务与控制子任务各自计算，默认每类最多 5000 条待领取任务。已结算记录继续保留到清理。 |
| 提交、输出和单条事件 | 各为 512 KiB (`maxEventBytes`) JSON。提交按完整请求计，事件的单条上限按传给 `context.emit` 的数据计；单条事件超限返回 `EVENT_LIMIT`。 |
| 单任务事件总量 | 同时受 `maxEvents`（默认 10000 条）和 16 MiB 约束，总字节含数据库事件的 `value` 包装。触及上限时写入失败并返回 `EVENT_LIMIT`，与失租的 `LEASE_LOST` 区分。 |
| 附加幂等键 | 每次接受新的附加键增加一行，清理原执行时一起删除。当前没有按执行设置的附加键行数上限。 |

例如每天完成 1000 个任务，每个任务保存 1 KiB 输入、1 KiB 输出和 10 条各 1 KiB 的事件（含 `value` 包装）。按默认七天保留，正常清理时约有 7000 条执行记录和 7 万条事件，应用载荷约 `7000 × (1 + 1 + 10) KiB ≈ 82 MiB`。待处理及核验积压、行字段、索引、WAL 或事务日志、备份和数据库空间回收行为会影响实际占用。 [队列与事件配置](../configuration/runner.md#configuration-fields)

生产中可用 `hai_runner_executions.event_sequence` 和 `event_bytes` 观察单任务写入量，按 `state` 统计行数，并关注最老的待清理执行、未核验的 `unknown` 和 `Managed execution retention failed` 日志。再用数据库大小指标核对实际的表、索引和日志增长。提交时复用同一业务幂等键可避免为同一次请求增加额外映射。

<a id="ai-sse"></a>

### AI 流式数据何时写入 Runner

SSE 负责向客户端传送数据。Runner 持久事件由处理器调用 `context.emit` 产生，查询后可以通过 SSE 或轮询送出。

| 调用路径 | 持久化行为 |
| --- | --- |
| 普通 `ai.llm.chatStream()` 直接推送 SSE | 模型分片由调用方转发，Runner 表无写入。满足 `objectId`、记录 Store 和持久化设置时，AI 可以把聚合后的对话另存为 ChatRecord。 [AI 的对话记录](ai.md#table-hai-ai-chat-records) |
| 通过 Runner 执行的受管 ACP | AI 将助手文本分片合并为 `type: 'text'` 事件后调用 `context.emit`，运行中通常按 50 毫秒刷新，并在工具更新或轮次收尾时按需刷新。工具进展、审批和产物引用等也可以写入。正常完成的 `output` 可包含完整回复文本。客户端按任务 ID 和序号续读已保存的事件。 [受管 ACP 接口](../function/ai.md#acp) |
| 使用 Runner 的 Tools 服务或自定义处理器 | 已验证的工具输入和最终 JSON 输出进入执行记录，调用 `context.emit` 的业务事件进入事件表。例如视频工具保存阶段和进度，可另外返回已授权的产物引用。 [Tools 数据结构](tools-runner.md) |

例如自定义报表处理器可只保存 `reading`、`exporting` 等阶段以及必要的进度数值。把大报告、音视频或完整长文本写入应用的持久存储，事件和结果中保存已授权的业务引用。若使用受管 ACP 并依赖断线续读，它会保存上述合并文本，容量估算应同时计入流式文本事件和最终输出。

估算 ACP 时可以先量每轮的事件条数。若一轮连续输出 60 秒、平均每 50 毫秒写一条文本事件，约产生 1,200 条事件。每天 1,000 轮、保留七天，仅这部分就约有 840 万条事件。稀疏输出会减少条数，工具与审批事件需另外计入。

<a id="runtime-data"></a>

## 节点暂存和运行时对象

Runner 的共享状态通过上面的关系表读写，模块没有自有缓存键。运行中的处理器、停止信号、容器句柄及标准流由执行节点持有。报表进度和 JSON 结果通过 `events` 和 `get` 读取。应用需要长期保存报表文件时，由处理器将文件写入应用自己的持久存储，回执中只保存业务引用。

报表这样的宿主任务在原执行节点能读取 Linux 进程身份时保存 `owner_process_json`。缺少这项凭据的记录仍可查看状态和事件。如果任务进入 `unknown`，确认释放宿主资源需要原执行进程的凭据和运维核验结论。 [核验宿主资源](../function/runner.md#reconciliation)

容器任务另外使用执行节点上的私有暂存目录。Runner 在容器创建前记录尝试标识、原引擎及暂存目录身份，取得完整容器 ID 后把它补到同一条凭据内。下例是尚未记录完整 ID 的 `container_json` 字段节选，标识和文件系统数值为示意。

```json
{
  "attempt": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "engine": "podman",
  "engineKey": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "stageName": "hai-runner-Ab12Cd",
  "stageKey": "2049:123456"
}
```

只有创建尝试凭据时，Runner 会检查暂存目录中是否保存了完整容器 ID。若仍缺少 ID，运维先确认原引擎的创建请求已经结束，再用尝试标识核验容器是否存在。缺少 `attempt` 而有完整 `id` 的已保存凭据仍可按原引擎、容器 ID 和暂存身份核验。

正常停止时执行节点清理容器和暂存。清理未确认的 `unknown` 记录继续占用容量。数据库保留清理只处理符合期限的记录，实际资源需先在原执行节点核验。 [容器数据和核验方法](../function/runner.md#reconciliation)

### 判断断线后能否续读

`execution_token` — 保存 executionToken 和最后序号。cursorExpired 时清空旧进度，从 0 重读。 任务清理后用同一幂等键重建也会换执行标识。无事件时最早序号为最新序号加一。
