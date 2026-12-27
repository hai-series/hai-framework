# Hai Agent 数据结构

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小接入](../function/agent.md#quick-start) · [接口参考](../function/agent.md#api-reference) · [配置](../configuration/agent.md)

[ACP 运行与恢复](../development/ai-acp.md)

重新打开任务时，网页用任务 ID 找到对话记录，用轮次 ID 核对原提交，再用 Runner 回执续读执行事件。任务、附件、知识库、产物和偏好均按登录主体隔离。应用用 `SHA256(JSON.stringify([tenantId, userId]))` 计算所有者 `owner`。`tenantId` 来自 `agent.tenant`，`userId` 来自已验证的 IAM 会话。

<a id="database"></a>

## 数据库

应用启动时在 RelDB 创建以下 6 张表。开发默认使用 SQLite，生产使用共享 PostgreSQL 或 MySQL。即使关闭产物入口，版本表也会随应用初始化。字段表中的初始值由应用写入。数据库本身只对可空字段使用隐式 `NULL`。

| 表 | 记录 |
| --- | --- |
| `hai_agent_tasks` | 任务标题、执行设置及当前受管会话关联。 |
| `hai_agent_turns` | 用户消息、提交状态、执行回执、最终回复和事件摘要。 |
| `hai_agent_resources` | 附件、知识库、产物和待确认的记忆建议。 |
| `hai_agent_memory_decisions` | 按所属主体和来源记录保存或舍弃决定，避免重放时重复写入。 |
| `hai_agent_resource_versions` | 工作台产物不可变版本的元数据、对象键及校验和。 |
| `hai_agent_preferences` | 当前账号的默认 Agent、模式、语音和记忆选择。 |

### `hai_agent_tasks`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主键 | 否 | 创建任务时由客户端提供 UUID。 | `11111111-1111-4111-8111-111111111111` |
| `owner` | TEXT | 否 | 认证主体的摘要。 | `4b2f…` |
| `updated_at` | BIGINT | 否 | 新建或更新的 Unix 毫秒时间，用于历史列表排序。 | `1796000000000` |
| `acp_id` | TEXT | 是 | 初始 `NULL`，派发时记录受管会话 ID。保存设置或归档可能解除关联。 | `NULL` |
| `data` | JSON | 否 | `id/title/archived/settings/acpId?/acpMode?/generation/carry/startedAt`。初始空标题、未归档、代数 `0`、不携带历史。 | `{"title":"发布说明核对","archived":false}`（节选） |

索引为 `(owner, updated_at)` 和 `(owner, acp_id)`。任务详情省略 `acpId`，重新提交时由服务端解析关联。归档保留任务和轮次，历史列表可切换查看归档记录。

### `hai_agent_turns`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主键 | 否 | 该轮对话的 UUID，也是受管提交幂等键。 | `22222222-2222-4222-8222-222222222222` |
| `owner` | TEXT | 否 | 与任务相同的主体。 | `4b2f…` |
| `task_id` | TEXT | 否 | 已校验归属的任务 ID。 | `11111111-1111-4111-8111-111111111111` |
| `created_at` | BIGINT | 否 | 数据库时钟的 Unix 毫秒时间。 | `1796000000100` |
| `status` | TEXT | 否 | 初始 `submitting`，之后追踪受理、执行和终态。 | `succeeded` |
| `data` | JSON | 否 | `id/task/text/status/startedAt`，以及可选 `receipt/output/plan/estimate/compressed/eventSummary`。内部 `revision` 用于条件更新，`submission` 保存请求指纹、派发期限及受管会话 ID。 | `{"status":"succeeded","output":{"stopReason":"end_turn"}}`（节选） |

按 `(task_id, created_at)` 建索引。任务行事务串行化同一任务的轮次预留，服务端检查所有权和同一 ID 的输入是否一致。预留阶段期限初始为 15 分钟。派发前记录会话关联，派发后按 Runner 保留期核对回执。仍无法确认外部效果的轮次可能显示 `unknown`。

### `hai_agent_resources`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主键 | 否 | 上传、创建或工具发布时产生的 UUID。 | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | 否 | 授权读取、编辑、下载和发布的主体。 | `4b2f…` |
| `kind` | TEXT | 否 | `file`、`knowledge`、`artifact` 或 `memory-proposal`。 | `artifact` |
| `created_at` | BIGINT | 否 | 插入时的 Unix 毫秒时间。 | `1796000000200` |
| `data` | JSON | 否 | `id/kind/title`，按类型保存大小、MIME 类型、当前版本、项目、Git revision 或改动文件等附加字段。 | `{"kind":"artifact","title":"workspace.patch","project":"release"}`（节选） |

索引为 `(owner, kind, created_at)`。文件资源、知识库和产物列表每页最多 100 条，游标是末条记录的时间与 ID。记忆建议确认或舍弃后删除建议记录。知识库删除时清理对应的 Knowledge 集合并删除资源记录。

### `hai_agent_memory_decisions`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主键 | 否 | 建议编号或由所属主体和轮次派生的编号。 | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | 否 | 所属主体。 | `df28…` |
| `state` | TEXT | 否 | 首次决定为 `saving` 或 `discarded`。成功保存后为 `saved`。 | `saved` |
| `attempt` | TEXT | 否 | 本次处理的 UUID。 | `11111111-1111-4111-8111-111111111111` |
| `started_at` | BIGINT | 否 | 数据库记录的开始时间，单位为 Unix 毫秒。 | `1796000000000` |

保存失败时释放本次占用。中断超过 15 分钟后，重试会先按来源核对已有记忆。已处理的来源保留，删除记忆后重放不会自动恢复它。

### `hai_agent_resource_versions`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主键 | 否 | 由资源 ID 和版本组成。 | `33333333-3333-4333-8333-333333333333:2` |
| `owner` | TEXT | 否 | 版本和资源所属主体。 | `4b2f…` |
| `resource_id` | TEXT | 否 | 当前资源行使用的 UUID。 | `33333333-3333-4333-8333-333333333333` |
| `version` | INTEGER | 否 | 首版 `1`，保存成功后加一。 | `2` |
| `created_at` | BIGINT | 否 | 版本创建时间，Unix 毫秒。 | `1796000000300` |
| `data` | JSON | 否 | `{ ref, key, checksum }`，包括该版本的资源元数据、Storage 对象键及内容的 SHA-256 十六进制校验和。 | `{"ref":{"version":2},"key":"agent/…","checksum":"ab34…"}`（脱敏节选） |

`(owner, resource_id, version)` 唯一。保存以 `baseVersion` 核验当前版本，并在同一事务登记版本及更新当前资源。历史接口最多返回最近 100 版；恢复历史版本会加载草稿。应用在能确认对象尚未被引用时清理失败写入的对象。

### `hai_agent_preferences`

| 字段 | 类型 | 可空 | 初始值与用途 | 示例 |
| --- | --- | --- | --- | --- |
| `owner` | TEXT 主键 | 否 | 每个认证主体最多一行。 | `4b2f…` |
| `data` | JSON | 否 | 保存 `agentId/mode/voice/preference/memoryRead/memoryWrite`。首次读取使用空 Agent、`auto`、空音色、空说明、`false` 和 `confirm`；首次保存才写行。 | `{"mode":"auto","memoryRead":false,"memoryWrite":"confirm"}`（节选） |

<a id="cache"></a>

## 缓存与浏览器状态

| 键或键族 | 值与生命周期 |
| --- | --- |
| `hai:kit:ratelimit:{<digest>}` | 1 个限流键族。`digest` 对 `["agent", windowMs, clientKey]` 的 JSON 取 SHA-256，`clientKey` 来自规范化后的受信客户端地址。`{count:1, resetAt:首个请求时间+windowMs}` 开始计数，时间用毫秒。默认窗口 60 秒、360 次，续计保留原 TTL，超额返回 429。生产节点共用 Redis，本地开发可用内存。 |
| `agent_session` | HttpOnly、SameSite=Strict 的 IAM 访问令牌 Cookie。`NODE_ENV` 或 `HAI_CORE_ENV` 任一为 `production` 时启用 Secure，测试开关不豁免。期限由 IAM 回执给出。退出确认后删除。 |
| `agent-active-task` | 当前标签页 `sessionStorage` 中的任务 UUID，刷新后用于重新打开原任务。服务端继续检查归属。 |

默认设置下，受信地址的首个请求在 1796000000000 毫秒到达时，缓存写入以下值。

| 字段 | 类型 | 初始值与用途 | 示例 |
| --- | --- | --- | --- |
| `count` | 正整数 | 首个请求写入 1。相同地址和窗口中的请求递增计数。 | `1` |
| `resetAt` | 整数（Unix 毫秒） | 首个请求时间加上窗口毫秒数。加计数时保留，用于计算剩余等待秒数。 | `1796000060000` |

语言 Cookie `PARAGLIDE_LOCALE` 和 UI 主题由相应框架管理。工具回执复用 Runner，授权规则、原生会话及询问期限由 AI/ACP 管理。 [Runner 数据](runner.md) · [AI 数据](ai.md)

<a id="files"></a>

## 文件与向量

| 数据 | 所有者与入口 |
| --- | --- |
| 附件、项目补丁 | Storage 键 `agent/<owner>/<resourceId>`。上传附件最多 8 MiB。项目预览最多返回前 128,000 字节和 `partial`，可用受权下载取完整补丁。 |
| 有版本的工作台产物 | Storage 键 `agent/<sha256(owner)>/artifacts/<resourceId>/<uuid>`，按版本保存、读取校验和。Markdown、HTML、表格和图表可编辑，正文最多 1 MiB。媒体及其它发布文件上限 50 MiB。 |
| 知识和个人记忆 | 知识集合 `agent_k_<无连字符的知识库 UUID>`，资源表保存所属关系。记忆经 `ai.memory.scoped({ objectId: owner, scope: { app: 'agent' } })` 读写。检索和持久化由 AI 与 VecDB 负责。 |

<a id="events"></a>

## ACP 回执与事件

生产环境以 `hai:agent:response:<receipt>:<generation>` 保存 Redis Stream。每条记录携带递增序号和正文，每个流最多保留 1,024 条，最后一次新写入后保留 1 小时。Redis 配置的 `keyPrefix` 仍作用于这个逻辑键。工作区刷新时读取 RelDB 快照，SSE 用回执、执行代次和两个游标分别恢复控制事件与正文。每页最多 32 条片段。B 按活跃轮次索引发现已完成任务并归档最终回复、图表及最多 100 项事件摘要。归档使用轮次版本比较，浏览器断开后继续进行。

工具命令的退出码为 0 时，整轮任务仍可能失败。按回执核对 Runner 终态、RelDB 归档和外部系统的实际写入。结果未确认前，不要重放写入。

遇到 PostgreSQL `55P03` 时，先看等待锁的语句。后台向量扫描器未能取得 `hai_ai_memory_vector_scan_write_gate` 的锁时，会稍后重新申请。若阻塞的是 `hai_runner_executions`，请按回执[核对任务状态和控制事件](runner.md#event-write-failure)。

| 事件 | 浏览器使用的字段 |
| --- | --- |
| `text`、`thought` | `text`，思考按可选 `messageId` 合并。 |
| `plan`、`plan-removed` | `entries` 中的 `content/status/priority?`，或 `planId/markdown`。 |
| `tool`、`terminal` | 工具 `id/title/kind/status/input/result/content` 按 ID 合并。Diff 内容由 `path/oldText/newText/truncated?` 表示，终端内容用 `terminalId` 关联 `output/exitCode?/signal?/truncated?`。 |
| `approval`、`elicitation` | 授权携带 `approvalId/summary`。询问携带 `id/deadline/mode/message`，另带 `schema` 或 `url`。`elicitation-resolved` 结束等待，URL 完成可另到达 `elicitation-complete`。 |
| `commands`、`config` | `commands` 中的 `name/description/inputHint?`，或可选配置的 `options/editable/revision`。配置与命令跟随当前会话。 |
| `citation`、`artifact`、`usage` | 引用 `id/title/excerpt`、产物 `id/name` 或上下文 `used/size`。 |

<a id="example-data"></a>

以下是 `GET /api/workspace?task=<任务 UUID>&after=10` 的脱敏节选。客户端下次传 `after=11`。`createdAt` 是 Unix 毫秒时间。

```json
{
  "task": { "id": "11111111-1111-4111-8111-111111111111", "title": "发布说明核对" },
  "turns": [{ "id": "22222222-2222-4222-8222-222222222222", "receipt": "execution-id", "status": "running" }],
  "events": [{
    "sequence": 11,
    "createdAt": 1796000000200,
    "data": { "type": "tool", "id": "edit-draft", "status": "completed" }
  }]
}
```
