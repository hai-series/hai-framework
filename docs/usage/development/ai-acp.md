# ACP 与 Agent 工作区

订单运营台的助手先只回答公开的取消政策。需要让它读本租户的材料、调用报表工具或持续处理同一个任务时，再用 ACP 建立会话，给每次执行划清文件、工具和权限范围。普通模型调用和政策发布见[模型、流式输出与检索](ai.md)。

<a id="多用户应用的受管调用"></a>
<a id="managed-submission"></a>

## 提交可恢复的对话任务

服务端先初始化 RelDB 与 Runner，再将 Runner 传给 `ai.init(config, { runner })`，每步检查 `success`。登记示例所用的 `orders-assistant` 和实际执行环境。API 节点与执行节点使用相同的环境定义和共享数据库。只负责 HTTP 的节点可设 Runner `executor: false`。

把代码放在服务端。宿主从已认证会话取得 `tenantId`、`userId`，并随业务会话和轮次保存各自稳定的请求键。此处的助手只使用获准发布的政策。带私有资料、工具或项目的请求需另外配置应用策略。

```ts
import { ai } from '@h-ai/ai'

export async function submitPolicyReview(
  identity: { tenantId: string, userId: string },
  sessionKey: string,
  turnKey: string,
) {
  const scoped = ai.acp.scoped(identity)
  // 按已验证的身份创建可恢复会话。sessionKey 由应用保存，以便重试同一次创建。
  const opened = await scoped.sessions.create(
    { agentId: 'orders-assistant', execution: { mode: 'auto' } },
    { idempotencyKey: sessionKey },
  )
  if (!opened.success)
    return opened

  const session = opened.data
  // 应用为这一轮保存 turnKey。成功是任务受理，还要查询业务结果。
  const accepted = await session.submit({
    prompt: 'Summarize the published order cancellation policy.',
    idempotencyKey: turnKey,
  })
  if (!accepted.success)
    return accepted

  return { success: true, data: { sessionId: session.id, taskId: accepted.data.taskId } } as const
}
```

如果已取得任务 ID，前端保存最后处理的事件序号，从同一任务续读。如果上一轮的受理回执丢失，使用原会话 ID 和轮次键查回执。开启会话后可用 `session.id` 记录业务会话 ID，并在提交前持久保存。下面的服务器函数可以在另一个 API 节点执行。

```ts
import { ai } from '@h-ai/ai'

export async function recoverEvents(
  identity: { tenantId: string, userId: string },
  sessionId: string,
  turnKey: string,
  lastSequence: number,
) {
  const scoped = ai.acp.scoped(identity)
  // 用原会话和原轮次键找回任务。成功且 data 为 null 时当前未找到，可以稍后再查。
  const receipt = await scoped.tasks.findSubmission(sessionId, turnKey)
  if (!receipt.success || !receipt.data)
    return receipt
  // 从上次已处理的事件序号继续取一页。
  return scoped.tasks.events(receipt.data.taskId, lastSequence, 50)
}
```

刷新页面继续读取。只有显式调用 `scoped.tasks.cancel(taskId)` 才提交停止请求，随后查询终态并核对已发生的业务副作用。停机先结束请求，再按 AI、Runner、基础模块的顺序关闭。 [ACP 会话与任务 API](../function/ai.md) · [执行状态与保留期](../function/runner.md)

<a id="按用户划分工作区"></a>
<a id="agent-workspace"></a>

## 为资料、文件和工具划定访问范围

| 需要什么 | 执行方式 |
| --- | --- |
| 给多人解释同一份公开政策 | 只有满足共享准入的 Agent 和请求才使用 `shared` |
| 同一用户持续处理多条普通任务 | `user` 按用户和启动配置复用 Worker |
| 写入工作区或运行单独的工程任务 | `task` 使用独占 Worker，明确授予对应工作区和工具 |
| 允许框架按部署规则挑选 | `auto`，使用 `scoped.plan(input)` 预览实际模式 |

下例接入服务端的计划预览接口。应用从当前用户获准使用的工作区读取 `workspaceId`，成功后向操作者展示实际计划。

```ts
import { ai } from '@h-ai/ai'

export function previewPolicyTask(
  identity: { tenantId: string, userId: string },
  workspaceId: string,
) {
  // 用本次任务实际的工作区和模式试算。结果不创建任务，也不替代提交时验权。
  return ai.acp.scoped(identity).plan({
    agentId: 'orders-assistant',
    workspaceId,
    execution: { mode: 'task' },
  })
}
```

工作区由可信服务登记，并由 `acpPolicy.allowWorkspace` 检查当前主体。给每个用户登记不同目录或卷，必要时给每次会话创建独立工作树。工作树能分别保留改动，进程和网络的隔离由执行环境负责。需要读取工程时，先按项目 ACL 获取已登记的 Git 快照，补丁通过允许的发布回调保存。向远端发布分支前由用户确认目标及修改。

在订单运营台中，手动报表和 Agent 报表可调用同一个 `toolsRunner.createService()` 实例。该服务复用 Runner 任务与 Storage，前端读执行回执及产物引用。宿主按用户、任务、工具与订单范围逐次验权，工具产物从已授权文件入口下载。 [Agent 工作台的文件、产物与工具](../function/agent.md#assets-and-tools) · [Tools Runner API](../function/tools-runner.md)

<a id="managed-acp-interactions"></a>

## 按实际收到的事件组织交互

在 `tasks.events` 中按顺序处理工具、计划和授权消息。宿主沿用默认正文通道时，同一事件页也会包含文本片段。组件仅显示 Agent 已公布的斜杠命令及配置选项。审批使用当前主体的 `scoped.approvals.respond`。若启用 `interactiveElicitation`，表单和 URL 请求用 `scoped.elicitations.respond` 回复。接受 URL 仅表示同意打开，外部步骤完成须等完成事件。终端日志来自服务端提供的 `acpPolicy.readTerminal`，服务端按主体、会话与终端编号查记录。

对 `delivery: "memory"` 的询问，确认可以路由回原进程再展示。提交后清空敏感输入，交付未确认时让用户重新发起。

<a id="resume-response-text"></a>

### 连接中断后恢复正文

受管 ACP 使用 [Runner 事件交付](../function/runner.md#event-delivery)。`external` 下，对外正文、思考、计划、工具进度、交互通知和制品引用共用一条源事件流，正文优先走 `eventSink`，跳过 `acpPolicy.publishText`。内部 `ready`、会话、授权、私密回答、制品实体和最终结果仍由框架管理。使用已授权的任务回执关联会话，不能用业务作业编号替代 `taskId`。共享 Worker 的作用域不能代替用户鉴权。 [受管 ACP 事件交付与续读](../function/ai.md#acp-event-storage)

从受管任务取得回执后，持久化控制事件按 Runner 的 `sequence` 续读。宿主设置 `acpPolicy.publishText` 时，正文片段通过独立回调发送，按执行代次内的另一个 `sequence` 排序。客户端以回执和执行代次为范围，分别记录两个游标。

Hai Agent 使用 Redis Streams 回放正文。浏览器重连时 EventSource 发送 `Last-Event-ID`，服务端据此补发仍在保留期内的片段。收到 `reset` 时，等 RelDB 中的最终回复归档，再用完整回复替换当前片段。一次 Redis 读取错误会保留已显示的正文，服务端可继续读取。[工作台 SSE 接口](../function/agent.md#acp-workspace) · [正文回放配置与例子](../function/cache.md#redis-replay)

<a id="managed-tool-display"></a>

### 显示已授权的工具结果

可信宿主可实现 `acpPolicy.openToolDisplay`，在已授权的独占文字轮次调用 `publish(tool, content)`。先校验工具、轮次及参数，等待写入结果，再回复这次工具调用。展示事件按序追加到同一个任务。轮次结束时由回调释放引用。 [工作台控件及回执](../function/agent.md#acp-workspace)

<a id="nested-rootless-podman"></a>

## 给获准的工程任务提供独立测试引擎

为 Codex 单轮任务准备 Linux Rootless Podman 节点、支持的 cgroup v2、crun 和专用测试盘。在框架仓库根目录构建专用镜像。

```bash
# 从框架仓库根目录构建固定配方，登记命令返回的 imageId。
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
```

在 API 与 Runner 上登记同一个环境和固定镜像，使用 `podmanStorageSlots` 为节点配置独立挂载的 ext4 或 XFS 文件系统，再由 `acpPolicy.allowNestedPodman` 限定租户、用户、Agent、环境及获准项目。任务显式选择独占 `task`、该环境与工作区权限。先查启动探针、剩余容量、被取消任务的清理和任务结束后的文件回收；结果为 `unknown` 的执行从原节点核验。 [Runner 容器配置](../configuration/runner.md#runner-container) · [镜像与测试前提](../../../packages/ai/models/agents/README.md)

`podman` 变体还提供 Docker CLI 和 Compose 插件。`docker compose` 通过任务内的 Unix Socket 连接专属 Podman。需要先返回回执时，传入 `sessions.create(request, { singleTurn: true, idempotencyKey })`，其中 `request.execution.mode` 为 `task`，再用带幂等键的 `session.submit(request)` 提交唯一一轮。用 `tasks.events` 和 `tasks.get` 跟踪回执，父执行在本轮结束后回收。 [双 Worker Compose 部署与数据通讯](../../../apps/agent/deploy/README.md)

<a id="agent-compatibility"></a>

## 选 Agent 后先验证握手，再验证控件

| 接入 | 配置方式 | 上线要核对 |
| --- | --- | --- |
| Codex | `adapter: codex`，模型使用支持 Responses 的端点 | 会话、授权和实际文件变更 |
| DeepSeek Harness | `adapter: deepseek-harness`，显式配置模型能力与 Chat 网关 | 会话恢复、审批，使用共享模式前单独验收只读条件 |
| Goose | `adapter: goose` 使用受管 stdio，也可连接登记的 HTTP 或 WebSocket 服务 | 远端传输、认证、工具和恢复 |
| 其他 ACP v1 Agent | 本机 `embedded` + `adapter: generic` 时按供应方文档填写 `command`、`args`，远程使用相应的 `custom-service` | 初始化协商、会话生命周期和当前界面需要的事件 |

取镜像清单中的固定版本，在隔离测试项目上分别检查连接、模型回答、工具调用和审批。界面回放用来验证布局、刷新和操作回执。部署所选的 Agent 及真实模型需要再验证命令发布、表单、差异、终端输出和取消。 [固定镜像与测试说明](../../../packages/ai/models/agents/README.md) · [原生 ACP 测试](../../../packages/ai/tests/ai-acp-native.e2e.test.ts) · [工作台浏览器用例](../../../apps/agent/e2e/acp-interactions.spec.ts)
