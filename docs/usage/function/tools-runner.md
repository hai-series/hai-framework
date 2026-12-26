# @h-ai/tools-runner 功能说明

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/tools-runner.md) · [数据结构](../data/tools-runner.md)

[装配工具服务](#services)

Tools Runner 是「工具」和「Runner」之间的适配层：向下用 `@h-ai/tools` 定义、校验和授权工具，用 `@h-ai/runner` 的持久队列和固定容器执行；向上给 ACP/Agent 工作台、HTTP 路由和 AI 内置工具编排提供可恢复的调用回执。

本工程里的真实接入：

- **ACP/Agent 工作台**：agent 应用创建 ID 为 `agent` 的服务，把工具目录和提交投影成 HTTP 与 MCP 入口；ACP 会话里的 agent 通过 MCP broker 调工具，broker 转成 `service.invoke()`（[tool-host.ts](../../../apps/agent/src/lib/server/tool-host.ts)）。
- **AI 内置编排**：`website_video` 外层工具本身是一个工具任务，内部再 `invoke` `web_capture`、`video_render` 两个容器作业。
- **自定义服务**：应用直接 `createService`，把 `sum`、报表导出之类的业务函数变成持久任务（本页最小接入）。

不需要持久任务、只想在当前进程立即执行函数时，直接用 [`tools.createRegistry()`](tools.md#registry)。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js | 运行工具服务、容器作业工厂 | 服务端进程 | 在 Node 应用中导入适配器 |
| `@h-ai/core`、`zod` | 统一结果、语言和输入校验 | 随适配器安装 | 应用直接导入时显式安装 |
| `@h-ai/tools` | 工具定义、注册表、Schema 校验、执行和授权契约 | 所有服务 | 先有工具集合，再创建服务 |
| `@h-ai/reldb`、`@h-ai/runner` | 持久化、排队、领取、容器与额度 | 所有服务 | 先初始化 RelDB，再初始化 Runner，最后创建服务 |
| 容器引擎和固定镜像 | 执行文档/Office/OCR/网页/视频作业 | 使用 `createJobTools` 时 | 准备镜像，在 Runner 登记环境，再绑定到作业 |
| 宿主文件接口 | 读写授权文件和产物 | 使用容器作业时 | 实现 `files.read` / `files.publish`，传给作业工厂 |

`@h-ai/ai` 的 MCP broker 不是本包的依赖：agent 应用把本包创建的 `ToolService` 作为 MCP 服务暴露给 ACP 会话，broker 只做协议转换。

<a id="最小接入"></a>
<a id="quick-start"></a>

## 快速开始

<a id="service-example"></a>

在 Node 项目中安装依赖，把下一段保存为 `sum-service.mts`。示例用 SQLite 内存库和 Runner 演示，无需容器；可信主体固定为 `demo/alice`，正式服务应从会话或认证凭据取得。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
node sum-service.mts
node sum-service.mts --receipts
```

`--allow-build=better-sqlite3` 允许 pnpm 安装 SQLite 所需的原生绑定。

<!-- example: tools-service -->

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { tools } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'
import { z } from 'zod'
import process from 'node:process'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code} ${result.error.message}`)
  return result.data
}

const receiptsOnly = process.argv.includes('--receipts')
const context = { scope: { tenantId: 'demo', userId: 'alice' } }
const request = {
  name: 'sum',
  input: { a: 2, b: 3 },
  idempotencyKey: 'sum-2-plus-3',
}
const worker = runner.create()

// 在此进程中初始化演示数据库。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // 普通模式可领取任务。回执模式只受理，不领取。
  value(await worker.init({ nodeId: 'sum-demo', executor: !receiptsOnly }))
  try {
    const sum = tools.define({
      name: 'sum',
      description: 'Add two numbers',
      parameters: z.object({ a: z.number(), b: z.number() }),
      handler: ({ a, b }) => a + b,
    })
    // 注册求和处理器并显式启用，仅允许固定的演示主体。
    const service = value(toolsRunner.createService({
      id: 'sum-demo',
      runner: worker,
      createTools: () => ({ tools: [sum] }),
      enabled: { tools: ['sum'] },
      authorize: ({ context: { scope }, name }) =>
        scope.tenantId === 'demo' && scope.userId === 'alice' && name === 'sum',
    }))
    try {
      // 以 demo/alice 查询目录，得到 sum 的定义和空的 groups。上下文格式有误时返回失败。
      const catalog = value(await service.catalog(context))
      process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)

      if (!receiptsOnly) {
        // 以 demo/alice 提交 sum(2, 3) 并等待终态，成功取出数字 5。授权拒绝或任务失败时返回错误。
        const total = value(await service.invoke(request, context))
        process.stdout.write(`sum: ${total}\n`)
      }
      else {
        // 提交同样的求和请求。受理后得到 queued 状态和包含 id、key、revision 的回执，校验或授权失败则返回错误。
        const submitted = value(await service.submit(request, context))
        // 以同一主体和幂等键查回已有的 ToolRun，本例仍为 queued。找不到时成功返回 undefined。
        // 键格式无效或存储查询失败时返回失败结果，value() 会抛出错误。
        const recovered = value(await service.find(request.idempotencyKey, context))
        if (recovered?.receipt.id !== submitted.receipt.id)
          throw new Error('Expected the existing sum receipt')

        // 按完整回执从默认游标 0 读取，得到 status: 'queued'、events: []、next: 0。
        // 回执无效或在当前主体和服务下找不到任务时返回失败。
        const current = value(await service.inspect(recovered.receipt, context))
        // 用同一回执请求取消。此任务未被领取，返回 cancelled。运行中的任务可能先返回 cancelling。
        // 回执校验或 Runner 取消失败时返回错误。
        value(await service.cancel(recovered.receipt, context))
        // 从 current.next（0）续读，得到终态 cancelled、events: []、next: 0。查询失败时返回错误。
        const final = value(await service.inspect(recovered.receipt, context, { after: current.next }))
        process.stdout.write(`status: ${current.status} -> ${final.status}\n`)
        process.stdout.write(`next: ${final.next}\n`)
      }
    }
    finally {
      service.close()
    }
  }
  finally {
    value(await worker.close())
  }
}
finally {
  value(await reldb.close())
}
```

第一条运行命令显示 `catalog: sum` 和 `sum: 5`。`enabled` 让求和进入目录，`authorize` 在提交和执行时只放行该主体对 `sum` 的调用。将主体改为 `bob`，目录仍显示求和，`invoke()` 返回 `FORBIDDEN`，处理函数不会运行。

第二条运行命令只启用受理角色，故意让同样的任务停在 `queued`。它按幂等键找回任务，再以完整回执请求取消，输出 `status: queued -> cancelled` 和 `next: 0`。要跨进程重启继续查，使用持久的 [Runner 数据库配置](../configuration/runner.md) 并保存相同的幂等键。

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

Tools Runner 只有两个入口，能力按下面 6 项来查：

| # | 能力 | 入口 | 解决什么问题 | 上层用例 |
| --- | --- | --- | --- | --- |
| 1 | 创建工具服务 | `toolsRunner.createService(options)` | 把工具集合变成可提交、可查询、可恢复的持久服务 | agent 应用、业务服务 |
| 2 | 选工具与授权 | `catalog`、`createTools`、`enabled`、`authorize` | 控制哪些工具可见、谁能执行；提交和执行各查一次 | 工作台目录、模型可调用的工具列表 |
| 3 | 提交与回执 | `submit`、`find`、`inspect`、`cancel`、`invoke` | 提交、断线找回、续读事件、取消、同步等待 | HTTP 路由、ACP 工具调用 |
| 4 | 容器作业工具 | `toolsRunner.createJobTools(options)` | 把固定镜像里的文档/网页/视频能力接入同一目录 | 文档提取、Office 转换、网页预览、视频渲染 |
| 5 | 嵌套编排 | 在工具处理函数里再 `invoke` | 一个外层工具协调多个容器作业 | `website_video` |
| 6 | 部署与关闭 | `service.close()`、Runner 节点配置 | 注销处理器、滚动升级、任务保留 | 多节点部署 |
| 7 | 浏览器会话 | [`toolsRunner.createBrowserSessionTools(options)`](#browser-session) | 跨动作复用隔离窗口 | 填写、截图和下载 |

<a id="services"></a>

### 提交可恢复业务任务：`toolsRunner.createService`

**什么时候用**：工具有副作用或耗时（文件转换、外部调用、AI 生成），需要“先返回回执、稍后查结果”，或客户端可能断线重连。**什么时候不用**：纯函数、立即返回、不需要跨请求恢复——直接 `tools.createRegistry()` 执行。

一次调用的分层路径：

```text
ACP/Agent 工作台、HTTP 路由
   │  catalog() 取工具目录；submit()/invoke() 提交
   ▼
tools-runner 服务          ← 你创建的对象；负责目录、选择、授权、回执
   │  tools.define/registry 校验输入；Runner 提交任务
   ▼
@h-ai/runner + RelDB      ← 排队、领取、容器、额度、事件、保留期
   │  执行节点运行工具处理函数（可能需要容器）
   ▼
tools-runner 处理器        ← 复核目录、授权、环境后执行；写事件和结果
```

服务本身不保存任务：提交后由 Runner 持久化，服务把 Runner 的执行状态投影成 `ToolRun`。因此 API 节点和执行节点可以分开，重启或换节点后仍能按回执查询。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createService(options)` | 创建借用 Runner 的工具服务 | `options: ToolServiceOptions`。`id`、`runner`、`createTools`、`enabled` 和 `authorize` 必填 | `HaiResult<ToolService>`。配置或处理器注册失败时返回错误 | `toolsRunner.createService(options)` |
| `service.catalog(context)` | 列出当前主体可用的工具 | `context: ToolServiceContext`。应用提供可信 `scope`、可选 `sessionId` 和 `signal` | `Promise<HaiResult<ToolCatalog>>` | `await service.catalog(context)` |
| `service.submit(request, context)` | 提交持久任务；重复提交同一键时返回现有状态 | `request: ToolSubmitRequest`，包含名称、输入和可选幂等键；`context` 由应用提供 | `Promise<HaiResult<ToolRun>>`。受理后 `status` 至少为 `queued` | `await service.submit(request, context)` |
| `service.find(idempotencyKey, context)` | 按业务幂等键找回任务 | `idempotencyKey: string`；`context` 同一主体 | `Promise<HaiResult<ToolRun \| undefined>>`。未找到时成功且 `data` 为 `undefined` | `await service.find(key, context)` |
| `service.inspect(receipt, context, options?)` | 读取状态、结果和事件 | `receipt: ToolReceipt`；`options.after` 为 0–100000 的游标，默认 0 | `Promise<HaiResult<ToolRun>>`。每次最多 100 条事件 | `await service.inspect(receipt, context, { after: 0 })` |
| `service.cancel(receipt, context)` | 请求取消任务 | 完整回执和可信上下文 | `Promise<HaiResult<ToolRun>>`。排队任务通常直接 `cancelled`，运行中先 `cancelling` | `await service.cancel(receipt, context)` |
| `service.invoke(request, context)` | 提交并等待终态 | 请求与 `submit` 相同 | `Promise<HaiResult<RunnerJson>>`。失败时返回错误；取消且已受理时错误带 `ext.receipt` | `await service.invoke(request, context)` |
| `service.close()` | 停止准备中的提交并注销本服务的处理器 | 无参数 | `void`。已有任务继续由 Runner 管理 | `service.close()` |

任务受理后，`invoke` 因取消返回的 `error.ext.receipt` 可传给 `inspect`。传入 `idempotencyKey` 时，中止信号只结束本次等待，其他调用方仍可等同一个任务。要停止共享任务，请显式调用 `cancel`。省略键时，中止等待也会请求取消任务。

#### 请求、上下文与回执

| 对象 | 字段 | 说明 |
| --- | --- | --- |
| `ToolServiceContext` | `scope`、`sessionId?`、`signal?` | `scope` 必须来自已认证身份；`sessionId` 是业务会话标识，会随任务保存并传给处理函数；`signal` 用于放弃等待。任务服务忽略调用方传入的 `execution` |
| `ToolSubmitRequest` | `name`、`input`、`idempotencyKey?` | 名称须在启用目录中，输入须通过该工具 Schema；键省略时自动生成 UUID，要断线找回同一操作就自己给稳定键 |
| `ToolReceipt` | `id`, `key`, `revision` | `inspect`/`cancel` 必须传完整回执；服务用它核对主体、服务和执行编号。`find` 只收幂等键 |
| `ToolRun` | `receipt`、`status`、`output?`、`failure?`、`events`、`next` | Runner 状态的投影。`next` 是下一页事件游标；提交返回空事件和 `0` |
| `inspect` 的 `options.after` | 整数 0–100000 | 读取序号大于游标的一页，最多 100 条，返回新的 `next` |

同一幂等键在清理后可生成新任务。完整保存 `revision`，旧回执或缺少该字段的回执不能续查、取消。需要恢复时，用 `find` 找回并核对当前任务。仅外部投影模式下，查询和取消返回真实状态及 `eventsAvailable: false`，事件列表为空。

#### 服务工厂参数

| 字段 | 必填或默认值 | 作用 |
| --- | --- | --- |
| `id` | 必填，1–60 个字母、数字、下划线、点或连字符 | 形成 Runner 任务类型 `hai.tools.<id>.v1`；同一服务各节点必须一致 |
| `runner` | 必填 | 已初始化的 Runner；服务不负责它的生命周期 |
| `createTools` | 必填 | 接收可信上下文，返回 `RunnerToolSet`（`tools`、可选 `groups`、`environments`）。提交和执行各调用一次，执行节点用真实 Runner 上下文重建工具集 |
| `enabled` | 必填 | `ToolSelection` 或上下文函数。`groups` 与 `tools` 取并集，再删除 `exclude`；`{}` 表示全部停用。只影响目录和可提交范围，不替代授权 |
| `authorize` | 必填 | 接收 `{ context, name, input, phase }`，`phase` 为 `submit` 或 `execute`。两个阶段都返回真才执行；执行阶段的信号带该工具的截止时间 |
| `runTimeoutMs` | `300000` 毫秒，1–86400000 | 请求准备和执行各自的上限；超时返回 `TIMEOUT` |
| `queueTimeoutMs` | `300000` 毫秒，1–86400000 | Runner 排队期限，超时由 Runner 记为 `queue-timeout` |

`RunnerToolSet` 的 `environments` 将工具名映射到 Runner 环境 ID。有环境的工具使用 `capacityClass: 'tool'`，容器资源计入 `toolCapacity`。其余工具在宿主 Node 进程执行，使用 `capacityClass: 'host-tool'` 与 `hostToolMaxRunning`，因此 ACP 工作进程占用普通额度时仍可调用宿主工具。执行节点继续复核启用范围、环境能力和授权。

`invoke()` 等待期间只查询状态，状态不变时在 40～250 毫秒内退避。失败终态才读取工具错误事件。需要进度时调用 `inspect()`。

#### 目录、授权与失败

- **目录不等于授权。** `catalog()` 只列出按 `enabled` 和当前主体生成的定义；真正能否执行由 `authorize` 在两个阶段决定。按用户隐藏工具时，在 `createTools` 或 `enabled` 里筛选。
- **业务失败与调用失败分开。** `success: false` 表示这次 API 调用失败（参数、授权、冲突、超时等）；`success: true` 可能返回 `status: failed` 的任务。失败原因看 `failure`，工具的错误码和安全消息在 `tool-error` 事件里。
- **幂等键就是恢复入口。** 提交前把 `idempotencyKey` 和业务记录绑在一起；响应丢失时用 `find(key, context)` 找回，不要换新键重复提交。执行器只认该主体和服务下的键。
- **取消是请求，不是保证立即停止。** 排队任务直接 `cancelled`；运行中的先 `cancelling`，处理器应响应 `context.signal` 尽快退出。已经发生的业务写入按业务规则核对。

| `status` | 调用方该做什么 |
| --- | --- |
| `queued`、`running`、`cancelling` | 保存回执继续查；取消中可能仍在清理 |
| `succeeded` | 读取 `output`；工具无返回值时为 JSON `null` |
| `failed`、`cancelled`、`unknown` | 查 `failure` 和事件；`unknown` 表示 Runner 无法确认结果，重试前先核对业务效果 |

<a id="agent-workbench"></a>

#### 场景：把工具接给 ACP/Agent 工作台

agent 应用用一个服务承载全部工作台工具（[实现](../../../apps/agent/src/lib/server/tool-host.ts)）：

- `createTools` 合并 `tools.createArtifactTools`、`ai.tools.createBuiltinTools`、`toolsRunner.createJobTools` 和 MCP 工具；每类工具自带分组。
- `enabled` 读取 `workbench.selection`（groups/tools/exclude 并集），`authorize` 复核登录主体与工具名。
- `runTimeoutMs` 设为 `1200000`，因为视频编排等工具会持续较长时间。
- 对外只暴露三组操作：`catalog(scope)`、`submit(...)`、`inspect/find/cancel(receipt)`；`toolHost` 不保存任务，只把 `ToolRun` 投影成页面需要的字段。

ACP 会话里的 agent 通过 MCP broker 调工具，broker 把 MCP 调用转成 `service.invoke()`（[受管 ACP](../development/ai-acp.md) · [MCP 服务](ai.md#mcp)）。因此工具调用和手动工作台共用同一套 Runner 任务、额度与保留期：

```ts
import type { ToolService } from '@h-ai/tools-runner'
import type { ToolSubmitRequest } from '@h-ai/tools/server'

// service 是启动时 createService 得到的实例；scope 来自已认证身份。
async function submitFromWorkbench(service: ToolService, scope: { tenantId: string, userId: string }, taskId: string, name: string, input: unknown) {
  const request: ToolSubmitRequest = { name, input, idempotencyKey: taskId }
  const submitted = await service.submit(request, { scope })
  if (!submitted.success)
    return submitted
  // 页面先用回执轮询；断线后用 receipt 或 find(taskId) 续查。
  return service.inspect(submitted.data.receipt, { scope })
}
```

<a id="job-tools"></a>

### 在容器中处理文档与网页：`toolsRunner.createJobTools`

**什么时候用**：需要固定镜像提供系统依赖（Python、LibreOffice、OCR、浏览器、HyperFrames），或要把不可信文件交给隔离环境。**什么时候不用**：纯 Node 函数能完成的工作；直接 `tools.define` 即可。

在服务的 `createTools(context)` 里调用作业工厂。应用传文件 ID，宿主读取文件，Runner 启动已登记的环境；处理器用 `execution.start` 启动固定命令，读回文字或产物。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createJobTools(options)` | 为已绑定的 Runner 环境创建容器作业工具 | `options: JobToolOptions`，必填 `context`、`files`、`runner`、`environments`；联网作业另需 `browserProxy` | `RunnerToolSet`。没有配置对应环境键（或联网作业缺代理）时不生成该工具 | `toolsRunner.createJobTools({ context, files, runner, environments: { documents: 'docs-offline' } })` |
| `toolsRunner.runDocumentJob(input)` | 在已受理的离线 Runner 执行中运行固定文档作业 | `DocumentJobInput`，需要真实的 `context`、已授权文件 `source: { name, base64 }`、`operation`，OCR 可选 `language`，默认 `eng` | `Promise<HaiResult<DocumentJobResult>>`。容器关闭后返回 `{ text }` 或待发布的 `{ artifact: { name, base64, mediaType } }` | `await toolsRunner.runDocumentJob({ context, operation: 'documents.extract', source })` |

`runDocumentJob()` 支持 `documents.extract`、`office.convert`、`office.recalculate`、`ocr.recognize`。在已有 Runner 处理器中，先核对离线环境能力和文件归属，再将处理器收到的执行上下文与已批准的文件传入。调用方负责检查结果和发布文件。需要从工具目录提交任务时使用 `createJobTools()`。

##### 环境绑定

| 环境键 | 工具名 | Runner 能力 | 网络策略 |
| --- | --- | --- | --- |
| `documents` | `documents_extract`、`documents_generate` | `documents.extract`、`documents.generate` | `offline` |
| `office` | `office_convert`、`office_recalculate` | `office.convert`、`office.recalculate` | `offline` |
| `ocr` | `ocr_recognize` | `ocr.recognize` | `offline` |
| `browser` | `browser_navigate` | `browser.navigate` | `internal`，经受控代理 |
| `web` | `web_capture` | `web.capture` | `internal`，经受控代理 |
| `preview` | `preview_build` | `preview.build` | `offline` |
| `video` | `video_render` | `video.render` | `offline` |

启用工具组时，请使用 `createJobTools` 返回的 `groups[].id`。`documents` 组汇总已绑定的 `documents`、`office`、`ocr` 环境工具，`web` 组汇总 `browser`、`web`、`preview` 环境工具，视频仍属于 `video` 组。 联网工具要传部署控制的 HTTP IPv4 代理（`http://地址:端口`，拒绝本机、链路本地和组播地址）；URL 最多 2048 个 Unicode 字符，必须是 HTTPS、ASCII DNS 域名和默认端口。[Runner 环境配置](../configuration/runner.md#容器引擎与环境) · [镜像、代理、资源和输入限制](../../../packages/tools/jobs/README.md#配置)

##### 文件和产物契约

- `files.read({ scope, sessionId, signal }, { id })` 返回文件字节；宿主必须按当前主体和会话核对归属。
- 单文件输入或产物上限 50 MiB；容器输入总量还受 `scratchMiB` 限制。容器内只接受普通文件，不跟随符号链接。
- 产物先写入宿主存储，成功后任务输出只保存引用（`id`、`title`、`kind`、`mediaType`、`version`），大字节不进入 Runner 结果。
- 产物 ID 由 `execution.id + 文件名` 派生，同一任务重试得到相同 ID；发布发生在容器清理确认之后，避免“产物已发布、容器却没清掉”。

<a id="managed-job-example"></a>

#### 场景：提交文件 ID，读回容器提取的文字

在 Node 26 示例项目中安装依赖，保存为 `managed-example.mts`。在框架仓库根目录构建 documents 镜像，再在示例项目中运行；已有本机镜像时可直接取其 ID。[独立作业镜像和准备步骤](../../../packages/tools/jobs/README.md#quick-start)

```sh
# 示例项目安装依赖；SQLite 驱动需要允许安装原生绑定。
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner
```

```sh
# 框架仓库根目录：构建本机 documents 镜像。
podman build -f packages/tools/jobs/documents/Dockerfile \
  -t localhost/hai-tools-documents:local packages/tools/jobs
```

```sh
# 回到示例项目：取镜像 ID 并运行。
image_id=$(podman image inspect localhost/hai-tools-documents:local --format '{{.Id}}')
node managed-example.mts "sha256:${image_id#sha256:}"
```

<!-- example: tools-managed-job -->

```ts
import type { HaiResult } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { HaiToolsError } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

const image = process.argv[2]
if (!image)
  throw new Error('Pass the local documents image ID with its sha256: prefix.')

const jobRunner = runner.create()
const scope = { tenantId: 'demo', userId: 'alice' }
const file = {
  id: 'release-checklist',
  name: 'checklist.txt',
  mediaType: 'text/plain',
  data: new TextEncoder().encode('Release checklist'),
}
const canRead = (caller: RunnerScope) => caller.tenantId === scope.tenantId && caller.userId === scope.userId
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    if (context.signal?.aborted)
      return core.err(HaiToolsError.CANCELLED, 'File read cancelled')
    return canRead(context.scope) && id === file.id
      ? core.ok(file)
      : core.err(HaiToolsError.FORBIDDEN, 'File access denied')
  },
  async publish() {
    return core.err(HaiToolsError.FORBIDDEN, 'This text-only example does not publish files')
  },
}

// SQLite 内存库保存本次运行的任务。初始化失败时 value 抛出对应错误。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // 启动可执行任务的 Podman Runner，并登记 docs-offline 环境。初始化失败会停止示例。
  value(await jobRunner.init({
    engine: 'podman',
    nodeId: 'documents-demo',
    environments: [{
      id: 'docs-offline',
      image,
      capabilities: ['documents.extract'],
      networkPolicy: 'offline',
      resources: { cpu: 0.5, memoryMiB: 192, pids: 32, scratchMiB: 24 },
    }],
  }))

  // 只启用 documents_extract。创建成功得到服务，配置或登记失败时 value 抛出错误。
  const service = value(toolsRunner.createService({
    id: 'checklist',
    runner: jobRunner,
    enabled: { tools: ['documents_extract'] },
    authorize: ({ context, name }) => name === 'documents_extract' && canRead(context.scope),
    // 将 documents 作业类别绑定到 docs-offline，返回不含运行记录的工具集。
    createTools: context => toolsRunner.createJobTools({
      context,
      files,
      runner: jobRunner,
      environments: { documents: 'docs-offline' },
    }),
  }))
  try {
    // 提交文件 ID 并等待结果。成功得到 { text: 'Release checklist' }，读权限或作业失败时抛出对应错误。
    const result = value(await service.invoke({
      name: 'documents_extract',
      input: { fileId: file.id },
    }, { scope }))
    process.stdout.write(JSON.stringify(result) + '\n')
  }
  finally {
    // 注销此服务的处理器，返回 void。
    service.close()
  }
}
finally {
  try {
    // 关闭 Runner 并等待资源回收。成功无业务数据，清理失败会抛出错误。
    value(await jobRunner.close())
  }
  finally {
    // 即使 Runner 关闭失败，也释放演示数据库。成功无业务数据。
    value(await reldb.close())
  }
}
```

结果为 `{"text":"Release checklist"}`。任务参数只包含 `fileId`；执行时 `files.read()` 返回示例文本，Runner 将其提供给离线容器。把 `fileId` 改成 `missing-file` 时，宿主回调拒绝，`invoke()` 返回 `FORBIDDEN`。[数据与保留期](../data/tools-runner.md#size-and-retention) · [各作业的输入、输出和错误示例](../../../packages/tools/jobs/README.md#job-operations)

<a id="从项目构建网页预览"></a>
<a id="web-preview"></a>

#### 场景：从项目构建网页预览

沿用上面的服务结构，把文档环境换成预览环境，再提交 ZIP 引用：

| 需要准备 | 本例中的值 |
| --- | --- |
| Runner 环境 | `preview-local`，能力 `preview.build`，预览镜像，`offline` |
| 工厂环境映射 | `environments: { preview: 'preview-local' }` |
| 启用与授权 | `enabled: { tools: ['preview_build'] }`，授权放行可信主体 |
| 文件 | 宿主用 `uploaded-project` 指向已授权的 ZIP；`files.publish()` 保存 HTML |

<!-- example: tools-web-preview -->

```ts
// service、scope 和 value 沿用上一个示例。
// 成功时 data.artifacts 含一个 kind 为 html 的引用。资源拒绝或构建失败时 value 抛出对应错误。
const preview = value(await service.invoke({
  name: 'preview_build',
  input: { fileId: 'uploaded-project' },
}, { scope }))
process.stdout.write(`${JSON.stringify(preview)}\n`)
```

ZIP 根目录须有 `index.html`；用返回的 `artifacts[0].id` 从宿主取回 `text/html` 产物。[准备 ZIP 并生成 HTML](../../../packages/tools/jobs/README.md#构建多文件网页预览)

<a id="从网址生成可编辑介绍视频"></a>
<a id="website-video"></a>

#### 场景：嵌套编排——从网址生成可编辑视频

AI 层的 `ai.tools.createBuiltinTools({ context, files, executeJob? })` 会登记 `website_video`，前提是宿主提供 `executeJob`。agent 应用把 `executeJob` 限定为同一个工具服务的 `web_capture`、`video_render` 调用，于是形成两层任务：

```text
website_video（外层工具任务，普通额度，在宿主 Node 进程）
   ├─ web_capture  （内层容器作业，工具额度，internal 网络）
   └─ video_render（内层容器作业，工具额度，offline）
```

外层任务负责脚本、分镜、TTS 和工程组装；内层作业只做采集与渲染。这样长流程占用一个普通任务，两个容器作业各自受 `toolMaxRunning`/`toolCapacity` 限制，不会把会话或普通任务挤掉。

输入 HTTPS `url`，可选 `goal`、6–30 秒 `durationSeconds`（默认 15）、画布 `width/height`（默认 1280×720，偶数，16:9/9:16/1:1，最多 1920×1080 总像素）、`language`（默认 zh-CN）、`voice/model/brandColor`。重试可传 `captureId` 复用采集；修改分镜 Markdown 后传 `storyboardId` 并用 `audioIds` 复用未改的配音；工程 ZIP 也可直接交 `video_render` 重渲染。

宿主须确保 `web_capture` 与 `video_render` 在全局选择中实际启用（只选 video 组或只选 website_video 不够）。需要真实 LLM、TTS、web/video 环境和 `browserProxy`；较长流程可把服务 `runTimeoutMs` 设为 `1200000`。

<a id="browser-session"></a>

### 在一个窗口中连续操作 `toolsRunner.createBrowserSessionTools`

`browser_navigate` 仍是单次截图。需要持续操作时，宿主为每个会话创建一次工具句柄，保存在原进程。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createBrowserSessionTools(options)` | 绑定浏览器策略 | `BrowserSessionOptions`，下文列出各字段 | `HaiResult<BrowserSessionTools>`，无效配置被拒绝 | `toolsRunner.createBrowserSessionTools(options)` |
| `session.createTools(context)` | 生成工具 | `RunnerToolServiceContext`，执行时由 Runner 注入任务 | `RunnerToolSet`，其他主体或会话得到空目录 | `session.createTools(context)` |
| `session.close()` | 释放窗口 | 无 | `Promise<HaiResult<void>>`，可重复关闭 | `await session.close()` |

宿主注入认证主体 `scope`、会话 `sessionId`、节点及代次 `owner`、未来 24 小时内的 Unix 毫秒时间 `deadline`、可选取消信号 `signal`、允许的 HTTPS 源 `allowedOrigins` 以及单文件上限 `maxFileBytes`（最多 50 MiB）。在 `open(url, signal)` 中创建隔离的 `BrowserSessionDriver`，由驱动限制每次网络连接、重定向、弹窗和下载。每次业务动作经 `authorize` 复核。驱动实现 `url()`、`perform(action, signal)` 和 `close()`。文件交给宿主的 `publish`，其返回的 `id` 须为相对键。

按序执行，最多 256 次。检查元素时只返回 `ref` 和 `role`。填写或选择只传一次性输入引用，宿主在原进程取值。不要把原值、临时链接或浏览器状态放到参数或事件中。截图使用 PNG，文件结果仅含 `key`、`size`、`mediaType` 和 `sha256`。

| 工具 | 输入 |
| --- | --- |
| `browser_session_open`, `browser_session_navigate` | `{ url }` |
| `browser_inspect`, `browser_screenshot`, `browser_session_close` | `{}` |
| `browser_click`, `browser_wait`, `browser_download` | `{ ref }` |
| `browser_type`, `browser_select` | `{ ref, inputRef }` |

#### 场景：为已授权的业务配置工具服务

```ts
import { toolsRunner, type BrowserSessionOptions, type ToolServiceOptions } from '@h-ai/tools-runner'

export async function bindSession(options: BrowserSessionOptions, host: Pick<ToolServiceOptions, 'runner' | 'id' | 'authorize'>) {
  const created = toolsRunner.createBrowserSessionTools(options)
  if (!created.success) return created
  const session = created.data
  const result = toolsRunner.createService({ ...host, createTools: session.createTools, enabled: { groups: ['browser_session'] } })
  if (!result.success) {
    const cleanup = await session.close()
    return cleanup.success ? result : cleanup
  }
  return { success: true, service: result.data, session }
}
```

为每次调用单独分配幂等键。断线先用原键 `service.find` 和 `service.inspect` 核对，结果不明时不自动点击或重提。到期、取消或驱动异常会使窗口失效。结束时调用 `service.close()`，再检查 `await session.close()` 的结果。重新打开前需新建句柄并重新授权。

## 错误处理

`HaiResult.success` 表示这次调用是否成功；任务本身的状态要看 `ToolRun.status`。错误码来自公开的 `HaiToolsError`：

| 错误 | 常见场景 | 处理 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 名称不在目录、输入不符合 Schema、回执格式错误、`after` 越界 | 修正请求；不要用新键重试 |
| `FORBIDDEN` | 提交或执行阶段授权拒绝、环境能力不匹配、宿主拒绝文件访问 | 检查主体、启用范围、Runner 环境的 `capabilities` 和文件归属 |
| `NOT_FOUND` | 回执与主体/服务/执行编号不匹配 | 用同一主体和服务重新 `find` 或 `inspect` |
| `TIMEOUT` | 请求准备超时、排队或运行超时 | 查 Runner 的 `failure`；确认是否需要调大 `queueTimeoutMs`/`runTimeoutMs` |
| `CANCELLED` | 调用方信号取消，或任务被取消 | 已受理时错误带 `ext.receipt`，按回执查实际状态 |
| `EXECUTION_FAILED` | 工具处理函数抛错、容器作业失败、输出不是合法 JSON | 查任务事件里的 `tool-error` 和 Runner 事件 |

`invoke()` 会等待终态并把失败转成 `HaiResult`；`submit/inspect` 则可能成功返回 `status: failed`。同一服务的各节点要使用相同的服务 ID、启用策略和环境映射；API 节点可设 `executor: false`，执行节点需要唯一且重启稳定的 `nodeId`。停机时先关闭服务，再关闭 Runner，最后关闭 RelDB。
