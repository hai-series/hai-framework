# @h-ai/ai 数据结构

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.md)

[最小接入](../function/ai.md#quick-start) · [接口参考](../function/ai.md#api-reference) · [配置](../configuration/ai.md)

<a id="ai-数据结构"></a>

物流客服应用打开 `user-42` 的 `session-42` 时，用 `ai.context.listSessions("user-42")` 找到会话标题，再用 `ai.llm.getHistory({ objectId: "user-42", sessionId: "session-42" })` 显示已保存的问答。调用 `ai.context` 生成下一轮时，AI 读取该会话的消息、摘要和轮次记录。部署后要恢复对话，需要同时保留会话目录、待恢复的上下文和应用要展示的调用历史。

<a id="data-fields"></a>

`hai_ai_a2a_events` 按任务、执行代次和序号保存事件，`hai_ai_a2a_journal` 记录 `eventCount` 和 `eventBytes`。换代事务移除旧事件，内联旧快照仍可读取。`hai_ai_memory_extractions` 用主体摘要关联当前的提取代次，完成后按代次清理。

PostgreSQL 与 SQLite 的五张 `hai_ai_acp_managed_*` 表使用固定 24 字符 UTC 文本保存 `created_at`、`updated_at`、审批 `deadline`、`receipt.acceptedAt` 和授权 `expires`。MySQL 及其他 AI 表沿用原有存储类型。结构校验不会改写旧记录。

<a id="database"></a>

## 数据库

下表为内置关系库存储最多创建的 **30 张表**。应用提供 `ai.init(config, { storeProvider })` 时，表与数据生命周期由该实现决定。进程内 Store 随 AI 关闭或进程退出释放数据。使用 Mem0 时由 Mem0 保存记忆，内置记忆的七张表不创建。

用全新的 SQLite 和 LanceDB 核对时，内置记忆开启、未配 `a2a`、还没用知识库的服务，`ai.init()` 后能看到 25 张 `hai_ai_` 表。启用 `a2a` 再增加 3 张，第一次 `ai.knowledge.setup()` 再准备 2 张。排查少表时，先按下表的创建条件核对已经启用的能力。

| 表名 | 创建条件 | 保存用途 |
| --- | --- | --- |
| [`hai_ai_chat_records`](#table-hai-ai-chat-records) | AI 初始化 | 查询模型调用的请求、回复和用量。 |
| [`hai_ai_sessions`](#table-hai-ai-sessions) | AI 初始化 | 列出用户的会话。 |
| [`hai_ai_context`](#table-hai-ai-context) | AI 初始化 | 为模型下一轮回复恢复上下文。 |
| [`hai_ai_persona`](#table-hai-ai-persona) | AI 初始化 | 读取用户可选的角色和提示语。 |
| [`hai_ai_llm_models`](#table-hai-ai-llm-models) | AI 初始化 | 运行时登记对话模型。 |
| [`hai_ai_audio_models`](#table-hai-ai-audio-models) | AI 初始化 | 运行时登记语音模型。 |
| [`hai_ai_image_models`](#table-hai-ai-image-models) | AI 初始化 | 运行时登记图片模型。 |
| [`hai_ai_mcp_servers`](#table-hai-ai-mcp-servers) | AI 初始化 | 查允许连接的外部工具服务。 |
| [`hai_ai_retrieval_sources`](#table-hai-ai-retrieval-sources) | AI 初始化 | 查可以从哪里检索资料。 |
| [`hai_ai_memory_extractions`](#table-hai-ai-memory-extractions) | 内置记忆 | 管理 `latestOnly` 提取代次。 |
| [`hai_ai_memory`](#table-hai-ai-memory) | 内置记忆 | 保存跨会话要记住的信息。 |
| [`hai_ai_memory_vector_outbox`](#table-hai-ai-memory-vector-outbox) | 内置记忆 + 事务写锁 | 找出需要补写或清理的记忆向量。 |
| [`hai_ai_memory_vector_namespace`](#table-hai-ai-memory-vector-namespace) | 内置记忆 | 保存当前应用的记忆向量集合归属。 |
| [`hai_ai_memory_vector_scan`](#table-hai-ai-memory-vector-scan) | 内置记忆 | 记住索引巡检上次的进度。 |
| [`hai_ai_memory_write_gate`](#table-hai-ai-memory-write-gate) | 内置记忆 + 事务写锁 | 协调多个节点改写记忆正文。 |
| [`hai_ai_memory_vector_namespace_write_gate`](#table-hai-ai-memory-vector-namespace-write-gate) | 内置记忆 + 事务写锁 | 协调向量集合归属的登记。 |
| [`hai_ai_memory_vector_scan_write_gate`](#table-hai-ai-memory-vector-scan-write-gate) | 内置记忆 + 事务写锁 | 协调索引巡检进度写入。 |
| [`hai_ai_knowledge_documents`](#table-hai-ai-knowledge-documents) | 首次知识库设置或通用向量检索 | 找到知识文档的已发布版本。 |
| [`hai_ai_knowledge_collections`](#table-hai-ai-knowledge-collections) | 首次知识库设置或通用向量检索 | 查知识集合的维度、代次和可见性。 |
| [`hai_ai_a2a_events`](#table-hai-ai-a2a-events) | 配置 a2a | 按执行代次追加事件。 |
| [`hai_ai_a2a_journal`](#table-hai-ai-a2a-journal) | 配置 a2a | 恢复智能体任务进度、事件和消息回执。 |
| [`hai_ai_a2a_contexts`](#table-hai-ai-a2a-contexts) | 配置 a2a | 根据对话编号核对归属。 |
| [`hai_ai_a2a_messages`](#table-hai-ai-a2a-messages) | 配置 a2a | 读取任务中提交的消息。 |
| [`hai_ai_acp_workspaces`](#table-hai-ai-acp-workspaces) | AI 初始化 | 查可以交给智能体处理的项目及仓库。 |
| [`hai_ai_acp_agents`](#table-hai-ai-acp-agents) | AI 初始化 | 查可启动的编码智能体和连接方式。 |
| [`hai_ai_acp_sessions`](#table-hai-ai-acp-sessions) | AI 初始化 | 按会话找项目、原生会话和运行资源。 |
| [`hai_ai_acp_locks`](#table-hai-ai-acp-locks) | AI 初始化 | 避免同时修改同一个会话资源。 |
| [`hai_ai_acp_managed_sessions`](#table-hai-ai-acp-managed-sessions) | AI 初始化 | 将应用会话关联到实际运行的会话。 |
| [`hai_ai_acp_managed_requests`](#table-hai-ai-acp-managed-requests) | AI 初始化 | 核对是不是同一次提交。 |
| [`hai_ai_acp_managed_approvals`](#table-hai-ai-acp-managed-approvals) | AI 初始化 | 找到仍需人工批准的操作。 |
| [`hai_ai_acp_managed_grants`](#table-hai-ai-acp-managed-grants) | AI 初始化 | 查可复用的授权范围和期限。 |
| [`hai_ai_acp_managed_receipts`](#table-hai-ai-acp-managed-receipts) | AI 初始化 | 恢复时核对原调用方和执行者的权限范围。 |

### 主键、索引与类型

每张表以 `id` 为主键。表之间按业务编号关联，由方法核对作用域、版本和状态。带 `version` 的表由 Store 在每次写入时分配版本。除特别标明外，表中的「—」表示数据库没有声明默认值。下面的字段表中，`JSON` 表示业务 JSON，PostgreSQL 使用 `JSONB`，MySQL 使用 `JSON`，SQLite 用 `TEXT` 保存。MySQL 的 `id` 为 `VARCHAR(512)`，可选归属和状态列为 `VARCHAR(255)`；其余后端使用 `TEXT`。

可选列 `object_id`、`session_id`、`status` 和 `ref_id` 各自建索引。同表包含 `object_id` 和 `session_id` 时，再建 `(object_id, session_id)`。记忆向量待办和五张受管 ACP 表还有 `(updated_at, id)`，用于分批处理。索引名使用 `idx_<表名>_<后缀>`，联合索引后缀为 `object_session` 或 `updated_at`。

<a id="example-data"></a>

### 数据库中的记录编号、版本和正文

AI 的多种记录都有 `id`、`version`、`data` 和时间字段，具体业务内容放在 `data` 里。下面是会话记录的字段节选，创建和更新时间均为 Unix 毫秒。

```json
{
  "id": "session-42",
  "version": "6fdb3344-5197-490b-a36d-2d43ce7cc3ba",
  "data": {
    "sessionId": "session-42",
    "objectId": "user-42",
    "title": "Shipping question",
    "createdAt": 1794873600000,
    "updatedAt": 1794873600000
  },
  "object_id": "user-42",
  "created_at": 1794873600000,
  "updated_at": 1794873600000
}
```

此例保存 `user-42` 的 `session-42`。应用更新这条记录时可用 `version` 检查期间是否有人改过它。

<a id="conversations"></a>

### 会话、历史与角色

先用 `object_id` 查会话归属，再按 `session_id` 查正文。同一会话下，请求用量看调用记录，后续生成用上下文快照，角色提示词从 Persona 读取。会话重置会推进上下文代次。应用应通过对应 API 改名、重置或删除，按自身保留期限管理已保存的聊天正文。

<a id="table-hai-ai-chat-records"></a>

#### `hai_ai_chat_records`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `chatcmpl-S42_1794873600000_0` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `request` 保存发给模型的消息，`response` 保存回复、工具调用和用量。 | [业务数据示例](#一次模型调用的历史) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |
| `session_id` | `TEXT` | 是 | — | 所属会话，用于按会话和主体查询。 | `session-42` |

<a id="一次模型调用的历史"></a>

##### 示例 · 一次模型调用的历史

以主体和会话查询这条记录时，`ai.llm.getHistory` 返回已保存的 `ChatRecord`。其中 `request` 和 `response` 是本次模型调用的内容。应用用同一会话 ID 查找标题和当前上下文。

```json
{
  "id": "chatcmpl-S42_1794873600000_0",
  "objectId": "user-42",
  "sessionId": "session-42",
  "request": {
    "model": "example-small",
    "messages": [
      {
        "role": "user",
        "content": "How long does express delivery take?"
      }
    ]
  },
  "response": {
    "content": "Express delivery takes two business days.",
    "finishReason": "stop",
    "usage": {
      "prompt_tokens": 25,
      "completion_tokens": 8,
      "total_tokens": 33
    }
  },
  "createdAt": 1794873600000,
  "duration": 25
}
```

本次请求耗时 25 毫秒，供应商报告消耗 33 个 Token。后端保存首选回复，有工具调用时保存 `response.toolCalls`。供应商没有报告用量时，记录中的三个计数写为 0。

<a id="table-hai-ai-sessions"></a>

#### `hai_ai_sessions`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `<session-key>` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `sessionId` 和 `objectId` 关联会话与用户。`title`、`metadata` 用于展示，`deleted` 阻止删除的会话被旧写入恢复。 | [业务数据示例](#用户的会话列表) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |

<a id="用户的会话列表"></a>

##### 示例 · 用户的会话列表

保存会话归属、标题和时间，让用户下次能找到并重新打开已有对话。

```json
{
  "sessionId": "session-42",
  "objectId": "user-42",
  "title": "Shipping question",
  "createdAt": 1794873600000,
  "updatedAt": 1794873600000
}
```

session-42 属于 user-42，标题是 Shipping question；这里只列目录信息，不包含全部聊天正文。

<a id="table-hai-ai-context"></a>

#### `hai_ai_context`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `<session-key>` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `scope` 标记归属，`messages`、`summaries`、`turns` 保存对话，初始为空数组。`epoch` 标记重置代次，`active` 可记录生成中或待保存的轮次。 | [业务数据示例](#下一次回复要带给模型的上下文) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |
| `session_id` | `TEXT` | 是 | — | 所属会话，用于按会话和主体查询。 | `session-42` |

<a id="下一次回复要带给模型的上下文"></a>

##### 示例 · 下一次回复要带给模型的上下文

保存当前对话使用的消息、摘要和轮次，重启或切换节点后可以继续，并阻止已重置会话被旧写入恢复。

```json
{
  "messages": [],
  "summaries": [],
  "turns": [],
  "epoch": "epoch-42",
  "updatedAt": 1794873600000
}
```

三个空数组表示还没有保存对话内容，epoch-42 标识当前这次会话状态；它不是消息条数。

<a id="table-hai-ai-persona"></a>

#### `hai_ai_persona`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `persona-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `name`、`systemPrompt`、`traits` 保存名称、系统提示和风格，`metadata` 可保存扩展资料。 | [业务数据示例](#可反复选择的-ai-角色) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |

<a id="可反复选择的-ai-角色"></a>

##### 示例 · 可反复选择的 AI 角色

保存应用为某个主体配置的角色提示和风格，开始对话时按权限选用。

```json
{
  "id": "persona-42",
  "objectId": "user-42",
  "name": "Support",
  "systemPrompt": "Explain the shipping policy.",
  "createdAt": 1794873600000,
  "updatedAt": 1794873600000
}
```

persona-42 属于 user-42，名称 Support，提示要求解释配送政策；角色记录本身不会启动模型调用。

<a id="resource-catalogs"></a>

### 运行时资源目录

目录查询按 ID 合并启动配置和数据库登记。配置条目留在配置源中，数据库表只保存运行时登记的条目。通过各目录的 `remove` 删除数据库条目。目录内容可能包含供应商连接凭据，读取权限由应用管理。

<a id="table-hai-ai-llm-models"></a>

#### `hai_ai_llm_models`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `chat-model` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `id` 标识模型，其他字段保存协议、模型名和连接参数。 | [业务数据示例](#运行时登记的对话模型) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="运行时登记的对话模型"></a>

##### 示例 · 运行时登记的对话模型

保存可选对话模型的连接和参数，让多个节点知道相同模型编号对应什么能力。

```json
{
  "id": "chat-model"
}
```

chat-model 是业务选择模型时使用的登记编号；下面省略连接、密钥等字段，不能只凭这个编号连接外部服务。

<a id="table-hai-ai-audio-models"></a>

#### `hai_ai_audio_models`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `audio-model` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 语音转文字或合成模型的配置，含模型 ID 和连接参数。 | [业务数据示例](#运行时登记的语音模型) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="运行时登记的语音模型"></a>

##### 示例 · 运行时登记的语音模型

保存语音识别或合成模型的登记，应用再按操作选择能处理它的模型。

```json
{
  "id": "speech-model"
}
```

speech-model 是示例编号；记录还可包含支持的语音操作和连接参数，此处只展示编号。

<a id="table-hai-ai-image-models"></a>

#### `hai_ai_image_models`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `image-model` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 图片模型 ID、服务连接和默认参数。 | [业务数据示例](#运行时登记的图像模型) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="运行时登记的图像模型"></a>

##### 示例 · 运行时登记的图像模型

保存图像生成或编辑模型的登记，应用用编号选择服务端允许的模型。

```json
{
  "id": "image-model"
}
```

image-model 是可引用的登记编号，不是已经生成的图片，也不保存图片字节。

<a id="table-hai-ai-mcp-servers"></a>

#### `hai_ai_mcp_servers`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `tools-server` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 外部 MCP 服务的连接方式、地址和调用设置。 | [业务数据示例](#允许连接的外部工具服务) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="允许连接的外部工具服务"></a>

##### 示例 · 允许连接的外部工具服务

保存 MCP 服务登记，连接时由服务端使用相应地址、传输方式和认证设置。

```json
{
  "id": "mcp-docs"
}
```

mcp-docs 是服务编号；这里只展示标识，真实凭据不能随工具列表发给客户端或模型。

<a id="table-hai-ai-retrieval-sources"></a>

#### `hai_ai_retrieval_sources`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `support-source` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 检索信源的 ID、类型和连接设置。 | [业务数据示例](#可以从哪里检索资料) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

同一 ID 同时出现在启动配置和数据库时，使用配置中的定义。数据库里的 `__deleted` 标记删除了某条运行时登记。认证信息只供服务端使用。

<a id="可以从哪里检索资料"></a>

##### 示例 · 可以从哪里检索资料

保存检索信源的登记，查询时按选择的信源获取外部资料。

```json
{
  "id": "docs-source"
}
```

docs-source 是一项信源编号，不是已经检索到的正文；实际地址和选项在该信源的完整记录中。

<a id="memory-storage"></a>

### 内置记忆与索引协调

关系记录提交后，向量待办继续补写索引。召回会核对关系记录的当前版本。删除后的记录立即从召回结果移除，剩余向量由同步和巡检清理。写锁表各只有 `id = 1` 的协调行，`marker` 由应用初始化为 `0` 并在事务中翻转。

<a id="table-hai-ai-memory-extractions"></a>

#### `hai_ai_memory_extractions`

`id` 是 `objectId` 的摘要，`data.generation` 标识当前提取。与记忆表共用 `version`、`created_at` 和 `updated_at` 格式。写记忆和完成清理时都要持锁核对代次。中断后，同一主体的新提取可接管旧记录。

<a id="table-hai-ai-memory"></a>

#### `hai_ai_memory`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `memory-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `content`、`type`、`importance` 保存记忆内容、类别和重要度。还可记录作用域、访问次数、向量和向量版本。 | [业务数据示例](#跨对话仍要记住的内容) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |
| `memory_vector_key` | `VARCHAR(512)`（仅 MySQL） | 是 | 从 JSON 生成 | 只为包含向量数组的记录生成索引键。取 `data.vectorId`，缺少时取 `id`。 | `memory-42` |

记忆检索使用关系表当前版本指向的向量。PostgreSQL 用 JSONB GIN 加速作用域查询。MySQL 通过生成列 `memory_vector_key`（`VARCHAR(512)`，可能为空）给向量键建索引。此列从 `data.vectorId` 取值，未分配向量修订 ID 的记录使用记忆业务键 `id`。

<a id="跨对话仍要记住的内容"></a>

##### 示例 · 跨对话仍要记住的内容

保存经应用允许保留的事实或偏好，后续对话可按主体查回相关记忆。

```json
{
  "id": "memory-42",
  "objectId": "user-42",
  "content": "Prefers concise answers",
  "importance": 0.7,
  "createdAt": 1794873600000,
  "lastAccessedAt": 1794873600000,
  "accessCount": 0
}
```

memory-42 记录 user-42 偏好简短回答，重要度0.7、访问次数0；它不同于某次对话的完整消息历史。

<a id="table-hai-ai-memory-vector-outbox"></a>

#### `hai_ai_memory_vector_outbox`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `memory-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `memoryId`、`updatedAt`、`attempts` 记录记忆、调度时间和次数，可选 `token`、`retireUntil`、`cooldown` 记录领取、延期及节流。 | [业务数据示例](#哪些记忆还需要同步到搜索索引) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="哪些记忆还需要同步到搜索索引"></a>

##### 示例 · 哪些记忆还需要同步到搜索索引

记忆正文已更新，但向量库可能暂时失败；这张待办表让节点以后补齐，不丢掉同步任务。

```json
{
  "memoryId": "memory-42",
  "updatedAt": 1794873600000,
  "attempts": 0
}
```

memory-42 正等待同步，attempts:0 表示还没尝试；完成后相应待办才会清理，不能把它当第二份记忆正文。

<a id="table-hai-ai-memory-vector-namespace"></a>

#### `hai_ai_memory_vector_namespace`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `namespace` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `namespace` 和 `owner` 定位应用的专用向量集合。 | [业务数据示例](#这批记忆应写到哪个向量空间) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="这批记忆应写到哪个向量空间"></a>

##### 示例 · 这批记忆应写到哪个向量空间

每个关系库登记一份集合归属，供同一应用的所有服务节点复用。

```json
{
  "namespace": "orders",
  "owner": "688b8ef73cac470fbea1e0bfcbf0eed0"
}
```

此记录对应物理集合 `hai_m_orders_688b8ef73cac470fbea1e0bfcbf0eed0`。即使其他应用使用同名命名空间，其独立关系库也会登记不同的 `owner`。

<a id="table-hai-ai-memory-vector-scan"></a>

#### `hai_ai_memory_vector_scan`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `scan` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 保存集合、游标和领取状态。`updatedAt` 表示下次领取时间或本次领取期限。 | [业务数据示例](#索引巡检上次查到了哪里) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="索引巡检上次查到了哪里"></a>

##### 示例 · 索引巡检上次查到了哪里

后台分批检查索引，记录进度后下次继续，避免每个节点都从头全量扫描。

```json
{
  "updatedAt": 1794873600000,
  "collection": "hai_ai_memory",
  "cursor": "memory-42",
  "leased": true
}
```

collection 是正在检查的集合，cursor 指向继续位置；leased:true 时 updatedAt 是当前处理资格的截止，不是某条记忆的修改时间。

<a id="table-hai-ai-memory-write-gate"></a>

#### `hai_ai_memory_write_gate`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 否 | — | 固定单行主键，初始化插入。 | `1` |
| `marker` | `INTEGER` | 否 | — | 初始写入 `0`，后续在 `0` 和 `1` 之间切换来锁定该行。 | `0` |

<a id="协调记忆写入"></a>

##### 示例 · 协调记忆写入

各节点在事务中锁定同一行，再提交记忆写入。

```json
{
  "id": 1,
  "marker": 0
}
```

只有 id:1 一行，marker:0 是初始标记；它不保存记忆正文，也不是已处理记忆条数。

<a id="table-hai-ai-memory-vector-namespace-write-gate"></a>

#### `hai_ai_memory_vector_namespace_write_gate`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 否 | — | 固定单行主键，初始化插入。 | `1` |
| `marker` | `INTEGER` | 否 | — | 初始写入 `0`，后续在 `0` 和 `1` 之间切换来锁定该行。 | `0` |

<a id="协调索引归属登记"></a>

##### 示例 · 协调索引归属登记

多个节点首次启动时锁定这一行，确保它们复用同一份集合归属。

```json
{
  "id": 1,
  "marker": 0
}
```

只有 id:1 一行，marker:0 是初始标记；它不保存记忆正文，也不是已处理记忆条数。

<a id="table-hai-ai-memory-vector-scan-write-gate"></a>

#### `hai_ai_memory_vector_scan_write_gate`

PostgreSQL 节点领取巡检任务时使用 `FOR UPDATE SKIP LOCKED`。若另一节点正持有协调行锁，本轮直接跳过，下轮重新检查。协调行缺失时记录 `Memory vector scan checkpoint unavailable`。领取后，保存游标和释放租约仍需等待写锁并核对版本与租约期限。

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 否 | — | 固定单行主键，初始化插入。 | `1` |
| `marker` | `INTEGER` | 否 | — | 初始写入 `0`，后续在 `0` 和 `1` 之间切换来锁定该行。 | `0` |

<a id="协调巡检进度写入"></a>

##### 示例 · 协调巡检进度写入

PostgreSQL 领取时只加锁，保存巡检进度时才切换 `marker`。

```json
{
  "id": 1,
  "marker": 0
}
```

只有 id:1 一行，marker:0 是初始标记；它不保存记忆正文，也不是已处理记忆条数。

<a id="knowledge-storage"></a>

### 知识发布清单

导入先写分块向量，再发布文档清单中的 `current`。删除集合后，清单保留撤销状态供 Knowledge、通用向量检索和 RAG 共同核对，即使旧向量还在清理也会隐藏。清理延期时，可用 `ai.knowledge.repair({ collection })` 继续处理。

<a id="table-hai-ai-knowledge-documents"></a>

#### `hai_ai_knowledge_documents`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `<document-key>` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `current` 保存已发布正文、分块和实体，`pending` 保存待发布版本，`garbage` 保存外部索引中待清理的版本。 | [业务数据示例](#一篇知识文档当前发布到哪一版) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属知识集合，按集合查询。 | `hai_ai_knowledge` |
| `session_id` | `TEXT` | 是 | — | 所属集合代次，与集合名联合查询。 | `generation-42` |

<a id="一篇知识文档当前发布到哪一版"></a>

##### 示例 · 一篇知识文档当前发布到哪一版

登记文档正文、分块和向量的发布关系，让查询只使用完整发布的同一版本，失败的新版本不会混进结果。

```json
{
  "collection": "hai_ai_knowledge",
  "generation": "generation-42",
  "documentId": "doc-42"
}
```

示例定位 doc-42 在指定集合和 generation-42 中的记录；current/pending 等内容未展开，不能仅凭有这一行就认为文档已发布。

<a id="table-hai-ai-knowledge-collections"></a>

#### `hai_ai_knowledge_collections`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `hai_ai_knowledge` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `collection` 和 `dimension` 记录名称与维度，`generation`、`deleted` 决定读取哪个代次。 | [业务数据示例](#一组知识文档属于哪个集合) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="一组知识文档属于哪个集合"></a>

##### 示例 · 一组知识文档属于哪个集合

保存集合维度和当前代次，重建或删除后用新代次隔开旧写入、旧搜索结果。

```json
{
  "collection": "hai_ai_knowledge",
  "dimension": 3,
  "generation": "generation-42",
  "deleted": false
}
```

hai_ai_knowledge 当前为 generation-42、维度3且未删除；同名集合换了 generation 后不能沿用旧版本结果。

<a id="a2a-storage"></a>

### A2A 任务与消息

A2A 接收可信调用方的消息后，按任务记录执行代次、回复进度和结束状态。上下文与消息分别保存归属与回执所需的信息。执行期限和日志上限控制任务运行，已保存任务的保留策略由宿主负责。

<a id="table-hai-ai-a2a-events"></a>

#### `hai_ai_a2a_events`

`object_id` 是任务 ID，`ref_id` 是执行 ID。主键 `id` 由执行 ID 和补齐六位的序号组成。`data` 保存 `sequence` 和 `event`。`version` 与创建、更新时间沿用日志表格式。事件和日志快照同事务提交。订阅者按执行代次与序号分页读取，换代时删除旧事件。

<a id="table-hai-ai-a2a-journal"></a>

#### `hai_ai_a2a_journal`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `task-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `owner`、`executionId`、`leasedUntil`、`deadline` 约束谁能继续处理及期限，`task`、`eventCount`、`eventBytes`、`receipts`、`message`、`result` 保存过程与结果。 | [业务数据示例](#智能体任务已经处理到哪一步) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |
| `ref_id` | `TEXT` | 是 | — | 关联的上下文编号，用于查询任务。 | `context-42` |

A2A 以共享存储的时钟判断任务期限，保存事件时会比较记录版本。完成消息的回执没有自动过期时间。

执行器通过 `ai.a2a.getCallerIdentity(context)` 读取该次请求的 Key ID、范围与有效权限。这些字段放在 SDK 请求上下文中。任务和消息按已核验的调用方 ID 关联。 [A2A 执行器鉴权](../function/ai.md#a2a-http-example)

<a id="智能体任务已经处理到哪一步"></a>

##### 示例 · 智能体任务已经处理到哪一步

保存任务状态、已交付事件和消息回执，连接中断或换节点后可以继续核对，不盲目重做外部动作。

```json
{
  "owner": "user-42",
  "executionId": "execution-42",
  "leasedUntil": 1794873630000,
  "deadline": 1794873660000,
  "events": [],
  "finished": false
}
```

execution-42 还没 finished，当前处理资格和总期限分别由 leasedUntil/deadline 限制；events 为空表示示例尚无事件。

<a id="table-hai-ai-a2a-contexts"></a>

#### `hai_ai_a2a_contexts`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `context-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `owner` 是该 context 的可信主体。 | [业务数据示例](#这段智能体对话属于谁) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="这段智能体对话属于谁"></a>

##### 示例 · 这段智能体对话属于谁

把 context 绑定到可信主体，后续请求不能仅凭一个 context ID 读取别人的任务。

```json
{
  "owner": "user-42"
}
```

owner:user-42 表示这段上下文归属该主体；它不是聊天内容，也不表示其他用户有访问权。

<a id="table-hai-ai-a2a-messages"></a>

#### `hai_ai_a2a_messages`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `message-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 消息 ID、任务、可选上下文、发送角色、消息分段和创建时间。 | [业务数据示例](#智能体任务之间传递的消息) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |
| `object_id` | `TEXT` | 是 | — | 所属主体，用于按主体查询。 | `user-42` |
| `status` | `TEXT` | 是 | — | 消息所关联任务的状态，用于筛选。 | `completed` |

<a id="智能体任务之间传递的消息"></a>

##### 示例 · 智能体任务之间传递的消息

保存用户或智能体提交的消息，并关联任务和上下文，供任务继续处理与查询。

```json
{
  "id": "message-42",
  "taskId": "task-42",
  "role": "user",
  "parts": [
    {
      "kind": "text",
      "text": "Shipping policy?"
    }
  ],
  "createdAt": 1794873600000
}
```

message-42 属于 task-42，user 发送了一段询问配送政策的文字；createdAt 是写入时刻。

<a id="acp-storage"></a>

### ACP 会话与执行授权

受管会话保存工作区、Agent、原生会话和运行资源的关联。轮次、控制请求和交互以各自的回执、批准和授权记录恢复。到期批准和授权由 ACP 维护任务清理，执行事件可以通过 Runner 的任务 ID 和事件序号续读。

<a id="table-hai-ai-acp-workspaces"></a>

#### `hai_ai_acp_workspaces`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `project` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 工作区定义，含保存位置和可访问的仓库。 | [业务数据示例](#允许智能体工作的项目空间) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="允许智能体工作的项目空间"></a>

##### 示例 · 允许智能体工作的项目空间

登记宿主认可的工作区和仓库，任务从允许的项目中选择，不接受模型随意指定任意主机路径。

```json
{
  "id": "workspace-42"
}
```

workspace-42 是工作区编号，完整记录还包含项目相关设置；这不是会话或正在运行的进程。

<a id="table-hai-ai-acp-agents"></a>

#### `hai_ai_acp_agents`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `coder` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 智能体定义，含运行模式、适配器、模型和环境范围。 | [业务数据示例](#可以启动哪一种编码智能体) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="可以启动哪一种编码智能体"></a>

##### 示例 · 可以启动哪一种编码智能体

保存智能体的类型、启动或连接方式，由服务端在已授权任务中装配。

```json
{
  "id": "agent-42"
}
```

agent-42 是定义编号，具体命令和连接配置在完整记录中；登记定义不代表已启动一次执行。

<a id="table-hai-ai-acp-sessions"></a>

#### `hai_ai_acp_sessions`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `session-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | 会话绑定的智能体、工作区、仓库、分支、模型、MCP 和当前容器。显式重开成功后更新 `nativeId`。 | [业务数据示例](#一次智能体会话绑定的项目和资源) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="一次智能体会话绑定的项目和资源"></a>

##### 示例 · 一次智能体会话绑定的项目和资源

记录当前会话使用哪个智能体、工作区和资源，重连后能找到原来的工作环境。

```json
{
  "id": "acp-session-42",
  "agentId": "agent-42",
  "workspaceId": "workspace-42",
  "cwd": "/workspace/orders"
}
```

acp-session-42 使用 agent-42 和 workspace-42，在 /workspace/orders 工作；目录是受管环境内路径，不是可公开访问的文件地址。

<a id="table-hai-ai-acp-locks"></a>

#### `hai_ai_acp_locks`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `session-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `owner` 是当前资源操作的领取者，可以为空。 | [业务数据示例](#避免同时改动同一会话资源) |
| `created_at` | `BIGINT` | 否 | — | 创建时间，Unix 毫秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 否 | — | 更新时间，Unix 毫秒。 | `1794873600000` |

<a id="避免同时改动同一会话资源"></a>

##### 示例 · 避免同时改动同一会话资源

启动、恢复或释放会话资源时临时记录操作归属，避免两个节点同时操作同一份环境。

```json
{
  "owner": null
}
```

owner:null 表示当前没有登记的操作拥有者；不能把它当作用户权限或资源已删除的证明。

<a id="table-hai-ai-acp-managed-sessions"></a>

#### `hai_ai_acp_managed_sessions`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `session-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `scope`、`workerScope`、`workerId` 保存调用范围和执行资源，`request`、`mode` 保存请求与执行方式，还可保留历史摘要和会话状态。 | [业务数据示例](#把应用会话接到实际执行会话) |
| `created_at` | `TEXT` | 否 | — | 创建时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 更新时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="把应用会话接到实际执行会话"></a>

##### 示例 · 把应用会话接到实际执行会话

保存调用方与执行方的范围和引用，让页面继续操作时找到正确执行会话。

```json
{
  "workerId": "worker-42",
  "mode": "shared"
}
```

worker-42 是实际执行侧的编号，mode:shared 表示共享模式；完整记录还会核对双方 scope，不能只凭编号访问。

<a id="table-hai-ai-acp-managed-requests"></a>

#### `hai_ai_acp_managed_requests`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `<request-key>` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `fingerprint` 用于核对同一请求登记的参数是否一致。 | [业务数据示例](#辨认是不是同一次提交) |
| `created_at` | `TEXT` | 否 | — | 创建时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 更新时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="辨认是不是同一次提交"></a>

##### 示例 · 辨认是不是同一次提交

保存规范化请求的内容摘要，重试时比较输入，避免同一请求编号被拿来提交不同动作。

```json
{
  "fingerprint": "<request-digest>"
}
```

fingerprint 是请求摘要占位，不是用户文字或模型回复；内容不一致时不能当成原请求继续处理。

<a id="table-hai-ai-acp-managed-approvals"></a>

#### `hai_ai_acp_managed_approvals`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `approval-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `scope`、`sessionId`、`deadline` 确定归属和期限。受理后增加 `receipt`，普通请求消费前可有 `decision` 或 `elicitation.decision`。 | [业务数据示例](#哪项操作还在等人批准) |
| `created_at` | `TEXT` | 否 | — | 创建时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 更新时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="哪项操作还在等人批准"></a>

##### 示例 · 哪项操作还在等人批准

智能体遇到需要授权的操作时，把待批准事项和截止时间保存下来，另一节点也能查询或提交决定。

```json
{
  "sessionId": "acp-session-42",
  "deadline": "2026-11-17T00:01:00.000Z"
}
```

acp-session-42 的审批还没有 decision；deadline 到期后不能继续把它当有效批准，等待本身不等于同意。

##### 节点授权与重复回复

可选的 `execution.nodeId` 只用于顶层 Worker。部署端必须用 `acpPolicy.allowNode(scope, agentId, nodeId)` 批准，默认拒绝，共享模式还要允许共享主体。普通审批和非敏感表单通过 `approvals.respond`、`elicitations.respond` 提交。以数据库时间计，同一主体对同一编号、同一内容在 24 小时内重试得到原 `{ id, acceptedAt }`，不同内容返回 `ACP_CONFLICT`。接收不代表授权生效，执行端还会重新检查权限。消费后只保留归属、摘要和回执时间，过期分批清理。

只要一个字符串字段带有 `writeOnly: true`，事件就标注 `delivery: "memory"`。整份答复只交给原执行进程一次。宿主须在展示前确认能将答复送回该进程。服务端重新核对主体、会话、任务、执行代次、截止时间和字段约束。等待记录只含归属及交付信息，成功后保留 24 小时的无内容回执，不保存答案或答案摘要。重复提交返回 `ACP_CONFLICT`。其他节点、原进程重启或无法确认送达时返回 `ACP_DELIVERY_UNAVAILABLE`（`hai:ai:085`，409）。请返回原节点或重新发起表单，禁止自动重发。

普通表单答复消费后 `data.receipt` 节选如下。时间是数据库 UTC 文本，摘要已省略。 [提交回复](../function/ai.md#acp-replies)

```json
{"type":"elicitation","acceptedAt":"2026-11-17T00:00:00.000Z","digest":"…"}
```

<a id="table-hai-ai-acp-managed-grants"></a>

#### `hai_ai_acp_managed_grants`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `grant-42` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `id`、`scopeKey`、`summary` 标识授权，`sessionId` 可限制会话，`expires` 和 `revoked` 影响有效性。 | [业务数据示例](#已经允许之后仍可复用的操作范围) |
| `created_at` | `TEXT` | 否 | — | 创建时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 更新时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="已经允许之后仍可复用的操作范围"></a>

##### 示例 · 已经允许、之后仍可复用的操作范围

用户选择持续允许后保存有限范围的授权，后续仍按主体、会话和到期时间核对。

```json
{
  "id": "grant-42",
  "scopeKey": "scope-42",
  "summary": "Read project files",
  "expires": "2026-11-17T00:01:00.000Z"
}
```

grant-42 允许摘要所述的读取项目文件操作，expires 后不再使用；它不是对任意目录或命令的永久授权。

<a id="table-hai-ai-acp-managed-receipts"></a>

#### `hai_ai_acp_managed_receipts`

| 字段 | 类型 | 可空 | 默认值 | 说明 | 示例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 否 | — | 这条记录的主键。 | `<execution-key>` |
| `version` | `VARCHAR(36)` | 否 | — | 本次写入的版本，用于检查记录是否被别人改过。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 否 | — | `scope` 和 `workerScope` 记录原调用范围和执行范围。 | [业务数据示例](#恢复时核对原来的调用范围) |
| `created_at` | `TEXT` | 否 | — | 创建时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 否 | — | 更新时间，UTC 文本。 | `2026-11-17T00:00:00.000Z` |

按 `(updated_at, id)` 建索引，供后台按时间翻页。

<a id="恢复时核对原来的调用范围"></a>

##### 示例 · 恢复时核对原来的调用范围

保存应用一侧与执行一侧的关联依据，恢复后仍要确认当前请求属于原来那位调用者。

```json
{
  "scope": {
    "tenantId": "team-1",
    "userId": "user-42"
  },
  "workerScope": {
    "tenantId": "team-1",
    "userId": "user-42"
  }
}
```

两个 scope 都是 team-1 的 user-42。即使知道任务编号，其他主体也不能借这份回执读取结果。

<a id="vector-collections"></a>

## 向量集合

| 谁写入 | 默认集合 | 读取与清理 |
| --- | --- | --- |
| `ai.knowledge.ingest`、`ingestBatch` | `hai_ai_knowledge` | 发布后搜索使用文档的当前版本。撤销文档或集合后先隐藏，再清理相应向量。 |
| 内置 `ai.memory` | `hai_m_<namespace>_<owner>`，`namespace` 默认为 `default` | 关系库持久化 32 位小写十六进制归属 ID。首次有向量写入时创建集合。删除或替换后由待办和巡检回收不再被引用的点。 |
| Mem0 | `hai_ai_memory` | 持久化使用 Qdrant。以 `user_id` 判定归属，`data` 保存正文。更新要求非空的 `hai_revision`，并检查写入时版本是否一致。传入 `metadata: {}` 会清空 `hai_metadata`，包括分类。 |

下面是写入 [VecDB](vecdb.md) 的知识分块节选。这里的集合维度为 3。生产集合的向量长度由实际嵌入模型决定。

```json
{
  "id": "rev42:chunk-0",
  "vector": [0.24, -0.18, 0.42],
  "content": "Express delivery takes two business days.",
  "metadata": {
    "documentId": "shipping-policy",
    "title": "Shipping policy",
    "url": "https://orders.example.com/help/shipping",
    "position": "chunk:0",
    "chunkIndex": 0,
    "revision": "rev42"
  }
}
```

`revision` 由每次导入生成，`documentId` 由应用提供。带相同正文的重导入会产生新的向量 ID。搜索统一核对发布清单。 [配置向量空间](../configuration/ai.md#shared-qdrant)

<a id="cache-and-runtime"></a>

## 缓存、文件与运行时数据

| 数据 | 所有者与保留时机 |
| --- | --- |
| Redis 键族 | AI 自有键族为 0。浏览器实时音频的短期票据由 [IAM](iam.md) 保存和核销。 |
| 临时模型客户端 | AI 在进程内缓存，`llm.tempModelCacheTtl` 缺省为 600000 毫秒。超期后按需重建，关闭时释放。 |
| 模型与工具连接、音频分片、任务执行对象 | 服务进程或浏览器在请求、会话或连接有效期间持有。关闭或重启后按配置重新建立。 |
| 解析输入、生成媒体 | 应用提供文件名和内容，解析返回文本，媒体接口返回结果或分片。原件和结果由应用或供应商保存，应用决定是否上传至 [Storage](storage.md)。 |
| 模型服务权重 | 单独部署的模型服务由构建工具准备快照。缓存根目录可由 `HAI_MODEL_OUTPUT_DIR` 指定。快照完成凭证包含下载来源、修订、文件名和字节数；加载前校验。 [模型容器的准备与运行](../../../packages/ai/models/README.md) |
| ACP 工作区、执行事件 | 工作区资料按 Agent 与宿主策略保留。Runner 保存受管执行和事件，应用按任务 ID 与序号查询。 [Runner 的表与保留期](runner.md) |

<a id="api-payloads"></a>

## 接口响应

`ai.retrieval.retrieve` 成功时的 `data` 如下。此查询使用配置 ID `shipping-docs`，其集合为 `hai_ai_knowledge`。耗时 `duration` 为毫秒。

```json
{
  "query": "How long does express delivery take?",
  "duration": 12,
  "items": [
    {
      "id": "rev42:chunk-0",
      "content": "Express delivery takes two business days.",
      "sourceId": "shipping-docs",
      "score": 0.91,
      "citation": {
        "documentId": "shipping-policy",
        "title": "Shipping policy",
        "url": "https://orders.example.com/help/shipping",
        "position": "chunk:0",
        "chunkId": "rev42:chunk-0",
        "collection": "hai_ai_knowledge"
      }
    }
  ]
}
```

界面可用 `citation.title` 和 `url` 生成可点击来源，用 `documentId` 和 `chunkId` 定位文档与分块。RAG 的 `data.citations` 给出本次回答使用的引用。流式调用先给检索上下文，再发文本增量和结束事件。 [检索、引用与流式回答](../function/ai.md#rag)

`ai.file.parse` 本地解析收到 `shipping.txt` 后，返回如下 `data`。若本地解析因页数或字符上限只返回摘录，会在 `metadata.truncated` 标记，界面可提示用户查看原件。

```json
{
  "text": "Express delivery takes two business days.",
  "method": "text",
  "metadata": { "filename": "shipping.txt", "charCount": 41 }
}
```
