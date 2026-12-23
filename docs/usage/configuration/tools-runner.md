# @h-ai/tools-runner 配置

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.md)

[最小接入](../function/tools-runner.md#quick-start) · [接口参考](../function/tools-runner.md#api-reference) · [数据结构](../data/tools-runner.md) · [配置项与归属](#configuration-fields)

<a id="configuration-fields"></a>

<a id="configuration-entry"></a>

## 配置入口

Tools Runner 没有自己的配置文件，配置分三层：

| 要设置的内容 | 写在哪 | 谁读取 |
| --- | --- | --- |
| 服务 ID、工具集合、启用范围、授权策略、请求时限 | 应用代码里的 `toolsRunner.createService(...)` 参数 | Tools Runner 在创建服务时校验；提交和执行时重新调用 `createTools`、`enabled`、`authorize` |
| 容器作业绑定哪个 Runner 环境、用哪个出网代理 | `toolsRunner.createJobTools(...)` 的 `environments`、`browserProxy` | 作业工厂生成工具定义和环境映射；执行节点复核环境能力 |
| 任务保存在哪、哪个进程执行、用多少资源 | 宿主的 RelDB 和 Runner 配置（`runner.init`） | Runner 负责排队、领取、容器和保留期 |

应用自己的配置文件（YAML/环境变量）只负责把上述值读出来再传给工厂。典型分工：

```text
config/_runner.yml        → RelDB + Runner（节点、执行角色、环境、容量、保留期）
应用启动代码              → toolsRunner.createService / createJobTools 的参数
应用业务配置              → 工作台启用范围（groups/tools/exclude）、主体来源、文件访问
```

修改服务参数需要重新创建服务（重启对应进程）；修改 Runner 配置需要重启 Runner。两者都改变时先停服务，再停 Runner，然后按“RelDB → Runner → 服务”的顺序启动。

## 配置清单

### 服务工厂参数

| 字段 | 必填或默认值 | 作用 |
| --- | --- | --- |
| `id` | 必填，1–60 个字母、数字、下划线、点或连字符 | 形成 Runner 任务类型 `hai.tools.<id>.v1`；同一服务在各节点必须一致 |
| `runner` | 必填 | 已初始化的 Runner；服务只注册处理器，不管理生命周期 |
| `createTools` | 必填 | 每次调用返回工具集合（`tools`、可选 `groups`、`environments`）；提交和执行都会调用 |
| `enabled` | 必填 | `ToolSelection`（`groups`/`tools`/`exclude`）或按上下文返回它的函数。组和工具取并集再排除；`{}` 表示全部停用 |
| `authorize` | 必填 | `{ context, name, input, phase }`，`phase` 为 `submit` 或 `execute`；两个阶段都返回真才执行 |
| `runTimeoutMs` | `300000` 毫秒，1–86400000 | 请求准备和执行各自的上限 |
| `queueTimeoutMs` | `300000` 毫秒，1–86400000 | Runner 排队期限 |

### 作业环境绑定

`createJobTools` 的 `environments` 左侧是作业类别，右侧是 Runner 环境 ID。没有对应键（或联网作业缺 `browserProxy`）时，该组工具不会出现在目录里。

| 环境键 | 工具 | Runner 环境要求 |
| --- | --- | --- |
| `documents` | `documents_extract`、`documents_generate` | 能力含 `documents.extract` / `documents.generate`，`offline` |
| `office` | `office_convert`、`office_recalculate` | 能力含 `office.convert` / `office.recalculate`，`offline` |
| `ocr` | `ocr_recognize` | 能力含 `ocr.recognize`，`offline` |
| `browser` | `browser_navigate` | 能力含 `browser.navigate`，`internal`，需要 `browserProxy` |
| `web` | `web_capture` | 能力含 `web.capture`，`internal`，需要 `browserProxy` |
| `preview` | `preview_build` | 能力含 `preview.build`，`offline` |
| `video` | `video_render` | 能力含 `video.render`，`offline` |

`browserProxy` 只接受 `http://IPv4:端口`，且拒绝 `0.0.0.0`、回环、组播、链路本地地址。网页 URL 最多 2048 个 Unicode 字符，必须 HTTPS、ASCII DNS 域名、默认端口，并拒绝 `localhost` 等本地后缀。

### Runner 侧必须匹配的配置

作业工具依赖 Runner 的节点和环境，以下字段必须两端一致或满足能力要求：

| Runner 配置 | 与 Tools Runner 的关系 |
| --- | --- |
| `executor` | API 节点设 `false` 只提交；执行节点设 `true` 才能领取工具任务 |
| `nodeId` | 执行节点唯一且重启稳定，便于核验 `unknown` 任务 |
| `environments[].id` | 与 `createJobTools.environments` 的右侧值一致 |
| `environments[].image` | 固定镜像 ID；文档/Office/OCR/网页/预览/视频镜像见 [作业镜像](../../../packages/tools/jobs/README.md#镜像清单) |
| `environments[].capabilities` | 必须包含对应工具的操作名，否则执行阶段返回 `FORBIDDEN` |
| `environments[].networkPolicy` | 文档类 `offline`；`web`/`browser` 用 `internal` 并配置网络名 |
| `environments[].resources` | 单个作业的容器上限；工具作业按 `capacityClass: 'tool'` 计入 `toolCapacity` |
| `hostToolMaxRunning` | 宿主工具每执行节点的并发上限，独立于普通任务和容器工具 |
| `toolCapacity`、`toolMaxRunning` | 工具任务的节点总额度和并发数；一个环境资源超过额度时任务永远领不到 |
| `capacity`、`maxRunning` | 普通 Runner 任务（如 ACP Worker）使用这份额度 |
| `retentionMs` | 已结算工具任务、事件和幂等键的保留期 |
| `leaseMs`、`pollMs` | 工具任务的租约与执行节点轮询间隔 |

完整字段见 [Runner 配置](runner.md#configuration-fields)、[容器环境](runner.md#容器引擎与环境) 和 [工具额度](runner.md#工具任务资源)。

<a id="configuration-examples"></a>

## 配置示例

<a id="local-service"></a>

### 在本机运行求和服务

不需要 YAML：Runner 用默认 SQLite 内存库和默认额度，服务用工厂参数定义。下面的 `sum`、`service` 沿用[最小接入](../function/tools-runner.md#service-example)的定义。

```ts
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { toolsRunner } from '@h-ai/tools-runner'

await reldb.init({ type: 'sqlite', database: ':memory:' })
await runner.init({ nodeId: 'sum-demo' }) // executor 默认 true
const service = toolsRunner.createService({
  id: 'sum-demo',
  runner,
  createTools: () => ({ tools: [sum] }),
  enabled: { tools: ['sum'] },
  authorize: ({ context, name }) => context.scope.tenantId === 'demo' && name === 'sum',
})
```

`catalog()` 应返回 `sum`；`invoke({ name: 'sum', input: { a: 2, b: 3 } })` 得到 `5`。未初始化 RelDB 或 Runner 时服务创建失败，按返回的错误码修正。

<a id="job-environments"></a>

### 给 agent 工作台开启文档、网页和视频工具

**Runner 配置**（`config/_runner.yml`，执行节点）：

```yaml schema=@h-ai/runner:RunnerConfigSchema
nodeId: agent-worker-1
executor: true
engine: podman
toolCapacity: { cpu: 2, memoryMiB: 2048, pids: 256, scratchMiB: 2048 }
toolMaxRunning: 4
environments:
  - id: docs-offline
    image: sha256:0000000000000000000000000000000000000000000000000000000000000000
    capabilities: [documents.extract, documents.generate, office.convert, office.recalculate, ocr.recognize]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: preview-offline
    image: sha256:1111111111111111111111111111111111111111111111111111111111111111
    capabilities: [preview.build]
    networkPolicy: offline
    resources: { cpu: 1, memoryMiB: 512, pids: 64, scratchMiB: 64 }
  - id: web-internal
    image: sha256:2222222222222222222222222222222222222222222222222222222222222222
    capabilities: [web.capture, browser.navigate, video.render]
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 2, memoryMiB: 1024, pids: 256, scratchMiB: 256 }
```

镜像占位值换成各自的本机 ID。API 节点使用同一份 `environments`，把 `executor` 设为 `false`。

**agent 应用配置**（`config/_agent.yml`）：

```yaml
workbench:
  tools: ${HAI_AGENT_WORKBENCH_TOOLS:true}
  selection:
    groups: [documents, web, video]
  environments:
    documents: docs-offline
    office: docs-offline
    ocr: docs-offline
    preview: preview-offline
    web: web-internal
    browser: web-internal
    video: web-internal
  browserProxy: ${HAI_AGENT_WORKBENCH_BROWSERPROXY}
```

`workbench.environments` 的值要与 Runner 的 `environments[].id` 一致；联网工具需要部署提供 `HAI_AGENT_WORKBENCH_BROWSERPROXY`（`http://IPv4:端口`）。

**工厂装配**（应用代码）：下面的 `workbench`、`allowed`、`files` 由应用配置和文件实现提供，完整装配见[工作台场景](../function/tools-runner.md#agent-workbench)。

```ts
import { toolsRunner } from '@h-ai/tools-runner'

const service = toolsRunner.createService({
  id: 'agent',
  runner,
  createTools: context => toolsRunner.createJobTools({
    context,
    files,
    runner,
    environments: workbench.environments,
    browserProxy: workbench.browserProxy,
  }),
  enabled: () => workbench.selection,
  authorize: ({ context, name }) => allowed(context, name),
  runTimeoutMs: 1_200_000,
})
```

**如何确认**：`catalog({ scope })` 应出现选中的工具（例如 `documents_extract`、`preview_build`、`web_capture`）；提交 `documents_extract` 后状态依次为 `queued → running → succeeded`，`output` 含提取文字。没有出现工具时依次检查：`workbench.selection`、`environments` 键是否匹配、Runner 环境能力是否包含该操作、联网作业是否提供代理。

### 生产多节点

- API 节点：`executor: false`，只提交和查询；必须配置与执行节点相同的 `environments`（提交时校验资源、计算环境哈希）。
- 执行节点：`executor: true`，有容器引擎和镜像；`nodeId` 唯一稳定。
- 所有节点：同一个 RelDB；相同的服务 `id`、`enabled`、`authorize`、`runTimeoutMs`。
- 工具额度按“每个环境的资源 × 期望并行数”配 `toolCapacity`，避免环境资源大于额度导致任务永远排队。
- 停机顺序：`service.close()` → `runner.close()` → `reldb.close()`。

## 生效与核对

1. 重启 Runner 所在的进程，确认 `runner.init` 成功、`runner.isExecutor` 符合角色。
2. 重新创建服务，确认 `createService` 返回成功；失败时按 `HaiToolsError` 修正参数或注册冲突。
3. 调用 `catalog()` 核对工具是否按启用范围出现；启动时可用 `runner.environment(id)` 逐个检查作业环境存在。
4. 提交一条真实工具调用，确认状态到终态；任务一直 `queued` 时检查环境能力/额度，执行失败时看 `tool-error` 事件和 Runner 日志。
5. 多节点时在两个 API 节点分别 `find` 同一幂等键，确认拿到同一回执。
