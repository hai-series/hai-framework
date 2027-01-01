# @h-ai/ai 功能说明

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.md)

[最小接入](#quick-start) · [接口参考](#api-reference) · [配置](../configuration/ai.md) · [数据结构](../data/ai.md)

[模型与流](#chat) · [知识检索](#knowledge) · [记忆](#memory) · [工具与协议](#mcp) · [受管会话](#acp) · [断线续读](#acp-resume)

服务端用 `ai.llm` 回答客服问题，用 `ai.context` 继续之前的会话，用 `ai.knowledge` 和 `ai.rag` 引用已发布的配送政策。浏览器通过应用的 HTTP API 发起请求，实时录音和播放可用 `@h-ai/ai/client`。

[应用接入](../development/ai.md)

原生数据库记忆提取可用 `latestOnly` 限制同一主体的旧任务写入。PostgreSQL 无向量文本排序下推，网络库批量更新访问量。A2A 数据库快照与增量事件在同一事务提交，旧内联执行可继续读取。

<a id="module-dependencies"></a>

## 依赖

| 依赖 | 用途 | 何时需要 | 接入顺序 |
| --- | --- | --- | --- |
| Node.js | 运行服务端 AI 单例 | 运行服务端对话、存储、工具、媒体和协议方法时 | 使用 Node `^22.23.4`、`^24.22.1` 或 `^26.12.1` |
| 模型服务 | 为对话、嵌入、图像或语音提供推理 | 调用对应服务时 | 登记供应商型号、协议、地址和凭据，再初始化 AI |
| `@h-ai/core` | 读取 `config/_ai.yml` 和环境覆盖 | 应用使用 Core 配置中心时。随 AI 安装，直接导入时也在应用声明依赖 | 初始化 Core，再将加载的配置交给 `ai.init` |
| `@h-ai/reldb`、`@h-ai/vecdb` | 保存历史、会话、资源目录、记忆和知识 | 使用内置持久化 Store 时。生产需要共享 Store | 先启动两个依赖再启动 AI，关闭时反向。生产用 PostgreSQL 或 MySQL 和网络 VecDB，也可注入共享 Store |
| `@h-ai/runner` | 保存与执行受管 ACP、MCP 容器作业 | 使用依赖 Runner 的受管操作时 | 宿主初始化并通过 `ai.init(config, { runner })` 注入，关闭 AI 后再关闭 Runner |
| `@h-ai/tools`、`zod` | 定义可执行业务工具或校验结构化输出 | 应用调用这些包时 | 在应用中声明对应依赖，准备有授权的工具注册表或 Schema |
| `@h-ai/serv` 或 `@h-ai/kit`、`@h-ai/iam` | 暴露应用 HTTP、A2A 或实时音频入口 | 从浏览器或合作方调用时 | 宿主核验身份和权限。实时音频由 Serv 发票据并承载 WebSocket |
| `pdfjs-dist`、`mammoth` | 在 Node 本地解析 PDF、DOCX | 需要本地解析对应格式时 | 应用安装该格式对应的可选包 |

<a id="最小接入示例"></a>
<a id="quick-start"></a>

## 快速开始

在 Node 服务所在的包安装 `@h-ai/ai`。准备支持 Chat Completions 的测试凭据，通过服务进程注入 `HAI_AI_LLM_APIKEY`。将代码保存为 `ai-demo.mts`，运行 `node ai-demo.mts`。示例使用开发环境的临时 Store。使用其他模型网关时，在 `llm` 下填它的 `baseUrl` 和真实型号。 [模型配置与路由](../configuration/ai.md#llm)

```sh
pnpm add @h-ai/ai
```

```ts
import { ai } from '@h-ai/ai'

// 初始化一次，等待配置与存储就绪。失败时不发送模型请求。
const initialized = await ai.init({
  llm: {
    model: 'gpt-4o-mini',
    apiKey: process.env.HAI_AI_LLM_APIKEY,
  },
})
if (!initialized.success)
  throw new Error(initialized.error.message)

try {
  // 发一条不含真实订单数据的测试消息，取得首选回复。
  const result = await ai.llm.chat({
    messages: [{ role: 'user', content: 'How do I find the tracking number for my order?' }],
  })
  if (!result.success)
    throw new Error(result.error.message)
  const reply = result.data.choices[0]?.message.content
  if (!reply)
    throw new Error('No text returned by the model')
  process.stdout.write(`${reply}\n`)
}
finally {
  // 工具、模型与 AI Store 的清理完成后，宿主可关闭自己的依赖。
  await ai.close()
}
```

终端输出一条物流客服回答，具体措辞由模型生成。配置或上游失败会退出并撤销本次实例。需要恢复对话时改用共享存储，在初始化后用可信主体和会话 ID 访问上下文。 [连接存储](#lifecycle) · [管理会话](#contexts)

<a id="功能说明"></a>

<a id="api-reference"></a>

## 接口参考

服务端示例在 `await ai.init` 成功后运行。清单中的简写返回类型指成功的 `data`，除非明确列出直接返回的对象或流。先检查 `success` 再取结果。流式示例在迭代边界处理异常，半途结束时按各节的终态处理。代码片段中主体和作用域由可信宿主传入。

| 想实现的操作 | 从这里开始 |
| --- | --- |
| 发送问答、显示文本增量、接入业务工具 | [对话](#chat) · [流与 SSE](#streams) · [业务工具](#model-tools) |
| 恢复对话、保存偏好、添加角色提示词 | [会话](#contexts) · [记忆](#memory) · [角色](#personas) |
| 解析资料、发布知识、按来源回答 | [文件](#files) · [知识库](#knowledge) · [检索](#retrieval) · [引用回答](#rag) |
| 录音识别、生成语音或图片 | [音频](#audio) · [浏览器录音](#browser-recording) · [图像](#images) |
| 接入工具服务、远端 Agent 或编码会话 | [MCP](#mcp) · [A2A](#a2a) · [ACP](#acp) |

<a id="lifecycle"></a>

### 准备模型与存储：`ai`

<a id="schema-setup"></a>

#### 分开准备和校验关系表

PostgreSQL 和 SQLite 可用 `ai.prepareSchema()` 预建关系表。运行账号通过 `ai.init(config, { schemaMode: 'validate' })` 只校验结构。受管 ACP 的审批与表单事件 `deadline`、回执 `acceptedAt` 和授权 `expiresAt` 均为 UTC 字符串。

在建表进程中先用所有者账号初始化 RelDB，再调用下例的 `provision()`。它可以重复运行，准备内置关系表、索引、写入协调记录、受管 ACP 与知识库目录，不需要模型或向量连接。完成后关闭 RelDB。

```ts
import { ai } from '@h-ai/ai'

async function provision() {
  const prepared = await ai.prepareSchema()
  if (!prepared.success)
    throw new Error(prepared.error.message)
}

async function start() {
  const ready = await ai.init({ llm: {} }, { schemaMode: 'validate' })
  if (!ready.success)
    throw new Error(ready.error.message)
}
```

服务进程用运行账号连接同一 schema，初始化 RelDB、VecDB 和所需的 Runner 后调用 `start()`。PostgreSQL 运行账号只需目标 schema 的 `USAGE` 及相关表的 `SELECT, INSERT, UPDATE, DELETE`。校验模式不建表、补索引或回退内存。缺表、列不兼容、缺少协调行等情况返回失败，按错误中的对象名排查。默认 `auto` 可在开发库建表。两个入口均不会把旧毫秒列转换成 UTC。停机顺序为 AI、Runner、VecDB、RelDB。

启动时依次准备存储和业务依赖，再创建 AI。配置和共享 Store 要求先通过校验，才会用新实例替换旧实例。关闭会等待已开始的初始化并合并并发关闭，关闭期间的新初始化返回 `INIT_IN_PROGRESS`。本机开发未初始化持久依赖时使用临时 Store。生产部署需要提供共享 Store。

`ai.tools`、`ai.stream` 是纯工具接口，可直接使用。Node 本地文件解析可在初始化前调用。浏览器客户端从 `@h-ai/ai/client` 导入。聊天等 HTTP 调用从应用挂载的接口进入。 [浏览器 HTTP 接入](api-client.md#ai-requests)

浏览器中的 `ai.resolveModelEntry`、`ai.resolveAudioModel` 和 `ai.resolveImageModel` 只使用传入的配置和参数。只有服务端会在缺少配置时读取环境变量。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.init(config?, options?)` | 准备服务 | `config?: AIConfigInput, options?: AIInitOptions`。配置字段见 [AI 配置](../configuration/ai.md)。选项可注入 `storeProvider`、受管执行 `runner`、ACP 授权 `acpPolicy` 与适配器 `acpAdapters`、MCP 作业的文件访问 `mcpJobFiles` | `HaiResult<void>; validate dependencies before use` | `ai.init({ llm: { apiKey: process.env.HAI_AI_LLM_APIKEY } })` |
| `ai.close()` | 反序释放服务 | 无参数 | `Promise<void>; wait for cleanup` | `ai.close()` |
| `ai.config` | 诊断当前配置 | `none` | `redacted AIConfig or null` | `ai.config` |
| `ai.isInitialized` | 检查生命周期状态 | `none` | `boolean` | `ai.isInitialized` |
| `ai.resolveModelEntry(llmConfig, scenario, explicit?, options?)` | 按标识解析模型条目 | `llmConfig: LLMConfig, scenario: ModelScenario, explicit?: string, options?: ResolveRequiredModelEntryOptions` | `HaiResult<ResolvedModelConfig>` | `ai.resolveModelEntry(llmConfig, 'summary')` |
| `ai.resolveModelApi(llmConfig, explicitModel?, tempApi?)` | 读取聊天模型的协议 | `llmConfig: LLMConfig, explicitModel?: string, tempApi?: ApiType`。省略显式模型时使用聊天场景，其次使用默认场景 | `ApiType` (`'chat'`, `'responses'`, `'anthropic'`) | `ai.resolveModelApi(llmConfig, 'claude')` |
| `ai.resolveImageModel(imageConfig, explicit?)` | 选择图片模型 | `imageConfig: ImageConfig, explicit?: string` | `HaiResult<ResolvedImageModel>` | `ai.resolveImageModel(imageConfig)` |
| `ai.resolveAudioModel(audioConfig, operation, explicit?, llmApiKey?)` | 选择语音模型 | `audioConfig: AudioConfig, operation: 'transcribe' \| 'synthesize', explicit?: string, llmApiKey?: string` | `HaiResult<ResolvedAudioModel>` | `ai.resolveAudioModel(audioConfig, 'transcribe')` |
| `ai.ensureAudioCredential(model)` | 检查语音模型凭据 | `model: ResolvedAudioModel` | `HaiError or null` | `ai.ensureAudioCredential(model)` |

关闭时先停止接收新请求，再依次释放 A2A、ACP、注册表和存储。若某一步失败，`ai.close()` 会拒绝。保留宿主依赖，调用 `close()` 或使用有效配置调用 `init()`，即可从未完成的步骤重试。

##### 初始化依赖和模型选择参数

| 方法或对象 | 字段 | 必填、默认及条件 |
| --- | --- | --- |
| `init`、`AIInitOptions` | `config`、`runner`、`storeProvider` | 可省略配置和选项，模型等字段见 [AI 配置](../configuration/ai.md)。`runner` 由宿主初始化和关闭。显式 `storeProvider` 优先，省略时使用初始化后的 RelDB + VecDB 或允许的临时存储 |
| `AIInitOptions` | `acpPolicy`、`acpAdapters`、`mcpJobFiles` | 可选宿主授权策略、适配器名称到实现的映射、MCP 作业读取和发布暂存的回调；使用相应的受管能力时提供。见 [ACP](#acp) 与 [MCP](#mcp) |
| `ai.resolveModelEntry`、`ai.resolveModelApi` | `llmConfig`、`scenario`、`explicit/explicitModel`、`options.missingApiKeyMessage`、`tempApi` | 传校验后的 LLM 配置。选择条目时场景必填，显式模型优先，之后按场景、默认场景和全局模型选择。可指定缺密钥提示。查询协议可由 `tempApi` 覆盖 |
| `ai.resolveImageModel` | `imageConfig`、`explicit` | 传校验后的图像配置。可覆盖模型，省略使用已配置的生成模型 |
| `ai.resolveAudioModel`、`ai.ensureAudioCredential` | `audioConfig`、`operation`、`explicit`、`llmApiKey`、`model` | 传校验后的音频配置与识别或合成操作。省略模型使用该操作的默认项。只有显式开启继承时才用 LLM 凭据。凭据检查另接收解析结果，按平台返回错误或 `null` |

例如配置 `scenarios: { summary: 'brief' }` 时，`ai.resolveModelEntry(config, 'summary')` 会选 brief 对应的模型条目，有有效凭据时成功返回其协议及运行参数。

#### 场景：连接持久化存储

在本地服务安装 `@h-ai/reldb` 与 `@h-ai/vecdb`，用文件数据库运行以下示例。生产部署替换为共享关系库和网络 VecDB。 [数据库和向量存储配置](../configuration/ai.md#shared-qdrant)

```sh
pnpm add @h-ai/reldb @h-ai/vecdb
```

```ts
import { ai } from '@h-ai/ai'
import { reldb } from '@h-ai/reldb'
import { vecdb } from '@h-ai/vecdb'

// 开发/测试使用本地后端；生产改为共享 PostgreSQL/MySQL 与网络 vecdb。
const failures: unknown[] = []
try {
  // 用开发文件 ai.db 启动 SQLite，成功无数据，失败时不初始化后续依赖。
  const database = await reldb.init({ type: 'sqlite', database: './ai.db' })
  if (!database.success)
    throw new Error(database.error.message)
  // 用开发路径 ai-vec.db 准备 LanceDB，成功无数据，失败时停止 AI 初始化。
  const vectors = await vecdb.init({ type: 'lancedb', path: './ai-vec.db' })
  if (!vectors.success)
    throw new Error(vectors.error.message)
  // 在已准备的 RelDB 和 VecDB 上以环境密钥启动 gpt-4o-mini；配置或依赖失败时不发请求。
  const initialized = await ai.init({
    llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY },
  })
  if (!initialized.success)
    throw new Error(initialized.error.message)
  // 把下方一条用户消息发给已配置模型；成功从 choices 中读取回答，上游失败进入错误分支。
  const result = await ai.llm.chat({
    messages: [
      { role: 'user', content: 'Hello!' }
    ]
  })
  if (!result.success)
    throw new Error(result.error.message)
  const reply = result.data.choices[0]?.message.content ?? ''
}
catch (error) {
  failures.push(error)
}
finally {
  // 无参释放 AI 自有资源，不返回业务数据；宿主提供的数据库等由宿主另行关闭。
  await ai.close()
  for (const service of [vecdb, reldb]) {
    // 依次关闭宿主拥有的 VecDB 和 RelDB；成功无数据，清理失败加入独立的汇总错误。
    const closed = await service.close()
    if (!closed.success)
      failures.push(new Error(closed.error.message))
  }
}
if (failures.length)
  throw new AggregateError(failures, 'AI operation or cleanup failed')
```

多个服务节点首次连接同一 PostgreSQL 时可同时调用 `ai.init()`。数据库锁会让各节点按顺序建表、建索引和准备写入控制记录。失败时回滚数据库事务，修复权限或结构后可以重试。原生记忆首次写入向量时创建应用的专用集合。

MySQL 首次初始化允许多个节点并发建索引：仅接受 mysql2 明确的 ER_DUP_KEYNAME/1061，并重新核对列及顺序、非唯一完整列、升序可见 BTREE 和无表达式；已有同名错误结构仍失败。账户需要建表和 INDEX 权限，元数据读取、权限或其他 DDL 错误使 ai.init 返回 CONFIGURATION_ERROR。返回前等待全部已启动 DDL 结束；MySQL DDL 不回滚，失败保留已创建结构，修复权限/结构后再重试。逐步检查初始化结果，失败不接收业务请求，并逆序关闭 AI、vecdb、reldb。

#### 场景：接入已有状态存储

如果应用已经有自己的状态存储，可以把实现了 `AIStoreProvider` 的对象交给启动函数。生产环境的实现必须报告 `stateScope: 'shared'` 并提供约定的原子操作。检查初始化结果成功后才调用 AI；应用退出时调用 `ai.close()`，它会等待自定义存储的关闭。

```ts

import { type AIStoreProvider, ai } from '@h-ai/ai'

export function startWithStore(storeProvider: AIStoreProvider) {
  // 用环境密钥和 gpt-4o-mini 初始化，并使用调用方注入的 Store；成功无数据，配置或依赖失败返回错误。
  return ai.init(
    { llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY } },
    { storeProvider },
  )
}
```

<a id="detailed-workflow"></a>

<a id="resource-registry"></a>

#### 场景：按版本更新检索源

在已初始化的测试 Store 中更新 `demo-source`。用经过认证的管理端执行。下例只操作目录，不需要向量模型。

```ts
import { ai } from '@h-ai/ai'

export async function updateDemoSource() {
  // 在已初始化的隔离 Store 中注册一个演示源，重复或配置同 ID 会失败。
  const registered = await ai.retrieval.sources.register({
    id: 'demo-source',
    collection: 'hai_ai_knowledge',
    topK: 3,
  })
  if (!registered.success)
    return registered

  // get 返回数据库条目的版本。
  const current = await ai.retrieval.sources.get(registered.data.value.id)
  if (!current.success)
    return current

  // 替换完整定义。版本过期时保留其他节点已保存的值。
  const updated = await ai.retrieval.sources.update({
    ...current.data.value,
    topK: 5,
  }, current.data.version)
  if (!updated.success)
    return updated

  // 用新版本移除目录条目。成功无业务数据。
  return ai.retrieval.sources.remove(updated.data.value.id, updated.data.version)
}
```

更新后目录使用 5 作为该源的候选上限，再移除演示定义。配置目录的同 ID 条目为只读。并发更新引发版本冲突时，可重新读取后决定是否提交。目录读取返回 `value` 和 `source`，数据库详情还返回 `version`。 [配置与数据库合并规则](../configuration/ai.md#resource-catalogs)

#### 工具授权与远端地址

- Prompt、检索文档和模型输出都按不可信输入处理；不要把用户内容拼进不可覆盖的系统规则。
- Zod 只校验工具参数形状，不代表调用者有权限。高权限工具必须在 handler 内再次校验身份、租户、资源归属与配额，并只把允许自动执行的工具注册给模型。
- `callRemoteAgent()` 是独立客户端能力，只依赖 `ai.init()`，不要求配置 Agent Card 或注册本地 executor。它拒绝非 HTTP(S) 和 URL 内嵌凭据，但应用仍必须对远端 origin 配置白名单，并在出口代理处限制 DNS 重绑定、重定向到私网和云元数据地址。
- 不记录完整 Prompt、工具参数、A2A headers、临时模型凭据或带 query 的远端 URL；确需审计时仅保存脱敏摘要。

<a id="chat"></a>

### 对话、结构化结果与模型：`ai.llm`

单次聊天返回完整响应，流式聊天逐块消费；模型配置管理与历史查询按当前主体和存储能力执行。

模型使用 `protocol: "responses"` 时，`chat` 和 `chatStream` 按用户消息原顺序发送文本和图片。图片支持 URL 或 Base64 Data URL，未填写 `detail` 时使用 `auto`。如需结构化结果，请在两种调用中传入 `response_format`。Responses 将 `json_object` 或带有 `schema` 的 `json_schema` 映射为供应商的 `text.format`。

`model` 与模型条目 ID 同名时，优先选择该 ID。省略 `model` 时沿聊天场景选择模型与协议。传入 `tempModel` 时，使用其模型和协议，未指定协议时使用全局设置。

Anthropic 和 Responses 流会报告工具调用、完成原因和供应商提供的用量。流在收到协议终态前中断时，迭代会抛错。配置历史保存时，完整消费的流记录第 0 个候选及实际收到的用量。查询历史与会话时须提供非空主体 ID。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.llm.chat(request)` | 单次回答 | `request: ChatCompletionRequest` | `ChatCompletionResponse: choices, model, usage?` | `ai.llm.chat({ messages: [{ role: "user", content: "你好" }] })` |
| `ai.llm.chatStream(request)` | 逐块回答 | `request: ChatCompletionRequest` | `AsyncIterable<ChatCompletionChunk>; iteration may throw` | `ai.llm.chatStream({ messages })` |
| `ai.llm.ask(question, options?)` | 纯文本问答 | `question: string, options?: AskOptions` | `string answer` | `ai.llm.ask("解释共享状态")` |
| `ai.llm.askStream(question, options?)` | 纯文本流 | `question: string, options?: AskOptions` | `AsyncIterable<string>` | `ai.llm.askStream("解释共享状态")` |
| `ai.llm.generateObject(request)` | 受 Schema 约束的答案 | `request: GenerateObjectRequest<T>` | `schema-inferred T` | `ai.llm.generateObject({ schema: AnswerSchema, messages })` |
| `ai.llm.listModels()` | 查询模型 | 无参数 | `string[] model IDs` | `ai.llm.listModels()` |
| `ai.llm.getHistory(scope, options?)` | 读取对话历史 | `scope: InteractionScope, options?: ChatHistoryOptions`。省略会话 ID 时查询该主体的历史 | `ChatRecord[]` limit 只接受非负安全整数，0 返回空列表，省略时不限制。 | `ai.llm.getHistory({ objectId: "u1", sessionId: "s1" })` |
| `ai.llm.listSessions(objectId)` | 列出主体会话 | `objectId: string` | `SessionInfo[]` | `ai.llm.listSessions("u1")` |
| `ai.llm.models.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.llm.models.list()` |
| `ai.llm.models.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.llm.models.get("coding")` |
| `ai.llm.models.register(input)` | 登记数据库定义 | `input: z.input<typeof ModelEntrySchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.llm.models.register(modelDefinition)` |
| `ai.llm.models.update(input, expectedVersion?)` | 按版本替换定义 | `input: z.input<typeof ModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.llm.models.update(modelDefinition, current.version)` |
| `ai.llm.models.remove(id, expectedVersion?)` | 删除数据库模型定义 | `id: string, expectedVersion?: string`。可传上次读取的版本检测并发更新 | `HaiResult<void>` | `ai.llm.models.remove("coding", current.version)` |

##### 对话、结构化输出和历史参数

| 入口 | 字段 | 用法与默认行为 |
| --- | --- | --- |
| `chat`、`chatStream` | `messages`、`model` | 必填按顺序发送的消息数组。`model` 可选已配置模型的 ID，省略使用默认聊天模型。框架选择是否流式返回 |
| `chat`、`chatStream` | `temperature`、`max_tokens`、`tools`、`tool_choice`、`response_format` | 供应商请求字段。设置采样温度、生成预算、可用工具、工具选择方案和输出格式。其他标准字段由安装的 OpenAI SDK 类型定义，实际支持取决于模型和协议 |
| `ask`、`askStream` | `question`、`systemPrompt`、`temperature` | 必填问题文本。可选提示词会作为问题前的系统消息。可覆盖模型默认温度，例如 `0.2` |
| `chat`、`chatStream`、`ask`、`askStream` | `objectId`、`sessionId`、`enablePersist` | 用服务端已确认的主体和会话 ID 关联历史。有记录存储和主体时默认保存，省略会话使用 `default`。设 `enablePersist: false` 跳过历史写入 |
| 上述调用及 `generateObject` | `model`、`tempModel`、`signal` | `tempModel` 为本次请求指定临时端点，优先于 `model`。`signal` 接收请求的 `AbortSignal`，由调用方触发取消 |
| `tempModel` | `model`、`protocol`、`apiKey`、`baseUrl` | 必填供应商的实际模型名。协议可选 `chat`、`responses` 或 `anthropic`，默认继承全局设置，再回退为 `chat`。凭据和地址应由服务端提供，缺省使用相应的全局配置或协议默认值 |
| `tempModel` | `maxTokens`、`temperature`、`timeout` | 可覆盖生成 token 上限、采样温度和超时毫秒数，例如 `timeout: 15000`。请求显式传入的生成预算和温度优先 |
| `generateObject` | `schema`、`messages`、`systemPrompt`、`temperature` | 必填可转换为 JSON Schema 的 Zod Schema 和对话消息。本地验证会等待异步校验。可插入首条系统提示，或覆盖生成温度 |
| `generateObject` | `responseFormat`、`schemaName`、`maxRepairs` | `responseFormat` 默认 `json_schema`，可选 `json_object`。`schemaName` 对 `json_schema` 生效，默认 `result`。解析不成功或校验未通过时默认修复一次，`maxRepairs: 0` 表示只请求一次。校验函数抛异常或拒绝时返回 `INTERNAL_ERROR` 并结束请求 |
| `generateObject` | `maxTokens`, `preview` | 限制本次完成 token 数。可选预览回调只接收指定顶层字段，完整结果通过 Schema 校验后返回。 |
| `getHistory`、`listSessions` | `objectId`、`sessionId`、`limit`、`order` | 两者都需要可信主体 ID。`getHistory` 可按会话过滤，并用第二参数设置返回条数和时间排序。默认 `desc` 最新在前，`asc` 最早在前。`listSessions` 直接接收主体 ID |
| `models.register`、`models.update`、`models.remove` | 模型定义、`expectedVersion` | 注册和替换使用模型配置的同一组字段。更新和删除可传 `models.get` 返回的数据库版本来检测并发改动 |

模型定义的字段及默认值见 [AI 配置](../configuration/ai.md)。

#### 场景：对话、结构化结果与模型

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 把订单状态问题送到默认模型，返回完整 completion，正文位于 choices；模型错误时返回原失败结果。
const replyResult = await ai.llm.chat({ messages: [{ role: 'user', content: 'Explain order status in one sentence.' }] })
if (!replyResult.success)
  return replyResult
const reply = replyResult.data
const text = reply.choices[0]?.message.content // model-generated text, not a fixed literal
// 把 pending 的问题交给默认模型，直接得到回答字符串，上游失败时返回原失败结果。
const answerResult = await ai.llm.ask('What does pending mean?')
if (!answerResult.success)
  return answerResult
const answer = answerResult.data // string answer
// 以 Hello 启动默认模型的流式请求，迭代得到 completion 增量块；连接或生成错误从流抛出。
for await (const chunk of ai.llm.chatStream({ messages: [{ role: 'user', content: 'Hello' }] })) {
  const delta = chunk.choices[0]?.delta?.content // incremental text when present
}
// 用纯文本 Hello 请求流式回答，每轮取得文本增量；上游错误终止迭代并抛出。
for await (const delta of ai.llm.askStream('Hello')) {
  // consume each returned text fragment; handle stream errors outside the loop
}
// 无参读取当前模型目录，返回模型列表；目录读取失败时返回原失败结果。
const modelsResult = await ai.llm.listModels()
if (!modelsResult.success)
  return modelsResult
const models = modelsResult.data // configured model summaries
```

输入具体问题；输出文字由模型决定。generateObject 下面给出本地 Schema 校验示例；模型资源的 list/get/register/update/remove 用同一名称串联，历史使用服务端确认的会话与主体。

#### 场景：取消请求与选择模型

```ts
import { HaiAIError, ai } from '@h-ai/ai'

const messages = [{ role: 'user' as const, content: 'Hello' }]
// 把 messages 中的 Hello 发给默认模型；成功返回 completion，未初始化或服务失败时返回 error。
const result = await ai.llm.chat({ messages })
// 用同一 Hello 消息开启流并读取 choices 的正文增量；上游异常从迭代器抛出。
for await (const chunk of ai.llm.chatStream({ messages })) {
  const delta = chunk.choices[0]?.delta?.content
  if (delta) {
    process.stdout.write(delta)
  }
}

// 请求取消：传入 AbortSignal，主持人打断/用户切换时 abort() 立即请求上游停止生成
const controller = new AbortController()
// 为 Hello 请求传入控制器的信号，返回待完成的 HaiResult；触发取消后本调用不再等待生成结果。
const cancellable = ai.llm.chat({ messages, signal: controller.signal })
// controller.abort()

// 多协议：模型的 protocol 决定底层走 Chat Completions / Responses / Anthropic，公共请求响应形状不变
// - chat（默认）：OpenAI Chat Completions（兼容绝大多数厂商）
// - responses：OpenAI Responses API（/v1/responses）
// - anthropic：Anthropic Messages API（Claude 原生协议，环境变量 ANTHROPIC_API_KEY / ANTHROPIC_BASE_URL）
// 把 Hello 发给配置 ID 为 claude 的模型，仍按公共 completion 形状读取结果；找不到或上游失败时返回错误。
const claude = await ai.llm.chat({ messages, model: 'claude' }) // 该模型配置 protocol: anthropic

// 临时模型：单次请求绕过配置注册模型，直接指定端点与凭据（chat/chatStream/ask/askStream 均支持）
// 临时客户端按 TTL 缓存（llm.tempModelCacheTtl，默认 10 分钟），与常驻模型客户端隔离
// 将 Hello 送往本次临时指定的 Claude 模型，认证取自 TEMP_LLM_API_KEY；成功返回 completion，临时配置或请求失败则返回错误。
const temp = await ai.llm.chat({
  messages,
  tempModel: { model: 'claude-3-5-sonnet', protocol: 'anthropic', apiKey: process.env.TEMP_LLM_API_KEY },
})
```

SSE 文本解码遵循 [WHATWG 事件流规则](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation)：LF/CRLF/CR 跨片、多行 data、仅去冒号后一个空格、继承有效 id/retry；空或缺省 event 按 message，EOF 不补空行派发残余事件。encodeSSE 规范化 data 换行，并对 id/event 换行、id 的 NUL 或无效 retry 显式抛错。Anthropic/MiMo 共用内部 UTF-8 流读取；消费方退出、取消、协议结束和失败均取消正文并释放 reader，不自动重连或重放业务。Anthropic timeout 覆盖正文，MiMo 保留每个 HTTP 请求的独立 timeout。

#### 场景：让输出通过 Schema 校验

按模型或网关的响应能力选择 `responseFormat`。默认 `json_schema` 向上游发送严格 JSON Schema，`schemaName` 只用于此模式，默认 `result`。仅支持通用 JSON 的 Chat 网关使用 `json_object`，框架将 Schema 放入提示词。两种模式都在本地用同一个 Zod Schema 校验，解析或校验失败时可按 `maxRepairs` 修复，默认一次。

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'

// 已初始化 AI，llm 使用支持通用 JSON 模式的文本模型。
// 对下方用户提示生成符合 Zod title 字段的对象；成功即验证后的 data，解析或校验在一次修复后仍失败则返回 error。
const result = await ai.llm.generateObject({
  schema: z.object({
    title: z.string()
  }), // 要求返回含 title 字符串的对象。
  messages: [
    { role: 'user', content: '为发布检查表生成标题。' }
  ], // 本次输入。
  responseFormat: 'json_object', // 请求通用 JSON，仍会执行本地 Zod 校验。
  maxRepairs: 1, // 解析或校验失败时允许再请求一次。
})
if (result.success)
  process.stdout.write(result.data.title) // 例如：发布检查表。
```

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_llm_models(definition: Parameters<typeof ai.llm.models.register>[0]) {
  // 将调用方的完整语言模型定义保存为数据库条目，取得语言模型版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.llm.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的语言模型目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.llm.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回语言模型定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.llm.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的语言模型定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.llm.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例语言模型条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.llm.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="streams"></a>

### 处理流与 SSE：`ai.stream`

处理模型片段、汇总结果或编解码 SSE；这些纯工具不需要 ai.init。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.stream.createProcessor()` | 积累增量文本 | 无参数 | `direct StreamProcessor` | `ai.stream.createProcessor()` |
| `ai.stream.collect(stream)` | 完整消费聊天流 | `stream: AsyncIterable<ChatCompletionChunk>` | `Promise<StreamResult>; stream failure rejects` | `ai.stream.collect(ai.llm.chatStream({ messages }))` |
| `ai.stream.createSSEDecoder()` | 跨片段解码 SSE | 无参数 | `direct SSEDecoder with decode/reset` | `ai.stream.createSSEDecoder()` |
| `ai.stream.encodeSSE(event)` | 编码事件流 | `event: SSEEvent` | `direct string; invalid metadata throws` | `ai.stream.encodeSSE({ data: "Hello" })` |

##### 流与事件字段

`collect` 接收一份 `AsyncIterable<ChatCompletionChunk>` 并消费到结束，通常来自 `ai.llm.chatStream`。消费失败由原流抛出。

| `SSEEvent` 字段 | 用法 |
| --- | --- |
| `data` | 可选字符串，换行会编码为多条数据行 |
| `event`、`id` | 可选事件类型和游标。省略类型时解码对象不含 `event`，EventSource 消费者可按 `message` 处理。`id: ''` 清除游标。两者拒绝换行，ID 也拒绝 NUL |
| `retry` | 可选重连间隔（毫秒），必须是非负安全整数 |
| `ai.stream.createJsonFieldPreview` | JSON text preview | `field, maxLength? (12000), maxInputLength? (1000000)` | `push(fragment)` → prefix or `undefined`; invalid limits and excess input throw | `ai.stream.createJsonFieldPreview('text')` |

`encodeSSE({ data: 'one' + String.fromCharCode(10) + 'two', retry: 1500 })` 得到一行重试提示，两行数据及结尾空行。解码得到 `data` 为两行合成的文本、`retry` 为 1500。

#### 场景：处理流与 SSE

需要先显示说明、随后再使用结构化结论时，在 `ai.llm.generateObject` 传入 `preview: { field: "text", onPrefix }`。回调只收到该顶层字符串的累计前缀。生成失败后回调收到空字符串，以便清除预览。最终仍要检查 `success` 并读取通过 Schema 校验的 `data`。应用自管模型重试时，每次尝试创建独立预览器。

```ts
import { ai } from '@h-ai/ai'

// 为一次响应创建预览器，只保留 text 顶层字段的累计前缀。
const preview = ai.stream.createJsonFieldPreview('text', { maxLength: 1000 })
// 输入第一段 JSON。对象尚未结束时已经可以展示已收到的文字。
const first = preview.push('{"text":"Done') // "Done"
// 补齐目标字段。ready 只出现在最终对象中。
const next = preview.push(' today","ready":true}') // "Done today"
```

输入是一份事件文本和实际聊天流。decode 会等待空行再输出事件；collect 完整读取模型流，失败拒绝 Promise。

```ts
// 把 ready 数据编码为一个 SSE 文本帧，未指定 event 时使用默认事件。
const encoded = ai.stream.encodeSSE({ data: 'ready' })
// 无参创建独立 SSE 解码器，能够在多次输入之间保留未完整帧。
const decoder = ai.stream.createSSEDecoder()
// 传编码文本的前五个字符，只有部分帧，所以此步不产出事件。
const first = [...decoder.decode(encoded.slice(0, 5))] // []
// 传剩余字符完成上一帧，产出 data 为 ready 的默认 message 事件。
const second = [...decoder.decode(encoded.slice(5))] // [{ event: 'message', data: 'ready', ... }]
// 无参清空解码器缓冲，使下一条流不继承此前残留。
decoder.reset()
// 无参创建一个 completion 分块累积器，初始未收集文本或调用。
const processor = ai.stream.createProcessor()
// 处理模拟的 Hello 终止分块，累积正文与 stop 完成原因。
processor.process({ id: 'demo', object: 'chat.completion.chunk', created: 0, model: 'configured-model', choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }] })
// 无参读取当前已累积的 Hello 文本和可用用量或工具调用。
processor.getResult() // accumulated text and optional usage/tool calls
// 无参把当前累积内容转为助手消息，本例正文是 Hello。
processor.toAssistantMessage() // assistant message containing Hello
// 无参丢弃已累积的文本和工具调用，以便处理下一条流。
processor.reset()
// chatStream 把 Hello 发到默认模型，collect 读取这些增量直到完成并返回汇总；流异常拒绝 Promise。
const collected = await ai.stream.collect(ai.llm.chatStream({ messages: [{ role: 'user', content: 'Hello' }] }))
// collected contains the full stream result; text is produced by the model.
```

<a id="model-tools"></a>

### 让模型使用业务工具：`ai.tools`

把 Tools 定义适配为模型协议，选择内置或远程工具，再由可信宿主授权执行。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.tools.adapt(registry)` | 将中立工具适配给模型 | `registry: ToolRegistryOperations`。传入 [Tools 注册器](tools.md) | `ToolRegistryOperations; no init required` | `ai.tools.adapt(registry)` |
| `ai.tools.createBuiltinTools(options)` | 组合图片、语音、文档改写与可选网址视频 | `options: BuiltinToolOptions`。提供上下文及文件存取，可选 `executeJob` | `direct ToolSet; model calls run only during execution` | `ai.tools.createBuiltinTools(options)` |
| `ai.tools.createMcpTools(options)` | 将已登记 MCP 纳入统一执行 | `options: McpToolOptions`。提供上下文、MCP 定义和授权回调 | `HaiResult<ToolSet>` | `ai.tools.createMcpTools(options)` |
| `ai.tools.createBroker(options)` | 向原生 Agent 开放同一工具服务 | `options: BuiltinToolBrokerOptions`。传入工具服务和固定 URL | `HaiResult<BuiltinToolBroker>` | `ai.tools.createBroker({ service, url })` |
| `modelTools.getDefinitions()` | 传给模型的定义 | 无参数 | `ToolDefinition[]` | `modelTools.getDefinitions()` |
| `modelTools.execute(toolCall, options?)` | 执行模型工具调用 | `toolCall: ToolCall, options?: ToolExecutionOptions` | `Promise<HaiResult<ToolMessage>>` | `modelTools.execute(toolCall, { objectId: "u1" })` |
| `modelTools.executeAll(toolCalls, options?)` | 批量执行模型工具调用 | `toolCalls: ToolCall[], options?: ToolExecutionOptions & { parallel?: boolean }` | `Promise<HaiResult<ToolMessage[]>>` | `modelTools.executeAll(toolCalls)` |

##### 工具组合和执行字段

| 对象或方法 | 字段 | 默认值、条件及作用 |
| --- | --- | --- |
| `BuiltinToolOptions` | `context`、`files`、`executeJob` | 信任上下文和已授权产物回调必填，见 [Tools 文件存取说明](tools.md#artifact-jobs)。`executeJob(request, context)` 可选，省略时不登记网址视频作业 |
| `McpToolOptions` | `context`、`definitions`、`authorize` | 均必填。每个定义含工具名、描述、JSON Schema、服务 ID 和远程工具名，授权回调核对实际调用 |
| `BuiltinToolBrokerOptions` | `service`、`url` | 均必填，分别传已创建的本地工具服务与宿主管理的固定端点 |
| `modelTools.execute/executeAll` | `toolCall/toolCalls`、`options` | 模型返回的一个或多个工具调用必填。支持 [Tools 执行选项](tools.md#call-options)。批量默认顺序运行，`parallel: true` 仅用于可独立执行的调用 |

例如组合本地工具时只传 `{ context, files }`，成功得到可登记的图像、语音和文档等工具组，网址视频需要显式配置 `executeJob` 才会出现。

#### 场景：授权并执行业务工具

在应用中安装 `@h-ai/tools` 和 `zod`。示例模拟一条模型工具调用，主体由服务端现有认证提供，可在 AI 初始化前单独运行。

```ts
import { ai } from '@h-ai/ai'
import { tools } from '@h-ai/tools'
import { z } from 'zod'

export async function runExample(objectId: string) {
  // 创建只允许 orders-operator 调用 order_status 的空注册器。
  const registry = tools.createRegistry({
    // 演示规则：只有服务端传入的订单操作员可执行。
    authorize: ({ toolName, context }) => context.objectId === 'orders-operator'
      && toolName === 'order_status',
  })
  // 用下方处理器定义 order_status，再登记到注册器；定义不合法会抛错，注册同名失败，成功无数据。
  const registered = registry.register(tools.define({
    name: 'order_status',
    description: 'Look up the status of an order',
    parameters: z.object({ id: z.string().min(1) }),
    handler: ({ id }) => ({ status: id === 'order-42' ? 'shipped' : null }),
    timeoutMs: 10_000,
  }))
  if (!registered.success)
    return registered

  // 把已注册工具及其授权入口适配成模型可执行对象；适配不会执行工具。
  const modelTools = ai.tools.adapt(registry)
  // 将模型发出的 order_status JSON 参数按已认证的 objectId 执行，order-42 返回 shipped；参数或授权失败不调用处理器。
  return modelTools.execute({
    id: 'call-order-42',
    type: 'function',
    function: { name: 'order_status', arguments: JSON.stringify({ id: 'order-42' }) },
  }, { objectId })
}
```

`ai.tools.adapt(registry)` 无需初始化 AI，它保留注册器的业务执行和授权。示例由服务端传入可信主体：`runExample('orders-operator')` 成功后从 `result.data` 得到对应的模型工具消息，其 `content` 是 JSON 字符串 `{"status":"shipped"}`；其他主体授权失败。连接模型时把 `modelTools.getDefinitions()` 用于模型可用工具定义，执行时仍用注册器，并检查返回的 `HaiResult`。批量调用默认串行；只有确认工具没有相互影响时才显式启用并行。

#### 场景：组合现有 AI 工具

`ai.tools.createBuiltinTools({context,files,executeJob?})` 把已有 AI 能力包装为中立 `ToolSet`：image_generate、audio_synthesize、audio_transcribe、document_rewrite。注入可信 executeJob 回调后增加 website_video，通过同一 ToolsService 依次采集网页、生成脚本/分镜、配音、组装可编辑 HTML 工程并渲染 MP4。保留脚本、分镜、配音、字幕、封面、工程与最终视频，支持复用产物分阶段重做；document_rewrite 返回提议，不自动保存。

工具创建不代表启用，仍由统一服务选择工具组并在提交/执行时授权。资源字节由授权回调读取/保存，任务结果只传引用；借用 Runner 的服务和 Broker 不关闭 Runner。`ai.tools.createMcpTools` 可把成熟 MCP 服务纳入同一目录，`ai.tools.createBroker` 让原生 Agent 使用同一服务的短期授权。参数、资源回调、视频限制与生命周期见 [AI 工具指南](../../../packages/cli/templates/skills/hai-ai/tools.md)。

<a id="contexts"></a>

### 管理会话与轮次：`ai.context`

先创建或恢复管理器，再添加消息、调用对话并持久化；语音轮次在确认说出后提交。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.context.createManager(options)` | 开始多轮对话 | `options: ContextManagerOptions`。选项须含 `scope.objectId` 和 `scope.sessionId` | `ContextManager` | `ai.context.createManager({ scope: { objectId: "u1", sessionId: "s1" } })` |
| `ai.context.restoreManager(scope, options?)` | 恢复对话 | `scope: InteractionScope, options?: Omit<ContextManagerOptions, 'scope'>` | `ContextManager` | `ai.context.restoreManager({ objectId: "u1", sessionId: "s1" })` |
| `ai.context.listSessions(objectId)` | 列出可恢复会话 | `objectId: string` | `SessionInfo[]` | `ai.context.listSessions("u1")` |
| `ai.context.renameSession(scope, title)` | 修改会话标题 | `scope: InteractionScope, title: string` | `void` | `ai.context.renameSession({ objectId: "u1", sessionId: "s1" }, "订单讨论")` |
| `ai.context.removeSession(scope)` | 删除指定会话 | `scope: InteractionScope` | `void; tombstone prevents scope reuse` | `ai.context.removeSession({ objectId: "u1", sessionId: "s1" })` |
| `manager.addMessage(message)` | 补充对话消息 | `message: ChatMessage` | `Promise<HaiResult<void>>` | `manager.addMessage({ role: "user", content: "你好" })` |
| `manager.getMessages()` | 读取对话快照 | 无参数 | `HaiResult<ChatMessage[]>` | `manager.getMessages()` |
| `manager.reload()` | 刷新共享快照 | 无参数 | `Promise<HaiResult<void>>` | `manager.reload()` |
| `manager.getTokenUsage()` | 观察上下文预算 | 无参数 | `HaiResult<{ current, budget }>` | `manager.getTokenUsage()` |
| `manager.getSummaries()` | 读取摘要 | 无参数 | `HaiResult<SummaryResult[]>` | `manager.getSummaries()` |
| `manager.save()` | 持久保存 | 无参数 | `Promise<HaiResult<void>>` | `manager.save()` |
| `manager.flush()` | 等待后台记忆写入 | 无参数 | `Promise<HaiResult<void>>` | `manager.flush()` |
| `manager.reset(options?)` | 终止并重置对话 | `options?: ContextResetOptions` | `Promise<HaiResult<void>>` | `manager.reset({ preserveSystemPrompt: true })` |
| `manager.getTurns()` | 读取真实轮次 | 无参数 | `HaiResult<ConversationTurn[]>` | `manager.getTurns()` |
| `manager.markTurnSpeaking(turnId)` | 记录开始播放 | `turnId: string` | `Promise<HaiResult<void>>` | `manager.markTurnSpeaking(turnId)` |
| `manager.commitTurn(turnId, input?)` | 提交已表达内容 | `turnId: string, input?: CommitTurnInput` | `Promise<HaiResult<void>>` | `manager.commitTurn(turnId, { text: spokenText })` |
| `manager.interruptTurn(turnId, input?)` | 提交打断前内容 | `turnId: string, input?: CommitTurnInput` | `Promise<HaiResult<void>>` | `manager.interruptTurn(turnId, { text: spokenText })` |
| `manager.consolidate(options?)` | 固化长期记忆 | `options?: ConsolidateOptions` | `Promise<HaiResult<{ summary, memories }>>` | `manager.consolidate({ scope: { personaId: "tutor" } })` |
| `manager.chat(message, options?)` | 多轮回答 | `message: string, options?: ContextChatOptions` | `Promise<HaiResult<ContextChatResult>>` | `manager.chat("请继续")` |
| `manager.chatStream(message, options?)` | 多轮流式回答 | `message: string, options?: ContextChatOptions` | `AsyncIterable<ContextStreamEvent>` | `manager.chatStream("请继续")` |

##### 会话范围、生成与提交参数

| 输入对象或方法 | 字段 | 默认值、条件与结果 |
| --- | --- | --- |
| `createManager`、`restoreManager` | `scope`、`systemPrompt`、`model`、`temperature` | `scope` 必填，含服务端确认的非空 `objectId` 和 `sessionId`。创建时在选项中传范围，恢复时单独传。创建可选首条系统提示，模型和温度可覆盖默认生成设置 |
| `ContextManagerOptions` | `turnCommit`、`concurrency` | 默认 `auto`，生成结束直接提交全文。`manual` 返回待提交轮次。默认 `reject`，同一作用域有活动轮次时返回 `CONTEXT_BUSY`；`queue` 等待前一轮终态，等待可取消 |
| `ContextManagerOptions` | `compress` | 用 [压缩选项](#token-summary)覆盖默认规则，`auto` 默认开启，设为 `false` 跳过自动压缩 |
| `ContextManagerOptions.memory` | `enable`、`enableExtract`、`scope`、`types`、`minImportance` | 注入与自动提取分别开启，均默认关闭。其余字段按主体、业务范围、类型和重要性限定 [记忆操作](#memory) |
| `ContextManagerOptions.memory` | `topK`、`maxTokens`、`position`、`extractionModel`、`extractionSystemPrompt` | 前三项控制注入条数、估算 token 预算和插入位置。后两项可覆盖自动提取的模型和提示词 |
| `ContextManagerOptions` | `rag`、`reasoning`、`tools`、`maxToolRounds` | RAG 和推理的 `enable` 默认关闭。RAG 可选 `sources/topK/minScore/enableRerank/rerankModel`，见 [RAG 参数](#rag)。推理可选 `strategy/maxRounds`，见 [推理参数](#reasoning)。工具用 [已授权的注册器](tools.md#registry)，最大工具轮数是非负整数，默认 10。达到上限后只请求文本回复，设为 0 时整轮禁用工具 |
| `manager.chat/chatStream` | `message`、`model`、`temperature`、`enablePersist`、`signal` | 本轮用户文本必填。可覆盖本轮模型和温度，或取消生成。`enablePersist` 默认关闭内部 LLM 历史记录，上下文由管理器存储 |
| `commitTurn/interruptTurn`、`markTurnSpeaking` | `turnId`、`input.text` | 传本次轮次 ID。已播报或展示的实际文字可显式传入。提交时省略使用生成全文，中断时省略表示空串。标记播放仅接收轮次 ID |
| `reset` | `preserveSystemPrompt`、`cancelActiveTurn`、`waitForMemoryTasks` | 默认分别为 `true`、`true`、`false`。开启等待时先处理后台记忆，失败则保留现有上下文 |
| `consolidate` | `scope`、`types`、`model`、`extractionSystemPrompt` | 可指定长期记忆业务范围、提取类型、摘要及提取模型和提取提示词。省略范围沿用管理器记忆配置 |
| `listSessions/renameSession/removeSession`、`addMessage` | `objectId`、`scope`、`title`、`message` | 列表传可信主体 ID。改名和删除传完整会话范围，改名还传新标题。追加消息使用 `ChatMessage`，例如 `{ role: 'user', content: '查询运费' }` |

例如设置 `turnCommit: 'manual'` 后生成了「预计明天到货，请留意通知」。如果播放只到「预计明天到货」，传 `interruptTurn(turnId, { text: '预计明天到货' })`，成功后续读上下文得到已播报的文本。

#### 场景：继续一段已保存的客服对话

用户在另一个服务节点打开会话时，宿主从登录身份和会话目录中核对两个 ID。先用 `ai.context.createManager` 创建、生成并保存过一轮，再在下面恢复。 [关系库中的会话与上下文](../data/ai.md#conversations)

```ts
import { ai } from '@h-ai/ai'

export async function continueSupportSession(objectId: string, sessionId: string) {
  // 使用宿主核验过的归属，恢复同一会话；恢复失败就不生成。
  const restored = await ai.context.restoreManager({ objectId, sessionId })
  if (!restored.success)
    return restored

  // 追加当前问题，默认自动提交完整回复。其他节点正在生成时返回忙。
  const reply = await restored.data.chat('How can I track my order?')
  if (!reply.success)
    return reply

  // 等待存储和本次实例的后台记忆任务。失败时交由宿主处理。
  const saved = await restored.data.save()
  if (!saved.success)
    return saved
  return reply
}
```

成功时可显示 `reply.data.reply`。若同一作用域已有活动轮次，默认立即返回 `CONTEXT_BUSY`。用 `concurrency: "queue"` 创建或恢复时可在队列中等待和取消。

#### 场景：管理会话与轮次

同一 scope 可能由多个请求或节点访问。下图展示 chat 的生成与保存边界；流式语音另用 prepareTurn / commitTurn 保留实际播放的内容。

![对话管理器：一轮生成怎样提交](../images/function-ai-context-turn.svg)

取得执行资格后才更新本轮上下文，提交时仍核验版本和期限，避免旧节点覆盖新会话。concurrency=reject 返回忙，queue 才排队。记忆提取可以在后台继续；save/flush 要检查结果，生成结束不代表持久化和记忆任务已全部成功。

下面同时列出工厂与 manager 方法，按消息→预算→聊天→save/flush→reload/reset→轮次提交的流程解释输入输出。list/rename/removeSession 操作持久会话，返回的句柄不是自动关闭的后台服务。

#### 共享会话与后台记忆的边界

自动记忆提取在本节点后台运行；`pendingMemoryTasks=0` 不代表全部成功。`flush()` 等待本批任务，异常和失败 HaiResult 都返回 `MEMORY_EXTRACT_FAILED`（含失败数量），同轮并发观察者共享结果。返回即确认该批报告，后续只观察新任务，不自动重放可能部分完成的提取。`save()`、`reset({ waitForMemoryTasks: true })`、`consolidate()` 遇到该失败立即返回，不继续后续状态或记忆写入。进程崩溃后的外部效果仍须人工核对。

创建对话上下文时必须给出 `scope: { objectId, sessionId }`，分别标识数据归属和会话。连接同一存储的服务节点按这一对值读写同一个上下文。添加消息、向客户端输出每段生成文本及提交最终结果时都会保存进度。`manager.save()` 刷新当前实例、等待本节点启动的记忆任务，并更新会话列表里的记录。

`manager.getMessages()`、`getTurns()`、`getSummaries()` 和 `getTokenUsage()` 读到的是本实例最近成功读取或写入的副本。需要查看其他节点已经更新的内容时，先调用 `await manager.reload()`，或通过 `ai.context.restoreManager()` 重新取得实例。

并发限制按共享 scope 生效；`reject` 立即返回忙，`queue` 可取消地轮询（不承诺 FIFO）。生成租约为存储端时钟 30 秒，每 10 秒续租，最终写入同时校验版本、owner 和期限。失联生成过期后由下一次操作标为 interrupted，保留生成记录，不自动重放 LLM、工具或记忆提取。manual 的 pending 不自动过期，可在另一节点/重启后按同一 turnId 提交；相同终态与文本重复提交幂等，不同内容拒绝。外部工具/LLM/后台记忆不与上下文跨系统原子提交，进程失联后须核对未知副作用，不能据此承诺外部恰好一次。`reset` 更换共享纪元；`removeSession` 清空正文并保留永久墓碑，同一 scope 不复用，旧节点不能重建。

自定义 `AIRelStore` 必须提供 `readVersioned`、`compareAndSwap` 和存储端 `currentTime`；普通 save/saveMany 也要更换不可复用版本。CAS 的 `expectedVersion: undefined` 仅创建，`notAfter` 在最终写入以存储时钟严格检查，冲突/截止返回 undefined，存储故障抛错。默认 PostgreSQL/MySQL/SQLite 实现均执行这些条件；SQLite 仅供开发/测试，生产使用 PostgreSQL/MySQL。新 schema 含 version 列，不提供旧表自动迁移。

```ts
// 用下方主体、会话和管理设置创建 ContextManager，返回可发起对话的实例；选项无效时不创建。
const manager = ai.context.createManager({
  scope: { objectId: 'user-001', sessionId: 'sess-001' },
  compress: { auto: true, strategy: 'hybrid', maxTokens: 8000 },
  memory: { enable: true, enableExtract: true },
  concurrency: 'reject', // 单活动生成（默认）：活动生成期间的新 chat 返回 CONTEXT_BUSY；'queue' 则排队
})
if (manager.success) {
  // 用已创建会话发出你好，成功返回一轮回复；并发生成被拒或上游失败时返回错误。
  const reply = await manager.data.chat('你好')
  if (!reply.success)
    return reply
  // 无参把当前会话内容保存至存储，成功无业务数据；持久化失败则返回错误而不继续重置。
  const saved = await manager.data.save()
  if (!saved.success)
    return saved
  // reset 生命周期完整：终止活动生成、清空消息/摘要/轮次，默认保留系统提示词
  // 无参重置这次会话，清空消息和轮次、保留系统提示词，结果为 HaiResult。
  const reset = await manager.data.reset()
  if (!reset.success)
    return reset
}
```

同一 scope 默认实行**跨节点单活动生成**，避免「上一轮 AI 尚未退出，下一轮 user 消息先写入」导致的消息乱序；`reset()` 现为异步并会终止活动生成、释放并发屏障、清空轮次并默认重新写入 Persona/System Prompt。

#### 场景：只提交实际播放的内容

默认（`turnCommit: 'auto'`）下，`chat` / `chatStream` 会把**模型生成的完整文本**写入上下文。但在「模型生成 → TTS 合成 → 实际播放」链路中，AI 可能说到一半就被打断——此时进入下一轮所有参与者可见的对话状态，应当是**实际播放出去的部分**，而非模型本想说完的全文。

设置 `turnCommit: 'manual'` 后，生成结果不会自动写入上下文，而是返回一个 `turnId`；由调用方在确定「实际发生了什么」后显式提交真实文本。

`chatStream` 在**调用上游模型前**就登记轮次并产出 `turn_started`（事件序列 `turn_started → delta* → done`，中途取消时 `turn_started → delta* → cancelled`）。因此即使生成到一半被 `AbortSignal` 取消，也能拿到 `turnId` 与已生成文本，用真实内容提交：

```ts
async function runSpokenTurn(playback: {
  enqueue: (text: string) => void
  finish: () => Promise<void>
  stop: () => void
  spokenText: () => string
}, signal: AbortSignal) {
  // 针对下方的主体和会话创建 ContextManager，成功返回用于会话的实例，选项或依赖不可用时失败。
  const created = ai.context.createManager({
    scope: { objectId: 'user-001', sessionId: 'sess-001' },
    turnCommit: 'manual',
  })
  if (!created.success)
    return created
  const manager = created.data

  // 发送请展开讲讲并传入调用方取消信号；流返回轮次开始、生成增量与结束/取消事件，生成完成尚不等于播放完成。
  for await (const event of manager.chatStream('请展开讲讲', { signal })) {
    if (event.type === 'turn_started') {
      // 用开始事件给出的 turnId 标记表达中，成功无数据；轮次不存在时失败。
      const markTurnSpeakingResult = await manager.markTurnSpeaking(event.turnId)
      if (!markTurnSpeakingResult.success)
        return markTurnSpeakingResult
    }
    else if (event.type === 'delta') {
      playback.enqueue(event.text)
    }
    else if (event.type === 'done') {
      await playback.finish() // 等到音频实际播放完，再记录确实说出的文字。
      const spoken = { text: playback.spokenText() }
      const operationResult = await (signal.aborted
        // 信号已停止时，用本轮 ID 和播放器实际已播文本登记 interrupted。
        ? manager.interruptTurn(event.turnId, spoken)
        // 未取消时，用相同轮次和实际已播文本提交为 completed；过期或冲突时返回原失败结果。
        : manager.commitTurn(event.turnId, spoken))
      if (!operationResult.success)
        return operationResult
    }
    else if (event.type === 'cancelled') {
      playback.stop()
      // 收到取消事件后，用该轮 ID 和播放器已播出的部分保留实际表达，未播文本不提交。
      const interruptTurnResult = await manager.interruptTurn(event.turnId, { text: playback.spokenText() })
      if (!interruptTurnResult.success)
        return interruptTurnResult
    }
  }
  // 无参读取这一会话发生顺序的轮次，分别显示已生成、已提交的文本及状态。
  return manager.getTurns() // HaiResult：各轮的 generated / committed / status。
}
```

输入的 `playback` 是应用自己的 TTS/播放器适配对象，不是 AI 模块接口：`enqueue` 把文字送入有容量上限的合成队列，`finish` 必须等到实际播放结束，`spokenText` 只返回已经播放的文字。`signal` 由调用方控制；用户打断时应同时取消生成并停止播放器。`done` 只表示模型生成结束，不能据此认定用户已听完。流迭代或播放器失败时，应用同样要停止播放并处理未提交轮次。

- `commitTurn(turnId, { text? })` — 提交真实文本（缺省用完整生成文本），状态转 `completed`。
- `interruptTurn(turnId, { text? })` — 只写入实际表达出去的部分（缺省视为未表达，不写入），状态转 `interrupted`。
- 只有 `committed` 的内容进入上下文与记忆提取；未提交/被打断丢弃的部分不会污染后续轮次。
- 若轮次在流完成前已被 `interruptTurn` 打断（如主持人抢话，同时上游模型恰好正常结束），`chatStream` **不会再产出 `done`**，避免业务层误判为正常完成后继续提交文本。

#### 返回对象的来源

下面各对象由 API 创建，后续方法直接在返回对象上调用。用 `tools.createRegistry()` 得到业务注册器，再通过 `ai.tools.adapt(registry)` 得到 `modelTools`；注册管理见 [Tools 手册](tools.md)。用 `ai.context.createManager()` 或 `ai.context.restoreManager()` 的成功结果取得 `manager`。受管 ACP 的 `session` 由作用域对象的 `sessions.create()`、`sessions.get()` 或 `sessions.resume()` 返回，`connection` 由 `ai.acp.connect()` 返回。已通过 `ai.memory.scoped()` 创建的记忆对象始终以同一个用户和作用域执行，不再单独传这两个字段。

<a id="personas"></a>

### 维护角色人格与提示词：`ai.persona`

人格定义 AI 的职责和语气，记忆定义当前主体的事实；同名人格仍按所属主体隔离。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.persona.save(profile)` | 保存角色 | `profile: PersonaProfileInput` | `PersonaProfile` | `ai.persona.save(personaProfile)` |
| `ai.persona.get(id, options?)` | 读取角色 | `id: string, options?: PersonaScopeOptions`。省略主体时读取系统角色 | `PersonaProfile` | `ai.persona.get("tutor", { objectId: "u1" })` |
| `ai.persona.update(id, updates, options?)` | 更新角色 | `id: string, updates: PersonaProfileUpdate, options?: PersonaScopeOptions` | `PersonaProfile` | `ai.persona.update("tutor", updates, { objectId: "u1" })` |
| `ai.persona.remove(id, options?)` | 删除角色 | `id: string, options?: PersonaScopeOptions` | `void` | `ai.persona.remove("tutor", { objectId: "u1" })` |
| `ai.persona.list(options?)` | 列出主体角色 | `options?: PersonaScopeOptions` | `PersonaProfile[]` | `ai.persona.list({ objectId: "u1" })` |
| `ai.persona.compose(id, options?)` | 生成系统提示词 | `id: string, options?: PersonaScopeOptions` | `string prompt` | `ai.persona.compose("tutor", { objectId: "u1" })` |

##### 角色定义、更新与范围

| 输入对象 | 字段 | 必填、默认及作用 |
| --- | --- | --- |
| `PersonaProfileInput` | `id`、`systemPrompt`、`name`、`objectId`、`traits`、`metadata` | ID 与系统提示词必填。显示名和元数据可选，特征为字符串数组（默认空）。省略主体选择系统角色范围 |
| `PersonaProfileUpdate` | `name`、`systemPrompt`、`traits`、`metadata` | 全部可选，传要修改的字段。角色 ID 仍为独立实参 |
| `PersonaScopeOptions` | `objectId` | 可选可信主体。`get/update/remove/list/compose` 均使用该范围。省略选择系统角色，显式传入空白 ID 会失败 |

例如系统角色与 `reader-1` 的自定义角色都叫 `guide` 时，`get('guide', { objectId: 'reader-1' })` 返回该主体的角色。同一范围内的 `compose` 把系统提示和特征合成为一份提示词。

#### 场景：维护角色人格与提示词

同一主体下用 demo-tutor 串联角色操作，compose 返回提示词文本；不会自动改变模型权限。

```ts
async function usePersona(objectId: string) {
  const access = { objectId }
  // 为当前主体保存带英文系统提示的 demo-tutor 档案，成功返回完整档案；持久化失败时返回原失败结果。
  const saveResult = await ai.persona.save({ id: 'demo-tutor', objectId, name: 'Tutor', systemPrompt: 'Explain terms clearly.' })
  if (!saveResult.success)
    return saveResult
  saveResult.data
  // 在同一主体范围按 ID 读取该档案，找不到时返回原失败结果。
  const getResult = await ai.persona.get('demo-tutor', access)
  if (!getResult.success)
    return getResult
  getResult.data
  // 仅把该主体的 demo-tutor 显示名改为 Order tutor，成功返回更新档案。
  const updateResult = await ai.persona.update('demo-tutor', { name: 'Order tutor' }, access)
  if (!updateResult.success)
    return updateResult
  updateResult.data
  // 列出当前主体全部角色档案，包含刚更新的一项。
  const profilesResult = await ai.persona.list(access)
  if (!profilesResult.success)
    return profilesResult
  const profiles = profilesResult.data
  // 按当前主体和 ID 组合系统提示词，成功返回字符串；档案不存在会失败。
  const promptResult = await ai.persona.compose('demo-tutor', access)
  if (!promptResult.success)
    return promptResult
  const prompt = promptResult.data
  // 删除当前主体下本例创建的档案，成功无数据。
  const removeResult = await ai.persona.remove('demo-tutor', access)
  if (!removeResult.success)
    return removeResult
  return { profiles, prompt }
}
```

#### 场景：为角色组合系统提示词

Memory 用 `objectId` / `scope` 回答「谁的记忆」；Persona 回答「AI 是谁」——为每个 AI 角色定义
稳定的系统提示词与性格特征，并通过 `scope: { personaId }` 关联其长期记忆：

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 用下方中文系统提示和特征创建或覆盖系统角色 xiaoq；返回保存后的档案，失败时返回原失败结果。
const saveResult = await ai.persona.save({
  id: 'xiaoq',
  name: '小Q',
  systemPrompt: '你是一位经济学家，善于从长期视角分析问题。',
  traits: ['数据驱动', '偏好引用真实案例'],
})
if (!saveResult.success)
  return saveResult
saveResult.data

// 组合出可直接喂给 ContextManager 的系统提示词（systemPrompt + traits）
// 按 xiaoq 读取系统作用域档案并组合系统提示词；成功返回字符串，不存在时保留失败。
const composed = await ai.persona.compose('xiaoq')
if (!composed.success)
  return composed
// 用下方主体、会话和管理设置创建 ContextManager，返回可发起对话的实例；选项无效时不创建。
const manager = ai.context.createManager({
  scope: { objectId: 'user-001', sessionId: 'persona-session' },
  systemPrompt: composed.data,
  memory: {
    enable: true,
    enableExtract: true,
    scope: { personaId: 'xiaoq' }
  },
})
```

`ai.persona` 提供 `save` / `get` / `update` / `remove` / `list` / `compose`，按 `[objectId, id]` 隔离角色。保存时传 `objectId`，其余操作传 `{ objectId }`；省略时访问 `system` 平台角色。租户业务应绑定可信认证主体，不能把客户端传入的角色 ID 当作授权。

<a id="memory"></a>

### 按主体保存与召回记忆：`ai.memory`

把可信 objectId 与可选话题范围绑定后再读写记忆；管理员全量清理与普通用户操作分开。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.memory.scoped(binding)` | 绑定可信主体 | `binding: ScopedMemoryBinding`。传入非空的可信主体 `objectId` 和可选作用域 | `direct ScopedMemoryOperations; invalid binding throws TypeError` | `ai.memory.scoped({ objectId: "u1", scope: { topicId: "orders" } })` |
| `ai.memory.extract(messages, options?)` | 提取事实记忆 | `messages: ChatMessage[], options?: MemoryExtractOptions` | `MemoryEntry[]` | `ai.memory.extract(messages, { objectId: "u1" })` |
| `ai.memory.add(entry)` | 保存明确事实 | `entry: MemoryEntryInput` | `MemoryEntry` | `ai.memory.add({ objectId: "u1", content: "偏好中文", type: "preference" })` |
| `ai.memory.get(memoryId, accessScope?)` | 授权读取记忆 | `memoryId: string, accessScope?: MemoryAccessScope`。操作外部提供的记忆 ID 时，传入服务端根据当前身份确认的访问范围 | `MemoryEntry` | `ai.memory.get(memoryId, { objectId: "u1" })` |
| `ai.memory.update(memoryId, updates, accessScope?)` | 更新已有事实 | `memoryId: string, updates: MemoryUpdateInput, accessScope?: MemoryAccessScope`。操作外部提供的记忆 ID 时，传入服务端根据当前身份确认的访问范围 | `MemoryEntry` | `ai.memory.update(memoryId, { content: "偏好日文" }, { objectId: "u1" })` |
| `ai.memory.remove(memoryId, accessScope?)` | 删除授权记忆 | `memoryId: string, accessScope?: MemoryAccessScope`。操作外部提供的记忆 ID 时，传入服务端根据当前身份确认的访问范围 | `void` | `ai.memory.remove(memoryId, { objectId: "u1" })` |
| `ai.memory.recall(query, options?)` | 召回相关事实 | `query: string, options?: MemoryRecallOptions` | `MemoryEntry[]` | `ai.memory.recall("语言偏好", { objectId: "u1" })` |
| `ai.memory.injectMemories(messages, options?)` | 补充对话上下文 | `messages: ChatMessage[], options?: MemoryInjectionOptions` | `ChatMessage[]` | `ai.memory.injectMemories(messages, { objectId: "u1" })` |
| `ai.memory.list(options?)` | 读取完整列表 | `options?: MemoryListOptions` | `MemoryEntry[]; incomplete scan fails` | `ai.memory.list({ objectId: "u1" })` |
| `ai.memory.listPage(options?)` | 分页浏览记忆 | `options?: MemoryListPageOptions` | `StorePage<MemoryEntry>` | `ai.memory.listPage({ objectId: "u1", offset: 0, limit: 20 })` |
| `ai.memory.clear(options?)` | 清理指定范围 | `options?: MemoryClearOptions` | `void; empty filters are rejected` | `ai.memory.clear({ objectId: "u1" })` |
| `ai.memory.admin.clearAll(options)` | 可信管理员全清 | `options: MemoryClearAllOptions`。须由宿主管理员授权，传入 `confirm: true` | `void; destructive across subjects` | `ai.memory.admin.clearAll({ confirm: true })` |

##### 记忆写入、筛选与注入选项

`ai.memory.add` 和 `ai.memory.extract` 可省略 `objectId`。显式传入时必须是非空且不全为空白的字符串，否则返回 `INVALID_REQUEST`，不会调用模型或写入数据。

| 输入对象或方法 | 字段 | 默认值、条件与结果 |
| --- | --- | --- |
| `ScopedMemoryBinding`、`MemoryAccessScope` | `objectId`、`scope` | 主体 ID 必填，由服务端认证态得出。可选作用域如 `{ topicId: 'shipping' }` 按键值限定所有可见记录。`get/update/remove` 接收记忆 ID，处理外部 ID 时传可信访问范围 |
| `MemoryEntryInput` | `content`、`type`、`importance`、`objectId`、`scope`、`metadata` | 正文与类型必填。类型可选 `fact/preference/event/entity/instruction`。重要性范围 0–1，原生实现默认 0.5。主体、作用域和附加元数据可选。需要主体隔离时使用绑定后的实例 |
| `MemoryUpdateInput` | `content`、`type`、`importance`、`metadata` | 仅传要更新的字段。正文变化会使旧向量失效并触发向量更新 |
| `MemoryExtractOptions` | `types`、`model`、`systemPrompt`、`minImportance`、`objectId`、`scope`、`tempModel`、`signal` | `extract` 从传入的消息提取长期信息。可筛选类型与重要性，阈值默认 0。可覆盖提取模型和提示词，或按 LLM 选项传临时模型及取消信号。主体与作用域决定归属。原生记忆只合并主体和完整作用域均相同的已有条目。失败结果的 `error.ext.memoryIds` 可记录已知受影响 ID，`requiresEffectReconciliation` 为 true 时先核对写入再重试 |
| `MemoryRecallOptions` | `topK`、`candidateMultiplier`、`types`、`minImportance`、`recencyWeight`、`objectId`、`scope` | `recall` 使用查询字符串。数量与候选倍数默认见 [AI 配置](../configuration/ai.md)。先扩大候选池再按类型、重要性和作用域筛选。时间权重 0–1，原生实现省略时使用 `1 - recencyDecay`；Mem0 省略时保留检索顺序 |
| `MemoryInjectionOptions` | `topK`、`candidateMultiplier`、`maxTokens`、`position`、`objectId`、`scope`、`types`、`minImportance` | 从消息提取查询，最多注入 5 条；可复用召回筛选。正数 `maxTokens` 限制注入文本的估算 token 数。默认 `system` 追加到系统消息；`before-last` 插在最后一条用户消息之前，即使输入只有这一条消息 |
| `MemoryListOptions`、`MemoryListPageOptions` | `types`、`objectId`、`scope`、`limit`、分页的 `offset` | 同一组主体与作用域过滤，`list` 可设最大返回数。分页 `offset` 默认 0、`limit` 默认 20 |
| `MemoryClearOptions`、`MemoryClearAllOptions` | `types`、`objectId`、`scope`、`confirm` | 普通清理按主体和筛选范围删除。全量清理须通过宿主管理员授权并显式传 `confirm: true` |

例如用 `memory.scoped({ objectId: 'reader-1', scope: { topicId: 'shipping' } })` 后召回 `'交付偏好'`，传 `{ topK: 2, types: ['preference'] }` 时，成功数组最多两条，且每条匹配该主体、主题和类型。

#### 场景：按主体保存与召回记忆

输入主体来自可信会话，所有读写都沿用同一主体。示例新增、读取、更新、召回并清理该条演示记忆；管理员全清仅列出独立接口，不作为普通场景自动执行。

```ts
async function rememberPreference(objectId: string) {
  // 把服务端主体与 demo-preference 主题绑定到记忆实例，后续调用自动带此范围。
  const memory = ai.memory.scoped({ objectId, scope: { topicId: 'demo-preference' } })
  // 在绑定范围内写入中文回复偏好，返回完整记忆及 ID；写入或向量生成失败时返回原失败结果。
  const savedResult = await memory.add({ content: 'Prefers Chinese replies', type: 'preference' })
  if (!savedResult.success)
    return savedResult
  const saved = savedResult.data
  const access = { objectId, scope: { topicId: 'demo-preference' } }
  // 用写入返回的 ID 和同一主体/主题读记忆；不存在或范围不符时失败。
  const getResult = await ai.memory.get(saved.id, access)
  if (!getResult.success)
    return getResult
  getResult.data
  // 按同一范围把已存偏好改为日语回复，成功返回重算向量后的记忆；无权或更新失败时返回原失败结果。
  const updateResult = await ai.memory.update(saved.id, { content: 'Prefers Japanese replies' }, access)
  if (!updateResult.success)
    return updateResult
  updateResult.data
  // 在绑定范围内按 language preference 搜索，返回相关记忆列表，没有匹配时为空。
  const recalledResult = await memory.recall('language preference')
  if (!recalledResult.success)
    return recalledResult
  const recalled = recalledResult.data
  const messages = [{ role: 'user' as const, content: 'Hello' }]
  // 用同一主体和主题向 Hello 消息副本注入相关记忆，返回新的消息列表。
  const enrichedResult = await ai.memory.injectMemories(messages, access)
  if (!enrichedResult.success)
    return enrichedResult
  const enriched = enrichedResult.data
  // 分析 Hello 消息并把可提取的事项存入同一范围，返回成功提取的记忆数组，可能为空。
  const extractedResult = await ai.memory.extract(messages, access)
  if (!extractedResult.success)
    return extractedResult
  const extracted = extractedResult.data
  // 使用相同主体和主题查当前记忆列表；读错时返回原失败结果。
  const allResult = await ai.memory.list(access)
  if (!allResult.success)
    return allResult
  const all = allResult.data
  // 从绑定范围的偏移 0 读取最多 20 项及分页信息。
  const pageResult = await ai.memory.listPage({ ...access, offset: 0, limit: 20 })
  if (!pageResult.success)
    return pageResult
  const page = pageResult.data
  // 以写入返回的 ID 在同一作用域删除已存偏好，成功无数据，范围不符时失败。
  const removeResult = await ai.memory.remove(saved.id, access)
  if (!removeResult.success)
    return removeResult
  // 仅清除绑定主体/主题里的剩余 preference 记录，成功无数据。
  const clearResult = await memory.clear({ types: ['preference'] })
  if (!clearResult.success)
    return clearResult
  return { recalled, enriched, extracted, all, page }
}
```

#### 场景：把会话记忆固化为长期记忆

会话进行中，每轮对话按 `scope: { sessionId }` 提取**短期会话记忆**；会话结束时用 `consolidate()`
把「短期记忆 + 摘要」沉淀为**跨会话长期记忆**，形成 `Session Memory → Summary → Long-term Memory` 闭环：

```ts
// 会话结束时固化：整合摘要 → 提取长期记忆（写入不含 sessionId 的持久作用域）
// 针对下方的主体和会话创建 ContextManager，成功返回用于会话的实例，选项或依赖不可用时失败。
const created = ai.context.createManager({
  scope: { objectId: 'user-001', sessionId: 'sess-001' }
})
if (!created.success)
  return created
// 用长期范围 user-001/xiaoq 固化当前会话，成功返回摘要与写入的记忆；依赖失败返回错误。
const result = await created.data.consolidate({
  scope: { userId: 'user-001', personaId: 'xiaoq' }
})
if (result.success) {
  // result.data.summary  —— 本次会话整合摘要
  // result.data.memories —— 固化到长期记忆的条目
}
```

#### 记忆归属与版本写入

`ai.memory.scoped({ objectId })` 要求非空且非纯空白的主体 ID，否则工厂立即抛 `TypeError`，不会创建未绑定实例。公共 `clear({ scope: {} })` 等空范围返回失败；跨主体全清必须调用显式管理员入口。原生记忆的访问统计与更新使用版本 CAS，迟到读取不会复活已删除记录；关系事务失败通过 HaiResult 返回。向量同步会自动重试，调用方无需重新提交业务操作。

<a id="token-summary"></a>

### 估算与压缩上下文：`ai.token`、`summary`、`compress`

先估算消息预算，再按需要总结或压缩；估算不是模型计费的精确 token 数。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.token.estimateText(text)` | 估算单段 Token | `text: string` | `direct number; estimate, not billing usage` | `ai.token.estimateText("Hello 世界")` |
| `ai.token.estimateMessages(messages)` | 估算消息 Token | `messages: ChatMessage[]` | `direct number including protocol overhead` | `ai.token.estimateMessages(messages)` |
| `ai.summary.generate(messages, options?)` | 生成摘要文本 | `messages: ChatMessage[], options?: SummaryOptions` | `string` | `ai.summary.generate(messages)` |
| `ai.summary.summarize(messages, options?)` | 生成摘要及覆盖信息 | `messages: ChatMessage[], options?: SummaryOptions` | `{ summary, tokenCount, coveredMessages }` | `ai.summary.summarize(messages)` |
| `ai.compress.tryCompress(messages, options?)` | 按预算压缩 | `messages: ChatMessage[], options?: CompressOptions` | `CompressResult: messages and original/compressed token counts` | `ai.compress.tryCompress(messages, { maxTokens: 4000 })` |

##### 摘要、预算与压缩策略字段

估算方法接收单段 `text` 或按时间排列的 `messages`。摘要与压缩使用消息数组，估算值用于预算。

| 输入对象 | 字段 | 默认值和作用 |
| --- | --- | --- |
| `SummaryOptions` | `model`、`temperature`、`systemPrompt`、`previousSummary` | 模型沿用摘要配置，温度默认 0.3。可覆盖提示词，提供前序摘要时将新消息合并进摘要 |
| `CompressOptions` | `strategy`、`maxTokens` | 默认见 [AI 配置](../configuration/ai.md)。`sliding-window` 移除最旧消息，`summary` 汇总旧消息，`hybrid` 先窗口后摘要。预算为 token 数，设 0 时取模型预算的 80% |
| `CompressOptions` | `preserveSystem`、`preserveLastN`、`summaryModel` | 默认保留系统消息。最近保留条数沿用配置，摘要模型可覆盖。受保护内容超过预算时返回 `CONTEXT_BUDGET_EXCEEDED` |

例如传 `{ strategy: 'sliding-window', maxTokens: 100, preserveLastN: 2 }`，成功结果的估算 `compressedTokens` 不超过 100，最近两条受保护。

#### 场景：估算与压缩上下文

```ts
const messages = [{ role: 'user' as const, content: 'Order is pending.' }]
// 估算该文本的 token 数，不调用模型，数值为近似。
const textTokens = ai.token.estimateText('Order is pending.') // estimate number
// 对上面单条用户消息估算 token，还计入消息结构开销。
const messageTokens = ai.token.estimateMessages(messages) // estimate including message overhead
```

输入具体文本和消息；输出非负估算数。summary.generate/summarize 和 compress.tryCompress 使用实际模型，下面的输入选项决定是否生成摘要以及保留哪些消息。

<a id="files"></a>

### 解析文本与文件：`ai.file`

Node 在 Worker 中调用已安装的 PDF 和 DOCX 解析器，也将大 HTML 的提取交给 Worker。原生解析器返回失败时可沿用 OCR 路径。AI 视频工具同样在 Worker 中校验和解压采集包、压缩渲染项目，实际渲染由受管作业执行。

先按类型和容量检查文件字节，再抽取文本；需要 OCR 的格式依赖已配置模型。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.file.parse(request)` | 识别文件并提取 | `request: FileParseRequest` (`signal` optional) | `FileParseResult; extraction is not HTML sanitization` | `ai.file.parse({ content: "<p>正文</p>", filename: "intro.html" })` |
| `ai.file.parseText(content, filename?)` | 直接提取文本 | `content: Uint8Array \| string, filename?: string` | `string` | `ai.file.parseText("Hello", "intro.txt")` |

##### 文件内容与解析选项

| 字段 | 必填、默认及作用 |
| --- | --- |
| `content`、`filename` | 内容必填，文本文档可传字符串，二进制传 `Buffer`。可选文件名辅助识别 MIME 类型。`parseText` 只接这两个直接参数，返回解析出的文本 |
| `options.mimeType`、`options.useOcr` | 可用 MIME 值覆盖检测。`useOcr: true` 将有 OCR 支持的输入交给视觉模型，按文件类型决定是否可用 |
| `options.model`、`options.systemPrompt` | 仅在 OCR 路径生效。优先使用请求指定的模型，其次使用 `llm.scenarios.ocr` 的模型 ID。提示词按请求、`file.systemPrompt`、内置提示的顺序取值 |
| `options.maxPages`、`options.outputFormat` | PDF 原生解析可限制页数，默认全部。输出默认 `text`，设 `markdown` 时支持的解析器保留标题等结构 |

例如将 `'<h1>标题</h1><p>正文</p>'` 作为 `guide.html` 解析并传 `{ outputFormat: 'markdown' }`，成功结果的 `method` 为 `html`，正文以 Markdown 标题保留章节。

#### 场景：解析文本与文件

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 把给定订单状态纯文本解析为统一文档结果；文本在解析结果中，失败时返回原失败结果。
const plainResult = await ai.file.parseText('Order status: pending.')
if (!plainResult.success)
  return plainResult
const plain = plainResult.data // parsed text result
```

parse 的输入是文件参数，parseText 的输入是文字；输出保留可供后续分块/索引的文本与元数据。格式不支持或读取失败必须停止后续导入。

#### 文件解析与页面展示的边界

向 `ai.file.parse({ content, filename, options: { outputFormat: 'markdown' } })` 传入业务文件内容和名称；先检查 `success`，再读取 `data.text`，纯文本输出选择 `outputFormat: 'text'`。HTML 使用 parse5 解析结构并迭代提取，忽略 script/style，保留标题、列表、链接、图片、引用、代码和表格等常见 Markdown 结构，不以截断正常文档规避畸形标签的正则回溯。

结果是文本或 Markdown，不是可信 HTML；界面使用文本绑定或框架的 `MarkdownRenderer`，不要直接交给 `{@html}`。配置、调用参数和错误码保持原有契约。

<a id="bounded-local-files"></a>

处理私有附件时设置 `options.mode: "local"`。PDF 需要安装 `pdfjs-dist`，DOCX 需要安装 `mammoth`。本地模式在 Node Worker 内解析，无需初始化 AI。普通模式沿用 OCR 回退。本地默认限制为单文件 4 MiB、PDF 100 页、DOCX 512 项及解压总量 24 MiB、输出 12000 个 UTF-16 单元、20 秒。页数或正文越限时返回带省略号的摘录及 `metadata.truncated: true`。输入超限、无文字、超时、取消或解析繁忙返回失败。

```ts
import { ai } from '@h-ai/ai'

// 在 Node 当前进程解析这段私有文字，无需初始化 AI。读取正文前检查成功状态。
const parsed = await ai.file.parse({
  content: new TextEncoder().encode('Internal review'),
  filename: 'review.txt',
  options: { mode: 'local', maxInputBytes: 1024, timeoutMs: 5000 },
})
if (parsed.success) {
  const body = parsed.data.text // "Internal review"
}
else {
  const errorCode = parsed.error.code
}
```

<a id="embeddings"></a>

### 生成文本向量：`ai.embedding`

为索引和查询使用相同模型与维度；批量结果按输入索引对应。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.embedding.embed(request)` | 通用向量请求 | `request: EmbeddingRequest` | `EmbeddingResponse` | `ai.embedding.embed({ input: "产品说明" })` |
| `ai.embedding.embedText(text)` | 单段向量 | `text: string` | `number[]` | `ai.embedding.embedText("产品说明")` |
| `ai.embedding.embedBatch(texts)` | 批量向量 | `texts: string[]` | `number[][] in input order` | `ai.embedding.embedBatch(["简介", "部署"])` |

##### 文本向量参数

| 字段 | 必填、默认及作用 |
| --- | --- |
| `input`、`text`、`texts` | 必填文本。`embed` 接受字符串或字符串数组。`embedText` 传单条文本，`embedBatch` 传字符串数组 |
| `model` | `embed` 可覆盖 embedding 场景模型，省略沿用当前配置 |
| `dimensions` | `embed` 可指定输出向量维数，省略沿用已配置维数或模型输出；仅在模型支持时传入，并与写入的向量集合维数一致 |

例如 `embed({ input: ['部署', '回滚'] })` 返回两项向量记录，每项的 `index` 对应原数组位置。只要向量数组时可用 `embedBatch(['部署', '回滚'])`。

#### 场景：生成文本向量

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 将指定订单安装文字送给嵌入模型，data 是单个数值向量；上游失败时返回原失败结果。
const oneResult = await ai.embedding.embedText('Order installation guide')
if (!oneResult.success)
  return oneResult
const one = oneResult.data // number[]
// 批量嵌入 Install 与 Refund，返回对应的两个向量，模型失败时返回原失败结果。
const batchResult = await ai.embedding.embedBatch(['Install', 'Refund'])
if (!batchResult.success)
  return batchResult
const batch = batchResult.data // vectors in input order
// 用相同文本读取完整嵌入响应，其中 data 项包含向量与索引；请求失败时返回原失败结果。
const detailedResult = await ai.embedding.embed({ input: ['Install', 'Refund'] })
if (!detailedResult.success)
  return detailedResult
const detailed = detailedResult.data // model, data, usage
```

输入分别为单条和两条文本。向量数值与维度取决于模型，详细响应中 index=0 对应 Install；不得伪造可复用的固定向量。

<a id="knowledge"></a>

### 发布、搜索与撤销知识：`ai.knowledge`

从文本或文件发布文档修订，再检索或问答；删除先撤销可见性，残留向量由 repair 补偿。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.knowledge.setup(options?)` | 准备集合 | `options?: KnowledgeSetupOptions` | `void; collection ready for ingest` | `ai.knowledge.setup()` |
| `ai.knowledge.ingest(input)` | 发布文本资料 | `input: KnowledgeIngestInput`。`documentId`、`content` 必填。可传 `cleanOptions` 和 `chunkOptions` 覆盖单篇文档处理配置 | 成功返回 `KnowledgeIngestResult`，包含 `revision` 和 `cleanupPending`。清洗或分块失败返回 `KNOWLEDGE_INGEST_FAILED` | `ai.knowledge.ingest({ documentId: "intro", content: "入门正文" })` |
| `ai.knowledge.ingestFile(input)` | 导入服务端文本文件 | `input: KnowledgeIngestFileInput`。`filePath` 必填，可传编码、文档信息及清洗分块选项 | `KnowledgeIngestResult` | `ai.knowledge.ingestFile({ filePath: "docs/intro.md" })` |
| `ai.knowledge.ingestBatch(inputs, onProgress?)` | 批量导入 | `inputs: KnowledgeIngestInput[], onProgress?: (progress: KnowledgeIngestBatchProgress) => void` | `KnowledgeIngestBatchResult with per-document outcomes` | `ai.knowledge.ingestBatch(documentInputs, onProgress)` |
| `ai.knowledge.retrieve(query, options?)` | 检索发布版本 | `query: string, options?: KnowledgeRetrieveOptions` | `KnowledgeRetrieveResult` | `ai.knowledge.retrieve("部署说明")` |
| `ai.knowledge.ask(query, options?)` | 基于知识回答 | `query: string, options?: KnowledgeAskOptions` | `KnowledgeAskResult` | `ai.knowledge.ask("如何恢复备份？")` |
| `ai.knowledge.findByEntity(entityName, options?)` | 按实体找资料 | `entityName: string, options?: EntityQueryOptions` | `EntityDocumentResult[]` | `ai.knowledge.findByEntity("订单")` |
| `ai.knowledge.listEntities(options?)` | 实体清单 | `options?: EntityListOptions` | `KnowledgeEntity[]` | `ai.knowledge.listEntities()` |
| `ai.knowledge.listDocuments(options?)` | 文档清单 | `options?: KnowledgeDocumentListOptions` | `KnowledgeDocumentInfo[]` | `ai.knowledge.listDocuments()` |
| `ai.knowledge.removeDocument(documentId, options?)` | 撤销文档 | `documentId: string, options?: KnowledgeDocumentRemoveOptions` | `void; may fail after visibility revocation if cleanup fails` | `ai.knowledge.removeDocument("intro")` |
| `ai.knowledge.repair(options?)` | 补偿残留向量 | `options?: KnowledgeRepairOptions` | `KnowledgeRepairResult with progress` | `ai.knowledge.repair({ offset: 0, limit: 100 })` |
| `ai.knowledge.deleteCollection(collection?)` | 撤销整个集合 | `collection?: string` | `void; cleanup tombstone remains` | `ai.knowledge.deleteCollection("retired-manual")` |

##### 集合、导入和检索参数

文件和单文档选项见下表。集合在首次导入或检索前分别调用 `setup` 准备。

| 入口 | 字段 | 用法与默认行为 |
| --- | --- | --- |
| `setup` | `collection`、`dimension` | 覆盖 `knowledge.collection` 和 `knowledge.dimension`，框架默认 `hai_ai_knowledge`、`1536`。维数须匹配 embedding 模型。复用已有向量集合时会校验其实际维数 |
| `ingest` | `documentId`、`content` | 必填。文档 ID 在集合内唯一，重用它会发布同一文档的新版本。`content` 传文档原始文本 |
| `ingest` | `title`、`url`、`metadata` | 可选引用标题、地址和附到分块的业务元数据。可用 `metadata: { category: 'deployment' }` 给文档分类，随后用相同字段检索 |
| `ingest`、`ingestFile` | `collection`、`enableEntityExtraction` | 默认使用知识配置中的集合和实体提取开关。`enableEntityExtraction: false` 仍会生成用于检索的向量 |
| `ingest`、`ingestFile` | `cleanOptions` | 按字段覆盖知识库清洗配置。默认保留缩进。全文整理空白可传 `normalizeWhitespace: true, trim: true` |
| `ingest`、`ingestFile` | `chunkOptions` | 可选对象包含 `mode`，其余字段覆盖知识库默认值。默认 `markdown`、`maxSize: 1500`、`overlap: 200`。例如换成 `{ mode: 'paragraph', maxSize: 100, overlap: 10 }` 时显式降低重叠，确保 `overlap < maxSize` |
| `ingestFile` | `filePath`、`encoding` | Node.js 端必填受信文本文件路径。`encoding` 默认 `utf-8`，读取结果作为待导入正文，路径写入引用 |
| `ingestFile` | `documentId`、`title`、`metadata` | ID 和标题各自默认使用文件名。同名文件需要分开保存时，为各自指定不同的 ID。元数据随分块发布 |
| `ingestBatch` | `inputs`、`onProgress` | 输入为 `ingest` 参数对象数组，逐份处理。可选同步回调在每份完成后收到 `completed`、`total`、`currentDocumentId` 和该份的 `result` 或 `error`。进度通知抛错时记录日志，并继续处理下一份。用 `data.failureCount` 和 `data.results` 检查文档失败 |
| `retrieve`、`ask` | `query`、`collection` | 必填搜索文本或问题，可选集合，默认 `knowledge.collection` |
| `retrieve`、`ask` | `topK`、`minScore`、`enableEntityBoost` | 最多返回 `topK` 条，默认 `10`。可指定向量匹配最低分。实体增强默认开启，关掉后按向量分数取结果 |
| `retrieve`、`ask` | `filter` | 传给向量后端的元数据条件。例如 `{ category: 'deployment' }` 限制检索范围。LanceDB 仅接受顶层字符串、有限数字、布尔值或 `null`，多个键同时匹配，`null` 匹配显式空值 |
| `ask` | `model`、`temperature`、`systemPrompt`、`messages` | 覆盖 LLM 模型和温度、知识问答的系统提示词，以及补充此前的对话消息。系统提示词仍会附上检索内容，当前问题放在历史之后 |
| `findByEntity` | `entityName`、`collection`、`type` | 必填搜索名称。默认数据库 Store 忽略大小写，对实体名称及别名做包含匹配。可按指定类型筛选，集合默认使用知识配置 |
| `listEntities` | `collection`、`type`、`keyword`、`limit` | 均可省略。默认数据库 Store 会扫描全部集合的当前发布版，按名称排序。`keyword` 匹配名称和别名，可用 `limit` 限制条数 |
| `listDocuments` | `collection`、`offset`、`limit` | 集合默认用知识配置。默认 Store 从偏移 `0` 开始，省略 `limit` 时返回剩余可见文档。分页示例 `{ offset: 20, limit: 20 }` 跳过前二十条 |
| `removeDocument`、`deleteCollection` | `documentId`、`collection` | 前者必填文档 ID，并通过第二参数 `{ collection }` 指定集合。后者直接接收集合名。两者缺省集合均为 `knowledge.collection` |
| `repair` | `collection`、`offset`、`limit` | 集合默认用知识配置。从清单偏移 `0` 检查，包括已删除文档的补偿记录。`limit` 默认 `100`，允许整数 `1–1000` |

清洗和分块的各个字段见 [Datapipe 调用参数](datapipe.md#call-options)。

#### 场景：发布、搜索与撤销知识

文档向量存在，不等于该修订已对检索可见。下图区分新修订准备、条件发布和旧向量清理。

![知识入库：准备修订、发布、清理](../images/function-ai-knowledge-publication.svg)

新修订只有发布成功后才成为检索使用的当前版本。旧向量清理失败时，成功结果可能带 cleanupPending，由 repair 后续补偿；删除则先撤销可见性再清理。搜索必须核对已发布版本，不能把向量库中仍存在的旧块重新当成当前资料。

示例中的 Markdown 文档含一行缩进代码。默认清洗保留四个前导空格，`# maintenance note` 留在代码行内，整份说明作为一个章节分块。导入纯文本时，可用本次调用的 `cleanOptions: { normalizeWhitespace: true, trim: true }` 整理空白。清洗或分块失败时，导入在生成向量前停止，失败结果保留原始原因，先前发布的版本继续可查。[知识导入配置](../configuration/ai.md#knowledge)

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 无参创建默认知识集合和版本清单，成功无数据；初始化失败不导入文档。
const setupResult = await ai.knowledge.setup()
if (!setupResult.success)
  return setupResult
const restartGuide = '# Restart the service\n\n    # maintenance note\n\nRestart the service after updating configuration.'
// 把含缩进代码的重启说明导入 demo-intro，默认配置下发布一个分块。清洗或分块失败时直接返回错误。
const publishedResult = await ai.knowledge.ingest({ documentId: 'demo-intro', content: restartGuide })
if (!publishedResult.success)
  return publishedResult
const published = publishedResult.data
// 在默认知识库检索重启条件，返回相关片段及引用，存储不可用等失败时返回原失败结果。
const matchesResult = await ai.knowledge.retrieve('When should the service restart?')
if (!matchesResult.success)
  return matchesResult
const matches = matchesResult.data
// 以相同问题在检索上下文上生成回答，返回答案与信源；检索或模型失败时返回原失败结果。
const answerResult = await ai.knowledge.ask('When should the service restart?')
if (!answerResult.success)
  return answerResult
const answer = answerResult.data
// 无参读默认集合的可见文档清单，本例包含 demo-intro。
const documentsResult = await ai.knowledge.listDocuments()
if (!documentsResult.success)
  return documentsResult
const documents = documentsResult.data
// 无参读取导入产生的实体列表，实际项由提取结果决定。
const entitiesResult = await ai.knowledge.listEntities()
if (!entitiesResult.success)
  return entitiesResult
const entities = entitiesResult.data
// 按 service 实体查询关联文档，没有匹配时列表可为空。
const relatedResult = await ai.knowledge.findByEntity('service')
if (!relatedResult.success)
  return relatedResult
const related = relatedResult.data
// 按导入时的 ID 删除文档的可见版本，成功无业务数据；清理失败按错误处理。
const removeDocumentResult = await ai.knowledge.removeDocument('demo-intro')
if (!removeDocumentResult.success)
  return removeDocumentResult
// no longer visible to retrieval
// 从偏移 0 恢复至多 100 条清单的过期暂存或旧向量清理，返回恢复进度。
const repairedResult = await ai.knowledge.repair({ offset: 0, limit: 100 })
if (!repairedResult.success)
  return repairedResult
const repaired = repairedResult.data // cleanup progress
```

使用独立测试集合。输出文档修订、匹配、回答和清理进度依实际存储和模型而定。

#### 场景：导入文件并统计批量结果

在 Node.js 服务端使用已准备好的集合，`docs/intro.md` 由应用提供。为文件指定业务 ID，随后批量导入两份纯文本手册。

```ts
// 读取 UTF-8 文件并发布 intro-file，失败时返回读取或导入错误。
const file = await ai.knowledge.ingestFile({ filePath: 'docs/intro.md', encoding: 'utf-8', documentId: 'intro-file' })
if (!file.success)
  return file

const progress: string[] = []
// 顺序导入两条手册。回调逐份记录进度，汇总包含每份的结果或错误。
const batch = await ai.knowledge.ingestBatch([
  { documentId: 'startup', content: 'Start the service after updating its configuration.' },
  { documentId: 'backup', content: 'Verify the backup before upgrading.' },
], ({ completed, total, currentDocumentId }) => {
  progress.push(`${completed}/${total}: ${currentDocumentId}`)
})
if (!batch.success)
  return batch
const failedIds = batch.data.results.filter(item => item.error).map(item => item.documentId)
```

两份文档均处理完毕时，`progress` 依次记录 `1/2: startup` 和 `2/2: backup`。`failedIds` 表示这批需要检查的文档。

#### 发布修订与补偿清理

Knowledge 每次导入生成唯一 `revision` 和分块 ID，先完整准备分块、向量及实体，再持久化暂存清单、写入向量，最后通过共享 Store CAS 一次发布正文、实体和元数据。相同文档并发重建只允许一个写入者；失败时保留完整旧版，缩短文档不会留下可见旧尾块。检索只接受当前发布版本，并在发布穿插时重试，持续冲突返回错误供调用方重试。向量候选可能按需扩大，清理积压会增加查询成本。

`ingest` 成功结果包含 `revision` 与 `cleanupPending`：后者为 true 表示新版本已经发布，但旧向量删除仍待补偿。调用 `repair({ collection, offset, limit })` 分页重试；`setup` 自动检查前 100 份清单，生产环境应定期扫描全部页。暂存期限为存储端时钟的 5 分钟，超时写入者不能发布；故障暂存的永久墓碑用于反复删除迟到的外部写入，不能随日志保留期删除。SQL 与 vecdb 不组成跨库事务，恢复依赖持久清单和持续补偿。`removeDocument` / `deleteCollection` 先撤销可见性，清理失败返回错误；集合删除保留空向量集合及代际墓碑以支持补偿，重新 setup 不显示上一代内容。

默认 DB Store 传播集合查询/创建及向量写入失败。LanceDB 使用持久主键原子 merge；Qdrant 写入/删除等待应用完成，计数使用精确计数。多节点必须共享关系存储和服务端向量后端；自定义 `KnowledgeStore` 须实现相同的版本发布与补偿契约。

使用 LanceDB 时，集合维度与 metric 随 Arrow schema 持久化；连接 metric 只影响新集合。重启后复用同一持久目录，embedding 维数改变时重建匹配集合；多个节点各自的本地路径不会自动共享，分布式 Knowledge 推荐服务端向量后端。

Knowledge 的 `retrieve/ask` 及默认 DB Store 会将 `filter` 传给向量 Provider，过滤校验/查询失败会向上传播；Knowledge 返回 `KNOWLEDGE_RETRIEVE_FAILED`（ask 包装为 `RAG_FAILED`），不会伪装成空结果。LanceDB 的过滤只支持顶层键的 string/有限 number/boolean/null AND 精确匹配，例如 `{ tenant: 'acme', active: true }`；null 不匹配缺失字段，不支持对象/数组/undefined。条件在向量 topK 前执行；其它后端的 null/复杂值语义须单独核对。LanceDB 元数据改用原生 JSON 字段，仍可保存嵌套 JSON；旧字符串元数据集合须重建后才能写入或过滤。

Knowledge 分块直接遵循 datapipe 的单位与硬上限：word 为词，其他为 Unicode code point，保留清洗后文本的分隔符；AI 默认 chunkOptions 仍为 markdown/maxSize=1500/overlap=200，覆盖较小 maxSize 时须同时保证继承的 overlap 小于它。分块配置/表达式失败返回 KNOWLEDGE_INGEST_FAILED，embedding 与版本发布均不会执行，不退回整篇文本绕过预算。

<a id="retrieval"></a>

### 登记检索源并排序：`ai.retrieval`、`ai.rerank`

先登记向量集合来源，再检索候选；需要时用 rerank 对候选做第二次排序。

检索源指向 Knowledge 管理的集合时，内置 Store 会为 `ai.retrieval` 和 `ai.rag` 只返回当前发布版本。已撤销集合返回空匹配，即使物理向量还需要补偿清理。普通集合直接查询向量。参见[知识发布与检索](#knowledge)。

自定义 `KnowledgeStore` 可通过 `collectionExists` 和 `searchVectors` 提供活跃集合的已发布结果。若撤销后仍保留物理集合或向量，实现可选的 `searchManagedVectors`。对已撤销集合返回空数组，仅对从未受管的集合返回 `undefined`，以允许普通向量检索。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.retrieval.addSource(source)` | 登记检索源 | `source: RetrievalSource` | `void` | `ai.retrieval.addSource({ id: "docs", collection: "manual" })` |
| `ai.retrieval.removeSource(sourceId)` | 撤销检索源 | `sourceId: string` | `void` | `ai.retrieval.removeSource("docs")` |
| `ai.retrieval.listSources()` | 列出可用检索源 | 无参数 | `direct Promise<RetrievalSource[]>` | `ai.retrieval.listSources()` |
| `ai.retrieval.retrieve(request)` | 向量检索 | `request: RetrievalRequest` | `RetrievalResult` | `ai.retrieval.retrieve({ query: "部署" })` |
| `ai.rerank.rerank(request)` | 重排文档对象 | `request: RerankRequest` | `RerankResponse with model/results` | `ai.rerank.rerank({ query: "部署", documents: ["配置说明"] })` |
| `ai.rerank.rerankTexts(query, texts, topN?)` | 重排文本候选 | `query: string, texts: string[], topN?: number` | `RerankItem[] with index/relevanceScore` | `ai.rerank.rerankTexts("部署", ["配置说明"], 1)` |
| `ai.retrieval.sources.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.retrieval.sources.list()` |
| `ai.retrieval.sources.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.retrieval.sources.get("docs")` |
| `ai.retrieval.sources.register(input)` | 登记数据库定义 | `input: z.input<typeof RetrievalSourceSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.retrieval.sources.register(sourceDefinition)` |
| `ai.retrieval.sources.update(input, expectedVersion?)` | 按版本替换定义 | `input: z.input<typeof RetrievalSourceSchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.retrieval.sources.update(sourceDefinition, current.version)` |
| `ai.retrieval.sources.remove(id, expectedVersion?)` | 删除数据库定义 | `id: string, expectedVersion?: string`。可传上次读取的版本检测并发更新 | `HaiResult<void>` | `ai.retrieval.sources.remove("docs", current.version)` |

##### 检索源、请求与重排参数

| 入口或对象 | 字段 | 用法与默认行为 |
| --- | --- | --- |
| `RetrievalSource` | `id`、`collection` | 必填。`id` 用于请求时选择来源，`collection` 对应已写入的向量集合 |
| `RetrievalSource` | `name`、`url` | 可选显示名和来源地址。向量记录缺少标题或地址时，引用使用这里的值 |
| `RetrievalSource` | `topK`、`minScore`、`filter` | 来源的候选数默认 `5`。可选最低相似分和向量后端支持的元数据过滤条件，例如 `{ category: 'deployment' }`。分数条件省略时不增加来源阈值 |
| `retrieve` | `query`、`sources` | `query` 是待检索的文本。`sources` 传来源 ID 数组，例如 `['docs']`。省略或传 `[]` 均会搜索全部登记的来源 |
| `retrieve` | `topK`、`minScore` | `topK` 同时覆盖每个源的候选数和合并结果的返回上限。省略时，各源使用自身 `topK` 或 `5`，最多返回 `10` 条。`minScore` 覆盖各源阈值 |
| `retrieve` | `enableRerank`、`rerankModel` | 默认按向量分数排序。设 `enableRerank: true` 时用已初始化的重排能力，`rerankModel` 可覆盖重排模型。重排不可用或失败时使用向量分数 |
| `rerank` | `query`、`documents` | 必填查询及候选文本数组。需要保留业务 ID 时传 `{ text, id? }[]` |
| `rerank` | `model`、`topN`、`returnDocuments` | 模型默认按重排配置选择。`topN` 限制返回数，省略则请求全部候选排名。`returnDocuments` 默认 `false`，设为 `true` 时结果包含正文 |
| `rerankTexts` | `query`、`texts`、`topN` | 必填查询及候选字符串列表，可选排名条数。`topN: 1` 只请求最高分候选 |
| `sources.update`、`sources.remove` | `expectedVersion` | 传入最近一次 `sources.get` 对数据库来源返回的版本。指定版本不匹配会返回冲突 |

#### 场景：登记检索源并排序

先准备与 embedding 维度匹配并已入库的 manual 集合，再登记 docs。结果分数由实际后端决定；移除来源不删除文档。

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 登记指向 manual 向量集合的 docs 源，成功无数据；重复 ID 会失败。
const addSourceResult = await ai.retrieval.addSource({ id: 'docs', collection: 'manual' })
if (!addSourceResult.success)
  return addSourceResult
try {
  // 无参读取当前检索源数组，本例已含 docs；这里直接返回数组。
  const sources = await ai.retrieval.listSources() // direct RetrievalSource[]
  // 只在 docs 查询 deployment 的最多五个候选，结果含匹配项和引用；来源不可用或检索失败时返回原失败结果。
  const foundResult = await ai.retrieval.retrieve({ query: 'deployment', sources: ['docs'], topK: 5 })
  if (!foundResult.success)
    return foundResult
  const found = foundResult.data
  // 用 deployment 作为相关性查询重排两篇固定候选，返回排序项及分数；模型失败时返回原失败结果。
  const rankedResult = await ai.rerank.rerank({ query: 'deployment', documents: ['Deployment guide', 'Refund policy'] })
  if (!rankedResult.success)
    return rankedResult
  const ranked = rankedResult.data
// 以相同查询对两篇文本重排，只返回最高分的一条排名，包含原索引和分数。
  const textsResult = await ai.rerank.rerankTexts('deployment', ['Deployment guide', 'Refund policy'], 1)
  if (!textsResult.success)
    return textsResult
  const texts = textsResult.data
  // found has source candidates; ranked/texts carry original indexes and relevance scores.
}
finally {
  // 删除本例登记的 docs 源，成功无业务数据；找不到源会失败。
  const removeSourceResult = await ai.retrieval.removeSource('docs')
  if (!removeSourceResult.success)
    return removeSourceResult
}
```

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_retrieval_sources(definition: Parameters<typeof ai.retrieval.sources.register>[0]) {
  // 将调用方的完整检索源定义保存为数据库条目，取得检索源版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.retrieval.sources.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的检索源目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.retrieval.sources.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回检索源定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.retrieval.sources.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的检索源定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.retrieval.sources.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例检索源条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.retrieval.sources.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="rag"></a>

### 基于来源回答并引用：`ai.rag`

把问题与已登记来源传给 RAG，消费回答时同时保留引用，流式场景逐事件读取。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.rag.query(query, options?)` | 带引用回答 | `query: string, options?: RagOptions` | `RagResult: answer, context, citations, query, model` | `ai.rag.query("如何部署？", { sources: ["docs"] })` |
| `ai.rag.queryStream(query, options?)` | 带引用流式回答 | `query: string, options?: RagOptions` | `AsyncIterable<RagStreamEvent>` | `ai.rag.queryStream("如何部署？", { sources: ["docs"] })` |

##### 问题和 `RagOptions`

两种回答方式均接收必填的 `query` 字符串和可选的 `options` 对象。

| 选项 | 默认值与用途 |
| --- | --- |
| `sources` | 检索源 ID 列表。省略或传 `[]` 均搜索全部登记来源。只让本次请求查部署文档时传 `['docs']`，来源先由应用完成授权 |
| `topK`、`minScore` | `topK` 默认 `5`，同时限制每个源的候选数和用于回答的总上限。`minScore` 覆盖来源的最低相似分，省略时沿用来源设置 |
| `enableRerank`、`rerankModel` | 设 `true` 时启用已初始化的重排，`rerankModel` 可覆盖重排模型。默认使用向量分数 |
| `model`、`temperature` | 可覆盖生成回答的模型和采样温度。省略时沿用 LLM 配置，示例 `temperature: 0.2` 降低采样随机性 |
| `systemPrompt`、`messages` | `systemPrompt` 覆盖内置的基于来源回答提示，检索上下文仍会附在其中。`messages` 放以前的对话，框架在后面添加当前 `query` |
| `formatContext` | 回调接收检索结果 `RagContextItem[]` 并返回给模型的字符串。默认使用带编号的来源列表。自定义例子 `items => items.map(item => item.content).join('\n\n')` 只把片段正文拼进提示 |
| `objectId`、`sessionId` | 传入由服务端确定的主体 ID 和会话 ID，用于内部 LLM 的历史保存。启用持久化并提供 `objectId` 时，省略会话 ID 则使用 `default` |
| `enablePersist` | 默认允许内部 LLM 保存历史。已由应用记录该轮对话时可传 `false` |
| `signal` | 可传请求的 `AbortSignal`，用于取消 LLM 生成阶段 |

#### 场景：引用已发布的配送政策

在隔离的测试集合中运行。先按配置说明登记嵌入模型与 `shipping-docs`，并准备有权使用该来源的测试应用。 [知识导入与检索配置](../configuration/ai.md#knowledge)

```ts
import { ai } from '@h-ai/ai'

export async function answerShippingQuestion() {
  // 在隔离测试存储准备配置中的集合。准备失败时停止。
  const setup = await ai.knowledge.setup()
  if (!setup.success)
    return setup

  // 发布配送规则。客户端可使用 title 和 url 展示出处。
  const published = await ai.knowledge.ingest({
    documentId: 'shipping-policy',
    title: 'Shipping policy',
    url: 'https://orders.example.com/help/shipping',
    content: 'Express delivery takes two business days.',
  })
  if (!published.success)
    return published

  // 仅在已授权来源中检索并生成。成功结果包含正文与引用。
  const answer = await ai.rag.query('How long does express delivery take?', {
    sources: ['shipping-docs'],
    enablePersist: false,
  })
  if (!answer.success)
    return answer
  return {
    text: answer.data.answer,
    citations: answer.data.citations,
  }
}
```

成功得到回答文字和引用数组。核对 `citations` 是否包含文档 `shipping-policy` 和配置中的来源集合。生成措辞随模型变化。界面可以根据引用中的 `title` 和 `url` 显示资料链接。 [检索响应结构](../data/ai.md#api-payloads)

#### 场景：基于来源回答并引用

```ts
// 以下为应用异步业务函数体片段；失败时返回原结果。
// 从 docs 检索部署信息并交给模型作答，结果含答案、上下文和引用，检索或模型失败时返回原失败结果。
const answerResult = await ai.rag.query('How do I deploy?', { sources: ['docs'] })
if (!answerResult.success)
  return answerResult
const answer = answerResult.data
// answer contains answer, context, citations, query and model
// 对同一部署问题和 docs 源流式查询，依次消费检索上下文、文本增量及结束事件。
for await (const event of ai.rag.queryStream('How do I deploy?', { sources: ['docs'] })) {
  // Render only events applicable to the UI; preserve citation events as references.
}
```

docs 必须是已登记且可访问的来源。回答文字不固定，引用指向实际检索内容；迭代失败需要上报，不能把半段文字当完整成功。

<a id="reasoning"></a>

### 执行多步推理：`ai.reasoning`

为复杂任务显式选择推理请求，消费最终结果或流式事件；工具权限仍由宿主控制。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.reasoning.run(query, options?)` | 多步骤求解 | `query: string, options?: ReasoningOptions` | `ReasoningResult` | `ai.reasoning.run("审查方案", { strategy: "cot" })` |
| `ai.reasoning.runStream(query, options?)` | 观察推理过程 | `query: string, options?: ReasoningOptions` | `AsyncIterable<ReasoningStreamEvent>` | `ai.reasoning.runStream("审查方案", { strategy: "react" })` |

##### 推理选项

| 字段 | 默认值和作用 |
| --- | --- |
| `query`、`options.strategy`、`maxRounds` | 问题字符串必填。策略默认 `react`，也可选一次生成的 `cot` 或先规划后执行的 `plan-execute`。迭代上限默认 10 |
| `model`、`planModel`、`executeModel` | 可覆盖推理模型。规划和执行模型仅在 `plan-execute` 生效，各自依次回退到 `model`、对应阶段场景、推理场景 |
| `systemPrompt`、`messages`、`temperature` | 可覆盖策略提示词、插入当前问题前的历史消息并控制采样温度 |
| `objectId`、`sessionId`、`enablePersist` | 可传可信主体和会话。内部 LLM 默认允许记录，已有上下文存储时可关闭 |
| `tools`、`signal` | `react` 和 `plan-execute` 可传已授权工具注册器。取消信号中止本次推理等待与生成 |

例如 `{ strategy: 'cot', enablePersist: false }` 为当前问题执行一次策略调用，成功返回生成的答案，无须提供工具注册器。

#### 场景：比较两种配送时效

用推理模型比较两个承诺时效。`cot` 由模型求解。

```ts
import { ai } from '@h-ai/ai'

export async function compareDeliveryDates() {
  // 传入计算问题与策略。成功时得到答案，模型和策略失败由 HaiResult 返回。
  const result = await ai.reasoning.run(
    'Express takes 2 business days and standard takes 5. How many business days earlier does express arrive?',
    { strategy: 'cot', enablePersist: false },
  )
  if (!result.success)
    return result
  return result.data.answer
}
```

成功时展示模型给出的时效差，预期结论为快递早 3 个工作日。`runStream` 可用于展示执行阶段，迭代中遇到错误时结束本次请求。

<a id="audio"></a>

### 转写与合成语音：`ai.audio`

先查询模型能力，再选择完整音频或流式调用；客户端 WebSocket 通过服务端签发的短期 ticket 认证。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.audio.transcribe(request)` | 识别完整音频 | `request: TranscriptionRequest` | `TranscriptionResult: text, language?, segments?` | `ai.audio.transcribe({ audio: { data: wavBytes, format: "wav" } })` |
| `ai.audio.transcribeStream(request)` | 持续语音识别 | `request: TranscriptionStreamRequest`。提供完整音频或音频分片流 | `AsyncIterable<TranscriptionEvent>` | `ai.audio.transcribeStream(transcriptionInput)` |
| `ai.serializePlayableAudio(audio)` | 把 `AudioContent` 转为浏览器可播放的负载 | WAV、MP3 直接编码。PCM16 要求正整数 `sampleRate`、`channels` 为 1 或 2（默认 1）、字节数是 `2 × channels` 的倍数 | 同步 `HaiResult<PlayableAudio>`，含 `audioBase64`、`mimeType`、`format`。PCM16 封装为 WAV。格式不支持或参数无效时返回 `AUDIO_UNSUPPORTED_INPUT` 或 `AUDIO_INVALID_REQUEST` | `ai.serializePlayableAudio({ data: new Uint8Array(320), format: "pcm16", sampleRate: 16000 })` |
| `ai.audio.synthesize(request)` | 合成完整语音 | `request: SynthesisRequest` | `HaiResult<SynthesisResult>`，`data` 为音频字节和格式，可含采样信息、`durationMs` 与生成元数据 | `ai.audio.synthesize({ text: "你好" })` |
| `ai.audio.synthesizeStream(request)` | 按段合成 | `request: SynthesisStreamRequest`。提供一个 `{ id, text }` 文本段或这些文本段的异步流 | `AsyncIterable<SynthesisEvent>` | `ai.audio.synthesizeStream(synthesisInput)` |
| `ai.audio.getCapabilities(request)` | 按当前模型目录检查能力 | `request: AudioCapabilitiesRequest`。`operation` 选 `transcribe` 或 `synthesize`，可指定模型 | `Promise<HaiResult<AudioModelCapabilities>>`。读取合并目录，无需调用模型服务 | `await ai.audio.getCapabilities({ operation: "synthesize" })` |
| `ai.audio.models.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.audio.models.list()` |
| `ai.audio.models.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.audio.models.get("speech")` |
| `ai.audio.models.register(input)` | 登记数据库定义 | `input: z.input<typeof AudioModelEntrySchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.audio.models.register(audioModelDefinition)` |
| `ai.audio.models.update(input, expectedVersion?)` | 按版本替换定义 | `input: z.input<typeof AudioModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.audio.models.update(audioModelDefinition, current.version)` |
| `ai.audio.models.remove(id, expectedVersion?)` | 删除数据库定义 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.audio.models.remove("speech", current.version)` |

##### 识别、合成和能力查询字段

| 输入对象 | 字段 | 必填、默认及条件 |
| --- | --- | --- |
| `AudioContent`、`AudioInputStream` | `data` 或 `chunks`、`format`、`sampleRate`、`channels` | 必填完整字节或异步字节流与编码。编码可为 `pcm16/wav/mp3/opus`。流式输入以及裸 PCM 必须提供采样率（Hz）。声道可为 1 或 2，默认 1 |
| `TranscriptionOptions` | `language`、`contextHints`、`timestampGranularities`、`vad` | 可选语言提示、热词、时间戳和语音活动检测。语言省略由模型判断。粒度为 `segment` 或 `word`。支持情况按模型查询 |
| `SynthesisRequest`、`SynthesisStreamRequest` | `text` | 完整合成传字符串，流式传 `{ id, text }` 或其异步序列。流式 ID 用于对应音频事件 |
| `SynthesisOptions` | `language`、`voice`、`speakerReference`、`styleReference`、`styleStrength`、`instruction` | 可选语言、音色、说话人和风格参考及提示词。参考对象含 `audio`、可选 `transcript/language`，强度范围 0–1。音色省略用模型默认 |
| `SynthesisOptions` | `speed`、`format`、`sampleRate` | 速度倍数 1 表示正常。输出格式省略时用模型默认，可指定采样率（Hz） |
| 仅完整合成 | `targetDurationMs`、`durationToleranceMs` | 目标时长是正整数毫秒。容差为非负整数毫秒，提供时要求目标时长。目标时长与 `speed` 互斥，模型须支持目标时长 |
| 识别和合成选项 | `model`、`strictCapabilities`、`signal` | 模型省略按识别或合成场景选择。严格模式默认关闭；开启时，不支持请求的高级能力会提前失败。信号可取消调用 |
| `AudioCapabilitiesRequest`、`models` 资源方法 | `operation`、`model`、模型定义及版本 | 能力查询必须传 `transcribe` 或 `synthesize`，可指定模型。模型注册、更新字段见 [AI 配置](../configuration/ai.md)，版本使用模型目录读回的值 |
| `ai.blobToWav` | Convert browser audio | `blob: Blob, options?: AudioWavOptions` | `Promise<Blob>`, audio/wav; rejects on invalid input | `ai.blobToWav(blob, { maxDurationSeconds: 30 })` |
| `ai.createAudioRecorder` | Manage microphone recording | `audio?, encoding?, timesliceMs?, maxDurationSeconds?, maxInputBytes?, onStop, onError?` | Browser recorder with `start/stop/snapshot/close` | `ai.createAudioRecorder({ onStop })` |

例如用 `{ timestampGranularities: ['word'], strictCapabilities: true }` 识别已准备好的音频。支持词级时间轴时，可读取词的起止毫秒；所选模型不支持时，会在发请求前返回能力错误。

#### 场景：把合成语音送回识别

在已初始化的 Node 服务中使用 `speech-out` 和 `speech-in` 测试一段快递通知。模型需分别支持 WAV 合成和识别。 [音频模型配置](../configuration/ai.md#media)

```ts
import { ai } from '@h-ai/ai'

export async function voiceRoundTrip() {
  // 查询本次合成模型能力。这里只读取目录，确保模型已登记。
  const capabilities = await ai.audio.getCapabilities({ operation: 'synthesize', model: 'speech-out' })
  if (!capabilities.success)
    return capabilities

  // 用配置中的模型将测试句子合成为 WAV。
  const speech = await ai.audio.synthesize({
    text: 'Your order has shipped.',
    model: 'speech-out',
    format: 'wav',
  })
  if (!speech.success)
    return speech

  // 使用同一份 WAV 检查识别链路，返回文字或供应商失败。
  return ai.audio.transcribe({
    audio: speech.data,
    model: 'speech-in',
  })
}
```

应用检查调用结果的 `success`，用 `data.text` 核对与源句子含义一致。单词大小写和标点取决于识别模型。实时输入与浏览器录音按下节接入。

#### 场景：按模型能力转写与合成

先在 `ai.init()` 中注册语音模型并映射默认识别/合成模型。凭据默认回退到平台环境变量；只有 LLM 与语音模型确认使用同一凭据时，才显式启用 `inheritLlmApiKey`：

平台（`provider`）表示调用协议而非部署位置：`openai` / `mimo` / `qwen` / `doubao` 为云服务；`whisper`（ASR）/ `indextts`（TTS）为可自托管协议，无 canonical 端点，必须显式配置 `baseUrl`，同一协议可切换多个 Endpoint（云 / 内网 / 本地）而不改业务代码。云平台缺少凭据返回 `CONFIGURATION_ERROR`；自托管平台可无凭据（配置 `apiKey` 后按 `Authorization: Bearer` 发送）。

```ts
// 用下方实时和自托管配置初始化语音模型，默认识别 asr、合成 tts；配置错误时不开始会话。
const initializedAudio = await ai.init({
  llm: {
    apiKey: process.env.HAI_AI_LLM_APIKEY,
  },
  audio: {
    inheritLlmApiKey: true,
    models: [
      {
        id: 'asr',
        provider: 'qwen',
        model: 'qwen3-asr-flash-realtime',
        operations: ['transcribe']
      },
      {
        id: 'tts',
        provider: 'qwen',
        model: 'qwen3-tts-flash-realtime',
        operations: ['synthesize']
      },
      // 自托管：whisper / indextts 必须显式配置 baseUrl
      {
        id: 'whisper',
        provider: 'whisper',
        model: 'faster-whisper-large-v3',
        operations: ['transcribe'],
        baseUrl: 'http://127.0.0.1:8101/v1'
      },
      {
        id: 'indextts',
        provider: 'indextts',
        model: 'indextts-2.5',
        operations: ['synthesize'],
        baseUrl: 'http://127.0.0.1:8102/v1'
      },
    ],
    transcribeModel: 'asr',
    synthesizeModel: 'tts',
  },
})

if (!initializedAudio.success)
  throw new Error(initializedAudio.error.message)

// 实时会话启动前按操作校验模型能力
// 按合成操作检查配置 ID tts 的能力，成功读到流式音频开关；模型未知或不支持操作时失败。
const caps = await ai.audio.getCapabilities({ operation: 'synthesize', model: 'tts' })
if (caps.success && caps.data.synthesize?.streamingAudioOutput) { /* 可实时 TTS */ }
```

完整识别输入应用读取的 WAV 字节，成功返回文本、检测语言及可选时间轴；时间单位为毫秒。说话人参考指定音色，风格参考指定表达方式，两者都传带格式的 `AudioContent`，不是裸字节：

```ts
import { ai } from '@h-ai/ai'
import type { AudioContent } from '@h-ai/ai'

async function transcribeFile(wavBytes: Uint8Array) {
  // 将调用方 WAV 字节送往 whisper，要求中文、语音检测及段/字级时间戳；成功返回转录结果，模型或输入失败返回错误。
  return ai.audio.transcribe({
    audio: { data: wavBytes, format: 'wav' },
    language: 'zh',
    contextHints: ['专有名词'],
    timestampGranularities: ['segment', 'word'],
    vad: true,
    model: 'whisper',
  }) // HaiResult<TranscriptionResult>；调用方先检查 success。
}

async function cloneVoice(speakerWav: AudioContent, styleWav: AudioContent) {
  // 把下方文本和讲话人/风格参考交给 indextts，目标约 3280 毫秒；成功含音频和时长匹配状态，不触发播放。
  return ai.audio.synthesize({
    text: '我们下午三点出发。', language: 'zh', model: 'indextts',
    speakerReference: { audio: speakerWav, language: 'ja' },
    styleReference: { audio: styleWav },
    styleStrength: 0.8,
    targetDurationMs: 3280, // 目标时长，与 speed 互斥。
    durationToleranceMs: 120,
  }) // 成功含音频字节及 metadata.durationMatched；不自动播放。
}
```

流式识别输入应用提供的16 kHz单声道 PCM16 分片；流式合成输入带稳定编号的文本段。下面的 `onEvent` 由应用实现，分别更新转写结果、准备解码器或写入播放器。逐事件等待消费，不把整段录音或音频无限积压在数组中；应用结束会话时中止传入的 signal，并关闭录音与播放资源。

```ts
import { ai } from '@h-ai/ai'
import type { SynthesisEvent, TranscriptionEvent } from '@h-ai/ai'

async function readMicrophone(
  chunks: AsyncIterable<Uint8Array>,
  onEvent: (event: TranscriptionEvent) => Promise<void>,
  signal: AbortSignal,
) {
  // 把采集器的 16 kHz 单声道 PCM16 分块和取消信号交给流式识别，得到转录或语音边界事件；上游失败从流抛出。
  for await (const event of ai.audio.transcribeStream({
    audio: { chunks, format: 'pcm16', sampleRate: 16000, channels: 1 }, signal,
  })) {
    await onEvent(event)
  }
}

async function streamSpeech(onEvent: (event: SynthesisEvent) => Promise<void>, signal: AbortSignal) {
  // 用 answer-1 文本、Cherry 音色、语气提示和取消信号合成音频。迭代收到分段与音频事件，上游失败从流抛出。
  for await (const event of ai.audio.synthesizeStream({
    text: { id: 'answer-1', text: '欢迎参加访谈。' },
    voice: 'Cherry', instruction: '用轻快的语气', signal,
  })) {
    await onEvent(event)
  }
}
```

识别事件包括 `speech_started`、`transcript`、`speech_stopped`，以模型能力为准。合成按 `segment_started → audio* → segment_done` 输出；第一种事件提供真实编码、采样率和声道数，audio 携带字节。`segment_done` 仅表示该段合成完毕，实际播放完毕必须由播放器确认。流迭代的异常应由调用方捕获并结束本次会话。

`ai.audio.synthesize` 返回统一的 `AudioContent` 字节。需要通过 API 返回浏览器可播放的 Base64 负载时，使用 `ai.serializePlayableAudio(result.data)`；该函数会将 `pcm16` 补齐为 WAV 容器，并透传 WAV/MP3：

```ts
import { ai } from '@h-ai/ai'

export async function createPreviewAudio(text: string) {
  // 用默认合成模型和 Cherry 音色合成调用方传入的文本，成功得到音频字节与格式；上游失败直接返回。
  const synthesized = await ai.audio.synthesize({ text, voice: 'Cherry' })
  if (!synthesized.success)
    return synthesized
  // 把合成成功的字节编码成可通过 JSON 传输的音频 DTO；格式或内容不合法时返回失败。
  return ai.serializePlayableAudio(synthesized.data)
}
```

本例假设已经初始化 AI，并选用了支持 `Cherry` 音色的合成模型。调用 `createPreviewAudio('欢迎参加访谈。')` 后检查 `success`，成功时将可播放负载交给浏览器；失败时保留合成或序列化的错误。

`OptionalSecretSchema` 统一用于 LLM、Audio 与 Image 的可选密钥字段：YAML `null`、空字符串和纯空白字符串都会规范化为 `undefined`。语音密钥优先级为模型条目 `apiKey` → 启用继承后的 LLM `apiKey` → 对应平台环境变量；`inheritLlmApiKey` 默认关闭，避免跨供应商误用密钥。

> `synthesizeStream` 严格按 `segment_started → audio* → segment_done` 产出事件。`segment_started` 携带服务端解析 Provider 后的**真实输出音频参数**（`format` / `sampleRate` / `channels`），播放器据此正确解码，不应按请求参数猜测格式。播放器只有在对应音频真正播放完成后才应把该段文本计入 `spokenText`；播放状态仍由应用管理。

主动取消抛出 `AUDIO_CANCELLED`，超时抛出 `AUDIO_TIMEOUT`，连接失败或在完成事件前断连抛出 `AUDIO_CONNECTION_FAILED`。流式识别按累计输入字节应用 `audio.maxAudioBytes`，等待下一段音频或合成文本也受 `audio.maxStreamDurationMs` 限制。

浏览器通过 `@h-ai/ai/client` 的 `ai.createAudioClient` 连接 `@h-ai/serv` 的语音 WebSocket。向浏览器客户端的 `transcribeStream` 传完整音频时，客户端使用缓冲识别并产出一条最终结果。传异步音频分片时，浏览器保持持续输入并转发识别事件。调用抛出错误，服务端失败保留领域错误码。

浏览器客户端提供基础选项。传入 `timestampGranularities`、`vad` 或 `strictCapabilities` 进行识别，或传入 `language`、`speakerReference`、`styleReference`、`styleStrength`、`speed`、`strictCapabilities`、`targetDurationMs` 或 `durationToleranceMs` 进行合成时，客户端会在申请票据前抛出 `AUDIO_UNSUPPORTED_INPUT`。高级语音选项由应用的服务端使用 Node API 处理。

IndexTTS 的 Node HTTP 请求使用同版本 Undici fetch、Agent 和 multipart 类型。`timeout` 覆盖响应头与正文等待，主动取消返回 `AUDIO_CANCELLED`，超时返回 `AUDIO_TIMEOUT`。按段流式降级在完整合成后发出 `segment_started`，采样率和声道来自实际音频响应。Qwen 和豆包的完整调用使用模型 `timeout` 限制整个请求，模型明确拒绝时返回 `AUDIO_UPSTREAM_ERROR`。

自托管模型服务按来源加载固定修订的权重。离线制品需提供完整且已验证的权重快照。 [模型服务](../../../packages/ai/models/README.md)

<a id="browser-recording"></a>

#### 场景：在浏览器录音与转换音频

在按钮交互中请求麦克风。应用可在录制期间调用 `snapshot()` 做快照转写，或等 `onStop` 收到完整录音后提交。取消或离开页面时调用 `close()`，释放轨道并放弃该次录音。

```ts
import { ai } from '@h-ai/ai/client'

function setupRecording(onReady: (wav: Blob) => void, onError: (error: unknown) => void) {
  // 创建最长 30 秒且编码上限为 1 MiB 的录音会话。调用 start() 时才申请麦克风。
  const recorder = ai.createAudioRecorder({
    maxDurationSeconds: 30,
    maxInputBytes: 1_048_576,
    onError,
    onStop(recorded) {
      // 将完整录音转换为单声道 PCM16。最后的分片延迟时只保留前 30 秒。
      void ai.blobToWav(recorded, { maxInputBytes: 1_048_576, maxDurationSeconds: 30, overflow: 'truncate' })
        .then(onReady, onError)
    },
  })
  return {
    // 申请麦克风权限并开始录音。授权失败时 Promise 会被拒绝。
    start: () => recorder.start(),
    // 正常停止。onStop 会收到包含最后一段数据的录音。
    stop: () => recorder.stop(),
    // 取消录音或卸载组件时放弃本次录音并释放麦克风。
    cancel: () => recorder.close(),
  }
}
```

浏览器先检查 Blob 大小、再解码并检查时长。默认采样率为 16000 Hz，可通过 `ai.blobToWav(recorded, { sampleRate: 8000 })` 指定 8000 Hz。超过 `maxDurationSeconds` 默认拒绝。设置 `overflow: "truncate"` 可保留开头。服务端仍须校验上传数据。

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_audio_models(definition: Parameters<typeof ai.audio.models.register>[0]) {
  // 将调用方的完整语音模型定义保存为数据库条目，取得语音模型版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.audio.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的语音模型目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.audio.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回语音模型定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.audio.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的语音模型定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.audio.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例语音模型条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.audio.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="images"></a>

### 生成图片与管理模型：`ai.image`

按提示词与已配置模型生成图片；成功结果统一返回图片字节和 MIME，保存与展示由应用负责。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.image.generate(request)` | 生成或参考图片 | `request: GenerateImageRequest` | `{ images: GeneratedImage[] } with bytes/MIME` | `ai.image.generate({ prompt: "一座灯塔" })` |
| `ai.image.models.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.image.models.list()` |
| `ai.image.models.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.image.models.get("poster")` |
| `ai.image.models.register(input)` | 登记数据库定义 | `input: z.input<typeof ImageModelEntrySchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.image.models.register(imageModelDefinition)` |
| `ai.image.models.update(input, expectedVersion?)` | 按版本替换定义 | `input: z.input<typeof ImageModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.image.models.update(imageModelDefinition, current.version)` |
| `ai.image.models.remove(id, expectedVersion?)` | 删除数据库定义 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.image.models.remove("poster", current.version)` |

##### 图像请求字段

| 字段 | 必填、默认及条件 |
| --- | --- |
| `prompt`、`model` | 文本描述必填。省略模型时使用配置的图像生成模型 |
| `size` | 可选 `{ width, height }`，宽高是正整数像素值，支持尺寸随模型变化。省略由模型决定尺寸 |
| `referenceImages` | 可选数组。每张图传非空 `data: Uint8Array` 和 `image/*` MIME 类型。数量及每张字节上限见 [AI 配置](../configuration/ai.md)，默认 4 张、每张 20 MiB |
| `signal` | 可取消厂商请求和后续图片下载。模型超时限制整次操作 |
| `models` 的定义、ID、版本 | 注册和替换使用配置中的图像模型字段。按 ID 读取或删除，可用上次读取的数据库版本作为更新或删除条件 |

如使用支持该尺寸的模型并传 `{ prompt: '黑白线稿的灯塔', size: { width: 1024, height: 1024 } }`，成功结果包含此请求生成的图片字节及 MIME。

#### 场景：生成一张包裹示意图

登记 `pictures` 并注入该供应商密钥，检查模型接受示例尺寸。 [图片模型配置](../configuration/ai.md#media)

```ts
import { ai } from '@h-ai/ai'

export async function drawParcel() {
  // 用已配置模型生成一张图。失败时返回原结果，成功时交给应用显示或保存。
  const result = await ai.image.generate({
    prompt: 'A simple illustration of a parcel beside a delivery notice',
    model: 'pictures',
    size: { width: 1024, height: 1024 },
  })
  if (!result.success)
    return result
  return result.data
}
```

成功后读 `data.images` 中的字节与 MIME，可形成浏览器预览或保存到应用的文件服务。超过配置限额时按上传或输出错误处理。

#### 场景：从提示词生成图片

在 `ai.init()` 注册模型后，调用方只接收标准化图片字节，不感知厂商 Base64、内联数据或临时 URL：

```ts
// 登记下方 OpenAI/Pollinations 生成模型，默认使用 image；配置失败不调用生图。
const initializedImage = await ai.init({
  image: {
    models: [
      { id: 'image', provider: 'openai', model: 'gpt-image-2' },
      { id: 'free', provider: 'pollinations', model: 'zimage' },
    ],
    generateModel: 'image',
  },
})

if (!initializedImage.success)
  throw new Error(initializedImage.error.message)

async function generateWithReference(referenceBytes: Uint8Array) {
  // 将中文提示、1024×1024 画布和调用方提供的 PNG 参考图送至默认模型；成功返回产物，能力不匹配或上游出错返回失败。
  return ai.image.generate({
    prompt: '一个正在构建开源框架的友好机器人',
    size: { width: 1024, height: 1024 },
    referenceImages: [{ data: referenceBytes, mimeType: 'image/png' }],
  })
}
```

应用读取参考 PNG 后，把字节传给 `generateWithReference`；成功结果的 `data.images` 是图片数组，每项含 `data: Uint8Array` 与 `mimeType`。检查 success 后再按应用存储策略保存；失败结果不含可保存的图片，也不会自动写入文件。

`referenceImages` 可省略；公共层只接受图片字节与 MIME，multipart、`inlineData`、Data URL 等差异由 Provider 转换。凭据可在模型条目传入，或使用 `HAI_AI_IMAGE_<PROVIDER>_APIKEY` / 厂商环境变量。Qwen 与 Seedream 返回的临时 URL 会在 Provider 内立即下载，不会泄漏到公共返回值。完整接口差异与模型说明见 [REFERENCE.md](../../../packages/ai/REFERENCE.md#image)。

图片下载只允许无凭证、默认 443 端口的公网 HTTPS，每次 socket DNS 解析校验全部地址并直接使用该批地址；阻止 IPv4/IPv6 私网、回环、链路本地、映射/转换及保留地址，重定向最多 3 次且每跳重新校验。下载使用独立连接，不传递厂商认证头或应用 Cookie。`baseUrl` 是可信运维配置，厂商 API 请求拒绝重定向。

`image.maxImageBytes` 默认 20971520（20 MiB，最大 100 MiB），限制单张输出和参考图。 `image.maxImages` 默认 4（最大 16），限制输出与参考图数量。临时 URL 串行下载。JSON 成功响应的读取预算按单张 Base64 编码长度乘以最大张数，另加 64 KiB 元数据余量，并受 Node 字符串长度上限约束。错误正文最多 64 KiB。模型 `timeout` 默认 120000ms，覆盖厂商请求、重定向和全部下载，`signal` 可取消整个过程。输出支持 PNG/JPEG/GIF/WebP，要求 MIME 与魔数匹配。拒绝地址、超限、超时分别返回 `IMAGE_DOWNLOAD_BLOCKED`、`IMAGE_TOO_LARGE`、`IMAGE_TIMEOUT`，调用方须先检查 success。

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_image_models(definition: Parameters<typeof ai.image.models.register>[0]) {
  // 将调用方的完整图像模型定义保存为数据库条目，取得图像模型版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.image.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的图像模型目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.image.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回图像模型定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.image.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的图像模型定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.image.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例图像模型条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.image.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="mcp"></a>

### 发布与调用 MCP 工具：`ai.mcp`

区分本进程注册的资源与远程服务；每次远程执行都要带当前身份和授权函数。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.createMcpServer(options)` | 在 Node 中创建独立 MCP SDK 服务端 | `McpServerOptions.name` 必填，`version` 默认 `"1.0.0"` | 同步返回 `McpServer`。自行注册工具并连接 transport，退出时调用 `server.close()` | `ai.createMcpServer({ name: "reports" })` |
| `ai.mcp.registerTool(definition, handler)` | 注册本进程工具 | `definition: MCPToolDefinition, handler: MCPToolHandler<TInput, TOutput>` | `void` | `ai.mcp.registerTool(mcpToolDefinition, toolHandler)` |
| `ai.mcp.registerResource(resource, handler)` | 注册资源 | `resource: MCPResource, handler: () => Promise<MCPResourceContent>` | `void` | `ai.mcp.registerResource(resourceDefinition, readContent)` |
| `ai.mcp.registerPrompt(prompt, handler)` | 注册提示词 | `prompt: MCPPrompt, handler: (args: Record<string, string>) => Promise<MCPPromptMessage[]>` | `void` | `ai.mcp.registerPrompt(promptDefinition, buildMessages)` |
| `ai.mcp.callTool(name, args, context?)` | 调用已注册工具 | `name: string, args: unknown, context?: MCPContext`。`args` 是符合已登记工具输入规则的值 | `unknown tool result` | `ai.mcp.callTool("search", { query: "配置" })` |
| `ai.mcp.readResource(uri)` | 读取资源 | `uri: string` | `MCPResourceContent with exactly text or blob` | `ai.mcp.readResource("docs://intro")` |
| `ai.mcp.getPrompt(name, args)` | 构建提示词 | `name: string, args: Record<string, string>` | `MCPPromptMessage[]` | `ai.mcp.getPrompt("review", { topic: "API" })` |
| `ai.mcp.services.invoke(request, authorization)` | 调用授权的远程工具 | `request: MCPServiceRequest, authorization: MCPServiceAuthorization`。传入请求、服务端确认的主体及授权函数 | `HaiResult<CallToolResult>` | `ai.mcp.services.invoke(request, authorization)` |
| `ai.mcp.services.createBroker(options)` | 为 ACP 会话挂载工具入口 | `options: MCPServiceBrokerOptions`。选项包含固定 URL 和实时授权函数 | `HaiResult<MCPServiceBroker>` | `ai.mcp.services.createBroker(brokerOptions)` |
| `ai.mcp.servers.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.mcp.servers.list()` |
| `ai.mcp.servers.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.mcp.servers.get("tools")` |
| `ai.mcp.servers.register(input)` | 登记数据库定义 | `input: z.input<typeof MCPExternalServerSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.mcp.servers.register(mcpServerDefinition)` |
| `ai.mcp.servers.update(input, expectedVersion?)` | 按版本替换定义 | `input: z.input<typeof MCPExternalServerSchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.mcp.servers.update(mcpServerDefinition, current.version)` |
| `ai.mcp.servers.remove(id, expectedVersion?)` | 删除数据库定义 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.mcp.servers.remove("tools", current.version)` |

##### MCP 注册和调用参数

| 输入对象或方法 | 字段 | 默认值、条件与结果 |
| --- | --- | --- |
| `MCPToolDefinition` | `name`、`description`、`inputSchema` | 均必填。名称唯一。参数 Schema 是 JSON Schema，工具收到的 `args` 先通过该规则再交给处理函数 |
| `registerTool` | `handler(input, context)` | 必填，接收已校验的输入和请求上下文，返回普通值或 Promise。失败进入工具错误结果 |
| `MCPContext` | `requestId`、`clientInfo`、`metadata` | 均可省略。省略请求 ID 会生成 UUID。`clientInfo` 含客户端 `name` 和 `version`，元数据用于应用附带上下文 |
| `MCPResource` | `uri`、`name`、`description`、`mimeType` | URI 和名称必填，说明与 MIME 类型可选。`readResource` 用已登记 URI 定位，注册回调无参数，返回含 URI 及 `text` 或 Base64 `blob` 的内容 |
| `MCPPrompt` | `name`、`description`、`arguments` | 名称必填。可在 `arguments` 声明 `{ name, description?, required? }`，其中 `required` 默认 `false` |
| `getPrompt` | `name`、`args` | 传登记名和字符串参数表。必填项须是对象本身的属性。校验通过后调用注册回调，返回提示词消息列表 |
| `MCPServiceRequest` | `serviceId`、`tool`、`arguments` | 服务 ID 与工具名必填，工具参数对象按远程工具定义填写，可省略。地址和认证配置从服务端清单读取 |
| `MCPServiceAuthorization` | `principal`、`authorize`、`taskId`、`signal` | 主体包含可信 `tenantId` 与 `userId`。授权回调接收主体、请求和取消信号，返回允许或拒绝。可选任务 ID 来自服务端绑定，`signal` 用于取消等待 |
| `MCPServiceBrokerOptions` | `url`、`authorize` | 均必填。URL 是执行环境可达的固定端点。回调在每次使用时重新核对主体、工具、实参和任务 ID |
| `servers.register/update/remove` | 服务器输入、`id`、`expectedVersion` | 服务器字段见 [AI 配置](../configuration/ai.md)。`get` 按 ID 读取；更新和删除可传读取到的数据库版本作为并发条件 |

例如登记提示词 `explain`，声明 `arguments: [{ name: 'topic', required: true }]`。请求 `getPrompt('explain', { topic: '缓存' })` 时，回调读取 `args.topic` 生成消息。传 `{}` 时会在调用回调前返回参数错误。

#### 场景：发布与调用 MCP 工具

客服应用收到订单号后，可以在服务端进程内读取订单状态和发货规则，再生成用于解释状态的提示词。先按[快速开始](#quick-start)初始化 AI。示例用 `order-42` 模拟应用查到的订单，用内嵌文本模拟发货规则。

```ts
import { ai } from '@h-ai/ai'

const order = { id: 'order-42', status: 'shipped' }
const policyUri = 'docs://shipping/policy'

// 注册订单查询工具。Schema 在注册时编译，编译失败时停止接入。
const tool = ai.mcp.registerTool({
  name: 'order_status',
  description: '查询示例订单的状态',
  inputSchema: {
    type: 'object',
    properties: { orderId: { type: 'string', enum: [order.id] } },
    required: ['orderId'],
  },
}, (input: { orderId: string }) => ({ orderId: input.orderId, status: order.status }))
if (!tool.success) throw new Error(tool.error.message)

// 注册发货规则。读取时回调返回与登记 URI 对应的一段纯文本。
const resource = ai.mcp.registerResource({ uri: policyUri, name: '发货规则' }, async () => ({
  uri: policyUri,
  mimeType: 'text/plain',
  text: '发货后可以查看物流进度。',
}))
if (!resource.success) throw new Error(resource.error.message)

// 注册使用必填 orderId 的提示词，回调返回一条文本消息。
const prompt = ai.mcp.registerPrompt({
  name: 'explain_shipping',
  arguments: [{ name: 'orderId', required: true }],
}, async ({ orderId }) => [{ role: 'user', content: { type: 'text', text: `请解释 ${orderId} 的发货状态。` } }])
if (!prompt.success) throw new Error(prompt.error.message)

// 查询 order-42 的状态。参数未通过 Schema 时不执行工具。
const status = await ai.mcp.callTool('order_status', { orderId: order.id })
if (!status.success) throw new Error(status.error.message)
// 使用登记时的 URI 读取规则，失败结果不含资源内容。
const policy = await ai.mcp.readResource(policyUri)
if (!policy.success) throw new Error(policy.error.message)
// 用同一订单号生成提示词。漏传 orderId 会在执行回调前失败。
const messages = await ai.mcp.getPrompt('explain_shipping', { orderId: order.id })
if (!messages.success) throw new Error(messages.error.message)
```

`status.data` 为 `{ orderId: 'order-42', status: 'shipped' }`，`policy.data.text` 是规则正文，`messages.data` 含一条提到 `order-42` 的用户消息。应用可以展示状态和规则，再按业务流程决定何时把消息交给模型。

#### 场景：建立独立 MCP 服务

`ai.mcp` 是进程内注册表，独立 `ai.createMcpServer` 使用 SDK transport，两者不会自动互相注册。`ai.mcp` 在注册时编译工具 JSON Schema，调用时校验输入；资源输出必须恰好含 `text` / `blob` 之一；提示词参数与 SDK 消息输出均校验，支持图片和音频内容。HTTP 示例只展示 transport 连接，应用仍须挂载请求处理与认证，并在退出时关闭 server。

```ts
import { crypto } from '@h-ai/crypto'
import { ai } from '@h-ai/ai'
import { z } from 'zod'

// 用 my-server/1.0.0 创建独立 MCP Server 供登记工具，尚未连接传输。
const server = ai.createMcpServer({ name: 'my-server', version: '1.0.0' })
// 为 MCP 登记接收字符串 query 的 search，处理器返回含该查询的文本块；重复名称等无效登记会抛错。
server.registerTool('search', {
  description: '搜索',
  inputSchema: {
    query: z.string()
  },
}, async ({ query }) => ({
  content: [
    { type: 'text', text: `Results for ${query}` }
  ],
}))
// 用下方随机会话 ID 生成器创建 HTTP 传输并连接 MCP Server；成功后可接收请求，连接失败拒绝 Promise。
await server.connect(new ai.StreamableHTTPServerTransport({
  sessionIdGenerator: () => globalThis.crypto.randomUUID()
}))
```

独立 MCP Server 也可连接 `ai.StdioServerTransport`（进程 stdin/stdout）或 `ai.SSEServerTransport`（已有 Node HTTP 响应及接收消息地址）。每种 transport 对应独立的服务实例和退出清理。

```ts
import { ai } from '@h-ai/ai'

const stdio = ai.createMcpServer({ name: 'reports', version: '1.0.0' }) // 以服务名和版本创建独立 MCP Server。
await stdio.connect(new ai.StdioServerTransport()) // 无额外参数，连接标准输入输出；连接故障拒绝 Promise。
```

`new ai.SSEServerTransport('/mcp/messages', response)` 使用 POST 消息地址与当前 Node `ServerResponse` 创建传输对象，然后调用 `server.connect(transport)`。应用要为新建 SSE 会话及后续 POST 消息各注册一条 HTTP 路由。

#### 场景：调用已授权的远程工具

在 `mcp.servers` 的 `transport: http` 条目中登记第三方 Streamable HTTP 地址和 `allowedTools`。需要认证时用 `headerEnv` 引用服务器环境变量。`transport: job` 可用同一套调用接口运行离线文档、Office 和 OCR 工具。为作业配置 `environmentId`、允许操作和可选 `pool`，将 Runner 与 `mcpJobFiles` 传给 `ai.init`。队列保存源文件 ID，不存文件正文。执行节点收到 `MCPJobFileContext`，调用 `mcpJobFiles.authorize`，用其中的 `principal`、`taskId`、`serviceId`、`tool` 和 `fileId` 在读取及交付结果前复核当前权限。取消时停止处理，容器确认关闭后才调用 `publish`，其参数还包含产物名称、Base64 内容和 `mediaType`，成功后返回存储对象 ID。浏览器镜像由部署方单独运行。详见 [MCP 配置](../configuration/ai.md#mcp和a2a) 与 [工具镜像](../../../packages/tools/jobs/README.md)。

```ts
 // 应用从 IAM 构造主体和按实际参数复核权限的回调。
import { type MCPServiceAuthorization, ai } from '@h-ai/ai' // 服务端已初始化，并登记了 manual 与 office 服务。

async function searchManual(access: MCPServiceAuthorization, query: string) {
  // 按宿主 access 运行下方目录中已登记的工具，成功返回 MCP 工具结果；授权或上游失败时保留错误。
  const result = await ai.mcp.services.invoke({
    serviceId: 'manual',
    tool: 'search_manual',
    arguments: { query }
  }, access) // 目录和授权通过后得到标准 MCP 工具结果。
  if (!result.success)
    return result // 权限拒绝或上游失败时保留错误。
  return result.data.content // 例如 [{ type: 'text', text: '...' }]。
}

async function convertDocument(access: MCPServiceAuthorization, fileId: string) {
  // 按宿主 access 运行下方目录中已登记的工具，成功返回 MCP 工具结果；授权或上游失败时保留错误。
  const result = await ai.mcp.services.invoke({
    serviceId: 'office',
    tool: 'office.convert',
    arguments: { fileId }
  }, access) // 用授权对象 ID 提交离线转换。
  if (!result.success)
    return result
  return result.data.structuredContent // 成功示例 { fileId: 'pdf-123', name: 'result.pdf' }，下载需再次验权。
}
```

```ts
 // url 由部署方指定，authorize 每次检查当前主体、任务和参数。
import { createServer } from 'node:http' // 提供示例 HTTP 请求入口。
import { type MCPServiceAuthorization, type MCPServiceBrokerOptions, ai } from '@h-ai/ai' // 服务端已初始化，并登记了 manual 服务。

function mountTools(options: MCPServiceBrokerOptions) {
  // 传入部署地址和可信权限复核策略创建 Broker，成功得到 bind、handleRequest 与 close，配置错误阻止挂载。
  const result = ai.mcp.services.createBroker(options) // 成功返回 bind、handleRequest 和 close。
  if (!result.success)
    throw new Error(result.error.message)
  const broker = result.data // 每个执行节点创建自己的入口。
  const server = createServer((req, res) => {
    // 用宿主 HTTP 请求/响应处理 Broker 协议，绑定或授权失败时由 Broker 返回错误响应。
    void broker.handleRequest(req, res)
  }) // 处理绑定地址上的 MCP 请求。
  return { broker, server } // 应用服务器监听固定地址，并通过 HTTPS 保护传输，关闭时调用 broker.close() 和 server.close()。
}

async function bindManual(broker: ReturnType<typeof mountTools>['broker'], principal: MCPServiceAuthorization['principal'], sessionId: string, signal: AbortSignal) {
  // 把可信主体及当前 sessionId 绑定到 manual_search，信号结束可撤销。成功返回 MCP servers 与 revoke，失败不下发凭据。
  const result = await broker.bind({
    principal,
    taskId: sessionId,
    signal,
    tools: [
      {
        id: 'manual_search',
        serviceId: 'manual',
        tool: 'search_manual', // 模型可见名称与清单名称分开配置。
        description: 'Search authorized manuals', // 提供给模型的说明。
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query'],
          additionalProperties: false
        }, // 调用时校验工具参数。
      }
    ]
  }) // 成功为 { servers, revoke }，servers 含当前会话的短期 Bearer。
  if (!result.success)
    throw new Error(result.error.message)
  return result.data // 可从 ACPPlatformPolicy.bindTools 返回；会话结束时撤销凭据。
}
```

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_mcp_servers(definition: Parameters<typeof ai.mcp.servers.register>[0]) {
  // 将调用方的完整MCP 服务定义保存为数据库条目，取得MCP 服务版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.mcp.servers.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的MCP 服务目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.mcp.servers.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回MCP 服务定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.mcp.servers.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的MCP 服务定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.mcp.servers.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例MCP 服务条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.mcp.servers.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="a2a"></a>

### 发布与调用远程智能体：`ai.a2a`

发布 Agent Card、登记执行器并处理 A2A 请求；远程地址、调用者身份和任务归属都由宿主校验。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.a2a.createHttpHandler(options)` | 为 Serv 或 Kit 创建 A2A HTTP 入口 | `A2AHttpOptions` 中的 `authenticate` 必填。发现路径默认 `/.well-known/agent-card.json`，RPC 默认 `/a2a` | `A2AHttpHandler`。先初始化 AI、配置 A2A 并注册执行器。路径或认证选项无效时抛出 `TypeError`。 | `ai.a2a.createHttpHandler({ authenticate })` |
| `ai.a2a.registerExecutor(executor)` | 注册任务执行器 | `executor: AgentExecutor` | `HaiResult<void>` | `ai.a2a.registerExecutor(executor)` |
| `ai.a2a.getAgentCard()` | 读取 Agent Card | 无参数。读取配置中的 Agent Card | `HaiResult<A2AAgentCardDocument>` | `ai.a2a.getAgentCard()` |
| `ai.a2a.handleRequest(requestBody, caller?)` | 处理已验证调用方的 JSON-RPC 请求 | `requestBody: unknown, caller?: A2AHttpIdentity` | `Promise<A2AHandleResult>` | `ai.a2a.handleRequest(body, { agentId: trustedAgentId })` |
| `ai.a2a.getCallerIdentity(context)` | 在执行器中读取可信调用方 | `context: RequestContext` | `A2AHttpIdentity \| undefined` | `ai.a2a.getCallerIdentity(context)?.permissions` |
| `ai.a2a.listMessages(filter)` | 查询已授权的消息记录 | `filter: A2ATaskFilter` | `Promise<HaiResult<StorePage<A2AMessageRecord>>>` | `ai.a2a.listMessages(messageFilter)` |
| `ai.a2a.callRemoteAgent(remoteUrl, message, options?)` | 调用获准的远端智能体 | `remoteUrl: string, message: string, options?: A2ACallOptions` | `Promise<HaiResult<A2ACallResult>>` | `ai.a2a.callRemoteAgent("https://agent.example.com/a2a", "请分析订单")` |
| `ai.Message.fromJSON(object)` | 读一条消息 | 含角色、内容的 ProtoJSON | `Message` | `ai.Message.fromJSON({ messageId: 'm1', role: 'ROLE_AGENT', parts: [{ text: 'Done' }] })` |
| `ai.Message.toJSON(message)` | 导出消息 | `Message` | ProtoJSON | `ai.Message.toJSON(message)` |
| `ai.Part.fromJSON(object)` | 读消息片段 | 单个片段的 ProtoJSON | `Part` | `ai.Part.fromJSON({ text: 'Done' })` |
| `ai.Part.toJSON(message)` | 导出片段 | `Part` | ProtoJSON | `ai.Part.toJSON(part)` |
| `ai.SendMessageRequest.fromJSON(object)` | 读发送请求 | 含 `message` 的 ProtoJSON | `SendMessageRequest` | `ai.SendMessageRequest.fromJSON({ message: input })` |
| `ai.SendMessageRequest.toJSON(message)` | 导出发送请求 | `SendMessageRequest` | ProtoJSON | `ai.SendMessageRequest.toJSON(request)` |
| `ai.Task.fromJSON(object)` | 读任务 | 任务的 ProtoJSON | `Task` | `ai.Task.fromJSON({ id: 't1', contextId: 'c1' })` |
| `ai.Task.toJSON(message)` | 导出任务 | `Task` | ProtoJSON | `ai.Task.toJSON(task)` |
| `ai.TaskStatus.fromJSON(object)` | 读任务状态 | 含 `state` 的 ProtoJSON | `TaskStatus` | `ai.TaskStatus.fromJSON({ state: 'TASK_STATE_WORKING' })` |
| `ai.TaskStatus.toJSON(message)` | 导出状态 | `TaskStatus` | ProtoJSON | `ai.TaskStatus.toJSON(status)` |
| `ai.TaskStatusUpdateEvent.fromJSON(object)` | 读状态更新 | 含任务 ID 和状态的 ProtoJSON | `TaskStatusUpdateEvent` | `ai.TaskStatusUpdateEvent.fromJSON(statusInput)` |
| `ai.TaskStatusUpdateEvent.toJSON(message)` | 导出状态更新 | `TaskStatusUpdateEvent` | ProtoJSON | `ai.TaskStatusUpdateEvent.toJSON(update)` |
| `ai.TaskArtifactUpdateEvent.fromJSON(object)` | 读产物更新 | 含任务 ID 和产物的 ProtoJSON | `TaskArtifactUpdateEvent` | `ai.TaskArtifactUpdateEvent.fromJSON(artifactInput)` |
| `ai.TaskArtifactUpdateEvent.toJSON(message)` | 导出产物更新 | `TaskArtifactUpdateEvent` | ProtoJSON | `ai.TaskArtifactUpdateEvent.toJSON(artifact)` |
| `ai.AgentEvent.message(message)` | 包装消息 | `Message` | `kind: 'message'` | `ai.AgentEvent.message(message)` |
| `ai.AgentEvent.task(task)` | 包装任务 | `Task` | `kind: 'task'` | `ai.AgentEvent.task(task)` |
| `ai.AgentEvent.statusUpdate(event)` | 包装状态更新 | `TaskStatusUpdateEvent` | `kind: 'statusUpdate'` | `ai.AgentEvent.statusUpdate(update)` |
| `ai.AgentEvent.artifactUpdate(event)` | 包装产物更新 | `TaskArtifactUpdateEvent` | `kind: 'artifactUpdate'` | `ai.AgentEvent.artifactUpdate(artifact)` |

##### A2A 请求、分页与调用参数

| 对象或方法 | 字段 | 默认值、条件及作用 |
| --- | --- | --- |
| `A2AHttpOptions` | `cardPath`、`rpcPath` | 分别精确匹配 GET Agent Card 和 POST JSON-RPC，请填写带实际挂载前缀的站点根绝对路径。Agent Card 的 `supportedInterfaces` 应声明外部可访问的完整 RPC URL。 |
| `A2AHttpOptions` | `authenticate` | 自定义回调接收 Fetch `Request`，成功返回可信 `{ agentId }`，空值返回 401。传 `{ verifyApiKey }` 时验证 Agent Card 声明的请求头或查询参数，未声明时读 `x-api-key`。只有显式传 `false` 才允许匿名。 |
| `A2AHttpIdentity` | `agentId`, `apiKeyId`, `scopes`, `permissions` | 有效权限取当前主体授权与 Key 范围的交集，业务授权读取 `permissions`。 |
| `A2AHttpHandler` | `cardPath`、`rpcPath`、`handleRequest(request, requestId?)` | 记录实际挂载路径，返回 `Response` 或继续宿主路由的 `null`。RPC 支持 JSON 和 SSE，HTTP 正文上限 2 MiB。SSE 连接断开时释放订阅，业务任务由 `CancelTask` 取消。 |
| `registerExecutor`、`handleRequest` | `executor`、`requestBody`、`caller` | 执行器来自应用，框架将协议任务交给它。入口接收原始 JSON-RPC 值及可选由服务端确认的调用上下文，协议校验失败返回协议错误 |
| `A2ATaskFilter` | `status`、`contextId`、`callerId`、`since`、`limit`、`offset` | 可按 `user/agent` 消息角色、上下文及可信调用方过滤。`since` 是起始 Unix 毫秒值。分页默认偏移 0、50 条 |
| `callRemoteAgent`、`A2ACallOptions` | `remoteUrl`、`message`、`timeout`、`headers` | 远端地址和文本必填。超时默认 60000 毫秒。可从服务端传额外请求头，同名字段不区分大小写地覆盖 |

例如 `{ callerId: 'docs-reader', status: 'agent', limit: 10 }` 查询该调用方的最多十条智能体消息，任务最终状态仍从各自的任务结果读取。

<a id="a2a-http-example"></a>

#### 场景：向合作方发布订单助手

合作方系统通过 Agent Card 发现积压订单助手。启用 IAM 的 `login.apikey`，为合作方账户授予 `orders:read`，再签发 `scopes: [orders:read]` 的 Key。配置 `_ai.yml` 中的 `a2a.agentCard.url: https://orders.example.com/partners/orders` 和 `a2a.security.apiKey: { in: header, name: x-api-key }`。

AI 与 IAM 初始化后，把应用按合作方 ID 查询订单的业务函数传给下方工厂。执行器在读取订单前检查有效权限。

```sh
pnpm add @h-ai/core @h-ai/iam
```

```ts
import { randomUUID } from 'node:crypto'
import { ai } from '@h-ai/ai'
import { core } from '@h-ai/core'
import { iam } from '@h-ai/iam'

export function createPartnerA2A(loadBacklogSummary: (partnerId: string) => Promise<string>) {
  const registered = ai.a2a.registerExecutor({
    async execute(context, bus) {
      const caller = ai.a2a.getCallerIdentity(context)
      const text = caller && core.auth.matchPermission('orders:read', caller.permissions ?? [])
        ? await loadBacklogSummary(caller.agentId)
        : '该合作方没有读取积压订单的权限。'
      bus.publish(ai.AgentEvent.message(ai.Message.fromJSON({
        messageId: randomUUID(),
        role: 'ROLE_AGENT',
        parts: [{ text }],
      })))
      bus.finished()
    },
    async cancelTask(_taskId, bus) {
      bus.finished()
    },
  })
  if (!registered.success)
    throw new Error(registered.error.message)

  return ai.a2a.createHttpHandler({
    rpcPath: '/partners/orders',
    authenticate: { verifyApiKey: key => iam.apiKey.verifyApiKey(key) },
  })
}
```

把返回值传给 Serv 或 Kit 的 `a2a` 选项。合作方先读取 `GET /.well-known/agent-card.json`，再向 Card 公布的 RPC 地址发送带 `X-API-Key` 的 `SendMessage`。无效凭据和停用账户返回 401，验证服务故障返回 503。已认证但缺少读权限时，执行器返回拒绝消息。 [Serv 挂载与调用](serv.md#shared-a2a-http) · [Kit 挂载与调用](kit.md#kit-a2a)

合作方的服务端也可以直接用 AI 客户端发起同一次查询。先调用 `ai.init()`，把从密钥保管处读出的 Key 传给函数。

```ts
import { ai } from '@h-ai/ai'
import { core } from '@h-ai/core'

export async function requestBacklog(rawKey: string) {
  const result = await ai.a2a.callRemoteAgent(
    'https://orders.example.com/partners/orders',
    '请汇总我的积压订单',
    { headers: { 'x-api-key': rawKey } },
  )
  return result.success ? core.ok(result.data.responseText ?? '') : result
}
```

#### 场景：构造协议消息

这组 SDK 工具从 `@h-ai/ai` 的 `ai` 读取，直接返回结果。`fromJSON` 的参数是已解析的协议对象，`toJSON` 返回可序列化的值（类型为 `unknown`）。调用前先检查来自外部的数据。`AgentEvent` 返回 `{ kind, data }`，`data` 是传入的 SDK 对象，发布事件仍需调用执行器的 `bus.publish`。同名的消息和任务类型可用 `import type` 导入。

```ts
import { ai } from '@h-ai/ai'

// 把含消息 ID m1、角色 Agent 和文本 Done 的 ProtoJSON 转为 SDK 消息对象。
const message = ai.Message.fromJSON({
  messageId: 'm1',
  role: 'ROLE_AGENT',
  parts: [
    { text: 'Done' }
  ]
}) // 将一条 ProtoJSON 消息转换为 SDK 消息。
// 将刚构造的协议消息转换回可序列化 JSON，保留其 ID、角色和文本。
const json = ai.Message.toJSON(message) // 把 SDK 对象转回可序列化的协议表示。
// 用上述消息创建 A2A 消息事件对象，供调用方交给事件总线，不在此调用发布。
const event = ai.AgentEvent.message(message) // 包装成可交给执行器事件总线的 A2A 消息事件。
```

<a id="a2a-协议边界"></a>

#### A2A 请求身份与恢复边界

远端调用的自定义请求头按名称大小写不敏感地覆盖。固定 JSON-RPC 地址拒绝 HTTP 重定向，认证头不会被转发到重定向目标。

`ai.a2a.getAgentCard()` 返回可直接用于 HTTP 发现响应的标准 A2A 1.0 ProtoJSON，含 `supportedInterfaces`、MIME 和 streaming 能力；Serv 与 Kit 的默认发现路径为 `/.well-known/agent-card.json`。`handleRequest()` 始终返回 JSON-RPC/SSE 处理结果，未初始化返回 JSON-RPC 错误。可信传输层的 `agentId` 映射为 SDK 的 `requestContext.context.user.userName`。执行器通过 `ai.a2a.getCallerIdentity(requestContext)` 读取凭据身份和有效权限。当前支持 JSON-RPC/SSE，不声明 push notifications、gRPC 或 REST 支持；业务资源授权仍由应用负责。

A2A 的 journal、context 归属与消息表在 `ai.init()` 阶段初始化。任务按可信 `agentId` 隔离（含获取、取消和续接）；匿名请求共享匿名主体，生产应在可信传输层认证。`listMessages` 是服务端管理接口，支持 `callerId`、`contextId`、`since`，不能向未授权客户端暴露。

A2A 任务记录及其事件保存在同一处共享存储，可以在另一个服务节点上继续读取事件。push notification 配置和 authenticated extended card RPC 返回 SDK 标准“不支持/未配置”错误，不执行任务；executor 相关类型保留公开导出，内部 handler/Store 装配类型不属于公共契约。

入站消息必须持久化后才进入 executor，并在等待后重新校验共享执行代际与期限；agent 消息在同一有界事件队列内等待日志成功后才提交 journal。日志失败会产生 failed/interrupted Task，不会发布虚假的成功结果；同一消息重试不重新执行。日志与 journal 不是跨记录事务，已有日志不等于成功交付，最终以 Task 的 `requiresEffectReconciliation` 标记核对可能已发生的业务效果。消息查询失败返回 `A2A_LIST_MESSAGES_FAILED`（984），不暴露原始 SQL 或连接详情。

Task 与事件一次 CAS 持久化，任意节点可订阅；相同 message ID/内容重试仅返回同一轮结果，改变内容或重复旧轮消息失败。跨节点取消由真实执行 owner 调用 executor.cancelTask，取消未确认期间同一 Task 不接受新消息，避免迟到取消作用于新执行；input-required 可在节点重启后续接。DB 租约过期、绝对期限到达或执行器只返回 working 时标记 failed/interrupted，并设置 `metadata.haiExecution.requiresEffectReconciliation=true`；旧节点恢复不能写入，不自动重放未知外部效果。`a2a.execution` 默认 `leaseMs: 30000`、`pollIntervalMs: 250`、`maxExecutionMs: 300000`。单消息 1 MiB、journal 8 MiB、单轮 2048 事件、Task 256 回执、32 个 reference tasks，超限明确失败。外部副作用须使用稳定业务幂等键并核对未知结果；详细部署/验证边界见[共享状态能力表](../../../.agents/instructions/distributed-state.md)。

发送、订阅和取消都关联到开始处理时的执行代次。任务在等待期间推进时，原请求返回协议错误，客户端可按同一任务 ID 重新订阅。journal 为结束状态预留空间。旧记录已写满时，框架仍能保存中断和核对标记，并在流中交付终态任务。

<a id="acp"></a>

### 管理智能体、工作区和 ACP 会话：`ai.acp`

先绑定可信主体并登记智能体/工作区，再创建会话；仓库发布前核对批准的快照和补丁。工作区是应用登记的定义；按用户划分工作区、工作树和 Worker 的组合写法见[多用户应用的受管调用](../development/ai-acp.md#按用户划分工作区)。

**受管会话与原生会话**　下表的 `scoped` 来自可信的服务端身份。`managed` 是 `scoped.sessions.create/get` 成功返回的会话，表中带 `session.status`、`steer` 的调用也使用这个对象。`ai.acp.sessions` 返回的原生会话有独立的 `prompt`、`stream` 和关闭约定。下表简写的 `HaiResult` 是等待后的值，流直接迭代。

#### 接口清单

| API | 用途 | 参数与默认值 | 返回值或失败 | 调用示例 |
| --- | --- | --- | --- | --- |
| `ai.acp.scoped(scope)` | 给当前工作区或用户创建限定范围的 Agent API | `scope: RunnerScope`。作用域来自应用完成的身份认证 | 包含 `plan`、`sessions`、`tasks` 和 `approvals` 等方法的对象 | `const agent = ai.acp.scoped(identity)` |
| `scoped.agents.describe(id)` | 核对智能体能力 | `id: string` | `HaiResult` · `workerModes`, `protocols`, `nativeResume`, `modelIds`, `environmentIds` | `await scoped.agents.describe(agentId)` |
| `scoped.plan(request)` | 预览最终执行设置 | `ACPPlatformRequest` | `HaiResult` · `resolvedMode`, `environmentId`, `resources` | `await scoped.plan(request)` |
| `scoped.run(request, observer?)` | 执行单轮任务 | `ACPRunRequest`, `ACPRunObserver?` | `HaiResult<{ taskId, output, effectiveOptions }>` | `await scoped.run({ ...request, prompt })` |
| `scoped.sessions.create(request, options?)` | 创建受管会话 | `ACPPlatformRequest`, `{ idempotencyKey?, historySummary?, singleTurn?: boolean = false }` | `HaiResult` · `managed` | `await scoped.sessions.create(request)` |
| `scoped.sessions.get(id)` | 按原主体取回会话 | `id: string` | `HaiResult` · `managed` | `await scoped.sessions.get(sessionId)` |
| `managed.submit(request)` | 提交一轮并保存回执 | `prompt`, `idempotencyKey`, `context?`, `limits?`, `output?` | `HaiResult<{ taskId, sessionId, status, effectiveOptions }>` | `await managed.submit({ prompt, idempotencyKey })` |
| `managed.prompt(content, observer?)` | 等待本轮结果 | `string` / `ContentBlock[]`, `ACPTurnOptions?` | `HaiResult<{ taskId, output, effectiveOptions }>` | `await managed.prompt(prompt)` |
| `managed.stream(content, options?)` | 逐条消费事件 | `string` / `ContentBlock[]`, `ACPTurnOptions?` | `AsyncGenerator<RunnerJson>` | `managed.stream(prompt)` |
| `managed.changeExecution(execution)` | 确认切换执行设置 | `acceptNewSession: true`, `historySummary?` | `HaiResult` · `resolvedMode`, `environmentId` | `await managed.changeExecution({ mode: 'task', acceptNewSession: true })` |
| `managed.close()` | 关闭受管会话 | — | `HaiResult<void>` | `await managed.close()` |
| `scoped.tasks.findSubmission(sessionId, idempotencyKey)` | 核对原轮次的受理回执 | `sessionId: string, idempotencyKey: string`。传原会话和当时提交使用的幂等键 | `HaiResult<{ taskId, status }\|null>`，无记录时返回 `null` | `await scoped.tasks.findSubmission(sessionId, turnKey)` |
| `scoped.tasks.get(id)` | 核对状态和执行归属 | `id: string` | `HaiResult<RunnerExecution>` | `await scoped.tasks.get(taskId)` |
| `scoped.tasks.eventStatus(id)` | 查询执行标识和交付状态 | `id: string` | `HaiResult<RunnerEventStatus>` | `await scoped.tasks.eventStatus(taskId)` |
| `scoped.tasks.eventsPage(id, after?, limit?, executionToken?)` | 断线续读并检查游标 | `id: string, after = 0, limit = 100, executionToken?: string` | `HaiResult<RunnerEventPage>` | `await scoped.tasks.eventsPage(taskId, last, 100, token)` |
| `scoped.tasks.events(id, after?, limit?)` | 仅读事件 | `id: string, after = 0, limit = 100` | `HaiResult<RunnerEvent[]>` | `await scoped.tasks.events(taskId)` |
| `scoped.tasks.cancel(id)` | 请求取消 | `id: string` | `HaiResult<RunnerExecution>` | `await scoped.tasks.cancel(taskId)` |
| `scoped.approvals.rules(offset?, limit?)` | 查询有效规则 | `offset = 0, limit = 50` | `HaiResult<Array<{ id, summary, sessionId, expiresAt }>>` | `await scoped.approvals.rules()` |
| `scoped.approvals.revoke(id)` | 撤销当前主体的规则 | `id: string` | `HaiResult<void>` | `await scoped.approvals.revoke(ruleId)` |
| `scoped.approvals.respond(approvalId, decision)` | 提交审批结论 | `approvalId: string`, `allow-once` / `allow-session` / `always-allow` / `deny` | `HaiResult<{ id: string, acceptedAt: string }>` | `await scoped.approvals.respond(approvalId, 'deny')` |
| `scoped.elicitations.respond(id, response)` | 回复当前主体的询问 | `id: string`，响应为 `accept`、`decline` 或 `cancel`。表单接受时可传 `content` | `HaiResult<{ id: string, acceptedAt: string }>`。服务端校验归属、期限和表单约束 | `await scoped.elicitations.respond(id, { action: "decline" })` |
| `session.status()` | 检查受管会话 | — | `HaiResult<"active" \| "closed" \| "expired">` | `await session.status()` |
| `session.steer(command)` | 向运行中的任务追加指令 | `{ taskId, generation, executionToken, commandId, text }` | `HaiResult<{ taskId, commandId, mode }>` | `await session.steer(command)` |
| `session.setConfigOption(id, value)`（受管会话） | 在两轮之间修改经策略授权的选项 | `id: string, value: string \| boolean`，取值须符合 Agent 已公布的配置 | `HaiResult` 包含最新配置快照。共享会话为只读 | `await session.setConfigOption("speed", true)` |
| `ai.acp.agents.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.acp.agents.list()` |
| `ai.acp.agents.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.acp.agents.get("coder")` |
| `ai.acp.agents.register(input)` | 登记数据库定义 | `input: z.input<typeof ACPAgentSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.acp.agents.register(agentDefinition)` |
| `ai.acp.agents.update(input, version?)` | 按版本替换定义 | `input: z.input<typeof ACPAgentSchema>, version?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.acp.agents.update(agentDefinition, current.version)` |
| `ai.acp.agents.remove(id, version?)` | 删除数据库定义 | `id: string, version?: string`。删除时要求智能体没有会话引用 | `HaiResult<void>; external files/services are retained` | `ai.acp.agents.remove("coder", current.version)` |
| `ai.acp.workspaces.list()` | 列出合并清单 | 无参数 | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.acp.workspaces.list()` |
| `ai.acp.workspaces.get(id)` | 读取来源和版本 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.acp.workspaces.get("project")` |
| `ai.acp.workspaces.register(input)` | 登记数据库定义 | `input: z.input<typeof ACPWorkspaceSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.acp.workspaces.register(workspaceDefinition)` |
| `ai.acp.workspaces.update(input, version?)` | 按版本替换定义 | `input: z.input<typeof ACPWorkspaceSchema>, version?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.acp.workspaces.update(workspaceDefinition, current.version)` |
| `ai.acp.workspaces.remove(id, version?)` | 删除数据库定义 | `id: string, version?: string`。删除时要求工作区没有会话引用 | `HaiResult<void>; external files/services are retained` | `ai.acp.workspaces.remove("project", current.version)` |
| `ai.acp.agents.initialize(id, modelId?)` | 预检适配器配置 | `id: string, modelId?: string` | `HaiResult<{ agentId, mode, modelIds }>; no credentials` | `ai.acp.agents.initialize("coder")` |
| `ai.acp.agents.check(id, options?)` | 实际连接并握手 | `id: string, options?: ACPClientOptions & { workspaceId?: string }` | `HaiResult<native initialize response>; owned connection is closed` | `ai.acp.agents.check("coder", { workspaceId: "project" })` |
| `ai.acp.workspaces.prepare(id)` | 准备工作目录 | `id: string` | `HaiResult<main absolute path>; dirty content is retained` | `ai.acp.workspaces.prepare("project")` |
| `ai.acp.workspaces.importFiles(id, files)` | 导入受控文件 | `id: string, files: Array<{ path: string, content: string \| Uint8Array }>`。各文件的路径相对于工作区 | `HaiResult<{ imported: string[] }>; no overwrite` | `ai.acp.workspaces.importFiles("project", [{ path: "notes.txt", content: "需求" }])` |
| `ai.acp.sessions.create(options)` | 启动受管开发会话 | `options: ACPCreateSessionOptions` | `HaiResult<managed session handle>` | `ai.acp.sessions.create({ agentId: "coder", workspaceId: "project", newWorktree: true })` |
| `ai.acp.sessions.get(id)` | 读取会话句柄 | `id: string` | `HaiResult<managed session handle>; does not resume` | `ai.acp.sessions.get("task-1")` |
| `ai.acp.sessions.list(workspaceId?)` | 查询受管会话 | `workspaceId?: string` | `HaiResult<ACPSessionInfo[]>` | `ai.acp.sessions.list("project")` |
| `ai.acp.sessions.resume(id, options?)` | 恢复或重开原生会话 | `id: string, options?: ACPClientOptions & { restartNative?: boolean }`。`restartNative` 默认 `false` | `HaiResult` 包含会话句柄。定义改变、工作树失效或会话占用时失败 | `ai.acp.sessions.resume("task-1")` |
| `ai.acp.sessions.close(id)` | 停止拥有的执行环境 | `id: string` | `HaiResult<void>`。仍在启动或由其他节点持有时返回 `ACP_BUSY`，清理失败可在拥有节点重试 | `ai.acp.sessions.close("task-1")` |
| `ai.acp.sessions.reclaimWorktree(id)` | 回收干净检出目录 | `id: string`。会话须已关闭，预览已停止，且改动已保存 | `HaiResult<void>; branch and normal files retained` | `ai.acp.sessions.reclaimWorktree("task-1")` |
| `ai.acp.sessions.remove(id)` | 移除会话记录 | `id: string`。传入已关闭或失败的框架会话 ID | `HaiResult<void>; worktree and native history retained` | `ai.acp.sessions.remove("task-1")` |
| `ai.acp.connect(transport, options?)` | 接入原生传输 | `transport: ACPTransport, options?: ACPClientOptions`。传输方式可选 `stdio`、`http` 或 `ws` | `HaiResult<connection handle>` | `ai.acp.connect({ type: "http", url: "https://agent.example.com/acp" })` |
| `ai.acp.close()` | 关闭子系统 | 无参数。应用通常通过 `ai.close()` 关闭完整生命周期 | `Promise<void>; cleanup may throw` | `ai.acp.close()` |
| `session.info()` | 读取受管会话 | 无参数 | `Promise<HaiResult<ACPSessionInfo>>` | `session.info()` |
| `session.prompt(content, signal?)` | 执行一轮开发 | `content: ContentBlock[], signal?: AbortSignal` | `Promise<HaiResult<{ text, stopReason, events }>>` | `session.prompt([{ type: "text", text: "检查工程" }])` |
| `session.promptStructured(content, schema, signal?)` | 校验一份 JSON | `content: ContentBlock[], schema: z.ZodType<T>, signal?: AbortSignal` | `Promise<HaiResult<schema-inferred T>>` | `session.promptStructured(content, OutputSchema)` |
| `session.stream(content, signal?)` | 观察原生事件 | `content: ContentBlock[], signal?: AbortSignal` | `AsyncIterable<SessionNotification>; failure throws` | `session.stream([{ type: "text", text: "检查工程" }])` |
| `session.cancel()` | 取消当前轮次 | 无参数 | `Promise<HaiResult<void>>`。等待原生确认，对端未确认时关闭连接并返回超时或清理错误 | `session.cancel()` |
| `session.setMode(mode)` | 选择已公布模式 | `mode: string` | `Promise<HaiResult<native mode response>>` | `session.setMode("code")` |
| `session.setConfigOption(key, value)` | 设置已公布选项 | `key: string, value: string` | `Promise<HaiResult<native config response>>` | `session.setConfigOption("model", "coding")` |
| `session.updateMain()` | 仅快进更新主分支 | 无参数。执行和预览须已停止 | `Promise<HaiResult<ACPGitReport[]>>; partial failure reports in cause` | `session.updateMain()` |
| `session.publish(request)` | 提交并推送 | `request: z.input<typeof ACPPublishSchema>`。请求的 `mode`、`message`、`author` 必填，使用受管隔离会话 | `Promise<HaiResult<ACPGitReport[]>>` | `session.publish(publishOptions)` |
| `session.close()` | 停止执行保留状态 | 无参数 | `Promise<HaiResult<void>>`。恢复后的执行环境运行时，旧句柄返回 `ACP_CLOSED` | `session.close()` |
| `connection.authenticate(method)` | 原生认证 | `method: string`。认证方法须为对端握手公布的 ID | `Promise<HaiResult<native auth response>>` | `connection.authenticate("api-key")` |
| `connection.createSession(cwd, mcpServers?)` | 创建低层原生会话 | `cwd: string, mcpServers?: McpServer[]`。`cwd` 为对端可见的绝对目录 | `Promise<HaiResult<{ id, prompt, cancel }>>` | `connection.createSession("/workspace/project", [])` |
| `connection.listSessions(cursor?)` | 原生分页会话 | `cursor?: string` | `Promise<HaiResult<native paginated response>>` | `connection.listSessions()` |
| `connection.deleteSession(id)` | 删除原生会话 | `id: string` | `Promise<HaiResult<native delete response>>` | `connection.deleteSession(nativeId)` |
| `connection.close()` | 关闭低层连接 | 无参数 | `Promise<HaiResult<void>>` | `connection.close()` |
| `ai.acp.registerManagedExecutors()` | 为已装配的 Runner 登记 ACP 执行器 | 无参数。正常初始化流程已调用 | `void` | `ai.acp.registerManagedExecutors()` |
| `ai.acp.workspaces.readGitSnapshot(input, signal?)` | 读取工作区 Git 快照 | `input: { directory: string, revision: string, maxBytes?: number }, signal?: AbortSignal`。传已授权仓库的绝对目录和提交引用。`maxBytes` 默认 16 MiB | `Promise<HaiResult<ACPProjectSnapshot>>` | `await ai.acp.workspaces.readGitSnapshot({ directory, revision })` |
| `ai.acp.workspaces.diffSnapshot(before, after, signal?)` | 比较工作区快照 | `before: Record<string, string>, after: Record<string, string>, signal?: AbortSignal`。两份快照映射均从相对路径指向 Base64 文件内容 | `Promise<HaiResult<ACPProjectChanges>>` | `await ai.acp.workspaces.diffSnapshot(before, after)` |
| `ai.acp.workspaces.publishSnapshot(input, signal?)` | 发布已批准的工作区快照 | `input: ACPPublishSnapshot, signal?: AbortSignal`。输入包含来源目录、远端、基准提交、已批准的补丁、任务分支、日期和作者 | `Promise<HaiResult<{ branch: string, commit: string }>>` | `await ai.acp.workspaces.publishSnapshot(approvedSnapshot)` |

##### 连接、会话与工作区参数

| 输入对象或方法 | 字段 | 默认值、条件与结果 |
| --- | --- | --- |
| `ACPTransport` | `type`、`command/args/cwd/env`、`url/headers` | `stdio` 必填命令，可选参数数组、工作目录及临时环境。`http` 或 `ws` 必填与协议对应的 URL，可选仅在当前连接使用的认证头 |
| `ACPClientOptions` | `onEvent`、`handlers`、`capabilities`、`signal` | 均可省略。事件回调含创建完成前的通知，抛错会关闭连接。只声明宿主确已实现的能力，缺少权限回调时默认拒绝。`signal` 取消初始化连接，轮次取消信号单独提供 |
| `agents.initialize/check`、`workspaces.prepare/importFiles` | `id`、`modelId`、`options.workspaceId`、`files` | 使用已登记的智能体或工作区 ID。可为预检选模型，为握手检查选工作区和连接回调。导入文件传 `{ path, content }[]`，路径相对于工作区，内容可为字符串或 `Uint8Array` |
| `ACPCreateSessionOptions` | `id`、`agentId`、`workspaceId`、`repositoryId`、`cwd` | 智能体必填。会话 ID 省略时生成 UUID。托管模式要求工作区并计算目录，可从已登记仓库根目录启动。自定义远程模式提供对端可见的绝对 `cwd` |
| `ACPCreateSessionOptions` | `newWorktree`、`branch`、`modelId`、`mcpServers`、`mcpServerIds` | 默认 `newWorktree: false`。启用后默认分支为 `acp/<会话 ID>`。模型须在该智能体的 `modelIds` 内；可合并原生 MCP 定义和登记服务 ID，并填写上述连接选项 |
| `sessions.get/list/resume/close/reclaimWorktree/remove` | `id`、`workspaceId`、`options.restartNative` | 会话操作用框架 ID。列表可按工作区筛选。恢复默认继续原生历史；重开选项仅供持有独占执行权、确认首轮未发送的可信宿主使用 |
| `session.prompt/promptStructured/stream` | `content`、`schema`、`signal` | 原生内容块必填，例如 `[{ type: 'text', text: '列出文档标题' }]`。结构化方法还要求 Zod Schema，对文本解析后的值校验。可用轮次信号取消 |
| `session.setMode/setConfigOption`、`connection.authenticate/createSession/listSessions/deleteSession` | `mode`、`key/value`、`method`、`cwd`、`mcpServers`、`cursor`、`id` | 模式、配置项和值、认证方式来自对端声明。原生会话创建用对端可见绝对目录和可选 MCP 服务数组。分页传上次返回的游标，删除传原生会话 ID |
| `session.publish`、`workspaces.publishSnapshot` | 会话发布请求、`ACPPublishSnapshot` | 会话发布传 `mode`（`merge-main` 或 `push-branch`）、提交消息和作者。快照另需来源目录、远端、基准提交、已批准补丁、任务分支、日期与作者。在已有发布授权后调用 |
| 资源 `get/register/update/remove` | `id`、定义、`version` | 按 ID 查找。智能体与工作区字段见 [ACP 配置](../configuration/ai.md)。更新或删除时可传刚读取的数据库版本。仍有关联会话时不能删除定义 |

例如在已初始化的测试配置中传 `{ agentId: 'editor', workspaceId: 'manual', newWorktree: true }`。创建成功后读取返回句柄的 `info()`，可用框架会话 ID 关联分支与目录；需要独立工作树时核对返回会话，而不是把请求受理当成即将执行完成。

#### 场景：管理智能体、工作区和 ACP 会话

受管 ACP 将应用身份、Runner 的持久任务和原生智能体连接起来。plan 只说明将采用的资源，不领取容器。

![受管 ACP：接收任务、执行与读取结果](../images/function-ai-acp-task.svg)

submit 返回可续读的任务回执；run 等待本次结果；两者的受理事件都不能当作执行完成。断线后按同一主体和 taskId 续读 events/get。取消后要核对执行与资源停止状态；向业务分支发布补丁需要再次授权和用户批准。

下面覆盖资源 CRUD、initialize/check/prepare/importFiles、会话 create/get/list/resume/close/reclaim/remove，以及 session/connection 句柄操作。输入归属来自服务端，updateMain/publish 会修改仓库，示例只说明调用契约，不在文档校验中执行真实发布。

使用默认 `ai.acp.sessions.resume(id)` 恢复已有原生历史。智能体配置按 JSON 内容比较，字段顺序变化不影响恢复。准备阶段中断时，可信服务端须持有任务执行租约，并根据持久化任务记录确认首轮尚未发送，才能调用 `ai.acp.sessions.resume(id, { restartNative: true })`。原执行环境停止且原 Git 工作树有效时，新原生会话沿用框架会话 ID、工作目录、分支和文件。首轮已发送或发送状态不明时，使用默认恢复。

#### 场景：选择智能体与工作区

`ai.acp` 在 Node 服务端接入原生 ACP 智能体：`embedded` 本机进程、`builtin-service` Podman/Docker 容器（自动选择优先 Podman）、`custom-service` 已有 HTTP/WS 服务。Codex/dsh 当前使用 stdio；不自动转换不支持的传输。

Podman 关闭远程服务代理变量的自动继承；代理通过 Agent/workspace 的 `environmentRefs` 显式配置，并使用容器可达的地址。

Goose 1.57.0 镜像提供原生 `goose serve` HTTP/WS `/acp` 服务，通过 custom-service 和 `X-Secret-Key` 接入。模型由 Goose 服务维护，工作区与状态卷由部署方挂载；真实远程 E2E 按握手能力验收恢复。

- `agents.register/get/list/update/remove/initialize/check` 维护智能体。`codex`、`deepseek-harness` 适配器引用 `llm.models`；其他原生程序用 `generic` 或可信 `AIInitOptions.acpAdapters`。自定义服务自行管理模型。
- `workspaces.register/prepare/importFiles` 管理目录或持久 volume、多 Git 工程和普通文件；每个 Git 明确 `mainBranch`。prepare 不覆盖脏目录。
- 私有仓库用 workspace 的 `gitEnvironmentRefs` 将凭据仅提供给远程 Git；Agent 专用变量放在 agent 的 `environmentRefs`。旧 workspace 的 `environmentRefs` 仍共用。
- `sessions.create/resume/get/list/close` 管理会话；`newWorktree: true` 从各本地主分支建同名 worktree。可用 `repositoryId` 从指定仓库根目录启动与恢复，让 Agent 按该仓库发现规则和技能。prompt/stream/strict promptStructured、权限回调、MCP、模式配置、取消和能力检查沿用 ACP。
- `session.info().data.workspace` 在成功时提供本机或同节点卷的工作树位置，可在 Agent 关闭后用于预览。先停止预览并保存改动，再用 `sessions.reclaimWorktree(id)` 定向回收干净工作树，保留分支、普通文件、原生历史和卷。
- `session.updateMain()` 只 fetch/ff-only 更新明确主分支；`publish({ mode: 'merge-main' | 'push-branch', message, author })` 仅发布受管隔离 session，逐仓库报告部分失败，不强推。操作前停止执行环境，继续任务显式 resume。

模型容量、模态和推理能力填 `llm.models[].capabilities`，未知不猜。Codex 要求原生 Responses；Hai 现有转换不是反向服务网关。关闭后保留代码/状态卷，确认拥有的进程停止才释放 CAS 占用；worktree 不是安全沙箱。

DeepSeek Harness 直连官方 DeepSeek Chat 时，在模型条目中设置 `protocol: 'chat'` 和 `baseUrl: 'https://api.deepseek.com'`。内部中继可保留官方模型名 `deepseek-flash` 或 `deepseek-v4-pro` 以启用相同的兼容设置。Harness 用 `system` 发送指令，按 DeepSeek 格式发送输出上限，并在工具结果回传时保留 `reasoning_content`。 [DeepSeek Chat API](https://api-docs.deepseek.com/api/create-chat-completion/)

接入示例与限制见 [ACP 指南](../../../packages/cli/templates/skills/hai-ai/acp.md)。构建 Agent 时可选 `minimal`、`documents`、`office`、`browser`、`developer`，默认精简镜像含 Git、Node 和原生 Agent，Codex 还含 bubblewrap。运行环境可登记镜像 ID 或远程清单 digest。[Agent 镜像](../../../packages/ai/models/agents/README.md) 普通 API 返回 HaiResult，stream 失败抛出，ACP 运行入口位于 Node 服务端。

托管 Git 遇到子模块或 Git LFS 属性时明确返回 ACP_UNSUPPORTED，避免将不完整工程报告为就绪。

#### 场景：按可信主体运行受管任务

服务启动时先初始化 RelDB 和 [Runner](../../../packages/runner/README.md)，再将已启动的实例传给 `ai.init(config, { runner, acpPolicy })`。在 `acp.agents` 注册 Agent，并用 `environmentIds` 绑定 Runner 的固定镜像环境，用 `modelIds` 绑定 `llm.models` 的模型。Codex 需要 Responses 网关。API 和执行节点使用共享数据库与相同环境定义。关闭服务时先关闭 AI，再关闭 Runner 和数据库。

`task` 为本次会话启动独占 Worker，`user` 可在同一主体与启动配置下复用。`auto` 先检查共享条件，再按应用策略决定能否复用个人 Worker，其余使用独占 Worker。`shared` 只允许使用只读会话，且限于无需私有上下文、工作区或工具的请求。固定版本 DeepSeek Harness 0.2.1-rc.5 可显式启用 `sharedMode`。内置 Codex 和 Goose 使用个人或独占模式。配置示例见 [ACP 配置](../configuration/ai.md#acp-接入与模型能力)。

```ts
import type { RunnerScope } from '@h-ai/runner' // tenantId 和 userId 来自已认证的应用会话。
import { ai } from '@h-ai/ai' // 使用已注入 Runner 的服务端实例。

async function summarize(identity: RunnerScope, requestId: string) {
  // 用服务端认证的租户与用户绑定 ACP 实例，后续会话和任务操作限在该主体范围。
  const agent = ai.acp.scoped(identity) // 将后续任务、会话和权限访问绑定到此主体。
  const options = {
    agentId: 'assistant',
    execution: { mode: 'auto' as const }
  } // assistant 是已登记的 Agent。
  // 为 assistant 与 auto 执行模式计算部署计划，返回实际环境/模型/配额；不能运行时不提交任务。
  const plan = await agent.plan(options) // 返回实际模式、环境、模型和资源设置，不领取容器。
  if (!plan.success)
    return plan // 环境或权限不满足时不提交。
  // 以同一计划和稳定 requestId 执行发布检查提示，成功含任务 ID、工具输出与生效选项；失败不读事件。
  const result = await agent.run({ ...options, prompt: '列出三条发布检查项', idempotencyKey: requestId }) // 返回 taskId、output 和生效选项。
  if (!result.success)
    return result // 提交、执行或清理失败时返回 HaiResult 错误。
  // 以任务回执从游标 0 读前 20 条持久事件，返回按序号排列的数组，没有则为空。
  const events = await agent.tasks.events(result.data.taskId, 0, 20) // 读取前 20 个持久事件，空页为 []。
  if (!events.success)
    return events
  return { result: result.data, events: events.data } // 例如 output.text 是模型回答，events 含按序号排列的事件。
}
```

```ts
import type { RunnerScope } from '@h-ai/runner' // 服务端认证主体。
import { ai } from '@h-ai/ai' // assistant 已登记，并允许在同一用户内复用 Worker。

async function continueWork(identity: RunnerScope) {
  // 用服务端认证的租户与用户绑定 ACP 实例，后续会话和任务操作限在该主体范围。
  const agent = ai.acp.scoped(identity) // 成功访问只限当前主体的资源。
  // 在当前主体内为 assistant 创建 user 执行模式的会话，成功得到含 id 的实例；配置或创建失败返回错误。
  const created = await agent.sessions.create({
    agentId: 'assistant',
    execution: { mode: 'user' }
  }) // 成功得到含 id 的会话句柄。
  if (!created.success)
    return created
  const session = created.data // 句柄提供 prompt、stream、changeExecution 和 close。
  const run = async () => {
    // 在刚创建的复用会话里发送记下验收目标，成功得到本轮 taskId 和 output；生成失败不切换执行模式。
    const first = await session.prompt('记下验收目标') // 返回这一轮的 taskId、output 与生效选项。
    if (!first.success)
      return first
    // 接受新原生会话并切换到 task 隔离，成功保留业务会话 ID；环境或权限失败不继续发送提示。
    const switched = await session.changeExecution({ mode: 'task', acceptNewSession: true }) // 保留业务 id，建立新的原生会话。
    if (!switched.success)
      return switched
    // 在切换后的隔离会话发出这一新提示，返回本轮执行结果或原始错误。
    return await session.prompt('给出独立验收清单') // 模型回答位于成功结果的 data.output。
  }
  return run().finally(async () => {
    // 无参关闭例中创建的会话，成功无数据并释放资源；失败由下方报告。
    const closed = await session.close() // 成功的 data 为 undefined，释放会话或独占任务环境。
    if (!closed.success)
      throw new Error(closed.error.message)
  })
}
```

使用 `agents.describe(agentId)` 查询内置适配器的能力，`sessions.get(id)` 由同一主体在其他 API 节点取得句柄，`session.stream(prompt, options)` 迭代持久事件并在失败时抛错。`tasks.get(taskId)` 返回执行回执，`tasks.cancel(taskId)` 接受取消并返回当前状态。可在 `run` 或 `prompt` 的 `onEvent` 中取得 `accepted` 事件的 `taskId`，然后用另一请求查看或取消。

提交响应丢失时，从可靠存储取回原会话 ID 和该轮幂等键，通过 `tasks.findSubmission` 查询受理。查询还会补写任务回执索引。查到 `taskId` 后可继续调用 `tasks.get`、`tasks.events` 或 `tasks.cancel`。`null` 表示目前查不到执行记录，应用可保留待核对状态。

`acpPolicy` 负责 `workspaceId` 快照、知识库、记忆、文件、Skills 和工具的业务授权。`allowTools` 与 `bindTools` 可接入下文的 MCP 入口。应用取得 `approval` 事件中的 `approvalId` 后，从同一主体调用 `approvals.respond(id, 'allow-once' | 'allow-session' | 'always-allow' | 'deny')`，成功返回 `{ id, acceptedAt }`。`approvals.rules(offset, limit)` 分页返回仍可用的规则和 `expiresAt`，`approvals.revoke(ruleId)` 撤销当前主体的规则。`full-access` 需要应用明确允许且使用 `task`。`session.submit({ prompt, idempotencyKey, context })` 返回可续读的任务回执。浏览器带 `taskId` 和已读序号调用 `tasks.events`。`session.status()` 可发现空闲回收的会话，创建新会话时可带入用户确认的 `historySummary`。`workspaces.readGitSnapshot` 为独占环境读取普通文件树，成功后可保存改动补丁，并在用户确认后调用 `workspaces.publishSnapshot` 发布独立任务分支。更多示例见 [Agent 工作台](../../../apps/agent/README.md) 和 [受管调用](../development/ai-acp.md#多用户应用的受管调用)。

<a id="acp-live-text"></a>

#### 受管会话的实时正文

<a id="acp-event-storage"></a>

受管 ACP 使用 [Runner 事件交付](runner.md#event-delivery)。`external` 下，对外正文、思考、计划、工具进度、交互通知和制品引用共用一条源事件流，正文优先走 `eventSink`，跳过 `acpPolicy.publishText`。内部 `ready`、会话、授权、私密回答、制品实体和最终结果仍由框架管理。使用已授权的任务回执关联会话，不能用业务作业编号替代 `taskId`。共享 Worker 的作用域不能代替用户鉴权。

`scoped.tasks.eventStatus(taskId)` 返回 `HaiResult<RunnerEventStatus>`。有 `read` 时沿用 `tasks.events/eventsPage`、`session.stream` 和 `onEvent`。仅存产品投影时这些入口返回 `ACP_UNSUPPORTED` 或在流中报错。改用 `session.submit`、宿主游标和 `tasks.get`，以 `eventStatus` 的 `executionToken` 和 `tasks.get` 的 `owner.generation` 调用 `session.steer`。交付失败对应 `ACP_DELIVERY_UNAVAILABLE`。宿主确认保存通知后，用户仍须通过 `approvals.respond` 或 `elicitations.respond` 回复。重连时检查截止时间和任务终态，撤销过期或已取消的操作，即使尚未收到解决通知。

在 `ai.init(config, { runner, acpPolicy })` 中可提供 `acpPolicy.publishText(fragment, signal)`。`fragment` 包含 `executionId`、`generation`、从 `1` 开始的 `sequence` 和 `text`。回调成功追加后返回 `true`。返回 `false` 或抛错时，本轮停止向实时通道发布，处理器仍按 Runner 的执行预算生成最终输出。应用关闭连接或收到取消时应响应 `signal`。

省略回调时，本轮正文出现在 Runner 的文本事件中。提供回调后，计划、工具、审批等控制事件继续写入 Runner，正文由宿主读取自己的短期存储。先用 [Cache 回放示例](cache.md#redis-replay) 验证序号和裁剪，再按 [Agent 工作区的恢复流程](../development/ai-acp.md#resume-response-text) 接到页面。

#### 场景：检查工作区快照

以下 ACP 调用运行在 Node.js。`directory` 是应用已授权的仓库绝对路径，`revision` 是完整提交 ID 或 `refs/heads/main` 等完整引用；示例假定该提交没有 `notes.txt`。读取快照取得提交 ID 和“相对路径 → Base64 内容”的文件表，再将 `hello` 加入测试文件，生成补丁供用户检查。这一步不会修改原仓库或推送。

`ACPProjectSnapshot.executables` 在提交包含 Git 模式为 `100755` 的文件时列出这些相对路径。使用 `acpPolicy.resolveProject` 返回完整快照，ACP 会在私有工作区恢复这些文件的执行权限。生成的补丁比较文件内容，工作区 `chmod` 和新增文件的权限不会随补丁发布。

```ts

import { type ACPPublishSnapshot, ai } from '@h-ai/ai'

async function previewChange(directory: string, revision: string) {
  // 用宿主提供的目录及 Git 版本读取文件快照和解析后的 revision；无法读取时返回错误。
  const snapshot = await ai.acp.workspaces.readGitSnapshot({ directory, revision })
  if (!snapshot.success)
    return snapshot
  const before = snapshot.data.files
  const after = { ...before, 'notes.txt': 'aGVsbG8K' } // Base64 解码后是 hello 加换行。
  // 比较快照与添加 notes.txt 后的内存副本，成功返回变更路径与 Git 补丁；计算失败保留错误。
  const changes = await ai.acp.workspaces.diffSnapshot(before, after)
  if (!changes.success)
    return changes
  return { revision: snapshot.data.revision, ...changes.data }
  // paths 为 ['notes.txt']；patch 为对应 Git 补丁，内容依实际仓库而定。
}

// 仅在应用重新验权、用户已批准目标远端、分支和具体补丁后调用。
async function publishApprovedChange(approvedSnapshot: ACPPublishSnapshot) {
  // 把应用重新授权且用户已批准的快照发到指定分支，成功返回分支和提交 ID；发布失败保留错误。
  const result = await ai.acp.workspaces.publishSnapshot(approvedSnapshot)
  if (!result.success)
    return result
  return result.data // { branch: 'agent/…', commit: '实际生成的提交 ID' }
}
```

发布输入还包含来源目录、远端、基准提交、补丁、`agent/` 任务分支、日期和作者；不能直接信任浏览器提交的路径或远端。失败不表示远端一定没有产生效果，应核对分支和提交再决定重试。正常 `ai.init(..., { runner })` 已调用 `ai.acp.registerManagedExecutors()`，普通应用无需重复登记。工作区接入见[ACP 生命周期与发布](../development/ai-acp.md)。

#### 场景：维护数据库中的定义

输入为应用校验后的完整定义，使用未占用的演示 ID；配置文件中的同名条目只读，不能用此流程覆盖。get 取得版本，update 为完整替换；remove 只删除定义，不删除外部服务或文件。

```ts
async function maintain_acp_agents(definition: Parameters<typeof ai.acp.agents.register>[0]) {
  // 将调用方的完整ACP Agent定义保存为数据库条目，取得ACP Agent版本；ID 重复或为静态配置时失败。
  const createdResult = await ai.acp.agents.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 无参读取静态配置与数据库合并的ACP Agent目录；同 ID 时配置优先，本次注册项也在目录中。
  const listedResult = await ai.acp.agents.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 按刚保存的 ID 读回ACP Agent定义及数据库版本；没有该 ID 时失败。
  const currentResult = await ai.acp.agents.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 用刚读取的版本作为条件完整替换同 ID 的ACP Agent定义，返回新版本；读到旧版本或遇到配置项时失败。
  const updatedResult = await ai.acp.agents.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 按最新版本删除示例ACP Agent条目，成功无数据；版本冲突或配置来源时拒绝删除。
  const removeResult = await ai.acp.agents.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="acp-resume"></a>

#### 判断断线后能否续读

`scoped.tasks.eventsPage(taskId, after?, limit?, executionToken?)` — 保存 executionToken 和最后序号。cursorExpired 时清空旧进度，从 0 重读。 任务清理后用同一幂等键重建也会换执行标识。旧任务按编号和创建时间派生。无事件时最早序号为最新序号加一。

<a id="acp-replies"></a>

#### 节点授权与重复回复

可选的 `execution.nodeId` 只用于顶层 Worker。部署端必须用 `acpPolicy.allowNode(scope, agentId, nodeId)` 批准，默认拒绝，共享模式还要允许共享主体。普通审批和非敏感表单通过 `approvals.respond`、`elicitations.respond` 提交。以数据库时间计，同一主体对同一编号、同一内容在 24 小时内重试得到原 `{ id, acceptedAt }`，不同内容返回 `ACP_CONFLICT`。接收不代表授权生效，执行端还会重新检查权限。消费后只保留归属、摘要和回执时间，过期分批清理。

只要一个字符串字段带有 `writeOnly: true`，事件就标注 `delivery: "memory"`。整份答复只交给原执行进程一次。宿主须在展示前确认能将答复送回该进程。服务端重新核对主体、会话、任务、执行代次、截止时间和字段约束。等待记录只含归属及交付信息，成功后保留 24 小时的无内容回执，不保存答案或答案摘要。重复提交返回 `ACP_CONFLICT`。其他节点、原进程重启或无法确认送达时返回 `ACP_DELIVERY_UNAVAILABLE`（`hai:ai:085`，409）。请返回原节点或重新发起表单，禁止自动重发。

表单模式接受时校验 `content`，URL 模式接受时省略它。回执只证明回复已被接收。 [回执存储](../data/ai.md#table-hai-ai-acp-managed-approvals)

以下服务端函数接收认证得到的主体和事件中的询问编号。成功后按回执记录受理时间。

```ts
import { ai } from '@h-ai/ai'
import type { RunnerScope } from '@h-ai/runner'

export async function decline(scope: RunnerScope, id: string) {
  const scoped = ai.acp.scoped(scope)
  const reply = await scoped.elicitations.respond(id, { action: 'decline' })
  if (!reply.success)
    return reply
  const receipt: { id: string, acceptedAt: string } = reply.data
  return receipt
}
```

<a id="acp-steer"></a>

#### 给运行中的会话追加指令

从 `tasks.get(taskId)` 取 `owner.generation`，从 `tasks.eventStatus(taskId)` 取 `executionToken`。调用 `session.steer({ taskId, generation, executionToken, commandId, text })`。同一执行用相同命令号和内容重试即可查询送达状态，改内容会冲突。新回执中的 taskId 对应控制任务，按原主体用 tasks.get 跟踪。执行记录和指纹按 Runner 保留期清理。追加指令的查询索引沿用任务回执策略，满七天后仅在 Runner 确认执行记录已删除时清理。

有原生通道的适配器实现 `steer`，只有确认当前轮已接收才能返回 true。等待时是 `pending_worker_ack`，确认后是 `injected_native`。原生注入需要可用的额外控制槽。未实现该能力的适配器返回 `queued_next_turn`，原轮成功后以新一轮执行；取消或失联会阻止续轮。独占单轮不允许排队追加。

<a id="http-contract-extensions"></a>

### 按需启用 HTTP 契约

浏览器可以通过共享 HTTP 契约接收聊天增量、编辑记忆、生成图像、转写和合成语音。使用语音 WebSocket 时，先通过 `audio.issueTicket` 获取 30 秒的一次性票据。 [查看端点与字段](api-contract.md#http-contract-extensions)

<a id="error-handling"></a>

## 错误处理

```ts
import { HaiAIError, ai } from '@h-ai/ai'

const messages = [{ role: 'user' as const, content: 'Hello' }]
// 把 messages 中的 Hello 发给默认模型；成功返回 completion，未初始化或服务失败时返回 error。
const result = await ai.llm.chat({ messages })
if (!result.success) {
  switch (result.error.code) {
    case HaiAIError.NOT_INITIALIZED.code:
      // 先调用 ai.init()
      break
    case HaiAIError.API_ERROR.code:
      // 上游模型服务失败，可重试或降级
      break
  }
}
```

常见错误段位：

- `hai:ai:010-012`：初始化/配置。
- `hai:ai:100-107`：LLM 与历史记录。
- `hai:ai:300-302`：Embedding。
- `hai:ai:600-701`：Retrieval/RAG。
- `hai:ai:800-805`：Knowledge。
- `hai:ai:050-059`：Audio。
- `hai:ai:060-068`：Image，含下载地址拒绝、资源超限与总超时。
- `hai:ai:900-906`：Memory。
- `hai:ai:980-984`：A2A。
