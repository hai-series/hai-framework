# @h-ai/ai 配置

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.md)

[最小接入](../function/ai.md#quick-start) · [接口参考](../function/ai.md#api-reference) · [数据结构](../data/ai.md) · [配置项与归属](#configuration-fields)

<a id="ai知识会话记忆与向量配置"></a>

PostgreSQL 和 SQLite 可用 `ai.prepareSchema()` 预建关系表。运行账号通过 `ai.init(config, { schemaMode: 'validate' })` 只校验结构。受管 ACP 的审批与表单事件 `deadline`、回执 `acceptedAt` 和授权 `expiresAt` 均为 UTC 字符串。 [分开准备和校验关系表](../function/ai.md#schema-setup)

<a id="configuration-entry"></a>

## 配置入口

在服务端配置目录创建 `config/_ai.yml`。用 `core.init({ configDir: "./config", configSchemas: { ai: AIConfigSchema } })` 加载，检查启动结果，再将 `core.config.get("ai")` 交给 `ai.init`。只在代码里构造配置时，可直接向 `ai.init(config)` 传入同样的对象。

<a id="在不同环境使用不同模型服务"></a>

Core 先读取 YAML，再用环境设置覆盖。来源从高到低为进程环境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML。YAML 中可用 `${MODEL_API_KEY}` 引用私有环境变量，也可用 `HAI_AI_LLM_APIKEY` 覆盖 `llm.apiKey`。数组索引从 0 开始，如 `HAI_AI_LLM_MODELS_0_BASEURL`。同一环境层先应用父对象 JSON，再应用更细的字段。使用该层改写整组对象时，低优先级的同组子项可能随之替换。 [Core 配置](core.md) · [环境覆盖规则](runtime.md#配置从哪里来)

启动配置在重新加载并成功调用 `ai.init` 后生效。配置预检失败时，正在工作的 AI 实例可继续使用。内置 DB Store 在 RelDB 与 VecDB 都就绪后选用，应用也可显式注入 Store。在要求共享状态的部署中，Store 必须提供共享状态。ACP 和工具容器另由 Runner 提供执行环境，HTTP 路径由 Serv 或 Kit 配置。 [接入与启动顺序](../function/ai.md#lifecycle)

<a id="configuration-fields"></a>

## 配置清单

表中的类型含 `?` 表示可省略。标注 `=` 的值是当前实现缺省值，示例中的模型、集合、环境和目录 ID 由应用命名。顶层各组都可省略。配置了某项能力时，还要满足对应的依赖和组内必填条件。

<a id="resource-catalogs"></a>

### 配置与数据库清单

`llm.models`、`audio.models`、`image.models`、`mcp.servers`、`retrieval.sources`、`acp.agents` 和 `acp.workspaces` 按 ID 合并启动配置和运行时数据库登记。配置条目优先且只读，数据库变更在下一次读取目录时生效。修改正在运行的 ACP 会话时使用对应的会话控制，目录调整会在重新绑定、创建或恢复时检查。模型定义及凭据由受信的管理端读取。 [资源登记用法](../function/ai.md#resource-registry)

<a id="llm"></a>

### 模型、协议与场景路由

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `llm.model` | 字符串 = `"gpt-4o-mini"` | 请求发往供应商时使用的默认型号。 |
| `llm.protocol` | `chat` / `responses` / `anthropic` = `chat` | 依次对应 Chat Completions、OpenAI Responses、Anthropic Messages。 |
| `llm.apiKey`<br>`llm.baseUrl` | ?密钥字符串, ?URL | 全局密钥和服务地址，按下节协议规则继承。 |
| `llm.maxTokens`<br>`llm.temperature`<br>`llm.timeout` | 数值 > 0 = `4096` Token<br>数值 0–2 = `0.7`<br>数值 > 0 = `60000` 毫秒 | 默认输出预算、采样温度和单次请求时限。 |
| `llm.tempModelCacheTtl` | 数值 > 0 = `600000` 毫秒 | 临时模型客户端的缓存时长。 |
| `llm.models` | ?对象[] | 按应用 ID 注册模型。显式填写每个 ID。 |
| `llm.models[].id`<br>`llm.models[].model` | 字符串, 字符串 | 应用引用 ID 和实际供应商型号。 |
| `llm.models[].protocol`<br>`llm.models[].apiKey`<br>`llm.models[].baseUrl` | ?`chat` / `responses` / `anthropic`<br>?密钥字符串<br>?URL | 为单个模型覆盖协议、凭据和地址。 |
| `llm.models[].maxTokens`<br>`llm.models[].temperature`<br>`llm.models[].timeout` | ?数值 > 0 (Token)<br>?数值 0–2 或 `null`<br>?数值 > 0 (ms) | 省略时继承全局设置。为不支持温度的模型设置 `temperature: null`，请求会省略该参数。 |
| `llm.models[].capabilities` | ?对象 | 填写已经核实的模型能力，省略字段表示未知。 |
| `llm.models[].capabilities.contextWindow`<br>`llm.models[].capabilities.maxOutputTokens` | ?正整数 (Token) | 总上下文容量与单次输出能力。两者都填时，输出容量不得大于总容量。配置出参预算仍由 `maxTokens` 等调用设置控制。 |
| `llm.models[].capabilities.inputModalities`<br>`llm.models[].capabilities.outputModalities` | ?数组，每项为 `text` / `image` / `audio` / `video` (≥1) | 输入、输出能力供调用方或 ACP 适配器匹配。 |
| `llm.models[].capabilities.toolCalling`<br>`llm.models[].capabilities.reasoning` | ?布尔值<br>?对象 | 声明函数工具与推理能力。 |
| `llm.models[].capabilities.reasoning.supported`<br>`llm.models[].capabilities.reasoning.efforts` | 布尔值<br>?非空 字符串[] (≥1) | 配置 reasoning 时必填 supported。仅在支持推理时列出已知推理档位。 |
| `llm.scenarios.default`<br>`llm.scenarios.chat`<br>`llm.scenarios.reasoning`<br>`llm.scenarios.plan`<br>`llm.scenarios.execute`<br>`llm.scenarios.extraction` | ?字符串 | 分别为场景兜底、普通问答、推理、计划、执行、提取指定模型 ID 或供应商型号。 |
| `llm.scenarios.summary`<br>`llm.scenarios.embedding`<br>`llm.scenarios.rerank`<br>`llm.scenarios.ocr`<br>`llm.scenarios.fast` | ?字符串 | 分别用于摘要、嵌入、重排、OCR 和快速场景。 |

#### 凭据和地址按哪个顺序生效

运行时先取请求的临时模型或显式选择，再取场景、`llm.scenarios.default`、`llm.model`。显式选择先匹配条目 ID，再匹配已登记的供应商型号。场景值先按 ID 匹配，未命中时按供应商型号发送。条目的 `protocol` 优先于全局，临时模型的协议优先于该请求的普通选择。临时模型的凭据和地址缺省时按相应协议继承全局。

若选模所需的目录读取失败，调用在发送请求前结束。流式和非流式调用都使用选中模型的输出预算与采样温度，显式请求参数优先。未在请求中指定预算时，OpenAI 原生 Chat Completions 使用 `max_completion_tokens`，兼容 Chat Completions 端点使用 `max_tokens`，Responses 使用 `max_output_tokens`。聊天请求可用 `temperature: null` 省略温度参数。

| 协议与参数 | 从左到右取值 |
| --- | --- |
| `chat` / `responses` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `OPENAI_API_KEY` |
| `chat` / `responses` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` → `HAI_AI_LLM_BASEURL` → `OPENAI_BASE_URL` → `https://api.openai.com/v1` |
| `anthropic` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `ANTHROPIC_API_KEY` |
| `anthropic` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` / `HAI_AI_LLM_BASEURL` (`llm.protocol: anthropic`) → `ANTHROPIC_BASE_URL` → `https://api.anthropic.com` |

混合多个供应商时，为各模型项配置自己的凭据。OpenAI 兼容地址通常以 `/v1` 结尾。Anthropic 适配器会在根地址后追加 `/v1/messages` 并拒绝重定向，请配置最终服务的根地址。密钥字段的空白和 `null` 按未提供处理。

#### 示例 · 客服问答与分析分别选模型

将下例合并进 `config/_ai.yml`。把地址和两个供应商型号换成真实值，并注入 `MODEL_API_KEY`。初始化后用普通对话发送一条无敏感信息的咨询，另用推理入口处理分析请求，核对二者分别使用目录中的 `fast` 和 `deep`。 [对话与结构化输出](../function/ai.md#chat) · [多步推理](../function/ai.md#reasoning)

```yaml schema=@h-ai/ai:AIConfigSchema
llm:
  apiKey: ${MODEL_API_KEY}
  baseUrl: https://models.example.invalid/v1
  model: example-small
  protocol: chat
  timeout: 60000
  maxTokens: 4096
  temperature: 0.7
  models:
    - { id: fast, model: example-small }
    - { id: deep, model: example-reasoning, timeout: 120000 }
  scenarios: { chat: fast, reasoning: deep, summary: fast }
```

<a id="knowledge"></a>

### 嵌入、知识导入与检索源

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `embedding.dimensions` | ?正整数 | 模型支持时指定返回维度。 |
| `embedding.batchSize` | 正整数 = `100` | 单次嵌入请求可包含的文本数量。 |
| `knowledge.collection`<br>`knowledge.dimension` | 字符串 = `"hai_ai_knowledge"`<br>正整数 = `1536` | 知识集合名与向量维度。已有集合和嵌入输出必须同维度。 |
| `knowledge.enableEntityExtraction`<br>`knowledge.entityBoostWeight` | 布尔值 = `true`<br>数值 0–1 = `0.15` | 是否提取实体以及实体匹配的分数增益。 |
| `knowledge.entityTypes`<br>`knowledge.systemPrompt` | ?字符串[]<br>?字符串 | 覆盖内置实体类型与提取提示词。 |
| `knowledge.cleanOptions.removeHtml`<br>`knowledge.cleanOptions.removeUrls`<br>`knowledge.cleanOptions.removeEmails` | 布尔值 = `true` / `false` / `false` | 分别去掉标签、URL、邮箱。 |
| `knowledge.cleanOptions.normalizeWhitespace`<br>`knowledge.cleanOptions.trim` | 布尔值 = `false` | 合并连续空白、删除正文首尾空白。保留 Markdown 缩进时使用默认值。 |
| `knowledge.cleanOptions.customReplacements` | ?对象[] | 配置可信的替换规则。 |
| `knowledge.cleanOptions.customReplacements[].pattern`<br>`knowledge.cleanOptions.customReplacements[].replacement` | 字符串, 字符串 | 规则内必填，分别是正则模式和替换文本。 |
| `knowledge.chunkOptions` | 对象 = `{ mode: markdown, maxSize: 1500, overlap: 200 }` | 整个对象缺省时使用这一组配置。传入对象后按以下子项取值。 |
| `knowledge.chunkOptions.mode` | `sentence` / `paragraph` / `markdown` / `page` / `word` / `character` / `custom` | 传入对象时必填，选择分块边界。 |
| `knowledge.chunkOptions.maxSize`<br>`knowledge.chunkOptions.overlap` | 正整数 = `1500`<br>非负整数 = `0` | 包含重叠和分隔符的块上限与重叠量。`word` 按非空白词数，其余按 Unicode 码点。重叠必须小于上限。 |
| `knowledge.chunkOptions.separator` | ?字符串 | `custom` 模式的分隔正则。 |
| `knowledge.chunkOptions.markdownMinLevel`<br>`knowledge.chunkOptions.markdownKeepTitle` | 整数 1–6 = `2`<br>布尔值 = `true` | 最大参与分块的标题深度及是否保留标题。 |
| `retrieval.sources` | ?对象[] | 应用启动时注册的检索源。 |
| `retrieval.sources[].id`<br>`retrieval.sources[].collection` | 字符串, 字符串 | 检索时使用的来源 ID 和实际 VecDB 集合名。 |
| `retrieval.sources[].name`<br>`retrieval.sources[].url` | ?字符串 | 引用中可用的来源名称和 URL 或路径。 |
| `retrieval.sources[].topK`<br>`retrieval.sources[].minScore` | ?正整数<br>?数值 0–1 | 每源返回条数上限和最低相似度。条数不填时检索实现取 5。 |
| `retrieval.sources[].filter` | ?record&lt;字符串, unknown> | 向量元数据过滤，应用另行核对来源权限。 |

`knowledge.cleanOptions` 在分块前生效。自定义替换和分隔符由可信部署配置提供。改变已导入集合的分块策略后重新导入文档，核对新版分块和引用。在独立 Datapipe 调用里，清洗的空白规范化和修剪默认开启。 [文本处理参数](../function/datapipe.md#call-options)

<a id="知识分块与embedding"></a>

#### 示例 · 导入与检索配送政策

在 `config/_ai.yml` 加入以下设置，换成可输出 1536 维向量的模型和实际密钥。示例关掉实体提取，导入前去除 HTML 标签和邮箱，按 Markdown 分块并保留相邻上下文。创建集合后导入一篇配送政策，从 `shipping-docs` 检索，核对分块所属文档和引用链接。 [发布与查找知识](../function/ai.md#knowledge)

```yaml schema=@h-ai/ai:AIConfigSchema
llm:
  apiKey: ${MODEL_API_KEY}
  models:
    - { id: embeddings, model: example-embedding }
  scenarios: { embedding: embeddings }
embedding: { dimensions: 1536, batchSize: 20 }
knowledge:
  collection: hai_ai_knowledge
  dimension: 1536
  enableEntityExtraction: false
  cleanOptions: { removeHtml: true, removeEmails: true }
  chunkOptions: { mode: markdown, maxSize: 1500, overlap: 200 }
retrieval:
  sources:
    - { id: shipping-docs, collection: hai_ai_knowledge, topK: 5 }
```

<a id="memory"></a>

### 记忆、上下文预算与 OCR

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `memory.provider` | `native` / `mem0` = `native` | 内置存储或 Mem0 数据格式适配。持久化 Mem0 使用 Qdrant 1.19 或以上。 |
| `memory.vectorNamespace` | 字符串 = `"default"` | 原生集合绑定名。1–20 个 ASCII 字符，以小写字母开头，小写字母或数字结尾，中间可含数字、下划线和连字符。 |
| `memory.allowEphemeralFallback` | 布尔值 = `false` | Mem0 遇到无法映射的持久后端时，仅允许本地开发或规定的 E2E 环境退回临时存储。 |
| `memory.maxEntriesPerObject`<br>`memory.maxEntriesGlobal` | 正整数 = `1000` / `100000` | 原生记忆的主体与全局条数上限，超出时按优先级淘汰。 |
| `memory.systemPrompt`<br>`summary.systemPrompt`<br>`file.systemPrompt` | ?字符串 | 分别覆盖记忆提取、摘要和 OCR 的内置提示词。OCR 调用级提示优先，本地解析直接处理文件。 |
| `memory.recencyDecay`<br>`memory.embeddingEnabled` | 数值 0–1 = `0.95`<br>布尔值 = `true` | 召回时效权重的衰减系数和向量开关。关闭向量后原生记忆用关键词匹配。 |
| `memory.defaultTopK`<br>`memory.candidateMultiplier`<br>`memory.writebackRelatedTopK` | 正整数 = `10` / `5` / `20` | 召回条数，向量预取数量使用 topK × 倍数，写回选取的相关记忆条数仅用于原生后端。 |
| `token.tokenRatio` | 数值 > 0 = `0.25` | 按字符估算 Token 的系数。 |
| `compress.defaultStrategy` | `summary` / `sliding-window` / `hybrid` = `hybrid` | 默认使用摘要、滑动窗口或混合压缩。 |
| `compress.defaultMaxTokens`<br>`compress.preserveLastN` | 非负整数 = `0` / `4` | 默认预算和保留的最近消息数；预算为 0 时自适应。 |

<a id="会话记忆压缩与检索"></a>

#### 示例 · 保存店铺客服的跨会话记忆

向 `config/_ai.yml` 加入下例，先初始化应用独有的关系库及向量后端。以已核验的客户 ID 写一条偏好。重启后以同一 ID 召回，并用另一个 ID 确认读不到该条记录。 [按主体读写记忆](../function/ai.md#memory)

```yaml schema=@h-ai/ai:AIConfigSchema
memory:
  provider: native
  vectorNamespace: orders-prod
  allowEphemeralFallback: false
  maxEntriesPerObject: 1000
  maxEntriesGlobal: 100000
  defaultTopK: 10
token: { tokenRatio: 0.25 }
compress: { defaultStrategy: hybrid, defaultMaxTokens: 0, preserveLastN: 4 }
```

<a id="向量存储"></a>

<a id="shared-qdrant"></a>

<a id="共用-qdrant-的应用"></a>

#### 多个应用共用 Qdrant

将以下示例放入 `config/_vecdb.yml`。地址和密钥按部署填写。在内置记忆下，使用不同关系库隔开应用，且为每个应用设置便于识别的 `memory.vectorNamespace`。同一应用的各节点必须共享关系库、向量后端和命名空间。关系库保存随机归属 ID，首次向量写入时才创建绑定集合。已绑定的同一关系库改用另一名称会使 AI 初始化失败。 [向量后端配置](vecdb.md)

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.internal.example
apiKey: ${VECTOR_API_KEY}
metric: cosine
```

从备份替换原部署时，保留关系库的向量归属和对应向量快照。从备份搭建独立测试应用时，将配套快照还原到独立向量后端。从 Qdrant 控制台可确认两个不同应用的物理集合。多个 Mem0 应用分别使用独立向量后端。 [记忆清单和向量](../data/ai.md#memory-storage)

<a id="media"></a>

<a id="音频与图片"></a>

### 语音与图片模型

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `audio.models`<br>`image.models` | ?对象[] | 登记音频与图像模型。 |
| `audio.models[].id`<br>`audio.models[].model`<br>`image.models[].id`<br>`image.models[].model` | 字符串 | 每个模型必填其应用 ID 和供应商实际型号。 |
| `audio.models[].provider` | `openai` / `mimo` / `qwen` / `doubao` / `whisper` / `indextts` | 语音供应商协议。 |
| `audio.models[].operations` | 数组，每项为 `transcribe` / `synthesize` (≥1) | 模型允许的识别和合成操作，不支持时在发送前返回错误。 |
| `audio.models[].apiKey`<br>`audio.models[].baseUrl` | ?密钥字符串<br>?字符串 | 模型密钥和连接端点。自建 Whisper、IndexTTS 必须填写地址。 |
| `audio.models[].appKey`<br>`audio.models[].accessKey`<br>`audio.models[].resourceId` | ?密钥字符串<br>?密钥字符串<br>?字符串 | 豆包旧版识别的 App/Access Key 组合和资源 ID。缺省时读取 `VOLC_APP_KEY`、`VOLC_ACCESS_KEY`，资源按操作使用平台默认值。 |
| `audio.models[].workspaceId`<br>`image.models[].workspaceId` | ?字符串 | 百炼业务空间 ID。 |
| `audio.models[].timeout` | 数值 > 0 = `60000` 毫秒 | 模型请求时限。 |
| `audio.inheritLlmApiKey` | 布尔值 = `false` | 模型项没有密钥时允许继承全局 LLM 密钥，否则直接按供应商环境回退。 |
| `audio.transcribeModel`<br>`audio.synthesizeModel` | ?字符串 | 识别、合成的默认目录 ID。未设置时请求必须指明模型。 |
| `audio.maxAudioBytes`<br>`audio.maxStreamDurationMs` | 正整数 = `10485760` 字节 / `300000` 毫秒 | 完整音频、所有流式识别输入分片之和、每份参考音频的字节上限。流式期限涵盖等待下一段输入。 |
| `image.models[].provider` | `openai` / `google` / `qwen` / `seedream` / `pollinations` | 图像供应商协议。 |
| `image.models[].apiKey`<br>`image.models[].baseUrl` | ?密钥字符串<br>?URL | 省略时使用供应商环境密钥和默认地址。 |
| `image.models[].timeout` | 整数 1–2147483647 = `120000` 毫秒 | 生成和下载共用的请求期限。 |
| `image.generateModel` | ?字符串 | 默认生成模型的目录 ID。未设置时请求必须指定模型。 |
| `image.maxImageBytes`<br>`image.maxImages` | 整数 1–104857600 = `20971520` 字节<br>整数 1–16 = `4` | 结果和参考图的单张字节上限及单次张数上限。成功响应的 JSON 读取预算按单张 Base64 长度和张数计算，再加 64 KiB，并受 Node 字符串上限约束。 |

音频密钥依次取模型条目、允许继承时的全局 LLM 密钥、供应商环境变量。图片取模型条目，再查供应商环境变量。自托管语音服务允许无钥连接，真实云厂商操作需配置其要求的凭据。查询能力只读当前目录及协议能力。

| 能力与供应商 | 环境变量回退顺序 |
| --- | --- |
| `audio` · `openai` | `HAI_AI_AUDIO_OPENAI_APIKEY` → `OPENAI_API_KEY` |
| `audio` · `mimo` | `HAI_AI_AUDIO_MIMO_APIKEY` → `MIMO_API_KEY` |
| `audio` · `qwen` | `HAI_AI_AUDIO_QWEN_APIKEY` → `DASHSCOPE_API_KEY` |
| `audio` · `doubao` | `HAI_AI_AUDIO_DOUBAO_APIKEY` → `VOLC_API_KEY` |
| `audio` · `whisper` | `HAI_AI_AUDIO_WHISPER_APIKEY` |
| `audio` · `indextts` | `HAI_AI_AUDIO_INDEXTTS_APIKEY` |
| `image` · `openai` | `HAI_AI_IMAGE_OPENAI_APIKEY` → `OPENAI_API_KEY` |
| `image` · `google` | `HAI_AI_IMAGE_GOOGLE_APIKEY` → `GEMINI_API_KEY` |
| `image` · `qwen` | `HAI_AI_IMAGE_QWEN_APIKEY` → `DASHSCOPE_API_KEY` |
| `image` · `seedream` | `HAI_AI_IMAGE_SEEDREAM_APIKEY` → `ARK_API_KEY` → `VOLC_API_KEY` |
| `image` · `pollinations` | `HAI_AI_IMAGE_POLLINATIONS_APIKEY` → `POLLINATIONS_API_KEY` |

#### 示例 · 给工单加语音输入和示意图

将下例放入 `config/_ai.yml`，由服务端注入 `AUDIO_API_KEY` 和 `IMAGE_API_KEY`。用短录音检查识别文本，再检查短句合成和单张图片输出。浏览器持续录音使用 Serv 的 WebSocket，并在宿主配置票据和路径。自托管模型的端点和权重由推理服务管理。 [音频接口](../function/ai.md#audio) · [图像接口](../function/ai.md#images) · [Serv 配置](serv.md) · [部署自托管模型](../../../packages/ai/models/README.md)

```yaml schema=@h-ai/ai:AIConfigSchema
audio:
  inheritLlmApiKey: false
  transcribeModel: speech-in
  synthesizeModel: speech-out
  maxAudioBytes: 10485760
  maxStreamDurationMs: 300000
  models:
    - id: speech-in
      provider: openai
      model: whisper-1
      operations: [transcribe]
      apiKey: ${AUDIO_API_KEY}
      timeout: 60000
    - id: speech-out
      provider: openai
      model: tts-1
      operations: [synthesize]
      apiKey: ${AUDIO_API_KEY}
image:
  maxImageBytes: 2097152
  maxImages: 1
  generateModel: pictures
  models:
    - id: pictures
      provider: openai
      model: gpt-image-1
      apiKey: ${IMAGE_API_KEY}
      timeout: 120000
```

<a id="mcp"></a>

### MCP 服务与工具容器

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `mcp.server`<br>`mcp.servers` | ?对象<br>?对象[] | 本地 MCP 公告和外部服务目录。 |
| `mcp.server.name`<br>`mcp.server.version` | 字符串<br>字符串 = `"1.0.0"` | 启用本地 MCP 服务时的名称和版本。 |
| `mcp.server.capabilities.tools`<br>`mcp.server.capabilities.resources`<br>`mcp.server.capabilities.prompts` | 布尔值 = `true` | 能力对象内开关，分别声明工具、资源与提示词支持。宿主授权仍按请求检查。 |
| `mcp.servers[].id`<br>`mcp.servers[].name` | 非空 字符串 | 目录 ID 和 MCP 服务名。job 的 ID 限 1–100 个字母、数字、下划线、点或连字符。 |
| `mcp.servers[].transport` | `stdio` / `http` / `sse` / `job` | 本机进程、Streamable HTTP、SSE 或容器工具作业。 |
| `mcp.servers[].command`<br>`mcp.servers[].args` | 非空 字符串<br>字符串[] = `[]` | stdio 必须有可执行程序，按参数数组启动。job 不接收这些字段。 |
| `mcp.servers[].url` | URL (HTTP(S)) | http 或 sse 必填。job 不接收地址。 |
| `mcp.servers[].environmentRefs`<br>`mcp.servers[].headerEnv` | record&lt;字符串, 字符串> = `{}` | 将 stdio 环境变量名或远程请求头名映射到宿主变量名。job 在 Runner 中配置环境。 |
| `mcp.servers[].environmentId` | 字符串 (1–128) | job 必填，引用 Runner 固定环境 ID，支持字母、数字、下划线、点与连字符。 |
| `mcp.servers[].allowedTools`<br>`mcp.servers[].timeoutMs` | ?字符串[] (1–256, each 1–128)<br>整数 1–300000 = `30000` 毫秒 | 受管服务允许的工具名和一次授权、连接、调用的总时限。job 必须填写列表，受管 HTTP 未填时拒绝。 |
| `mcp.servers[].pool.maxRunning`<br>`mcp.servers[].pool.minReady`<br>`mcp.servers[].pool.maxTotal` | 整数 1–1000 = `4`<br>?整数 0–1000<br>?整数 1–1000 | job 的集群运行上限、干净实例目标和总上限。填写 pool 时 maxRunning 必填；填写 minReady 时必须给 maxTotal，且其值不小于前两项。 |

<a id="mcp和a2a"></a>

#### 示例 · 调用受信的说明书查询工具

下例放在 `config/_ai.yml`。替换地址，给 `HAI_MANUAL_MCP_AUTHORIZATION` 注入上游要求的完整请求头值。受管远程调用用 `transport: http`，上游使用 Streamable HTTP。服务启动后，以业务主体调用 `manual` 的 `search_manual`，核对收到搜索结果，未授权的工具名会被服务入口拒绝。 [MCP 发布和调用](../function/ai.md#mcp)

```yaml schema=@h-ai/ai:AIConfigSchema
mcp:
  servers:
    - id: manual
      name: Manuals
      transport: http
      url: https://tools.example.com/mcp
      headerEnv: { Authorization: HAI_MANUAL_MCP_AUTHORIZATION }
      allowedTools: [search_manual]
      timeoutMs: 10000
```

#### 示例 · 给文档抽取容器预热

下例也写在 `config/_ai.yml`。在 Runner 登记 `documents-job`，以固定镜像摘要、离线网络、独立工具额度和对应能力运行。可选工具为 `documents.extract`、`office.convert`、`office.recalculate` 和 `ocr.recognize`。宿主在作业领取时复核文件权限，按已授权的 `fileId` 上传产物。部署配置可启动预热，运行时登记可设置运行上限。调用一次抽取，检查产物引用及 Runner 的执行状态。 [Runner 执行配置](runner.md) · [工具容器与预热](../function/runner.md#containers)

```yaml schema=@h-ai/ai:AIConfigSchema
mcp:
  servers:
    - id: extract-document
      name: Document extractor
      transport: job
      environmentId: documents-job
      allowedTools: [documents.extract]
      timeoutMs: 30000
      pool: { minReady: 1, maxRunning: 2, maxTotal: 3 }
```

API 节点与执行节点使用同一套服务环境、策略和容量。滚动部署时先更新执行节点，再改预热目标。仅调整 `minReady` 时，已排队任务可继续。

<a id="a2a"></a>

### A2A 公告与执行期限

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `a2a.agentCard.name`<br>`a2a.agentCard.url` | 字符串 | 启用 A2A 时必填。URL 填远端调用方实际请求的 JSON-RPC 地址。 |
| `a2a.agentCard.description`<br>`a2a.agentCard.version`<br>`a2a.agentCard.skills` | ?字符串<br>?字符串<br>?对象[] | 对外描述、发布版本、技能列表。 |
| `a2a.agentCard.skills[].id`<br>`a2a.agentCard.skills[].name` | 字符串 | 每条技能必须声明 ID 与显示名。 |
| `a2a.agentCard.skills[].description`<br>`a2a.agentCard.skills[].tags` | ?字符串<br>?字符串[] | 能力说明和标签。 |
| `a2a.execution.leaseMs`<br>`a2a.execution.pollIntervalMs`<br>`a2a.execution.maxExecutionMs` | 整数 1000–86400000 = `30000` 毫秒<br>整数 10–5000 = `250` 毫秒<br>整数 1000–86400000 = `300000` 毫秒 | 执行租约、共享事件的轮询间隔、绝对执行期限。超时后记录中断。 |
| `a2a.security.apiKey.in`<br>`a2a.security.apiKey.name` | `header` / `query` = `header`<br>字符串 = `"x-api-key"` | 启用 API Key 方案后的传递位置和名称。由宿主接入 IAM 进行验证。 |

#### 示例 · 把订单助手发布给合作方

将下例写到 `config/_ai.yml`，把 URL 改成实际发布的 JSON-RPC 地址。在 Serv 或 Kit 挂载时同时接入主机认证和订单查询执行器。由 IAM 发放测试 Key，用配置的请求头调一次只读技能，并核对合作方只能读其许可的订单。Agent Card 公开技能与地址，执行租约的超时状态可通过任务查询查看。 [发布与调用订单助手](../function/ai.md#a2a-http-example)

```yaml schema=@h-ai/ai:AIConfigSchema
a2a:
  agentCard:
    name: orders-assistant
    url: https://orders.example.com/partners/orders
    skills: [{ id: query, name: Order lookup }]
  execution: { leaseMs: 30000, pollIntervalMs: 250, maxExecutionMs: 300000 }
  security: { apiKey: { in: header, name: x-api-key } }
```

<a id="acp"></a>

### ACP 智能体与工作区

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `acp.agents`<br>`acp.workspaces` | 对象[] = `[]` | Agent 与工作区目录。 |
| `acp.agents[].id`<br>`acp.workspaces[].id`<br>`acp.agents[].name` | ID, ID, 非空 字符串 | 目录 ID 和 Agent 显示名。ID 为最多 96 个 ASCII 字符，以字母或数字开头，后续可用下划线和连字符。 |
| `acp.agents[].enabled`<br>`acp.agents[].adapter` | 布尔值 = `true`<br>非空 字符串 = `"generic"` | 停用时拒绝新建和恢复。adapter 选已安装或已注入的适配器。 |
| `acp.agents[].mode`<br>`acp.agents[].transport` | `embedded` / `builtin-service` / `custom-service`<br>`stdio` / `http` / `ws` | 本机与内置容器默认且只支持 stdio；远程服务必须明确声明 http 或 ws。 |
| `acp.agents[].url`<br>`acp.agents[].supportedTransports`<br>`acp.agents[].headerEnv` | URL<br>数组，每项为 `http` / `ws` (≥1)<br>record&lt;字符串, 字符串> = `{}` | 只用于远程模式。地址协议必须匹配传输，声明列表必须包含所选传输，请求头映射保存环境变量名。 |
| `acp.agents[].command`<br>`acp.agents[].args` | ?非空 字符串<br>?字符串[] | 本机或内置容器的原生命令与参数，省略时使用适配器启动配置。 |
| `acp.agents[].image`<br>`acp.agents[].engine` | 非空 字符串<br>`auto` / `podman` / `docker` = `auto` | 内置容器必须提供镜像，自动引擎优先使用可用 Podman。 |
| `acp.agents[].modelIds`<br>`acp.agents[].defaultModelId` | 非空 字符串[] = `[]`<br>?非空 字符串 | 本机和内置 Agent 可用的 LLM 目录 ID，默认项必须属于该数组。远程服务自行配置模型。 |
| `acp.agents[].environmentRefs`<br>`acp.workspaces[].environmentRefs`<br>`acp.workspaces[].gitEnvironmentRefs` | record&lt;字符串, 字符串> = `{}` | 目标变量名映射宿主变量名。共享工作区变量影响多个进程，Git 专用变量只在受管远程 Git 操作时注入。 |
| `acp.agents[].environmentIds`<br>`acp.agents[].allowedCapabilities`<br>`acp.agents[].sharedMode` | ID[] (≤64) = `[]`<br>字符串[] (≤64) = `[]`<br>布尔值 = `false` | 允许的 Runner 环境与能力上限，第一项环境为默认候选。经验证的内置只读后端可启用共享 Worker。 |
| `acp.workspaces[].storage.type`<br>`acp.workspaces[].storage.path` | `directory` / `volume`<br>非空 字符串 | 每个工作区必须配置 storage。directory 模式的路径可为相对或绝对，运行时解析为真实绝对路径。 |
| `acp.workspaces[].storage.name`<br>`acp.workspaces[].storage.image`<br>`acp.workspaces[].storage.engine` | ID<br>非空 字符串<br>`auto` / `podman` / `docker` = `auto` | volume 模式的卷名、镜像与引擎，镜像和引擎须匹配 Agent。 |
| `acp.workspaces[].repositories` | 对象[] = `[]` | 工作区内的受管 Git 工程，空数组时只准备文件目录。 |
| `acp.workspaces[].repositories[].id`<br>`acp.workspaces[].repositories[].url`<br>`acp.workspaces[].repositories[].mainBranch`<br>`acp.workspaces[].repositories[].remote` | ID<br>非空 字符串<br>Git ref (1–240)<br>ID = `"origin"` | 项目 ID 在工作区内唯一，保留 files 与 .state 目录。必填远程地址和主分支，更新和合并按配置的分支进行。 |
| `acp.requestTimeout`<br>`acp.promptTimeout`<br>`acp.cancelTimeout` | 正整数 = `30000` / `600000` / `5000` 毫秒 | 普通请求、一次提示轮次、取消后的终态等待期限。 |
| `acp.maxContentBytes`<br>`acp.maxPendingEvents`<br>`acp.workerIdleTimeoutMs` | 正整数 = `8388608` 字节 / `1024`<br>整数 1000–86400000 = `300000` 毫秒 | 单轮输入与累计输出边界、待处理事件数、无在途操作时的 Worker 空闲回收期限。 |

受管执行通过 `acp.agents[].environmentIds` 引用 Runner 的 `environments[].id`。API 服务与执行节点共享数据库与配置。离线任务使用 `networkPolicy: offline`，需要访问已部署网关时按 Runner 设置受控内网。远程 Agent 和仓库认证引用由各自的服务进程读取。项目与用户的访问范围由宿主授权。 [Runner 环境配置](runner.md) · [ACP 的 Agent 兼容性](../development/ai-acp.md#agent-compatibility)

<a id="acp-defaults"></a>

### 受管 ACP 的 Agent 默认值

| 完整路径 | 类型与默认值 | 用途及生效条件 |
| --- | --- | --- |
| `acp.agents[].defaults.model.id`<br>`acp.agents[].defaults.model.reasoningEffort`<br>`acp.agents[].defaults.model.temperature`<br>`acp.agents[].defaults.model.maxOutputTokens` | ?ID<br>?ID<br>?数值 0–2<br>?正整数 (Token) | 默认模型、推理档位、温度和输出上限，受所选适配器和模型能力约束。 |
| `acp.agents[].defaults.execution.nodeId` | `[A-Za-z0-9_.-]{1,100}` | 可选 ID。Schema 接受该字段，当前单独配置它不会固定执行节点。需要指定时，在本次请求传 `execution.nodeId`，由宿主 `acpPolicy.allowNode` 授权，默认拒绝。 [节点授权](../function/ai.md#acp-replies) |
| `acp.agents[].defaults.execution.mode`<br>`acp.agents[].defaults.execution.environmentId`<br>`acp.agents[].defaults.execution.resources.cpu`<br>`acp.agents[].defaults.execution.resources.memoryMiB` | ?`auto` / `shared` / `user` / `task`<br>?ID<br>?数值 (0, 1024]<br>?整数 ≥16 MiB | 为受管 Worker 选择分配方式和环境，可指定环境限额内的 CPU 核数及内存。 |
| `acp.agents[].defaults.workspaceId`<br>`acp.agents[].defaults.context.fileIds`<br>`acp.agents[].defaults.context.knowledgeBaseIds`<br>`acp.agents[].defaults.context.skillIds` | ?ID<br>?ID[] (≤64) | 工作区和上下文材料的业务 ID，按宿主策略检查权限。 |
| `acp.agents[].defaults.context.memory.scope`<br>`acp.agents[].defaults.context.memory.spaceId`<br>`acp.agents[].defaults.context.memory.write` | `none` / `user` / `space`<br>?ID<br>?`none` / `confirm` / `on-success` | 配置 memory 时 scope 必填，只有 space 要求 spaceId。write 决定写入策略。 |
| `acp.agents[].defaults.tools.allow`<br>`acp.agents[].defaults.capabilities`<br>`acp.agents[].defaults.permissions.ruleIds` | ?ID[] (≤64) | 登记的工具、环境能力及宿主授权规则。 |
| `acp.agents[].defaults.permissions.profile`<br>`acp.agents[].defaults.permissions.approval` | ?`read-only` / `workspace` / `full-access`<br>?`on-request` / `never` | 权限预设和交互审批策略，受部署策略约束。 |
| `acp.agents[].defaults.limits.queueTimeoutMs`<br>`acp.agents[].defaults.limits.runTimeoutMs`<br>`acp.agents[].defaults.limits.approvalTimeoutMs`<br>`acp.agents[].defaults.limits.maxOutputBytes` | ?整数 1–86400000 毫秒<br>?整数 1–8388608 字节 | 前三项限制排队、执行、审批等待。最后一项限制文本输出。实际值仍要通过 Runner 和宿主策略检查。 |
| `acp.agents[].defaults.output.format`<br>`acp.agents[].defaults.output.schema` | `text` / `json`<br>?record&lt;字符串, JSON> | 配置 output 时 format 必填，只有 json 允许用 Schema 校验最终结果。 |
| `acp.agents[].defaults.native.adapter`<br>`acp.agents[].defaults.native.options` | ID<br>record&lt;字符串, JSON> | 配置 native 时两项必填，声明适配器并交给该适配器校验原生参数。 |
| `acp.agents[].defaults.metadata` | ?record&lt;字符串, 字符串> (≤16) | 业务标签。键用 1–48 个字母、数字、下划线、点或连字符，避免身份前缀 owner、tenant、user、role、scope，值最长 128 字符。 |

各字段写在 `acp.agents[].defaults` 下，省略时由部署策略、运行环境与调用选项确定。表中这组 ID 允许 1–100 个字母、数字、下划线、点或连字符。逐次调用的覆盖放在功能页。 [受管会话参数](../function/ai.md#acp)

<a id="acp-接入与模型能力"></a>

#### 示例 · 为一个项目连接本机 Agent

将下例放入 `config/_ai.yml`。用已安装的 Codex 适配器和可用的 Responses 端点，替换地址、密钥、模型名和项目路径。初始化后读取 `ai.acp.agents.get("coder")` 和 `ai.acp.workspaces.get("project")` 确认条目，再用可信主体在指定工作区开启会话。远程服务以 `mode: custom-service` 声明支持的 HTTP 或 WS 传输，由该服务配置自己的模型。 [工作区与会话接入](../development/ai-acp.md)

```yaml schema=@h-ai/ai:AIConfigSchema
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
      mode: embedded
      adapter: codex
      modelIds: [coding]
  workspaces:
    - id: project
      storage: { type: directory, path: /srv/projects/demo }
      repositories:
        - id: api
          url: https://git.example.invalid/team/api.git
          mainBranch: trunk
```
