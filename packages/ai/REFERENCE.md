# @h-ai/ai Reference

本文件提供 `@h-ai/ai` 的详细 API 速查。快速上手请先看 [README.md](./README.md)。

## 初始化与依赖

开发/显式测试未初始化 reldb/vecdb 时，`ai.init()` 使用临时 Store；两者就绪时使用 DB Provider。生产标记 `NODE_ENV` 或 `HAI_CORE_ENV=production` 要求 `stateScope: 'shared'`，内置实现须为 PostgreSQL/MySQL + 网络 vecdb；本地后端会初始化失败。自定义 Provider 必须兑现存储时钟、版本 CAS 与最终截止条件。

MySQL 首次初始化允许多个节点并发建索引：仅接受 mysql2 明确的 ER_DUP_KEYNAME/1061，并重新核对列及顺序、非唯一完整列、升序可见 BTREE 和无表达式；已有同名错误结构仍失败。账户需要建表和 INDEX 权限，元数据读取、权限或其他 DDL 错误使 ai.init 返回 CONFIGURATION_ERROR。返回前等待全部已启动 DDL 结束；MySQL DDL 不回滚，失败保留已创建结构，修复权限/结构后再重试。逐步检查初始化结果，失败不接收业务请求，并逆序关闭 AI、vecdb、reldb。

- `ai.tools.adapt`：无需 `ai.init()`；接收 `@h-ai/tools` 的工具注册器。
- `ai.stream`：无需 `ai.init()`；无外部依赖。
- `ai.llm`：需要 `ai.init()` 和所用模型的配置，支持 OpenAI Chat Completions、OpenAI Responses 和 Anthropic Messages。
- `ai.embedding`：需要 `ai.init()`；依赖 LLM/Embedding 模型配置。
- `ai.memory`：需要 `ai.init()`；依赖 Store，可选 Embedding。
- `ai.retrieval` / `ai.rag`：需要 `ai.init()`；依赖 Embedding + Store。
- `ai.knowledge`：需要 `ai.init()`；依赖 LLM + Embedding + Store + datapipe。
- `ai.context`：需要 `ai.init()`；依赖 LLM + Store，可选 Memory/RAG/Reasoning。
- `ai.audio`：需要 `ai.init()`、音频模型定义及所用平台要求的凭据。配置文件和 Store 共同提供模型清单。
- `ai.image`：需要 `ai.init()`、图像模型定义及所用平台要求的凭据。配置文件和 Store 共同提供模型清单。
- `ai.a2a`：需要 `ai.init()`。发布服务时提供 A2A 配置并注册执行器，远端客户端可直接调用。
- `ai.acp`：需要 `ai.init()`。低层客户端可连接现有智能体，受管会话另有工作区、执行环境和授权依赖。 [ACP 接入](../../docs/usage/function/ai.md#acp)
- 受管 ACP 的事件订阅、配置更新与交互回复见 [受管 ACP 交互事件](../../docs/usage/development/ai-acp.md#managed-acp-interactions)。

关闭必须使用 `await ai.close()`，这样才能确定释放自定义 `AIStoreProvider.close()`。

## LLM

模型请求格式由 `llm.protocol` 指定，每个 `llm.models[]` 或单次 `tempModel` 可用 `protocol` 覆盖。取值为 `chat`、`responses`、`anthropic`。环境变量使用 `HAI_AI_LLM_PROTOCOL` 和 `HAI_AI_LLM_MODELS_0_PROTOCOL` 等。凭据由 `apiKey` 或私有环境提供。

显式模型 ID 优先于同名的供应商模型。省略 `model` 时选择聊天场景。临时模型优先使用自身的设置。Anthropic 与 Responses 的流会返回工具调用、结束原因与供应商用量，未收到终态时会抛错。历史保存第 0 个候选及已收到的用量，历史与会话查询都要求非空主体 ID。

- `chat(options)`：非流式 Chat Completion。
- `chatStream(options)`：流式 Chat Completion。
- `ask(query, options?)`：返回纯文本的简易问答。
- `askStream(query, options?)`：流式纯文本问答。
- `generateObject({ schema, messages, model?, systemPrompt?, maxRepairs?, signal? })`：按可转换为 JSON Schema 的 Zod schema 约束模型输出，并等待本地异步校验。JSON 无效或未通过校验时默认修复一次，仍失败时返回 `INVALID_REQUEST`。校验函数抛异常或拒绝时结束请求，返回 `INTERNAL_ERROR`。
- `listModels()`：查询可用模型。
- `getHistory(scope, options?)`：查询会话历史。
- `listSessions(objectId)`：查询主体会话。

```ts
// 使用 fast 和下方翻译消息发起对话；成功首项含助手回复，失败返回模型错误。
const result = await ai.llm.chat({
  model: 'fast',
  messages: [
    { role: 'system', content: '你是一个翻译助手' },
    { role: 'user', content: '你好世界' },
  ],
})
if (result.success) {
  const reply = result.data.choices[0]?.message.content ?? ''
}
```

## Tools

工具通过 `@h-ai/tools` 的 `tools.define/createRegistry` 定义和注册，无需初始化。直接业务调用使用 `registry.execute(name, input, options?)`，返回中立业务结果。

`ai.tools.adapt(registry)` 将同一注册器适配为模型工具定义和调用消息。返回的 `modelTools.getDefinitions()` 用于 LLM 请求，`modelTools.execute(toolCall, options?)` / `executeAll(toolCalls, options?)` 负责 JSON 编解码；业务校验、授权、超时和取消均经过原注册器。适配器不维护第二份工具集合。

工具注册、自定义扩展、错误与多节点责任见 [Tools 手册](../../docs/usage/function/tools.md)。

## MCP

独立服务器：`ai.createMcpServer({ name, version })`，配合 `ai.StreamableHTTPServerTransport`、`ai.SSEServerTransport` 或 `ai.StdioServerTransport`。

`ai.mcp` 方法：`registerTool`、`callTool`、`registerResource`、`readResource`、`registerPrompt`、`getPrompt`。

工具 JSON Schema 在注册时编译，调用前强制校验；资源要求 text/blob 恰好一项；提示词复用 SDK 完整消息类型并校验输出。`ai.mcp` 与独立服务器的注册和 transport 不自动互通。

## Embedding

Embedding OpenAI 客户端按 `apiKey + baseURL + timeout` 缓存；同一 key 指向不同网关时不会复用错误客户端。

- `embed(request)`：支持单条/批量输入。
- `embedText(text)`：返回单条向量。
- `embedBatch(texts)`：返回向量数组。

## Memory

- `extract(messages, options?)`：从对话提取记忆并存储；`options.signal` 可取消事实抽取及 native 对账调用。
- `add(entry)`：手动添加记忆。
- `get(memoryId, accessScope?)` / `update(memoryId, updates, accessScope?)`：读取/更新。
- `recall(query, options?)`：检索相关记忆。
- `injectMemories(messages, options?)`：注入 system 记忆上下文。用 `position: "before-last"` 将记忆放在最后一条用户消息之前，包括只有一条用户消息的对话。
- `remove(memoryId, accessScope?)` / `clear(options?)`：删除。
- `list(options?)` / `listPage(options?)`：列表/分页。

推荐所有记忆操作带 `objectId`，避免不同用户或 Agent 混写。按 ID 读写单条记忆（get/update/remove）处理不可信 memoryId 时，必须传 `accessScope: { objectId, scope? }`；归属不匹配统一返回 `MEMORY_NOT_FOUND`（避免通过错误差异枚举/越权访问其他主体的记忆）。

Memory 后端通过 `memory.provider` 选择：

- `native`（默认）：HAI 原生引擎，复用 vecdb/reldb/LLM/Embedding。`extract` 采用 Mem0 式批量合并（ADD/UPDATE/DELETE/NONE + `category`）；`maxEntriesPerObject`（单主体配额）/`maxEntriesGlobal`（全局上限）/`recencyDecay`/`embeddingEnabled`/`writebackRelatedTopK` 作用于此后端；淘汰按 `objectId` 分区。
- **`mem0`（数据格式适配）**：框架负责提取与 Embedding，通过原生 HTTP 读写 Qdrant 的 Mem0 UUID/payload 格式；不运行完整上游引擎、遥测或历史数据库。仅映射带完整连接参数的 Qdrant。生产（`NODE_ENV` 或 `HAI_CORE_ENV=production`）拒绝临时回退；开发或明确 E2E 可显式使用 `memory.allowEphemeralFallback: true`。其它持久化后端选择 `native`。
- `ai.memory.add` 和 `ai.memory.extract` 可省略 `objectId`。显式传入时必须是非空且不全为空白的字符串，否则返回 `INVALID_REQUEST`，不会调用模型或写入数据。
- 两者对外 API（extract/recall/injectMemories/add/update/get/remove/list/listPage/clear）完全一致；`objectId` 隔离不同主体的记忆，`scope`（key-value）用于业务作用域隔离（recall/list/listPage/clear 均严格过滤）。mem0 后端 `extract` 在框架层分类打分后直接写入格式存储（保留 `hai_type`/`hai_importance`），`recall` 支持 `types`/`recencyWeight`，与 native 一致；Mem0 的 `update` 原地修改文本与元数据，保持 `id` 和创建时间。持久化使用 Qdrant。以 `user_id` 判定归属，`data` 保存正文。更新要求非空的 `hai_revision`，并检查写入时版本是否一致。传入 `metadata: {}` 会清空 `hai_metadata`，包括分类。候选扫描有界：`list` / `listPage` / 条件 `clear` 最多支持每主体 1000 条原始候选（含过期条目），多取一条探测完整性；超限返回 `MEMORY_LIST_INCOMPLETE`（906），不会伪造 total 或执行部分条件删除。候选完整时按 UTC 日期剔除过期项，再按类型/scope 过滤和分页；仅 `objectId` 的清理使用后端过滤删除，不受列表上限限制。公共空条件清理被拒绝；跨主体全清仅限受信管理员显式 `admin.clearAll({ confirm: true })`。

Mem0 格式存储与 VecDB 的 Qdrant Provider 均使用原生 HTTP，无需额外 SDK。固定 REST 请求使用 `query`，路径段编码；30 秒超时覆盖完整响应体，响应超过 16 MiB 明确失败。写入和删除等待 `wait=true` 的实际完成回执。列表和条件清理最多核对每主体 1000 条原始候选（包括过期项），超限返回 `MEMORY_LIST_INCOMPLETE`，不执行部分条件删除；仅按主体清理不受此列表上限限制。

`add` / `extract` 的写入回执不含完整业务字段，框架写后读取权威记录再返回；并发提取等待全部在途写入结束。若写入或写后读失败，`error.ext.requiresEffectReconciliation=true`，`memoryIds` 保存已知写入 ID（回执丢失时可能为空）。应按主体核对实际记忆后决定恢复，不能盲目重做 add/extract；框架不自动重放。

## Retrieval / RAG

```ts
// 登记 docs 文档集合及召回阈值；成功后 RAG 查询可选择该来源。
const registered = await ai.retrieval.addSource({
  id: 'docs',
  name: '产品文档',
  collection: 'doc_vectors',
  topK: 5,
  minScore: 0.7,
})
if (!registered.success)
  throw new Error(registered.error.message)

// 只从登记的 docs 来源检索该问题；成功返回最多 5 个匹配结果。
const result = await ai.rag.query('核心架构是什么？', {
  sources: ['docs'],
  topK: 5,
})
if (!result.success)
  throw new Error(result.error.message)
const citations = result.data.citations
```

`retrieve` 会并发检索目标来源并按分数合并排序。没有已登记的匹配来源时返回 `RETRIEVAL_SOURCE_NOT_FOUND`。

对于 Knowledge 管理的集合，通用检索和 RAG 使用当前发布版本，已撤销的集合给出空匹配。普通集合直接查询向量。自定义 `KnowledgeStore` 若保留撤销集合或向量，需用可选的 `searchManagedVectors` 为已撤销的集合返回空数组，仅从未受管的集合返回 `undefined`。

## Knowledge

| 方法                                                 | 说明                                           |
| ---------------------------------------------------- | ---------------------------------------------- |
| `setup(options?)`                                    | 初始化 collection / 表 / 索引                  |
| `ingest(input)`                                      | 文档入库                                       |
| `ingestFile(input)`                                  | 从文件导入（Node.js）                          |
| `ingestBatch(inputs, onProgress?)`                   | 批量导入                                       |
| `retrieve(query, options?)`                          | 实体增强检索                                   |
| `ask(query, options?)`                               | 知识库问答                                     |
| `findByEntity(entityName, options?)`                 | 实体关联文档                                   |
| `listEntities(options?)` / `listDocuments(options?)` | 列表                                           |
| `removeDocument(documentId, options?)`               | 删除文档和关联                                 |
| `repair({ collection?, offset?, limit? })`           | 有界恢复过期暂存与失败清理，删除集合后也可调用 |

入库链路：clean/chunk → embedding/完整实体提取 → 持久暂存清单 → vecdb upsert → 单文档 CAS 发布完整正文、实体和元数据。每次产生唯一 revision/chunk ID，相同文档并发重建只允许一个 writer；失败保留旧版，短文档重建不显示旧尾块。向量检索只保留当前发布版，切换期间重试，持续冲突或候选扩展超限返回错误。

`ingest` 成功返回 `revision`、`cleanupPending`。后者为 true 表示完整新版已经发布但旧向量删除失败，须检查并安排 repair，不能当作全部清理完成。`setup` 自动扫描前 100 份清单；应用定期分页 repair（offset≥0，limit 1–1000，默认100），根据 processed/total 覆盖全部页。存储端时钟的 5 分钟暂存过期后旧 owner 不能发布；废弃写入的永久补偿墓碑用于反复清理迟到外部写入，不能随日志删除。SQL 与 vecdb 无跨库事务，故障/重启后的清理依赖持久记录及重复扫描。

删除先撤销可见性，清理失败返回错误并保留补偿信息。集合删除保留物理向量集合与代际墓碑，重新 setup 不会恢复旧代数据。默认 Store 的正文/实体来自同一已发布快照；自定义 KnowledgeStore 必须实现相同发布、删除和补偿契约。Qdrant 写入/删除等待应用，候选上限使用精确计数；LanceDB 使用持久主键原子 merge。

使用 LanceDB 时，集合维度与 metric 随 Arrow schema 持久化；连接 metric 只影响新集合。重启后复用同一持久目录，embedding 维数改变时重建匹配集合；多个节点各自的本地路径不会自动共享，分布式 Knowledge 推荐服务端向量后端。

Knowledge `retrieve/ask` 与默认 DB Store 的 filter 透传向量 Provider，校验/查询失败必须传播（Knowledge 为 KNOWLEDGE_RETRIEVE_FAILED，ask 为 RAG_FAILED），不能当作空成功结果。LanceDB 仅支持顶层字面量键的 string/有限 number/boolean/null AND 匹配，例如 `{ tenant: 'acme', active: true }`；null 不匹配缺失字段，对象/数组/undefined 返回错误。过滤在向量 topK 前执行；其它后端的 null/复杂值语义须独立核对。LanceDB 原生 JSON 字段保留嵌套 JSON，但旧 Utf8 metadata 集合必须重建后才能写入或过滤。

## Context

本节点后台记忆提取的异常和失败 HaiResult 均由 flush 返回 MEMORY_EXTRACT_FAILED（含数量）；pendingMemoryTasks=0 不保证成功。同轮并发 flush 共享结果，返回即确认本批报告，下一批独立观察，不自动重放副作用。save/reset(waitForMemoryTasks)/consolidate 必须检查并传播该失败，失败时不进行后续状态/记忆写入。

`scope` 必填；共享 scope 用版本化聚合记录保存消息、摘要、owner、轮次和 pending。所有消息、对外 delta 与提交即时持久化。同步 getters 仅返回本管理器最近一次成功读写的独立快照，读取其他节点修改前调用 `await manager.reload()` 或 `restoreManager()`。`save()` 等待本节点记忆提取、刷新快照并同步目录，不能覆盖远端版本。`markTurnSpeaking` 为异步持久化方法。

共享单活动生成租约为存储端时钟30秒，每10秒续租，最终 CAS 同时检查版本、owner 和截止时间。过期生成仅 interrupted，不自动重放 LLM/工具/记忆；manual pending 持久保存，可跨节点/重启按 turnId 提交。相同终态与真实文本重复提交幂等，内容冲突失败。queue 可取消轮询，不保证FIFO。reset 更换共享纪元，删除保留永久墓碑且 scope 不复用。外部 LLM/工具/本地后台记忆不与上下文跨系统原子提交；崩溃后的未知副作用必须由应用核对。

自定义 `AIRelStore` 遵守[Context 持久化约束](../cli/templates/skills/hai-ai/reference.md#context)：最终写入必须同时检查版本、owner 与存储端时钟截止条件；关系存储含 `version` 列。SQLite 仅用于开发/明确测试，生产要求 PostgreSQL/MySQL 与共享向量服务。

`ai.context.createManager(options)` 返回 `HaiResult<ContextManager>`，适合多轮对话；先判断 `success`，再通过 `data` 使用有状态管理器。

常用选项：

- `scope: { objectId, sessionId }`（必填）
- `systemPrompt`
- `compress: { auto, strategy, maxTokens, preserveLastN }`
- `memory: { enable, enableExtract, topK }`
- `rag: { enable, sources, topK, minScore }`
- `tools`

常用方法：`addMessage`、`getMessages`、`getTokenUsage`、`chat`、`chatStream`、`save`、`reset`。

真实对话状态：`turnCommit: 'manual'` 时 `chat` / `chatStream` 不自动写入生成文本，返回 `turnId`，由 `commitTurn` / `interruptTurn` 提交真实内容。`chatStream` 事件序列 `turn_started → delta* → done`，中途 `AbortSignal` 取消为 `turn_started → delta* → cancelled`；若轮次在流完成前已被 `interruptTurn` 打断进入终态，则**不再产出 `done`**（避免误判为正常完成）。

## File / Rerank / Reasoning

- `ai.file.parse({ content, filename, options })`：text/html/pdf/docx/ocr 解析。本地模式可独立于 AI 初始化和模型目录运行。OCR 场景通过模型 ID 选择条目，提示词按请求、`file.systemPrompt`、内置提示的顺序取值。
- `ai.file.parseText(content, filename?)`：直接返回文本。
- `ai.rerank.rerank(request)` / `rerankTexts(query, texts, topN?)`：相关性重排。
- `ai.reasoning.run(query, options?)` / `runStream(query, options?)`：`react`、`cot`、`plan-execute`。

## Audio

IndexTTS 在 Node 使用同版本 Undici fetch/Agent/FormData，模型 timeout 覆盖响应头与正文等待；主动取消为 AUDIO_CANCELLED，超时为 AUDIO_TIMEOUT，成功/失败/取消均关闭连接。完整调用返回 HaiResult，按段流式降级仍在迭代中抛错。

- `transcribe(request)`：完整音频 → `HaiResult<TranscriptionResult>`（`text`，可选 `language` / `durationMs` / `segments[]`，词级时间戳存于 `segments[].words`，毫秒整数）。
- `transcribeStream(request)`：完整音频或 `AudioInputStream` → `AsyncIterable<TranscriptionEvent>`。事件为 `speech_started` / `{ type: 'transcript', text, final, startMs?, endMs?, words? }` / `speech_stopped`（支持服务端 VAD 的平台产出语音起止事件，可据此即时反应）。无原生流式的平台（如 whisper）：完整音频降级为最终结果，持续音频输入 → `AUDIO_UNSUPPORTED_INPUT`。
- `synthesize(request)`：完整文本 → `HaiResult<SynthesisResult>`（`AudioContent` + 可选 `durationMs` / `metadata.durationMatched` / `metadata.speed`）。
- `synthesizeStream(request)`：`SynthesisTextSegment` 或 `AsyncIterable<SynthesisTextSegment>` → `AsyncIterable<SynthesisEvent>`；每段严格产出 `segment_started → audio* → segment_done`，音频事件携带 `segmentId`。`segment_started` 额外携带服务端解析 Provider 后的真实输出参数 `format` / `sampleRate?` / `channels?`。无原生流式的平台（如 indextts）按段完整合成降级，`streamingAudioOutput` 保持 `false`。
- `ai.audio.getCapabilities({ operation, model? })` 返回 `Promise<HaiResult<AudioModelCapabilities>>`。用 `await` 等待从当前合并目录解析模型。查询无需凭据，返回 `transcribe` 或 `synthesize` 对应的能力分支，操作不匹配时返回 `AUDIO_UNSUPPORTED_INPUT`。

平台：`openai` / `mimo` / `qwen` / `doubao`（云）+ `whisper`（ASR）/ `indextts`（TTS，可自托管）。`provider` 表示调用协议而非部署位置，`whisper` / `indextts` 无 canonical 端点，必须显式配置 `baseUrl`（缺失 → `CONFIGURATION_ERROR`），可无凭据。

请求可选字段：识别 `contextHints?`（热词）/ `timestampGranularities?: ('segment'|'word')[]` / `vad?` / `strictCapabilities?`；合成 `instruction?` / `language?` / `speakerReference?` / `styleReference?` / `styleStrength?`（`[0,1]`）/ `speed?`（>1 更快，与 `targetDurationMs` 互斥）/ `targetDurationMs?` + `durationToleranceMs?` / `strictCapabilities?`。`strictCapabilities` 为真时请求的高级能力若模型不支持，在调用 Provider 前返回 `AUDIO_UNSUPPORTED_INPUT`；参数非法（风格强度越界、语速非正、速度与目标时长冲突等）返回 `AUDIO_INVALID_REQUEST`。配置 `audio.models: [{ id, provider, model, operations: string[]（至少一项，不重复）, baseUrl?, ...credentials }]` + `transcribeModel` / `synthesizeModel`；`maxAudioBytes`（默 10 MiB，同时保护说话人/风格参考）/`maxStreamDurationMs`（默 5 分钟，流式连接硬上限）。

错误语义：`AbortSignal` 取消 → `AUDIO_CANCELLED`（超时 → `AUDIO_TIMEOUT`），连接失败或 `end` 前异常断连 → `AUDIO_CONNECTION_FAILED`，厂商错误 → `AUDIO_UPSTREAM_ERROR`。平台不支持的输入方式 → `AUDIO_UNSUPPORTED_INPUT`（不伪装实时）。浏览器客户端严格区分正常结束、取消与异常断连：取消抛 `AUDIO_CANCELLED`、`end` 前断连抛 `AUDIO_CONNECTION_FAILED`、服务端 error 帧保留其领域错误码，`synthesize` 不返回未完成的部分音频。Provider 为内部实现，不从根入口导出。自托管模型服务镜像见 `models/`（优先 ModelScope 下载）。

流式识别的字节额度按全部输入分片累计。流式操作的期限包含等待输入的时间。浏览器客户端传入完整音频时，`transcribeStream` 使用缓冲识别并给出一条最终结果。协议未承载的高级字段会在获取票据前抛出 `AUDIO_UNSUPPORTED_INPUT`，详见 [WebSocket 选项](../../docs/usage/function/ai.md#audio)。

## Image

- `generate({ prompt, model?, size?, referenceImages?, signal? })`：文本提示和可选参考图生成图片，返回 `HaiResult<{ images: GeneratedImage[] }>`。
- `ReferenceImage` 只含 `data: Uint8Array` 与 `mimeType: string`；空字节或非 `image/*` MIME 会在调用厂商前返回 `IMAGE_INVALID_REQUEST`。
- `GeneratedImage` 仅含图片 `Uint8Array`、MIME 类型与可选宽高提示；宽高来自请求/厂商，不做图片解码核验。厂商原始响应、Provider 和临时 URL 不属于公共契约。
- 配置：`image.models: [{ id, provider, model, apiKey?, baseUrl?, workspaceId?, timeout? }]` + `generateModel`。
- `image.maxImageBytes` 默认 20971520（20 MiB，范围 1–104857600 字节），限制单张输出或参考图。`image.maxImages` 默认 4（1–16），限制输出或参考图数量。环境入口为 `HAI_AI_IMAGE_MAXIMAGEBYTES` 和 `HAI_AI_IMAGE_MAXIMAGES`。JSON 成功响应预算为最大张数的 Base64 编码长度加 64 KiB，并受 Node 字符串长度上限约束。错误正文最多 64 KiB。实际解压后字节也受限，Base64 解码前校验单张大小，URL 串行下载。
- 模型 timeout 默认120000ms，覆盖 API、每跳重定向、全部下载和响应流读取；signal 可取消整次操作。取消返回 IMAGE_CANCELLED，超时 IMAGE_TIMEOUT；超限 IMAGE_TOO_LARGE，地址拒绝 IMAGE_DOWNLOAD_BLOCKED。
- 临时URL只允许默认443端口、无凭证公网HTTPS；实际socket lookup一次解析并校验所有DNS候选，直接使用该批地址，阻止私网/回环/链路本地/映射/转换/保留IPv4/IPv6。最多3跳重定向，每跳重新校验，下载不转发认证头或Cookie。baseUrl属可信运维配置，API请求不跟随重定向；没有放开私网下载的开关。
- 输出须为PNG/JPEG/GIF/WebP且MIME匹配魔数，拒绝SVG；魔数不是完整图片解码或像素安全检查。应用处理图片时仍须使用合适的解码/存储策略。网络依据：[Undici Fetch](https://github.com/nodejs/undici/blob/main/docs/docs/api/Fetch.md)、[Node net](https://nodejs.org/api/net.html)、[IANA IPv4](https://www.iana.org/assignments/iana-ipv4-special-registry)、[IANA IPv6](https://www.iana.org/assignments/iana-ipv6-special-registry)。

| Provider       | 支持模型                   | 官方请求差异                                                                                  | 原始响应          | 框架处理       |
| -------------- | -------------------------- | --------------------------------------------------------------------------------------------- | ----------------- | -------------- |
| `openai`       | GPT Image 1/1.5/2          | 无参考图走 JSON `/images/generations`；有参考图走 multipart `/images/edits`，字段为 `image[]` | `data[].b64_json` | 解码为字节     |
| `google`       | Gemini Image / Nano Banana | `models/:generateContent`；参考图映射为 `inlineData` parts，提示词为 text part                | `inlineData`      | 解码为字节     |
| `qwen`         | Qwen-Image 2.0/3.0         | 百炼 multimodal-generation；参考图映射为 `{ image: data URL }`，末尾追加 text part            | 24 小时临时 URL   | 立即下载       |
| `seedream`     | Seedream 4.x/5.x           | 方舟 `images/generations`；参考图映射为顶层 `image: string[]` Data URL                        | Base64 或 URL     | 解码或立即下载 |
| `pollinations` | `zimage` 等免费额度模型    | 无参考图走二进制 GET；有参考图走 OpenAI-compatible multipart `/v1/images/edits`               | 二进制或 Base64   | 读取或解码     |

官方资料：[OpenAI Image generation](https://developers.openai.com/api/docs/guides/image-generation)、[Google Gemini image generation](https://ai.google.dev/gemini-api/docs/generate-content/image-generation)、[Qwen-Image API](https://help.aliyun.com/en/model-studio/qwen-image-api)、[Qwen-Image 3.0 API](https://help.aliyun.com/en/model-studio/qwen-image-generation-and-editing-api-reference)、[Seedream 图片生成 API](https://www.volcengine.com/docs/82379/1541523)、[Pollinations API](https://gen.pollinations.ai/docs)。

Pollinations 提供免费额度的开发者 API Key，额度与可用模型以其控制台为准；它不是无限量或无认证服务。其社区文生图模型可能只支持纯文本，参考图必须选择支持 edits 的模型（如文档列出的 `nanobanana`、`seedream`、`klein` 等）。OpenAI API 的 Free tier 不支持 GPT Image。各厂商计费、模型名和预览状态会变化，生产配置应锁定已验证的模型 ID。

## A2A

入站日志落库后重验执行代际/期限才启动 executor，出站 agent 日志在已有有界事件队列中等待成功后才发布 journal。日志失败会使 Task failed/interrupted，重复 receipt 不重执；日志与 journal 无跨记录原子性，已有日志不是交付回执，须核对 requiresEffectReconciliation。listMessages 的存储失败返回安全的 A2A_LIST_MESSAGES_FAILED（984）。

- `registerExecutor(executor)`：注册 Agent executor。
- `getAgentCard()`：获取完整 A2A 1.0 Agent Card，含 streaming/MIME/securitySchemes；默认发现路径为 `/.well-known/agent-card.json`。
- `handleRequest(body, context?)`：处理 A2A JSON-RPC 请求。
- `listMessages(filter)`：管理接口，按 callerId/contextId/since/status（消息角色）查询；调用方负责授权。
- `callRemoteAgent(remoteUrl, message, options?)`：调用远端 Agent；只依赖 `ai.init()`，不要求本地 executor。

任务 journal、context 归属与消息存储在 `ai.init()` 中初始化。可信 `context.agentId` 是主体来源，匿名共用一个主体，生产须在传输层认证。Task/事件一次 CAS 持久化；跨节点订阅与真实 owner 取消、input-required 续接无需粘性路由。同 message ID/内容重试复用同一轮结果，旧消息或内容变化拒绝；取消确认前同一 Task 不接受新消息，以隔离迟到取消回调。失租/期限/未完成退出标记 failed/interrupted 与 `metadata.haiExecution.requiresEffectReconciliation=true`，不自动重放未知副作用。内部 RelStore 故障转换固定协议错误，不当作无数据。`a2a.execution` 默认 leaseMs=30000、pollIntervalMs=250、maxExecutionMs=300000；完整限制见[共享状态能力表](../../.agents/instructions/distributed-state.md)。

## 错误码速查

- `hai:ai:000`：`INTERNAL_ERROR`。
- `hai:ai:010-012`：初始化，含 `NOT_INITIALIZED` / `CONFIGURATION_ERROR` / `INIT_IN_PROGRESS`。
- `hai:ai:020-021`：Rerank。
- `hai:ai:030-036`：File，含本地解析繁忙、取消与超时。
- `hai:ai:050-059`：Audio（`AUDIO_INVALID_REQUEST` / `MODEL_NOT_FOUND` / `PROVIDER_NOT_FOUND` / `UNSUPPORTED_INPUT` / `UPSTREAM_ERROR` / `PROTOCOL_ERROR` / `CONNECTION_FAILED` / `TIMEOUT` / `INPUT_TOO_LARGE` / `CANCELLED`）。
- `hai:ai:060-068`：Image（`IMAGE_INVALID_REQUEST` / `MODEL_NOT_FOUND` / `PROVIDER_NOT_FOUND` / `UPSTREAM_ERROR` / `PROTOCOL_ERROR` / `CANCELLED` / `DOWNLOAD_BLOCKED` / `TOO_LARGE` / `TIMEOUT`）。
- `hai:ai:070-084`：ACP。
- `hai:ai:090-094`：资源清单。
- `hai:ai:100-107`：LLM / 历史记录。
- `hai:ai:200-206`：MCP，含工具授权拒绝和取消。
- `hai:ai:300-302`：Embedding。
- `hai:ai:400-401`：AI 工具协议与结果编码。注册与授权错误由 `@h-ai/tools` 返回。
- `hai:ai:500-502`：Reasoning。
- `hai:ai:600-601`：Retrieval。
- `hai:ai:700-701`：RAG。
- `hai:ai:800-805`：Knowledge。
- `hai:ai:900-906`：Memory。
- `hai:ai:910-911`：Persona。
- `hai:ai:950-971`：Context / Store / Session。
- `hai:ai:980-984`：A2A。

## 浏览器端

浏览器通过 `@h-ai/api-client` 的类型化契约访问 AI HTTP 接口。默认聊天补全返回完整响应，A2A 与应用自定义流使用应用契约。`@h-ai/ai/client` 提供 `ai.createAudioClient`、`ai.createAudioRecorder` 和 `ai.blobToWav`。包的浏览器根入口也提供这三个方法，以及共享配置解析和音频序列化工具。Node 服务和供应商实现由服务端入口提供。

```ts
// 将上游 messages 交给会话补全接口，成功返回生成的补全。
const response = await apiClient.ai.chats.createCompletion({ messages })
// 按 user-001 的对象范围检索“偏好”，成功返回最多 5 条记忆。
const memories = await apiClient.ai.memories.recall({ query: '偏好', objectId: 'user-001', topK: 5 })
```

Knowledge 分块直接遵循 datapipe 的单位与硬上限：word 为词，其他为 Unicode code point，保留清洗后文本的分隔符；AI 默认 chunkOptions 仍为 markdown/maxSize=1500/overlap=200，覆盖较小 maxSize 时须同时保证继承的 overlap 小于它。分块配置/表达式失败返回 KNOWLEDGE_INGEST_FAILED，embedding 与版本发布均不会执行，不退回整篇文本绕过预算。

JSDoc 公开示例使用真实包入口，内部工厂示例标记“模块内部上下文”；框架仓库执行 `pnpm check:jsdoc --package ai` 校验结构体、公开函数和示例类型。调用示例须保留 HaiResult 成功检查、受信主体范围、共享 CAS 版本与存储端期限，不将后台 flush 失败或未知外部效果当作成功重试。

SSE：Node 的 ai.stream 解码器支持跨片 LF/CRLF/CR、多行 data，只去冒号后一个空格；无 data 块不派发，空或缺省事件名按 message，id/retry 继承最近有效值，reset 清空连接状态，EOF 不补空行。encodeSSE 允许合法 data 换行并规范化，id/event 换行、id 的 NUL、非负安全整数以外的 retry 显式抛 TypeError/RangeError。真实 Anthropic/MiMo 使用同一内部 UTF-8 reader，退出/取消/协议结束/错误均取消正文并释放 reader；无自动重连/副作用重放。Anthropic 总 timeout 覆盖正文，MiMo 保留每请求独立 timeout。

Qdrant 格式后端要求 1.19 或更新版本，并拒绝 HTTP 重定向。更新使用服务端 `update_only` 与主体/版本条件，同一次原子写入拒绝已删除或已被其它写入更新的条目；迟到更新不会复活删除记录。写后版本核对失败仍需按已有回执核对实际效果。
