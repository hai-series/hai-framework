# @h-ai/runner 功能说明

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/runner.md) · [数据结构](../data/runner.md)

[提交月报](#tasks) · [清理手动保留的记录](#stored-inputs) · [核对代次与排空进度](#drain) · [核验未知任务](#reconciliation)

Runner 为 Node.js 服务提供持久任务队列。提交任务时得到执行编号，处理器在后台领取任务并写入进度和结果。调用方可以断开连接，稍后拿着原编号或幂等键继续查询。单进程程序可直接执行可信的 TypeScript 或 JavaScript 处理器。需要隔离进程时，再为选定任务配置容器环境。

本工程里已经有几处真实接入：`@h-ai/ai` 用它跑 ACP 会话、会话里的控制消息和 MCP 工具作业，`@h-ai/tools-runner` 用它跑业务工具调用。下面的说明都从这些场景出发，不另造演示业务。

首次接入可以先在[一个进程提交并执行月报](#quick-start)，再用相同的处理器[拆成 API 节点和执行节点](#two-node-example)。想知道 `parentId`、`capacityClass`、`warmPool` 什么时候用，先看[工程里的五种任务形态](#task-kinds)。

普通根任务按主体进入 16 个受理分片。临近队列上限、父子任务、复用和外部事件仍统一协调。所有节点使用相同容量配置，升级前排空旧提交者。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js | 运行服务端 API、处理器和容器标准流 | 所有节点。支持从 22.23.4、24.22.1、26.12.1 开始的各自大版本 | 在 Node.js 应用中安装并导入 Runner |
| `@h-ai/reldb` | 保存任务、事件和执行归属 | 所有节点。单进程可用 SQLite，分进程部署连接同一个 PostgreSQL 或 MySQL 库 | 先初始化 RelDB，再初始化 Runner。确认 Runner 已关闭后再关闭 RelDB |
| Podman 或 Docker | 启动并限制容器进程 | 只有运行容器的执行节点需要。宿主须支持 Linux cgroup v2 和 CPU、内存、进程数限额 | 先准备引擎和固定镜像，再在配置中登记执行环境 |

Runner 随包安装 `@h-ai/core`，直接传配置对象即可接入。宿主若要使用 Core 配置中心读取 YAML，按[配置入口](../configuration/runner.md#configuration-entry)显式接入。任务主体由宿主认证并授权。

<a id="最小接入示例"></a>
<a id="quick-start"></a>

## 快速开始

这个示例用一个 Node.js 进程提交并执行月报。你会看到两次输出，第一次确认任务已入队，第二次给出月报结果和一条进度事件。示例用内存 SQLite，无需先启动数据库服务。

#### 1. 安装依赖

在 Node.js 项目目录安装两个包，后续文件也都保存到这个目录。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

#### 2. 编写月报处理器

保存为 `report.mjs`。提交端用 `reportKind` 给任务标明类型，执行端用同一个值登记 `buildReport`。示例用固定行数代替实际报表查询。

```js
export const reportKind = 'report.v1'

/** @type {import('@h-ai/runner').RunnerHandler} */
export const buildReport = async (input, context) => {
  // input 来自 runner.submit 的 input 字段。校验失败会使任务进入 failed。
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.month !== 'string')
    throw new TypeError('Expected a report month')

  // 将进度写入当前任务的持久事件。提交端之后用 runner.events 读取。
  const recorded = await context.emit({ phase: 'reading' })
  if (!recorded.success)
    throw new Error(recorded.error.message)

  // 返回的 JSON 成为任务的 output，可在任务成功后用 runner.get 读取。
  return { month: input.month, rows: 120 }
}
```

#### 3. 提交任务并读取结果

保存为 `report-demo.mjs`。它把两个角色放在同一进程里，先登记处理器，再提交一份 2026 年 11 月的月报。

```js
import { setTimeout as delay } from 'node:timers/promises'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { buildReport, reportKind } from './report.mjs'

// Runner 的任务和事件由 RelDB 保存。先打开本进程专用的内存数据库。
const database = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!database.success)
  throw new Error(database.error.message)

try {
  // 启动 Runner 并准备存储表。executor 默认为 true，本进程可以领取任务。
  const started = await runner.init({ nodeId: 'report-local' })
  if (!started.success)
    throw new Error(started.error.message)

  // 用提交时的同一个 kind 登记处理器。只有登记成功后才提交该类型的任务。
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)

  // 这里模拟已认证的用户。实际服务从可信的登录身份取得这两个字段。
  const scope = { tenantId: 'demo', userId: 'alice' }
  // idempotencyKey 标识这份月报请求。以同一主体、类型和参数重试可取回同一个 ID。
  const submitted = await runner.submit({
    scope,
    kind: reportKind,
    idempotencyKey: 'report-2026-11',
    input: { month: '2026-11' },
  })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // 回执中的 id 用来继续查询。queued 表示已保存、等待领取。
  const { id, status } = submitted.data
  process.stdout.write(JSON.stringify({ id, status }) + '\n')

  const deadline = Date.now() + 5_000
  for (;;) {
    // 用原主体和回执 ID 查状态。success 表示查到了记录，status 才描述任务结果。
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    if (task.data.status === 'succeeded') {
      // 从序号 0 之后读取第一页。示例只发送一条事件，sequence 为 1。
      const events = await runner.events(scope, id, 0, 20)
      if (!events.success)
        throw new Error(events.error.message)
      process.stdout.write(JSON.stringify({
        id,
        status: task.data.status,
        output: task.data.output,
        events: events.data.map(({ sequence, data }) => ({ sequence, data })),
      }) + '\n')
      break
    }

    // queued 和 running 会继续等。其他状态结束本次查询并显示失败原因或状态。
    if (task.data.status !== 'queued' && task.data.status !== 'running')
      throw new Error(task.data.failure ?? task.data.status)
    if (Date.now() >= deadline)
      throw new Error('Timed out waiting for the report')
    await delay(50)
  }
}
finally {
  // Runner 关闭时停止领取、注销处理器并清理本地执行。清理确认后才关闭数据库。
  const closed = await runner.close()
  if (!closed.success) {
    process.stderr.write(closed.error.message + '\n')
    process.exitCode = 1
  }
  else {
    const released = await reldb.close()
    if (!released.success) {
      process.stderr.write(released.error.message + '\n')
      process.exitCode = 1
    }
  }
}
```

#### 4. 运行并核对输出

```sh
node report-demo.mjs
```

在启动日志之外会看到下面两行。两行的 `<ID>` 是同一个 64 位十六进制编号。第二行的 `output` 来自处理器的返回值，序号 1 的事件来自 `context.emit`。

```text
{"id":"<ID>","status":"queued"}
{"id":"<ID>","status":"succeeded","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

内存数据库随示例退出释放。要让另一个进程接手执行，或者在 API 重启后继续查询，按[两个节点的示例](#two-node-example)使用共享数据库。

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

Runner 的能力按下面 8 项来查。每项先说明解决什么问题、什么时候用，再列接口和字段，最后给一个能照着做的场景；用不到的小节可以直接跳过。

| # | 功能 | 解决什么问题 | 主要入口 | 本工程用例 | 章节 |
| --- | --- | --- | --- | --- | --- |
| 1 | 启动节点、登记处理器、关闭 | 决定这个进程只提交还是也执行，以及能执行哪些任务 | `runner.init`、`runner.register`、`runner.close` | agent 的 API 实例与执行实例 | [节点与处理器](#nodes) |
| 2 | 提交任务、拿到回执 | 把工作持久化，得到一个随时可查的执行编号 | `runner.submit` | 月报、ACP 会话 worker、工具调用 | [提交与回执](#tasks) |
| 3 | 查询状态、续读事件、取消 | 页面断线后接着看；撤回还没做完的任务 | `get`、`events`、`find`、`cancel` | 断线续读、撤回报表预览 | [同上](#tasks) |
| 4 | 选择任务形态 | 决定任务要不要回到某个进程、用哪份额度 | `parentId`、`capacityClass` | 会话消息（控制子任务）、文档工具（工具任务） | [五种任务形态](#task-kinds) |
| 5 | 选对去重键 | 重试不重复建任务；同一个业务对象复用已有执行 | `idempotencyKey`、`reuseKey` | 工具调用去重、ACP 会话复用 | [idempotencyKey 与 reuseKey](#keys) |
| 6 | 在容器里执行 | 用固定镜像跑命令，读标准流、产物和工作区 | `environmentId`、`context.start`、`child.*` | ACP agent、MCP 文档工具 | [容器执行](#containers) |
| 7 | 预热高频工具 | 省掉每次调用的冷启动 | `registerWarmPool`、`warmPool` | MCP 工具服务 | [预热池](#warm-pool) |
| 8 | 核验未知任务 | 资源确认清理后释放占用 | `reconcileUnknown` | 运维处理 `unknown` | [核验未知任务](#reconciliation) |

示例里出现的名字都来自本页或配置页（`report.v1`、`alpine-offline` 等），不另设业务背景；真实接入点名对应的源码文件，方便核对。

<a id="nodes"></a>

### 启动节点和登记处理器

每个进程都要先启动 Runner 才能提交或查询；只做提交和查询的进程不必登记处理器。一个进程可以同时提交和执行，需要独立扩缩容时，接收请求的进程设置 `executor: false`，执行进程登记处理器并领取任务。每个执行节点需要唯一且重启后稳定的 `nodeId`，用于核对未结算任务。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.create()` | 在同一进程再建一个生命周期独立的实例，例如把 API 角色和执行角色分开管理 | 无参数。与默认的 `runner` 共用本进程已初始化的 RelDB | `RunnerFunctions`，仍需调用 `init` | `const api = runner.create()` |
| `RunnerConfigSchema.safeParse(input)` | 校验宿主读取的配置 | 从 YAML 或程序取得的配置对象 | Zod 校验结果。成功的 `data` 含默认值，失败的 `error.issues` 指向字段 | `RunnerConfigSchema.safeParse({ nodeId: 'reports-api' })` |
| `runner.init(config, options?)` | 初始化持久表和任务节点 | [宿主交付](#event-delivery)通过 `options.eventSink` 注入。`config: RunnerConfigInput`。`nodeId` 必填，`executor` 默认为 `true`。完整字段见[配置清单](../configuration/runner.md#configuration-fields) | `Promise<HaiResult<void>>`。配置、数据库或重复启动错误时中止启动 | `await runner.init({ nodeId: 'reports-api', executor: false })` |
| `runner.isExecutor` | 确定本实例是否正在承担执行角色 | 只读属性 | `boolean`。未初始化、关闭中或仅提交时为 `false` | `const canExecute = runner.isExecutor` |
| `runner.register(kind, handler, options?)` | 绑定一种任务与可信处理器 | `kind` 为 1–100 字符的任务类型。`handler(input, context)` 校验输入并异步返回 JSON | `HaiResult<() => void>`。同一实例重复登记同一类型返回 `CONFLICT`，每个实例最多登记 100 个类型。`executor: false` 节点不执行处理器。显式传入 `options.events` 时仍登记路由。 | `runner.register('report.v1', async input => input)` |
| `runner.eventMode(kind)` | 查询新提交任务的事件保存和回读方式 | `kind: string`，必填，使用注册时的任务类型 | 同步返回 `internal`（内置存储）、`external`（宿主保存，支持回读源事件）或 `projection`（宿主只保存投影）。已受理任务沿用受理时的方式 | `runner.eventMode('report.v1')` |
| `runner.close()` | 停止领取，取消本节点正在运行的任务并等待清理 | 无参数。关闭期限由 `closeTimeoutMs` 控制 | `Promise<HaiResult<void>>`。重试暂时性终态写入失败。期限内无法确认本地清理或待写终态时返回 `CLEANUP_UNCONFIRMED`。保留数据库连接以重试关闭或核验 `unknown` 任务 | `await runner.close()` |

本地执行已排空后，注销节点心跳失败会记录 `nodeId`、错误码和追踪编号。旧心跳到期后自然失效。资源清理仍未确认时，继续按 `CLEANUP_UNCONFIRMED` 处理。

##### 处理器上下文字段

`handler(input, context)` 的第二个参数描述当前这次执行。`emit` 在[提交任务](#tasks)一节、`start` 在[容器执行](#containers)一节，其余字段见下表。

| 字段 | 类型与含义 |
| --- | --- |
| `context.id` | 执行编号，等于回执中的 `id`。查询和取消都用它 |
| `context.executionToken` | 本次执行的标识。用它隔离私有制品和进度缓存。同一编号重建后会换标识，不能用它代替权限校验。 |
| `context.scope` | 提交时的可信主体。处理器可以直接用它复核数据归属 |
| `context.owner` | `{ nodeId, generation }`，当前执行节点和它的启动代次。节点重启后 `generation` 会变 |
| `context.parentId` | 只有控制子任务才有，值是父任务的执行编号 |
| `context.locale` | 首次提交保存的语言标签。提交时没给就是 `undefined`，由宿主决定用哪种默认语言 |
| `context.externalEvents` | 本次执行的对外事件交给宿主时为 `true`。 |
| `context.maxResultBytes` | 返回值允许的 JSON 字节数，当前为 512 KiB（524288 字节）。超出时任务以 `handler-failed` 结束 |
| `context.signal` | 取消、超期或失租时触发的中止信号。耗时查询和 I/O 应响应它 |

仅提交节点也可以调用 `register` 完成同样的服务装配，但处理器只在执行节点生效。

<a id="two-node-example"></a>

#### 场景：把提交和执行分给两个节点

下面用两个终端模拟独立部署。API 节点接收请求并写入、查询共享 PostgreSQL。执行节点轮询同一个库，领取 `report.v1` 后调用月报处理器，再把结果和事件写回。两个进程通过数据库交换任务，无需互调 HTTP。

| 节点 | 启动方式 | 负责的操作 |
| --- | --- | --- |
| API 节点 `report-api` | 按请求运行的命令行程序，`executor: false` | `submit` 保存任务并拿到执行编号。另一次 `status` 命令用同一主体和编号调用 `get`、`events` |
| 执行节点 `report-worker` | 常驻进程，`executor: true` | 用 `register` 登记 `report.v1`，从同一库领取任务并执行处理器 |

本例里一次任务经过以下三步。箭头表示读写共享库的方向。

```text
API submit → PostgreSQL   保存报表请求，返回 ID
Worker     ↔ PostgreSQL   领取该 ID，写入进度和结果
API status ← PostgreSQL   按原主体和 ID 读取进度和结果
```

**1. 准备共享库。** 两个终端进入最小示例的项目目录，沿用已经安装的包和 `report.mjs`。准备一个可访问的 PostgreSQL 数据库，给连接账号授予在目标 schema 创建表和索引、读写记录的权限。把实际连接参数写进本地的 `.env.local`，并将这个文件排除在版本控制之外。若部署在不同机器，两边都要使用可达的数据库地址，以及同一数据库和 schema。

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=runner_demo
PGUSER=runner_demo
PGPASSWORD=填入数据库密码
```

保存 `report-db.mjs`。两个脚本从这里打开同一份数据库配置。关闭时先等 Runner 停止领取并完成本地清理，成功后再释放数据库连接。

```js
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

export async function openReportDatabase() {
  // 从两个进程共用的环境文件读取连接参数。
  const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env
  if (!PGHOST || !PGDATABASE || !PGUSER)
    throw new Error('Set PGHOST, PGDATABASE and PGUSER before starting')

  // RelDB 验证连接。连接失败时两个脚本都不会调用 runner.init。
  const opened = await reldb.init({
    type: 'postgresql',
    host: PGHOST,
    port: Number(PGPORT ?? '5432'),
    database: PGDATABASE,
    user: PGUSER,
    password: PGPASSWORD,
  })
  if (!opened.success)
    throw new Error(opened.error.message)
}

export async function closeReportNode() {
  // close 可能返回清理未确认。此时保留 RelDB，交由调用方报告并决定何时重试。
  const stopped = await runner.close()
  if (!stopped.success)
    return stopped

  // Runner 已停止使用数据库。数据库关闭失败时报告该错误。
  const released = await reldb.close()
  if (!released.success)
    throw new Error(released.error.message)
  return stopped
}
```

**2. 保存执行端 `report-worker.mjs`。** 它只需要知道任务类型和处理器。命令启动后，看到 `report-worker ready for report.v1` 就可以在另一个终端提交。

```js
import { setTimeout as delay } from 'node:timers/promises'
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { buildReport, reportKind } from './report.mjs'

await openReportDatabase()
let stopping = false
const requestStop = () => { stopping = true }
process.on('SIGINT', requestStop)
process.on('SIGTERM', requestStop)

try {
  // 为这个执行节点指定稳定 ID。启动失败时不登记处理器，也不显示 ready。
  const started = await runner.init({ nodeId: 'report-worker', executor: true })
  if (!started.success)
    throw new Error(started.error.message)

  // 只有 kind 匹配 report.v1 的任务才会交给这个处理器。
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)
  process.stdout.write('report-worker ready for report.v1\n')

  for (;;) {
    // Runner 的轮询定时器本身不会让 Node.js 常驻。这里用普通定时器维持独立进程。
    while (!stopping)
      await delay(100)

    // Ctrl+C 或 SIGTERM 请求关闭。清理未确认时保留进程和连接，等待再次发信号。
    stopping = false
    const closed = await closeReportNode()
    if (closed.success)
      break
    process.stderr.write(closed.error.message + '\n')
  }
}
catch (error) {
  // 启动或运行失败也会尝试释放资源，然后把原错误交给 Node.js。
  const closed = await closeReportNode()
  if (!closed.success)
    process.stderr.write(closed.error.message + '\n')
  throw error
}
finally {
  process.off('SIGINT', requestStop)
  process.off('SIGTERM', requestStop)
}
```

**3. 保存提交端 `report-api.mjs`。** `submit` 将一份月报写入共享库后退出。之后用 `status <ID>` 从新的进程查询。示例里的 `scope` 是固定测试身份，两个命令都用这份身份读写任务。

```js
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { reportKind } from './report.mjs'

const [command, id = ''] = process.argv.slice(2)
if (command !== 'submit' && (command !== 'status' || !id))
  throw new Error('Usage: report-api.mjs submit | status <ID>')

await openReportDatabase()
try {
  // 只开启提交、查询等 API。即使队列中有任务，这个进程也不会领取。
  const started = await runner.init({ nodeId: 'report-api', executor: false })
  if (!started.success)
    throw new Error(started.error.message)

  const scope = { tenantId: 'demo', userId: 'alice' }
  if (command === 'submit') {
    // kind 由 reportKind 传给执行端匹配。重复执行此命令可取回同一个 ID。
    const submitted = await runner.submit({
      scope,
      kind: reportKind,
      idempotencyKey: 'report-2026-11',
      input: { month: '2026-11' },
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
  }
  else {
    // 用原主体和命令行的 ID 查当前状态。成功读到记录后，仍需根据 status 判断结果。
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    // 读取任务持久事件。任务还在排队时，这里是空列表。
    const events = await runner.events(scope, id, 0, 20)
    if (!events.success)
      throw new Error(events.error.message)
    process.stdout.write(JSON.stringify({
      id,
      status: task.data.status,
      owner: task.data.owner?.nodeId,
      output: task.data.output,
      failure: task.data.failure,
      events: events.data.map(({ sequence, data }) => ({ sequence, data })),
    }) + '\n')
  }
}
finally {
  // 关闭这个 API 进程的 Runner 和 RelDB。已提交的任务仍留在共享库里。
  const closed = await closeReportNode()
  if (!closed.success)
    throw new Error(closed.error.message)
}
```

**4. 从提交到结果走一遍。** 在新准备的库里，先不启动执行节点。在终端 A 提交任务并复制回执里的 `id`。以下命令里的 `<ID>` 都替换为这个值。

```sh
node --env-file=.env.local report-api.mjs submit
node --env-file=.env.local report-api.mjs status "<ID>"
```

提交命令输出 `{"id":"<ID>","status":"queued"}`。它退出后，查询命令仍能读到 `queued` 和 `events: []`，表示任务已在 PostgreSQL 中等待领取。

在终端 B 启动执行节点，并让它保持运行。

```sh
node --env-file=.env.local report-worker.mjs
```

看到 `report-worker ready for report.v1` 后，回到终端 A 查同一个 ID。若看到 `queued` 或 `running`，稍后再执行一次查询。

```sh
node --env-file=.env.local report-api.mjs status "<ID>"
```

```text
{"id":"<ID>","status":"succeeded","owner":"report-worker","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

`owner` 确认是终端 B 的节点执行了报表。再次运行 `submit` 会返回原 ID 和当前状态。等任务成功后，按 Ctrl+C 停止终端 B，再在终端 A 执行同一条查询，结果仍在。关闭执行端时，Runner 会通知该节点上仍在运行的处理器取消。若任务持续排队，先核对两个进程是否连接同一个库和 schema，再核对执行端是否已就绪、登记的 `kind` 是否与提交一致。

接到 Web API 时，可以把这两个命令映射到 `POST /reports` 和 `GET /reports/{id}`。创建接口从已认证身份取得 `scope`，将请求中的报表月份放入 `input`，成功提交后返回 HTTP 202 和 `{ id, status }`。查询接口从当前认证身份重新取得 `scope`，用路径中的 `id` 查询状态和事件。执行端沿用同样的常驻脚本，通过 PostgreSQL 领取任务。

<a id="event-delivery"></a>

### 把对外事件交给宿主保存

默认 `internal` 只写 `hai_runner_events`。采用 `external` 前先升级全部节点，初始化共享 RelDB。API 与 Worker 使用相同的 `RunnerEventSink.id`、`kinds` 和回读能力。`id` 标识一个持久目标和协议版本，使用 1–100 个字母、数字、下划线、点或连字符。端口由可信服务注入。下面的 `archive` 由应用实现，进程关闭时调用 `runner.close()`。

```ts
import type { RunnerEventSink } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

async function start(nodeId: string, executor: boolean, archive: Pick<RunnerEventSink, 'publish' | 'read'>) {
  const eventSink: RunnerEventSink = {
    id: 'reports.v1',
    kinds: ['report.v1'],
    publish: (event, signal) => archive.publish(event, signal),
    read: archive.read?.bind(archive),
  }
  const started = await runner.init({ nodeId, executor, eventStorage: { mode: 'external' } }, { eventSink })
  if (!started.success || !executor)
    return started
  const registered = runner.register('report.v1', async (_, context) => {
    const sent = await context.emit({ type: 'progress', step: 1 })
    return { recorded: sent.success }
  })
  if (!registered.success)
    await runner.close()
  return registered
}
```

- **选择范围**　`kinds` 列出允许外置的自注册作业。也可在两端用 `runner.register(kind, handler, { events: 'external' })` 或 `{ events: 'internal' }` 覆盖列表。`runner.eventMode(kind)` 显示新提交的路由。`context.externalEvents` 对应当前执行，`context.emit(data, { internal: true })` 只写内部记录，不占外置源序号。`type` 仅用于展示，禁止据此授权。外置目标在受理时固定，执行端不兼容时失败原因是 `event-storage`。滚动切回默认时继续注入原端口、保留作业声明和回读能力，直到旧记录过期。
- **持久确认**　`publish(event, signal)` 接收 `RunnerDelivery`，含 `scope`、`kind`、`executionId`、`executionToken`、`generation`、`sequence`、`type`、`createdAt` 和 `data`。每次执行从 1 开始。宿主校验主体和代次，用执行实例与源序号做唯一键，在同一事务写入去重凭据及产品投影。核实相同内容已提交后返回 `committed`，暂不可用返回 `retry`，相同键内容不符返回 `conflict`。允许重复投递，产品序号独立。仅向端口发送已授权的数据，宿主承担保留、删除和访问控制。
- **读取**　`read(request, signal)` 限定相同主体、任务和执行实例，按 `after < sequence <= through` 连续返回 `{ items, minRetainedSequence }`，最多 `limit` 条。`through` 为已确认位置，全部过期时最小保留序号为该值加一。`eventsPage` 校验归属和缺号，游标过期时重建快照。仅存产品投影时省略 `read`，模式为 `projection`，`events/eventsPage` 明确报错，使用宿主游标。
- **恢复**　`emit` 在事务内复验租约、父任务和限额，提交一个待发槽后在锁外投递。每次最多等 5 秒，前台约 60 秒，每执行最多排队 32 次发布。重试间隔从 100 毫秒增至 5 秒。Worker 重启只补交已受理事件。冲突或连续 64 次失败后暂停，待发槽阻止清理。`runner.eventStatus(scope, id)` 返回 `HaiResult<RunnerEventStatus>`，含 `mode`、`state`、`executionToken`、`latestSequence`、`pending` 和 `blocked`。核实宿主接纳记录后调用 `runner.retryDelivery(scope, id, executionToken)` 恢复该槽，返回 `HaiResult<void>`。交付恢复不会重跑作业或改变终态。
- **成本**　检查 `runner.stats()` 的 `delivery.pending/bytes/blocked`，目标积压达到 `maxQueued` 时拒绝新外置作业。`eventBytes` 是累计预算，已确认的外置正文不占 Runner 事件行。评估时同时计入宿主存储和每条确认的等待时间。跨进程测试 `ai-acp-distributed.e2e.test.ts` 用同样的六条事件报告两端行数、JSON 字节数、用时和 30 秒离线后的恢复时间。

<a id="tasks"></a>
<a id="恢复任务读取事件和取消"></a>

### 提交任务、续读进度与取消

这一节讲三件事：怎么把工作交给 Runner 并保存回执，怎么在断线后接着读，以及怎么撤回。提交时除了业务输入，还要做两个决定（[任务形态](#task-kinds)和[去重键](#keys)）；先看这两节，再回来看接口。

把回执中的执行编号随业务记录保存。回执就是 `submit` 返回的 `RunnerExecution`：`id` 是执行编号，`status` 是当前状态，`output` 是成功后的结果，`failure` 是失败原因。客户端断开后，服务端可用业务幂等键找回原编号，再按同一主体读取状态和事件。

<a id="task-kinds"></a>

#### 普通任务、父任务、控制子任务、容器工具和宿主工具

`submit` 为每一次受理创建执行记录，`kind` 决定哪个处理器运行。除此之外，真正要判断的是两件事：这份工作**要不要回到某个正在运行的进程**，以及它**用哪份额度**。本工程已经有三处真实接入，可以直接对照。

| 形态 | 本工程的真实例子 | 谁提交、谁执行 | 为什么必须是这个形态 | 占用哪份额度 |
| --- | --- | --- | --- | --- |
| 普通任务 | 月报、导出 | 应用服务提交；任何登记了该 `kind` 的执行节点都能领取 | 工作不依赖某个进程，谁执行都一样 | `capacity`、`maxRunning` |
| 父任务 | `@h-ai/ai` 的 ACP 会话：一条 `hai.acp.worker.v1` 执行长期持有 agent 进程、会话连接和工具授权（[实现](../../../packages/ai/src/acp/ai-acp-platform.ts)） | ACP 平台在会话开始时提交；持有连接的执行节点执行 | 会话连接只存在于启动它的进程内存里 | 普通额度；长期会话把 `runTimeoutMs` 设到上限 86400000，整个会话一直占一个 `maxRunning` 名额 |
| 控制子任务 | 同一会话里用户发的下一条提示词、关闭请求：`hai.acp.control.v1`，`parentId` 指向会话执行 ID | API 节点提交；由父任务的节点和同一次进程启动执行 | 换个节点就没有这个会话，消息无处可送 | `maxControlRunning`，并按控制类单独计算 `maxRunningPerScope` |
| 容器工具任务 | agent 工作台的文档转换、OCR、网页与视频工具；`@h-ai/ai` 的 MCP 作业和 `@h-ai/tools-runner` 的容器工具 | 工具服务提交（`capacityClass: 'tool'`）；执行节点用固定镜像运行 | 批量文档转换不应挤掉报表等普通任务，工具还需要自己的预热容器 | `toolCapacity`、`toolMaxRunning`，以及服务级 `concurrency` |
| 宿主工具任务 | 直接运行的 Node.js 工具，包括等待下游容器结果的工具 | 工具服务用 `capacityClass: 'host-tool'` 提交 | 等待工具结果时，普通任务和容器仍可使用各自的额度 | `hostToolMaxRunning` 和单独计数的 `maxRunningPerScope` |

控制子任务的提交字段是受限的：只写 `scope`、`kind`、`input`、`parentId`，可以带 `idempotencyKey`、`locale`、`queueTimeoutMs`、`runTimeoutMs`；`nodeId`、`environmentId`、`resources`、`reuseKey`、`concurrency` 必须省略，`capacityClass` 省略或写 `default`。多写任何一项都会返回 `INVALID`。原因很直接：它固定跑在父任务的节点、同一次进程启动和父任务的额度里，再指定节点、容器、资源或并发组会互相矛盾。

三个容易踩的坑：

- **该回原进程的别当普通任务。** ACP 消息若按普通任务提交，会被任意节点领取，而那个节点的内存里没有会话连接，只能失败或重建会话。反过来，不需要进程亲和性的工作不要传 `parentId`：控制子任务被绑在父任务的节点和启动代次上，父任务结束或节点重启后，排队中的子任务会被取消，`failure` 为 `parent-ended`。
- **工具任务和普通任务要分额度。** 共用 `maxRunning` 时，一次批量文档转换就能占满并发，报表任务只能排队；分开后 `capacity` 和 `toolCapacity` 各自独立，满额互不影响。
- **`reuseKey` 用于复用已有执行。** 提交时按「主体 + `kind` + 键」找回已有执行，用来去重或复用结果；ACP 平台用它避免同一会话被重复启动。任务形态仍由 `parentId` 和 `capacityClass` 决定。

判断顺序：需要送回正在运行的进程 → 控制子任务；需要独立工具额度 → 按是否绑定容器选择容器工具或宿主工具；只是想复用同一次受理 → 普通提交加 `reuseKey`；其余都是普通任务。

容器是另外一项选择。需要隔离进程时传 `environmentId`，普通任务和工具任务都可以用容器。只想查进度或取消整条执行时，用 `get`、`events` 或 `cancel`，见下表。

`@h-ai/tools-runner` 在这之上包了一层业务服务：应用把工具目录和授权交给它，它负责提交、查询、取消并把回执投影成业务结果；绑定容器环境的工具会带 `environmentId` 和 `capacityClass: 'tool'`，直接在宿主执行的工具会带 `capacityClass: 'host-tool'`。[Tools Runner 使用手册](tools-runner.md)

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.submit(request)` | 持久接收工作 | `request: RunnerSubmit`。必填 `scope`、`kind`、`input`，其他字段见下表 | `Promise<HaiResult<RunnerExecution>>`。新任务为 `queued`，同键重试返回原任务状态。参数无效为 `INVALID`，同键不同内容或父任务不可用为 `CONFLICT`，排队或资源超额为 `CAPACITY`，环境未登记为 `NOT_FOUND` | `await runner.submit({ scope, kind: 'report.v1', input: { month: '2026-11' } })` |
| `runner.find(scope, kind, key)` | 用业务幂等键找回执行编号 | `scope: RunnerScope`、`kind: string` 和首次提交的 `idempotencyKey` | `Promise<HaiResult<RunnerExecution \| undefined>>`。空结果可能是记录尚未建立或已经清理 | `await runner.find(scope, 'report.v1', 'report-2026-11')` |
| `runner.get(scope, id)` | 查当前状态与输出 | 原任务主体及回执里的 64 位十六进制执行编号 | `Promise<HaiResult<RunnerExecution>>`。查不到属于当前主体的记录时返回 `NOT_FOUND` | `await runner.get(scope, id)` |
| `runner.getWithInput(scope, kind, id)` | 读取回执和提交输入 | 可信主体、任务类型和执行 ID | `Promise<HaiResult<{ execution: RunnerExecution, input: RunnerJson, executionToken: string }>>` | `await runner.getWithInput(scope, kind, id)` |
| `runner.listInputs(scope, kind, page)` | 分页枚举输入 | `page: { limit: number, cursor?: string }`，每页 1–32 条 | `Promise<HaiResult<{ items: RunnerStoredInput[], nextCursor?: string }>>` | `await runner.listInputs(scope, kind, { limit: 16 })` |
| `runner.purge(scope, kind, target)` | 删除手动保留的已结算任务 | `target: { id: string, executionToken: string }` | `Promise<HaiResult<{ removed: boolean }>>` | `await runner.purge(scope, kind, { id, executionToken })` |
| `runner.eventStatus(scope, id)` | 不读取正文，查询已受理任务的事件交付状态 | `scope: RunnerScope` 取自服务端授权主体。`id: string` 是执行 ID | `Promise<HaiResult<RunnerEventStatus>>`。成功时返回执行状态、执行代次、保存方式、连续确认序号及是否待发或阻塞 | `await runner.eventStatus(scope, id)` |
| `runner.retryDelivery(scope, id, executionToken)` | 宿主核验接纳记录后恢复阻塞的事件交付 | 使用同一主体和执行 ID。`executionToken: string` 取自核验过的 `eventStatus` 成功结果 | `Promise<HaiResult<void>>`。成功时仅重新开放待发记录。没有匹配的阻塞记录时返回 `CONFLICT` | `await runner.retryDelivery(scope, id, executionToken)` |
| `runner.eventsPage(scope, id, after?, limit?, executionToken?)` | 判断断线后能否续读 | 保存 executionToken 和最后序号。cursorExpired 时清空旧进度，从 0 重读。 | `Promise<HaiResult<RunnerEventPage>>` / `items, state, minRetainedSequence, latestSequence, cursorExpired, executionToken` | `await runner.eventsPage(scope, id, 1, 20)` |
| `runner.events(scope, id, after?, limit?)` | 续读任务的持久事件 | 主体和执行编号。`after` 是默认 0 的非负安全整数，只读其后的事件。`limit` 默认为 100，范围 1–100 | `Promise<HaiResult<RunnerEvent[]>>`。成功的空页表示目前没有更多事件 | `await runner.events(scope, id, 1, 20)` |
| `runner.cancel(scope, id, executionToken?)` | 持久记录取消请求 | 原主体和执行编号。可选参数 `executionToken` 来自授权时的读取，代次不符返回 `CONFLICT`。省略时取消该编号当前的执行 | `Promise<HaiResult<RunnerExecution>>`。排队中的直接变为 `cancelled`，运行中的通常先返回 `cancelling`；已结束的任务保持原状态，调用仍成功。取消父任务时，它的控制子任务也会停：排队中的变为 `cancelled`，运行中的转为 `cancelling`，原因记为 `parent-ended` | `await runner.cancel(scope, id)` |
| `context.emit(data, options?)` | 在处理器中写入进度事件 | `data: RunnerJson`。单条最多 512 KiB (`maxEventBytes`)，且受事件条数和单任务累计 16 MiB 持久载荷限制 | `Promise<HaiResult<void>>`。成功后可用 `events` 按序号读取；单条超限返回 `EVENT_LIMIT`，失租或超期返回 `LEASE_LOST`，事件条数或累计载荷超限返回 `EVENT_LIMIT` | `await context.emit({ phase: 'reading' })` |

##### 提交字段

| 字段 | 必填、默认值及作用 |
| --- | --- |
| `scope` | 必填 `{ tenantId, userId }`。两个 ID 均为 1–200 字符，由服务端从可信身份取得，每次查询和取消都要复核权限 |
| `kind` | 必填，1–100 字符，可使用英数字、下划线、点和连字符。执行节点按该字符串匹配处理器 |
| `input` | 必填 JSON。无业务输入时传 `null`。整份提交参数最多 512 KiB，成功的业务输出也最多 512 KiB |
| `idempotencyKey` | 可选，1–200 字符。同主体、同类型、同键重复提交同一请求时返回同一个执行编号；内容不同返回 `CONFLICT`。详见[两个键的区别](#keys) |
| `retentionMode` | 可选，默认 `auto`。选 `manual` 时由应用调用 [`purge`](#stored-inputs) 清理 |
| `reuseKey` | 可选，1–200 字符。按“本主体 + `kind` + 键”复用已有执行，用于同一个业务对象或槽位；内容与已有执行不同返回 `CONFLICT`。详见[两个键的区别](#keys) |
| `locale` | 可选语言标签，1–64 字符，首段为英文字母，后续段用连字符分隔，可含英数字。处理器通过 `context.locale` 读取。重试沿用首次记录的语言 |
| `environmentId` | 可选容器环境 ID。省略时只运行宿主处理器。指定时须在 API 和执行节点登记相同的环境 |
| `resources` | 可选，覆盖 `cpu`、`memoryMiB`、`pids`、`scratchMiB` 中的指定项。有容器环境时以该环境为基准，覆盖不能超过环境上限，PID 至少为 2。宿主任务的资源用于调度核算，传此项时未填项使用 1 CPU、64 MiB 内存、16 PID 和 16 MiB 临时空间 |
| `nodeId` | 可选，要求指定节点领取。省略时任何匹配条件的节点都可领取 |
| `parentId` | 可选。用同主体下**运行中**的执行编号提交控制子任务，固定由父任务的节点和启动代次执行。此时只能写 `scope`、`kind`、`input`、`parentId`，可带 `idempotencyKey`、`retentionMode`、`locale` 和两个超时；`nodeId`、`environmentId`、`resources`、`reuseKey`、`concurrency` 必须省略，`capacityClass` 省略或写 `default`，否则返回 `INVALID` |
| `capacityClass` | 可选，默认为 `default`。可信服务可用 `tool` 使用容器工具额度，或用 `host-tool` 使用宿主工具额度。宿主工具省略 `environmentId`、`resources` 和 `parentId` |
| `concurrency` | 可选 `{ key, limit }`。同任务类型和键共享跨节点并发限额，`limit` 为 1–1000 整数，运行中有不同上限时取更小者 |
| `warmPool` | 可选，只接受 `true`。须使用 `tool`、省略 `resources`，并在本实例用 `registerWarmPool` 登记过 `kind` 与并发键相同的池；`environmentId`、`concurrency.key` 和 `concurrency.limit` 都要与池一致。已登记这个池后，同一 `kind` 和并发键的提交必须带 `warmPool: true`，否则返回 `INVALID` |
| `queueTimeoutMs`、`runTimeoutMs` | 可选，分别从持久入队和领取开始计算。单位毫秒，范围 1–86400000，各默认 300000 |

<a id="stored-inputs"></a>

`RunnerExecution.revision` / `RunnerEventStatus.revision` — 每次执行的公开标识，同键重建时改变。内部执行令牌始终留在服务端。

#### 服务端读取原始输入与手动清理

如果报表续跑依赖原任务的文件清单，提交时选 `retentionMode: 'manual'`。这是单次提交选项。省略时按 `auto` 处理。重发或复用已有执行时须沿用原模式，否则返回 `CONFLICT`，也不会补记别名。手动保留只停用到期删除，排队和运行超时、取消、续租、资源释放与失联核验仍然生效。服务端需安排回收并监控积压。

`getWithInput` 在一次查询中返回同一代的回执、提交给 Runner 的 JSON 输入和 `executionToken`。普通轮询继续用 `get`。主体或类型不匹配和记录不存在都返回 `NOT_FOUND`。服务端须从可信身份构造 `scope`，按业务 Schema 校验输入并复核项目权限。不要将输入、游标或代次放入公开 HTTP 回执。代次用于识别同一 ID 的不同执行，不能代替授权。

`listInputs` 按创建时间和 ID 升序返回该主体、该类型下所有仍在库的执行，包括取消中和未核验的 `unknown`。每项含 `id`、`kind`、`input`、`executionToken`、`status`、`createdAt`、`updatedAt`、可选的 `reconciledAt` 和 `retentionMode`。不加载结果和事件。将 `nextCursor` 原样传给下一页，缺省表示结束。跨主体或类型使用游标会返回 `INVALID`。

分页期间可并发提交和删除。首次扫描只能筛选候选。删除共享资源前，业务端应阻止新引用，等待在途提交确认，再从第一页重新查全。任一页失败或业务输入无法验证时暂停删除。Runner 独立管理数据库事务，无法用宿主的外层事务把提交和文件回收绑定在一起。

下面的服务端函数复查已经过业务核验的清理待办。把待办中保存的代次传给 `purge`，同号重建后继续使用原代次。

```ts
import type { RunnerScope, RunnerStoredInput } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

const kind = 'reports.v1'

export async function inspectReports(scope: RunnerScope, cursor?: string) {
  const page = await runner.listInputs(scope, kind, { limit: 16, cursor })
  if (!page.success)
    return page
  const first = page.data.items[0]
  if (!first)
    return page
  const current = await runner.getWithInput(scope, kind, first.id)
  if (!current.success)
    return current
  return { page: page.data, sameExecution: current.data.executionToken === first.executionToken }
}

export async function removeApprovedReport(scope: RunnerScope, target: Pick<RunnerStoredInput, 'id' | 'executionToken'>) {
  const result = await runner.purge(scope, kind, target)
  if (!result.success)
    return result
  return result.data
}
```

`purge` 无需等待保留期。仅允许无子记录的 `manual` 执行，状态须是 `succeeded`、`failed`、`cancelled` 或已核验的 `unknown`。不存在或主体、类型不符时返回 `removed: false`。代次、模式、状态或子记录检查不通过时返回 `CONFLICT`。任务、事件与幂等别名在同一事务内删除。外部文件由业务端单独回收，删除前核对原代次及所有共享引用。

<a id="keys"></a>

#### `idempotencyKey` 与 `reuseKey` 的区别

两个键都能让重复提交不新建执行，但回答的问题不同：`idempotencyKey` 认“这一次请求”，`reuseKey` 认“这个业务对象或槽位”。

| | `idempotencyKey` | `reuseKey` |
| --- | --- | --- |
| 谁生成 | 调用方，通常用业务记录 ID 或业务单号 | 可信服务，通常由对象 ID 或启动快照算出 |
| 是否决定执行 ID | 是。同主体、同 `kind`、同键永远得到同一个执行 ID | 否。执行 ID 仍由 `idempotencyKey` 或随机值决定 |
| 重复提交时 | 返回该键对应的执行；内容不同返回 `CONFLICT` | 按“主体 + `kind` + 键”找到当前占用这个槽位的执行并返回，即使本次换了 `idempotencyKey` |
| 换一个新幂等键重试 | 会新建一条执行 | 仍返回原执行，并把新键记成别名，之后两个键都能找到它 |
| 什么时候失效 | 记录到期清理或手动删除之后 | 执行结束、取消或核验时立即清空；未核验的 `unknown` 继续占用 |
| 本工程用例 | `@h-ai/tools-runner` 用业务键保证同一次工具调用不重复执行；ACP 的 task 模式用会话 ID | ACP 的长期会话用启动快照哈希，重开同一会话时复用现有 worker，不再起容器 |

同一份报表的两次重试：

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 两个请求带同一个 idempotencyKey，只有第一次创建执行，第二次返回同一个回执。
const first = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
const retry = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
// first.data.id 与 retry.data.id 相同。
```

ACP 会话的重复启动：

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 示例用固定值代替：launchHash 由可信服务按启动参数（agent、模型、工具、环境）算出，payload 是会话启动参数。
const launchHash = 'launch-2026-11'
const payload = { request: {}, snapshot: 'launch-snapshot' }
// 参数一致且会话仍然存活时，返回已有 worker 的执行，不会起第二个容器。
const launch = await runner.submit({ scope, kind: 'hai.acp.worker.v1', reuseKey: launchHash, input: payload })
// 需要同时记录本次请求时再加上 idempotencyKey：返回原执行，并把新键记成别名。
```

判断方法：防“同一件事被提交两次”用 `idempotencyKey`；要让“同一个对象只保留一个活动执行”用 `reuseKey`。两者可以同时给。

#### 场景：请求重连后续读同一份月报

假设调用方保存了月报请求的幂等键，上次连接断开前还没有读到事件。提交过示例月报后，在连接同一数据库的已初始化 API 节点上运行下面的代码。实际服务从已认证身份取得 `scope`，把最后收到的事件序号保存在调用方；示例使用固定测试身份。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function resumeReport(scope: RunnerScope, after = 0) {
  // 按首次提交的 scope、kind 和幂等键找回 ID。data 为空表示当前没有可恢复的记录。
  const found = await runner.find(scope, 'report.v1', 'report-2026-11')
  if (!found.success)
    throw new Error(found.error.message)
  if (!found.data)
    return undefined

  // 只读 after 之后的事件，每页最多 20 条。空页时沿用原游标。
  const latest = await runner.events(scope, found.data.id, after, 20)
  if (!latest.success)
    throw new Error(latest.error.message)
  return {
    id: found.data.id,
    status: found.data.status,
    output: found.data.output,
    events: latest.data.map(({ sequence, data }) => ({ sequence, data })),
    after: latest.data.at(-1)?.sequence ?? after,
  }
}

const scope = { tenantId: 'demo', userId: 'alice' }
// 首次读取传 0。若示例月报已完成，本页含 reading 事件和月报输出。
const firstPage = await resumeReport(scope, 0)
if (firstPage) {
  process.stdout.write(JSON.stringify(firstPage) + '\n')
  // 重连时传上一页的 after。示例只发送了一条事件，因此第二页为空。
  const nextPage = await resumeReport(scope, firstPage.after)
  process.stdout.write(JSON.stringify(nextPage) + '\n')
}
```

例子中 `firstPage.after` 为 `1`，`events` 包含 `{"sequence":1,"data":{"phase":"reading"}}`。第二次查询返回 `events: []`，游标仍是 `1`。找不到记录时，可先核对是否用了原身份、类型和键，再检查记录是否已过保留期。已清理的键可重新受理，更长的业务去重周期由应用保存。

如果报表请求必须先保存业务记录，先提交业务事务，再以该记录的稳定 ID 作为 `idempotencyKey` 调用 Runner。投递中断时，应用可以扫描已保存但未关联执行编号的记录，用同一键补投。发布报表时仍由业务系统校验归属和重复写入。

#### 场景：撤回尚未处理的报表预览

在已初始化的 API 节点上运行下面的代码。示例的执行节点只登记了 `report.v1`，因此没有节点会领取 `report.preview.v1`。生产中可用相同的取消接口撤回正在排队或运行的任务。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function cancelPreview(scope: RunnerScope) {
  // 保存一个当前没有处理器领取的预览任务。失败时没有用于取消的回执。
  const preview = await runner.submit({
    scope,
    kind: 'report.preview.v1',
    input: { month: '2026-11' },
  })
  if (!preview.success)
    return preview
  // 用原主体及回执编号取消。此示例预期得到 cancelled。
  const requested = await runner.cancel(scope, preview.data.id)
  if (!requested.success)
    return requested
  // 读取数据库当前状态。若实际已开始执行，继续查询至终态。
  return await runner.get(scope, preview.data.id)
}

const scope = { tenantId: 'demo', userId: 'alice' }
const result = await cancelPreview(scope)
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify({ id: result.data.id, status: result.data.status }) + '\n')
```

下图描述同一任务在共享数据库中的状态。`queued` 只确认已受理。`cancelling` 表示执行者还在处理停止请求。任务可能因失租或清理无法确认进入 `unknown`，此时外部结果和占用都需要核对。

![Runner 任务从持久排队到领取、停止和人工核验的状态流程](../images/function-runner-states.svg)

报表预览沿 `queued → cancelled` 结束。对正在运行的任务，收到 `cancelling` 后再次调用查询接口，直到获得 `cancelled`、其他终态或 `unknown`。字段、终态含义及保留期见[执行记录](../data/runner.md#table-hai-runner-executions)。

<a id="场景把控制请求交给父任务的执行节点"></a>
<a id="把控制请求交给父任务的执行节点"></a>
<a id="parent-control"></a>

#### 场景：给正在运行的会话发送下一条消息

本工程最典型的父任务和控制子任务就是 `@h-ai/ai` 的 ACP 会话（[实现](../../../packages/ai/src/acp/ai-acp-platform.ts)）：

1. 用户开始会话时，ACP 平台提交一条 `hai.acp.worker.v1`。处理器用 `context.start` 在容器里启动 agent 进程，把连接按 `context.id` 存进本进程的 `Map`，再发一条 `{ type: 'ready' }` 事件。这条执行在会话期间一直是 `running`，后面作为父任务。
2. 用户在同一个会话里发下一条提示词时，接请求的 API 进程可能已经换了，但会话连接还在第 1 步的进程里。ACP 平台用 `parentId: 会话执行 ID` 提交 `hai.acp.control.v1`，控制处理器用 `workers.get(context.parentId)` 取回连接，把提示词送进去。
3. 每条消息都有自己的执行 ID、事件和超时，查询和取消都用这个新 ID；只有要结束整个会话时，才取消父任务。节点重启后 `generation` 变化，旧连接不存在，提交消息会得到 `CONFLICT`，应用需要新建会话。

| 谁做 | 具体操作 |
| --- | --- |
| 原执行进程 | 父任务启动 agent 进程，用 `context.id` 在进程内登记连接，`finally` 里移除；该连接的消息都由同一节点、同一启动代次处理 |
| API 进程 | 从业务会话记录取得父任务执行 ID 和授权主体，提交带 `parentId` 的控制子任务，保存新回执 ID |
| 应用 | 保存会话 ID、父任务 ID 和新消息回执；断线后用新回执 ID 续读消息，不要拿父任务 ID 查单条消息 |

`connections` 是**本进程内的登记表**，不是数据库，也不是跨节点共享的缓存。父任务处理器在会话建立后执行 `connections.set(context.id, connection)`（键是父任务执行编号），控制处理器再用 `context.parentId`（同一个编号）把它取出来；父任务结束时在 `finally` 删除。

这段代码能成立的前提是：**控制子任务只会由父任务所在的那个进程领取**。提交时 Runner 把父任务的 `nodeId` 和启动代次写进 `pinned_node`、`pinned_generation`，其他节点以及重启后的新代次都不满足领取条件，所以 `connections.get(...)` 是一次进程内查找，不是跨节点调用。取不到就说明父任务已经结束或进程重启过，直接失败，绝不会把消息发给别的进程。

下面是等价的简化写法，种类名沿用 ACP 平台的实现，应用自己接入时换成自己的 `kind`。执行进程在 `runner.init` 后调用 `registerSessionMessages(connections)`。`connection.send` 由应用的会话协议实现。

```ts
import { runner } from '@h-ai/runner'

type SessionConnection = { send: (message: string, signal: AbortSignal) => Promise<string> }

// 与 @h-ai/ai 的 ACP 平台等价：控制子任务只在父任务所在的执行进程里运行。
const controlKind = 'hai.acp.control.v1'

// connections 由应用创建：父任务处理器写入 context.id → 连接，结束时删除。这里只读。
function registerSessionMessages(connections: ReadonlyMap<string, SessionConnection>) {
  const registered = runner.register(controlKind, async (input, context) => {
    if (typeof input !== 'string' || !context.parentId)
      throw new Error('Expected a message and a parent execution')

    // parentId 由 Runner 从父任务继承，等于父任务执行编号。
    // 只有父任务所在节点、同一次进程启动能领取这个子任务，所以这里直接在本进程内取连接。
    const connection = connections.get(context.parentId)
    if (!connection)
      throw new Error('Session connection is closed')

    // 把这条消息交给会话协议；取消、超时或失租时 context.signal 触发。
    // 返回的 reply 成为这条消息的输出。
    const reply = await connection.send(input, context.signal)
    return { reply }
  })
  if (!registered.success)
    throw new Error(registered.error.message)
  return registered.data
}
```

##### 多个节点时会发生什么

| 情况 | 谁会领取这个控制子任务 | 结果 |
| --- | --- | --- |
| API 节点提交，父任务所在执行节点正常 | 只有那个执行节点（`pinned_node` 和 `pinned_generation` 都匹配） | 进程内取到连接，消息送达，回复成为 `output` |
| 其他执行节点也在轮询 | 领取不到，领取查询直接过滤掉 | 留在队列，不会被别的进程执行 |
| API 节点（`executor: false`） | 不领取 | 只负责提交和后续查询 |
| 同一个 `nodeId` 重启后 | 新进程的代次与 `pinned_generation` 不同 | 领取不到，排队到 `queueTimeoutMs`（默认 300000 毫秒）后 `failed`，`failure` 为 `queue-timeout` |
| 父任务已经结束 | 提交阶段就拒绝 | `CONFLICT` |
| 父任务结束时子任务还在排队或运行 | 父任务结算或取消时一并处理 | 排队中的变 `cancelled`；运行中的先 `cancelling` 再 `cancelled`，`failure` 为 `parent-ended` |
| 父任务所在节点失联 | 没有节点满足 pinning | 父任务过期后转为 `unknown`；排队中的子任务超时后 `failed`（`queue-timeout`），运行中的子任务随失租进入 `unknown` |

具体由三处保证：提交控制子任务时，Runner 从父任务复制 `owner_node` 和 `owner_generation` 写进子任务的 `pinned_node`、`pinned_generation`；领取查询对已 pin 的子任务要求 `pinned_node = 本节点 AND pinned_generation = 本次启动`，所以 workerB 根本选不到这一行；领取还要求父任务仍在 `running` 且租约有效，父任务结束后子任务不会在任何节点执行。pin 的是“提交时父任务的归属”，不是“提交请求落在哪台机器”——请求落在 workerB 上也照样送到 workerA。`owner_generation` 是 `runner.init` 每次启动生成的随机值，所以同一 `nodeId` 重启后的新进程也冒充不了旧进程。

连接不能放进数据库：它是进程里的对象，写不进共享表。`parentId` 加 pinning 保证消息只会送到正确的进程，送不到就失败，而不是送错。

API 进程调用下面的提交函数。它使用业务会话记录中的父任务 ID，而后续查询使用这次提交返回的新 ID。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function submitSessionMessage(scope: RunnerScope, parentId: string, message: string) {
  // 把消息交给正在运行的原进程。父任务已经结束、或已换了启动代次时返回 CONFLICT。
  const submitted = await runner.submit({ scope, parentId, kind: 'hai.acp.control.v1', input: message })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // 回执中的 ID 属于这一条消息。父任务 ID 继续标识原会话。
  return submitted.data.id
}
```

例如发送 `next`，如果会话回复 `ready`，用新回执的 ID 调用 `runner.get` 会在子任务成功后得到 `output: { reply: 'ready' }`。只需要显示数据库里的进度时直接调用 `events`；需要停止整个父任务时直接取消父任务 ID。ACP 平台的关闭、切换模式等命令也走这条通道，只是 `input` 里的 `op` 不同。

<a id="containers"></a>

### 在隔离容器中运行任务

**什么时候用**：处理不可信输入、需要固定镜像和系统依赖（浏览器、Python、Office 转换）、或要把进程资源真正隔离开时。**什么时候不用**：纯 Node 处理器能完成的工作——宿主任务不需要容器，调度和事件功能完全一样。

提交端在 `runner.submit` 中通过 `environmentId` 选择配置好的环境。执行端的处理器用 `context.start({ command, args })` 启动命令，得到一个可以读写的 `child` 句柄。命令由可信处理器选择。容器默认离线，根文件系统只读，以 UID/GID 1000 运行。[容器配置示例](../configuration/runner.md#container-example)

| 想取得什么 | 在执行端调用什么 | 提交端怎么看结果 |
| --- | --- | --- |
| 命令打印的一段文字 | 读 `child.stdout`，检查退出码，然后返回 JSON | 用 `runner.get` 读 `output` |
| 程序生成的一份文件 | 让程序写到 `/output`，退出前用 `child.artifact` 取文件 | 可以返回短文本，或把大文件存到授权存储并返回引用 |
| 脚本修改的多个文件 | 用 `workspace` 初始化，再在程序退出前用 `child.snapshot` 抓取工作区 | 只读到处理器最终返回的内容或引用 |

`child.wait()` 告诉你程序怎样退出。`child.close()` 停止容器并清理暂存，所以示例在 `finally` 调用它。标准流和文件由处理器显式读取。需要断线后续读的进度点，再用 `context.emit` 保存。[流式数据如何保存](../data/runner.md#ai-sse)

本工程在生产路径上运行两类容器，正好用上这些接口：

- **ACP 会话 worker**：`context.start` 启动 agent 镜像（用 `pnpm --filter @h-ai/ai agent:build` 构建）。带 Git 项目时用 `workspace` 和 `workspaceExecutables` 把文件树拷进 `/workspace` 并恢复脚本执行权限；一轮结束时用 `child.snapshot` 抓回工作区，和原始快照比对后发布补丁。
- **MCP 文档工具**：用 `/usr/bin/python3` 跑固定命令，`inputs` 放待处理文件，`child.artifact` 读回 `result.pdf` 之类的产物。

下面三个例子用最短命令演示同一套调用；把命令换成上面的镜像和参数，就是生产用法。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.environment(id)` | 启动前检查本实例登记了哪个容器环境（可选，供宿主自检） | `id` 是配置中的环境 ID | `HaiResult<RunnerEnvironment>`。未登记时返回 `NOT_FOUND` | `runner.environment('alpine-offline')` |
| `context.start(launch)` | 启动已分配环境的单个进程 | `launch: RunnerLaunch`，每个任务最多启动一次。字段见下表 | `Promise<HaiResult<RunnerProcess>>`。未分配环境、参数错误、失租或引擎启动失败时返回失败 | `await context.start({ command: '/bin/sh', args: ['-c', 'printf ready'] })` |
| `child.stdin`、`child.stdout`、`child.stderr` | 读写容器标准流 | 返回的句柄提供 Node.js 流 | `Writable`、`Readable` 和 `Readable` | `child.stdin.end()`、`child.stderr.resume()` |
| `child.wait()` | 等待附着的进程退出 | 无参数 | `Promise<{ code, signal }>`。检查退出码，`0` 表示正常退出 | `const exit = await child.wait()` |
| `child.artifact(name, maxBytes)` | 读取运行中容器里的一份产物 | `name` 为 `/output` 中的平铺文件名，`maxBytes` 为 1 字节到 50 MiB 的整数 | `Promise<HaiResult<string>>`。成功返回 Base64。容器退出、文件非普通文件或超限时失败 | `await child.artifact('report.txt', 64)` |
| `child.snapshot(maxBytes)` | 捕获运行中容器的可写工作区 | `maxBytes` 为大于 0 且在工作区预算内的整数。启动时须提供 `workspace`，镜像须有 Node.js | `Promise<HaiResult<Record<string, string>>>`。成功返回相对路径到 Base64 内容的映射 | `await child.snapshot(1024 * 1024)` |
| `child.close()` | 移除容器并清理本地暂存 | 无参数 | `Promise<HaiResult<void>>`。释放未确认时返回 `CLEANUP_UNCONFIRMED`，可以重试 | `await child.close()` |

##### 三个读取接口怎么选

容器里的数据有三个出口，别混用：

| 想读什么 | 用哪个 | 前提和边界 |
| --- | --- | --- |
| 命令打印的文字、日志 | `child.stdout`、`child.stderr` | 流式读，命令运行中就能读 |
| `/output` 里的一份普通文件 | `child.artifact(name, maxBytes)` | 启动时提供 `inputs`（空对象即可）才会分配 `/output`；必须在 `child.close()` 之前读，单文件上限 50 MiB |
| `/workspace` 里的多个文件 | `child.snapshot(maxBytes)` | 启动时用 `workspace` 初始化工作区，镜像要有 Node.js；返回相对路径 → Base64 的映射，最多 512 个文件，单次上限为工作区预算（50 MiB 与临时空间的较小值）；跳过 `.git`、符号链接和特殊文件 |
| 给前端的进度 | `context.emit(data, options?)` | 写入持久事件，客户端断线后可按序号续读 |

`child.snapshot` 适合“程序改了一堆文件，我要把结果整体取回来”的场景：例如 agent 在一个项目副本里改完代码，抓取整个工作区再和原始快照比对，生成补丁。单个产物用 `artifact` 更直接；只要日志就用标准流。快照必须在容器还在运行时调用，容器关闭后就取不到了；预热池启动的容器不接受 `workspace`，因此不能用于快照。

<a id="启动和预热字段"></a>

##### 容器启动字段

| 字段 | 必填、默认值及作用 |
| --- | --- |
| `command`、`args` | `command` 必填，不能为空或以连字符起始。`args` 默认空数组，最多 128 项。不需要 shell 时直接传命令和参数 |
| `cwd` | 默认为 `/workspace`。可设置为其规范子目录 |
| `env`、`files` | 默认为空对象。`env` 最多 128 个条目并只传给容器进程。`files` 最多 32 个平铺文本文件，启动时复制到 `/state` |
| `inputs` | 可选，最多 8 个平铺 Base64 文件，在 `/input` 中只读。指定空对象也会分配 `/input` 和 `/output`。输入总字节不能超过 50 MiB 与 `scratchMiB` 换算字节数的较小值。带输入的启动和预热需要至少 4 MiB 临时空间 |
| `workspace`、`workspaceExecutables` | 可选冷启动设置。普通文件按相对 POSIX 路径和 Base64 内容初始化私有工作区，最多 512 个文件和 50 MiB，且受工作区配额限制。可执行路径须唯一且存在于该映射。快照返回文件内容 |

##### 场景准备

先按[容器配置示例](../configuration/runner.md#container-example)设置容器引擎和 `environments`，再用该配置初始化 Runner。那个示例一次登记了三个环境：`alpine-offline` 用于固定命令示例，`python-offline` 用于读取产物和预热池（镜像要有 `/usr/bin/python3`），`node-offline` 用于工作区快照（镜像要有 `node`）。将下面的处理器登记代码放在执行节点的 `runner.init` 成功之后。用同一进程测试时可以紧接着提交任务。分开部署时，提交代码放在 API 节点，两个节点配置相同的环境定义。

真实文件由宿主授权，处理器按 `context.scope` 复核，再把产物存到宿主选定的存储。

<a id="container-command-example"></a>

#### 场景：运行固定命令并读取标准输出

执行端先确认本节点配置了 `alpine-offline`，再登记处理器。`runner.environment(id)` 只是**启动前的前置检查**：读取本节点的配置并返回环境定义（没登记则返回 `NOT_FOUND`），它不参与任务执行——真正用哪个环境由提交时的 `environmentId` 决定，`context.start` 直接按任务分配的环境启动。不执行这项检查也能注册处理器，但环境没配好时，任务会因为领取条件不匹配一直排队到超时；检查能把配置错误提前到启动阶段暴露。

一个节点可以登记多个环境（`environments` 是数组，最多 1000 项），启动时可以把要用到的都检查一遍：

```ts
for (const id of ['alpine-offline', 'python-offline', 'node-offline']) {
  const environment = runner.environment(id)
  if (!environment.success)
    throw new Error(`Missing runner environment: ${id}`)
}
```

下面只检查这个场景用到的 `alpine-offline`，然后登记处理器。它把命令的标准输出整理成 `{ text }`，提交端用回执读这段 JSON。

```ts
import { runner } from '@h-ai/runner'

function registerContainerReport() {
  // 可选的启动检查：本节点没有登记该环境时立即失败。
  // 任务实际使用的环境由提交时的 environmentId 决定，这个变量不传给 context.start。
  const environment = runner.environment('alpine-offline')
  if (!environment.success)
    return environment

  // 注册固定命令的处理器。成功返回注销函数。
  return runner.register('report.banner.v1', async (_input, context) => {
    // 在此任务分配的镜像里输出一行文字。启动失败时没有标准流可读。
    const launched = await context.start({ command: '/bin/sh', args: ['-c', 'printf report-ready'] })
    if (!launched.success)
      throw new Error(launched.error.message)
    const child = launched.data
    child.stdin.end()
    child.stderr.resume()
    try {
      let text = ''
      for await (const chunk of child.stdout)
        text += String(chunk)
      // 结合标准输出和退出码判断命令是否完成。
      const exit = await child.wait()
      if (exit.code !== 0)
        throw new Error('Report command failed')
      return { text }
    }
    finally {
      // 核验容器及暂存清理。无法确认时保留错误，Runner 会再次检查。
      const stopped = await child.close()
      if (!stopped.success)
        throw new Error(stopped.error.message)
    }
  })
}

const registered = registerContainerReport()
if (!registered.success)
  throw new Error(registered.error.message)
```

在已初始化的提交端提交任务。这里使用最小示例的主体；在同一进程测试时，若前面已声明 `scope`，直接沿用它。

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 选择已登记的环境和任务类型；拿到 ID 后可用 status 示例查询执行结果。
const submitted = await runner.submit({
  scope,
  kind: 'report.banner.v1',
  environmentId: 'alpine-offline',
  input: null,
})
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

用回执 ID 和原主体查询。成功输出为 `{"text":"report-ready"}`。没有符合任务类型、环境配置或资源要求的节点时，任务会保持排队。符合配置的节点领取后，若本地镜像缺失，处理器会在 `context.start` 处遇到启动失败。

<a id="artifact-example"></a>

#### 场景：从容器取回一份报表产物

提交端选 `python-offline`。执行端把源文件放入 `/input`，让命令生成 `/output/report.txt`。命令输出 `ready` 后停在 `read`，处理器趁容器还在运行时读文件，再关掉输入流让命令退出。下面的代码登记在执行端。

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// 为演示登记固定的文件复制任务。实际服务应在这里按主体解析授权文件。
const copy = runner.register('report.copy.v1', async (_input, context) => {
  // 将脱敏样例作为只读输入，复制后发出就绪信号，再等待输入流关闭。
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', 'cat /input/source.txt > /output/report.txt\nprintf ready\nread -r done || true'],
    inputs: { 'source.txt': Buffer.from('example report').toString('base64') },
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // 等待就绪或提前退出。命令若还没生成文件就退出，立即报告退出状态。
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Copy exited before ready: ${code ?? signal}`) }),
    ])
    // 在进程退出前读取已生成的文件，最多 64 字节。
    const file = await child.artifact('report.txt', 64)
    if (!file.success)
      throw new Error(file.error.message)
    child.stdin.end()
    // 等待命令结束。非零退出码作为处理器失败报告。
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Copy failed')
    return { text: Buffer.from(file.data, 'base64').toString('utf8') }
  }
  finally {
    // 停止容器并删除暂存，清理失败时保留核验证据。
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!copy.success)
  throw new Error(copy.error.message)
```

沿用上一个场景的提交代码，把 `kind` 改为 `report.copy.v1`、`environmentId` 改为 `python-offline`，并保留 `input: null`。拿到回执后按编号查询。成功输出 `{"text":"example report"}`。生产中通常只返回已获授权的产物引用。

<a id="snapshot-example"></a>

#### 场景：运行项目脚本并检查工作区

提交端选 `node-offline`。执行端把脚本放进私有 `/workspace` 并运行。脚本结束后，容器内的 shell 仍在 `read` 等待，处理器此时才能抓取工作区快照。先在执行端登记下面的处理器。

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// 登记冷容器检查。由宿主选择要执行的脚本，注册失败则不上线该任务类型。
const registered = runner.register('report.inspect.v1', async (_input, context) => {
  // 用工作区种子启动脚本，生成 report.txt 后保持进程存活供快照。
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', './scripts/check.sh\nread -r done || true'],
    workspace: {
      'scripts/check.sh': Buffer.from('#!/bin/sh\nprintf checked > report.txt\nprintf ready\n').toString('base64'),
    },
    workspaceExecutables: ['scripts/check.sh'],
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // 等待脚本就绪，同时处理未输出就绪信号便退出的情况。
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Workspace check exited before ready: ${code ?? signal}`) }),
    ])
    // 从正运行的 Node 镜像抓取限额内的相对文件路径和 Base64 内容。
    const files = await child.snapshot(1024 * 1024)
    if (!files.success)
      throw new Error(files.error.message)
    const report = files.data['report.txt']
    if (!report)
      throw new Error('Missing report.txt')
    child.stdin.end()
    // 核对容器正常退出后再返回从快照读取的文本。
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Workspace check failed')
    return { text: Buffer.from(report, 'base64').toString('utf8') }
  }
  finally {
    // 清理本次运行使用的容器和暂存目录。
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!registered.success)
  throw new Error(registered.error.message)
```

沿用[固定命令场景](#container-command-example)的提交代码，把 `kind` 改为 `report.inspect.v1`、`environmentId` 改为 `node-offline`，并保留 `input: null`。按回执编号查询。成功输出 `{"text":"checked"}`。工作区文件随容器移除，快照中只保留调用方已读取的文件内容。

<a id="warm-pool"></a>

### 给频繁运行的工具预先启动容器

**什么时候用**：同一个容器工具调用频繁（例如 agent 工作台的文档转换），冷启动时间明显时。**什么时候不用**：一天只跑几次的工具——冷启动占比不高，直接提交更简单，`registerWarmPool` 还会长期占用一个工具名额。

报表复制这类工具调用频繁时，冷启动的时间会落在每一次调用上。预热池提前启动空容器；匹配的任务到来后，执行节点才写入这一次的输入并把容器交给处理器，每个预热容器只分给一个任务，随后回收。

本工程里 `@h-ai/ai` 的 MCP 工具服务就是这样用的：服务声明离线环境、允许的工具和 `pool: { minReady, maxRunning, maxTotal }`，执行节点启动时按服务 ID 注册同名池（`key` 等于服务 ID），调用时提交 `capacityClass: 'tool'`、`concurrency: { key: 服务 ID, limit }` 和 `warmPool: true`（[实现](../../../packages/ai/src/mcp/ai-mcp-jobs.ts)）。没有声明池的工具服务走冷启动。下面的例子把复制任务当作工具作业，演示同一套调用。

`registerWarmPool` 本身只在本实例登记一份池定义（执行节点还要求先登记 `kind` 对应的处理器），真正准备容器是执行节点的轮询循环：

1. **预留**：按 `minReady`、`maxRunning`、`maxTotal`、`toolCapacity` 和 `toolMaxRunning` 判断还能不能再加；能加就写一条 `warm_state: 'starting'` 的执行记录，并启动一个待命容器（先分配 `/input`、`/output`，入口是固定的待命程序）。
2. **就绪**：容器启动并通过待命握手后改为 `warm_state: 'ready'`，就绪数量保持在 `minReady` 以内。
3. **转交**：匹配的任务被领取时，写入这次任务的 `inputs`，再让容器执行真正的命令；预热记录变成 `succeeded` 且 `warm_state: 'transferred'`，任务本身照常运行和结算。
4. **回收**：注销池或关闭节点时停止新增预留，清理还没转交的容器。可运行的工具任务因本节点的空闲预热容器占满额度而排队时，Runner 优先回收无匹配需求的空闲容器。确认清理后才释放额度，已转交的容器继续执行。

`minReady` 决定常备几个空容器，`maxRunning` 限制同一池同时在跑的数量，`maxTotal` 连同启动、就绪、清理中和未核验的占用一起计数。API 节点也登记同一个池，提交带 `warmPool: true` 时 Runner 用本地登记核对 `kind`、环境、并发键和上限。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.registerWarmPool(pool)` | 在本实例登记一份预热池定义，执行节点据此准备容器 | `pool: RunnerWarmPool`。执行节点须先登记该 `kind` 的处理器；环境须离线且 `scratchMiB ≥ 4`；同一 `kind` + `key` 只能登记一次，最多 100 个池 | `HaiResult<() => void>`。成功返回注销函数：停止新增预留并回收未转交的容器。重复登记返回 `CONFLICT`，环境或字段不合法返回 `INVALID` | `runner.registerWarmPool({ key: 'report-copy', kind: 'report.copy.v1', environmentId: 'python-offline', minReady: 1, maxRunning: 2, maxTotal: 3 })` |

##### 预热池字段

| 字段 | 必填、默认值及作用 |
| --- | --- |
| `pool.key`、`pool.kind`、`pool.environmentId` | 必填池键、任务类型和离线环境 ID。API 与执行节点登记同一环境及容量边界 |
| `pool.minReady`、`pool.maxRunning`、`pool.maxTotal` | 必填整数。就绪目标范围 0–1000，运行上限和总上限范围 1–1000，前两者不能超过总上限。总数包括启动、就绪、运行、清理中和未核验的占用 |

#### 场景：为重复运行的复制任务准备预热池

继续使用[读取报表产物的处理器](#artifact-example)。执行端须先登记 `report.copy.v1`。执行端和提交端都登记下面的池，使用相同的池键、任务种类、环境和并发边界。只有执行端会准备和领取容器。复制处理器仍使用 `inputs`、默认工作目录、空的 `env` 和 `files`，且不传工作区种子。[工具额度配置](../configuration/runner.md#tool-capacity-example)

```ts
import { runner } from '@h-ai/runner'

// 登记 Python 环境的一次性预热目标。失败时不提交带 warmPool 的任务。
const pool = runner.registerWarmPool({
  key: 'report-copy',
  kind: 'report.copy.v1',
  environmentId: 'python-offline',
  minReady: 1,
  maxRunning: 2,
  maxTotal: 3,
})
if (!pool.success)
  throw new Error(pool.error.message)
```

执行端到登记池为止。提交端接着用工具类别和同一个池键提交，`concurrency.limit` 要与池的 `maxRunning` 对齐。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function queueCopy(scope: RunnerScope) {
  // 使用与池匹配的并发键和上限。受理后得到回执，由执行节点调度容器。
  return await runner.submit({
    scope,
    kind: 'report.copy.v1',
    environmentId: 'python-offline',
    capacityClass: 'tool',
    concurrency: { key: 'report-copy', limit: 2 },
    warmPool: true,
    input: null,
  })
}

const submitted = await queueCopy({ tenantId: 'demo', userId: 'alice' })
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

用回执编号查询复制任务。成功输出为 `{"text":"example report"}`。此池的就绪目标为 1，活动任务最多 2 个，总占用不超过 3。没有兼容的预热容器时，调度器可在额度允许的情况下冷启动，并产生相同结果。`minReady` 只决定要准备几个就绪容器。调整它后，同一幂等键仍可找回以当前版本受理的原任务。要调整池的设置，先调用登记结果的 `pool.data()` 注销，再按新设置重新登记；注销会回收本节点还没转交的预热容器，已经交给处理器的任务继续运行。停止接受这类任务时也调用同一个注销函数。

<a id="reconciliation"></a>

### 在原执行节点核验未知任务

任务显示 `unknown` 时，运维要查两件事。先确认业务系统是否已写入或发布报表，以决定要不要补跑。再确认原节点的进程和暂存是否已清理，以决定能不能释放 Runner 额度。`reconcileUnknown` 负责第二件事。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.reconcileUnknown(scope, id, review)` | 原执行节点记录资源清理核验 | 原任务主体和执行编号，`review: RunnerReconciliation` 包含可信操作员和工单原因。只能在执行节点调用，`executor: false` 的节点会返回 `NOT_INITIALIZED` | `Promise<HaiResult<RunnerExecution>>`。成功后仍为 `unknown`，写入 `reconciledAt` 并释放占用。证据不足、仍在清理或不是原节点时失败 | `await runner.reconcileUnknown(scope, id, { operatorId: 'ops-1', reason: 'INC-47 container removed' })` |

##### 核验字段与实际依据

| 字段 | 作用 |
| --- | --- |
| `operatorId` | 必填，来自已授权的运维入口。使用 1–100 字符的标识符 |
| `reason` | 必填，去首尾空白后须非空，最多 300 字符。写明工单和核对依据，不含换行或空字符 |
| `hostResourcesStopped` | 可选，只接受 `true`。用于确认宿主处理器已停止其资源，或在缺完整容器 ID 时确认原引擎的创建尝试已经收尾 |

- 有可信完整容器 ID 时，在原节点先确认容器已停止并移除。Runner 复核原引擎和容器身份，再检查并清理暂存。
- 缺完整 ID 时，Runner 查已登记的创建尝试及可信暂存回执。如果仍没有 ID，运维确认原引擎的创建请求已经收尾后才可传 `hostResourcesStopped: true`，Runner 还会核对该尝试和暂存身份。
- 宿主任务需要应用资源已停止的确认，Runner 也会验证原 Linux 宿主进程身份及其退出。控制子任务还要求父任务已结算或已核验。缺少可验证证据时继续保留预留。

#### 场景：记录原容器已移除

1. 用最初提交时的主体和回执 ID 调用 `runner.get(scope, id)`。确认状态为 `unknown`，从 `owner.nodeId` 找到原执行节点。
2. 获授权的运维人员从执行记录的 `container_json.id` 取得完整容器 ID，在原节点核对原引擎已停止并移除该容器。[执行记录](../data/runner.md#table-hai-runner-executions)
3. 在原节点调用下面的函数，传入步骤 1 的主体和 ID、运维认证取得的操作员 ID，并把原因换成真实工单和证据。缺完整 ID 时，先按上面的核验说明补齐证据。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function recordContainerCleanup(scope: RunnerScope, id: string, operatorId: string) {
  // 记录 INC-47 已核实的容器清理。成功返回 unknown 回执和 reconciledAt。
  const verified = await runner.reconcileUnknown(scope, id, {
    operatorId,
    reason: 'INC-47 container removed',
  })
  if (!verified.success)
    return verified
  return { status: verified.data.status, reconciledAt: verified.data.reconciledAt }
}
```

成功时回执为 `status: 'unknown'` 且有 `reconciledAt`，意味着该任务占用的额度可以复用。核验失败时保留占用，按错误继续核对原节点和清理证据。是否补跑报表取决于业务系统是否已写入或发布原结果，按业务幂等规则决定。

<a id="drain"></a>

### 排空进程并检查容量 · `runner.nodes()`

以下调用都要求 Runner 已初始化。只有执行节点能发起本地排空。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `runner.drain()` | 停止领取新顶层任务，等待在途领取结束 | 无参数 | `Promise<HaiResult<void>>` 提交专用节点调用失败 | `await runner.drain()` |
| `runner.isDraining` | 查看本地排空标记 | 只读属性 | `boolean` | `runner.isDraining` |
| `runner.nodes()` | 按代次查有效心跳 | 无参数，同一执行库 | `Promise<HaiResult<RunnerNode[]>>` | `await runner.nodes()` |
| `runner.stats()` | 共享库积压和本实例清理统计 | 无参数，低频采样 | `Promise<HaiResult<RunnerStats>>` | `await runner.stats()` |

#### 场景：确认进程是否可以关闭

在待下线的执行进程调用，传入此前确认的 [节点心跳](../data/runner.md#table-hai-runner-nodes) 中的节点名和代次。

```ts
import { core } from '@h-ai/core'
import { runner } from '@h-ai/runner'

export async function checkWorkerDrain(nodeId: string, generation: string) {
  // 通知本实例停止领取新的顶层任务。失败时停止本次判断并交回错误。
  const drained = await runner.drain()
  if (!drained.success)
    return drained

  // 查询仍有心跳的执行进程。读取失败时无法判断在途任务是否已经结束。
  const nodes = await runner.nodes()
  if (!nodes.success)
    return nodes

  // 只检查目标代次。找不到它时保留未知状态，交给运维核对。
  const target = nodes.data.find(node => node.nodeId === nodeId && node.generation === generation)
  if (!target)
    return core.ok('unknown' as const)

  // 目标代次已排空且在途数为零时，宿主才进入关闭步骤。
  return core.ok(target.draining && target.active === 0 ? 'ready' : 'waiting')
}
```

先检查 `success`。查询失败就暂停下线。三个字符串是示例函数的判断结果，见[滚动升级](../operations/nodes.md)。

### 监控和复测并发容量

管理端低频调用 `runner.stats()`，检查执行、事件、累计事件字节和附加幂等键数量，关注未核验记录、最老排队及最早应清理时间（毫秒时间戳）。cleanup 只累计本实例清理的条数、失败次数和有效批次耗时，perSecond 是按耗时折算的处理速度。PostgreSQL 还报告各表与索引的分配空间和估算死元组数。随行数对照增长趋势排查膨胀。统计会扫描表，不要放进轮询。每批最多清理 128 条执行及关联数据，写入密集时可能推迟，持续积压时先检查写入量和数据库锁，再评估缩短保留期。

```bash
pnpm --filter @h-ai/runner build
for n in 1 10 50 100; do node packages/runner/tests/fixtures/runner-load.mjs "$n" 160; done
```

i7-12700K，20 逻辑核，32 GB，Node 26.13.1，Docker PostgreSQL 16.15。独立进程各 2 条连接，每 20 ms 轮询。8 个主体、6 路提交、160 个任务、130 条待清理、2 条超时。每节点 4 个槽，单进程全局组上限 4、每主体 1，多进程分别为 12 和 2。每 9 条重试，每 13 条取消，执行 35 或 370 ms。脚本断言唯一启动、采样容量、幂等、事件连续、清理及 150 秒内完成。

四列延迟依次为 p50 / p95 / p99。gate 包括协调 SQL 往返，pool 包括建连。skipped 是跳过锁次数，locks 和 queue 是采样峰值，prune 是清空旧数据耗时，CPU 为 Worker 累计，PG 为数据库块读入和命中次数。单轮本机对比，包含启动和后台负载影响。跨主体并发组不能靠分主体锁保证，保留协调行。连续空领按类别随机退避至最多 500 ms，结算失败先短间隔再退避。建议从默认 50 ms 和不超过 10 个进程开始，50 个进程吞吐已无明显增长，100 个仍有拥塞。该结果不保证生产延迟。

| Workers | Run | jobs/s | finish ms | submit ms | gate ms | pool ms | skipped | locks | queue ms | prune ms | CPU ms | PG read / hit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | baseline | 21.77 | 3768 / 6543 / 6914 | 8.3 / 34.61 / 46.52 | 0.17 / 14.24 / 34.15 | 0.01 / 0.56 / 1.72 | 61 | 5 | 6857 | 2063 | 722 | 180 / 1777107 |
| 1 | tuned | 24.69 | 3471 / 5602 / 5854 | 11.35 / 36.15 / 49.83 | 0.19 / 16.29 / 34.73 | 0.02 / 0.8 / 2.02 | 70 | 5 | 5955 | 4087 | 803 | 178 / 1763803 |
| 10 | baseline | 31.46 | 2991 / 4436 / 4648 | 11.18 / 29.94 / 37.48 | 0.17 / 15.1 / 25.79 | 0.02 / 0.1 / 0.42 | 1118 | 5 | 4560 | 495 | 3899 | 446 / 10418518 |
| 10 | tuned | 33.9 | 2386 / 3829 / 4164 | 12.19 / 28.93 / 54.43 | 0.23 / 16.42 / 26.6 | 0.04 / 0.25 / 1.7 | 449 | 6 | 4093 | 728 | 3674 | 438 / 4035449 |
| 50 | baseline | 7.38 | 12072 / 17315 / 17854 | 102.86 / 322.88 / 418.78 | 1.68 / 146.92 / 302.69 | 0.05 / 0.15 / 1.07 | 11461 | 6 | 17251 | 4446 | 86127 | 448 / 94514291 |
| 50 | tuned | 34.07 | 2656 / 3793 / 3918 | 15.88 / 52.9 / 71.16 | 0.25 / 25.68 / 45.88 | 0.06 / 0.16 / 0.48 | 1064 | 6 | 3790 | 814 | 18299 | 446 / 8257807 |
| 100 | baseline | 3.12 | 29567 / 40483 / 43491 | 251.41 / 1017.54 / 1370.03 | 2.73 / 325.17 / 866.48 | 0.05 / 0.14 / 1.15 | 27934 | 6 | 40195 | 3687 | 253645 | 463 / 304894103 |
| 100 | tuned | 12.82 | 7175 / 9861 / 10096 | 44.74 / 291.32 / 519.84 | 1.35 / 74.68 / 265.92 | 0.09 / 0.19 / 1.43 | 3426 | 6 | 9974 | 2441 | 110561 | 448 / 32408000 |

### 不停掉旧任务的滚动升级

[排空、关闭与核验](../operations/nodes.md)

## 错误处理

`HaiResult.success` 表示本次 API 调用有没有成功。`get()` 可以成功读到一个 `failed` 任务，`cancel()` 也可以成功记录一个仍在 `cancelling` 的任务。失败码由公开的 `HaiRunnerError` 导出。

| 错误 | 常见场景与处理 |
| --- | --- |
| `NOT_INITIALIZED` | 尚未启动实例，或该操作在关闭期间不可用 |
| `ALREADY_INITIALIZED` | 实例已启动，或初始化、关闭正在进行 |
| `INVALID` | 参数、文件路径、配额组合或启动方式无效。按对应清单修正 |
| `NOT_FOUND` | 环境未登记，或该主体读不到指定执行 |
| `CONFLICT` | 同幂等键用于不同请求、重复登记、父任务不可用，或核验条件已变化 |
| `UNAVAILABLE` | 依赖、执行引擎或持久存储不可用。排查原因后按原幂等键恢复 |
| `CAPACITY` | 队列已满或请求资源超出允许上限 |
| `LEASE_LOST` | 执行权失效或超过运行期限。检查任务状态；执行权失效时停止提交外部结果 |
| `EVENT_REPLAY_UNSUPPORTED` (`hai:runner:029`) | 宿主只保存投影，使用产品游标续读。 |
| `EVENT_DELIVERY_FAILED` (`hai:runner:030`) | 检查宿主确认、内容冲突和回读连续性。 |
| `EVENT_LIMIT` | 单条事件大小、事件数量或累计载荷达到上限。按业务需要停止发送事件或结束处理器 |
| `STORED_REQUEST_INVALID` | 存储的执行请求损坏或主体不一致。单条或整页读取失败，暂停回收并检查数据 |
| `CLEANUP_UNCONFIRMED` | 清理期限已到或无法确认资源停止。查任务状态，必要时在原节点核验 |
