# @h-ai/ai 設定

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.ja.md)

[最小例](../function/ai.ja.md#quick-start) · [API 一覧](../function/ai.ja.md#api-reference) · [データ構造](../data/ai.ja.md) · [設定項目と担当](#configuration-fields)

PostgreSQL と SQLite の表は `ai.prepareSchema()` で準備します。実行時は `ai.init(config, { schemaMode: 'validate' })` で DDL を発行せずに検証します。管理対象 ACP の承認・入力要求イベントの期限 `deadline`、受理時刻 `acceptedAt`、権限の期限 `expiresAt` は UTC 文字列です。 [リレーショナル表の準備と検証を分ける](../function/ai.ja.md#schema-setup)

<a id="configuration-entry"></a>

## 設定の読み込み

サーバーの `config/` ディレクトリに `_ai.yml` を置きます。`core.init({ configDir: "./config", configSchemas: { ai: AIConfigSchema } })` で読み込み、起動結果を確認してから `core.config.get("ai")` を `ai.init` に渡します。コードで構成する場合は同じ構造を `ai.init(config)` に直接渡せます。

設定の優先順位は、プロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML の順です。YAML の `${MODEL_API_KEY}` で非公開の環境変数を参照するか、`HAI_AI_LLM_APIKEY` で `llm.apiKey` を上書きします。配列は 0 始まりです。たとえば `HAI_AI_LLM_MODELS_0_BASEURL` は先頭の設定です。同じ環境層では親オブジェクトの JSON、個別項目の順に適用します。グループ全体の上書きは下位層の個別項目にも影響します。 [Core の設定](core.ja.md) · [環境設定の優先順位](runtime.ja.md#sources)

起動時の設定変更は、設定の再読み込みと AI の初期化が成功した時点で反映されます。初期検証が設定を拒否した場合は動作中の AI を引き続き利用できます。RelDB と VecDB を初期化しておくと既定の DB ストアを選びます。アプリ独自のストアも渡せます。共有状態が必要なデプロイでは共有ストアを使用します。ACP やコンテナーツールの環境は Runner、HTTP のパスは Serv または Kit で設定します。 [接続と初期化の順序](../function/ai.ja.md#lifecycle)

<a id="configuration-fields"></a>

## 設定一覧

型の `?` は省略可能、`=` 以降は実行時の既定値です。例中のモデル、コレクション、環境、カタログの ID はアプリで決めます。トップレベルのグループは省略できます。機能を使う場合は依存先と各グループ内の必須項目を満たしてください。

<a id="resource-catalogs"></a>

### 設定とデータベースのカタログ

`llm.models`、`audio.models`、`image.models`、`mcp.servers`、`retrieval.sources`、`acp.agents`、`acp.workspaces` は起動設定とデータベース登録を ID ごとに統合します。起動設定の項目が優先され、読み取り専用です。データベースの変更は、次のカタログ読み込みで反映されます。実行中の ACP セッションを変える場合はセッションの制御 API を使います。作成・復旧・再設定時にカタログを照合します。モデルの設定や資格情報は信頼済みの管理者に絞って公開します。 [リソースカタログの使い方](../function/ai.ja.md#resource-registry)

<a id="llm"></a>

### モデル・プロトコル・ルーティング

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `llm.model` | 文字列 = `"gpt-4o-mini"` | プロバイダーへ送る既定のモデル名。 |
| `llm.protocol` | `chat` / `responses` / `anthropic` = `chat` | Chat Completions、OpenAI Responses、Anthropic Messages を選びます。 |
| `llm.apiKey`<br>`llm.baseUrl` | ?キー文字列, ?URL | 全体のキーと接続先。後述のプロトコル別の順に解決します。 |
| `llm.maxTokens`<br>`llm.temperature`<br>`llm.timeout` | 数値 > 0 = `4096` token<br>数値 0–2 = `0.7`<br>数値 > 0 = `60000` ms | 既定の出力上限、サンプリング温度、リクエストの期限。 |
| `llm.tempModelCacheTtl` | 数値 > 0 = `600000` ms | 一時モデルクライアントのキャッシュ期間。 |
| `llm.models` | ?オブジェクト[] | アプリが付けた ID でモデルを登録します。 |
| `llm.models[].id`<br>`llm.models[].model` | 文字列, 文字列 | アプリが参照する ID とプロバイダーの実モデル名。 |
| `llm.models[].protocol`<br>`llm.models[].apiKey`<br>`llm.models[].baseUrl` | ?`chat` / `responses` / `anthropic`<br>?キー文字列<br>?URL | モデルごとにプロトコル、キー、接続先を上書きします。 |
| `llm.models[].maxTokens`<br>`llm.models[].temperature`<br>`llm.models[].timeout` | ?数値 > 0 (token)<br>?数値 0–2 または `null`<br>?数値 > 0 (ms) | 省略した項目は全体設定を継承します。温度に対応しないモデルでは `temperature: null` を指定すると、リクエストから温度を省略します。 |
| `llm.models[].capabilities` | ?オブジェクト | 確認済みの能力を宣言します。省略した項目は未確認です。 |
| `llm.models[].capabilities.contextWindow`<br>`llm.models[].capabilities.maxOutputTokens` | ?正の整数 (token) | コンテキスト全体と単回出力の容量。両方を指定する場合、出力容量はコンテキスト容量以下です。計画する出力上限は `maxTokens` などで設定します。 |
| `llm.models[].capabilities.inputModalities`<br>`llm.models[].capabilities.outputModalities` | ?配列の要素は `text` / `image` / `audio` / `video` (≥1) | 呼び出し元や ACP アダプターが照合する入出力モダリティ。 |
| `llm.models[].capabilities.toolCalling`<br>`llm.models[].capabilities.reasoning` | ?真偽値<br>?オブジェクト | 関数ツールと推論の能力を宣言します。 |
| `llm.models[].capabilities.reasoning.supported`<br>`llm.models[].capabilities.reasoning.efforts` | 真偽値<br>?空でない 文字列[] (≥1) | reasoning を設定するときは supported が必須です。推論に対応する場合のみ、確認済みのレベルを指定します。 |
| `llm.scenarios.default`<br>`llm.scenarios.chat`<br>`llm.scenarios.reasoning`<br>`llm.scenarios.plan`<br>`llm.scenarios.execute`<br>`llm.scenarios.extraction` | ?文字列 | シナリオ共通の予備、会話、推論、計画、実行、抽出に使用するモデル ID またはプロバイダーのモデル名。 |
| `llm.scenarios.summary`<br>`llm.scenarios.embedding`<br>`llm.scenarios.rerank`<br>`llm.scenarios.ocr`<br>`llm.scenarios.fast` | ?文字列 | 要約、埋め込み、再順位付け、OCR、高速処理のモデル選択。 |

#### 資格情報と接続先の優先順位

まずリクエストの一時モデルまたは明示指定、次にシナリオ、`llm.scenarios.default`、`llm.model` の順に使います。明示指定は先にカタログ ID、次に登録済みのプロバイダーモデル名と照合します。シナリオの値はまず ID と照合し、見つからなければプロバイダーのモデル名として送ります。項目のプロトコルは全体の設定より優先されます。一時モデルでは指定のプロトコルを優先し、省略したキーや接続先はそのプロトコルに従って継承します。

モデル選択に必要なカタログの読み取りに失敗すると、プロバイダーにリクエストを送信する前に処理を終了します。ストリーミングの有無にかかわらず、選択したモデルの出力上限と温度を使用し、リクエストの明示指定を優先します。上限を省略した場合、OpenAI の Chat Completions には `max_completion_tokens`、互換エンドポイントには `max_tokens`、Responses には `max_output_tokens` を送ります。チャットリクエストで `temperature: null` を指定すると温度を省略します。

| プロトコルと設定 | 左から利用可能な順 |
| --- | --- |
| `chat` / `responses` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `OPENAI_API_KEY` |
| `chat` / `responses` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` → `HAI_AI_LLM_BASEURL` → `OPENAI_BASE_URL` → `https://api.openai.com/v1` |
| `anthropic` · `apiKey` | `llm.models[].apiKey` → `llm.apiKey` → `HAI_AI_LLM_APIKEY` → `ANTHROPIC_API_KEY` |
| `anthropic` · `baseUrl` | `llm.models[].baseUrl` → `llm.baseUrl` / `HAI_AI_LLM_BASEURL` (`llm.protocol: anthropic`) → `ANTHROPIC_BASE_URL` → `https://api.anthropic.com` |

複数のプロバイダーを使う場合は各項目に専用のキーを指定します。OpenAI 互換の基底 URL は通常 `/v1` で終わります。Anthropic アダプターはルート URL に `/v1/messages` を追加し、リダイレクトを拒否します。実際にリクエストを受けるサービスのルート URL を指定してください。空白と `null` のキーは未指定として扱います。

#### 設定例 · サポートへの質問と分析を別のモデルで処理する

以下を `config/_ai.yml` に追加し、接続先と 2 つのモデル名を置き換え、`MODEL_API_KEY` を渡します。初期化後、会話で質問を、推論 API で分析を行い、それぞれ `fast` と `deep` が選ばれることを確認します。 [会話と構造化出力](../function/ai.ja.md#chat) · [複数ステップの推論](../function/ai.ja.md#reasoning)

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

### 埋め込み・ナレッジ取り込み・検索ソース

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `embedding.dimensions` | ?正の整数 | モデルが対応する場合に出力次元を指定します。 |
| `embedding.batchSize` | 正の整数 = `100` | 埋め込みリクエスト一回あたりのテキスト数。 |
| `knowledge.collection`<br>`knowledge.dimension` | 文字列 = `"hai_ai_knowledge"`<br>正の整数 = `1536` | コレクション名と次元。既存のコレクションと埋め込み出力は同じ次元が必要です。 |
| `knowledge.enableEntityExtraction`<br>`knowledge.entityBoostWeight` | 真偽値 = `true`<br>数値 0–1 = `0.15` | エンティティ抽出の有効化と、一致時の加点。 |
| `knowledge.entityTypes`<br>`knowledge.systemPrompt` | ?文字列[]<br>?文字列 | 組み込みのエンティティ種別と抽出プロンプトを上書きします。 |
| `knowledge.cleanOptions.removeHtml`<br>`knowledge.cleanOptions.removeUrls`<br>`knowledge.cleanOptions.removeEmails` | 真偽値 = `true` / `false` / `false` | タグ、URL、メールアドレスをそれぞれ除きます。 |
| `knowledge.cleanOptions.normalizeWhitespace`<br>`knowledge.cleanOptions.trim` | 真偽値 = `false` | 連続する空白をまとめ、前後の空白を除きます。Markdown の字下げは既定値で保持します。 |
| `knowledge.cleanOptions.customReplacements` | ?オブジェクト[] | 信頼できるテキスト置換規則。 |
| `knowledge.cleanOptions.customReplacements[].pattern`<br>`knowledge.cleanOptions.customReplacements[].replacement` | 文字列, 文字列 | 各規則に正規表現と置換文字列が必要です。 |
| `knowledge.chunkOptions` | オブジェクト = `{ mode: markdown, maxSize: 1500, overlap: 200 }` | オブジェクトを省略したときの既定値。指定した場合は以下の項目単位の既定値を使います。 |
| `knowledge.chunkOptions.mode` | `sentence` / `paragraph` / `markdown` / `page` / `word` / `character` / `custom` | オブジェクトを指定するときは必須。分割境界を選びます。 |
| `knowledge.chunkOptions.maxSize`<br>`knowledge.chunkOptions.overlap` | 正の整数 = `1500`<br>非負整数 = `0` | 区切りと重複を含むチャンク上限と重複量。`word` は空白以外の語、他は Unicode コードポイントで数えます。重複量は上限未満です。 |
| `knowledge.chunkOptions.separator` | ?文字列 | `custom` モードの区切り用正規表現。 |
| `knowledge.chunkOptions.markdownMinLevel`<br>`knowledge.chunkOptions.markdownKeepTitle` | 整数 1–6 = `2`<br>真偽値 = `true` | 境界に使う見出しの最大レベルと、見出しを本文に残すかどうか。 |
| `retrieval.sources` | ?オブジェクト[] | 起動時にアプリが登録する検索ソース。 |
| `retrieval.sources[].id`<br>`retrieval.sources[].collection` | 文字列, 文字列 | 検索ソース ID と、対応する VecDB のコレクション名。 |
| `retrieval.sources[].name`<br>`retrieval.sources[].url` | ?文字列 | 出典に使う表示名と URL またはパス。 |
| `retrieval.sources[].topK`<br>`retrieval.sources[].minScore` | ?正の整数<br>?数値 0–1 | ソースごとの件数上限と最低類似度。件数を省略すると検索の既定値は 5 件。 |
| `retrieval.sources[].filter` | ?record&lt;文字列, unknown> | ベクトルのメタデータを絞り込みます。ソースへのアクセス権は別途アプリで確認します。 |

`knowledge.cleanOptions` は分割前に適用します。置換と区切りの正規表現は信頼できるデプロイ設定から渡します。分割規則を変更したら文書を再取り込みし、新しいチャンクと出典を確認します。Datapipe を直接呼ぶ場合、空白の正規化と前後の除去は既定で有効です。 [テキスト処理の設定](../function/datapipe.ja.md#call-options)

#### 設定例 · 配送ポリシーを取り込んで検索する

以下を `config/_ai.yml` に追加し、実際のキーと 1536 次元を返す埋め込みモデルを指定します。この例ではエンティティ抽出を省き、HTML タグとメールアドレスを除いてから Markdown を重複付きで分割します。コレクションを準備し、配送ポリシーを取り込んで `shipping-docs` で検索し、出典の文書とリンクを確認します。 [ナレッジを公開して検索する](../function/ai.ja.md#knowledge)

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

### 記憶・コンテキストの予算・OCR

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `memory.provider` | `native` / `mem0` = `native` | 組み込みストレージまたは Mem0 形式の連携。Mem0 の永続化には Qdrant 1.19 以降が必要です。 |
| `memory.vectorNamespace` | 文字列 = `"default"` | 組み込みコレクションの名前空間。半角 1～20 文字で、先頭は小文字、末尾は小文字または数字。途中には数字、アンダースコア、ハイフンも使えます。 |
| `memory.allowEphemeralFallback` | 真偽値 = `false` | Mem0 が永続バックエンドを利用できない場合、ローカル開発または指定の E2E 環境に限り一時ストレージを許可します。 |
| `memory.maxEntriesPerObject`<br>`memory.maxEntriesGlobal` | 正の整数 = `1000` / `100000` | 組み込み記憶の主体別と全体の上限。超過時は優先度が低い記録から除去します。 |
| `memory.systemPrompt`<br>`summary.systemPrompt`<br>`file.systemPrompt` | ?文字列 | 記憶抽出、要約、OCR の組み込みプロンプトをそれぞれ上書きします。OCR では呼び出し時の指定が優先され、ローカル解析はファイルを直接処理します。 |
| `memory.recencyDecay`<br>`memory.embeddingEnabled` | 数値 0–1 = `0.95`<br>真偽値 = `true` | 検索の鮮度減衰係数とベクトル検索の有効化。無効時は組み込み記憶がキーワード照合を行います。 |
| `memory.defaultTopK`<br>`memory.candidateMultiplier`<br>`memory.writebackRelatedTopK` | 正の整数 = `10` / `5` / `20` | 検索件数、topK に掛けるベクトル先読みの倍率、組み込みの書き戻しに使う関連記憶の件数。 |
| `token.tokenRatio` | 数値 > 0 = `0.25` | 1 文字あたりのトークン概算係数。 |
| `compress.defaultStrategy` | `summary` / `sliding-window` / `hybrid` = `hybrid` | 要約、スライディングウィンドウ、混合圧縮を選びます。 |
| `compress.defaultMaxTokens`<br>`compress.preserveLastN` | 非負整数 = `0` / `4` | 既定のトークン上限と保持する最近のメッセージ数。上限が 0 の場合は自動で決まります。 |

#### 設定例 · 会話をまたいで顧客の好みを保持する

アプリ専用のリレーショナルデータベースとベクトルバックエンドを用意し、以下を `config/_ai.yml` に追加します。検証済みの顧客 ID でテスト用の記憶を書き込みます。再起動後に同じ ID で検索し、別の ID からは取得できないことを確認します。 [スコープ付き記憶の読み書き](../function/ai.ja.md#memory)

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

#### Qdrant を共有するアプリ

以下を `config/_vecdb.yml` に置き、接続先とキーを指定します。組み込み記憶ではアプリごとにリレーショナルデータベースを分け、見分けやすい `memory.vectorNamespace` を選びます。同じアプリの全ノードはデータベース、ベクトルバックエンド、名前空間を共有します。データベースが生成した所有 ID を保持し、最初のベクトル書き込み時にコレクションができます。紐付け済みデータベースの名前空間を変えると AI の初期化が失敗します。 [ベクトルバックエンドの設定](vecdb.ja.md)

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.internal.example
apiKey: ${VECTOR_API_KEY}
metric: cosine
```

障害から復旧する場合は、データベースのバックアップと対応するベクトルのスナップショットから所有関係を復元します。別のテスト環境を立てる場合は、スナップショットを別のベクトルバックエンドに復元します。Qdrant ではアプリごとに異なる実コレクションを確認できます。Mem0 を使う複数のアプリには独立したベクトルバックエンドを用意します。 [記憶のテーブルとベクトル](../data/ai.ja.md#memory-storage)

<a id="media"></a>

<a id="音频与图片"></a>

### 音声モデルと画像モデル

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `audio.models`<br>`image.models` | ?オブジェクト[] | 音声モデルと画像モデルを登録します。 |
| `audio.models[].id`<br>`audio.models[].model`<br>`image.models[].id`<br>`image.models[].model` | 文字列 | 各項目にアプリ ID とプロバイダーの実モデル名が必要です。 |
| `audio.models[].provider` | `openai` / `mimo` / `qwen` / `doubao` / `whisper` / `indextts` | 音声プロバイダーのプロトコル。 |
| `audio.models[].operations` | 配列の要素は `transcribe` / `synthesize` (≥1) | 許可する認識と合成の操作。非対応の操作は送信前に失敗します。 |
| `audio.models[].apiKey`<br>`audio.models[].baseUrl` | ?キー文字列<br>?文字列 | モデルのキーと接続先。自前の Whisper と IndexTTS は接続先の指定が必須です。 |
| `audio.models[].appKey`<br>`audio.models[].accessKey`<br>`audio.models[].resourceId` | ?キー文字列<br>?キー文字列<br>?文字列 | Doubao 旧版認識のアプリキー、アクセスキー、リソース ID。省略時は `VOLC_APP_KEY`、`VOLC_ACCESS_KEY`、操作ごとの既定リソースを使用します。 |
| `audio.models[].workspaceId`<br>`image.models[].workspaceId` | ?文字列 | DashScope のワークスペース ID。 |
| `audio.models[].timeout` | 数値 > 0 = `60000` ms | モデルリクエストの期限。 |
| `audio.inheritLlmApiKey` | 真偽値 = `false` | モデル項目にキーがない場合に全体の LLM キーを継承します。無効時はプロバイダー別環境変数を参照します。 |
| `audio.transcribeModel`<br>`audio.synthesizeModel` | ?文字列 | 認識と合成の既定カタログ ID。既定値がなければリクエストで指定します。 |
| `audio.maxAudioBytes`<br>`audio.maxStreamDurationMs` | 正の整数 = `10485760` バイト / `300000` ms | 全体の音声、認識ストリームの累積入力、参照音声ごとのバイト上限。ストリームの期限には入力待ちも含まれます。 |
| `image.models[].provider` | `openai` / `google` / `qwen` / `seedream` / `pollinations` | 画像プロバイダーのプロトコル。 |
| `image.models[].apiKey`<br>`image.models[].baseUrl` | ?キー文字列<br>?URL | 省略時はプロバイダー別環境キーと既定の接続先を使います。 |
| `image.models[].timeout` | 整数 1–2147483647 = `120000` ms | 生成とダウンロードに共通の期限。 |
| `image.generateModel` | ?文字列 | 画像生成の既定カタログ ID。省略時はリクエストでモデルを指定します。 |
| `image.maxImageBytes`<br>`image.maxImages` | 整数 1–104857600 = `20971520` バイト<br>整数 1–16 = `4` | 生成結果と参照画像の 1 枚あたりのバイト数と 1 回あたりの枚数上限。成功時の JSON 読み取り量は Base64 の 1 枚分と枚数、追加の 64 KiB から計算し、Node の文字列上限で制限します。 |

音声はカタログのキー、有効にした場合は全体の LLM キー、プロバイダーの環境変数の順に使います。画像はカタログのキー、プロバイダーの環境変数の順です。自前の音声サービスはキーなしでも利用できます。クラウドサービスの呼び出しには対応する資格情報が必要です。能力照会はカタログと既知のプロトコル対応を読み取ります。

| 操作とプロバイダー | 環境変数の優先順位 |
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

#### 設定例 · 問い合わせに音声入力と画像を追加する

以下を `config/_ai.yml` に置き、サーバーから `AUDIO_API_KEY` と `IMAGE_API_KEY` を渡します。短い録音の文字起こし、短文の合成、1 枚の画像生成を確認します。ブラウザーから音声を送り続ける場合は Serv の WebSocket のパスとチケットを設定します。自前でデプロイする場合、接続先と重みは推論サービスが管理します。 [音声 API](../function/ai.ja.md#audio) · [画像 API](../function/ai.ja.md#images) · [Serv の設定](serv.ja.md) · [自前のモデルをデプロイする](../../../packages/ai/models/README.md)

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

### MCP サーバーとコンテナーツール

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `mcp.server`<br>`mcp.servers` | ?オブジェクト<br>?オブジェクト[] | ローカル MCP の公開情報と外部サービスのカタログ。 |
| `mcp.server.name`<br>`mcp.server.version` | 文字列<br>文字列 = `"1.0.0"` | ローカル MCP サーバーを設定した場合に公開する名前と版。 |
| `mcp.server.capabilities.tools`<br>`mcp.server.capabilities.resources`<br>`mcp.server.capabilities.prompts` | 真偽値 = `true` | 能力オブジェクト内でツール、リソース、プロンプトの対応をそれぞれ宣言します。ホストはリクエストごとに認可します。 |
| `mcp.servers[].id`<br>`mcp.servers[].name` | 空でない 文字列 | カタログ ID と MCP サービス名。job の ID は英数字、アンダースコア、ピリオド、ハイフンの 1～100 文字です。 |
| `mcp.servers[].transport` | `stdio` / `http` / `sse` / `job` | ローカルプロセス、Streamable HTTP、SSE、コンテナージョブ。 |
| `mcp.servers[].command`<br>`mcp.servers[].args` | 空でない 文字列<br>文字列[] = `[]` | stdio には実行ファイルが必須で、引数は配列で渡します。job では指定できません。 |
| `mcp.servers[].url` | URL (HTTP(S)) | http または sse では必須。job では URL を指定できません。 |
| `mcp.servers[].environmentRefs`<br>`mcp.servers[].headerEnv` | record&lt;文字列, 文字列> = `{}` | stdio の環境変数名または遠隔ヘッダー名と、ホストの環境変数名を対応付けます。job の環境は Runner で設定します。 |
| `mcp.servers[].environmentId` | 文字列 (1–128) | job では必須。英数字、アンダースコア、ピリオド、ハイフンからなる固定 Runner 環境 ID。 |
| `mcp.servers[].allowedTools`<br>`mcp.servers[].timeoutMs` | ?文字列[] (1–256, each 1–128)<br>整数 1–300000 = `30000` ms | ツールの許可リストと認可、接続、呼び出しの総期限。job ではリストが必須で、管理型 HTTP も未設定なら呼び出しを拒否します。 |
| `mcp.servers[].pool.maxRunning`<br>`mcp.servers[].pool.minReady`<br>`mcp.servers[].pool.maxTotal` | 整数 1–1000 = `4`<br>?整数 0–1000<br>?整数 1–1000 | クラスター全体の稼働上限、未使用インスタンスの目標数、総上限。pool を指定したら maxRunning は必須です。minReady を指定する場合、maxTotal は稼働上限と目標数をそれぞれ下回れません。 |

#### 設定例 · 信頼済みのマニュアル検索を呼び出す

以下を `config/_ai.yml` に置き、接続先と上流が求めるヘッダーの値全体を `HAI_MANUAL_MCP_AUTHORIZATION` に設定します。管理型の遠隔呼び出しでは `transport: http` と Streamable HTTP の上流を使います。起動後に許可された主体で `manual` の `search_manual` を呼び、検索結果を受け取り、許可外のツールが拒否されることを確認します。 [MCP の公開と呼び出し](../function/ai.ja.md#mcp)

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

#### 設定例 · 文書抽出コンテナーを事前起動する

以下を `config/_ai.yml` に置きます。Runner に `documents-job` を登録し、固定のイメージダイジェスト、オフラインネットワーク、独立のツール枠、対応する機能を設定します。対応操作は `documents.extract`、`office.convert`、`office.recalculate`、`ocr.recognize` です。ホストはジョブ取得時にファイル権限を再確認し、承認済みの `fileId` に成果物を紐付けます。デプロイ設定で事前起動でき、実行時登録では稼働上限を設定できます。抽出を実行して成果物の参照と Runner の状態を確認します。 [Runner の設定](runner.ja.md) · [コンテナージョブと事前起動](../function/runner.ja.md#containers)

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

API と実行ノードで環境、方針、容量をそろえます。ローリングデプロイでは、ワーカーを先に更新してから事前起動数を変更します。`minReady` だけを変更する場合、待機中のジョブは続行します。

<a id="a2a"></a>

### A2A の公開情報と実行期限

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `a2a.agentCard.name`<br>`a2a.agentCard.url` | 文字列 | A2A を有効にする場合は必須。遠隔クライアントが使う公開 JSON-RPC アドレスを指定します。 |
| `a2a.agentCard.description`<br>`a2a.agentCard.version`<br>`a2a.agentCard.skills` | ?文字列<br>?文字列<br>?オブジェクト[] | 公開する説明、リリース版、スキル一覧。 |
| `a2a.agentCard.skills[].id`<br>`a2a.agentCard.skills[].name` | 文字列 | 各スキルに ID と表示名が必要です。 |
| `a2a.agentCard.skills[].description`<br>`a2a.agentCard.skills[].tags` | ?文字列<br>?文字列[] | 機能の説明とタグ。 |
| `a2a.execution.leaseMs`<br>`a2a.execution.pollIntervalMs`<br>`a2a.execution.maxExecutionMs` | 整数 1000–86400000 = `30000` ms<br>整数 10–5000 = `250` ms<br>整数 1000–86400000 = `300000` ms | 実行リース、共有イベントのポーリング間隔、絶対期限。タイムアウトを中断として記録します。 |
| `a2a.security.apiKey.in`<br>`a2a.security.apiKey.name` | `header` / `query` = `header`<br>文字列 = `"x-api-key"` | API キー方式を有効にした場合の渡し方と名前。ホストが IAM を組み込んで検証します。 |

#### 設定例 · 注文アシスタントを取引先に公開する

以下を `config/_ai.yml` に置き、実際に公開する JSON-RPC の URL を指定します。Serv または Kit で注文用実行器とホスト認証を組み込みます。IAM でテスト用のキーを発行し、指定ヘッダーで読み取り専用スキルを呼び、取引先に許可した注文だけが見えることを確認します。Agent Card はスキルと接続先を公開します。実行リースや絶対期限の中断はタスク照会で確認できます。 [注文アシスタントの公開と呼び出し](../function/ai.ja.md#a2a-http-example)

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

### ACP エージェントと作業領域

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `acp.agents`<br>`acp.workspaces` | オブジェクト[] = `[]` | エージェントと作業領域のカタログ。 |
| `acp.agents[].id`<br>`acp.workspaces[].id`<br>`acp.agents[].name` | ID, ID, 空でない 文字列 | カタログ ID とエージェント表示名。ID は英数字で始まり、英数字、アンダースコア、ハイフンの半角 96 文字までです。 |
| `acp.agents[].enabled`<br>`acp.agents[].adapter` | 真偽値 = `true`<br>空でない 文字列 = `"generic"` | 無効化すると新規作成と復旧を拒否します。adapter は導入済み、または注入された実装を選びます。 |
| `acp.agents[].mode`<br>`acp.agents[].transport` | `embedded` / `builtin-service` / `custom-service`<br>`stdio` / `http` / `ws` | ローカルと組み込みコンテナーでは既定の stdio のみ。遠隔サービスは http または ws を指定します。 |
| `acp.agents[].url`<br>`acp.agents[].supportedTransports`<br>`acp.agents[].headerEnv` | URL<br>配列の要素は `http` / `ws` (≥1)<br>record&lt;文字列, 文字列> = `{}` | 遠隔モード専用。URL の方式と選択したトランスポートを一致させ、対応一覧に含めます。ヘッダーの対応表にはホスト環境変数名を保存します。 |
| `acp.agents[].command`<br>`acp.agents[].args` | ?空でない 文字列<br>?文字列[] | ローカルまたは組み込みコンテナーの実行ファイルと引数。省略時はアダプターの起動設定を使います。 |
| `acp.agents[].image`<br>`acp.agents[].engine` | 空でない 文字列<br>`auto` / `podman` / `docker` = `auto` | 組み込みコンテナーではイメージが必須。auto は利用可能な Podman を優先します。 |
| `acp.agents[].modelIds`<br>`acp.agents[].defaultModelId` | 空でない 文字列[] = `[]`<br>?空でない 文字列 | ローカルまたは組み込みエージェントが選べる LLM カタログ ID。既定 ID は一覧内の値です。遠隔サービスは独自にモデルを設定します。 |
| `acp.agents[].environmentRefs`<br>`acp.workspaces[].environmentRefs`<br>`acp.workspaces[].gitEnvironmentRefs` | record&lt;文字列, 文字列> = `{}` | 対象とホストの環境変数名を対応付けます。作業領域の変数は複数プロセスに渡る場合があります。Git 用の参照は管理型の遠隔 Git 操作にだけ注入します。 |
| `acp.agents[].environmentIds`<br>`acp.agents[].allowedCapabilities`<br>`acp.agents[].sharedMode` | ID[] (≤64) = `[]`<br>文字列[] (≤64) = `[]`<br>真偽値 = `false` | 許可する Runner 環境と機能の上限。先頭の環境を既定の候補にします。検証済みの組み込み読み取り専用バックエンドは共有ワーカーを使えます。 |
| `acp.workspaces[].storage.type`<br>`acp.workspaces[].storage.path` | `directory` / `volume`<br>空でない 文字列 | 各作業領域に storage が必須です。directory のパスは相対・絶対のいずれも指定でき、実行時に実絶対パスへ解決されます。 |
| `acp.workspaces[].storage.name`<br>`acp.workspaces[].storage.image`<br>`acp.workspaces[].storage.engine` | ID<br>空でない 文字列<br>`auto` / `podman` / `docker` = `auto` | volume モードで使うボリューム名、イメージ、エンジン。イメージとエンジンはエージェントに合わせます。 |
| `acp.workspaces[].repositories` | オブジェクト[] = `[]` | 作業領域内の管理型 Git プロジェクト。空の場合はファイルディレクトリだけを準備します。 |
| `acp.workspaces[].repositories[].id`<br>`acp.workspaces[].repositories[].url`<br>`acp.workspaces[].repositories[].mainBranch`<br>`acp.workspaces[].repositories[].remote` | ID<br>空でない 文字列<br>Git ref (1–240)<br>ID = `"origin"` | プロジェクト ID は作業領域内で一意です。files と .state は予約名です。更新とマージに使うリモートアドレスとメインブランチを指定します。 |
| `acp.requestTimeout`<br>`acp.promptTimeout`<br>`acp.cancelTimeout` | 正の整数 = `30000` / `600000` / `5000` ms | 通常リクエスト、プロンプトのターン、キャンセル後に終了状態を待つ期限。 |
| `acp.maxContentBytes`<br>`acp.maxPendingEvents`<br>`acp.workerIdleTimeoutMs` | 正の整数 = `8388608` バイト / `1024`<br>整数 1000–86400000 = `300000` ms | ターン入力と累積出力の上限、待機中イベント数、処理中の仕事がないワーカーの回収までの時間。 |

管理型実行は `acp.agents[].environmentIds` から Runner の `environments[].id` を参照します。API と実行ノードはデータベースと設定を共有します。オフラインタスクには `networkPolicy: offline` を使い、ゲートウェイへの接続が必要な場合は Runner に管理された内部ネットワークを設定します。遠隔エージェントと Git の資格情報はサービスプロセスが環境から読み込みます。プロジェクトと利用者のアクセスはホストが認可します。 [Runner の環境設定](runner.ja.md) · [ACP エージェントの互換性](../development/ai-acp.ja.md#agent-compatibility)

<a id="acp-defaults"></a>

### 管理型 ACP のエージェント既定値

| 完全なパス | 型と既定値 | 用途と適用条件 |
| --- | --- | --- |
| `acp.agents[].defaults.model.id`<br>`acp.agents[].defaults.model.reasoningEffort`<br>`acp.agents[].defaults.model.temperature`<br>`acp.agents[].defaults.model.maxOutputTokens` | ?ID<br>?ID<br>?数値 0–2<br>?正の整数 (token) | 既定のモデル、推論レベル、温度、出力上限。アダプターとモデルの対応範囲内で指定します。 |
| `acp.agents[].defaults.execution.nodeId` | `[A-Za-z0-9_.-]{1,100}` | 任意の ID。スキーマはこの値を受理しますが、既定値だけではノードは固定されません。要求時に `execution.nodeId` を渡し、ホストの `acpPolicy.allowNode` で許可します。既定では拒否されます。 [ノードの認可](../function/ai.ja.md#acp-replies) |
| `acp.agents[].defaults.execution.mode`<br>`acp.agents[].defaults.execution.environmentId`<br>`acp.agents[].defaults.execution.resources.cpu`<br>`acp.agents[].defaults.execution.resources.memoryMiB` | ?`auto` / `shared` / `user` / `task`<br>?ID<br>?数値 (0, 1024]<br>?整数 ≥16 MiB | 管理型ワーカーの割り当て方式と環境、環境上限内の CPU コア数とメモリ。 |
| `acp.agents[].defaults.workspaceId`<br>`acp.agents[].defaults.context.fileIds`<br>`acp.agents[].defaults.context.knowledgeBaseIds`<br>`acp.agents[].defaults.context.skillIds` | ?ID<br>?ID[] (≤64) | 作業領域とコンテキスト資料の業務 ID。利用権限はホストの方針に従います。 |
| `acp.agents[].defaults.context.memory.scope`<br>`acp.agents[].defaults.context.memory.spaceId`<br>`acp.agents[].defaults.context.memory.write` | `none` / `user` / `space`<br>?ID<br>?`none` / `confirm` / `on-success` | memory を指定する場合は scope が必須です。space の場合のみ spaceId が必要です。write は書き戻し方針を選びます。 |
| `acp.agents[].defaults.tools.allow`<br>`acp.agents[].defaults.capabilities`<br>`acp.agents[].defaults.permissions.ruleIds` | ?ID[] (≤64) | 登録済みツール、環境の機能、ホストで照合する認可規則。 |
| `acp.agents[].defaults.permissions.profile`<br>`acp.agents[].defaults.permissions.approval` | ?`read-only` / `workspace` / `full-access`<br>?`on-request` / `never` | 権限プリセットと対話承認の方針。デプロイの方針に従います。 |
| `acp.agents[].defaults.limits.queueTimeoutMs`<br>`acp.agents[].defaults.limits.runTimeoutMs`<br>`acp.agents[].defaults.limits.approvalTimeoutMs`<br>`acp.agents[].defaults.limits.maxOutputBytes` | ?整数 1–86400000 ms<br>?整数 1–8388608 バイト | 先頭の 3 項目は待機、実行、承認の期限。最後はテキスト出力の上限。Runner とホストの制限も適用します。 |
| `acp.agents[].defaults.output.format`<br>`acp.agents[].defaults.output.schema` | `text` / `json`<br>?record&lt;文字列, JSON> | output を指定する場合は format が必須です。最終値のスキーマを指定できるのは json のみです。 |
| `acp.agents[].defaults.native.adapter`<br>`acp.agents[].defaults.native.options` | ID<br>record&lt;文字列, JSON> | native を指定する場合は両方が必須です。指定したアダプターがネイティブ引数を検証します。 |
| `acp.agents[].defaults.metadata` | ?record&lt;文字列, 文字列> (≤16) | 業務タグ。キーは英数字、アンダースコア、ピリオド、ハイフンの 1～48 文字で、owner、tenant、user、role、scope では始められません。値は最大 128 文字です。 |

これらを `acp.agents[].defaults` に設定します。省略した場合はデプロイの方針、実行環境、呼び出し時の指定で実効値が決まります。この表の ID は英数字、アンダースコア、ピリオド、ハイフンの 1～100 文字です。 [管理型セッションの呼び出し引数](../function/ai.ja.md#acp)

#### 設定例 · プロジェクトにローカルエージェントを接続する

以下を `config/_ai.yml` に置き、接続先、キー、モデル名、プロジェクトのパスを置き換えます。この例では導入済みの Codex アダプターと Responses エンドポイントを使用します。初期化後に `ai.acp.agents.get("coder")` と `ai.acp.workspaces.get("project")` で登録を確認し、許可された主体でその作業領域のセッションを開きます。遠隔エージェントは `mode: custom-service` と対応する HTTP または WS を宣言し、遠隔サービス側でモデルを設定します。 [作業領域とセッションの設定](../development/ai-acp.ja.md)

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
