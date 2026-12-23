# Hai Agent 配置

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小接入](../function/agent.md#quick-start) · [接口参考](../function/agent.md#api-reference) · [数据结构](../data/agent.md)

[Agent 兼容清单](../development/ai-acp.md#agent-compatibility)

<a id="configuration-entry"></a>

## 配置入口

从 `apps/agent` 启动时，应用通过 Core 读取 `./config/_*.yml`，以 Schema 校验后初始化各模块。环境覆盖优先级为进程环境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML。把私有值放在被忽略的本地环境文件或部署 Secret，改动后重启对应节点。单项示例使用应用目录下的文件。 [环境加载](runtime.md) · [完整环境变量示例](../../../apps/agent/.env.example)

| 文件 | 应用默认与生效位置 |
| --- | --- |
| `_core.yml`、`_kit.yml`、`_iam.yml` | Core 提供应用信息、语言与日志。Kit 负责可信代理、访问和按客户端限流，默认每 60 秒 360 次。登录使用 IAM，默认关闭注册。开启本机注册用 `HAI_IAM_REGISTER_ENABLED=true`。应用路由使用 Cookie 和同源保护，`kit.transport` 为 `false`。 [Kit](kit.md) · [IAM](iam.md) |
| `_db.yml`、`_cache.yml`、`_vecdb.yml`、`_storage.yml` | 开发默认 SQLite、内存缓存、LanceDB 和本地文件。生产启动要求 PostgreSQL 或 MySQL，以及 Redis、Qdrant、S3。所有 Web 与执行节点共享这四项。 [RelDB](reldb.md) · [Cache](cache.md) · [VecDB](vecdb.md) · [Storage](storage.md) |
| `_ai.yml` | 默认 `llm: {}`、`acp: {}`。登记实际模型、协议、服务地址和凭据，以及 Agent 适配器、可用模型、Runner 环境。Agent 已启用且登记 `environmentIds` 才出现在工作台。语音、图像、向量检索各自使用已配置的模型场景。 [AI](ai.md) |
| `_runner.yml` | 本地默认 `nodeId: agent-local`、`executor: true`、`engine: podman`、`environments: []`。为作业和 Agent 登记固定镜像、能力、网络和限额。生产每个节点使用唯一且重启稳定的 ID，纯 Web 节点设 `executor: false`。 [Runner](runner.md) |
| `_agent.yml` | 应用自有配置。可用 `HAI_AGENT` JSON 或 `HAI_AGENT_*` 的合法路径覆盖。任务内的模型选择、审批及会话选项属于 [功能操作](../function/agent.md#task-settings)。 |

只关闭工具工作台时，在 `apps/agent/.env.dev.local` 设置 `HAI_AGENT_WORKBENCH_TOOLS=false` 并重启，产物开关保持原值。工作台用 `HAI_AGENT_WORKBENCH_ENVIRONMENTS='{"documents":"docs-offline"}'` 选择已在 Runner 注册的环境。这个 JSON 会替换整个映射，已有其他用途时要一并保留。

<a id="workspace-settings"></a>

## 工作台配置清单

下列路径以 `agent` 为根，即对应 `_agent.yml` 中省略根名的字段。配置 ID 使用 1～100 个字母、数字、下划线、点或连字符。

| 路径 | 类型与条件 | 默认 | 生效方式 |
| --- | --- | --- | --- |
| `agent.tenant` | 配置 ID | `agent` | 参与任务、附件、记忆和 Runner 主体的归属计算。切换后页面读取新租户范围。 |
| `agent.toolUrl` | URL，可选 | 未设置 | 执行容器可达的 MCP Broker 地址。有该地址时，任务设置可查询已启用工具。 |
| `agent.toolPort` | 1024～65535 的整数，可选 | 未设置 | 执行进程监听 Broker 的端口。启动 Broker 还需 `toolUrl`、`runner.executor` 和 `workbench.tools`。 |
| `agent.tools` | 对象数组，最多 32 项 | `[]` | 已审批的外部 MCP 工具映射。同一目录供手动工具和 Agent 使用。 |
| `agent.tools[].id` | 必填，1～50 字符，字母开头，其余为字母、数字、下划线或连字符 | 无 | 产生目录名称 `mcp_<id>`。 |
| `agent.tools[].serviceId` / `.tool` | 必填的已登记 MCP 服务 ID / 1～128 字符的原工具名 | 无 | 服务端按该映射调用外部工具。 |
| `agent.tools[].description` / `.inputSchema` | 必填，最多 500 字符的说明 / JSON Schema 对象 | 无 | 目录显示说明，提交按 Schema 校验。 |
| `agent.tools[].fileArguments` | 字符串数组，最多 8 项 | `[]` | 指明要按私有资源 UUID 核对归属的参数。 |
| `agent.workbench.artifacts` | 布尔 | `true` | 控制产物工作台、受管产物读写和依赖应用产物的内置工具。 |
| `agent.workbench.tools` | 布尔 | `true` | 控制工具工作台与可调用工具。 |
| `agent.workbench.selection.groups` / `.tools` / `.exclude` | 各为配置 ID 数组，最多 128 项 | 省略整个 `selection` 时取 `documents,image,audio,web,video,analysis,mcp` 组 | 组和具体工具名取并集，再应用排除。显式 `selection: {}` 停用所有工具。 |
| `agent.workbench.environments` | 对象。`documents/office/ocr/browser/web/preview/video` 各填已登记的 Runner 环境 ID | `{}` | 缺对应环境的容器工具不出列。Office 和 OCR 归 `documents`，浏览器和预览归 `web`。 |
| `agent.workbench.browserProxy` | URL，最多 2048 字符。网页/浏览器作业另校验 `http://点分十进制IPv4:端口` 和根路径、可用网段 | 未设置 | 可信宿主代理。网页或浏览器工具同时需要有效环境和代理。 |
| `agent.skills` | 对象数组，最多 24 项 | `[]` | 输入栏可选技能。 |
| `agent.skills[].id` / `.title` / `.content` | 必填的配置 ID、展示名称、最多 8000 字符的正文 | 无 | 轮次只装配用户选中的技能。 |
| `agent.projects` | 对象数组，最多 30 项 | `[]` | 工作区快照和独立分支发布的登记清单。 |
| `agent.projects[].id` / `.title` / `.directory` | 必填的配置 ID、展示名称、可信 Git 仓库目录 | 无 | 应用按项目 ID 读取已登记目录。部署填写绝对路径并给进程只读访问。 |
| `agent.projects[].revision` / `.remote` | Git ref / 可选的已登记远端 | `refs/heads/main` / 未设置 | 从该 ref 构建快照。发布需要远端和发布权限。 |
| `agent.projects[].readers` / `.publishers` | IAM 用户名数组，`readers` 至少一项 | `readers` 必填 / `publishers: []` | 读者可选项目。发布者还须同时在读者列表中。 |

使用独立 Web、Runner API 和 Worker 时，在各节点设置 `HAI_AGENT_RUNNERAPI`。Web 填 `{"role":"web","origin":"http://runner-api:3000","token":"<服务令牌>"}`，API 填 `{"role":"api","token":"<同一服务令牌>"}`，Worker 填 `{"role":"worker"}`。令牌为 32～256 位字母、数字、下划线或连字符。仅 Worker 开启 `runner.executor`。可选 `HAI_AGENT_CONTAINERTESTS` JSON 用 `agentId` 和 `environmentId` 绑定管理员可用的容器测试环境。默认略去两项，在本进程提供工作区 API。 [可直接启动的配置与部署图](../../../apps/agent/deploy/README.md)

<a id="enable-agent"></a>

## 场景：为工作台登记一个发布评审 Agent

先用本地数据启动和登录，再接入实际模型。不配置模型时，仍可验证登录、任务历史和已启用的独立资源界面。要跑第一轮，从仓库根构建 Agent 镜像并记录输出中的 `imageId`。安装执行主机需要的容器引擎，给它准备能访问模型网关的私有网络。 [镜像构建](../../../packages/ai/models/agents/README.md) · [工作台启动](../function/agent.md#quick-start)

```bash
pnpm --filter @h-ai/ai agent:build codex-acp
```

将示例两个文件中的 `sha256:333…` 都替换为同一个固定镜像 ID。`agent-internal` 填实际容器网络，`release-agent` 作为环境 ID 在两份配置对应。

```yaml schema=@h-ai/runner:RunnerConfigSchema
# apps/agent/config/_runner.yml
nodeId: agent-local
executor: true
engine: podman
environments:
  - id: release-agent
    image: sha256:3333333333333333333333333333333333333333333333333333333333333333
    capabilities: []
    networkPolicy: internal
    network: agent-internal
    resources: { cpu: 1, memoryMiB: 1024, pids: 256, scratchMiB: 512 }
```

将 `your-responses-model` 与 `baseUrl` 换成实际 Responses 模型和地址。`MODEL_API_KEY` 由当前节点的私有环境注入。

```yaml schema=@h-ai/ai:AIConfigSchema
# apps/agent/config/_ai.yml
llm:
  models:
    - id: release-model
      model: your-responses-model
      protocol: responses
      baseUrl: https://models.example.invalid/v1
      apiKey: ${MODEL_API_KEY}
acp:
  agents:
    - id: release-review
      name: 发布评审助手
      mode: builtin-service
      adapter: codex
      image: sha256:3333333333333333333333333333333333333333333333333333333333333333
      modelIds: [release-model]
      defaultModelId: release-model
      environmentIds: [release-agent]
```

重启后新建任务，在「任务设置」选择该 Agent 并预览执行计划。预览应给出 `release-agent` 和 `release-model`。发送短消息确认 Runner 回执和结果。工作台根据当前 Agent 实际上报的数据展示计划、工具、命令和 ACP 会话配置。原生终端日志需要宿主提供 `readTerminal` 回调。 [受管 ACP 交互](../development/ai-acp.md#managed-acp-interactions)

<a id="enable-workbench"></a>

## 场景：仅启用当前部署需要的工具

在 `config/_agent.yml` 的 `workbench` 中选择工具组，并用对应 `environments` 关联真实 Runner 环境。下例先登记有 `documents.extract` 能力的离线 `document-tools` 环境，再显示文档提取和符合条件的分析工具。

```yaml
workbench:
  artifacts: true
  tools: true
  selection:
    groups: [documents, analysis]
  environments:
    documents: document-tools
```

重启后在「工具工作台」查询目录。选择已授权文件并运行文档提取，可跟踪排队、运行和已完成状态。保留产物、暂时关闭工具时将 `workbench.tools` 设为 `false`，原有产物仍可从产物页读取。开启 Agent 工具还需登记 Broker、任务工具白名单及其所需的环境。 [工具容器配置](tools-runner.md) · [操作与产物](../function/agent.md#assets-and-tools)

<a id="production"></a>

## 生产部署核对

- Web 和执行节点使用相同构建、主体范围、共享后端及项目基线。执行节点有容器引擎和受管资源容量，工程发布还需 Git 与限定目标分支的凭据。
- 使用 TLS 反向代理并清理客户端转发头。根据代理拓扑设置 Kit 的信任范围。允许上传时使代理和 Node 的请求体预算覆盖应用限制，例如 `BODY_SIZE_LIMIT=12M`。
- 外部模型密钥放在服务端或限域中继，执行容器使用用途受限的凭据。网页代理由部署方登记，Agent 入参无法改写。 [部署指南](../operations/deployment.md)
