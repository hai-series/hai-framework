# @h-ai/ai API リファレンス

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/ai.ja.md) · [データ構造](../data/ai.ja.md)

[モデルとストリーム](#chat) · [検索](#knowledge) · [記憶](#memory) · [ツールとプロトコル](#mcp) · [管理セッション](#acp) · [切断後の再開](#acp-resume)

サーバーでは `ai.llm` で問い合わせに答え、`ai.context` で前の会話を再開し、`ai.knowledge` と `ai.rag` で公開済みの配送ポリシーを引用します。ブラウザーはアプリの HTTP API を呼び出します。リアルタイムの録音や再生には `@h-ai/ai/client` を利用できます。

DB 版のネイティブ記憶は `latestOnly` で同一主体の古い抽出を制限できます。PostgreSQL はテキストを順位付けし、ネットワーク DB は参照回数を一括更新します。A2A はスナップショットと追加イベントを同時に確定し、旧形式も読み取れます。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js | サーバーの AI シングルトンを実行 | サーバーで会話、ストレージ、ツール、メディア、プロトコルを使う場合 | Node `^22.23.4`、`^24.22.1` または `^26.12.1` を使用 |
| モデルサービス | 会話、埋め込み、画像、音声の推論 | 対応する操作を呼ぶ場合 | モデル名、プロトコル、接続先、キーを登録して AI を初期化 |
| `@h-ai/core` | `config/_ai.yml` と環境の上書きを読み込む | Core 設定を使うアプリ。AI と一緒にインストールされ、直接インポートするアプリも依存関係に追加 | Core を起動して設定を `ai.init` に渡す |
| `@h-ai/reldb`、`@h-ai/vecdb` | 履歴、セッション、カタログ、記憶、ナレッジを保存 | 既定の永続ストアを使う場合。本番は共有状態が必要 | 両方を AI より先に起動し、AI の後に終了。本番は PostgreSQL または MySQL とネットワーク VecDB、もしくは共有ストア |
| `@h-ai/runner` | 管理型 ACP と MCP コンテナージョブの保存と実行 | Runner に依存する管理型操作を使う場合 | Runner を初期化して `ai.init(config, { runner })` に渡し、AI の後に終了 |
| `@h-ai/tools`、`zod` | 業務ツールの定義や構造化出力の検証 | アプリでパッケージを直接使う場合 | アプリの依存関係に加え、認可済みのレジストリまたはスキーマを準備 |
| `@h-ai/serv` または `@h-ai/kit`、`@h-ai/iam` | アプリの HTTP、A2A、リアルタイム音声の入口 | ブラウザーや取引先サービスから呼び出す場合 | ホストが主体と権限を照合。リアルタイム音声は Serv がチケットを発行し WebSocket を提供 |
| `pdfjs-dist`、`mammoth` | PDF、DOCX のローカル解析 | Node で該当形式を解析する場合 | 必要な形式のオプションパッケージをインストール |

<a id="quick-start"></a>

## クイックスタート

サーバーのパッケージに `@h-ai/ai` をインストールします。Chat Completions に対応するテスト用のキーをサーバーの `HAI_AI_LLM_APIKEY` に渡します。コードを `ai-demo.mts` に保存し、`node ai-demo.mts` を実行します。この例では開発用のプロセス内ストアを使用します。別のゲートウェイを使う場合は `llm` 以下に `baseUrl` と実際のモデル名を設定します。 [モデルの設定とルーティング](../configuration/ai.ja.md#llm)

```sh
pnpm add @h-ai/ai
```

```ts
import { ai } from '@h-ai/ai'

// 設定とストアの準備を待って初期化します。失敗した場合はモデルに送信しません。
const initialized = await ai.init({
  llm: {
    model: 'gpt-4o-mini',
    apiKey: process.env.HAI_AI_LLM_APIKEY,
  },
})
if (!initialized.success)
  throw new Error(initialized.error.message)

try {
  // 実際の注文データを含まない試験用の質問を送り、最初の回答を取得します。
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
  // モデル、ツール、ストアのリソースを解放してから、ホストの依存先を閉じます。
  await ai.close()
}
```

端末に配送サポートの回答が表示されます。文言はモデルが生成します。設定やプロバイダーに問題がある場合は実行を終了し、インスタンスを解放します。会話を永続化する場合は共有ストレージを初期化し、ホストが検証した主体とセッションの ID で取得します。 [ストレージに接続](#lifecycle) · [会話を管理](#contexts)

<a id="api-reference"></a>

## API リファレンス

サーバーの例は `await ai.init` の成功後に実行します。簡略表記の戻り値は、直接返すオブジェクトやストリームを除き、成功時の `data` を指します。読み取り前に `success` を確認します。ストリームの反復で起きる例外を捕捉し、中断時は各節の終了状態に従って処理します。主体とスコープは信頼済みのホストが渡します。

| やりたいこと | 参照先 |
| --- | --- |
| 会話、差分表示、業務ツールの接続 | [会話](#chat) · [ストリームと SSE](#streams) · [業務ツール](#model-tools) |
| 会話の再開、好みの記憶、ペルソナの適用 | [セッション](#contexts) · [記憶](#memory) · [ペルソナ](#personas) |
| 資料の解析、ナレッジの公開、出典付き回答 | [ファイル](#files) · [ナレッジ](#knowledge) · [検索](#retrieval) · [出典付き回答](#rag) |
| 録音の文字起こし、音声合成、画像生成 | [音声](#audio) · [ブラウザーの録音](#browser-recording) · [画像](#images) |
| ツールサービス、遠隔エージェント、開発セッションの接続 | [MCP](#mcp) · [A2A](#a2a) · [ACP](#acp) |

<a id="lifecycle"></a>

### モデルと保存先の準備：`ai`

<a id="schema-setup"></a>

#### リレーショナル表の準備と検証を分ける

PostgreSQL と SQLite の表は `ai.prepareSchema()` で準備します。実行時は `ai.init(config, { schemaMode: 'validate' })` で DDL を発行せずに検証します。管理対象 ACP の承認・入力要求イベントの期限 `deadline`、受理時刻 `acceptedAt`、権限の期限 `expiresAt` は UTC 文字列です。

準備用プロセスでは所有者のアカウントで RelDB を初期化し、下の `provision()` を呼びます。表、インデックス、書き込み調整行、管理対象 ACP、ナレッジ目録を繰り返し準備できます。モデルやベクトル接続は不要です。完了後に RelDB を閉じます。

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

サービスでは実行用アカウントで同じスキーマを使い、RelDB、VecDB、必要な Runner を初期化してから `start()` を呼びます。PostgreSQL ではスキーマの `USAGE` と対象表の `SELECT, INSERT, UPDATE, DELETE` を付与します。検証では DDL の実行やメモリへの切り替えはありません。不足する表や調整行、互換性のない列をエラーで確認します。既定の `auto` は開発時に表を作成できます。旧ミリ秒列の自動変換はありません。終了時は AI、Runner、VecDB、RelDB の順に閉じます。

ストレージとホストの依存先を準備してから AI を初期化します。設定と共有ストアの初期検証に通った後で動作中のインスタンスを置き換えます。終了は開始済みの初期化を待機し、並行する終了要求をまとめます。終了中の初期化要求は `INIT_IN_PROGRESS` になります。データベースを使わないローカル開発ではプロセス内のストアを使用します。本番デプロイには共有ストアが必要です。

`ai.tools` と `ai.stream` の純粋な操作は直接使えます。Node のローカルファイル解析も初期化前に使えます。ブラウザーの音声クライアントは `@h-ai/ai/client` からインポートし、会話などの HTTP 操作はアプリの入口を使います。 [ブラウザー用の HTTP 操作](api-client.ja.md#ai-requests)

ブラウザーの `ai.resolveModelEntry`、`ai.resolveAudioModel`、`ai.resolveImageModel` は渡された設定と引数だけを使います。設定が足りない場合に環境変数を参照するのはサーバーだけです。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.init(config?, options?)` | サービスを初期化 | `config?: AIConfigInput, options?: AIInitOptions`。設定項目は [AI の設定](../configuration/ai.ja.md)を参照してください。オプションで `storeProvider`、実行用の `runner`、ACP の認可 `acpPolicy` とアダプター `acpAdapters`、MCP ジョブ向けのファイルアクセス `mcpJobFiles` を渡せます。 | `HaiResult<void>` | `ai.init({ llm: { apiKey: process.env.HAI_AI_LLM_APIKEY } })` |
| `ai.close()` | サービスのリソースを解放 | 引数なし | 解放後に完了する `Promise<void>` | `await ai.close()` |
| `ai.config` | 現在の設定を確認 | 引数なし | 機密項目を伏せた `AIConfig` または `null` | `ai.config` |
| `ai.isInitialized` | 初期化の状態を確認 | 引数なし | `boolean` | `ai.isInitialized` |
| `ai.resolveModelEntry(llmConfig, scenario, explicit?, options?)` | 識別名でモデル情報を解決 | `llmConfig: LLMConfig, scenario: ModelScenario, explicit?: string, options?: ResolveRequiredModelEntryOptions` | `HaiResult<ResolvedModelConfig>` | `ai.resolveModelEntry(llmConfig, 'summary')` |
| `ai.resolveModelApi(llmConfig, explicitModel?, tempApi?)` | 対話モデルのプロトコルを取得 | `llmConfig: LLMConfig, explicitModel?: string, tempApi?: ApiType`。モデル省略時は対話の設定、次に既定の用途設定を使います。 | `ApiType` (`'chat'`, `'responses'`, `'anthropic'`) | `ai.resolveModelApi(llmConfig, 'claude')` |
| `ai.resolveImageModel(imageConfig, explicit?)` | 画像モデルを選択 | `imageConfig: ImageConfig, explicit?: string` | `HaiResult<ResolvedImageModel>` | `ai.resolveImageModel(imageConfig)` |
| `ai.resolveAudioModel(audioConfig, operation, explicit?, llmApiKey?)` | 音声モデルを選択 | `audioConfig: AudioConfig, operation: 'transcribe' \| 'synthesize', explicit?: string, llmApiKey?: string` | `HaiResult<ResolvedAudioModel>` | `ai.resolveAudioModel(audioConfig, 'transcribe')` |
| `ai.ensureAudioCredential(model)` | 音声モデルの資格情報を確認 | `model: ResolvedAudioModel` | `HaiError or null` | `ai.ensureAudioCredential(model)` |

新規リクエストの受付を停止し、A2A、ACP、レジストリ、ストアの順に解放します。途中で失敗すると `ai.close()` は拒否されます。ホスト側の依存先を維持したまま、再度 `close()` を呼ぶか、有効な設定で `init()` を呼ぶと失敗した手順から再開できます。

##### 初期化依存とモデル選択の引数

| メソッドまたはオブジェクト | 項目 | 必須条件、既定値、条件 |
| --- | --- | --- |
| `init`、`AIInitOptions` | `config`、`runner`、`storeProvider` | 設定とオプションは任意。モデルなどの項目は [AI の設定](../configuration/ai.ja.md)を参照。Runner の初期化と終了はホストが担当。明示したストアを優先し、省略時は初期化済み RelDB + VecDB または許可された一時ストアを使う |
| `AIInitOptions` | `acpPolicy`、`acpAdapters`、`mcpJobFiles` | 任意のホストポリシー、アダプター名から実装への対応、MCP ジョブの読み取り・一時公開コールバック。必要な管理機能で渡す。[ACP](#acp) と [MCP](#mcp) を参照 |
| `ai.resolveModelEntry`、`ai.resolveModelApi` | `llmConfig`、`scenario`、`explicit/explicitModel`、`options.missingApiKeyMessage`、`tempApi` | 検証済み LLM 設定を渡す。モデル選択にはシナリオが必須で、明示モデル、シナリオ、既定シナリオ、グローバルの順。認証情報がない場合のメッセージを指定でき、プロトコル照会は `tempApi` で上書きできる |
| `ai.resolveImageModel` | `imageConfig`、`explicit` | 検証済みの画像設定と任意のモデルを渡す。省略時は設定済み生成モデル |
| `ai.resolveAudioModel`、`ai.ensureAudioCredential` | `audioConfig`、`operation`、`explicit`、`llmApiKey`、`model` | 検証済み音声設定と認識・合成の操作を渡す。省略時は操作の既定モデル。LLM 認証情報は継承を有効にした場合のみ使う。別途、解決済みモデルを認証情報の検証に渡すとエラーまたは `null` が返る |

`scenarios: { summary: 'brief' }` の場合、`ai.resolveModelEntry(config, 'summary')` は brief のモデルを選びます。有効な認証情報があれば、モデルのプロトコルと実行設定が返ります。

<a id="detailed-workflow"></a>

<a id="resource-registry"></a>

#### 利用例：版を照合して検索ソースを更新する

テストストアの初期化後、認証済みの管理者から呼び出します。この例ではモデルを呼ばずに `demo-source` の設定を変えます。

```ts
import { ai } from '@h-ai/ai'

export async function updateDemoSource() {
  // 初期化済みのテストストアにソースを登録します。既存または設定由来の ID では失敗します。
  const registered = await ai.retrieval.sources.register({
    id: 'demo-source',
    collection: 'hai_ai_knowledge',
    topK: 3,
  })
  if (!registered.success)
    return registered

  // データベースの項目と版を取得します。
  const current = await ai.retrieval.sources.get(registered.data.value.id)
  if (!current.success)
    return current

  // 定義全体を置き換えます。版が古い場合は他のノードが保存した値を保持します。
  const updated = await ai.retrieval.sources.update({
    ...current.data.value,
    topK: 5,
  }, current.data.version)
  if (!updated.success)
    return updated

  // 新しい版を使ってカタログ項目を削除します。成功時のデータはありません。
  return ai.retrieval.sources.remove(updated.data.value.id, updated.data.version)
}
```

候補上限を 5 件に変えた後にサンプル項目を削除します。設定ファイル所有の ID は読み取り専用です。並行更新で競合した場合は再取得してから置き換えるか判断します。カタログは `value` と `source` を返し、データベースの項目を ID で取得すると `version` も返します。 [カタログの優先順位](../configuration/ai.ja.md#resource-catalogs)

#### 利用例：永続ストアを AI より先に接続し、最後に閉じる

```sh
pnpm add @h-ai/reldb @h-ai/vecdb
```

```ts
import { ai } from '@h-ai/ai'
import { reldb } from '@h-ai/reldb'
import { vecdb } from '@h-ai/vecdb'

const failures: unknown[] = []
try {
  const database = await reldb.init({ type: 'sqlite', database: './ai.db' })
  if (!database.success)
    throw new Error(database.error.message)
  const vectors = await vecdb.init({ type: 'lancedb', path: './ai-vec.db' })
  if (!vectors.success)
    throw new Error(vectors.error.message)
  const initialized = await ai.init({
    llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY },
  })
  if (!initialized.success)
    throw new Error(initialized.error.message)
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
  await ai.close()
  for (const service of [vecdb, reldb]) {
    const closed = await service.close()
    if (!closed.success)
      failures.push(new Error(closed.error.message))
  }
}
if (failures.length)
  throw new AggregateError(failures, 'AI operation or cleanup failed')
```

#### 利用例：ホストの状態ストアを渡す

```ts

import { type AIStoreProvider, ai } from '@h-ai/ai'

export function startWithStore(storeProvider: AIStoreProvider) {
  return ai.init(
    { llm: { model: 'gpt-4o-mini', apiKey: process.env.HAI_AI_LLM_APIKEY } },
    { storeProvider },
  )
}
```

<a id="chat"></a>

### 対話・構造化出力・モデル：`ai.llm`

通常対話は完全な応答、ストリームは断片を返します。モデル管理と履歴は主体・保存先の条件に従います。

モデルの `protocol` が `"responses"` の場合、`chat` と `chatStream` はユーザーメッセージのテキストと画像を指定順に送信します。画像には URL または Base64 の Data URL を使用でき、`detail` の既定値は `auto` です。構造化出力を要求するには `response_format` を指定します。`json_object` または `schema` を指定した `json_schema` が、プロバイダーへのリクエストの `text.format` に変換されます。

`model` が設定済みモデルの ID と一致する場合は、その ID が優先されます。省略時は対話用のモデルとプロトコルを使います。`tempModel` を渡した場合はそのモデルを使い、プロトコルを省略するとグローバル設定が適用されます。

Anthropic と Responses のストリームには、ツール呼び出し、終了理由、プロバイダーから受け取った使用量が含まれます。プロトコルの終端イベントより先に接続が終わると、反復処理中に例外が発生します。履歴の保存が有効な場合、最後まで読み取ったストリームについて、候補 0 と受信した使用量を記録します。履歴とセッションの照会には空白以外の主体 ID が必要です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.llm.chat(request)` | 完全な回答を生成 | `request: ChatCompletionRequest` | `ChatCompletionResponse` の候補、モデル、使用量（任意） | `ai.llm.chat({ messages: [{ role: "user", content: "こんにちは" }] })` |
| `ai.llm.chatStream(request)` | 応答をチャンクごとに取得 | `request: ChatCompletionRequest` | `AsyncIterable<ChatCompletionChunk>`。反復中に例外が発生する場合があります。 | `ai.llm.chatStream({ messages })` |
| `ai.llm.ask(question, options?)` | プレーンテキストで回答 | `question: string, options?: AskOptions` | 回答の文字列 | `ai.llm.ask("共有状態を説明してください")` |
| `ai.llm.askStream(question, options?)` | テキストをストリームで取得 | `question: string, options?: AskOptions` | `AsyncIterable<string>` | `ai.llm.askStream("共有状態を説明してください")` |
| `ai.llm.generateObject(request)` | スキーマで検証した回答を生成 | `request: GenerateObjectRequest<T>` | スキーマから推論された `T` | `ai.llm.generateObject({ schema: AnswerSchema, messages })` |
| `ai.llm.listModels()` | 利用可能なモデルを一覧表示 | 引数なし | モデル ID の配列 | `ai.llm.listModels()` |
| `ai.llm.getHistory(scope, options?)` | 会話履歴を取得 | `scope: InteractionScope, options?: ChatHistoryOptions`。セッション ID を省略すると、主体の履歴をセッション横断で取得します。 | `ChatRecord[]` limit は 0 以上の安全な整数です。0 は空の一覧を返し、省略時は制限しません。 | `ai.llm.getHistory({ objectId: "u1", sessionId: "s1" })` |
| `ai.llm.listSessions(objectId)` | 主体のセッションを一覧表示 | `objectId: string` | `SessionInfo[]` | `ai.llm.listSessions("u1")` |
| `ai.llm.models.list()` | 設定とストアのモデルを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>`。設定を優先し、一覧にはデータベースの版を含みません。 | `ai.llm.models.list()` |
| `ai.llm.models.get(id)` | 登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry>`。値、登録元と版（該当する場合）を返します。 | `ai.llm.models.get("coding")` |
| `ai.llm.models.register(input)` | モデルをストアに登録 | `input: z.input<typeof ModelEntrySchema>` | `HaiResult<AIResourceEntry>`。設定由来の項目は読み取り専用です。 | `ai.llm.models.register(modelDefinition)` |
| `ai.llm.models.update(input, expectedVersion?)` | 版を指定してモデルを置換 | `input: z.input<typeof ModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>`。項目全体を置き換え、版が競合すると失敗します。 | `ai.llm.models.update(modelDefinition, current.version)` |
| `ai.llm.models.remove(id, expectedVersion?)` | データベースのモデル定義を削除 | `id: string, expectedVersion?: string`。最後に読み取った版を指定すると並行更新を検知します。 | `HaiResult<void>` | `ai.llm.models.remove("coding", current.version)` |

##### 対話・構造化出力・履歴の引数

| API | 項目 | 動作と既定値 |
| --- | --- | --- |
| `chat`、`chatStream` | `messages`、`model` | 送信順に並べたメッセージ配列は必須。設定済みモデル ID を指定でき、省略時は既定の対話モデルを使う。ストリームの有無はメソッドで決まる |
| `chat`、`chatStream` | `temperature`、`max_tokens`、`tools`、`tool_choice`、`response_format` | サンプリング、出力予算、利用できるツール、ツールの選び方、出力形式を設定する。他の標準項目はインストール済みの OpenAI SDK の型を参照する。対応項目はモデルとプロトコルによる |
| `ask`、`askStream` | `question`、`systemPrompt`、`temperature` | 質問テキストは必須。任意のシステムプロンプトは質問の前に置かれる。たとえば `0.2` で既定のサンプリング温度を上書きできる |
| `chat`、`chatStream`、`ask`、`askStream` | `objectId`、`sessionId`、`enablePersist` | サーバーで確認した主体とセッションに履歴を関連付ける。履歴ストアと主体 ID があれば既定で保存し、セッション ID の省略時は `default` を用いる。`enablePersist: false` で履歴書き込みを省く |
| 上記の呼び出しと `generateObject` | `model`、`tempModel`、`signal` | `tempModel` で今回の一時エンドポイントを選ぶと、`model` より優先される。リクエストの `AbortSignal` で取り消せる |
| `tempModel` | `model`、`protocol`、`apiKey`、`baseUrl` | プロバイダーの実モデル名は必須。プロトコルは `chat`、`responses`、`anthropic` のいずれか。省略時はグローバル設定、その次に `chat` を使う。認証情報とアドレスはサーバーで渡し、省略時は該当するグローバル設定やプロトコルの既定値を使う |
| `tempModel` | `maxTokens`、`temperature`、`timeout` | 出力トークン上限、サンプリング温度、タイムアウトのミリ秒数を上書きする。`timeout: 15000` は十五秒。リクエストに出力上限と温度を明示するとそちらが優先される |
| `generateObject` | `schema`、`messages`、`systemPrompt`、`temperature` | メッセージと、JSON Schema に変換できる Zod スキーマが必須。ローカル検証は非同期の検証ルールも待つ。システムプロンプトの追加やサンプリング温度の上書きも可能 |
| `generateObject` | `responseFormat`、`schemaName`、`maxRepairs` | `responseFormat` の既定は `json_schema`。`json_object` も選べる。`schemaName` は `json_schema` 用で既定は `result`。JSON が無効か検証ルールに適合しない場合、既定で一回修復する。`maxRepairs: 0` では一回だけ要求する。検証関数が例外を投げるか Promise を拒否した場合は `INTERNAL_ERROR` で終了する |
| `generateObject` | `maxTokens`, `preview` | 出力トークン数を制限する。任意のコールバックで指定した最上位フィールドを先行表示し、最終結果はスキーマで検証する。 |
| `getHistory`、`listSessions` | `objectId`、`sessionId`、`limit`、`order` | どちらも信頼できる主体 ID は必須。`getHistory` ではセッションで絞り込み、第二引数で件数と時刻順を指定できる。既定の `desc` は新しい順、`asc` は古い順。`listSessions` は主体 ID を直接受け取る |
| `models.register`、`models.update`、`models.remove` | モデル定義、`expectedVersion` | 登録と置換にはモデル設定の項目を使う。更新や削除では `models.get` が返したデータベース定義の版を渡すと、並行変更を確認できる |

モデルの項目と既定値は [AI の設定](../configuration/ai.ja.md)を参照してください。

#### 利用例：対話・構造化出力・モデル

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// 注文状態の質問を既定モデルに送る。回答は completion の choices に入り、上流失敗時は元の結果を返す。
const replyResult = await ai.llm.chat({ messages: [{ role: 'user', content: 'Explain order status in one sentence.' }] })
if (!replyResult.success)
  return replyResult
const reply = replyResult.data
const text = reply.choices[0]?.message.content // model-generated text, not a fixed literal
// pending の意味を既定モデルに尋ねる。成功時は回答文字列、上流失敗時は元の結果を返す。
const answerResult = await ai.llm.ask('What does pending mean?')
if (!answerResult.success)
  return answerResult
const answer = answerResult.data // string answer
// Hello を既定モデルに送り completion の差分を順に読む。接続や生成の失敗はストリームから例外になる。
for await (const chunk of ai.llm.chatStream({ messages: [{ role: 'user', content: 'Hello' }] })) {
  const delta = chunk.choices[0]?.delta?.content // incremental text when present
}
// テキスト Hello を送って回答の文字差分を読む。上流失敗で反復が中断し、例外になる。
for await (const delta of ai.llm.askStream('Hello')) {
  // consume each returned text fragment; handle stream errors outside the loop
}
// 引数なしで現在のモデル一覧を取得する。取得失敗時は元の結果を返す。
const modelsResult = await ai.llm.listModels()
if (!modelsResult.success)
  return modelsResult
const models = modelsResult.data // configured model summaries
```

具体的な質問を入力しても文言はモデル依存です。構造化出力は以下の Schema で検証し、モデル管理は同じ名前、履歴は確認済み主体で扱います。

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_llm_models(definition: Parameters<typeof ai.llm.models.register>[0]) {
  // 渡された言語モデル定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.llm.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB の言語モデル一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.llm.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID で言語モデル定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.llm.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID の言語モデル定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.llm.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例の言語モデル項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.llm.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

#### 利用例：モデルを選び処理中の要求を中止する

```ts
import { HaiAIError, ai } from '@h-ai/ai'

const messages = [{ role: 'user' as const, content: 'Hello' }]
const result = await ai.llm.chat({ messages })
for await (const chunk of ai.llm.chatStream({ messages })) {
  const delta = chunk.choices[0]?.delta?.content
  if (delta) {
    process.stdout.write(delta)
  }
}

const controller = new AbortController()
const cancellable = ai.llm.chat({ messages, signal: controller.signal })

const claude = await ai.llm.chat({ messages, model: 'claude' })

const temp = await ai.llm.chat({
  messages,
  tempModel: { model: 'claude-3-5-sonnet', protocol: 'anthropic', apiKey: process.env.TEMP_LLM_API_KEY },
})
```

#### 利用例：Zod で構造化出力を検証する

```ts
import { ai } from '@h-ai/ai'
import { z } from 'zod'

const result = await ai.llm.generateObject({
  schema: z.object({
    title: z.string()
  }),
  messages: [
    { role: 'user', content: 'リリース確認表に題名を付けてください。' }
  ],
  responseFormat: 'json_object',
  maxRepairs: 1,
})
if (result.success)
  process.stdout.write(result.data.title)
```

<a id="streams"></a>

### ストリームと SSE：`ai.stream`

AI の初期化なしで断片処理・収集・SSE の変換を行えます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.stream.createProcessor()` | テキスト差分を蓄積 | 引数なし | `direct StreamProcessor` | `ai.stream.createProcessor()` |
| `ai.stream.collect(stream)` | チャットストリーム全体を集約 | `stream: AsyncIterable<ChatCompletionChunk>` | `Promise<StreamResult>; stream failure rejects` | `ai.stream.collect(ai.llm.chatStream({ messages }))` |
| `ai.stream.createSSEDecoder()` | チャンクをまたいで SSE を復号 | 引数なし | `direct SSEDecoder with decode/reset` | `ai.stream.createSSEDecoder()` |
| `ai.stream.encodeSSE(event)` | SSE イベントを符号化 | `event: SSEEvent` | `direct string; invalid metadata throws` | `ai.stream.encodeSSE({ data: "Hello" })` |

##### ストリームとイベントの項目

`collect` は通常 `ai.llm.chatStream` が返す `AsyncIterable<ChatCompletionChunk>` を最後まで消費します。反復の失敗は呼び出し側へ伝わります。

| `SSEEvent` の項目 | 用途 |
| --- | --- |
| `data` | 任意の文字列。改行は別々のデータ行になる |
| `event`、`id` | 任意のイベント種別とカーソル。種別を省略すると復号オブジェクトに `event` が入らず、EventSource の利用側は `message` として扱える。`id: ''` でカーソルを消去する。どちらも改行を拒否し、ID は NUL も拒否する |
| `retry` | 任意の再接続間隔（ミリ秒）。非負の安全な整数 |
| `ai.stream.createJsonFieldPreview` | JSON text preview | `field, maxLength? (12000), maxInputLength? (1000000)` | `push(fragment)` → prefix or `undefined`; invalid limits and excess input throw | `ai.stream.createJsonFieldPreview('text')` |

`encodeSSE({ data: 'one' + String.fromCharCode(10) + 'two', retry: 1500 })` は再接続間隔の行、データ二行、空行を返します。復号時は二行を結合した `data` と 1500 の `retry` が得られます。

#### 利用例：ストリームと SSE

オブジェクト生成中に説明を表示する場合は、`ai.llm.generateObject` に `preview: { field: "text", onPrefix }` を渡します。コールバックは指定したトップレベル文字列の先頭から現在までを受け取り、試行が失敗すると空文字列で表示を消します。最終結果は `success` を確認してから、スキーマ検証済みの `data` を読みます。アプリが再試行を管理する場合は試行ごとにプレビューを作成します。

```ts
import { ai } from '@h-ai/ai'

// 応答ごとのパーサーを作成し、トップレベルの text の先頭から現在までをプレビューします。
const preview = ai.stream.createJsonFieldPreview('text', { maxLength: 1000 })
// 最初の JSON 断片を渡すと、オブジェクトの完了前でも受信済みの文字を表示できます。
const first = preview.push('{"text":"Done') // "Done"
// 対象のフィールドを完了します。ready は最終オブジェクトに含まれます。
const next = preview.push(' today","ready":true}') // "Done today"
```

SSE テキストと実際のチャットストリームを入力。decode は空行まで待ち、collect は全体を読み失敗時に拒否します。

```ts
// ready を既定イベントの SSE テキストフレームにする。
const encoded = ai.stream.encodeSSE({ data: 'ready' })
// 引数なしで SSE デコーダーを作る。不完全なフレームは次の入力まで保持する。
const decoder = ai.stream.createSSEDecoder()
// 先頭五文字を渡す。フレームが未完成なのでイベントはない。
const first = [...decoder.decode(encoded.slice(0, 5))] // []
// 残りの文字を渡してフレームを完成させる。data が ready の message イベントが返る。
const second = [...decoder.decode(encoded.slice(5))] // [{ event: 'message', data: 'ready', ... }]
// 引数なしでデコーダーのバッファを空にし、新しいストリームに備える。
decoder.reset()
// 引数なしで completion 差分の集約器を作る。初期状態にテキストや呼び出しはない。
const processor = ai.stream.createProcessor()
// 模擬 Hello チャンクを処理して、本文と stop の終了理由を蓄積する。
processor.process({ id: 'demo', object: 'chat.completion.chunk', created: 0, model: 'configured-model', choices: [{ index: 0, delta: { content: 'Hello' }, finish_reason: 'stop' }] })
// 引数なしで蓄積した Hello と利用可能な使用量・ツール呼び出しを読む。
processor.getResult() // accumulated text and optional usage/tool calls
// 引数なしで蓄積内容をアシスタントメッセージに変換する。本文は Hello。
processor.toAssistantMessage() // assistant message containing Hello
// 引数なしで蓄積したテキストと呼び出しを消去し、次のストリームに備える。
processor.reset()
// chatStream は Hello を既定モデルに送り、collect は全差分を読んで集約結果を返す。ストリーム失敗なら Promise が拒否される。
const collected = await ai.stream.collect(ai.llm.chatStream({ messages: [{ role: 'user', content: 'Hello' }] }))
// collected contains the full stream result; text is produced by the model.
```

<a id="model-tools"></a>

### モデルへの業務ツール接続：`ai.tools`

Tools の定義をモデル用に変換し、内蔵・遠隔ツールをホストの認可で実行します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.tools.adapt(registry)` | モデル用にツールを変換 | `registry: ToolRegistryOperations`。[Tools レジストリ](tools.ja.md)を渡します。 | `ToolRegistryOperations; no init required` | `ai.tools.adapt(registry)` |
| `ai.tools.createBuiltinTools(options)` | 画像・音声・文書・任意の動画ツールを構成 | `options: BuiltinToolOptions`。コンテキストとファイルアクセスを指定します。`executeJob` は任意です。 | `direct ToolSet; model calls run only during execution` | `ai.tools.createBuiltinTools(options)` |
| `ai.tools.createMcpTools(options)` | 登録済み MCP サービスを統合 | `options: McpToolOptions`。コンテキスト、MCP 定義、認可コールバックを指定します。 | `HaiResult<ToolSet>` | `ai.tools.createMcpTools(options)` |
| `ai.tools.createBroker(options)` | ネイティブエージェントにツールサービスを公開 | `options: BuiltinToolBrokerOptions`。ツールサービスと固定 URL を指定します。 | `HaiResult<BuiltinToolBroker>` | `ai.tools.createBroker({ service, url })` |
| `modelTools.getDefinitions()` | モデルに渡す定義を取得 | 引数なし | `ToolDefinition[]` | `modelTools.getDefinitions()` |
| `modelTools.execute(toolCall, options?)` | モデルのツール呼び出しを実行 | `toolCall: ToolCall, options?: ToolExecutionOptions` | `Promise<HaiResult<ToolMessage>>` | `modelTools.execute(toolCall, { objectId: "u1" })` |
| `modelTools.executeAll(toolCalls, options?)` | 複数のツール呼び出しを実行 | `toolCalls: ToolCall[], options?: ToolExecutionOptions & { parallel?: boolean }` | `Promise<HaiResult<ToolMessage[]>>` | `modelTools.executeAll(toolCalls)` |

##### ツールの組み合わせと実行項目

| オブジェクトまたはメソッド | 項目 | 既定値、条件、用途 |
| --- | --- | --- |
| `BuiltinToolOptions` | `context`、`files`、`executeJob` | 信頼済みコンテキストと認可済み成果物のコールバックは必須。[Tools のファイルアクセス](tools.ja.md#artifact-jobs)を参照。任意の `executeJob(request, context)` を省略すると URL 動画ジョブを含めない |
| `McpToolOptions` | `context`、`definitions`、`authorize` | すべて必須。各定義には名前、説明、JSON Schema、サービス ID、リモート名を含める。コールバックが実際の呼び出しを認可する |
| `BuiltinToolBrokerOptions` | `service`、`url` | どちらも必須。作成済みのローカルツールサービスとホスト管理の固定エンドポイントを渡す |
| `modelTools.execute/executeAll` | `toolCall/toolCalls`、`options` | モデルのツール呼び出しを一件以上渡す。[Tools の実行オプション](tools.ja.md#call-options)を使用できる。既定は順次実行で、独立した操作では `parallel: true` を使う |

`{ context, files }` のみを渡すと、画像・音声・文書などのツールが得られます。URL 動画を含めるには `executeJob` を構成します。

#### 利用例：モデルの注文照会を認可する

`@h-ai/tools` と `zod` をアプリに追加します。サーバーが認証済みの `objectId` を渡します。モデルのツール呼び出しを再現する例で、AI の初期化前に実行できます。

```ts
import { ai } from '@h-ai/ai'
import { tools } from '@h-ai/tools'
import { z } from 'zod'

export async function runExample(objectId: string) {
  // orders-operator の order_status だけを許可するレジストリを作成します。
  const registry = tools.createRegistry({
    // サーバーが渡した主体で認可します。
    authorize: ({ toolName, context }) => context.objectId === 'orders-operator'
      && toolName === 'order_status',
  })
  // ツールを登録します。無効な定義は例外、重複はエラーになります。
  const registered = registry.register(tools.define({
    name: 'order_status',
    description: 'Look up the status of an order',
    parameters: z.object({ id: z.string().min(1) }),
    handler: ({ id }) => ({ status: id === 'order-42' ? 'shipped' : null }),
    timeoutMs: 10_000,
  }))
  if (!registered.success)
    return registered

  // レジストリと認可をモデル用に変換します。
  const modelTools = ai.tools.adapt(registry)
  // 確認済みの主体で呼び出します。入力検証や認可に失敗した場合はエラーを返します。
  return modelTools.execute({
    id: 'call-order-42',
    type: 'function',
    function: { name: 'order_status', arguments: JSON.stringify({ id: 'order-42' }) },
  }, { objectId })
}
```

`orders-operator` なら `{"status":"shipped"}` を含むツールメッセージが返り、別の主体では認可エラーになります。モデルのリクエストに `modelTools.getDefinitions()` を渡し、返った呼び出しの実行時にも主体を照合します。複数の呼び出しは既定で順番に実行します。

<a id="contexts"></a>

### セッションと会話ターン：`ai.context`

管理器を作成・復元し、メッセージ・対話・保存を進めます。音声ターンは実際に話したことを確認して確定します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.context.createManager(options)` | 複数ターンの会話を開始 | `options: ContextManagerOptions`。`scope.objectId` と `scope.sessionId` は必須です。 | `ContextManager` | `ai.context.createManager({ scope: { objectId: "u1", sessionId: "s1" } })` |
| `ai.context.restoreManager(scope, options?)` | 会話を復元 | `scope: InteractionScope, options?: Omit<ContextManagerOptions, 'scope'>` | `ContextManager` | `ai.context.restoreManager({ objectId: "u1", sessionId: "s1" })` |
| `ai.context.listSessions(objectId)` | 復元可能なセッションを一覧表示 | `objectId: string` | `SessionInfo[]` | `ai.context.listSessions("u1")` |
| `ai.context.renameSession(scope, title)` | セッション名を変更 | `scope: InteractionScope, title: string` | `void` | `ai.context.renameSession({ objectId: "u1", sessionId: "s1" }, "订单讨论")` |
| `ai.context.removeSession(scope)` | セッションを削除 | `scope: InteractionScope` | `void; tombstone prevents scope reuse` | `ai.context.removeSession({ objectId: "u1", sessionId: "s1" })` |
| `manager.addMessage(message)` | 会話メッセージを追加 | `message: ChatMessage` | `Promise<HaiResult<void>>` | `manager.addMessage({ role: "user", content: "你好" })` |
| `manager.getMessages()` | 会話のスナップショットを取得 | 引数なし | `HaiResult<ChatMessage[]>` | `manager.getMessages()` |
| `manager.reload()` | 共有スナップショットを更新 | 引数なし | `Promise<HaiResult<void>>` | `manager.reload()` |
| `manager.getTokenUsage()` | コンテキストの使用量を確認 | 引数なし | `HaiResult<{ current, budget }>` | `manager.getTokenUsage()` |
| `manager.getSummaries()` | 要約を取得 | 引数なし | `HaiResult<SummaryResult[]>` | `manager.getSummaries()` |
| `manager.save()` | 会話を永続化 | 引数なし | `Promise<HaiResult<void>>` | `manager.save()` |
| `manager.flush()` | バックグラウンドの記憶保存を待機 | 引数なし | `Promise<HaiResult<void>>` | `manager.flush()` |
| `manager.reset(options?)` | 会話を停止してリセット | `options?: ContextResetOptions` | `Promise<HaiResult<void>>` | `manager.reset({ preserveSystemPrompt: true })` |
| `manager.getTurns()` | 記録したターンを取得 | 引数なし | `HaiResult<ConversationTurn[]>` | `manager.getTurns()` |
| `manager.markTurnSpeaking(turnId)` | 再生開始を記録 | `turnId: string` | `Promise<HaiResult<void>>` | `manager.markTurnSpeaking(turnId)` |
| `manager.commitTurn(turnId, input?)` | 実際に伝えた内容を確定 | `turnId: string, input?: CommitTurnInput` | `Promise<HaiResult<void>>` | `manager.commitTurn(turnId, { text: spokenText })` |
| `manager.interruptTurn(turnId, input?)` | 中断までに伝えた内容を確定 | `turnId: string, input?: CommitTurnInput` | `Promise<HaiResult<void>>` | `manager.interruptTurn(turnId, { text: spokenText })` |
| `manager.consolidate(options?)` | 長期間保持する記憶をまとめる | `options?: ConsolidateOptions` | `Promise<HaiResult<{ summary, memories }>>` | `manager.consolidate({ scope: { personaId: "tutor" } })` |
| `manager.chat(message, options?)` | 会話の応答を生成 | `message: string, options?: ContextChatOptions` | `Promise<HaiResult<ContextChatResult>>` | `manager.chat("请继续")` |
| `manager.chatStream(message, options?)` | 会話の応答をストリーミング | `message: string, options?: ContextChatOptions` | `AsyncIterable<ContextStreamEvent>` | `manager.chatStream("请继续")` |

##### セッション範囲・生成・確定の引数

| 入力オブジェクトまたはメソッド | 項目 | 既定値、条件、結果 |
| --- | --- | --- |
| `createManager`、`restoreManager` | `scope`、`systemPrompt`、`model`、`temperature` | スコープにはサーバーで確認した空でない `objectId` と `sessionId` が必須。作成時はオプションに含め、復元時は別引数で渡す。作成時にシステムプロンプトを先頭に追加でき、モデルと温度は生成設定を上書きする |
| `ContextManagerOptions` | `turnCommit`、`concurrency` | 既定の `auto` は生成全文を確定する。`manual` は未確定のターンを返す。既定の `reject` は同じスコープに進行中のターンがあると `CONTEXT_BUSY` を返し、`queue` は直前のターンの終了を待機する。待機は取り消し可能 |
| `ContextManagerOptions` | `compress` | [圧縮オプション](#token-summary)で既定値を上書きする。`auto` は既定で `true`、`false` で自動圧縮を省く |
| `ContextManagerOptions.memory` | `enable`、`enableExtract`、`scope`、`types`、`minImportance` | 注入と自動抽出は別々に有効化し、どちらも既定で無効。残りの項目で [記憶操作](#memory) を業務範囲、種類、重要度により制限する |
| `ContextManagerOptions.memory` | `topK`、`maxTokens`、`position`、`extractionModel`、`extractionSystemPrompt` | 最初の三つは注入件数、推定トークン上限、挿入位置。残り二つは自動抽出のモデルと指示を上書きする |
| `ContextManagerOptions` | `rag`、`reasoning`、`tools`、`maxToolRounds` | RAG と推論は既定で無効。`enable` で有効化し、[RAG](#rag) の `sources/topK/minScore/enableRerank/rerankModel` または [推論](#reasoning) の `strategy/maxRounds` を指定する。[許可済みツールレジストリ](tools.ja.md#registry)を渡せる。ツール実行の上限は 0 以上の整数で、既定は 10 ラウンド。上限に達するとツールを無効にしてテキスト回答を求める。0 を指定するとターン全体でツールを使わない |
| `manager.chat/chatStream` | `message`、`model`、`temperature`、`enablePersist`、`signal` | ユーザーテキストは必須。そのターンのモデル・温度を上書きでき、生成を取り消せる。内部 LLM の `enablePersist` は既定で無効で、コンテキストは管理器が保存する |
| `commitTurn/interruptTurn`、`markTurnSpeaking` | `turnId`、`input.text` | 対象ターン ID を渡す。実際に再生・表示した本文を指定できる。省略すると確定は生成全文、中断は空文字列を使う。再生中の印にはターン ID のみを渡す |
| `reset` | `preserveSystemPrompt`、`cancelActiveTurn`、`waitForMemoryTasks` | 既定は順に `true`、`true`、`false`。待機を有効にした場合、バックグラウンドの記憶処理に失敗すると現在のコンテキストを保持する |
| `consolidate` | `scope`、`types`、`model`、`extractionSystemPrompt` | 長期記憶の業務範囲、抽出の種類、要約・抽出モデル、抽出指示を指定できる。範囲の省略時は管理器の記憶設定に従う |
| `listSessions/renameSession/removeSession`、`addMessage` | `objectId`、`scope`、`title`、`message` | 一覧には信頼済み主体 ID を渡す。改名と削除には完全なスコープ、改名には新しいタイトルも渡す。追加には `{ role: 'user', content: '送料は？' }` のような `ChatMessage` を使う |

たとえば `turnCommit: 'manual'` で「明日に届く予定です。お知らせをご確認ください」と生成した後、最初の文だけを再生した場合は、`interruptTurn(turnId, { text: '明日に届く予定です。' })` を呼び出します。成功後のコンテキストには実際に再生した文が残ります。

#### 利用例：保存済みのサポート会話を続ける

別ノードで会話を開くとき、認証情報とセッション一覧から両方の ID を照合します。`ai.context.createManager` でターンを作成して保存した後、次のように復元します。 [保存済みセッションとコンテキスト](../data/ai.ja.md#conversations)

```ts
import { ai } from '@h-ai/ai'

export async function continueSupportSession(objectId: string, sessionId: string) {
  // ホストが確認した ID で会話を復元します。復元に失敗したら生成しません。
  const restored = await ai.context.restoreManager({ objectId, sessionId })
  if (!restored.success)
    return restored

  // 現在の質問を送り、応答は自動で確定します。他ノードに実行中のターンがあればビジーになります。
  const reply = await restored.data.chat('How can I track my order?')
  if (!reply.success)
    return reply

  // ストアとこのインスタンスのバックグラウンド記憶処理を待ちます。失敗時はホストが処理します。
  const saved = await restored.data.save()
  if (!saved.success)
    return saved
  return reply
}
```

成功時は `reply.data.reply` を表示します。同じスコープに進行中のターンがある場合、既定ではすぐに `CONTEXT_BUSY` が返ります。`concurrency: "queue"` で作成または復元すると、キャンセル可能な待機を行えます。

#### 利用例：セッションと会話ターン

同じ scope を複数の要求・ノードが使う場合があります。chat の生成と保存の境界を示し、音声では prepareTurn／commitTurn で実際に再生した内容を残します。

![会話管理：1 ターンを確定するまで](../images/function-ai-context-turn.ja.svg)

実行資格を得てから更新し、確定時も版と期限を確認します。reject はビジーを返し、queue は待機します。記憶抽出は裏で続くため save／flush の結果を確認します。生成完了だけでは保存・記憶処理の成功を意味しません。

工場と manager でメッセージ・予算・対話・保存・再読込・ターン確定をつなぎます。一覧・改名・削除は永続データに対する操作です。

#### 利用例：主体とセッションで会話を分離する

```ts
const manager = ai.context.createManager({
  scope: { objectId: 'user-001', sessionId: 'sess-001' },
  compress: { auto: true, strategy: 'hybrid', maxTokens: 8000 },
  memory: { enable: true, enableExtract: true },
  concurrency: 'reject',
})
if (manager.success) {
  const reply = await manager.data.chat('こんにちは')
  if (!reply.success)
    return reply
  const saved = await manager.data.save()
  if (!saved.success)
    return saved
  const reset = await manager.data.reset()
  if (!reset.success)
    return reset
}
```

#### 利用例：実際に再生した音声だけを確定する

```ts
async function runSpokenTurn(playback: {
  enqueue: (text: string) => void
  finish: () => Promise<void>
  stop: () => void
  spokenText: () => string
}, signal: AbortSignal) {
  const created = ai.context.createManager({
    scope: { objectId: 'user-001', sessionId: 'sess-001' },
    turnCommit: 'manual',
  })
  if (!created.success)
    return created
  const manager = created.data

  for await (const event of manager.chatStream('詳しく教えて', { signal })) {
    if (event.type === 'turn_started') {
      const markTurnSpeakingResult = await manager.markTurnSpeaking(event.turnId)
      if (!markTurnSpeakingResult.success)
        return markTurnSpeakingResult
    }
    else if (event.type === 'delta') {
      playback.enqueue(event.text)
    }
    else if (event.type === 'done') {
      await playback.finish()
      const spoken = { text: playback.spokenText() }
      const operationResult = await (signal.aborted
        ? manager.interruptTurn(event.turnId, spoken)
        : manager.commitTurn(event.turnId, spoken))
      if (!operationResult.success)
        return operationResult
    }
    else if (event.type === 'cancelled') {
      playback.stop()
      const interruptTurnResult = await manager.interruptTurn(event.turnId, { text: playback.spokenText() })
      if (!interruptTurnResult.success)
        return interruptTurnResult
    }
  }
  return manager.getTurns()
}
```

<a id="personas"></a>

### 人格とプロンプトの管理：`ai.persona`

人格は役割と口調、記憶は事実を表します。同名でも所有する主体で分離します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.persona.save(profile)` | ペルソナを保存 | `profile: PersonaProfileInput` | `PersonaProfile` | `ai.persona.save(personaProfile)` |
| `ai.persona.get(id, options?)` | ペルソナを取得 | `id: string, options?: PersonaScopeOptions`。主体を省略するとシステムペルソナを取得します。 | `PersonaProfile` | `ai.persona.get("tutor", { objectId: "u1" })` |
| `ai.persona.update(id, updates, options?)` | ペルソナを更新 | `id: string, updates: PersonaProfileUpdate, options?: PersonaScopeOptions` | `PersonaProfile` | `ai.persona.update("tutor", updates, { objectId: "u1" })` |
| `ai.persona.remove(id, options?)` | ペルソナを削除 | `id: string, options?: PersonaScopeOptions` | `void` | `ai.persona.remove("tutor", { objectId: "u1" })` |
| `ai.persona.list(options?)` | 主体のペルソナを一覧表示 | `options?: PersonaScopeOptions` | `PersonaProfile[]` | `ai.persona.list({ objectId: "u1" })` |
| `ai.persona.compose(id, options?)` | システムプロンプトを作成 | `id: string, options?: PersonaScopeOptions` | `string prompt` | `ai.persona.compose("tutor", { objectId: "u1" })` |

##### ペルソナ定義・更新・範囲

| 入力オブジェクト | 項目 | 必須条件、既定値、用途 |
| --- | --- | --- |
| `PersonaProfileInput` | `id`、`systemPrompt`、`name`、`objectId`、`traits`、`metadata` | ID とシステムプロンプトは必須。表示名とメタデータは任意。特性は文字列配列で既定は空。主体の省略時はシステムペルソナの範囲を使う |
| `PersonaProfileUpdate` | `name`、`systemPrompt`、`traits`、`metadata` | すべて任意。変更する項目を渡す。ペルソナ ID は別引数 |
| `PersonaScopeOptions` | `objectId` | 任意の信頼済み主体。`get/update/remove/list/compose` はこの範囲を使う。省略時はシステムペルソナを対象にする。空白の ID を明示すると失敗する |

システムと reader-1 のカスタムペルソナがどちらも `guide` の場合、`get('guide', { objectId: 'reader-1' })` は主体側を返します。同じ範囲の `compose` はシステムプロンプトと特性をまとめます。

#### 利用例：人格とプロンプトの管理

同じ主体の demo-tutor を操作し、compose はプロンプト文字列を返します。権限は変更しません。

```ts
async function usePersona(objectId: string) {
  const access = { objectId }
  // 現在の主体に説明用プロンプト付き demo-tutor を保存する。成功時は完全なプロファイル、保存失敗時は元の結果を返す。
  const saveResult = await ai.persona.save({ id: 'demo-tutor', objectId, name: 'Tutor', systemPrompt: 'Explain terms clearly.' })
  if (!saveResult.success)
    return saveResult
  saveResult.data
  // 同じ主体の範囲からこの ID のプロファイルを取得する。存在しなければ元の失敗結果を返す。
  const getResult = await ai.persona.get('demo-tutor', access)
  if (!getResult.success)
    return getResult
  getResult.data
  // 同じ主体の demo-tutor の名前だけを Order tutor に変え、更新済みプロファイルを返す。
  const updateResult = await ai.persona.update('demo-tutor', { name: 'Order tutor' }, access)
  if (!updateResult.success)
    return updateResult
  updateResult.data
  // この主体のプロファイルを列挙する。更新した項目が含まれる。
  const profilesResult = await ai.persona.list(access)
  if (!profilesResult.success)
    return profilesResult
  const profiles = profilesResult.data
  // この主体と ID のシステムプロンプトを組み立てる。成功時は文字列、プロファイルがなければ失敗。
  const promptResult = await ai.persona.compose('demo-tutor', access)
  if (!promptResult.success)
    return promptResult
  const prompt = promptResult.data
  // この主体に作った例のプロファイルを削除する。成功時データなし。
  const removeResult = await ai.persona.remove('demo-tutor', access)
  if (!removeResult.success)
    return removeResult
  return { profiles, prompt }
}
```

#### 利用例：ペルソナのシステムプロンプトを組み立てる

```ts
const saveResult = await ai.persona.save({
  id: 'xiaoq',
  name: 'リトルQ',
  systemPrompt: '長期的な視点を持つ経済学者です。',
  traits: ['データ重視', '実例を好む'],
})
if (!saveResult.success)
  return saveResult
saveResult.data

const composed = await ai.persona.compose('xiaoq')
if (!composed.success)
  return composed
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

<a id="memory"></a>

### 主体ごとの記憶と想起：`ai.memory`

信頼する objectId と話題範囲を結び、通常操作と管理者の全消去を分けます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.memory.scoped(binding)` | 操作を信頼済みの主体に紐付ける | `binding: ScopedMemoryBinding`。空でない信頼済みの `objectId` と任意のスコープを渡します。 | `ScopedMemoryOperations` を直接返します。紐付けが無効な場合は `TypeError` が発生します。 | `ai.memory.scoped({ objectId: "u1", scope: { topicId: "orders" } })` |
| `ai.memory.extract(messages, options?)` | メッセージから事実を抽出する | `messages: ChatMessage[], options?: MemoryExtractOptions` | `MemoryEntry[]` | `ai.memory.extract(messages, { objectId: "u1" })` |
| `ai.memory.add(entry)` | 記憶を保存する | `entry: MemoryEntryInput` | `MemoryEntry` | `ai.memory.add({ objectId: "u1", content: "中国語での回答を希望", type: "preference" })` |
| `ai.memory.get(memoryId, accessScope?)` | ID で記憶を取得する | `memoryId: string, accessScope?: MemoryAccessScope`。外部から受け取った記憶 ID を扱う場合は、現在の主体に基づいてサーバーが確認したアクセス範囲を渡します。 | `MemoryEntry` | `ai.memory.get(memoryId, { objectId: "u1" })` |
| `ai.memory.update(memoryId, updates, accessScope?)` | 保存済みの記憶を更新する | `memoryId: string, updates: MemoryUpdateInput, accessScope?: MemoryAccessScope`。外部から受け取った記憶 ID を扱う場合は、現在の主体に基づいてサーバーが確認したアクセス範囲を渡します。 | `MemoryEntry` | `ai.memory.update(memoryId, { content: "日本語での回答を希望" }, { objectId: "u1" })` |
| `ai.memory.remove(memoryId, accessScope?)` | ID で記憶を削除する | `memoryId: string, accessScope?: MemoryAccessScope`。外部から受け取った記憶 ID を扱う場合は、現在の主体に基づいてサーバーが確認したアクセス範囲を渡します。 | `void` | `ai.memory.remove(memoryId, { objectId: "u1" })` |
| `ai.memory.recall(query, options?)` | クエリに関連する記憶を検索する | `query: string, options?: MemoryRecallOptions` | `MemoryEntry[]` | `ai.memory.recall("回答言語の好み", { objectId: "u1" })` |
| `ai.memory.injectMemories(messages, options?)` | 会話に関連する記憶を追加する | `messages: ChatMessage[], options?: MemoryInjectionOptions` | `ChatMessage[]` | `ai.memory.injectMemories(messages, { objectId: "u1" })` |
| `ai.memory.list(options?)` | 条件に一致する記憶を一覧表示する | `options?: MemoryListOptions` | `MemoryEntry[]`。走査を完了できない場合は失敗します。 | `ai.memory.list({ objectId: "u1" })` |
| `ai.memory.listPage(options?)` | 記憶をページ単位で取得する | `options?: MemoryListPageOptions` | `StorePage<MemoryEntry>` | `ai.memory.listPage({ objectId: "u1", offset: 0, limit: 20 })` |
| `ai.memory.clear(options?)` | 条件に一致する記憶を消去する | `options?: MemoryClearOptions` | `void`。絞り込み条件が空の場合は失敗します。 | `ai.memory.clear({ objectId: "u1" })` |
| `ai.memory.admin.clearAll(options)` | すべての主体の記憶を消去する | `options: MemoryClearAllOptions`。ホスト側で管理者を認可し、`confirm: true` を渡します。 | `void` | `ai.memory.admin.clearAll({ confirm: true })` |

##### 記憶の書き込み・絞り込み・注入オプション

`ai.memory.add` と `ai.memory.extract` では `objectId` を省略できます。指定する場合は空白以外の文字を含む文字列が必要です。不正な値には `INVALID_REQUEST` を返し、モデルの呼び出しや書き込みを行いません。

| 入力オブジェクトまたはメソッド | 項目 | 既定値、条件、結果 |
| --- | --- | --- |
| `ScopedMemoryBinding`、`MemoryAccessScope` | `objectId`、`scope` | 主体 ID は必須で、サーバーの認証情報から取得する。任意の `{ topicId: 'shipping' }` などのスコープでキーと値を照合する。外部の記憶 ID を `get/update/remove` に渡す場合は、信頼済みのアクセス範囲も指定する |
| `MemoryEntryInput` | `content`、`type`、`importance`、`objectId`、`scope`、`metadata` | 本文と種類は必須。種類は `fact/preference/event/entity/instruction`。重要度の範囲は 0〜1 で、ネイティブプロバイダーの既定は 0.5。主体、スコープ、メタデータは任意。主体の分離には紐付け済みインスタンスを使う |
| `MemoryUpdateInput` | `content`、`type`、`importance`、`metadata` | 更新する項目だけ指定する。本文が変わると古いベクトルが無効になり、ベクトル更新が始まる |
| `MemoryExtractOptions` | `types`、`model`、`systemPrompt`、`minImportance`、`objectId`、`scope`、`tempModel`、`signal` | `extract` は渡したメッセージから抽出する。種類と重要度を絞り込み、重要度の下限は既定で 0。モデル、プロンプト、一時モデル、取消信号を指定できる。主体とスコープで帰属が決まる。ネイティブメモリーでの統合は、主体とスコープ全体が一致する項目だけを対象とする。書き込みに失敗した場合、判明している対象 ID が `error.ext.memoryIds` に含まれることがある。`requiresEffectReconciliation` が true の場合は、実際に書き込まれた項目を確認してから再試行する |
| `MemoryRecallOptions` | `topK`、`candidateMultiplier`、`types`、`minImportance`、`recencyWeight`、`objectId`、`scope` | `recall` には検索文字列を渡す。件数と候補倍率の既定値は [AI の設定](../configuration/ai.ja.md)を参照。候補を広げた後で種類、重要度、スコープにより絞る。新しさの重みは 0〜1。省略時、ネイティブは `1 - recencyDecay`、Mem0 は検索順を使う |
| `MemoryInjectionOptions` | `topK`、`candidateMultiplier`、`maxTokens`、`position`、`objectId`、`scope`、`types`、`minImportance` | メッセージからクエリを取り出し、既定で最大 5 件を注入する。想起の条件を指定できる。正数の `maxTokens` は注入テキストの推定トークン数を制限する。既定の `system` はシステムメッセージに追加し、`before-last` は最後のユーザーメッセージの前に挿入する。入力がその 1 件だけの場合も同じ |
| `MemoryListOptions`、`MemoryListPageOptions` | `types`、`objectId`、`scope`、`limit`、ページの `offset` | 同じ主体とスコープの条件を使い、`list` の最大件数も指定できる。ページの `offset` の既定は 0、`limit` は 20 |
| `MemoryClearOptions`、`MemoryClearAllOptions` | `types`、`objectId`、`scope`、`confirm` | 通常の削除は主体と条件の範囲内で実行する。全削除にはホストでの管理者認可と明示した `confirm: true` が必要 |

たとえば `ai.memory.scoped({ objectId: 'reader-1', scope: { topicId: 'shipping' } })` で紐付けて、`'配送の好み'` を `{ topK: 2, types: ['preference'] }` で検索します。成功時は主体、話題、種類に一致する最大二件が返ります。

#### 利用例：主体ごとの記憶と想起

信頼できる主体を全操作に使用。例の記憶だけ追加・取得・更新・想起・削除し、管理者による全消去とは分離します。

```ts
async function rememberPreference(objectId: string) {
  // 信頼済み主体と demo-preference トピックを記憶インスタンスに結び付け、以降の操作に引き継ぐ。
  const memory = ai.memory.scoped({ objectId, scope: { topicId: 'demo-preference' } })
  // 結び付けた範囲に中国語応答の好みを保存する。成功時は項目と ID を得る。失敗時は結果を呼び出し元に返す。
  const savedResult = await memory.add({ content: 'Prefers Chinese replies', type: 'preference' })
  if (!savedResult.success)
    return savedResult
  const saved = savedResult.data
  const access = { objectId, scope: { topicId: 'demo-preference' } }
  // 保存済み ID を同じ主体とトピックで読む。未登録や範囲外は失敗。
  const getResult = await ai.memory.get(saved.id, access)
  if (!getResult.success)
    return getResult
  getResult.data
  // 範囲内の好みを日本語応答に変更する。成功時は更新後の項目を得る。失敗時は結果を呼び出し元に返す。
  const updateResult = await ai.memory.update(saved.id, { content: 'Prefers Japanese replies' }, access)
  if (!updateResult.success)
    return updateResult
  updateResult.data
  // 結び付けた範囲で language preference に関連する記憶を取得する。該当なしは空配列。
  const recalledResult = await memory.recall('language preference')
  if (!recalledResult.success)
    return recalledResult
  const recalled = recalledResult.data
  const messages = [{ role: 'user' as const, content: 'Hello' }]
  // 同じ主体とトピックの関連記憶を Hello のメッセージに加えた、新しい配列を返す。
  const enrichedResult = await ai.memory.injectMemories(messages, access)
  if (!enrichedResult.success)
    return enrichedResult
  const enriched = enrichedResult.data
  // Hello のメッセージを分析して抽出した記憶を同じ範囲に保存する。結果が空配列の場合もある。
  const extractedResult = await ai.memory.extract(messages, access)
  if (!extractedResult.success)
    return extractedResult
  const extracted = extractedResult.data
  // 同じ主体・トピックの記憶を一覧にする。読み取り失敗時は元の結果を返す。
  const allResult = await ai.memory.list(access)
  if (!allResult.success)
    return allResult
  const all = allResult.data
  // 範囲内の項目を先頭から最大 20 件、ページ情報とともに取得する。
  const pageResult = await ai.memory.listPage({ ...access, offset: 0, limit: 20 })
  if (!pageResult.success)
    return pageResult
  const page = pageResult.data
  // 元の好みを ID と同じ範囲で削除する。成功時データなし、範囲の不一致は失敗。
  const removeResult = await ai.memory.remove(saved.id, access)
  if (!removeResult.success)
    return removeResult
  // 結び付けた主体とトピック内に残る preference だけを消す。成功時データなし。
  const clearResult = await memory.clear({ types: ['preference'] })
  if (!clearResult.success)
    return clearResult
  return { recalled, enriched, extracted, all, page }
}
```

#### 利用例：会話中の情報を長期記憶に保存する

```ts
const created = ai.context.createManager({
  scope: { objectId: 'user-001', sessionId: 'sess-001' }
})
if (!created.success)
  return created
const result = await created.data.consolidate({
  scope: { userId: 'user-001', personaId: 'xiaoq' }
})
if (result.success) {
}
```

<a id="token-summary"></a>

### 文脈量の見積と圧縮：`ai.token`・`summary`・`compress`

メッセージ量を見積もり、必要なら要約・圧縮します。課金 token の正確な数ではありません。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.token.estimateText(text)` | テキストのトークン数を概算 | `text: string` | `direct number; estimate, not billing usage` | `ai.token.estimateText("Hello 世界")` |
| `ai.token.estimateMessages(messages)` | メッセージのトークン数を概算 | `messages: ChatMessage[]` | `direct number including protocol overhead` | `ai.token.estimateMessages(messages)` |
| `ai.summary.generate(messages, options?)` | 要約テキストを生成 | `messages: ChatMessage[], options?: SummaryOptions` | `string` | `ai.summary.generate(messages)` |
| `ai.summary.summarize(messages, options?)` | 要約と対象範囲を取得 | `messages: ChatMessage[], options?: SummaryOptions` | `{ summary, tokenCount, coveredMessages }` | `ai.summary.summarize(messages)` |
| `ai.compress.tryCompress(messages, options?)` | 予算に合わせて圧縮 | `messages: ChatMessage[], options?: CompressOptions` | `CompressResult: messages and original/compressed token counts` | `ai.compress.tryCompress(messages, { maxTokens: 4000 })` |

##### 要約・予算・圧縮方針の項目

見積もりには単一の `text` または順序付き `messages` を渡します。要約と圧縮はメッセージ配列を受け取り、見積もり値を予算に使います。

| 入力オブジェクト | 項目 | 既定値と用途 |
| --- | --- | --- |
| `SummaryOptions` | `model`、`temperature`、`systemPrompt`、`previousSummary` | モデルは要約設定に従い、温度の既定は 0.3。指示を上書きでき、過去の要約を渡せば新着メッセージと統合する |
| `CompressOptions` | `strategy`、`maxTokens` | 既定値は [AI の設定](../configuration/ai.ja.md)を参照。`sliding-window` は古いメッセージを削り、`summary` は古い内容を要約し、`hybrid` は順に両方を試す。予算の単位はトークン。0 はモデル予算の 80% |
| `CompressOptions` | `preserveSystem`、`preserveLastN`、`summaryModel` | 既定でシステムメッセージを保持。直近件数は設定に従い、要約モデルを上書きできる。保護対象だけで超過すると `CONTEXT_BUDGET_EXCEEDED` |

`{ strategy: 'sliding-window', maxTokens: 100, preserveLastN: 2 }` の成功結果では推定 `compressedTokens` が 100 以下で、直近二件を保護します。

#### 利用例：文脈量の見積と圧縮

```ts
const messages = [{ role: 'user' as const, content: 'Order is pending.' }]
// 指定したテキストのトークン数をローカルで概算する。
const textTokens = ai.token.estimateText('Order is pending.') // estimate number
// 上のユーザーメッセージ一件を、メッセージ構造の分も含めて概算する。
const messageTokens = ai.token.estimateMessages(messages) // estimate including message overhead
```

具体的な本文とメッセージから非負の見積値を得ます。要約・圧縮は実モデルを使い、引数で保つ内容を決めます。

<a id="files"></a>

### 本文とファイルの解析：`ai.file`

Node はインストール済みの PDF と DOCX のパーサーを Worker で呼び出し、大きな HTML の抽出も Worker に渡します。ローカルパーサーが失敗すると OCR に切り替えられます。動画ツールはキャプチャーの検証と展開、プロジェクトの圧縮を Worker で行い、管理対象ジョブが動画を描画します。

型とサイズを確認してから本文を抽出します。OCR 形式には設定済みモデルが必要です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.file.parse(request)` | 形式を判定してテキストを抽出 | `request: FileParseRequest` (`signal` optional) | `FileParseResult; extraction is not HTML sanitization` | `ai.file.parse({ content: "<p>正文</p>", filename: "intro.html" })` |
| `ai.file.parseText(content, filename?)` | テキストを直接抽出 | `content: Uint8Array \| string, filename?: string` | `string` | `ai.file.parseText("Hello", "intro.txt")` |

##### ファイル内容と解析オプション

| 項目 | 必須条件、既定値、用途 |
| --- | --- |
| `content`、`filename` | 内容は必須。テキストは文字列、バイナリーは `Buffer`。任意のファイル名が MIME 型検出に使われる。`parseText` はこの二引数を直接受け取り、本文を返す |
| `options.mimeType`、`options.useOcr` | MIME 型で検出結果を上書きできる。`useOcr: true` は対応ファイルを視覚モデルで解析する |
| `options.model`、`options.systemPrompt` | OCR 時のみ有効。モデルはリクエストの指定を優先し、省略時は `llm.scenarios.ocr` のモデル ID を使う。プロンプトはリクエスト、`file.systemPrompt`、組み込みの順に選ぶ |
| `options.maxPages`、`options.outputFormat` | PDF のネイティブ解析はページ数を制限でき、既定は全ページ。出力は既定で `text`。対応形式では `markdown` で見出しなどを保持する |

たとえば `'<h1>表題</h1><p>本文</p>'` を `guide.html` として `{ outputFormat: 'markdown' }` で解析すると、成功時は `method: 'html'` と Markdown の見出しを含む本文が返ります。

#### 利用例：本文とファイルの解析

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// 指定した注文状態の平文を共通文書の結果へ変換する。解析失敗時は元の結果を返す。
const plainResult = await ai.file.parseText('Order status: pending.')
if (!plainResult.success)
  return plainResult
const plain = plainResult.data // parsed text result
```

parse はファイル、parseText は文字列を受け取り、後の分割・索引用の本文とメタデータを返します。未対応・読込失敗なら投入を止めます。

<a id="bounded-local-files"></a>

非公開の添付ファイルには `options.mode: "local"` を指定します。PDF には `pdfjs-dist`、DOCX には `mammoth` のインストールが必要です。Node Worker で処理し、AI 初期化前にも使えます。通常モードは OCR に切り替えられます。ローカルの既定値は入力 4 MiB、PDF 100 ページ、DOCX 512 項目と展開後 24 MiB、本文 12000 UTF-16 単位、20 秒です。ページ数や本文長で切り詰める場合、省略記号と `metadata.truncated: true` を返します。入力超過、空の本文、タイムアウト、キャンセル、混雑時は失敗結果を返します。

```ts
import { ai } from '@h-ai/ai'

// AI を初期化せず Node で非公開のテキストを解析します。本文を読む前に結果を確認します。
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

### テキストのベクトル化：`ai.embedding`

索引と検索で同じモデル・次元を使い、一括結果は入力順に対応させます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.embedding.embed(request)` | 埋め込みをリクエスト | `request: EmbeddingRequest` | `EmbeddingResponse` | `ai.embedding.embed({ input: "产品说明" })` |
| `ai.embedding.embedText(text)` | テキスト一件を埋め込み | `text: string` | `number[]` | `ai.embedding.embedText("产品说明")` |
| `ai.embedding.embedBatch(texts)` | テキストを一括で埋め込み | `texts: string[]` | `number[][] in input order` | `ai.embedding.embedBatch(["简介", "部署"])` |

##### テキスト埋め込みの引数

| 項目 | 必須条件、既定値、用途 |
| --- | --- |
| `input`、`text`、`texts` | テキストは必須。`embed` は文字列または配列、`embedText` は一件の文字列、`embedBatch` は配列を受け取る |
| `model` | `embed` で埋め込みシナリオのモデルを上書きできる。省略時は現在の設定 |
| `dimensions` | `embed` でベクトルの次元を指定できる。省略時は設定値またはモデル出力を使用する。対応するモデルで指定し、保存先のコレクションの次元に合わせる |

`embed({ input: ['デプロイ', 'ロールバック'] })` は二件のレコードを返し、`index` が元の入力位置を表します。ベクトル配列だけが必要なら `embedBatch(['デプロイ', 'ロールバック'])` を使います。

#### 利用例：テキストのベクトル化

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// 指定されたインストール案内を一つの数値ベクトルに変換する。上流失敗時は元の結果を返す。
const oneResult = await ai.embedding.embedText('Order installation guide')
if (!oneResult.success)
  return oneResult
const one = oneResult.data // number[]
// Install と Refund をまとめてベクトル化し、対応する二つのベクトルを返す。上流失敗時は元の結果を返す。
const batchResult = await ai.embedding.embedBatch(['Install', 'Refund'])
if (!batchResult.success)
  return batchResult
const batch = batchResult.data // vectors in input order
// 同じ入力で完全な埋め込み応答を得る。各項目にベクトルと位置が入り、要求失敗時は元の結果を返す。
const detailedResult = await ai.embedding.embed({ input: ['Install', 'Refund'] })
if (!detailedResult.success)
  return detailedResult
const detailed = detailedResult.data // model, data, usage
```

一つまたは二つの文字列を入力します。数値と次元はモデル依存で、詳細応答の index 0 が Install に対応します。

<a id="knowledge"></a>

### 知識の公開・検索・取消：`ai.knowledge`

本文やファイルから文書の版を公開し、検索・質問します。削除では公開を先に止め、残存ベクトルを repair します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.knowledge.setup(options?)` | コレクションを準備 | `options?: KnowledgeSetupOptions` | `void; collection ready for ingest` | `ai.knowledge.setup()` |
| `ai.knowledge.ingest(input)` | テキスト文書を公開 | `input: KnowledgeIngestInput`。`documentId` と `content` は必須です。`cleanOptions` と `chunkOptions` でこの文書の処理設定を上書きできます。 | `revision` と `cleanupPending` を含む `KnowledgeIngestResult`。整形または分割に失敗すると `KNOWLEDGE_INGEST_FAILED` が返る | `ai.knowledge.ingest({ documentId: "intro", content: "使い始めるには" })` |
| `ai.knowledge.ingestFile(input)` | サーバー上のテキストファイルを取り込む | `input: KnowledgeIngestFileInput`。`filePath` は必須です。文字エンコーディング、文書情報、整形・分割の設定は任意です。 | `KnowledgeIngestResult` | `ai.knowledge.ingestFile({ filePath: "docs/intro.md" })` |
| `ai.knowledge.ingestBatch(inputs, onProgress?)` | 一括取り込み | `inputs: KnowledgeIngestInput[], onProgress?: (progress: KnowledgeIngestBatchProgress) => void` | `KnowledgeIngestBatchResult with per-document outcomes` | `ai.knowledge.ingestBatch(documentInputs, onProgress)` |
| `ai.knowledge.retrieve(query, options?)` | 公開済みの版を検索 | `query: string, options?: KnowledgeRetrieveOptions` | `KnowledgeRetrieveResult` | `ai.knowledge.retrieve("部署说明")` |
| `ai.knowledge.ask(query, options?)` | ナレッジに基づいて回答 | `query: string, options?: KnowledgeAskOptions` | `KnowledgeAskResult` | `ai.knowledge.ask("如何恢复备份？")` |
| `ai.knowledge.findByEntity(entityName, options?)` | エンティティで資料を検索 | `entityName: string, options?: EntityQueryOptions` | `EntityDocumentResult[]` | `ai.knowledge.findByEntity("订单")` |
| `ai.knowledge.listEntities(options?)` | エンティティを一覧表示 | `options?: EntityListOptions` | `KnowledgeEntity[]` | `ai.knowledge.listEntities()` |
| `ai.knowledge.listDocuments(options?)` | 文書を一覧表示 | `options?: KnowledgeDocumentListOptions` | `KnowledgeDocumentInfo[]` | `ai.knowledge.listDocuments()` |
| `ai.knowledge.removeDocument(documentId, options?)` | 文書の公開を取り消す | `documentId: string, options?: KnowledgeDocumentRemoveOptions` | `void; may fail after visibility revocation if cleanup fails` | `ai.knowledge.removeDocument("intro")` |
| `ai.knowledge.repair(options?)` | 残ったベクトルの清掃を再試行 | `options?: KnowledgeRepairOptions` | `KnowledgeRepairResult with progress` | `ai.knowledge.repair({ offset: 0, limit: 100 })` |
| `ai.knowledge.deleteCollection(collection?)` | コレクションの公開を取り消す | `collection?: string` | `void; cleanup tombstone remains` | `ai.knowledge.deleteCollection("retired-manual")` |

##### コレクション・取り込み・検索の引数

取り込みや検索を始める前に、利用するコレクションごとに `setup` を実行します。

| API | 項目 | 動作と既定値 |
| --- | --- | --- |
| `setup` | `collection`、`dimension` | `knowledge.collection` と `knowledge.dimension` を上書きする。既定値は `hai_ai_knowledge` と `1536`。次元は埋め込みモデルに合わせる。既存のベクトルコレクションと次元が異なる場合は `KNOWLEDGE_SETUP_FAILED` を返す |
| `ingest` | `documentId`、`content` | どちらも必須。同じコレクションで ID を再利用すると、その文書の新版が公開される。`content` に元のテキストを渡す |
| `ingest` | `title`、`url`、`metadata` | 引用のタイトルとアドレス、チャンクに付加するメタデータはいずれも任意。たとえば `{ category: 'deployment' }` を `metadata` に保存し、検索時に同じ項目で絞り込む |
| `ingest`、`ingestFile` | `collection`、`enableEntityExtraction` | 既定はナレッジのコレクションとエンティティ抽出の設定。`enableEntityExtraction: false` でも検索用の埋め込みは生成する |
| `ingest`、`ingestFile` | `cleanOptions` | 整形設定を項目ごとに上書きする。既定では字下げを保持する。プレーンテキストの空白を整形するには `normalizeWhitespace: true, trim: true` を渡す |
| `ingest`、`ingestFile` | `chunkOptions` | 指定する場合は `mode` が必須。他の項目はナレッジの設定を上書きする。既定は `markdown`、`maxSize: 1500`、`overlap: 200`。たとえば `{ mode: 'paragraph', maxSize: 100, overlap: 10 }` で重複幅を明示的に小さくし、`overlap < maxSize` を満たす |
| `ingestFile` | `filePath`、`encoding` | Node.js ホスト上にある信頼できるテキストファイルのパスは必須。`encoding` の既定値は `utf-8`。ファイルの本文を取り込み、パスを引用に保存する |
| `ingestFile` | `documentId`、`title`、`metadata` | ID とタイトルはそれぞれファイル名が既定。同名ファイルを別文書として保存するには異なる ID を指定する。メタデータはチャンクに付加する |
| `ingestBatch` | `inputs`、`onProgress` | `ingest` の入力を配列で順番に処理する。任意の同期コールバックは、文書ごとに `completed`、`total`、`currentDocumentId` と、その文書の `result` または `error` を受け取る。コールバックで例外が発生した場合はログに記録し、処理を続ける。文書ごとの失敗は `data.failureCount` と `data.results` で確認する |
| `retrieve`、`ask` | `query`、`collection` | 検索テキストまたは質問は必須。既定のコレクションは `knowledge.collection` |
| `retrieve`、`ask` | `topK`、`minScore`、`enableEntityBoost` | 最大 `topK` 件を返す。既定は `10`。ベクトルスコアの下限を指定できる。エンティティによる加点は既定で有効。`false` を指定するとベクトルスコア順になる |
| `retrieve`、`ask` | `filter` | ベクトル基盤に渡すメタデータ条件。たとえば `{ category: 'deployment' }` で絞り込む。LanceDB はトップレベルの文字列、有限の数値、真偽値、`null` を受け付ける。すべてのキーが一致する必要があり、`null` は明示的な空値に一致する |
| `ask` | `model`、`temperature`、`systemPrompt`、`messages` | モデル、温度、ナレッジ回答用の指示を上書きしたり、会話履歴を渡したりできる。検索した文脈は指示に付加され、今回の質問は過去のメッセージの後に追加される |
| `findByEntity` | `entityName`、`collection`、`type` | 検索名は必須。既定のデータベースストアでは、名前と別名の一部に大小文字を区別せず一致する。種類による絞り込みやコレクションの上書きも可能 |
| `listEntities` | `collection`、`type`、`keyword`、`limit` | すべて任意。既定のデータベースストアは、全コレクションの公開版から取得して名前順に並べる。`keyword` は名前と別名に一致し、`limit` で件数を制限する |
| `listDocuments` | `collection`、`offset`、`limit` | 設定済みのコレクションを使う。既定のストアは `0` から開始し、`limit` を省略すると残りの公開文書を返す。`{ offset: 20, limit: 20 }` は先頭の二十件を飛ばす |
| `removeDocument`、`deleteCollection` | `documentId`、`collection` | `removeDocument` の文書 ID は必須。第二引数の `{ collection }` でコレクションを指定する。`deleteCollection` はコレクション名を直接取る。どちらも既定は `knowledge.collection` |
| `repair` | `collection`、`offset`、`limit` | 設定済みのコレクションを使う。記録のオフセットは既定で `0`。削除済み文書の後処理記録も対象。`limit` の既定値は `100` で、`1–1000` の整数を指定できる |

整形と分割の個別項目は [Datapipe の引数](datapipe.ja.md#call-options)を参照してください。

#### 利用例：知識の公開・検索・取消

ベクトルが存在しても検索対象とは限りません。新しい版の準備、条件付き公開、旧ベクトルの削除を分けます。

![知識の取込み：準備・公開・後片付け](../images/function-ai-knowledge-publication.ja.svg)

公開が成功して初めて現在の検索対象になります。旧データの削除が失敗した場合は cleanupPending を repair で補います。削除では先に可視性を取り消します。残存する古いチャンクを現在の資料として扱いません。

以下の Markdown 文書には字下げしたコード行が含まれます。既定の整形では行頭の四つの空白が保持されるため、`# maintenance note` はコード行に残り、文書全体が一つのチャンクになります。プレーンテキストの空白を整形するには、呼び出し時に `cleanOptions: { normalizeWhitespace: true, trim: true }` を指定します。整形または分割に失敗すると、埋め込みの生成前に取り込みを中止します。失敗結果は元の原因を保持し、公開済みの版は引き続き検索できます。[ナレッジ取り込みの設定](../configuration/ai.ja.md#knowledge)

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// 引数なしで既定の知識コレクションと版の記録を作る。成功時データなし、準備失敗時は取り込まない。
const setupResult = await ai.knowledge.setup()
if (!setupResult.success)
  return setupResult
const restartGuide = '# Restart the service\n\n    # maintenance note\n\nRestart the service after updating configuration.'
// 字下げコードを含む再起動ガイドを demo-intro として取り込む。既定値で一つのチャンクを公開し、整形や分割の失敗時はエラーを返す。
const publishedResult = await ai.knowledge.ingest({ documentId: 'demo-intro', content: restartGuide })
if (!publishedResult.success)
  return publishedResult
const published = publishedResult.data
// 既定コレクションで再起動条件を探し、該当部分と引用を得る。検索失敗時は元の結果を返す。
const matchesResult = await ai.knowledge.retrieve('When should the service restart?')
if (!matchesResult.success)
  return matchesResult
const matches = matchesResult.data
// 同じ再起動の質問に検索結果を用いて回答する。成功時は回答と出典、失敗時は元の結果を返す。
const answerResult = await ai.knowledge.ask('When should the service restart?')
if (!answerResult.success)
  return answerResult
const answer = answerResult.data
// 既定コレクションの表示可能な文書を読む。demo-intro が含まれる。
const documentsResult = await ai.knowledge.listDocuments()
if (!documentsResult.success)
  return documentsResult
const documents = documentsResult.data
// 引数なしで抽出した実体を列挙する。項目は実際の抽出結果による。
const entitiesResult = await ai.knowledge.listEntities()
if (!entitiesResult.success)
  return entitiesResult
const entities = entitiesResult.data
// 実体 service に関連する文書を探す。該当なしなら一覧は空。
const relatedResult = await ai.knowledge.findByEntity('service')
if (!relatedResult.success)
  return relatedResult
const related = relatedResult.data
// 取り込み時の ID で公開版を削除する。成功時データなし、後処理の失敗を扱う。
const removeDocumentResult = await ai.knowledge.removeDocument('demo-intro')
if (!removeDocumentResult.success)
  return removeDocumentResult
// no longer visible to retrieval
// オフセット 0 から最大 100 件の期限切れ一時データや古いベクトルを修復する。修復の進み具合が返る。
const repairedResult = await ai.knowledge.repair({ offset: 0, limit: 100 })
if (!repairedResult.success)
  return repairedResult
const repaired = repairedResult.data // cleanup progress
```

独立したテストコレクションを使います。版・候補・回答・修復進捗は実際のストレージとモデルによります。

#### 利用例：ファイルの取り込みと一括処理の進捗

コレクションを準備し、アプリが管理する `docs/intro.md` を置いた Node.js サービスで実行します。ファイルに文書 ID を指定した後、二つのプレーンテキストの手順を一括で取り込みます。

```ts
// UTF-8 ファイルを読み込んで intro-file を公開する。読み込みや取り込みの失敗時はエラーを返す。
const file = await ai.knowledge.ingestFile({ filePath: 'docs/intro.md', encoding: 'utf-8', documentId: 'intro-file' })
if (!file.success)
  return file

const progress: string[] = []
// 二つの手順を順番に取り込む。コールバックで一件ずつ進捗を記録し、集計で各結果やエラーを受け取る。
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

二件とも処理すると、`progress` に `1/2: startup`、`2/2: backup` の順で記録されます。`failedIds` にはこの一括取り込みで確認が必要な文書 ID が入ります。

<a id="retrieval"></a>

### 検索元の登録と再順位付け：`ai.retrieval`・`ai.rerank`

先にベクトル集合を検索元として登録し、必要に応じて候補を再評価します。

Knowledge が管理する集合を指定すると、組み込みストアは `ai.retrieval` と `ai.rag` に現在公開中の版だけを返します。公開を取り消した集合は、物理ベクトルの削除が残っていても検索結果は空です。通常の集合はベクトルを直接検索します。[ナレッジの公開と検索](#knowledge)を参照してください。

カスタムの `KnowledgeStore` は `collectionExists` と `searchVectors` を使って、有効な集合の公開済み結果を返せます。公開取り消し後も物理集合やベクトルを保持する場合は、任意の `searchManagedVectors` メソッドを実装してください。公開を取り消した集合には空配列を返します。通常のベクトル検索を行えるのは、Knowledge の管理対象になったことがなく `undefined` が返された集合です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.retrieval.addSource(source)` | 検索ソースを登録 | `source: RetrievalSource` | `void` | `ai.retrieval.addSource({ id: "docs", collection: "manual" })` |
| `ai.retrieval.removeSource(sourceId)` | 検索ソースを解除 | `sourceId: string` | `void` | `ai.retrieval.removeSource("docs")` |
| `ai.retrieval.listSources()` | 検索ソースを一覧表示 | 引数なし | `direct Promise<RetrievalSource[]>` | `ai.retrieval.listSources()` |
| `ai.retrieval.retrieve(request)` | ベクトル検索 | `request: RetrievalRequest` | `RetrievalResult` | `ai.retrieval.retrieve({ query: "部署" })` |
| `ai.rerank.rerank(request)` | 文書オブジェクトを再順位付け | `request: RerankRequest` | `RerankResponse with model/results` | `ai.rerank.rerank({ query: "部署", documents: ["配置说明"] })` |
| `ai.rerank.rerankTexts(query, texts, topN?)` | 候補テキストを再順位付け | `query: string, texts: string[], topN?: number` | `RerankItem[] with index/relevanceScore` | `ai.rerank.rerankTexts("部署", ["配置说明"], 1)` |
| `ai.retrieval.sources.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.retrieval.sources.list()` |
| `ai.retrieval.sources.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.retrieval.sources.get("docs")` |
| `ai.retrieval.sources.register(input)` | データベースに項目を登録 | `input: z.input<typeof RetrievalSourceSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.retrieval.sources.register(sourceDefinition)` |
| `ai.retrieval.sources.update(input, expectedVersion?)` | 版を照合して項目を置き換える | `input: z.input<typeof RetrievalSourceSchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.retrieval.sources.update(sourceDefinition, current.version)` |
| `ai.retrieval.sources.remove(id, expectedVersion?)` | データベースの定義を削除 | `id: string, expectedVersion?: string`。最後に読み取った版を指定すると並行更新を検知します。 | `HaiResult<void>` | `ai.retrieval.sources.remove("docs", current.version)` |

##### 検索元・検索・再順位付けの引数

| API またはオブジェクト | 項目 | 動作と既定値 |
| --- | --- | --- |
| `RetrievalSource` | `id`、`collection` | どちらも必須。リクエストは `id` で検索元を選び、`collection` はデータを登録済みのベクトルコレクションを指す |
| `RetrievalSource` | `name`、`url` | 任意の表示名と出典アドレス。ベクトルレコードにタイトルやアドレスがない場合は、引用にこの値を使用する |
| `RetrievalSource` | `topK`、`minScore`、`filter` | 検索元ごとの候補数は既定で `5`。類似度の下限と、ベクトル基盤が扱えるメタデータ条件を指定できる。例は `{ category: 'deployment' }` |
| `retrieve` | `query`、`sources` | 検索テキストは必須。検索元 ID の配列 `['docs']` などを指定できる。省略時と `[]` は登録済みのすべての検索元を検索する |
| `retrieve` | `topK`、`minScore` | `topK` は各検索元の候補数と統合結果の上限を設定する。省略時は検索元ごとの指定値または `5` を使い、統合結果は最大 `10` 件。`minScore` は検索元の類似度下限を上書きする |
| `retrieve` | `enableRerank`、`rerankModel` | 既定はベクトルスコア順。`enableRerank: true` で初期化済みの再順位付けを使用し、モデルも指定できる。利用できない場合や失敗時はベクトルスコアを使う |
| `rerank` | `query`、`documents` | どちらも必須。候補の文字列配列を渡す。業務上の文書 ID を保持するには `{ text, id? }` の配列を渡す |
| `rerank` | `model`、`topN`、`returnDocuments` | 既定は設定済みの再順位付けモデル。`topN` で件数を制限し、省略時は全候補を要求する。`returnDocuments` は既定で `false`。`true` で本文も返す |
| `rerankTexts` | `query`、`texts`、`topN` | 検索テキストと候補の文字列配列は必須。結果件数は任意。`topN: 1` は最上位の一件を要求する |
| `sources.update`、`sources.remove` | `expectedVersion` | `sources.get` で最後に取得したデータベース定義の版を指定する。指定した版が一致しない場合は競合エラーになる |

#### 利用例：検索元の登録と再順位付け

埋め込み次元と一致する登録済み manual 集合を準備して docs を登録。スコアはバックエンド依存で、取得元の削除は文書を消しません。

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// manual ベクトルコレクションを参照する docs を登録する。成功時データなし、ID 重複は失敗。
const addSourceResult = await ai.retrieval.addSource({ id: 'docs', collection: 'manual' })
if (!addSourceResult.success)
  return addSourceResult
try {
  // 引数なしで検索ソースの配列を読む。今は docs が含まれる。
  const sources = await ai.retrieval.listSources() // direct RetrievalSource[]
  // docs に絞って deployment の候補を最大五件取得する。引用を含み、ソースや検索の失敗時は元の結果を返す。
  const foundResult = await ai.retrieval.retrieve({ query: 'deployment', sources: ['docs'], topK: 5 })
  if (!foundResult.success)
    return foundResult
  const found = foundResult.data
  // 二つの文書を deployment との関連度で並べ替える。順位とスコアが返り、失敗時は元の結果を返す。
  const rankedResult = await ai.rerank.rerank({ query: 'deployment', documents: ['Deployment guide', 'Refund policy'] })
  if (!rankedResult.success)
    return rankedResult
  const ranked = rankedResult.data
  // 同じ二つのテキストを並べ替え、最上位の一件だけを返す。
  const textsResult = await ai.rerank.rerankTexts('deployment', ['Deployment guide', 'Refund policy'], 1)
  if (!textsResult.success)
    return textsResult
  const texts = textsResult.data
  // found has source candidates; ranked/texts carry original indexes and relevance scores.
}
finally {
  // この例で登録した docs を削除する。成功時データなし、ソースがなければ失敗。
  const removeSourceResult = await ai.retrieval.removeSource('docs')
  if (!removeSourceResult.success)
    return removeSourceResult
}
```

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_retrieval_sources(definition: Parameters<typeof ai.retrieval.sources.register>[0]) {
  // 渡された検索ソース定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.retrieval.sources.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB の検索ソース一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.retrieval.sources.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID で検索ソース定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.retrieval.sources.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID の検索ソース定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.retrieval.sources.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例の検索ソース項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.retrieval.sources.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="rag"></a>

### 出典付きで回答する：`ai.rag`

質問と登録済み出典を RAG に渡し、引用を回答と一緒に保ち、ストリームはイベントごとに読みます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.rag.query(query, options?)` | 検索した資料を根拠に回答する | `query: string, options?: RagOptions` | `Promise<HaiResult<RagResult>>`。成功時は回答、文脈、出典が含まれます。 | `ai.rag.query("デプロイ方法は？", { sources: ["docs"] })` |
| `ai.rag.queryStream(query, options?)` | 出典付きの回答をストリーミングする | `query: string, options?: RagOptions` | `AsyncIterable<RagStreamEvent>`。`context` イベントに出典が含まれます。検索や生成に失敗した場合、反復処理は例外で終了することがあります。 | `ai.rag.queryStream("デプロイ方法は？", { sources: ["docs"] })` |

##### 質問と `RagOptions`

どちらのメソッドも、必須の `query` 文字列と任意の `options` オブジェクトを受け取ります。

| オプション | 動作と既定値 |
| --- | --- |
| `sources` | 検索元 ID の配列。省略時と `[]` は登録済みのすべての検索元を検索する。デプロイ資料だけを検索する場合は、アプリで利用を許可した `['docs']` を渡す |
| `topK`、`minScore` | `topK` は既定で `5`。検索元ごとの候補数と回答に渡す文脈の合計件数を制限する。`minScore` は検索元の類似度下限を上書きし、省略時は検索元の設定を使う |
| `enableRerank`、`rerankModel` | `true` で初期化済みの再順位付けを使用し、必要に応じてモデルを指定する。既定はベクトルスコア順 |
| `model`、`temperature` | 回答モデルとサンプリング温度を上書きできる。省略時は LLM 設定を使う。たとえば `temperature: 0.2` でサンプリングのばらつきを抑える |
| `systemPrompt`、`messages` | 出典に基づいて回答する既定の指示は `systemPrompt` で置き換えられ、検索した文脈は引き続き付加される。`messages` には過去のメッセージを渡す。現在の `query` はその後に追加される |
| `formatContext` | 検索結果 `RagContextItem[]` を、モデルに渡す文字列に変換する。既定は出典付きの番号リスト。たとえば `items => items.map(item => item.content).join('\n\n')` なら、抜粋の本文だけをプロンプトに渡す |
| `objectId`、`sessionId` | 内部 LLM の履歴用に、サーバーで決定した主体 ID とセッション ID を渡す。主体 ID があり履歴保存が有効な場合、セッション ID を省略すると `default` を使用する |
| `enablePersist` | 既定では内部 LLM による履歴保存を許可する。アプリがこのターンを記録済みの場合は `false` を渡す |
| `signal` | 任意のリクエスト `AbortSignal`。LLM の生成段階を中止する |

#### 利用例：公開済みの配送ポリシーを引用する

専用のテストコレクションで実行します。設定で埋め込みモデルと `shipping-docs` ソースを登録し、テストアプリに利用を許可します。 [ナレッジと検索の設定](../configuration/ai.ja.md#knowledge)

```ts
import { ai } from '@h-ai/ai'

export async function answerShippingQuestion() {
  // テストストアに設定済みのコレクションを作ります。準備に失敗したら終了します。
  const setup = await ai.knowledge.setup()
  if (!setup.success)
    return setup

  // 配送ポリシーを公開します。クライアントは title と url で出典を表示できます。
  const published = await ai.knowledge.ingest({
    documentId: 'shipping-policy',
    title: 'Shipping policy',
    url: 'https://orders.example.com/help/shipping',
    content: 'Express delivery takes two business days.',
  })
  if (!published.success)
    return published

  // 許可済みのソースから検索して回答を生成します。成功時は本文と出典を返します。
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

成功すると回答と出典配列が返ります。出典に `shipping-policy` と設定済みのソースコレクションがあることを確認します。文言はモデルによって変わります。画面は `title` と `url` を出典表示に使えます。 [検索結果の構造](../data/ai.ja.md#api-payloads)

#### 利用例：出典付きで回答する

```ts
// アプリの非同期業務関数内の断片です。失敗結果は呼び出し元へ返します。
// docs からデプロイ情報を検索してモデルに渡す。成功時は回答・文脈・引用、検索・生成失敗時は元の結果を返す。
const answerResult = await ai.rag.query('How do I deploy?', { sources: ['docs'] })
if (!answerResult.success)
  return answerResult
const answer = answerResult.data
// answer には回答、文脈、出典、質問、モデル名が含まれる。
// 同じ質問を docs でストリーム検索し、検索文脈、テキスト差分、終了イベントを順に受け取る。
for await (const event of ai.rag.queryStream('How do I deploy?', { sources: ['docs'] })) {
  // context イベントの event.citations を保存し、delta のテキストを表示し、done で回答を確定する。
}
```

docs を登録・許可済みにします。文言は変わり、引用は実際の取得内容です。途中失敗を完成した成功回答にしません。

<a id="reasoning"></a>

### 複数段階の推論：`ai.reasoning`

複雑な作業に推論要求を使い、最終結果かイベントを読みます。ツール権限は引き続きホストで管理します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.reasoning.run(query, options?)` | 複数ステップの推論を実行 | `query: string, options?: ReasoningOptions` | `ReasoningResult` | `ai.reasoning.run("审查方案", { strategy: "cot" })` |
| `ai.reasoning.runStream(query, options?)` | 推論の進捗を取得 | `query: string, options?: ReasoningOptions` | `AsyncIterable<ReasoningStreamEvent>` | `ai.reasoning.runStream("审查方案", { strategy: "react" })` |

##### 推論オプション

| 項目 | 既定値と用途 |
| --- | --- |
| `query`、`options.strategy`、`maxRounds` | 質問文字列は必須。既定の戦略は `react`。一回生成の `cot`、計画後に実行する `plan-execute` も選べる。反復上限は既定 10 |
| `model`、`planModel`、`executeModel` | 推論モデルを上書きできる。計画と実行のモデルは `plan-execute` のみ有効で、`model`、該当段階のモデル、推論モデルの順に代替する |
| `systemPrompt`、`messages`、`temperature` | 戦略のプロンプトを上書きし、質問前に履歴を挿入し、サンプリング温度を設定できる |
| `objectId`、`sessionId`、`enablePersist` | 任意の信頼済み主体とセッション。内部 LLM の記録は既定で許可され、コンテキストで保存済みなら無効にできる |
| `tools`、`signal` | `react` と `plan-execute` は認可済みツールレジストリを使える。信号で待機と生成を取り消す |

`{ strategy: 'cot', enablePersist: false }` では一回の戦略呼び出しを実行し、成功すると生成結果を返します。この例ではツールレジストリは不要です。

#### 利用例：2 つの配送日数を比べる

設定済みの推論モデルで配送日数を比較します。`cot` はモデルに計算を依頼する方式です。

```ts
import { ai } from '@h-ai/ai'

export async function compareDeliveryDates() {
  // 計算問題と戦略を渡します。応答、またはモデルや戦略のエラーが返ります。
  const result = await ai.reasoning.run(
    'Express takes 2 business days and standard takes 5. How many business days earlier does express arrive?',
    { strategy: 'cot', enablePersist: false },
  )
  if (!result.success)
    return result
  return result.data.answer
}
```

画面に回答を表示できます。速達が 3 営業日早いことが期待されます。ストリームでは反復中のエラーを処理します。

<a id="audio"></a>

### 音声の文字起こしと合成：`ai.audio`

モデル能力を確認して一括・ストリームを選びます。WebSocket はサーバー発行の短期 ticket で認証します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.audio.transcribe(request)` | 音声全体を文字起こし | `request: TranscriptionRequest` | `TranscriptionResult: text, language?, segments?` | `ai.audio.transcribe({ audio: { data: wavBytes, format: "wav" } })` |
| `ai.audio.transcribeStream(request)` | 音声をストリームで文字起こし | `request: TranscriptionStreamRequest`。音声全体または音声チャンクのストリームを渡します。 | `AsyncIterable<TranscriptionEvent>` | `ai.audio.transcribeStream(transcriptionInput)` |
| `ai.serializePlayableAudio(audio)` | `AudioContent` を再生用データに変換 | WAV と MP3 は直接エンコード。PCM16 は正整数の `sampleRate`、1 または 2 の `channels`（既定 1）、`2 × channels` の倍数のバイト数が必要 | 同期の `HaiResult<PlayableAudio>` に `audioBase64`、`mimeType`、`format` を格納。PCM16 は WAV に変換。失敗時は `AUDIO_UNSUPPORTED_INPUT` または `AUDIO_INVALID_REQUEST` | `ai.serializePlayableAudio({ data: new Uint8Array(320), format: "pcm16", sampleRate: 16000 })` |
| `ai.audio.synthesize(request)` | 音声全体を合成 | `request: SynthesisRequest` | `HaiResult<SynthesisResult>`。音声のバイト列と形式、および任意のサンプル情報、`durationMs`、生成メタデータ | `ai.audio.synthesize({ text: "你好" })` |
| `ai.audio.synthesizeStream(request)` | 区間ごとに音声を合成 | `request: SynthesisStreamRequest`。`{ id, text }` の一つの区間、または同じ形の区間を返す非同期イテラブルを渡します。 | `AsyncIterable<SynthesisEvent>` | `ai.audio.synthesizeStream(synthesisInput)` |
| `ai.audio.getCapabilities(request)` | 現在のモデル一覧から機能を確認 | `request: AudioCapabilitiesRequest`。`operation` は `transcribe` または `synthesize` を選び、モデルは省略できます。 | `Promise<HaiResult<AudioModelCapabilities>>`。モデルサービスを呼び出さず、統合した一覧を参照します | `await ai.audio.getCapabilities({ operation: "synthesize" })` |
| `ai.audio.models.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.audio.models.list()` |
| `ai.audio.models.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.audio.models.get("speech")` |
| `ai.audio.models.register(input)` | データベースに項目を登録 | `input: z.input<typeof AudioModelEntrySchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.audio.models.register(audioModelDefinition)` |
| `ai.audio.models.update(input, expectedVersion?)` | 版を照合して項目を置き換える | `input: z.input<typeof AudioModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.audio.models.update(audioModelDefinition, current.version)` |
| `ai.audio.models.remove(id, expectedVersion?)` | データベースの項目を削除 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.audio.models.remove("speech", current.version)` |

##### 認識・合成・機能照会の項目

| 入力オブジェクト | 項目 | 必須条件、既定値、条件 |
| --- | --- | --- |
| `AudioContent`、`AudioInputStream` | `data` または `chunks`、`format`、`sampleRate`、`channels` | バイト列または非同期バイトストリームと形式が必須。形式は `pcm16/wav/mp3/opus`。ストリームと生 PCM にはサンプルレート（Hz）が必須。チャンネルは 1 または 2 で既定は 1 |
| `TranscriptionOptions` | `language`、`contextHints`、`timestampGranularities`、`vad` | 言語ヒント、用語、時間情報の粒度、音声区間検出は任意。言語は省略時にモデルが判定する。粒度は `segment` または `word`。対応はモデルごとに確認する |
| `SynthesisRequest`、`SynthesisStreamRequest` | `text` | 一括合成は文字列、ストリームは `{ id, text }` またはその非同期列を受け取る。ID が音声イベントの対応付けに使われる |
| `SynthesisOptions` | `language`、`voice`、`speakerReference`、`styleReference`、`styleStrength`、`instruction` | 言語、音色、話者とスタイルの参照、強度、指示は任意。参照は `audio` と任意の `transcript/language` を持つ。強度は 0〜1、音色は省略時にモデルの既定値 |
| `SynthesisOptions` | `speed`、`format`、`sampleRate` | 速度は倍率で 1 が標準。形式は省略時にモデルの既定値。任意のサンプルレートの単位は Hz |
| 一括合成のみ | `targetDurationMs`、`durationToleranceMs` | 目標時間は正の整数ミリ秒。許容差は非負の整数ミリ秒で目標時間が必要。目標時間と `speed` は同時指定不可で、モデルの対応が必要 |
| 認識・合成オプション | `model`、`strictCapabilities`、`signal` | モデルの省略時は操作別の設定を使う。厳格モードは既定で無効。有効時は非対応の高度な機能を要求すると送信前に失敗する。信号で取消可能 |
| `AudioCapabilitiesRequest` と `models` リソース | `operation`、`model`、定義と版 | 照会では `transcribe` または `synthesize` を選び、モデルを指定できる。登録・更新項目は [AI の設定](../configuration/ai.ja.md)を参照。版はモデル一覧から取得した値 |
| `ai.blobToWav` | Convert browser audio | `blob: Blob, options?: AudioWavOptions` | `Promise<Blob>`, audio/wav; rejects on invalid input | `ai.blobToWav(blob, { maxDurationSeconds: 30 })` |
| `ai.createAudioRecorder` | Manage microphone recording | `audio?, encoding?, timesliceMs?, maxDurationSeconds?, maxInputBytes?, onStop, onError?` | Browser recorder with `start/stop/snapshot/close` | `ai.createAudioRecorder({ onStop })` |

準備済みの音声で `{ timestampGranularities: ['word'], strictCapabilities: true }` を指定します。対応モデルでは単語の開始・終了時刻をミリ秒で取得でき、非対応モデルでは送信前に機能エラーが返ります。

#### 利用例：合成した音声を文字起こしする

初期化済みの Node サービスで `speech-out` と `speech-in` を使い、配送通知を試します。各モデルが WAV の合成、文字起こしにそれぞれ対応している必要があります。 [音声モデルの設定](../configuration/ai.ja.md#media)

```ts
import { ai } from '@h-ai/ai'

export async function voiceRoundTrip() {
  // 音声合成の能力を照会します。カタログを読み、モデルが登録済みであることを確認します。
  const capabilities = await ai.audio.getCapabilities({ operation: 'synthesize', model: 'speech-out' })
  if (!capabilities.success)
    return capabilities

  // 設定済みのモデルでテスト文を WAV にします。
  const speech = await ai.audio.synthesize({
    text: 'Your order has shipped.',
    model: 'speech-out',
    format: 'wav',
  })
  if (!speech.success)
    return speech

  // 生成した WAV で文字起こしを確認し、テキストまたはプロバイダーのエラーを返します。
  return ai.audio.transcribe({
    audio: speech.data,
    model: 'speech-in',
  })
}
```

`success` を確認し、`data.text` を読み取ります。意味が入力と一致することを確認します。大文字・小文字や句読点はモデルによって変わります。ブラウザーの録音や継続入力は以下の手順を参照してください。

#### 利用例：音声の文字起こしと合成

ASR は実音声、TTS は本文から文字起こし・形式付き音声を得ます。ストリームは断片ごとに読み、モデルは同じ名前で管理します。

Node の `audio.maxAudioBytes` は、文字起こしストリームで受け取る音声の累計バイト数に適用されます。`audio.maxStreamDurationMs` には、次の音声チャンクや合成テキストを待つ時間も含まれます。

Qwen と Doubao の一括処理では、プロバイダーの応答を待つ時間もモデルの `timeout` に含まれます。プロバイダーがリクエストを拒否すると `AUDIO_UPSTREAM_ERROR` が返ります。IndexTTS がセグメントを一括合成する場合、`segment_started` は応答に含まれる実際のサンプルレートとチャンネル数を通知します。[モデルサービス](../../../packages/ai/models/README.md)

ブラウザークライアントの `transcribeStream` に音声全体を渡すと、バッファーを使って文字起こしし、最終結果を一件返します。チャンクの非同期ストリームを渡すと WebSocket に継続して送信します。文字起こしの `timestampGranularities`、`vad`、`strictCapabilities`、合成の `language`、`speakerReference`、`styleReference`、`styleStrength`、`speed`、`strictCapabilities`、`targetDurationMs`、`durationToleranceMs` を指定すると、チケット発行を要求する前に `AUDIO_UNSUPPORTED_INPUT` が発生します。高度な音声オプションはアプリケーションのサーバーで Node API を使って処理します。

合成に成功した `speech.data` を `ai.serializePlayableAudio(speech.data)` に渡すと、`HaiResult<PlayableAudio>` が返ります。Node 側で PCM16 に WAV ヘッダーを付け、WAV または MP3 のバイト列を Base64 化します。戻り値の `mimeType` と `audioBase64` をブラウザーに返します。PCM のメタデータや音声形式が対象外なら失敗を返します。

<a id="browser-recording"></a>

#### 利用例：ブラウザーで録音して音声を変換する

ユーザー操作からマイクへのアクセスを要求します。録音中の `snapshot()` で文字起こしするか、`onStop` に完全な録音が届いてから処理できます。取り消しや画面の破棄時は `close()` でトラックを解放し、録音を破棄します。

```ts
import { ai } from '@h-ai/ai/client'

function setupRecording(onReady: (wav: Blob) => void, onError: (error: unknown) => void) {
  // 30 秒と 1 MiB の制限付きで録音セッションを作ります。開始時にマイクへアクセスします。
  const recorder = ai.createAudioRecorder({
    maxDurationSeconds: 30,
    maxInputBytes: 1_048_576,
    onError,
    onStop(recorded) {
      // 録音全体をモノラル PCM16 に変換します。最後のデータが遅れた場合は 30 秒に切り詰めます。
      void ai.blobToWav(recorded, { maxInputBytes: 1_048_576, maxDurationSeconds: 30, overflow: 'truncate' })
        .then(onReady, onError)
    },
  })
  return {
    // マイクへのアクセスを要求して録音します。拒否されると Promise が失敗します。
    start: () => recorder.start(),
    // 正常終了すると onStop に最後のデータを含む録音が届きます。
    stop: () => recorder.stop(),
    // キャンセルやアンマウント時に録音を破棄し、マイクを解放します。
    cancel: () => recorder.close(),
  }
}
```

Blob のサイズはデコード前に、時間はデコード後に確認します。既定のサンプリングレートは 16000 Hz です。8000 Hz は `ai.blobToWav(recorded, { sampleRate: 8000 })` で指定します。時間を超えた場合の既定値はエラーです。`overflow: "truncate"` を指定すると先頭部分を保持します。サーバーでもアップロード済み音声を検証します。

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_audio_models(definition: Parameters<typeof ai.audio.models.register>[0]) {
  // 渡された音声モデル定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.audio.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB の音声モデル一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.audio.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID で音声モデル定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.audio.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID の音声モデル定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.audio.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例の音声モデル項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.audio.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

#### 利用例：音声モデルを選び WAV を文字起こしする

```ts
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

const caps = await ai.audio.getCapabilities({ operation: 'synthesize', model: 'tts' })
if (caps.success && caps.data.synthesize?.streamingAudioOutput) {  }
```

```ts
import { ai } from '@h-ai/ai'
import type { AudioContent } from '@h-ai/ai'

async function transcribeFile(wavBytes: Uint8Array) {
  return ai.audio.transcribe({
    audio: { data: wavBytes, format: 'wav' },
    language: 'zh',
    contextHints: ['固有名詞'],
    timestampGranularities: ['segment', 'word'],
    vad: true,
    model: 'whisper',
  })
}

async function cloneVoice(speakerWav: AudioContent, styleWav: AudioContent) {
  return ai.audio.synthesize({
    text: '午後 3 時に出発します。', language: 'zh', model: 'indextts',
    speakerReference: { audio: speakerWav, language: 'ja' },
    styleReference: { audio: styleWav },
    styleStrength: 0.8,
    targetDurationMs: 3280,
    durationToleranceMs: 120,
  })
}
```

#### 利用例：リアルタイムの文字起こしと合成イベントを処理する

```ts
import { ai } from '@h-ai/ai'
import type { SynthesisEvent, TranscriptionEvent } from '@h-ai/ai'

async function readMicrophone(
  chunks: AsyncIterable<Uint8Array>,
  onEvent: (event: TranscriptionEvent) => Promise<void>,
  signal: AbortSignal,
) {
  for await (const event of ai.audio.transcribeStream({
    audio: { chunks, format: 'pcm16', sampleRate: 16000, channels: 1 }, signal,
  })) {
    await onEvent(event)
  }
}

async function streamSpeech(onEvent: (event: SynthesisEvent) => Promise<void>, signal: AbortSignal) {
  for await (const event of ai.audio.synthesizeStream({
    text: { id: 'answer-1', text: 'インタビューへようこそ。' },
    voice: 'Cherry', instruction: '明るい口調で', signal,
  })) {
    await onEvent(event)
  }
}
```

#### 利用例：サーバーで試聴用の音声を作る

```ts
import { ai } from '@h-ai/ai'

export async function createPreviewAudio(text: string) {
  const synthesized = await ai.audio.synthesize({ text, voice: 'Cherry' })
  if (!synthesized.success)
    return synthesized
  return ai.serializePlayableAudio(synthesized.data)
}
```

<a id="images"></a>

### 画像の生成とモデル管理：`ai.image`

プロンプトと設定済みモデルで画像を作り、URL/Base64 は方式と要求の設定に従います。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.image.generate(request)` | 参照画像を使って生成 | `request: GenerateImageRequest` | `{ images: GeneratedImage[] } with bytes/MIME` | `ai.image.generate({ prompt: "一座灯塔" })` |
| `ai.image.models.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.image.models.list()` |
| `ai.image.models.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.image.models.get("poster")` |
| `ai.image.models.register(input)` | データベースに項目を登録 | `input: z.input<typeof ImageModelEntrySchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.image.models.register(imageModelDefinition)` |
| `ai.image.models.update(input, expectedVersion?)` | 版を照合して項目を置き換える | `input: z.input<typeof ImageModelEntrySchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.image.models.update(imageModelDefinition, current.version)` |
| `ai.image.models.remove(id, expectedVersion?)` | データベースの項目を削除 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.image.models.remove("poster", current.version)` |

##### 画像リクエストの項目

| 項目 | 必須条件、既定値、条件 |
| --- | --- |
| `prompt`、`model` | 説明テキストは必須。モデルを省略すると画像生成設定を使用する |
| `size` | 任意の `{ width, height }`。正の整数ピクセルで、対応サイズはモデルによる。省略するとモデルが選ぶ |
| `referenceImages` | 任意の配列。各画像に空でない `data: Uint8Array` と `image/*` の MIME 型を渡す。枚数とバイト数の上限は [AI の設定](../configuration/ai.ja.md)を参照し、既定は 4 枚、各 20 MiB |
| `signal` | プロバイダー要求と画像ダウンロードを取り消す。モデルのタイムアウトが操作全体を制限する |
| `models` の定義・ID・版 | 画像モデルの設定項目を使って登録・置換する。取得・削除は ID、更新・削除では直前のデータベース版を条件にできる |

対応モデルに `{ prompt: '白黒の線画の灯台', size: { width: 1024, height: 1024 } }` を渡すと、成功結果に生成した画像のバイト列と MIME 型が含まれます。

成功時の JSON 応答は、Base64 化した画像の最大枚数分と 64 KiB のメタデータ枠まで読み取ります。Node の文字列長の上限も適用されます。復号後に枚数と各画像のバイト数を確認します。エラー応答の読み取り上限は 64 KiB です。

#### 利用例：荷物のイラストを生成する

`pictures` を登録してプロバイダーのキーを設定し、サンプルの画像サイズに対応していることを確認します。 [画像モデルの設定](../configuration/ai.ja.md#media)

```ts
import { ai } from '@h-ai/ai'

export async function drawParcel() {
  // 設定済みモデルで 1 枚生成します。失敗を返し、成功時はアプリが表示または保存します。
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

成功時は `data.images` のバイト列と MIME でプレビューを表示するか、アプリのファイルサービスに保存します。入出力の上限を超えた場合はエラーを処理します。

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_image_models(definition: Parameters<typeof ai.image.models.register>[0]) {
  // 渡された画像モデル定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.image.models.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB の画像モデル一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.image.models.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID で画像モデル定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.image.models.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID の画像モデル定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.image.models.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例の画像モデル項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.image.models.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

#### 利用例：プロンプトから画像を生成する

```ts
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
  return ai.image.generate({
    prompt: 'オープンソースのフレームワークを作るロボット',
    size: { width: 1024, height: 1024 },
    referenceImages: [{ data: referenceBytes, mimeType: 'image/png' }],
  })
}
```

<a id="mcp"></a>

### MCP の公開と呼び出し：`ai.mcp`

ローカル登録と遠隔サービスを区別し、現在の主体で毎回認可します。

`ai.createMcpServer(info)` は Node 上で独立した MCP SDK サーバーを作成します。`name` と必要に応じて `version` を指定してツールを登録し、`new ai.StdioServerTransport()` などのトランスポートに接続します。サーバーは独自のツール登録を持ちます。ホスト終了時に閉じます。 [独立サーバーの接続例（中国語）](ai.md#mcp)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.createMcpServer(options)` | Node で独立した MCP SDK サーバーを作成 | `McpServerOptions.name` は必須、`version` は既定 `"1.0.0"` | `McpServer` を直接返す。ツールを登録して transport を接続し、終了時に `server.close()` を呼ぶ | `ai.createMcpServer({ name: "reports" })` |
| `ai.mcp.registerTool(definition, handler)` | プロセス内ツールを登録 | `definition: MCPToolDefinition, handler: MCPToolHandler<TInput, TOutput>` | `void` | `ai.mcp.registerTool(mcpToolDefinition, toolHandler)` |
| `ai.mcp.registerResource(resource, handler)` | リソースを登録 | `resource: MCPResource, handler: () => Promise<MCPResourceContent>` | `void` | `ai.mcp.registerResource(resourceDefinition, readContent)` |
| `ai.mcp.registerPrompt(prompt, handler)` | プロンプトを登録 | `prompt: MCPPrompt, handler: (args: Record<string, string>) => Promise<MCPPromptMessage[]>` | `void` | `ai.mcp.registerPrompt(promptDefinition, buildMessages)` |
| `ai.mcp.callTool(name, args, context?)` | 登録済みツールを呼び出す | `name: string, args: unknown, context?: MCPContext`。`args` には登録済みツールの入力仕様に従う値を渡します。 | `unknown tool result` | `ai.mcp.callTool("search", { query: "配置" })` |
| `ai.mcp.readResource(uri)` | リソースを読み込む | `uri: string` | `MCPResourceContent with exactly text or blob` | `ai.mcp.readResource("docs://intro")` |
| `ai.mcp.getPrompt(name, args)` | プロンプトを構築 | `name: string, args: Record<string, string>` | `MCPPromptMessage[]` | `ai.mcp.getPrompt("review", { topic: "API" })` |
| `ai.mcp.services.invoke(request, authorization)` | 許可された遠隔ツールを呼び出す | `request: MCPServiceRequest, authorization: MCPServiceAuthorization`。リクエストと、サーバーで確認した主体および認可コールバックを渡します。 | `HaiResult<CallToolResult>` | `ai.mcp.services.invoke(request, authorization)` |
| `ai.mcp.services.createBroker(options)` | ACP セッションにツールの入口を追加 | `options: MCPServiceBrokerOptions`。固定 URL とリクエストごとの認可コールバックを指定します。 | `HaiResult<MCPServiceBroker>` | `ai.mcp.services.createBroker(brokerOptions)` |
| `ai.mcp.servers.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.mcp.servers.list()` |
| `ai.mcp.servers.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.mcp.servers.get("tools")` |
| `ai.mcp.servers.register(input)` | データベースに項目を登録 | `input: z.input<typeof MCPExternalServerSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.mcp.servers.register(mcpServerDefinition)` |
| `ai.mcp.servers.update(input, expectedVersion?)` | 版を照合して項目を置き換える | `input: z.input<typeof MCPExternalServerSchema>, expectedVersion?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.mcp.servers.update(mcpServerDefinition, current.version)` |
| `ai.mcp.servers.remove(id, expectedVersion?)` | データベースの項目を削除 | `id: string, expectedVersion?: string` | `HaiResult<void>; external files/services are retained` | `ai.mcp.servers.remove("tools", current.version)` |

##### MCP の登録と呼び出し引数

| 入力オブジェクトまたはメソッド | 項目 | 既定値、条件、結果 |
| --- | --- | --- |
| `MCPToolDefinition` | `name`、`description`、`inputSchema` | すべて必須。一意の名前と JSON Schema を指定する。ハンドラーの実行前に `args` がスキーマで検証される |
| `registerTool` | `handler(input, context)` | 必須。検証済みの入力とコンテキストを受け取り、値または Promise を返す。失敗はツールエラーになる |
| `MCPContext` | `requestId`、`clientInfo`、`metadata` | すべて任意。リクエスト ID の省略時は UUID が生成される。クライアント情報の `name` と `version`、アプリの補足メタデータを渡せる |
| `MCPResource` | `uri`、`name`、`description`、`mimeType` | URI と名称が必須。説明と MIME 型は任意。`readResource` は登録済み URI で選択し、引数なしのハンドラーから URI と `text` または Base64 の `blob` を受け取る |
| `MCPPrompt` | `name`、`description`、`arguments` | 名前は必須。任意の引数を `{ name, description?, required? }` の配列で宣言できる。`required` の既定は `false` |
| `getPrompt` | `name`、`args` | 登録名と文字列のマップを渡す。必須項目はオブジェクト自身のプロパティであること。検証後にハンドラーがプロンプトメッセージを組み立てる |
| `MCPServiceRequest` | `serviceId`、`tool`、`arguments` | サービス ID とツール名は必須。任意の引数はリモートツールの定義に従う。接続先と認証設定はサーバー側の一覧から取得する |
| `MCPServiceAuthorization` | `principal`、`authorize`、`taskId`、`signal` | 主体には信頼済みの `tenantId` と `userId` が必要。コールバックが主体、リクエスト、取消信号を受け取って認可する。任意のタスク ID はサーバーで紐付け、`signal` で待機を取り消せる |
| `MCPServiceBrokerOptions` | `url`、`authorize` | どちらも必須。実行環境から到達できる固定エンドポイントを指定する。コールバックは呼び出しごとに主体、ツール、実引数、タスク ID を確認する |
| `servers.register/update/remove` | サーバー入力、`id`、`expectedVersion` | サーバー項目は [AI の設定](../configuration/ai.ja.md)を参照。`get` は ID で取得する。更新と削除では直近のデータベース版を並行更新の条件にできる |

`explain` に `arguments: [{ name: 'topic', required: true }]` を設定すると、`getPrompt('explain', { topic: 'キャッシュ' })` はハンドラーに題材を渡し、メッセージを生成します。`{}` ではハンドラー実行前に引数エラーが返ります。

#### 利用例：MCP の公開と呼び出し

問い合わせ対応アプリでは、サーバープロセス内で注文の配送状況と配送ポリシーを取得し、状況を説明するプロンプトを組み立てられます。[クイックスタート](#quick-start)に従って AI を初期化してください。以下ではアプリが取得した注文を `order-42`、配送ポリシーをコード内のテキストで表します。

```ts
import { ai } from '@h-ai/ai'

const order = { id: 'order-42', status: 'shipped' }
const policyUri = 'docs://shipping/policy'

// 注文検索ツールを登録する。入力スキーマをコンパイルできない場合はセットアップを中止する。
const tool = ai.mcp.registerTool({
  name: 'order_status',
  description: 'サンプル注文の配送状況を調べる',
  inputSchema: {
    type: 'object',
    properties: { orderId: { type: 'string', enum: [order.id] } },
    required: ['orderId'],
  },
}, (input: { orderId: string }) => ({ orderId: input.orderId, status: order.status }))
if (!tool.success) throw new Error(tool.error.message)

// 配送ポリシーを登録する。読み込み処理は登録した URI に対応するプレーンテキストを返す。
const resource = ai.mcp.registerResource({ uri: policyUri, name: '配送ポリシー' }, async () => ({
  uri: policyUri,
  mimeType: 'text/plain',
  text: '発送後は配送状況を追跡できます。',
}))
if (!resource.success) throw new Error(resource.error.message)

// orderId が必須のプロンプトを登録する。ハンドラーはテキストメッセージを1件返す。
const prompt = ai.mcp.registerPrompt({
  name: 'explain_shipping',
  arguments: [{ name: 'orderId', required: true }],
}, async ({ orderId }) => [{ role: 'user', content: { type: 'text', text: `${orderId} の配送状況を説明してください。` } }])
if (!prompt.success) throw new Error(prompt.error.message)

// order-42 の配送状況を取得する。入力の検証に失敗した場合はハンドラーを実行しない。
const status = await ai.mcp.callTool('order_status', { orderId: order.id })
if (!status.success) throw new Error(status.error.message)
// 登録した URI で配送ポリシーを読み込む。取得できない場合はエラーが返る。
const policy = await ai.mcp.readResource(policyUri)
if (!policy.success) throw new Error(policy.error.message)
// 同じ注文番号でプロンプトを生成する。orderId がない場合はハンドラーの実行前に失敗する。
const messages = await ai.mcp.getPrompt('explain_shipping', { orderId: order.id })
if (!messages.success) throw new Error(messages.error.message)
```

`status.data` は `{ orderId: 'order-42', status: 'shipped' }`、`policy.data.text` は配送ポリシーの本文です。`messages.data` には `order-42` に関するユーザーメッセージが1件入ります。アプリでは配送状況とポリシーを表示し、処理の流れに合わせてメッセージをモデルに渡せます。

オフラインの `transport: job` を使う場合は、Runner と `mcpJobFiles` を `ai.init` に渡します。キューにはソースの `fileId` を保存します。実行ノードは `MCPJobFileContext` の `principal`、`taskId`、`serviceId`、`tool`、`fileId` を渡して `mcpJobFiles.authorize` を呼び出し、読み取り前と結果を返す前に現在の権限を確認します。コンテナーの停止を確認した後、成果物名、Base64 の内容、`mediaType` を渡して `publish` を呼び出し、保存先のオブジェクト ID を取得します。

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_mcp_servers(definition: Parameters<typeof ai.mcp.servers.register>[0]) {
  // 渡されたMCP サーバー定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.mcp.servers.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB のMCP サーバー一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.mcp.servers.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID でMCP サーバー定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.mcp.servers.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID のMCP サーバー定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.mcp.servers.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例のMCP サーバー項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.mcp.servers.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

#### 利用例：独立した MCP サーバーを登録し標準入出力で接続する

```ts
import { crypto } from '@h-ai/crypto'
import { ai } from '@h-ai/ai'
import { z } from 'zod'

const server = ai.createMcpServer({ name: 'my-server', version: '1.0.0' })
server.registerTool('search', {
  description: '検索',
  inputSchema: {
    query: z.string()
  },
}, async ({ query }) => ({
  content: [
    { type: 'text', text: `Results for ${query}` }
  ],
}))
await server.connect(new ai.StreamableHTTPServerTransport({
  sessionIdGenerator: () => globalThis.crypto.randomUUID()
}))
```

```ts
import { ai } from '@h-ai/ai'

const stdio = ai.createMcpServer({ name: 'reports', version: '1.0.0' })
await stdio.connect(new ai.StdioServerTransport())
```

#### 利用例：ホストが許可したリモートツールを呼び出す

```ts
import { type MCPServiceAuthorization, ai } from '@h-ai/ai'

async function searchManual(access: MCPServiceAuthorization, query: string) {
  const result = await ai.mcp.services.invoke({
    serviceId: 'manual',
    tool: 'search_manual',
    arguments: { query }
  }, access)
  if (!result.success)
    return result
  return result.data.content
}

async function convertDocument(access: MCPServiceAuthorization, fileId: string) {
  const result = await ai.mcp.services.invoke({
    serviceId: 'office',
    tool: 'office.convert',
    arguments: { fileId }
  }, access)
  if (!result.success)
    return result
  return result.data.structuredContent
}
```

```ts
import { createServer } from 'node:http'
import { type MCPServiceAuthorization, type MCPServiceBrokerOptions, ai } from '@h-ai/ai'

function mountTools(options: MCPServiceBrokerOptions) {
  const result = ai.mcp.services.createBroker(options)
  if (!result.success)
    throw new Error(result.error.message)
  const broker = result.data
  const server = createServer((req, res) => {
    void broker.handleRequest(req, res)
  })
  return { broker, server }
}

async function bindManual(broker: ReturnType<typeof mountTools>['broker'], principal: MCPServiceAuthorization['principal'], sessionId: string, signal: AbortSignal) {
  const result = await broker.bind({
    principal,
    taskId: sessionId,
    signal,
    tools: [
      {
        id: 'manual_search',
        serviceId: 'manual',
        tool: 'search_manual',
        description: 'Search authorized manuals',
        inputSchema: {
          type: 'object',
          properties: {
            query: { type: 'string' }
          },
          required: ['query'],
          additionalProperties: false
        },
      }
    ]
  })
  if (!result.success)
    throw new Error(result.error.message)
  return result.data
}
```

<a id="a2a"></a>

### 遠隔エージェントとの通信：`ai.a2a`

Agent Card と実行器を公開し、相手先・呼び出し主体・タスク所有者をホストで確認します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.a2a.createHttpHandler(options)` | Serv または Kit で使う A2A の HTTP 入口を作成する | `A2AHttpOptions.authenticate` は必須。探索パスの既定値は `/.well-known/agent-card.json`、RPC は `/a2a`。 | `A2AHttpHandler`。AI を初期化し、A2A を設定して実行器を登録してから呼び出します。不正なパスや認証設定の場合は `TypeError` が発生します。 | `ai.a2a.createHttpHandler({ authenticate })` |
| `ai.a2a.registerExecutor(executor)` | タスク実行器を登録する | `executor: AgentExecutor` | `HaiResult<void>` | `ai.a2a.registerExecutor(executor)` |
| `ai.a2a.getAgentCard()` | Agent Card を取得する | 引数なし。設定された Agent Card を読み取ります。 | `HaiResult<A2AAgentCardDocument>` | `ai.a2a.getAgentCard()` |
| `ai.a2a.handleRequest(requestBody, caller?)` | 検証済みの呼び出し元の JSON-RPC を処理する | `requestBody: unknown, caller?: A2AHttpIdentity` | `Promise<A2AHandleResult>` | `ai.a2a.handleRequest(body, { agentId: trustedAgentId })` |
| `ai.a2a.getCallerIdentity(context)` | 実行器で検証済みの呼び出し元を取得する | `context: RequestContext` | `A2AHttpIdentity \| undefined` | `ai.a2a.getCallerIdentity(context)?.permissions` |
| `ai.a2a.listMessages(filter)` | 認可済みのメッセージを検索する | `filter: A2ATaskFilter` | `Promise<HaiResult<StorePage<A2AMessageRecord>>>` | `ai.a2a.listMessages(messageFilter)` |
| `ai.a2a.callRemoteAgent(remoteUrl, message, options?)` | 許可済みのリモートエージェントを呼び出す | `remoteUrl: string, message: string, options?: A2ACallOptions` | `Promise<HaiResult<A2ACallResult>>` | `ai.a2a.callRemoteAgent("https://agent.example.com/a2a", "注文を分析してください")` |
| `ai.Message.fromJSON(object)` | メッセージを読む | ロールと内容を含む ProtoJSON | `Message` | `ai.Message.fromJSON({ messageId: 'm1', role: 'ROLE_AGENT', parts: [{ text: 'Done' }] })` |
| `ai.Message.toJSON(message)` | メッセージを出力 | `Message` | ProtoJSON | `ai.Message.toJSON(message)` |
| `ai.Part.fromJSON(object)` | メッセージの一部を読む | 単一のパートの ProtoJSON | `Part` | `ai.Part.fromJSON({ text: 'Done' })` |
| `ai.Part.toJSON(message)` | パートを出力 | `Part` | ProtoJSON | `ai.Part.toJSON(part)` |
| `ai.SendMessageRequest.fromJSON(object)` | 送信リクエストを読む | `message` を含む ProtoJSON | `SendMessageRequest` | `ai.SendMessageRequest.fromJSON({ message: input })` |
| `ai.SendMessageRequest.toJSON(message)` | 送信リクエストを出力 | `SendMessageRequest` | ProtoJSON | `ai.SendMessageRequest.toJSON(request)` |
| `ai.Task.fromJSON(object)` | タスクを読む | タスクの ProtoJSON | `Task` | `ai.Task.fromJSON({ id: 't1', contextId: 'c1' })` |
| `ai.Task.toJSON(message)` | タスクを出力 | `Task` | ProtoJSON | `ai.Task.toJSON(task)` |
| `ai.TaskStatus.fromJSON(object)` | タスク状態を読む | `state` を含む ProtoJSON | `TaskStatus` | `ai.TaskStatus.fromJSON({ state: 'TASK_STATE_WORKING' })` |
| `ai.TaskStatus.toJSON(message)` | 状態を出力 | `TaskStatus` | ProtoJSON | `ai.TaskStatus.toJSON(status)` |
| `ai.TaskStatusUpdateEvent.fromJSON(object)` | 状態更新を読む | タスク ID と状態を含む ProtoJSON | `TaskStatusUpdateEvent` | `ai.TaskStatusUpdateEvent.fromJSON(statusInput)` |
| `ai.TaskStatusUpdateEvent.toJSON(message)` | 状態更新を出力 | `TaskStatusUpdateEvent` | ProtoJSON | `ai.TaskStatusUpdateEvent.toJSON(update)` |
| `ai.TaskArtifactUpdateEvent.fromJSON(object)` | 成果物の更新を読む | タスク ID と成果物を含む ProtoJSON | `TaskArtifactUpdateEvent` | `ai.TaskArtifactUpdateEvent.fromJSON(artifactInput)` |
| `ai.TaskArtifactUpdateEvent.toJSON(message)` | 成果物の更新を出力 | `TaskArtifactUpdateEvent` | ProtoJSON | `ai.TaskArtifactUpdateEvent.toJSON(artifact)` |
| `ai.AgentEvent.message(message)` | メッセージをイベント化 | `Message` | `kind: 'message'` | `ai.AgentEvent.message(message)` |
| `ai.AgentEvent.task(task)` | タスクをイベント化 | `Task` | `kind: 'task'` | `ai.AgentEvent.task(task)` |
| `ai.AgentEvent.statusUpdate(event)` | 状態更新をイベント化 | `TaskStatusUpdateEvent` | `kind: 'statusUpdate'` | `ai.AgentEvent.statusUpdate(update)` |
| `ai.AgentEvent.artifactUpdate(event)` | 成果物の更新をイベント化 | `TaskArtifactUpdateEvent` | `kind: 'artifactUpdate'` | `ai.AgentEvent.artifactUpdate(artifact)` |

##### A2A リクエスト・ページング・呼び出し引数

| オブジェクトまたはメソッド | 項目 | 既定値、条件、用途 |
| --- | --- | --- |
| `A2AHttpOptions` | `cardPath`、`rpcPath` | Agent Card の GET と JSON-RPC の POST に完全一致します。配置先のプレフィックスも含め、サイトルートからの絶対パスを指定します。外部からアクセスできる完全な RPC URL を Agent Card の `supportedInterfaces` に公開してください。 |
| `A2AHttpOptions` | `authenticate` | 独自コールバックは Fetch `Request` から検証済みの `{ agentId }` を返します。空値の場合は 401 です。`{ verifyApiKey }` は Agent Card のヘッダーまたはクエリ項目を検証し、未指定なら `x-api-key` ヘッダーを使用します。匿名の利用を許可する場合は `false` を明示します。 |
| `A2AHttpIdentity` | `agentId`, `apiKeyId`, `scopes`, `permissions` | 有効な権限は現在のアカウント権限と API キーのスコープの共通部分です。業務認可には `permissions` を使います。 |
| `A2AHttpHandler` | `cardPath`、`rpcPath`、`handleRequest(request, requestId?)` | 配置したパスを取得できます。`Response` を返し、一致しない場合は `null` を返してホストの処理を続けます。RPC 本文は 2 MiB までで、応答は JSON または SSE です。SSE を切断すると購読が解除されます。タスクを止める操作は `CancelTask` です。 |
| `registerExecutor`、`handleRequest` | `executor`、`requestBody`、`caller` | プロトコルタスクをアプリの実行器に渡す。入口は生の JSON-RPC 値と、任意のサーバー確認済みコンテキストを受け取り、検証に失敗するとプロトコルエラーを返す |
| `A2ATaskFilter` | `status`、`contextId`、`callerId`、`since`、`limit`、`offset` | メッセージの役割 `user/agent`、コンテキスト、信頼済み呼び出し元で絞り込む。`since` は Unix ミリ秒の開始時刻。既定はオフセット 0、上限 50 |
| `callRemoteAgent`、`A2ACallOptions` | `remoteUrl`、`message`、`timeout`、`headers` | リモートアドレスと本文は必須。期限は既定 60000 ミリ秒。サーバー側で追加のヘッダーを指定でき、同名項目は大小文字を区別せず上書きする |

`{ callerId: 'docs-reader', status: 'agent', limit: 10 }` はその呼び出し元のエージェントメッセージを最大十件取得します。タスクの結果は対応するタスク結果から取得します。

`@h-ai/ai` から `ai` を読み込みます。SDK 関数は値を直接返します。`fromJSON` には解析済みのプロトコルオブジェクトを渡します。`toJSON` はシリアライズできる `unknown` 型の値を返します。外部入力は事前に検証します。`AgentEvent` は SDK オブジェクトを `data` に格納した `{ kind, data }` を返します。配信には実行器の `bus.publish` を呼びます。同名のメッセージ型とタスク型は `import type` で読み込めます。

<a id="a2a-http-example"></a>

#### 利用例：取引先に注文アシスタントを公開する

取引先のシステムは Agent Card から未処理注文アシスタントを見つけます。IAM の `login.apikey` を有効にし、取引先のアカウントに `orders:read` を付与して `scopes: [orders:read]` のキーを発行します。`_ai.yml` に `a2a.agentCard.url: https://orders.example.com/partners/orders` と `a2a.security.apiKey: { in: header, name: x-api-key }` を設定します。

AI と IAM の初期化後、取引先ごとの注文を取得する業務関数を次のファクトリーに渡します。実行器は有効な権限を確認してから、呼び出し元の注文を取得します。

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
        : 'この取引先には未処理注文を閲覧する権限がありません。'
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

戻り値を Serv または Kit の `a2a` オプションに渡します。取引先は `GET /.well-known/agent-card.json` を取得し、公開された RPC アドレスに `X-API-Key` を付けて `SendMessage` を送信します。無効なキーや無効化されたアカウントは 401、認証サービスの障害は 503 になります。認証済みでも閲覧権限が不足している場合は、実行器が拒否メッセージを返します。 [Serv での公開と呼び出し](serv.ja.md#shared-a2a-http) · [Kit での公開と呼び出し](kit.ja.md#kit-a2a)

取引先のサーバーからは AI クライアントでも同じ問い合わせを実行できます。`ai.init()` を呼び出し、シークレット管理から取得したキーを次の関数に渡します。

```ts
import { ai } from '@h-ai/ai'
import { core } from '@h-ai/core'

export async function requestBacklog(rawKey: string) {
  const result = await ai.a2a.callRemoteAgent(
    'https://orders.example.com/partners/orders',
    '未処理の注文を集計してください',
    { headers: { 'x-api-key': rawKey } },
  )
  return result.success ? core.ok(result.data.responseText ?? '') : result
}
```

メッセージ送信、購読、取り消しは、処理開始時に選択した実行世代に紐付きます。待機中にタスクが次の世代へ進むとプロトコルエラーになり、クライアントは同じタスク ID で再購読できます。ジャーナルには終端状態の領域が確保されます。上限に達した旧ジャーナルでも中断を記録し、購読者に終端状態のタスクを配信できます。

#### 利用例：プロトコルメッセージを作成する

```ts
import { ai } from '@h-ai/ai'

const message = ai.Message.fromJSON({
  messageId: 'm1',
  role: 'ROLE_AGENT',
  parts: [
    { text: 'Done' }
  ]
})
const json = ai.Message.toJSON(message)
const event = ai.AgentEvent.message(message)
```

<a id="acp"></a>

### エージェント・作業領域・ACP：`ai.acp`

信頼する主体とエージェント・作業領域を設定してから会話を作り、公開前に承認済みの差分を確認します。

**管理セッションとネイティブセッション**　サーバーで認証した主体から `scoped` を作ります。`scoped.sessions.create/get` の成功データを `managed` と呼び、`status`、`steer` もこのオブジェクトで使います。`ai.acp.sessions` が返すネイティブセッションは入力、ストリーム、終了の契約が異なります。表の `HaiResult` は await 後の値で、ストリームは直接反復します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `ai.acp.scoped(scope)` | 主体の範囲を固定したエージェント API を作成 | `scope: RunnerScope`。アプリが認証済みの主体からスコープを指定します。 | `plan`; `sessions`; `tasks`; `approvals` | `const agent = ai.acp.scoped(identity)` |
| `scoped.agents.describe(id)` | 機能を確認 | `id: string` | `HaiResult` · `workerModes`, `protocols`, `nativeResume`, `modelIds`, `environmentIds` | `await scoped.agents.describe(agentId)` |
| `scoped.plan(request)` | 実行設定を事前確認 | `ACPPlatformRequest` | `HaiResult` · `resolvedMode`, `environmentId`, `resources` | `await scoped.plan(request)` |
| `scoped.run(request, observer?)` | 1 ターン実行 | `ACPRunRequest`, `ACPRunObserver?` | `HaiResult<{ taskId, output, effectiveOptions }>` | `await scoped.run({ ...request, prompt })` |
| `scoped.sessions.create(request, options?)` | 管理セッションを作成 | `ACPPlatformRequest`, `{ idempotencyKey?, historySummary?, singleTurn?: boolean = false }` | `HaiResult` · `managed` | `await scoped.sessions.create(request)` |
| `scoped.sessions.get(id)` | 同一主体で再取得 | `id: string` | `HaiResult` · `managed` | `await scoped.sessions.get(sessionId)` |
| `managed.submit(request)` | 投入して受領記録を保存 | `prompt`, `idempotencyKey`, `context?`, `limits?`, `output?` | `HaiResult<{ taskId, sessionId, status, effectiveOptions }>` | `await managed.submit({ prompt, idempotencyKey })` |
| `managed.prompt(content, observer?)` | 結果を待つ | `string` / `ContentBlock[]`, `ACPTurnOptions?` | `HaiResult<{ taskId, output, effectiveOptions }>` | `await managed.prompt(prompt)` |
| `managed.stream(content, options?)` | イベントを逐次取得 | `string` / `ContentBlock[]`, `ACPTurnOptions?` | `AsyncGenerator<RunnerJson>` | `managed.stream(prompt)` |
| `managed.changeExecution(execution)` | 実行設定の変更を承認 | `acceptNewSession: true`, `historySummary?` | `HaiResult` · `resolvedMode`, `environmentId` | `await managed.changeExecution({ mode: 'task', acceptNewSession: true })` |
| `managed.close()` | 管理セッションを終了 | — | `HaiResult<void>` | `await managed.close()` |
| `scoped.tasks.findSubmission(sessionId, idempotencyKey)` | 受理済みターンの受領情報を復元 | `sessionId: string, idempotencyKey: string`。元のセッションと、送信時に使った冪等キーを指定します。 | `HaiResult<{ taskId, status }\|null>`。実行記録が見つからない場合は `null` | `await scoped.tasks.findSubmission(sessionId, turnKey)` |
| `scoped.tasks.get(id)` | 状態と所有者を確認 | `id: string` | `HaiResult<RunnerExecution>` | `await scoped.tasks.get(taskId)` |
| `scoped.tasks.eventStatus(id)` | 実行識別子と配信状態の取得 | `id: string` | `HaiResult<RunnerEventStatus>` | `await scoped.tasks.eventStatus(taskId)` |
| `scoped.tasks.eventsPage(id, after?, limit?, executionToken?)` | 再開してカーソルを確認 | `id: string, after = 0, limit = 100, executionToken?: string` | `HaiResult<RunnerEventPage>` | `await scoped.tasks.eventsPage(taskId, last, 100, token)` |
| `scoped.tasks.events(id, after?, limit?)` | イベントのみ取得 | `id: string, after = 0, limit = 100` | `HaiResult<RunnerEvent[]>` | `await scoped.tasks.events(taskId)` |
| `scoped.tasks.cancel(id)` | 取消を要求 | `id: string` | `HaiResult<RunnerExecution>` | `await scoped.tasks.cancel(taskId)` |
| `scoped.approvals.rules(offset?, limit?)` | 有効なルールを取得 | `offset = 0, limit = 50` | `HaiResult<Array<{ id, summary, sessionId, expiresAt }>>` | `await scoped.approvals.rules()` |
| `scoped.approvals.revoke(id)` | 対象のルールを取り消す | `id: string` | `HaiResult<void>` | `await scoped.approvals.revoke(ruleId)` |
| `scoped.approvals.respond(approvalId, decision)` | 承認結果を送信 | `approvalId: string`, `allow-once` / `allow-session` / `always-allow` / `deny` | `HaiResult<{ id: string, acceptedAt: string }>` | `await scoped.approvals.respond(approvalId, 'deny')` |
| `scoped.elicitations.respond(id, response)` | 認証済みユーザーの入力要求に応答 | `id: string`、応答は `accept`、`decline`、`cancel`。フォームを受け入れる際は `content` を渡せます。 | `HaiResult<{ id: string, acceptedAt: string }>`。サーバーが所有者、期限、入力値を検証します。 | `await scoped.elicitations.respond(id, { action: "decline" })` |
| `session.status()` | 管理セッションを確認 | — | `HaiResult<"active" \| "closed" \| "expired">` | `await session.status()` |
| `session.steer(command)` | 実行中に指示を追加 | `{ taskId, generation, executionToken, commandId, text }` | `HaiResult<{ taskId, commandId, mode }>` | `await session.steer(command)` |
| `session.setConfigOption(id, value)`（管理対象のセッション） | ターンの間に許可済みの設定を更新 | `id: string, value: string \| boolean`。Agent が公開した選択肢に対応する値です。 | 最新の設定を含む `HaiResult`。共有セッションの設定は読み取り専用です。 | `await session.setConfigOption("speed", true)` |
| `ai.acp.agents.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.acp.agents.list()` |
| `ai.acp.agents.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.acp.agents.get("coder")` |
| `ai.acp.agents.register(input)` | データベースに項目を登録 | `input: z.input<typeof ACPAgentSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.acp.agents.register(agentDefinition)` |
| `ai.acp.agents.update(input, version?)` | 版を照合して項目を置き換える | `input: z.input<typeof ACPAgentSchema>, version?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.acp.agents.update(agentDefinition, current.version)` |
| `ai.acp.agents.remove(id, version?)` | データベースの項目を削除 | `id: string, version?: string`。削除するには、エージェントを参照するセッションがないことが必要です。 | `HaiResult<void>; external files/services are retained` | `ai.acp.agents.remove("coder", current.version)` |
| `ai.acp.workspaces.list()` | 統合カタログを一覧表示 | 引数なし | `HaiResult<AIResourceEntry[]>; config wins, list has no database version` | `ai.acp.workspaces.list()` |
| `ai.acp.workspaces.get(id)` | 項目の登録元と版を取得 | `id: string` | `HaiResult<AIResourceEntry> with value/source/version?` | `ai.acp.workspaces.get("project")` |
| `ai.acp.workspaces.register(input)` | データベースに項目を登録 | `input: z.input<typeof ACPWorkspaceSchema>` | `HaiResult<AIResourceEntry>; config entries are read-only` | `ai.acp.workspaces.register(workspaceDefinition)` |
| `ai.acp.workspaces.update(input, version?)` | 版を照合して項目を置き換える | `input: z.input<typeof ACPWorkspaceSchema>, version?: string` | `HaiResult<AIResourceEntry>; full replacement, conflict fails` | `ai.acp.workspaces.update(workspaceDefinition, current.version)` |
| `ai.acp.workspaces.remove(id, version?)` | データベースの項目を削除 | `id: string, version?: string`。削除するには、ワークスペースを参照するセッションがないことが必要です。 | `HaiResult<void>; external files/services are retained` | `ai.acp.workspaces.remove("project", current.version)` |
| `ai.acp.agents.initialize(id, modelId?)` | アダプターの設定を事前確認 | `id: string, modelId?: string` | `HaiResult<{ agentId, mode, modelIds }>; no credentials` | `ai.acp.agents.initialize("coder")` |
| `ai.acp.agents.check(id, options?)` | 接続してハンドシェイク | `id: string, options?: ACPClientOptions & { workspaceId?: string }` | `HaiResult<native initialize response>; owned connection is closed` | `ai.acp.agents.check("coder", { workspaceId: "project" })` |
| `ai.acp.workspaces.prepare(id)` | 作業ディレクトリを準備 | `id: string` | `HaiResult<main absolute path>; dirty content is retained` | `ai.acp.workspaces.prepare("project")` |
| `ai.acp.workspaces.importFiles(id, files)` | 許可されたファイルを取り込む | `id: string, files: Array<{ path: string, content: string \| Uint8Array }>`。各ファイルのパスはワークスペースからの相対パスです。 | `HaiResult<{ imported: string[] }>; no overwrite` | `ai.acp.workspaces.importFiles("project", [{ path: "notes.txt", content: "需求" }])` |
| `ai.acp.sessions.create(options)` | 管理型の開発セッションを開始 | `options: ACPCreateSessionOptions` | `HaiResult<managed session handle>` | `ai.acp.sessions.create({ agentId: "coder", workspaceId: "project", newWorktree: true })` |
| `ai.acp.sessions.get(id)` | セッションのハンドルを取得 | `id: string` | `HaiResult<managed session handle>; does not resume` | `ai.acp.sessions.get("task-1")` |
| `ai.acp.sessions.list(workspaceId?)` | 管理型セッションを検索 | `workspaceId?: string` | `HaiResult<ACPSessionInfo[]>` | `ai.acp.sessions.list("project")` |
| `ai.acp.sessions.resume(id, options?)` | ネイティブセッションを再開または作り直す | `id: string, options?: ACPClientOptions & { restartNative?: boolean }`。`restartNative` の既定値は `false` です。 | `HaiResult` にセッションハンドルを返す。定義の変更、無効な作業ツリー、使用中のセッションはエラー | `ai.acp.sessions.resume("task-1")` |
| `ai.acp.sessions.close(id)` | このノードが所有する実行環境を停止する | `id: string` | `HaiResult<void>`。起動中または別ノードが所有している間は `ACP_BUSY`。後処理に失敗した場合は所有ノードで再試行できる | `ai.acp.sessions.close("task-1")` |
| `ai.acp.sessions.reclaimWorktree(id)` | 変更のない作業ツリーを回収 | `id: string`。回収前にセッションを閉じ、プレビューを停止し、変更を保存します。 | `HaiResult<void>; branch and normal files retained` | `ai.acp.sessions.reclaimWorktree("task-1")` |
| `ai.acp.sessions.remove(id)` | セッションレコードを削除 | `id: string`。終了または失敗したフレームワークセッションの ID を渡します。 | `HaiResult<void>; worktree and native history retained` | `ai.acp.sessions.remove("task-1")` |
| `ai.acp.connect(transport, options?)` | ネイティブトランスポートで接続 | `transport: ACPTransport, options?: ACPClientOptions`。トランスポートは `stdio`、`http`、`ws` のいずれかです。 | `HaiResult<connection handle>` | `ai.acp.connect({ type: "http", url: "https://agent.example.com/acp" })` |
| `ai.acp.close()` | サブシステムを終了 | 引数なし。通常は `ai.close()` でライフサイクル全体を終了します。 | `Promise<void>; cleanup may throw` | `ai.acp.close()` |
| `session.info()` | 管理型セッションの状態を取得 | 引数なし | `Promise<HaiResult<ACPSessionInfo>>` | `session.info()` |
| `session.prompt(content, signal?)` | 開発のターンを実行 | `content: ContentBlock[], signal?: AbortSignal` | `Promise<HaiResult<{ text, stopReason, events }>>` | `session.prompt([{ type: "text", text: "检查工程" }])` |
| `session.promptStructured(content, schema, signal?)` | JSON 出力を検証 | `content: ContentBlock[], schema: z.ZodType<T>, signal?: AbortSignal` | `Promise<HaiResult<schema-inferred T>>` | `session.promptStructured(content, OutputSchema)` |
| `session.stream(content, signal?)` | ネイティブイベントを取得 | `content: ContentBlock[], signal?: AbortSignal` | `AsyncIterable<SessionNotification>; failure throws` | `session.stream([{ type: "text", text: "检查工程" }])` |
| `session.cancel()` | 実行中のターンを取り消す | 引数なし | `Promise<HaiResult<void>>`。エージェントの確認を待ち、確認できなければ接続を閉じてタイムアウトまたは後処理エラーを返す | `session.cancel()` |
| `session.setMode(mode)` | 公開されたモードを選択 | `mode: string` | `Promise<HaiResult<native mode response>>` | `session.setMode("code")` |
| `session.setConfigOption(key, value)` | 公開された設定項目を更新 | `key: string, value: string` | `Promise<HaiResult<native config response>>` | `session.setConfigOption("model", "coding")` |
| `session.updateMain()` | メインブランチを早送り更新 | 引数なし。実行とプレビューの停止が必要です。 | `Promise<HaiResult<ACPGitReport[]>>; partial failure reports in cause` | `session.updateMain()` |
| `session.publish(request)` | 変更をコミットしてプッシュ | `request: z.input<typeof ACPPublishSchema>`。管理された隔離セッションで `mode`、`message`、`author` を指定します。 | `Promise<HaiResult<ACPGitReport[]>>` | `session.publish(publishOptions)` |
| `session.close()` | 実行を止めて状態を保存する | 引数なし | `Promise<HaiResult<void>>`。再開した実行がセッションを所有している間、以前のハンドルは `ACP_CLOSED` を返す | `session.close()` |
| `connection.authenticate(method)` | ネイティブエージェントで認証 | `method: string`。ハンドシェイクで公開された認証方式 ID を指定します。 | `Promise<HaiResult<native auth response>>` | `connection.authenticate("api-key")` |
| `connection.createSession(cwd, mcpServers?)` | 低水準のネイティブセッションを作成 | `cwd: string, mcpServers?: McpServer[]`。`cwd` は相手側から参照できる絶対パスです。 | `Promise<HaiResult<{ id, prompt, cancel }>>` | `connection.createSession("/workspace/project", [])` |
| `connection.listSessions(cursor?)` | ネイティブセッションをページ取得 | `cursor?: string` | `Promise<HaiResult<native paginated response>>` | `connection.listSessions()` |
| `connection.deleteSession(id)` | ネイティブセッションを削除 | `id: string` | `Promise<HaiResult<native delete response>>` | `connection.deleteSession(nativeId)` |
| `connection.close()` | 低水準の接続を終了 | 引数なし | `Promise<HaiResult<void>>` | `connection.close()` |
| `ai.acp.registerManagedExecutors()` | Runner に管理 ACP の実行関数を登録 | 引数なし。通常の初期化で実行器が登録されます。 | `void` | `ai.acp.registerManagedExecutors()` |
| `ai.acp.workspaces.readGitSnapshot(input, signal?)` | ワークスペースの Git スナップショットを取得 | `input: { directory: string, revision: string, maxBytes?: number }, signal?: AbortSignal`。認可済みリポジトリの絶対ディレクトリとコミット参照を渡します。`maxBytes` の既定値は 16 MiB です。 | `Promise<HaiResult<ACPProjectSnapshot>>` | `await ai.acp.workspaces.readGitSnapshot({ directory, revision })` |
| `ai.acp.workspaces.diffSnapshot(before, after, signal?)` | ワークスペースのスナップショットを比較 | `before: Record<string, string>, after: Record<string, string>, signal?: AbortSignal`。どちらのスナップショットも、相対パスと Base64 のファイル内容の対応表です。 | `Promise<HaiResult<ACPProjectChanges>>` | `await ai.acp.workspaces.diffSnapshot(before, after)` |
| `ai.acp.workspaces.publishSnapshot(input, signal?)` | 承認済みのスナップショットを公開 | `input: ACPPublishSnapshot, signal?: AbortSignal`。入力にはソースディレクトリ、リモート、基準コミット、承認済みパッチ、タスクブランチ、日付、作成者が含まれます。 | `Promise<HaiResult<{ branch: string, commit: string }>>` | `await ai.acp.workspaces.publishSnapshot(approvedSnapshot)` |

##### 接続・セッション・ワークスペースの引数

| 入力オブジェクトまたはメソッド | 項目 | 既定値、条件、結果 |
| --- | --- | --- |
| `ACPTransport` | `type`、`command/args/cwd/env`、`url/headers` | `stdio` はコマンドが必須で、引数配列、作業ディレクトリ、一時的な環境変数を指定できる。`http` または `ws` にはプロトコルに対応する URL が必須で、接続用認証ヘッダーは任意 |
| `ACPClientOptions` | `onEvent`、`handlers`、`capabilities`、`signal` | すべて任意。イベントには作成完了前の通知もあり、コールバックが例外を投げると接続が閉じる。ホストで実装済みの機能を宣言し、許可コールバックの省略時は拒否する。接続の取消信号とターンの信号は別に渡す |
| `agents.initialize/check`、`workspaces.prepare/importFiles` | `id`、`modelId`、`options.workspaceId`、`files` | 登録済みエージェントまたはワークスペース ID を使う。事前確認のモデル、接続確認のワークスペースとコールバックを指定できる。ファイルは `{ path, content }[]` とし、相対パスと文字列または `Uint8Array` を渡す |
| `ACPCreateSessionOptions` | `id`、`agentId`、`workspaceId`、`repositoryId`、`cwd` | エージェントは必須。セッション ID の省略時は UUID を生成する。管理モードはワークスペースが必須でディレクトリを算出し、登録リポジトリを選択できる。カスタムリモートモードでは相手側の絶対 `cwd` を渡す |
| `ACPCreateSessionOptions` | `newWorktree`、`branch`、`modelId`、`mcpServers`、`mcpServerIds` | `newWorktree` の既定は `false`。有効時のブランチの既定は `acp/<セッション ID>`。モデルはそのエージェントの `modelIds` から選ぶ。ネイティブ MCP 定義と登録済みサービス ID を組み合わせ、上記の接続オプションも使える |
| `sessions.get/list/resume/close/reclaimWorktree/remove` | `id`、`workspaceId`、`options.restartNative` | フレームワークのセッション ID を使う。一覧はワークスペースで絞り込める。復元は既定でネイティブ履歴を継ぐ。再作成は排他的な実行権を持ち、最初のターンが未送信と確認したホストに限る |
| `session.prompt/promptStructured/stream` | `content`、`schema`、`signal` | `[{ type: 'text', text: '見出しを一覧にしてください' }]` のようなネイティブ内容ブロックは必須。構造化出力では解析結果を Zod スキーマで検証する。ターンの信号で生成を中止できる |
| `session.setMode/setConfigOption`、`connection.authenticate/createSession/listSessions/deleteSession` | `mode`、`key/value`、`method`、`cwd`、`mcpServers`、`cursor`、`id` | モード、項目、値、認証方式は相手側の宣言に従う。ネイティブセッションの作成は相手側から見える絶対ディレクトリと任意の MCP サーバー配列を使う。ページングは直前のカーソル、削除はネイティブ ID を渡す |
| `session.publish`、`workspaces.publishSnapshot` | セッションの公開要求、`ACPPublishSnapshot` | セッション公開には `mode`（`merge-main` または `push-branch`）、コミットメッセージ、作成者が必要。スナップショット公開には元のディレクトリ、リモート、基準コミット、承認済みパッチ、タスクブランチ、日付、作成者が必要。公開を承認した後に呼び出す |
| リソースの `get/register/update/remove` | `id`、定義、`version` | ID で取得する。定義項目は [ACP の設定](../configuration/ai.ja.md)を参照。更新、削除では直前のデータベース版を指定できる。セッションから参照中の定義は削除できない |

たとえば初期化済みのテスト設定で `{ agentId: 'editor', workspaceId: 'manual', newWorktree: true }` を指定します。作成が成功すると、返されたハンドルの `info()` からフレームワークのセッション ID、ブランチ、ディレクトリを確認できます。

#### 利用例：エージェント・作業領域・ACP

管理 ACP は本人情報、Runner の永続タスク、ネイティブ Agent をつなぎます。plan は資源の説明だけで、コンテナーを確保しません。

![管理 ACP：受理・実行・結果の取得](../images/function-ai-acp-task.ja.svg)

submit は再読込可能な受付情報、run は今回の結果を待ちます。受理は完了ではありません。切断後は同じ本人と taskId で events／get を読み、取消後は実行・資源の停止を確認します。パッチの公開には再認可と承認が必要です。

送信応答が失われた場合は、永続ストレージのセッション ID と元の冪等キーで `tasks.findSubmission` を呼び出します。受領情報の索引も復元します。返された `taskId` で状態確認、イベント取得、キャンセルを行えます。`null` の場合、アプリで確認待ちの状態を維持できます。

以下で CRUD・準備・会話と戻されたハンドルを扱います。主体はサーバー由来です。updateMain/publish はリポジトリを変えるため、文書確認で実際に公開しません。

元のネイティブ履歴は `ai.acp.sessions.resume(id)` で復元します。エージェントの設定は JSON の内容で比較するため、オブジェクトのキーの順番は影響しません。準備中に中断した場合は、信頼できるサーバーがタスクの実行リースを保持し、永続タスク記録で最初のターンが未送信だと確認できたときに限り、`ai.acp.sessions.resume(id, { restartNative: true })` を使えます。元の実行環境が停止し、Git 作業ツリーが有効であれば、新しいネイティブセッションは元のフレームワークのセッション ID、ディレクトリ、ブランチ、ファイルを使用します。最初のターンが送信済み、または送信状況が不明な場合は、既定の復元を使います。

<a id="acp-live-text"></a>

#### 管理セッションのリアルタイム本文

<a id="acp-event-storage"></a>

管理 ACP は [Runner のイベント配信](runner.ja.md#event-delivery) を使用します。`external` では本文、思考、計画、ツール、対話通知、成果物参照を同じ順序で配信し、本文は `eventSink` に送り `acpPolicy.publishText` を呼びません。`ready`、セッション、権限、非公開回答、成果物本体、最終結果はフレームワークが管理します。認可した管理タスクの受領記録から `taskId` を取得します。業務ジョブ ID や共有 Worker のスコープだけで利用者を認可しないでください。

`scoped.tasks.eventStatus(taskId)` は `HaiResult<RunnerEventStatus>` を返します。`read` があれば `tasks.events/eventsPage`、`session.stream`、`onEvent` を利用できます。表示用データのみを保存する場合、これらは `ACP_UNSUPPORTED` またはストリームエラーになります。`session.submit`、ホストのカーソル、`tasks.get` を使用し、`eventStatus` の `executionToken` と `tasks.get` の `owner.generation` を `session.steer` に渡します。配信失敗は `ACP_DELIVERY_UNAVAILABLE` です。回答は `approvals.respond` または `elicitations.respond` で行います。再接続時に期限とタスクの終了状態を確認し、解決通知が届く前でも期限切れやキャンセル済みの操作を無効にします。

`ai.init(config, { runner, acpPolicy })` の `acpPolicy.publishText(fragment, signal)` で、専用コールバックに本文を受け取れます。`fragment` には `executionId`、`generation`、`1` から始まる `sequence`、本文の `text` が含まれます。追加に成功したら `true` を返します。`false` や例外が返ると現在のターンのリアルタイム配信を終了します。ハンドラーによる最終出力の生成は Runner の実行制限内で続きます。キャンセル時や終了時は `signal` に応答します。

コールバックを省くと、本文は Runner のテキストイベントに含まれます。設定した場合も計画、ツール、承認は Runner に記録され、本文はホストが一時保存先から読み取ります。[Cache の再生例](cache.ja.md#redis-replay)で順序と件数制限を確認した後、[ワークスペースの復元手順](../development/ai-acp.ja.md#resume-response-text)をつなぎます。

#### 利用例：公開前に Git の差分を確認

Node.js で、認可済みリポジトリの絶対パスとリビジョンを入力します。この例のコミットには `notes.txt` がありません。スナップショットの取得と比較では元のリポジトリを変更せず、push もしません。

`ACPProjectSnapshot.executables` には Git モード `100755` のファイルがある場合に、その相対パスが入ります。`acpPolicy.resolveProject` からスナップショット全体を返すと、ACP は専用ワークスペースで対象ファイルの実行権限を復元します。パッチはファイル内容を比較し、追加ファイルには通常の権限を使います。

```ts

import { type ACPPublishSnapshot, ai } from '@h-ai/ai'

async function previewChange(directory: string, revision: string) {
  // 渡されたディレクトリと Git 版からファイルの写しと解決済みの版を読む。読み取り失敗はエラー。
  const snapshot = await ai.acp.workspaces.readGitSnapshot({ directory, revision })
  if (!snapshot.success)
    return snapshot
  const before = snapshot.data.files
  const after = { ...before, 'notes.txt': 'aGVsbG8K' }
  // スナップショットと notes.txt を加えた写しを比較する。成功時は変更パスと Git パッチ、失敗はエラー。
  const changes = await ai.acp.workspaces.diffSnapshot(before, after)
  if (!changes.success)
    return changes
  return { revision: snapshot.data.revision, ...changes.data }
}

async function publishApprovedChange(approvedSnapshot: ACPPublishSnapshot) {
  // 承認済みの写しを許可されたブランチに公開する。成功時はブランチとコミット ID、公開失敗はエラー。
  const result = await ai.acp.workspaces.publishSnapshot(approvedSnapshot)
  if (!result.success)
    return result
  return result.data
}
```

Base64 の値は `hello` と改行です。プレビューは確定したコミット、`paths: ['notes.txt']` と Git パッチを返します。公開は再認可し、リモート・`agent/` ブランチ・具体的なパッチが承認されてから実行します。成功時はブランチと実際のコミット ID、失敗時は再試行前にリモートを確認します。通常の `ai.init(..., { runner })` では `ai.acp.registerManagedExecutors()` は登録済みです。

#### 利用例：保存済み定義を管理

未使用のデモ ID を持つ検証済み完全定義を入力。設定ファイルの定義は読み取り専用です。get の版で全置換し、remove は外部リソースを削除しません。

```ts
async function maintain_acp_agents(definition: Parameters<typeof ai.acp.agents.register>[0]) {
  // 渡されたACP エージェント定義を DB に保存して版を取得する。ID 重複や設定由来 ID は失敗。
  const createdResult = await ai.acp.agents.register(definition)
  if (!createdResult.success)
    return createdResult
  const created = createdResult.data
  // 引数なしで設定と DB のACP エージェント一覧を読む。同一 ID は設定優先で、今登録した項目も含まれる。
  const listedResult = await ai.acp.agents.list()
  if (!listedResult.success)
    return listedResult
  const listed = listedResult.data
  // 保存した ID でACP エージェント定義と DB の版を読む。該当 ID がなければ失敗。
  const currentResult = await ai.acp.agents.get(definition.id)
  if (!currentResult.success)
    return currentResult
  const current = currentResult.data
  // 読み取った版を条件に同じ ID のACP エージェント定義を置き換え、新しい版を受け取る。古い版や設定由来の項目は失敗。
  const updatedResult = await ai.acp.agents.update(definition, current.version)
  if (!updatedResult.success)
    return updatedResult
  const updated = updatedResult.data
  // 最新の版を条件に例のACP エージェント項目を削除する。成功時データなし、競合や設定項目なら失敗。
  const removeResult = await ai.acp.agents.remove(definition.id, updated.version)
  if (!removeResult.success)
    return removeResult
  return { created, listed, updated } // entries include value/source and database version
}
```

<a id="acp-resume"></a>

#### 切断後の再開

`scoped.tasks.eventsPage(taskId, after?, limit?, executionToken?)` — executionToken と連番を保存し、cursorExpired の場合は進捗を破棄して 0 から再取得します。 削除後に同じキーで再投入すると実行識別子は変わります。旧データは ID と作成日時から算出します。イベントが残っていない場合の最小値は最新連番に 1 を加えた値です。

<a id="acp-replies"></a>

#### ノードの認可と応答の再送

任意の `execution.nodeId` は親 Worker のみを指定します。`acpPolicy.allowNode(scope, agentId, nodeId)` の許可が必須で、共有時は共有主体も確認します。通常の承認と機密項目のないフォームでは、`approvals.respond` と `elicitations.respond` は、同じ主体が同じ内容をデータベース時刻で 24 時間以内に再送すると元の `{ id, acceptedAt }` を返します。内容が異なると `ACP_CONFLICT` です。実行時に権限を再確認し、消費後は所有者、ダイジェスト、時刻のみを期限まで保持します。

文字列項目の一つでも `writeOnly: true` ならイベントに `delivery: "memory"` が付きます。回答全体は元の実行プロセスで一度だけ受け取ります。表示前にそのプロセスへ送信できることを確認してください。サーバーが主体、セッション、タスク、実行世代、期限と各項目の制約を再確認します。待機中は所有者と配送情報のみを記録し、受理後は回答やそのダイジェストを含まない受領記録を 24 時間保持します。二重送信は `ACP_CONFLICT`、別ノード、再起動後や配送未確認の場合は `ACP_DELIVERY_UNAVAILABLE`（`hai:ai:085`、409）を返します。元のノードに戻るか新しいフォームを要求し、自動再送は避けてください。

フォーム承諾時には `content` を検証します。URL の承諾時は省略します。受領記録が示すのは応答の受け付けまでです。 [受領記録](../data/ai.ja.md#table-hai-ai-acp-managed-approvals)

サーバーで認証済みの主体とイベントの入力要求 ID を渡し、成功したら受領時刻を記録します。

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

#### 実行中に指示を追加する

tasks.get から owner.generation、tasks.eventStatus から executionToken を取得し、`session.steer({ taskId, generation, executionToken, commandId, text })` を呼びます。同じコマンドを再送して配信状態を確認します。内容が違うと競合します。返された taskId で制御タスクを追跡します。コマンドは Runner の保持期間に従います。検索索引は 7 日後に Runner から実行が削除されたことを確認してから消去します。

ネイティブの steer を持つアダプターは配信確認後のみ true を返します。空き制御枠が必要で、`pending_worker_ack` から `injected_native` になります。未対応なら `queued_next_turn` として元の処理の成功後に続行します。取消や通信断の際は続行しません。単一ターンでは予約できません。

#### 利用例：認証済みの主体で実行し受領記録から再開する

```ts
import type { RunnerScope } from '@h-ai/runner'
import { ai } from '@h-ai/ai'

async function summarize(identity: RunnerScope, requestId: string) {
  const agent = ai.acp.scoped(identity)
  const options = {
    agentId: 'assistant',
    execution: { mode: 'auto' as const }
  }
  const plan = await agent.plan(options)
  if (!plan.success)
    return plan
  const result = await agent.run({ ...options, prompt: 'リリース確認項目を三つ列挙する', idempotencyKey: requestId })
  if (!result.success)
    return result
  const events = await agent.tasks.events(result.data.taskId, 0, 20)
  if (!events.success)
    return events
  return { result: result.data, events: events.data }
}
```

```ts
import type { RunnerScope } from '@h-ai/runner'
import { ai } from '@h-ai/ai'

async function continueWork(identity: RunnerScope) {
  const agent = ai.acp.scoped(identity)
  const created = await agent.sessions.create({
    agentId: 'assistant',
    execution: { mode: 'user' }
  })
  if (!created.success)
    return created
  const session = created.data
  const run = async () => {
    const first = await session.prompt('受け入れ条件を記録する')
    if (!first.success)
      return first
    const switched = await session.changeExecution({ mode: 'task', acceptNewSession: true })
    if (!switched.success)
      return switched
    return await session.prompt('独立した確認表を作る')
  }
  return run().finally(async () => {
    const closed = await session.close()
    if (!closed.success)
      throw new Error(closed.error.message)
  })
}
```

<a id="http-contract-extensions"></a>

### 必要な HTTP 契約を有効にする

共有 HTTP 契約でチャットの差分、記憶の編集、画像生成、音声認識、音声合成を利用できます。音声 WebSocket を開く前に `audio.issueTicket` で有効期間 30 秒の一回限りのチケットを取得します。 [エンドポイントと項目](api-contract.ja.md#http-contract-extensions)

<a id="error-handling"></a>

## エラー処理

`data` を読み取る前に `result.success` を確認します。`result.error.code` を `HaiAIError.CONTEXT_BUSY.code` などの該当する値と照合します。ストリームは反復中に失敗することがあります。ツール、セッション、タスクが中断したら、再試行前に保存済みの状態を確認します。 [エラーと結果](../../../packages/ai/REFERENCE.md)

### 初期化漏れと上流エラーを区別する

```ts
import { HaiAIError, ai } from '@h-ai/ai'

const messages = [{ role: 'user' as const, content: 'Hello' }]
const result = await ai.llm.chat({ messages })
if (!result.success) {
  switch (result.error.code) {
    case HaiAIError.NOT_INITIALIZED.code:
      break
    case HaiAIError.API_ERROR.code:
      break
  }
}
```
