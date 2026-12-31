# @h-ai/ai Configuration

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.en.md)

[Quick start](../function/ai.en.md#quick-start) · [API reference](../function/ai.en.md#api-reference) · [Data structures](../data/ai.en.md) · [Settings and owners](#configuration-fields)

Use `ai.prepareSchema()` to provision PostgreSQL or SQLite tables. `ai.init(config, { schemaMode: 'validate' })` checks the schema without DDL. Managed ACP uses UTC strings for approval and elicitation deadlines (`deadline`), receipt times (`acceptedAt`), and grant expiration times (`expiresAt`). [Provision and validate relational tables separately](../function/ai.en.md#schema-setup)

## Configuration entry

Put `_ai.yml` in the server’s `config/` directory. Load it through `core.init({ configDir: "./config", configSchemas: { ai: AIConfigSchema } })`, check startup, then pass `core.config.get("ai")` to `ai.init`. An app that builds its configuration in code can pass the same object directly to `ai.init(config)`.

The configuration sources in descending priority are the process environment, `.env.<mode>.local`, `.env.local`, `.env.<mode>`, `.env` and YAML. Use `${MODEL_API_KEY}` in YAML to reference a private environment variable, or override `llm.apiKey` through `HAI_AI_LLM_APIKEY`. Array paths use zero-based indexes, for example `HAI_AI_LLM_MODELS_0_BASEURL`. In the same layer the parent JSON object is applied before narrower overrides. Replacing a whole group can replace its lower-priority fields. [Core configuration](core.en.md) · [Environment precedence](runtime.en.md#sources)

Reload the configuration and initialize AI successfully for startup changes to take effect. If preflight rejects the configuration, the active AI instance remains available. The default database store is selected when RelDB and VecDB are ready, or the app can supply a store. Deployments that require shared state need a shared store. Runner supplies the execution environment for ACP and container tools. Serv or Kit configures HTTP paths. [Setup and startup order](../function/ai.en.md#lifecycle)

<a id="configuration-fields"></a>

## Configuration reference

A type marked `?` can be omitted. Values after `=` are runtime defaults. The app chooses the example model, collection, environment and catalog IDs. Each top-level group can be omitted. To use a capability, satisfy its dependencies and its required fields below.

<a id="resource-catalogs"></a>

### Configuration and database catalogs

`llm.models`, `audio.models`, `image.models`, `mcp.servers`, `retrieval.sources`, `acp.agents` and `acp.workspaces` merge startup and database entries by ID. Startup entries take precedence and are read-only. Database changes appear on the next catalog read. Use the session controls to change an active ACP session. Catalog changes are checked when creating, restoring or rebinding a session. Restrict model definitions and credentials to trusted administrators. [Use the resource catalogs](../function/ai.en.md#resource-registry)

<a id="llm"></a>

### Models, protocols and routing

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `llm.model` | string = `"gpt-4o-mini"` | Default provider model name sent in a request. |
| `llm.protocol` | `chat` / `responses` / `anthropic` = `chat` | Selects Chat Completions, OpenAI Responses or Anthropic Messages. |
| `llm.apiKey`<br>`llm.baseUrl` | ?secret, ?URL | Global credential and endpoint, resolved by protocol below. |
| `llm.maxTokens`<br>`llm.temperature`<br>`llm.timeout` | number > 0 = `4096` token<br>number 0–2 = `0.7`<br>number > 0 = `60000` ms | Default output budget, sampling temperature and per-request timeout. |
| `llm.tempModelCacheTtl` | number > 0 = `600000` ms | Lifetime of a cached temporary model client. |
| `llm.models` | ?object[] | Registers profiles by app-defined ID. |
| `llm.models[].id`<br>`llm.models[].model` | string, string | Reference ID in the app and actual provider model name. |
| `llm.models[].protocol`<br>`llm.models[].apiKey`<br>`llm.models[].baseUrl` | ?`chat` / `responses` / `anthropic`<br>?secret<br>?URL | Overrides protocol, credential and endpoint for a model. |
| `llm.models[].maxTokens`<br>`llm.models[].temperature`<br>`llm.models[].timeout` | ?number > 0 (token)<br>?number 0–2 or `null`<br>?number > 0 (ms) | Unset fields inherit global settings. Set `temperature: null` to omit the parameter for a model that does not support it. |
| `llm.models[].capabilities` | ?object | Declares confirmed capabilities. Omitted fields are unknown. |
| `llm.models[].capabilities.contextWindow`<br>`llm.models[].capabilities.maxOutputTokens` | ?positive int (token) | Total context and output capacity. If both are set, output capacity is at most the context window. The request budget still comes from settings such as `maxTokens`. |
| `llm.models[].capabilities.inputModalities`<br>`llm.models[].capabilities.outputModalities` | ?array of `text` / `image` / `audio` / `video` (≥1) | Input and output modalities available to callers and ACP adapters. |
| `llm.models[].capabilities.toolCalling`<br>`llm.models[].capabilities.reasoning` | ?boolean<br>?object | Declares function-tool and reasoning capabilities. |
| `llm.models[].capabilities.reasoning.supported`<br>`llm.models[].capabilities.reasoning.efforts` | boolean<br>?nonempty string[] (≥1) | A reasoning declaration requires supported. List known effort levels only if supported is true. |
| `llm.scenarios.default`<br>`llm.scenarios.chat`<br>`llm.scenarios.reasoning`<br>`llm.scenarios.plan`<br>`llm.scenarios.execute`<br>`llm.scenarios.extraction` | ?string | Model ID or provider model for the scenario fallback, chat, reasoning, planning, execution and extraction respectively. |
| `llm.scenarios.summary`<br>`llm.scenarios.embedding`<br>`llm.scenarios.rerank`<br>`llm.scenarios.ocr`<br>`llm.scenarios.fast` | ?string | Model choice for summaries, embeddings, reranking, OCR and the fast path. |

#### Credential and endpoint precedence

AI uses a temporary model or an explicit request choice first, then the scenario, `llm.scenarios.default` and `llm.model`. An explicit value matches a catalog ID before a registered provider model name. A scenario value matches an ID first, then passes through as the provider model name. Entry protocols override the global protocol. A temporary model’s protocol takes precedence for its request, and omitted credentials and endpoints inherit according to its protocol.

If a catalog read required for model selection fails, AI stops before contacting the provider. Both streaming and non-streaming calls use the selected model’s budget and sampling temperature, with explicit request options taking precedence. When the request omits a budget, native OpenAI Chat Completions uses `max_completion_tokens`, compatible Chat Completions endpoints use `max_tokens`, and Responses uses `max_output_tokens`. A chat request can use `temperature: null` to omit the temperature parameter.

| Protocol and setting | First available value wins |
| --- | --- |
| `chat` / `responses` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `OPENAI_API_KEY` |
| `chat` / `responses` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` → `HAI_AI_LLM_BASEURL` → `OPENAI_BASE_URL` → `https://api.openai.com/v1` |
| `anthropic` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `ANTHROPIC_API_KEY` |
| `anthropic` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` / `HAI_AI_LLM_BASEURL` (`llm.protocol: anthropic`) → `ANTHROPIC_BASE_URL` → `https://api.anthropic.com` |

Give each entry its own credential when mixing providers. OpenAI-compatible base URLs typically end in `/v1`. The Anthropic adapter appends `/v1/messages` to the root URL and rejects redirects. Configure the root URL of the final service. Blank and `null` keys are treated as unset.

#### Example · Route support questions and analysis to different models

Merge this block into `config/_ai.yml`. Replace the gateway and the two provider model names, and inject `MODEL_API_KEY`. After initialization, send a test question through chat and an analysis request through reasoning. Verify choices `fast` and `deep` respectively. [Chat and structured output](../function/ai.en.md#chat) · [Multi-step reasoning](../function/ai.en.md#reasoning)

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

<a id="knowledge-ingestion"></a>

### Embeddings, knowledge ingestion and retrieval sources

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `embedding.dimensions` | ?positive int | Asks the embedding model for this output dimension if supported. |
| `embedding.batchSize` | positive int = `100` | Number of texts per embedding request. |
| `knowledge.collection`<br>`knowledge.dimension` | string = `"hai_ai_knowledge"`<br>positive int = `1536` | Collection name and dimension. Existing collections and the embeddings must match. |
| `knowledge.enableEntityExtraction`<br>`knowledge.entityBoostWeight` | boolean = `true`<br>number 0–1 = `0.15` | Enables entity extraction and sets the score boost for entity matches. |
| `knowledge.entityTypes`<br>`knowledge.systemPrompt` | ?string[]<br>?string | Overrides built-in entity types and the extraction prompt. |
| `knowledge.cleanOptions.removeHtml`<br>`knowledge.cleanOptions.removeUrls`<br>`knowledge.cleanOptions.removeEmails` | boolean = `true` / `false` / `false` | Removes tags, URLs and email addresses respectively. |
| `knowledge.cleanOptions.normalizeWhitespace`<br>`knowledge.cleanOptions.trim` | boolean = `false` | Collapses whitespace and trims the beginning and end. Keep defaults to preserve Markdown indentation. |
| `knowledge.cleanOptions.customReplacements` | ?object[] | Trusted text replacement rules. |
| `knowledge.cleanOptions.customReplacements[].pattern`<br>`knowledge.cleanOptions.customReplacements[].replacement` | string, string | Each rule requires a regex pattern and replacement text. |
| `knowledge.chunkOptions` | object = `{ mode: markdown, maxSize: 1500, overlap: 200 }` | This whole-object default is used when the object is omitted. A supplied object uses the field defaults below. |
| `knowledge.chunkOptions.mode` | `sentence` / `paragraph` / `markdown` / `page` / `word` / `character` / `custom` | Required when supplying the object. Selects the chunk boundary. |
| `knowledge.chunkOptions.maxSize`<br>`knowledge.chunkOptions.overlap` | positive int = `1500`<br>nonnegative int = `0` | Total chunk size including separators and overlap, and the overlap size. `word` counts non-whitespace terms. Other modes count Unicode code points. Overlap must be smaller than the limit. |
| `knowledge.chunkOptions.separator` | ?string | Separator regex for `custom` mode. |
| `knowledge.chunkOptions.markdownMinLevel`<br>`knowledge.chunkOptions.markdownKeepTitle` | int 1–6 = `2`<br>boolean = `true` | Deepest heading level used as a boundary and whether to retain headings. |
| `retrieval.sources` | ?object[] | Sources registered by the app at startup. |
| `retrieval.sources[].id`<br>`retrieval.sources[].collection` | string, string | Search source ID and corresponding VecDB collection name. |
| `retrieval.sources[].name`<br>`retrieval.sources[].url` | ?string | Source display name and URL or path used in citations. |
| `retrieval.sources[].topK`<br>`retrieval.sources[].minScore` | ?positive int<br>?number 0–1 | Limit and minimum similarity per source. The retrieval default is 5 hits. |
| `retrieval.sources[].filter` | ?record&lt;string, unknown> | Filters vector metadata. The app authorizes access to each source. |

`knowledge.cleanOptions` runs before chunking. Replacement and separator regexes come from trusted deployment settings. Reingest documents after changing chunking rules and verify the new chunks and citations. Direct Datapipe calls enable whitespace normalization and trimming by default. [Text processing options](../function/datapipe.en.md#call-options)

#### Example · Ingest and retrieve the shipping policy

Add this block to `config/_ai.yml` with real credentials and an embedding model that returns 1536 dimensions. This example skips entity extraction, removes HTML tags and email addresses, then splits Markdown with overlap. After setup, ingest a shipping policy and search with `shipping-docs`. Inspect the document and URL in its citations. [Publish and search knowledge](../function/ai.en.md#knowledge)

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

<a id="向量存储"></a>

### Memory, context budgets and OCR

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `memory.provider` | `native` / `mem0` = `native` | Built-in storage or the Mem0 format integration. Persistent Mem0 requires Qdrant 1.19 or later. |
| `memory.vectorNamespace` | string = `"default"` | Native collection namespace. Uses 1–20 ASCII characters, starts with a lowercase letter, ends in a lowercase letter or digit, and may contain digits, underscores and hyphens. |
| `memory.allowEphemeralFallback` | boolean = `false` | For Mem0 with an unsupported persistent backend, permits ephemeral storage only in local development or the designated E2E environment. |
| `memory.maxEntriesPerObject`<br>`memory.maxEntriesGlobal` | positive int = `1000` / `100000` | Native memory ceilings per subject and across all subjects. Lower-priority records are evicted when a limit is exceeded. |
| `memory.systemPrompt`<br>`summary.systemPrompt`<br>`file.systemPrompt` | ?string | Overrides built-in prompts for memory extraction, summaries and OCR. An OCR call can supply its own prompt first. Local parsing processes the file directly. |
| `memory.recencyDecay`<br>`memory.embeddingEnabled` | number 0–1 = `0.95`<br>boolean = `true` | Recency decay for recall and the vector-search switch. Native memory uses keyword matching when vectors are disabled. |
| `memory.defaultTopK`<br>`memory.candidateMultiplier`<br>`memory.writebackRelatedTopK` | positive int = `10` / `5` / `20` | Recall size, vector-prefetch multiplier times topK, and the related-record count for native writeback. |
| `token.tokenRatio` | number > 0 = `0.25` | Approximate tokens per character. |
| `compress.defaultStrategy` | `summary` / `sliding-window` / `hybrid` = `hybrid` | Selects summary, sliding-window or hybrid compression. |
| `compress.defaultMaxTokens`<br>`compress.preserveLastN` | nonnegative int = `0` / `4` | Default token budget and number of recent messages kept. A zero budget selects adaptive budgeting. |

#### Example · Keep customer preferences across conversations

Add the following to `config/_ai.yml` after preparing the app’s relational database and vector backend. Write a test preference for a verified customer ID. Restart, recall it with the same ID and verify that a different ID cannot read it. [Read and write scoped memory](../function/ai.en.md#memory)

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

<a id="shared-qdrant"></a>

#### Apps sharing Qdrant

Put this configuration in `config/_vecdb.yml` with the deployment endpoint and key. With native memory, give distinct apps separate relational databases and choose a recognizable `memory.vectorNamespace` for each. Nodes of one app share their database, vector backend and namespace. The database holds a random ownership ID. The first vector write creates the bound collection. Changing the namespace of a bound database causes AI initialization to fail. [Vector backend configuration](vecdb.en.md)

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.internal.example
apiKey: ${VECTOR_API_KEY}
metric: cosine
```

When restoring a failed deployment, recover collection ownership from the database backup and restore its vector snapshot. Restore the matching vector snapshot to a different vector backend for a separate test deployment. Qdrant should show distinct physical collections for different apps. Use dedicated vector backends for separate Mem0 apps. [Memory tables and vectors](../data/ai.en.md#memory-storage)

<a id="media"></a>

<a id="音频与图片"></a>

### Audio and image models

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `audio.models`<br>`image.models` | ?object[] | Registers audio and image model entries. |
| `audio.models[].id`<br>`audio.models[].model`<br>`image.models[].id`<br>`image.models[].model` | string | Each entry requires an app ID and actual provider model name. |
| `audio.models[].provider` | `openai` / `mimo` / `qwen` / `doubao` / `whisper` / `indextts` | Audio provider protocol. |
| `audio.models[].operations` | array of `transcribe` / `synthesize` (≥1) | Allowed transcription and synthesis operations. Unsupported operations fail before sending a request. |
| `audio.models[].apiKey`<br>`audio.models[].baseUrl` | ?secret<br>?string | Model credential and endpoint. Self-hosted Whisper and IndexTTS require an endpoint. |
| `audio.models[].appKey`<br>`audio.models[].accessKey`<br>`audio.models[].resourceId` | ?secret<br>?secret<br>?string | Doubao legacy ASR credentials and resource ID. Fallbacks are `VOLC_APP_KEY`, `VOLC_ACCESS_KEY` and the platform resource for the operation. |
| `audio.models[].workspaceId`<br>`image.models[].workspaceId` | ?string | DashScope workspace ID. |
| `audio.models[].timeout` | number > 0 = `60000` ms | Model request timeout. |
| `audio.inheritLlmApiKey` | boolean = `false` | Permits inheritance from the global LLM key when the entry has no key. Otherwise uses provider environment fallbacks. |
| `audio.transcribeModel`<br>`audio.synthesizeModel` | ?string | Default catalog IDs for transcription and synthesis. With no default, specify the model per request. |
| `audio.maxAudioBytes`<br>`audio.maxStreamDurationMs` | positive int = `10485760` bytes / `300000` ms | Byte cap for complete input, cumulative transcription-stream input and each reference clip. The streaming deadline includes time waiting for input. |
| `image.models[].provider` | `openai` / `google` / `qwen` / `seedream` / `pollinations` | Image provider protocol. |
| `image.models[].apiKey`<br>`image.models[].baseUrl` | ?secret<br>?URL | Falls back to the provider key in the environment and default endpoint. |
| `image.models[].timeout` | int 1–2147483647 = `120000` ms | Shared deadline for generation and downloads. |
| `image.generateModel` | ?string | Default catalog ID for generation. A request must choose a model if omitted. |
| `image.maxImageBytes`<br>`image.maxImages` | int 1–104857600 = `20971520` bytes<br>int 1–16 = `4` | Bounds bytes per image and images per request for output and reference images. The successful JSON read budget combines per-image Base64 size and count plus 64 KiB, capped by Node’s string limit. |

Audio uses the catalog key first, then the global LLM key if inheritance is enabled, then the provider environment. Images use the catalog key and then the provider environment. Self-hosted audio can run without a key. Cloud calls require the provider’s credentials. Capability lookup reads the catalog and known protocol support.

| Operation and provider | Environment fallback order |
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

#### Example · Add voice input and an illustration to a ticket

Put this in `config/_ai.yml` and inject `AUDIO_API_KEY` and `IMAGE_API_KEY` on the server. Check transcription with a short recording, synthesis with a short sentence and image generation with one output. For continuous browser audio, configure Serv’s WebSocket path and ticket handling. The model service manages its weights and endpoint if self-hosted. [Audio APIs](../function/ai.en.md#audio) · [Image APIs](../function/ai.en.md#images) · [Serv configuration](serv.en.md) · [Deploy self-hosted models](../../../packages/ai/models/README.md)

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

### MCP servers and container tools

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `mcp.server`<br>`mcp.servers` | ?object<br>?object[] | Local server advertisement and external service catalog. |
| `mcp.server.name`<br>`mcp.server.version` | string<br>string = `"1.0.0"` | Name and version advertised by a configured local MCP server. |
| `mcp.server.capabilities.tools`<br>`mcp.server.capabilities.resources`<br>`mcp.server.capabilities.prompts` | boolean = `true` | When the capabilities object is supplied, declares tools, resources and prompts respectively. The host still authorizes requests. |
| `mcp.servers[].id`<br>`mcp.servers[].name` | nonempty string | Catalog ID and MCP service name. A job ID uses 1–100 letters, digits, underscores, dots or hyphens. |
| `mcp.servers[].transport` | `stdio` / `http` / `sse` / `job` | Local process, Streamable HTTP, SSE or container job. |
| `mcp.servers[].command`<br>`mcp.servers[].args` | nonempty string<br>string[] = `[]` | stdio requires an executable and passes an argument array. Job transport disallows them. |
| `mcp.servers[].url` | URL (HTTP(S)) | Required for http or sse. Job transport disallows a URL. |
| `mcp.servers[].environmentRefs`<br>`mcp.servers[].headerEnv` | record&lt;string, string> = `{}` | Maps stdio variable names or remote header names to host variable names. Job environments are configured in Runner. |
| `mcp.servers[].environmentId` | string (1–128) | Required for jobs. References a fixed Runner environment ID made of letters, digits, underscores, dots or hyphens. |
| `mcp.servers[].allowedTools`<br>`mcp.servers[].timeoutMs` | ?string[] (1–256, each 1–128)<br>int 1–300000 = `30000` ms | Tool allowlist and total authorization, connection and call deadline. Jobs require the list and managed HTTP refuses calls without it. |
| `mcp.servers[].pool.maxRunning`<br>`mcp.servers[].pool.minReady`<br>`mcp.servers[].pool.maxTotal` | int 1–1000 = `4`<br>?int 0–1000<br>?int 1–1000 | Job pool run limit, clean-instance target and total limit across the cluster. A supplied pool requires maxRunning. If minReady is set, maxTotal must cover both running and ready limits. |

#### Example · Call a trusted manual search tool

Put this in `config/_ai.yml`. Replace the endpoint and set `HAI_MANUAL_MCP_AUTHORIZATION` to the complete header value expected upstream. Managed remote calls use `transport: http` with a Streamable HTTP server. Once started, invoke `search_manual` on `manual` as an authorized subject. Verify the search output and that the service rejects disallowed names. [Publish and call MCP tools](../function/ai.en.md#mcp)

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

<a id="warm-pools-for-mcp-container-jobs"></a>

#### Example · Prewarm document extraction containers

Put this entry in `config/_ai.yml`. Register `documents-job` in Runner with a pinned image digest, offline networking, a separate tool quota and the corresponding capability. Supported operations are `documents.extract`, `office.convert`, `office.recalculate` and `ocr.recognize`. The host rechecks the file permission when a job is claimed and associates artifacts with the authorized `fileId`. Deployment entries can prewarm the pool. Runtime registrations can set the running limit. Run an extraction and check the artifact reference and Runner execution status. [Runner configuration](runner.en.md) · [Container jobs and warm pools](../function/runner.en.md#containers)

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

API and execution nodes share service environments, policy and capacity. In a rolling deployment, update workers before changing the warm target. Queued jobs continue when only `minReady` changes.

<a id="a2a"></a>

### A2A advertisement and execution limits

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `a2a.agentCard.name`<br>`a2a.agentCard.url` | string | Required when enabling A2A. Set the public JSON-RPC address used by remote clients. |
| `a2a.agentCard.description`<br>`a2a.agentCard.version`<br>`a2a.agentCard.skills` | ?string<br>?string<br>?object[] | Advertised description, release version and skills. |
| `a2a.agentCard.skills[].id`<br>`a2a.agentCard.skills[].name` | string | Each skill requires an ID and a display name. |
| `a2a.agentCard.skills[].description`<br>`a2a.agentCard.skills[].tags` | ?string<br>?string[] | Capability description and tags. |
| `a2a.execution.leaseMs`<br>`a2a.execution.pollIntervalMs`<br>`a2a.execution.maxExecutionMs` | int 1000–86400000 = `30000` ms<br>int 10–5000 = `250` ms<br>int 1000–86400000 = `300000` ms | Execution lease, shared-event poll interval and absolute deadline. A timeout records an interruption. |
| `a2a.security.apiKey.in`<br>`a2a.security.apiKey.name` | `header` / `query` = `header`<br>string = `"x-api-key"` | Location and name when the API key scheme is enabled. The host integrates IAM for verification. |

#### Example · Publish an orders assistant to a partner

Put this in `config/_ai.yml` and replace the URL with the deployed JSON-RPC address. Mount the orders executor and host authentication in Serv or Kit. Issue a test IAM key, call the read-only skill using the configured header, and confirm it sees only the partner’s authorized orders. The Agent Card advertises the skill and address. Task queries show lease and deadline interruptions. [Publish and call the orders assistant](../function/ai.en.md#a2a-http-example)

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

### ACP agents and workspaces

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `acp.agents`<br>`acp.workspaces` | object[] = `[]` | Agent and workspace catalogs. |
| `acp.agents[].id`<br>`acp.workspaces[].id`<br>`acp.agents[].name` | ID, ID, nonempty string | Catalog IDs and agent display name. IDs start with an alphanumeric character and allow up to 96 ASCII letters, digits, underscores or hyphens. |
| `acp.agents[].enabled`<br>`acp.agents[].adapter` | boolean = `true`<br>nonempty string = `"generic"` | Disabling rejects creation and recovery. The adapter identifies an installed or injected implementation. |
| `acp.agents[].mode`<br>`acp.agents[].transport` | `embedded` / `builtin-service` / `custom-service`<br>`stdio` / `http` / `ws` | Local and built-in container modes use only stdio, their default. Remote services must declare http or ws. |
| `acp.agents[].url`<br>`acp.agents[].supportedTransports`<br>`acp.agents[].headerEnv` | URL<br>array of `http` / `ws` (≥1)<br>record&lt;string, string> = `{}` | Remote mode only. The URL scheme must match the selected transport, which must be listed. Header mappings store host variable names. |
| `acp.agents[].command`<br>`acp.agents[].args` | ?nonempty string<br>?string[] | Native executable and arguments in local or built-in container mode. Unset values use the adapter’s launch configuration. |
| `acp.agents[].image`<br>`acp.agents[].engine` | nonempty string<br>`auto` / `podman` / `docker` = `auto` | The built-in container mode requires an image. Auto chooses Podman when available. |
| `acp.agents[].modelIds`<br>`acp.agents[].defaultModelId` | nonempty string[] = `[]`<br>?nonempty string | Allowed LLM catalog IDs for local and built-in agents. The default must belong to the list. Remote services configure their own models. |
| `acp.agents[].environmentRefs`<br>`acp.workspaces[].environmentRefs`<br>`acp.workspaces[].gitEnvironmentRefs` | record&lt;string, string> = `{}` | Maps target to host variable names. Workspace values may reach multiple processes, while Git references are only injected into managed remote Git operations. |
| `acp.agents[].environmentIds`<br>`acp.agents[].allowedCapabilities`<br>`acp.agents[].sharedMode` | ID[] (≤64) = `[]`<br>string[] (≤64) = `[]`<br>boolean = `false` | Allowed Runner environments and capability ceiling. The first environment is the default candidate. Verified built-in read-only backends may use shared workers. |
| `acp.workspaces[].storage.type`<br>`acp.workspaces[].storage.path` | `directory` / `volume`<br>nonempty string | Each workspace requires storage. A directory path may be relative or absolute and resolves to a real absolute path at runtime. |
| `acp.workspaces[].storage.name`<br>`acp.workspaces[].storage.image`<br>`acp.workspaces[].storage.engine` | ID<br>nonempty string<br>`auto` / `podman` / `docker` = `auto` | Volume name, image and engine for volume mode. The image and engine must match the agent. |
| `acp.workspaces[].repositories` | object[] = `[]` | Managed Git projects in the workspace. An empty list provides only the files directory. |
| `acp.workspaces[].repositories[].id`<br>`acp.workspaces[].repositories[].url`<br>`acp.workspaces[].repositories[].mainBranch`<br>`acp.workspaces[].repositories[].remote` | ID<br>nonempty string<br>Git ref (1–240)<br>ID = `"origin"` | Project IDs are unique within a workspace. The files and .state directories are reserved. Supply the remote address and main branch for updates and merges. |
| `acp.requestTimeout`<br>`acp.promptTimeout`<br>`acp.cancelTimeout` | positive int = `30000` / `600000` / `5000` ms | Ordinary request timeout, prompt-turn timeout and the wait for a terminal state after cancellation. |
| `acp.maxContentBytes`<br>`acp.maxPendingEvents`<br>`acp.workerIdleTimeoutMs` | positive int = `8388608` bytes / `1024`<br>int 1000–86400000 = `300000` ms | Turn input and cumulative output cap, pending-event limit, and idle shutdown time for a worker with no in-flight work. |

Managed executions reference Runner’s `environments[].id` values through `acp.agents[].environmentIds`. API and execution nodes share the database and configuration. Offline tasks use `networkPolicy: offline`. Configure a controlled internal network in Runner when tasks require a deployed gateway. Service processes resolve remote agent and Git credential references. The host authorizes access to projects and user scopes. [Runner environment configuration](runner.en.md) · [ACP agent compatibility](../development/ai-acp.en.md#agent-compatibility)

<a id="acp-defaults"></a>

### Managed ACP agent defaults

| Full path | Type and default | Purpose and conditions |
| --- | --- | --- |
| `acp.agents[].defaults.model.id`<br>`acp.agents[].defaults.model.reasoningEffort`<br>`acp.agents[].defaults.model.temperature`<br>`acp.agents[].defaults.model.maxOutputTokens` | ?ID<br>?ID<br>?number 0–2<br>?positive int (token) | Default model, reasoning effort, temperature and output budget within adapter and model capabilities. |
| `acp.agents[].defaults.execution.nodeId` | `[A-Za-z0-9_.-]{1,100}` | Optional ID. The schema accepts the default, but it does not pin a worker on its own. Set `execution.nodeId` on the request. The host must grant `acpPolicy.allowNode`. Access is denied by default. [Node policy](../function/ai.en.md#acp-replies) |
| `acp.agents[].defaults.execution.mode`<br>`acp.agents[].defaults.execution.environmentId`<br>`acp.agents[].defaults.execution.resources.cpu`<br>`acp.agents[].defaults.execution.resources.memoryMiB` | ?`auto` / `shared` / `user` / `task`<br>?ID<br>?number (0, 1024]<br>?int ≥16 MiB | Worker placement and environment, with CPU cores and memory within the environment limits. |
| `acp.agents[].defaults.workspaceId`<br>`acp.agents[].defaults.context.fileIds`<br>`acp.agents[].defaults.context.knowledgeBaseIds`<br>`acp.agents[].defaults.context.skillIds` | ?ID<br>?ID[] (≤64) | IDs for the workspace and context inputs. The host policy authorizes their use. |
| `acp.agents[].defaults.context.memory.scope`<br>`acp.agents[].defaults.context.memory.spaceId`<br>`acp.agents[].defaults.context.memory.write` | `none` / `user` / `space`<br>?ID<br>?`none` / `confirm` / `on-success` | A memory declaration requires scope. Only space requires spaceId. The write value selects the writeback policy. |
| `acp.agents[].defaults.tools.allow`<br>`acp.agents[].defaults.capabilities`<br>`acp.agents[].defaults.permissions.ruleIds` | ?ID[] (≤64) | Registered tools, environment capabilities and host authorization rules. |
| `acp.agents[].defaults.permissions.profile`<br>`acp.agents[].defaults.permissions.approval` | ?`read-only` / `workspace` / `full-access`<br>?`on-request` / `never` | Permission profile and interactive approval policy within deployment policy. |
| `acp.agents[].defaults.limits.queueTimeoutMs`<br>`acp.agents[].defaults.limits.runTimeoutMs`<br>`acp.agents[].defaults.limits.approvalTimeoutMs`<br>`acp.agents[].defaults.limits.maxOutputBytes` | ?int 1–86400000 ms<br>?int 1–8388608 bytes | The first three bound the queue, execution and approval waits. The last bounds text output. Runner and host limits also apply. |
| `acp.agents[].defaults.output.format`<br>`acp.agents[].defaults.output.schema` | `text` / `json`<br>?record&lt;string, JSON> | An output declaration requires format. Only JSON output accepts a schema for the final value. |
| `acp.agents[].defaults.native.adapter`<br>`acp.agents[].defaults.native.options` | ID<br>record&lt;string, JSON> | A native declaration needs both fields. The named adapter validates the native options. |
| `acp.agents[].defaults.metadata` | ?record&lt;string, string> (≤16) | Business tags. Keys are 1–48 letters, digits, underscores, dots or hyphens and cannot start with owner, tenant, user, role or scope. Values are at most 128 characters. |

Put these fields under `acp.agents[].defaults`. When omitted, the deployment policy, environment and call options determine the effective values. IDs in this group contain 1–100 letters, digits, underscores, dots or hyphens. [Per-call managed session options](../function/ai.en.md#acp)

<a id="configure-an-acp-agent"></a>

#### Example · Connect a local agent to a project

Put this in `config/_ai.yml` and replace the endpoint, key, model name and project path. This uses an installed Codex adapter and a Responses endpoint. After initialization, check `ai.acp.agents.get("coder")` and `ai.acp.workspaces.get("project")`, then open a session as an authorized subject in that workspace. A remote agent uses `mode: custom-service` with its supported HTTP or WS transport and configures its own models. [Set up workspaces and sessions](../development/ai-acp.en.md)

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
