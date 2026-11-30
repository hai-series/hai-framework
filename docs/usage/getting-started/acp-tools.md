# 让 Codex 智能体读写你的文件：tools 与 tools-runner 实战

这篇教程用一个真实需求串起 `@h-ai/tools`、`@h-ai/tools-runner` 和 `@h-ai/runner`：**用户上传一份合同，在页面上让 ACP 里的 Codex 智能体提取正文并总结**。我们一步一步加需求，每一步先说明“哪里不够用”，再引入下一个 API；最后你会看到 Codex 的每次工具调用到底经过了哪些代码、哪些表。

开始前请先完成[创建并运行](create.md)和[配置与开发](develop.md)，并准备好：

- 一个已初始化的 RelDB 和 Runner（本机可用 SQLite 起步，生产用 PostgreSQL）。
- Podman 或 Docker，以及两个镜像：Codex Agent 镜像、文档工具镜像。
- 一个原生支持 Responses 的模型服务（Codex 的上游要求，见[ACP 配置](../configuration/ai.md#acp)）。

本页只讲“工具怎么被智能体调用”。ACP 会话本身的完整接入看[ACP 智能体与工程会话](../development/ai-acp.md)。

## 最终链路长什么样

```text
浏览器 / API 路由
   │ 1. 上传合同 → 宿主 files.publish() 保存字节，得到 fileId
   │ 2. 创建 ACP 会话（Codex 容器），提示词里带 fileId
   ▼
Codex Agent（Runner worker 上的容器）
   │ 3. Codex 决定调用 documents_extract（MCP 工具）
   ▼
MCP broker（agent 应用进程）
   │ 4. 校验短期令牌和工具清单，转成 service.invoke()
   ▼
tools-runner 服务
   │ 5. 查目录、校验参数、两阶段授权 → runner.submit()
   ▼
Runner（共享库 + 执行节点）
   │ 6. 领取任务，在 docs-offline 容器里跑 documents_extract
   ▼
宿主 files.read() 提供字节 → 返回 { text } → Codex 继续写总结
```

角色分工：

| 角色 | 运行位置 | 负责 | 用到的包 |
| --- | --- | --- | --- |
| 页面 / API 路由 | API 进程 | 登录态、文件入库、创建会话 | 你的应用 |
| Codex Agent | `codex-internal` 容器 | 理解任务、决定调用工具、写总结 | `@h-ai/ai` |
| MCP broker | agent 应用进程 | 把 MCP 调用转成工具服务调用，短期令牌绑定主体 | `@h-ai/ai` |
| 工具服务 | API 或执行节点进程 | 目录、启用、授权、提交、回执 | `@h-ai/tools-runner` |
| 文档工具 | `docs-offline` 容器 | 真正解析 docx | Runner 环境 |
| 文件存储 | 你的存储 | 保存原始文件和产物 | `ToolArtifactAccess` |

### 拓扑：谁和谁说话

```text
宿主 Node 进程
  ├─ 页面 / API 路由 ── files.publish() 保存上传文件，得到 fileId
  ├─ tools-runner 服务 ── Runner API：提交、查询、取消
  └─ MCP broker（HTTP MCP 端点）
        ▲ 一次性令牌
        │ MCP 调用
Codex Agent 容器（ACP worker）── 决定调用 documents_extract
        │
Runner 执行节点 ── docs-offline 容器 ── files.read() 从宿主取字节
        │
共享 RelDB：executions / events / gate
```

<a id="step-1"></a>

## 第 1 步：先承认 Codex 看不见你的文件

Codex 跑在容器里，Agent 只拿到工作区和提示词；你的上传目录、数据库、文件存储都不在它的挂载里。直接把文件字节塞进提示词也不行：体积大、占上下文、无法审计，还绕过了宿主的权限检查。

所以工具必须满足四件事：

1. **输入只传引用**：`fileId`，不传字节。
2. **字节由宿主读**：宿主按当前登录用户核对归属。
3. **执行在受控容器**：docx 解析需要 Python/LibreOffice，不能指望 Agent 镜像里都有。
4. **调用可恢复**：转换慢、用户会刷新页面、节点会重启，HTTP 请求不能一直挂着。

下面的每一步都在补这四件事。

<a id="step-2"></a>

## 第 2 步：用 `tools.define` 写第一个工具

先从最小的工具开始，只做“数词”，不碰容器。这一小步的拓扑只有一层：

```text
你的调用代码 ── registry.execute() ── 同一进程的 handler ── 返回值
```

```ts
import { tools } from '@h-ai/tools'
import { z } from 'zod'

// tools.define：声明名称、描述、参数 Schema 和处理函数。
// 参数 Schema 会在执行前校验，模型看到的工具定义也来自它。
const countWords = tools.define({
  name: 'count_words',
  description: '统计一份文件的词数',
  parameters: z.object({ fileId: z.string().min(1) }),
  handler: async ({ fileId }) => ({ fileId, words: 128 }),
})

// createRegistry：本地注册器，适合在同一进程里立即执行。
const registry = tools.createRegistry()
const registered = registry.register(countWords)
if (!registered.success)
  throw new Error(registered.error.message)

// execute：传工具名和参数；第二个参数可以带授权、信号和对象 ID。
const result = await registry.execute('count_words', { fileId: 'contract-1' })
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify(result.data) + '\n')
```

输出 `{"fileId":"contract-1","words":128}`。这几个调用的输入输出：

| 调用 | 输入 | 成功时得到 |
| --- | --- | --- |
| `tools.define({ ... })` | `name`、`description`、`parameters`（Zod Schema）、`handler` | 一个 `Tool` 实例；不会执行，也不打印 |
| `tools.createRegistry()` | 无 | 空注册器 `ToolRegistryOperations` |
| `registry.register(countWords)` | `Tool` 实例 | `HaiResult<void>`；成功时 `success: true`，没有业务数据 |
| `registry.execute('count_words', { fileId: 'contract-1' })` | 工具名、符合 Schema 的输入 | `HaiResult<unknown>`；成功时 `data` 为处理器返回值 `{ fileId: 'contract-1', words: 128 }`，参数不符合 Schema 时是 `VALIDATION_FAILED` |

这一步已经解决了“参数校验”和“工具定义”，但马上遇到三个新问题：

- 它跑在**当前进程**里。真实转换要几秒到几分钟，会占住 API 请求。
- 调用方刷新页面就丢了结果；失败也不会自动重试。
- Codex 在另一个进程/容器里，**根本看不到这个注册器**。

<a id="step-3"></a>

## 第 3 步：用 `toolsRunner.createService` 把调用变成持久任务

把同一个工具交给工具服务，提交后拿到回执，结果由 Runner 保存。先说明两个容易混的点：

- 这里的 `runner` 是 `@h-ai/runner` 导出的**默认实例**：`runner.init()` 初始化的就是它，本页没有调用 `runner.create()`。同一进程要跑第二套独立 Runner 时，才用 `runner.create()` 得到新实例，再传给 `createService`。
- `submitted.receipt` 不是任务本身，而是 `ToolReceipt`：`{ id, key }`。`id` 是 Runner 生成的 64 位十六进制执行编号，`key` 是这次提交的幂等键（这里是 `contract-1-count`）。`submit` 返回的是 `ToolRun`，`receipt` 只是其中一项。

示例里的 `process.stdout.write(...)` 只是把结果打印到终端，方便对照输入输出；它不是 API 的一部分。

`service.submit` 和 `runner.submit` 是两层不同的提交：

| | `service.submit(request, context)` | `runner.submit(submission)` |
| --- | --- | --- |
| 所在层 | tools-runner 工具服务 | Runner 核心 |
| 输入 | 工具名、`input`、可选幂等键；`scope` 来自可信 `context` | `kind`、`scope`、`input`、`environmentId`、`capacityClass`、时限、`concurrency`/`warmPool` 等 Runner 字段 |
| 做什么 | `createTools` + `enabled` 选出工具，校验参数 Schema，执行提交阶段 `authorize`，再映射成 Runner 提交 | 校验 Runner 参数、队列上限、容量和幂等键，把任务写进 `executions` |
| 是否执行工具 | 否 | 否，只写任务 |
| 返回 | `ToolRun`（回执 + 快照，`events` 为空，`next` 为 0） | `RunnerExecution`（执行编号、`status`、`output`、`failure` 等） |
| 谁在用 | 应用、ACP broker、工作台 | tools-runner、ACP、MCP 作业、直接使用 Runner 的业务 |

换句话说，`service.submit` 是“**工具语义**的提交”：先确认这个工具对当前用户可见、可用、参数正确，再交给 Runner；`runner.submit` 是“**任务语义**的提交”：只认 `kind` 和 JSON，不关心工具目录或业务授权。

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

// 先初始化数据库和 Runner；本机演示用 SQLite 内存库。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
value(await runner.init({ nodeId: 'contract-worker' }))

// createService：把工具集合变成可提交、查询、取消的服务。
// 传入的就是上面初始化的默认 runner 实例。
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: () => ({ tools: [countWords] }),
  enabled: { tools: ['count_words'] }, // 目录里只放这个工具
  authorize: ({ context, name }) => // 提交和执行各查一次
    context.scope.tenantId === 'demo' && name === 'count_words',
}))

const scope = { tenantId: 'demo', userId: 'alice' }

// catalog：模型和页面看到的工具列表。
// 输入：{ scope: { tenantId: 'demo', userId: 'alice' } }
// 输出：{ tools: [{ name: 'count_words', description: '统计一份文件的词数', inputSchema: { ... } }], groups: [] }
const catalog = value(await service.catalog({ scope }))
process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)
// 实际打印：catalog: count_words

// submit：受理后立即返回 queued 回执；不会等工具跑完。
// 输入：{ name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }
// 输出：{ receipt: { id: '<64 位十六进制>', key: 'contract-1-count' }, status: 'queued', events: [], next: 0 }
const submitted = value(await service.submit({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count', // 页面重试时靠它找回同一个任务
}, { scope }))
process.stdout.write(`receipt: ${submitted.receipt.id}\n`)
// 实际打印：receipt: 8f3a1c...（这里用省略号；真实值是 64 位十六进制）

// inspect：按回执查状态、输出和事件；after 是事件游标。
// 输入：submitted.receipt（完整 { id, key }）
// 输出：同一结构；刚提交时通常还是 status: 'queued'，过一会儿再查才变 succeeded。
const current = value(await service.inspect(submitted.receipt, { scope }))
process.stdout.write(`status: ${current.status}\n`)
// 实际打印：status: queued

// invoke：提交并一直等到终态，适合“后台脚本”或“确认链路”时用。
// 输入：{ name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count-invoke' }
// 输出：工具本身的返回值，不是 ToolRun；这里是 { fileId: 'contract-1', words: 128 }
const output = value(await service.invoke({
  name: 'count_words',
  input: { fileId: 'contract-1' },
  idempotencyKey: 'contract-1-count-invoke',
}, { scope }))
process.stdout.write(`output: ${JSON.stringify(output)}\n`)
// 实际打印：output: {"fileId":"contract-1","words":128}
```

#### 每个调用的输入和输出

| 调用 | 输入（示例） | 成功时得到（示例） |
| --- | --- | --- |
| `createService(options)` | `{ id: 'contract-tools', runner, createTools, enabled: { tools: ['count_words'] }, authorize }` | `ToolService` 对象；不打印，后面所有 `service.xxx()` 都来自它 |
| `catalog(context)` | `{ scope: { tenantId: 'demo', userId: 'alice' } }` | `{ tools: [{ name: 'count_words', description, inputSchema }], groups: [] }` |
| `submit(request, context)` | `{ name: 'count_words', input: { fileId: 'contract-1' }, idempotencyKey: 'contract-1-count' }` | `{ receipt: { id, key }, status: 'queued', events: [], next: 0 }`；重复提交同一键会返回已有任务 |
| `inspect(receipt, context, options?)` | `{ id, key }`；`options.after` 省略时从 0 读 | 同样的 `ToolRun`；`status` 可能是 `queued`、`running` 或 `succeeded`，`output` 成功后才出现（本例 `{ fileId, words }`） |
| `find(idempotencyKey, context)` | `'contract-1-count'` | 同 `submit` 的 `ToolRun`；没有时成功且 `data` 为 `undefined` |
| `cancel(receipt, context)` | `{ id, key }` | `ToolRun`，排队任务 `status` 为 `cancelled`；运行中先为 `cancelling` |
| `invoke(request, context)` | 同 `submit` | 工具返回值 `{ fileId: 'contract-1', words: 128 }`；失败时是 `HaiResult` 错误 |
| `service.close()` | 无 | 无返回值；只注销处理器，不删除任务 |

#### `submit` 不执行工具，`queued` 也不是它算出来的

`submit` 只做四件事：

1. 校验工具名、输入和幂等键；
2. 按当前 `scope` 生成目录，确认工具在启用范围内，并执行提交阶段的 `authorize`；
3. 解析参数、选择环境（第 3 步还没有环境）；
4. 调用 `runner.submit()`，把任务写进 Runner。

真正的工具处理函数由 Runner 的**执行节点**在领取任务后调用，不在 `submit` 的调用栈里。`runner.submit()` 返回刚写入（或命中同一幂等键）的执行记录，`status` 就是 Runner 表里的状态；新任务插入时 Runner 写入的初始状态是 `queued`（`INSERT ... state = 'queued'`）。`submit` 把它投影成 `ToolRun`，所以第一次提交、还没被 worker 领取时返回 `queued`。

如果同一个 `idempotencyKey` 已经有任务，`runner.submit()` 返回的是那个任务**当前**的状态，不一定是 `queued`——它可能已经 `succeeded`。这时 `submit` 返回的 `ToolRun` 会直接带上 `output` 和空事件页。

`inspect` 同样不执行工具：它先按 `receipt` 重新核对主体、服务和执行编号，再读 Runner 当前的执行记录和事件页。所以同一份回执，刚提交时看到 `queued`，被领取后看到 `running`，结束后看到 `succeeded`——状态始终来自 Runner，而不是服务缓存的。

时序：

```text
调用方                 tools-runner 服务                 Runner
  │ submit(request)          │                            │
  │─────────────────────────>│ createTools + enabled      │
  │                          │ 参数校验 + authorize       │
  │                          │ runner.submit(submission)  │
  │                          │───────────────────────────>│ INSERT state='queued'
  │                          │<───────────────────────────│ execution(status)
  │<── ToolRun(queued) ──────│                            │
  │                          │                    worker 领取 → running
  │ inspect(receipt)         │                            │
  │─────────────────────────>│ find + 读当前记录/事件     │
  │                          │───────────────────────────>│ SELECT execution, events
  │<── ToolRun(当前状态) ────│<───────────────────────────│
```

`invoke` 是“submit + 轮询”：

```text
submit → Runner 写 queued → 每 40ms inspect
       → 状态离开 queued/running/cancelling
       → succeeded：返回 output
       → failed/cancelled/timeout：返回 HaiResult 错误
```

所以三个 API 的分工是：

| 想要什么 | 用哪个 | 返回什么 |
| --- | --- | --- |
| 提交后立刻拿回执，稍后再查 | `submit` | `ToolRun` 快照（通常是 `queued`） |
| 看当前跑到哪一步 | `inspect` | `ToolRun` 快照（状态、输出、事件） |
| 等跑完并直接拿工具结果 | `invoke` | 工具返回值或错误 |

现在你有了五个最常用的动作：

| 想做什么 | 用哪个 API | 关键点 |
| --- | --- | --- |
| 看有哪些工具 | `catalog` | 只返回按 `enabled` 过滤后的定义 |
| 后台提交 | `submit` | 立即返回回执；重复键返回原任务 |
| 查状态和结果 | `inspect` | 用完整 `receipt`；`after` 续读事件 |
| 页面刷新后找回 | `find` | 用幂等键；找不到时成功且 `data` 为 `undefined` |
| 请求停止 | `cancel` | 排队任务直接取消，运行中先返回 `cancelling` |
| 同步等待 | `invoke` | 内部提交并轮询；失败转成 `HaiResult` 错误 |

服务创建时只注册了一个 Runner 处理器，任务、事件和保留期都在 Runner 里；`service.close()` 只注销处理器，不会删除已有任务。

<a id="step-4"></a>

## 第 4 步：文件用 ID 传，字节留在宿主（`files.read` / `files.publish`）

`count_words` 现在只返回假数据。真实实现要读文件，而文件字节不能放进任务参数。这一步的拓扑：

```text
执行节点 handler ── files.read(context, { id }) ──> 宿主存储（按 scope 校验）
                └─ files.publish(context, ...)  ──> 宿主存储 + 返回引用
```

文件字节不经过浏览器、提示词或 Runner 任务参数；工具输入始终只有 `fileId`。给工具加一个宿主文件接口：

```ts
import type { RunnerScope } from '@h-ai/runner'
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import { core } from '@h-ai/core'
import { HaiToolsError } from '@h-ai/tools'

// 演示用内存文件表；真实应用换成自己的对象存储和 ACL。
const stored = new Map<string, { id: string, name: string, mediaType: string, data: Uint8Array }>([
  ['contract-1', {
    id: 'contract-1',
    name: 'contract.docx',
    mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data: new Uint8Array([1, 2, 3]),
  }],
])

// 宿主文件接口：read 由执行节点调用，publish 保存产物。
// 两个方法都必须自己核对 scope/sessionId，不能只信任传入的 id。
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    const file = stored.get(id)
    if (!file || context.scope.tenantId !== 'demo')
      return core.err(HaiToolsError.FORBIDDEN, 'File not found or not yours')
    return core.ok(file)
  },
  async publish(context, input) {
    const id = `artifact-${stored.size + 1}`
    stored.set(id, { id, name: input.name, mediaType: input.mediaType, data: input.data })
    return core.ok({
      id,
      title: input.name,
      kind: input.kind,
      version: 1,
      mediaType: input.mediaType,
    })
  },
}

// 把第 3 步的服务改成“读真实文件”的版本：
// createTools 每次按可信上下文构建工具，files 和当前主体被闭包进处理器；
// 工具输入仍然只有 fileId，字节在执行节点读取，不会进入 Runner 参数。
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => ({
    tools: [tools.define({
      name: 'count_words',
      description: '统计一份文件的词数',
      parameters: z.object({ fileId: z.string().min(1) }),
      handler: async ({ fileId }) => {
        const file = await files.read(context, { id: fileId })
        if (!file.success)
          throw new Error('File is not readable')
        // 真实实现把字节交给解析器；这里按字节数估算。
        return { fileId, words: Math.ceil(file.data.data.byteLength / 6) }
      },
    })],
  }),
  enabled: { tools: ['count_words'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'count_words',
}))
```

注意：

- 宿主只给**当前主体**能读的文件；工具参数里的 `fileId` 不能绕过 ACL。
- 单文件上限 50 MiB；容器输入总量还受环境 `scratchMiB` 限制。
- 产物应该 `publish` 到宿主存储，工具输出只带引用（`id/title/kind/mediaType/version`），不要把大字节塞回任务结果。

这两个文件的输入输出：

| 调用 | 输入 | 成功时得到 |
| --- | --- | --- |
| `files.read(context, { id: 'contract-1' })` | 可信 `context`（含 `scope`、`sessionId`、`signal`）和 `id` | `{ id: 'contract-1', name: 'contract.docx', mediaType: '...', data: Uint8Array }`；文件不存在或不属于该主体时是 `FORBIDDEN` |
| `files.publish(context, { name, mediaType, kind, data })` | 产物元数据和字节 | 引用 `{ id, title, kind, mediaType, version }`，工具把这一小段放进输出即可 |

<a id="step-5"></a>

## 第 5 步：把真正的转换放进固定镜像（`createJobTools` + Runner 环境）

docx 解析需要 Python 和 LibreOffice。不要让 Codex 镜像承担这个职责，而是给工具单独登记一个环境。这一步的拓扑：

```text
service.invoke("documents_extract")
  → Runner 提交（capacityClass: 'tool'，environmentId: 'docs-offline'）
  → 执行节点领取
  → docs-offline 容器（能力 documents.extract）
  → 执行节点 handler 调 files.read() 取字节，作为 /input 只读文件交给容器
  → 容器返回 { text } → Runner 执行记录
```

```yaml schema=@h-ai/runner:RunnerConfigSchema
# Runner 配置（config/_runner.yml）：执行节点 + 两个环境
nodeId: contract-worker
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: codex-internal
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
  - id: docs-offline
    image: sha256:4444444444444444444444444444444444444444444444444444444444444444
    capabilities: [documents.extract]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
```

把镜像换成 `agent:build` 和文档镜像构建出的本机 ID。Codex 需要访问模型网关：`agent-internal` 网络要能到达它，或按部署改为宿主代理；`docs-offline` 保持离线，文件字节由宿主回调提供。沿用第 4 步的 `files` 和 `runner`，只把 `createTools`、`enabled` 换成内置文档工具：

```ts
// createTools 每次按可信上下文重建工具集合。
// 返回的 RunnerToolSet 形如：
// { tools: [{ name: 'documents_extract', ... }, { name: 'documents_generate', ... }],
//   groups: [{ id: 'documents', ... }],
//   environments: { documents: 'docs-offline' } }
const service = value(toolsRunner.createService({
  id: 'contract-tools',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: { documents: 'docs-offline' },
  }),
  enabled: { groups: ['documents'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'documents_extract',
  runTimeoutMs: 120_000, // 转换最多两分钟
}))

// 直接调用一次，确认 Runner → 容器 → 文件 → 结果这条链路。
// 输入：{ name: 'documents_extract', input: { fileId: 'contract-1' } }
// 输出：工具返回值 { text: '合同正文……' }（不是 ToolRun）
const extracted = value(await service.invoke({
  name: 'documents_extract',
  input: { fileId: 'contract-1' },
}, { scope }))
process.stdout.write(JSON.stringify(extracted) + '\n')
// 实际打印：{"text":"合同正文……"}
```

成功时输出类似 `{"text":"合同正文……"}`。两个调用的输入输出：

| 调用 | 输入 | 成功时得到 |
| --- | --- | --- |
| `toolsRunner.createJobTools(options)` | `{ context, files, runner, environments: { documents: 'docs-offline' } }` | `RunnerToolSet`：`tools` 含 `documents_extract`、`documents_generate`，`groups` 含 `documents`，`environments` 记录绑定 |
| `service.invoke({ name: 'documents_extract', input: { fileId: 'contract-1' } }, { scope })` | 工具名、文件 ID、可信 scope | `{ text: '合同正文……' }`；失败时是 `HaiResult` 错误，事件里带 `tool-error` |

这一步发生了什么：

1. `createJobTools` 生成了 `documents_extract` 的定义，并把工具名绑定到 `docs-offline`。
2. `submit` 时服务发现这个工具绑定了环境，就以 `capacityClass: 'tool'`、`environmentId: 'docs-offline'` 提交。
3. Runner 按 `toolCapacity`/`toolMaxRunning` 领取任务，在 `docs-offline` 容器里运行固定命令。
4. 容器通过宿主回调拿文件字节，返回提取文字；结果写进 Runner 执行记录。
5. 环境没有 `documents.extract` 能力、镜像缺失、资源超过 `toolCapacity`，任务都会失败或一直排队——这比在 Codex 里装一堆依赖更容易排查。

`enabled: { groups: ['documents'] }` 的作用是“批量选工具”：`createJobTools` 返回的 `groups` 里，组名就是环境键；这里只绑定了 `documents` 环境，所以工厂只生成 `documents` 组，`groups: ['documents']` 就选中了 `documents_extract` 和 `documents_generate`。如果还绑定了 `office`、`ocr`，它们会各自成组，需要写 `groups: ['documents', 'office', 'ocr']` 才会一起启用。组只是选择工具名，不是权限；真正的执行许可仍由 `authorize` 决定。

<a id="step-6"></a>

## 第 6 步：让 Codex 看见并调用这个工具（MCP broker + ACP）

Codex 不会直接读你的 Node 服务。ACP 里的 Agent 通过 **MCP** 拿工具清单和调用工具，所以 agent 应用要做三件事：

1. 启动工具服务；
2. 启动 MCP broker，把服务目录和调用暴露成一个 HTTP MCP 端点；
3. 在 ACP 会话启动时，把 broker 的短期绑定作为 `mcpServers` 交给 Codex。

配置两个 Agent 相关文件：

```yaml schema=@h-ai/ai:AIConfigSchema
# config/_ai.yml：Codex 使用文档型镜像，绑定模型和 Runner 环境
llm:
  models:
    - id: coding
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: coder
      name: Codex
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [coding]
      defaultModelId: coding
      environmentIds: [codex-internal]
  workspaces:
    - id: contracts
      storage:
        type: volume
        name: contracts
        engine: podman
        image: sha256:3333333333333333333333333333333333333333333333333333333333333333 # 必须与 agent.image 相同
```

`workspaces[].storage.image` 不是文档工具镜像，而是 **Codex Agent 镜像**。volume 工作区会先用这个镜像启动一个只挂载 `/workspace` 和 `/state` 的容器来持有卷；`builtin-service` 要求它与 `acp.agents[].image` 完全相同，`engine` 也要一致，否则创建会话会报冲突。文档工具镜像在 Runner 的 `environments[].image`（这里是 `docs-offline` 的 `sha256:444...`），两者不要混用。如果改用本机 `mode: embedded`，工作区写 `storage: { type: directory, path: ... }`，没有 `image` 字段。

应用启动时把 Runner 注入 AI，并建立 broker 与 ACP 的连接：

```ts
import { ai, AIConfigSchema } from '@h-ai/ai'
import { core } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'

// 1) 沿用第 5 步的 service 和 files。
// 2) broker：把工具目录和调用暴露成带短期令牌的 HTTP MCP 端点。
//    service 同时实现了 ToolInvoker（catalog/invoke），broker 不需要另建一层状态。
const broker = value(ai.tools.createBroker({
  service,
  url: 'http://agent-host:3099/mcp', // Codex 容器能访问的地址
}))

// 3) ACP 策略：每轮只绑定当前主体和这次会话允许的工具。
//    broker.bind 会按服务目录生成工具清单，并返回一次性令牌和撤销函数。
//    输入：{ scope, sessionId, tools: ['documents_extract'], signal }
//    输出：{ servers: [<一个 HTTP MCP 定义，含 url 和一次性鉴权头>], revoke: [Function], signal }
const acpPolicy = {
  allowTools: (_scope: RunnerScope, _agentId: string, toolIds: readonly string[]) =>
    toolIds.every(id => id === 'documents_extract'),
  async bindTools(scope: RunnerScope, sessionId: string, toolIds: readonly string[], signal: AbortSignal) {
    return value(await broker.bind({ scope, sessionId, tools: [...toolIds], signal }))
  },
}

// 4) 初始化 AI 时注入同一个 runner 和策略；配置文件仍是 config/_ai.yml。
const config = value(core.config.load('ai', './config/_ai.yml', AIConfigSchema))
value(await ai.init(config, { runner, acpPolicy }))

// 5) 用户发一句话：Codex 通过 MCP 看到 documents_extract，自主决定调用。
//    tools.allow 是“这一轮允许模型使用哪些工具”，不是自动执行。
//    输出：{ taskId, output: { text, stopReason }, effectiveOptions: { resolvedMode, environmentId, ... } }
const scoped = ai.acp.scoped(scope)
const answer = value(await scoped.run({
  agentId: 'coder',
  workspaceId: 'contracts',
  prompt: '请用 documents_extract 读取 contract-1，提炼三条风险并用中文回答。',
  tools: { allow: ['documents_extract'] },
}))
process.stdout.write(JSON.stringify(answer) + '\n')
// 实际打印（省略部分字段）：
// {"taskId":"…","output":{"text":"三条风险：……","stopReason":"end_turn"},"effectiveOptions":{"resolvedMode":"task","environmentId":"codex-internal",…}}
```

这几个调用的输入输出：

| 调用 | 输入 | 成功时得到 |
| --- | --- | --- |
| `ai.tools.createBroker({ service, url })` | `ToolService`（实现 `catalog`/`invoke`）和 Codex 容器可达的 URL | `BuiltinToolBroker`，含 `bind`、`handleRequest`、`close`；不打印 |
| `ai.init(config, { runner, acpPolicy })` | 读取后的 `_ai.yml` 配置、同一个 Runner、ACP 策略 | `HaiResult<void>`；初始化 AI 子系统，失败时 `success: false` |
| `ai.acp.scoped(scope)` | 可信 `{ tenantId, userId }` | 带 `plan`、`run`、`sessions`、`approvals` 等方法的对象 |
| `broker.bind({ scope, sessionId, tools, signal })` | 当前主体、会话 ID、本轮允许的工具名、生命周期信号 | `{ servers, revoke, signal? }`；`servers` 是交给 ACP 的 HTTP MCP 定义，带一次性令牌 |
| `scoped.run({ agentId, workspaceId, prompt, tools: { allow } })` | Agent、工作区、提示词、本轮工具白名单 | `{ taskId, output: { text, stopReason }, effectiveOptions }`；`taskId` 是 ACP 轮次的任务 ID，`output.text` 是 Codex 的回复 |

时序：

```text
用户 → scoped.run()
  → ACP 启动/复用 Codex worker 容器
  → bindTools → broker.bind() → servers（一次性令牌）
  → Codex 收到提示词和工具清单
  → Codex 决定调用 documents_extract
  → MCP HTTP → broker → service.invoke()
  → Runner 工具任务 → docs-offline 容器
  → 工具输出回到 broker → Codex 继续写总结
  → ACP 轮次结束 → { taskId, output: { text } }
```

关键点：

- `bindTools` 返回的 `servers` 里带**一次性令牌**；Codex 容器只拿到这个 token 和本次允许的工具，不接触你的 Node 进程。
- broker 收到调用后核对令牌、主体、`taskId` 和工具 Schema，再执行 `service.invoke()`；`authorize` 又会在服务层查一次。
- Codex 的每次工具调用都会生成一个**独立的工具任务**；它和 ACP 会话 worker 不是同一条执行记录。会话 worker 是父任务，工具任务是普通/工具类任务，两者分开计容量。
- 用户看到的工具进度来自工具任务事件；Codex 的回复来自 ACP 轮次事件。

<a id="step-7"></a>

## 第 7 步：刷新、失败、多节点怎么办

- **页面刷新**：保存 `idempotencyKey`（比如 `taskId`）和回执。刷新后先 `find(key, { scope })`，再 `inspect(receipt, { scope }, { after })` 续读；不要重新提交。
- **工具任务失败**：`inspect` 返回 `status: 'failed'` 和 `failure`；事件里有 `tool-error`，带 `code`、`message`、`traceId`。Codex 会收到工具调用失败，可以换工具或向用户说明。
- **用户取消**：`cancel(receipt, { scope })`；排队任务直接 `cancelled`，运行中先 `cancelling`。容器里的命令应响应 `context.signal`。
- **执行节点重启**：工具任务按 Runner 租约处理，`unknown` 需要原节点核验；ACP 会话 worker 没了就要新建会话，不要指望会话漂移。
- **多节点**：所有 API/执行节点共享同一个 RelDB，`environments` 完整一致；API 节点可以 `executor: false`。工具任务按 `toolCapacity`/`toolMaxRunning` 限额，Codex worker 按 `capacity` 限额。
- **容量估算**：`docs-offline` 每个任务 1 核，`toolCapacity.cpu: 2` 表示单节点最多 2 个文档任务同时跑；`toolMaxRunning: 4` 只是数量上限，资源先满就先排队。

多节点拓扑：

```text
浏览器 / 页面
   │
   ├─ API 节点 A（executor: false）
   └─ API 节点 B（executor: false）
          │  提交 / 查询 / 取消
          ▼
      共享 RelDB（executions / events / gate）
          ▲
          │  领取任务
   ┌──────┴───────┐
   │ 执行节点 W1  │  codex-internal + docs-offline
   │ 执行节点 W2  │  同一组 environments
   └──────────────┘
```

### 预热池预热的是什么？

`warmPool` 预热的是**容器**，不是任务、不是工具结果，也不是 ACP 会话。Runner 先启动空容器并让它们待命；匹配的任务到来时，才把这次的输入写进去、执行真正的命令。

`runner.registerWarmPool({ key, kind, environmentId, minReady, maxRunning, maxTotal })` 只登记池定义，真正准备容器的是执行节点的轮询循环：

1. **预留**：按 `minReady`/`maxRunning`/`maxTotal`/`toolCapacity` 判断还能不能加；能加就启动一个待命容器（固定待命程序，先分配 `/input`、`/output`），`warm_state: 'starting'`。
2. **就绪**：容器启动并通过待命握手后变为 `warm_state: 'ready'`，就绪数量保持在 `minReady`。
3. **转交**：匹配 `kind`、环境、并发键且提交带 `warmPool: true` 的任务被领取时，Runner 写入本次 `inputs`，让容器执行真正的命令；预热记录变为 `transferred`，容器只服务这一个任务，随后回收并补足。

约束：

- 只用于工具类别（`capacityClass: 'tool'`），必须带 `environmentId` 和 `concurrency`，不能覆盖单任务资源；
- 池按 `kind + key` 唯一；登记池后，同一 `kind` 和并发键的提交必须带 `warmPool: true`，否则返回 `INVALID`；
- 预热容器不接受 `workspace`，所以不能用来做工作区快照；环境需要 `offline` 且 `scratchMiB ≥ 4`。

**和 tools-runner 的关系**：当前 `toolsRunner.createService` / `createJobTools` 没有暴露 `warmPool` 或 `concurrency`，所以用这套容器工具时每次都是冷启动。本工程的预热池主要给 `@h-ai/ai` 的 MCP 作业服务使用（服务声明 `pool`，提交时带 `concurrency` 和 `warmPool: true`）。如果希望 tools-runner 的文档工具也走预热池，需要给 `ToolServiceOptions` 和 Runner 提交增加 `concurrency`/`warmPool` 字段——这属于功能变更，应先确认方案再改，不是改一行配置就能开启。

## API 速查（按调用顺序）

| 层 | API | 一句话 |
| --- | --- | --- |
| 定义工具 | `tools.define(...)` | 名称、描述、参数 Schema、处理函数 |
| 本地执行 | `tools.createRegistry()` + `registry.execute()` | 同一进程立即跑，适合纯函数 |
| 文件 | `files.read` / `files.publish` | 宿主按主体读字节、保存产物 |
| 创建服务 | `toolsRunner.createService(options)` | 目录、启用、授权、提交、回执 |
| 查目录 | `service.catalog(context)` | 模型/页面看到的工具 |
| 提交 | `service.submit(request, context)` | 返回 `receipt`，立即 `queued` |
| 查询 | `service.inspect(receipt, context, { after })` | 状态、输出、事件游标 |
| 找回 | `service.find(key, context)` | 刷新或响应丢失后按幂等键找回 |
| 取消 | `service.cancel(receipt, context)` | 请求停止，不保证瞬时 |
| 等待 | `service.invoke(request, context)` | 提交并等终态 |
| 容器工具 | `toolsRunner.createJobTools(options)` | 内置文档/Office/OCR/网页/视频工具 |
| 容器环境 | `runner.environment(id)` / Runner `environments` | 镜像、能力、网络、资源 |
| ACP | `ai.acp.scoped(scope).run(...)` / `sessions.create` | 启动 Codex 会话并提交提示词 |

## 常见的“卡住了”

| 现象 | 先查 |
| --- | --- |
| `catalog` 里没有工具 | `enabled` 是否包含它；`createTools` 是否抛错；环境键是否缺失（联网工具还需要代理） |
| 提交返回 `FORBIDDEN` | 提交阶段的 `authorize`；环境 `capabilities` 是否包含操作名；文件是否属于该主体 |
| 任务一直 `queued` | 环境资源是否大于 `toolCapacity`；节点是否 `executor`；`maxRunning`/`toolMaxRunning` 是否已满 |
| `failed` 且事件有 `tool-error` | `code`/`httpStatus`/`traceId`；容器日志；输入文件是否超过 50 MiB |
| Codex 看不到工具 | broker 是否启动、URL 是否可从容器访问；`bindTools` 返回的 servers 是否交给 ACP；`allowTools` 是否放行 |
| 工具被重复提交 | 是否每次都换新的 `idempotencyKey`；用业务任务 ID 作为键 |

下一步：把工具目录接进自己的工作台，[Tools Runner 功能说明](../function/tools-runner.md#agent-workbench) 有完整装配；需要更细的容器镜像和输入输出示例，看[作业镜像](../../../packages/tools/jobs/README.md)。
