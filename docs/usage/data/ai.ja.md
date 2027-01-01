# @h-ai/ai データ構造

[简体中文](ai.md) · [English](ai.en.md) · [日本語](ai.ja.md) · [README](../../../packages/ai/README.ja.md)

[最小例](../function/ai.ja.md#quick-start) · [API 一覧](../function/ai.ja.md#api-reference) · [設定](../configuration/ai.ja.md)

配送サポートアプリが `user-42` の `session-42` を開くと、`ai.context.listSessions("user-42")` でタイトルを取得し、`ai.llm.getHistory({ objectId: "user-42", sessionId: "session-42" })` で保存済みのやり取りを表示します。次のターンを `ai.context` で生成するときは、保存済みのメッセージ、要約、ターンを読み込みます。再起動後も同じ操作を続けるには、セッション一覧、作業中のコンテキスト、表示する呼び出し履歴を保存します。

<a id="data-fields"></a>

`hai_ai_a2a_events` にタスク、実行世代、連番ごとのイベントを保存し、`hai_ai_a2a_journal` は `eventCount` と `eventBytes` を保持します。世代交代時に旧イベントを削除し、旧形式は引き続き読み取れます。`hai_ai_memory_extractions` は主体のダイジェストごとに抽出世代を管理します。

PostgreSQL と SQLite の 5 つの `hai_ai_acp_managed_*` テーブルでは `created_at`、`updated_at`、承認の `deadline`、`receipt.acceptedAt`、権限の `expires` は 24 文字の UTC 文字列です。MySQL と他の AI テーブルの保存形式は変わりません。検証で既存の行は変更されません。

<a id="database"></a>

## データベース

組み込みのリレーショナルストアは、下表の **最大 30 テーブル** を作成します。`ai.init(config, { storeProvider })` で渡した実装は、テーブルとデータの保持期間を管理します。プロセス内ストアのデータは AI の終了時またはプロセスの停止時に解放されます。Mem0 を選択すると記憶は Mem0 が保存し、組み込み記憶用の 7 テーブルは作成されません。

新規の SQLite と LanceDB で内蔵メモリを使い、`a2a` が未設定でナレッジ機能も未使用なら、`ai.init()` 後の `hai_ai_` テーブルは 25 個です。`a2a` を有効にすると 3 個、最初の `ai.knowledge.setup()` でさらに 2 個が用意されます。テーブルが見つからない場合は下の作成条件を確認してください。

| テーブル | 作成条件 | 用途 |
| --- | --- | --- |
| [`hai_ai_chat_records`](#table-hai-ai-chat-records) | AI の初期化時 | モデルへのリクエスト、応答、使用量を確認します。 |
| [`hai_ai_sessions`](#table-hai-ai-sessions) | AI の初期化時 | 利用者の会話を一覧にします。 |
| [`hai_ai_context`](#table-hai-ai-context) | AI の初期化時 | 次のモデル応答に使うコンテキストを復元します。 |
| [`hai_ai_persona`](#table-hai-ai-persona) | AI の初期化時 | 選べるペルソナとプロンプトを読み込みます。 |
| [`hai_ai_llm_models`](#table-hai-ai-llm-models) | AI の初期化時 | 実行時に会話モデルを登録します。 |
| [`hai_ai_audio_models`](#table-hai-ai-audio-models) | AI の初期化時 | 実行時に音声モデルを登録します。 |
| [`hai_ai_image_models`](#table-hai-ai-image-models) | AI の初期化時 | 実行時に画像モデルを登録します。 |
| [`hai_ai_mcp_servers`](#table-hai-ai-mcp-servers) | AI の初期化時 | 登録済みの外部ツールサービスを確認します。 |
| [`hai_ai_retrieval_sources`](#table-hai-ai-retrieval-sources) | AI の初期化時 | 検索できる情報源を確認します。 |
| [`hai_ai_memory_extractions`](#table-hai-ai-memory-extractions) | 組み込み記憶 | `latestOnly` の抽出世代を管理します。 |
| [`hai_ai_memory`](#table-hai-ai-memory) | 組み込み記憶 | 会話をまたいで覚えておく情報を保存します。 |
| [`hai_ai_memory_vector_outbox`](#table-hai-ai-memory-vector-outbox) | 組み込み記憶とトランザクションロック | 更新や削除が必要な記憶ベクトルを見つけます。 |
| [`hai_ai_memory_vector_namespace`](#table-hai-ai-memory-vector-namespace) | 組み込み記憶 | アプリ専用の記憶ベクトルコレクションの所属を保存します。 |
| [`hai_ai_memory_vector_scan`](#table-hai-ai-memory-vector-scan) | 組み込み記憶 | 前回のベクトル索引点検を再開します。 |
| [`hai_ai_memory_write_gate`](#table-hai-ai-memory-write-gate) | 組み込み記憶とトランザクションロック | ノード間で記憶の更新を調整します。 |
| [`hai_ai_memory_vector_namespace_write_gate`](#table-hai-ai-memory-vector-namespace-write-gate) | 組み込み記憶とトランザクションロック | ベクトルコレクションの所属の登録を調整します。 |
| [`hai_ai_memory_vector_scan_write_gate`](#table-hai-ai-memory-vector-scan-write-gate) | 組み込み記憶とトランザクションロック | ベクトル索引点検のカーソル更新を調整します。 |
| [`hai_ai_knowledge_documents`](#table-hai-ai-knowledge-documents) | 初回のナレッジ初期化または汎用ベクトル検索 | ナレッジ文書の公開版を確認します。 |
| [`hai_ai_knowledge_collections`](#table-hai-ai-knowledge-collections) | 初回のナレッジ初期化または汎用ベクトル検索 | ナレッジコレクションの次元、世代、公開状態を確認します。 |
| [`hai_ai_a2a_events`](#table-hai-ai-a2a-events) | a2a 設定時 | 実行ごとにイベントを追記します。 |
| [`hai_ai_a2a_journal`](#table-hai-ai-a2a-journal) | a2a 設定時 | エージェント作業の進捗、イベント、メッセージの受領記録を復元します。 |
| [`hai_ai_a2a_contexts`](#table-hai-ai-a2a-contexts) | a2a 設定時 | エージェント会話の所有者を確認します。 |
| [`hai_ai_a2a_messages`](#table-hai-ai-a2a-messages) | a2a 設定時 | 作業で送られたメッセージを取得します。 |
| [`hai_ai_acp_workspaces`](#table-hai-ai-acp-workspaces) | AI の初期化時 | エージェントが使えるプロジェクトとリポジトリを確認します。 |
| [`hai_ai_acp_agents`](#table-hai-ai-acp-agents) | AI の初期化時 | 起動できるコーディングエージェントと接続方法を確認します。 |
| [`hai_ai_acp_sessions`](#table-hai-ai-acp-sessions) | AI の初期化時 | 会話のプロジェクト、ネイティブ ID、実行資源を確認します。 |
| [`hai_ai_acp_locks`](#table-hai-ai-acp-locks) | AI の初期化時 | 同じ会話資源への変更を調整します。 |
| [`hai_ai_acp_managed_sessions`](#table-hai-ai-acp-managed-sessions) | AI の初期化時 | アプリの会話を実行側に紐付けます。 |
| [`hai_ai_acp_managed_requests`](#table-hai-ai-acp-managed-requests) | AI の初期化時 | 同じ提出かを照合します。 |
| [`hai_ai_acp_managed_approvals`](#table-hai-ai-acp-managed-approvals) | AI の初期化時 | 承認待ちの操作を確認します。 |
| [`hai_ai_acp_managed_grants`](#table-hai-ai-acp-managed-grants) | AI の初期化時 | 再利用できる許可範囲と期限を確認します。 |
| [`hai_ai_acp_managed_receipts`](#table-hai-ai-acp-managed-receipts) | AI の初期化時 | 復旧時に元の呼び出し側と実行側の範囲を確認します。 |

### 主キー・索引・列の型

各テーブルの主キーは `id` です。業務上の ID でレコードを関連付け、各操作でスコープ、版、状態を照合します。`version` 列を持つテーブルでは、書き込みごとにストアが新しい版を割り当てます。「—」はデータベースに既定値の定義がないことを示します。以下の表の `JSON` は業務データの形式を表し、PostgreSQL では `JSONB`、MySQL では `JSON`、SQLite では `TEXT` に格納します。MySQL は `id` に `VARCHAR(512)`、省略可能な所属や状態の列に `VARCHAR(255)` を使います。他のデータベースでは `TEXT` を使います。

`object_id`、`session_id`、`status`、`ref_id` は列がある場合に個別の索引を持ちます。`object_id` と `session_id` の両方を持つテーブルには `(object_id, session_id)` の索引もあります。記憶ベクトルの待機キューと管理型 ACP の 5 テーブルは、一括処理に `(updated_at, id)` を使います。索引名は `idx_<テーブル名>_<接尾辞>` で、複合索引の接尾辞は `object_session` または `updated_at` です。

<a id="example-data"></a>

### データベースのレコード ID・版・本文

各レコードに `id`・`version`・`data`・時刻があり、業務データは `data` に入ります。以下は会話レコードの項目の抜粋で、作成・更新時刻は Unix ミリ秒です。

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

`user-42` の `session-42` を保存しています。更新時に `version` を照合すると、その間の変更を検出できます。

<a id="conversations"></a>

### 会話・履歴・ペルソナ

`object_id` で所属を確認し、`session_id` で会話を特定します。呼び出しごとの使用量は履歴、次の生成に使う情報はコンテキストのスナップショット、再利用する役割の指示はペルソナから取得します。リセットするとコンテキストの世代が進みます。名前の変更、リセット、削除は公開 API から行い、保存済みのチャット本文にはアプリの保持方針を適用します。

<a id="table-hai-ai-chat-records"></a>

#### `hai_ai_chat_records`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `chatcmpl-S42_1794873600000_0` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `request` はモデルへの入力、`response` は応答、ツール呼び出し、使用量です。 | [業務データの例](#モデル呼び出し1回の履歴) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |
| `session_id` | `TEXT` | 可 | — | 会話 ID。単独と主体との組に索引があります。 | `session-42` |

<a id="モデル呼び出し1回の履歴"></a>

##### 例 · モデル呼び出し1回の履歴

この主体とセッションで照会すると、`ai.llm.getHistory` は保存済みの `ChatRecord` を返します。`request` と `response` は一回のモデル呼び出しを表します。同じセッション ID でタイトルと作業中のコンテキストを取得できます。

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

呼び出しには 25 ミリ秒かかり、プロバイダーから 33 トークンの使用量が報告されました。最初の選択肢を保存し、ツール呼び出しがあれば `response.toolCalls` に含めます。報告がないときは使用量の 3 項目を 0 で保存します。

<a id="table-hai-ai-sessions"></a>

#### `hai_ai_sessions`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `<session-key>` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `sessionId` と `objectId` で会話を所有者に紐付けます。`title` と `metadata` は表示情報です。`deleted` は古い書き込みによる復元を防ぎます。 | [業務データの例](#利用者の会話一覧) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |

<a id="利用者の会話一覧"></a>

##### 例 · 利用者の会話一覧

既存会話を再度開けるよう、所有者・題名・時刻を保存します。

```json
{
  "sessionId": "session-42",
  "objectId": "user-42",
  "title": "Shipping question",
  "createdAt": 1794873600000,
  "updatedAt": 1794873600000
}
```

題名 Shipping question の一覧情報で、全文ではありません。

<a id="table-hai-ai-context"></a>

#### `hai_ai_context`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `<session-key>` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `scope` は所有範囲、`messages`、`summaries`、`turns` は会話で初期値は空配列です。`epoch` はリセット世代、`active` は生成中や保存待ちのターンです。 | [業務データの例](#次の応答に使う文脈) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |
| `session_id` | `TEXT` | 可 | — | 会話 ID。単独と主体との組に索引があります。 | `session-42` |

<a id="次の応答に使う文脈"></a>

##### 例 · 次の応答に使う文脈

再開に必要なメッセージ・要約・ターンを保存し、リセット後の古い書き込みを防ぎます。

```json
{
  "messages": [],
  "summaries": [],
  "turns": [],
  "epoch": "epoch-42",
  "updatedAt": 1794873600000
}
```

空配列は未保存、epoch は会話状態の世代です。

<a id="table-hai-ai-persona"></a>

#### `hai_ai_persona`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `persona-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `name`、`systemPrompt`、`traits` は名前、システムプロンプト、スタイルを保持します。`metadata` に追加情報を保存できます。 | [業務データの例](#繰り返し使う-ai-の役柄) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |

<a id="繰り返し使う-ai-の役柄"></a>

##### 例 · 繰り返し使う AI の役柄

役柄の指示や口調を保存して会話で選びます。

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

user-42 の Support 役で、保存だけではモデルを呼び出しません。

<a id="resource-catalogs"></a>

### 実行時のリソースカタログ

一覧取得時に起動設定とデータベースの登録を ID ごとに統合します。設定由来の項目は設定元にあり、テーブルには実行時に登録した項目が入ります。実行時の登録は各カタログの `remove` で削除します。接続用の資格情報を含む場合があるため、閲覧権限はアプリが管理します。

<a id="table-hai-ai-llm-models"></a>

#### `hai_ai_llm_models`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `chat-model` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `id` でモデルを識別し、ほかの項目にプロトコル、モデル名、接続設定を保存します。 | [業務データの例](#登録した対話モデル) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="登録した対話モデル"></a>

##### 例 · 登録した対話モデル

モデル ID に対応する接続や設定を共有します。

```json
{
  "id": "chat-model"
}
```

chat-model は登録番号で、接続・秘密情報は省略し、ID だけでは接続できません。

<a id="table-hai-ai-audio-models"></a>

#### `hai_ai_audio_models`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `audio-model` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 文字起こしや音声合成モデルの定義で、ID と接続設定を持ちます。 | [業務データの例](#登録した音声モデル) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="登録した音声モデル"></a>

##### 例 · 登録した音声モデル

認識・合成に使えるモデルを登録します。

```json
{
  "id": "speech-model"
}
```

speech-model は例の ID で、対応操作や接続の詳細は省略しています。

<a id="table-hai-ai-image-models"></a>

#### `hai_ai_image_models`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `image-model` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 画像モデル ID、サービスへの接続、既定のパラメーター。 | [業務データの例](#登録した画像モデル) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="登録した画像モデル"></a>

##### 例 · 登録した画像モデル

画像生成・編集用のモデルを登録します。

```json
{
  "id": "image-model"
}
```

image-model は登録 ID で、生成済み画像や画像バイトではありません。

<a id="table-hai-ai-mcp-servers"></a>

#### `hai_ai_mcp_servers`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `tools-server` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 外部 MCP サーバーの接続方式、アドレス、呼び出し設定。 | [業務データの例](#接続する外部ツールサービス) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="接続する外部ツールサービス"></a>

##### 例 · 接続する外部ツールサービス

MCP サービスの接続先や認証設定を登録します。

```json
{
  "id": "mcp-docs"
}
```

mcp-docs はサービス ID で、秘密はツール一覧やモデルへ送りません。

<a id="table-hai-ai-retrieval-sources"></a>

#### `hai_ai_retrieval_sources`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `support-source` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 検索元の ID、種類、接続設定。 | [業務データの例](#資料を検索する信源) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

同じ ID が起動設定とデータベースにあれば、起動時の定義を使います。`__deleted` は実行時登録の削除を示します。認証情報はサーバー側で扱います。

<a id="資料を検索する信源"></a>

##### 例 · 資料を検索する信源

検索する資料の信源を登録します。

```json
{
  "id": "docs-source"
}
```

docs-source は信源 ID で、取得済み本文ではありません。接続先は完全な記録にあります。

<a id="memory-storage"></a>

### 組み込み記憶と索引の調整

リレーショナルの書き込みを確定した後は、待機キューがベクトル索引に反映します。記憶の検索はリレーショナルの現在版を照合します。削除した記録は直ちに検索結果から外れ、残ったベクトルは同期と点検で取り除きます。書き込みロック用の表にはそれぞれ `id = 1` の調整行があり、ストアが `marker` を `0` で初期化し、トランザクション内で反転します。

<a id="table-hai-ai-memory-extractions"></a>

#### `hai_ai_memory_extractions`

`id` は `objectId` のダイジェストで、`data.generation` が現在の抽出を表します。`version`、`created_at`、`updated_at` は記憶テーブルと同じ形式です。記憶の書き込みと終了時の削除ではロック中に世代を照合します。中断後は同じ主体の新しい抽出で引き継げます。

<a id="table-hai-ai-memory"></a>

#### `hai_ai_memory`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `memory-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `content`、`type`、`importance` は内容、種類、重要度です。範囲、参照回数、ベクトルとその版も保持できます。 | [業務データの例](#会話をまたいで覚える内容) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |
| `memory_vector_key` | `VARCHAR(512)`（MySQL のみ） | 可 | JSON から生成 | ベクトル配列がある行の索引キー。`data.vectorId` がなければ `id` を使用します。 | `memory-42` |

記憶の検索には関係テーブルの現在の版が指すベクトルを使います。PostgreSQL は範囲を JSONB GIN で索引化します。MySQL は `data.vectorId` から生成する NULL 許容の `VARCHAR(512)` 列 `memory_vector_key` に索引を設定します。ベクトルがありリビジョン ID がないレコードは、記憶の業務キー `id` を使います。

<a id="会話をまたいで覚える内容"></a>

##### 例 · 会話をまたいで覚える内容

許可された事実や好みを保存して後の会話で使います。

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

user-42 が簡潔な回答を好む記憶で、重要度0.7、参照0回です。全文履歴とは別です。

<a id="table-hai-ai-memory-vector-outbox"></a>

#### `hai_ai_memory_vector_outbox`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `memory-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `memoryId`、`updatedAt`、`attempts` は作業の対象、時刻、試行回数です。`token`、`retireUntil`、`cooldown` は取得、延期、間隔の調整に使います。 | [業務データの例](#検索索引へ同期すべき記憶) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="検索索引へ同期すべき記憶"></a>

##### 例 · 検索索引へ同期すべき記憶

本文更新と索引更新の失敗を分け、後で補完する作業を残します。

```json
{
  "memoryId": "memory-42",
  "updatedAt": 1794873600000,
  "attempts": 0
}
```

memory-42 は同期待ち・未試行で、記憶本文の複製ではありません。

<a id="table-hai-ai-memory-vector-namespace"></a>

#### `hai_ai_memory_vector_namespace`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `namespace` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `namespace` と `owner` でアプリ専用のベクトルコレクションを特定します。 | [業務データの例](#記憶を書き込むベクトル空間) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="記憶を書き込むベクトル空間"></a>

##### 例 · 記憶を書き込むベクトル空間

関係データベースにコレクションの所属を一件登録し、アプリの全インスタンスが共有します。

```json
{
  "namespace": "orders",
  "owner": "688b8ef73cac470fbea1e0bfcbf0eed0"
}
```

このレコードは `hai_m_orders_688b8ef73cac470fbea1e0bfcbf0eed0` を特定します。同じ名前空間でも、別の関係データベースを使うアプリは異なる `owner` を登録します。

<a id="table-hai-ai-memory-vector-scan"></a>

#### `hai_ai_memory_vector_scan`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `scan` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | コレクション、カーソル、取得状態を保持します。`updatedAt` は次回取得時刻か現在の取得期限です。 | [業務データの例](#索引点検の前回位置) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="索引点検の前回位置"></a>

##### 例 · 索引点検の前回位置

索引を分割点検し、毎回最初から走査しないための進捗です。

```json
{
  "updatedAt": 1794873600000,
  "collection": "hai_ai_memory",
  "cursor": "memory-42",
  "leased": true
}
```

collection と cursor が再開位置で、leased 時の updatedAt は担当期限です。

<a id="table-hai-ai-memory-write-gate"></a>

#### `hai_ai_memory_write_gate`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 不可 | — | 初期化で挿入する一行の固定主キー。 | `1` |
| `marker` | `INTEGER` | 不可 | — | 初期値は `0`。書き込み時に `0` と `1` を切り替えて行をロックします。 | `0` |

<a id="記憶書き込みを調整"></a>

##### 例 · 記憶書き込みを調整

各ノードはトランザクション内でこの行をロックしてから記憶の書き込みを確定します。

```json
{
  "id": 1,
  "marker": 0
}
```

id:1 の1行で、marker:0 は初期値です。本文や処理件数ではありません。

<a id="table-hai-ai-memory-vector-namespace-write-gate"></a>

#### `hai_ai_memory_vector_namespace_write_gate`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 不可 | — | 初期化で挿入する一行の固定主キー。 | `1` |
| `marker` | `INTEGER` | 不可 | — | 初期値は `0`。書き込み時に `0` と `1` を切り替えて行をロックします。 | `0` |

<a id="索引の所属の登録を調整"></a>

##### 例 · 索引の所属の登録を調整

初回起動時にこの行をロックし、各ノードが同じコレクションの所属を使います。

```json
{
  "id": 1,
  "marker": 0
}
```

id:1 の1行で、marker:0 は初期値です。本文や処理件数ではありません。

<a id="table-hai-ai-memory-vector-scan-write-gate"></a>

#### `hai_ai_memory_vector_scan_write_gate`

PostgreSQL で巡回を取得するときは `FOR UPDATE SKIP LOCKED` を使います。他のノードがロック中なら次のポーリングで再確認します。調整行がない場合は `Memory vector scan checkpoint unavailable` を記録します。取得後のカーソル保存とリース解放では書き込みロックを待ち、バージョンとリース期限を確認します。

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `INTEGER` | 不可 | — | 初期化で挿入する一行の固定主キー。 | `1` |
| `marker` | `INTEGER` | 不可 | — | 初期値は `0`。書き込み時に `0` と `1` を切り替えて行をロックします。 | `0` |

<a id="点検進捗の更新を調整"></a>

##### 例 · 点検進捗の更新を調整

PostgreSQL での取得時は行ロックだけを使い、進捗を保存するときに `marker` を切り替えます。

```json
{
  "id": 1,
  "marker": 0
}
```

id:1 の1行で、marker:0 は初期値です。本文や処理件数ではありません。

<a id="knowledge-storage"></a>

### ナレッジの公開マニフェスト

取り込みではチャンクのベクトルを先に書き込み、次にマニフェストの `current` を公開します。コレクションを削除すると削除済みの印が残り、古いベクトルの清掃中も Knowledge、汎用ベクトル検索、RAG の結果から除外されます。保留中の清掃は `ai.knowledge.repair({ collection })` で再開できます。

<a id="table-hai-ai-knowledge-documents"></a>

#### `hai_ai_knowledge_documents`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `<document-key>` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `current` は公開済みの本文、チャンク、エンティティ、`pending` は公開待ち、`garbage` は外部索引から削除する版です。 | [業務データの例](#知識文書の公開版) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所属のナレッジコレクション。集合別の検索に使います。 | `hai_ai_knowledge` |
| `session_id` | `TEXT` | 可 | — | コレクションの世代。コレクション名との組で検索します。 | `generation-42` |

<a id="知識文書の公開版"></a>

##### 例 · 知識文書の公開版

本文・分割・ベクトルを同じ公開版として扱うための記録です。

```json
{
  "collection": "hai_ai_knowledge",
  "generation": "generation-42",
  "documentId": "doc-42"
}
```

doc-42 の世代を特定する抜粋で、行があるだけで公開済みとは判断しません。

<a id="table-hai-ai-knowledge-collections"></a>

#### `hai_ai_knowledge_collections`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `hai_ai_knowledge` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `collection` と `dimension` は名前と次元、`generation` と `deleted` は参照できる世代を決めます。 | [業務データの例](#知識文書をまとめる集合) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="知識文書をまとめる集合"></a>

##### 例 · 知識文書をまとめる集合

次元と世代で再構築前の結果や遅れた書き込みを分けます。

```json
{
  "collection": "hai_ai_knowledge",
  "dimension": 3,
  "generation": "generation-42",
  "deleted": false
}
```

現在は3次元の generation-42 で、削除されていません。

<a id="a2a-storage"></a>

### A2A のタスクとメッセージ

A2A が信頼済みの呼び出し元からメッセージを受け付けると、タスクの実行世代、応答の進捗、終了状態をジャーナルに記録します。コンテキストとメッセージの行には所属と受領情報を保存します。実行期限とジャーナルの上限がタスクの実行を制限し、保存したタスクの保持方針はホストが管理します。

<a id="table-hai-ai-a2a-events"></a>

#### `hai_ai_a2a_events`

`object_id` はタスク ID、`ref_id` は実行 ID です。主キー `id` は実行 ID と 6 桁の連番で構成し、`data` に `sequence` と `event` を保存します。版と時刻はジャーナルと同じ形式です。イベントとスナップショットは同時にコミットします。購読は実行と連番でページを取得し、世代交代時に古いイベントを削除します。

<a id="table-hai-ai-a2a-journal"></a>

#### `hai_ai_a2a_journal`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `task-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `owner`、`executionId`、`leasedUntil`、`deadline` は担当と期限、タスク、`eventCount`、`eventBytes`、受領記録、メッセージ、結果は進捗を記録します。 | [業務データの例](#エージェント作業の進捗) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |
| `ref_id` | `TEXT` | 可 | — | 関連コンテキスト ID。タスクの検索索引があります。 | `context-42` |

A2A は共有ストアの時計で期限を判断し、イベントの保存時にレコードの版を照合します。完了したメッセージの受領記録に自動削除期限はありません。

実行器は `ai.a2a.getCallerIdentity(context)` で、現在の要求のキー ID、スコープ、有効な権限を読み取ります。これらの項目は SDK のリクエストコンテキストに入り、タスクとメッセージは検証済みの呼び出し元 ID に関連付けられます。 [A2A 実行器の認可](../function/ai.ja.md#a2a-http-example)

<a id="エージェント作業の進捗"></a>

##### 例 · エージェント作業の進捗

切断やノード変更後も状態と配達済み情報を確認する記録です。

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

execution-42 は未完了で、担当期限と全体期限が別々にあります。

<a id="table-hai-ai-a2a-contexts"></a>

#### `hai_ai_a2a_contexts`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `context-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `owner` はこのコンテキストの信頼済み主体です。 | [業務データの例](#エージェント会話の所有者) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="エージェント会話の所有者"></a>

##### 例 · エージェント会話の所有者

context を主体に結び、ID だけで他人の作業を読ませないための情報です。

```json
{
  "owner": "user-42"
}
```

user-42 の所有で、会話本文や他者への許可ではありません。

<a id="table-hai-ai-a2a-messages"></a>

#### `hai_ai_a2a_messages`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `message-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | メッセージ ID、タスク、任意のコンテキスト、送信側の役割、パート、作成時刻。 | [業務データの例](#エージェント作業のメッセージ) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |
| `object_id` | `TEXT` | 可 | — | 所有主体。主体別の検索索引があります。 | `user-42` |
| `status` | `TEXT` | 可 | — | 関連タスクの状態。絞り込み用の索引があります。 | `completed` |

<a id="エージェント作業のメッセージ"></a>

##### 例 · エージェント作業のメッセージ

利用者やエージェントのメッセージを作業に結びます。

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

task-42 に利用者が配送方針を尋ねた例です。

<a id="acp-storage"></a>

### ACP セッションと実行権限

管理型セッションは作業領域、エージェント、ネイティブセッション、実行リソースの関連を保持します。ターン、制御要求、対話の復旧には、保存済みの受領記録、承認、付与済み権限を使用します。ACP の保守処理が期限切れの承認と権限を取り除きます。実行イベントは Runner のタスク ID とイベント番号で続きから読めます。

<a id="table-hai-ai-acp-workspaces"></a>

#### `hai_ai_acp_workspaces`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `project` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 保存先やアクセス可能なリポジトリを含む作業空間の定義。 | [業務データの例](#エージェントが使う作業空間) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="エージェントが使う作業空間"></a>

##### 例 · エージェントが使う作業空間

許可済みの作業区とリポジトリを登録します。

```json
{
  "id": "workspace-42"
}
```

workspace-42 は登録 ID で、会話や実行中プロセスではありません。

<a id="table-hai-ai-acp-agents"></a>

#### `hai_ai_acp_agents`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `coder` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | 実行モード、アダプター、モデル、許可環境を含むエージェント定義。 | [業務データの例](#起動できるコーディングエージェント) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="起動できるコーディングエージェント"></a>

##### 例 · 起動できるコーディングエージェント

種類や起動・接続方法を登録します。

```json
{
  "id": "agent-42"
}
```

agent-42 は定義番号で、登録だけでは実行を開始しません。

<a id="table-hai-ai-acp-sessions"></a>

#### `hai_ai_acp_sessions`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `session-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | エージェント、作業空間、リポジトリ、ブランチ、モデル、MCP、現在のコンテナ。明示的な再開に成功すると `nativeId` を更新します。 | [業務データの例](#エージェント会話に結ぶプロジェクトと資源) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="エージェント会話に結ぶプロジェクトと資源"></a>

##### 例 · エージェント会話に結ぶプロジェクトと資源

再接続時に同じ環境を見つけるための関連です。

```json
{
  "id": "acp-session-42",
  "agentId": "agent-42",
  "workspaceId": "workspace-42",
  "cwd": "/workspace/orders"
}
```

指定パスは管理環境内で、公開 URL ではありません。

<a id="table-hai-ai-acp-locks"></a>

#### `hai_ai_acp_locks`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `session-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `owner` は現在の資源操作の取得者で、空の場合もあります。 | [業務データの例](#同じ会話資源の同時変更を避ける) |
| `created_at` | `BIGINT` | 不可 | — | 作成時刻。Unix ミリ秒。 | `1794873600000` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新時刻。Unix ミリ秒。 | `1794873600000` |

<a id="同じ会話資源の同時変更を避ける"></a>

##### 例 · 同じ会話資源の同時変更を避ける

開始・復旧・解放時の操作担当を一時保存します。

```json
{
  "owner": null
}
```

owner:null は操作担当なしで、利用権や削除済みの証明ではありません。

<a id="table-hai-ai-acp-managed-sessions"></a>

#### `hai_ai_acp_managed_sessions`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `session-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `scope`、`workerScope`、`workerId` は呼び出し元と実行側の紐付け、`request`、`mode`、任意の履歴とフラグは実行状態です。 | [業務データの例](#アプリ会話と実行側を結ぶ) |
| `created_at` | `TEXT` | 不可 | — | 作成時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | 最終更新時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="アプリ会話と実行側を結ぶ"></a>

##### 例 · アプリ会話と実行側を結ぶ

呼び出し側と実行側の範囲・参照を保存します。

```json
{
  "workerId": "worker-42",
  "mode": "shared"
}
```

worker-42 は実行側番号で shared モードですが、番号だけではアクセスできません。

<a id="table-hai-ai-acp-managed-requests"></a>

#### `hai_ai_acp_managed_requests`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `<request-key>` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `fingerprint` で同じリクエスト ID の内容が一致するか確認します。 | [業務データの例](#同じ提出かを判別) |
| `created_at` | `TEXT` | 不可 | — | 作成時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | 最終更新時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="同じ提出かを判別"></a>

##### 例 · 同じ提出かを判別

同じ番号に別の操作を載せる再試行を検出します。

```json
{
  "fingerprint": "<request-digest>"
}
```

fingerprint は内容の摘要で、入力文や応答本文ではありません。

<a id="table-hai-ai-acp-managed-approvals"></a>

#### `hai_ai_acp_managed_approvals`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `approval-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `scope`、`sessionId`、`deadline` が所有者と期限を指定します。受け付けると `receipt` が加わります。通常の応答では消費前は `decision` または `elicitation.decision` に応答が入ります。 | [業務データの例](#人の承認を待つ操作) |
| `created_at` | `TEXT` | 不可 | — | 作成時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | 最終更新時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="人の承認を待つ操作"></a>

##### 例 · 人の承認を待つ操作

承認待ちと期限を共有し、別ノードでも判断できるようにします。

```json
{
  "sessionId": "acp-session-42",
  "deadline": "2026-11-17T00:01:00.000Z"
}
```

decision がないので未承認で、期限経過も同意を意味しません。

##### ノードの認可と応答の再送

任意の `execution.nodeId` は親 Worker のみを指定します。`acpPolicy.allowNode(scope, agentId, nodeId)` の許可が必須で、共有時は共有主体も確認します。通常の承認と機密項目のないフォームでは、`approvals.respond` と `elicitations.respond` は、同じ主体が同じ内容をデータベース時刻で 24 時間以内に再送すると元の `{ id, acceptedAt }` を返します。内容が異なると `ACP_CONFLICT` です。実行時に権限を再確認し、消費後は所有者、ダイジェスト、時刻のみを期限まで保持します。

文字列項目の一つでも `writeOnly: true` ならイベントに `delivery: "memory"` が付きます。回答全体は元の実行プロセスで一度だけ受け取ります。表示前にそのプロセスへ送信できることを確認してください。サーバーが主体、セッション、タスク、実行世代、期限と各項目の制約を再確認します。待機中は所有者と配送情報のみを記録し、受理後は回答やそのダイジェストを含まない受領記録を 24 時間保持します。二重送信は `ACP_CONFLICT`、別ノード、再起動後や配送未確認の場合は `ACP_DELIVERY_UNAVAILABLE`（`hai:ai:085`、409）を返します。元のノードに戻るか新しいフォームを要求し、自動再送は避けてください。

通常のフォーム回答を消費した後の `data.receipt` の抜粋です。時刻は DB の UTC 文字列です。ダイジェストは省略しています。 [応答を送る](../function/ai.ja.md#acp-replies)

```json
{"type":"elicitation","acceptedAt":"2026-11-17T00:00:00.000Z","digest":"…"}
```

<a id="table-hai-ai-acp-managed-grants"></a>

#### `hai_ai_acp_managed_grants`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `grant-42` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `id`、`scopeKey`、`summary` は許可の識別情報です。`sessionId` で会話を絞り、`expires` と `revoked` で有効性を判断します。 | [業務データの例](#後で再利用できる許可範囲) |
| `created_at` | `TEXT` | 不可 | — | 作成時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | 最終更新時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="後で再利用できる許可範囲"></a>

##### 例 · 後で再利用できる許可範囲

継続許可の範囲を保存し、毎回主体・会話・期限を確認します。

```json
{
  "id": "grant-42",
  "scopeKey": "scope-42",
  "summary": "Read project files",
  "expires": "2026-11-17T00:01:00.000Z"
}
```

プロジェクト読取の限定許可で、任意操作への永久許可ではありません。

<a id="table-hai-ai-acp-managed-receipts"></a>

#### `hai_ai_acp_managed_receipts`

| 項目 | 型 | NULL | 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | このレコードの主キー。 | `<execution-key>` |
| `version` | `VARCHAR(36)` | 不可 | — | 今回の書き込み版。間に他の更新があったか確認します。 | `6fdb3344-5197-490b-a36d-2d43ce7cc3ba` |
| `data` | `JSON` | 不可 | — | `scope` と `workerScope` に元の呼び出し範囲と実行範囲を保存します。 | [業務データの例](#復旧時に元の呼び出し範囲を確認) |
| `created_at` | `TEXT` | 不可 | — | 作成時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | 最終更新時刻。UTC 文字列。 | `2026-11-17T00:00:00.000Z` |

バックグラウンド処理は `(updated_at, id)` の索引でページを取得します。

<a id="復旧時に元の呼び出し範囲を確認"></a>

##### 例 · 復旧時に元の呼び出し範囲を確認

復旧しても元の主体を確認する関連情報です。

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

両 scope は team-1 の user-42 で、別主体は番号だけで結果を読めません。

<a id="vector-collections"></a>

## ベクトルコレクション

| 書き込み元 | 既定のコレクション | 読み込みと清掃 |
| --- | --- | --- |
| `ai.knowledge.ingest`、`ingestBatch` | `hai_ai_knowledge` | 検索は現在の公開版を使います。文書やコレクションの公開を取り消すと、ベクトルの清掃中も検索結果から外れます。 |
| 組み込みの `ai.memory` | `hai_m_<namespace>_<owner>`。名前空間の既定値は `default` | データベースが小文字の 16 進数 32 桁の所有 ID を保持します。初回のベクトル書き込みで作成し、同期と点検で不要なベクトルを取り除きます。 |
| Mem0 | `hai_ai_memory` | Qdrant は所有者を `user_id`、本文を `data` に保存します。更新には空でない `hai_revision` が必要です。書き込み時にも一致を確認します。`metadata: {}` を渡すと分類を含む `hai_metadata` が消去されます。 |

[VecDB](vecdb.ja.md) に書き込むナレッジのチャンクの抜粋です。例のコレクションは 3 次元です。実際の長さは利用する埋め込みモデルで決まります。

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

`revision` は取り込みごとに生成され、`documentId` はアプリが渡します。再取り込みすると新しいベクトル ID が割り当てられ、検索時には公開マニフェストを照合します。 [ベクトルの保存先を設定する](../configuration/ai.ja.md#shared-qdrant)

<a id="cache-and-runtime"></a>

## キャッシュ・ファイル・実行時のデータ

| データ | 管理元と保持期間 |
| --- | --- |
| Redis のキー種別 | AI が管理するキー種別は 0 件です。ブラウザーのリアルタイム音声接続用の短期チケットは [IAM](iam.ja.md) が管理し、接続時に消費します。 |
| 一時モデルクライアント | サーバーのプロセス内で `llm.tempModelCacheTtl` の期間だけキャッシュします。既定は 600000 ミリ秒で、期限後は必要なときに再作成し、AI の終了時に解放します。 |
| モデルとツールへの接続、音声チャンク、実行中のタスク | リクエスト、セッション、接続の有効期間中だけ、サーバープロセスやブラウザーが保持します。再起動後は設定から接続を作り直します。 |
| 解析用の入力と生成したメディア | アプリがファイル名と内容を渡し、解析ではテキスト、メディア処理では結果またはチャンクを受け取ります。原本と結果はアプリやプロバイダーが保存します。必要ならアプリから [Storage](storage.ja.md) にアップロードできます。 |
| モデルサーバーの重み | ビルドツールが別途デプロイするモデルサーバー向けにスナップショットを準備します。`HAI_MODEL_OUTPUT_DIR` でキャッシュのルートを指定できます。完了記録は取得元、リビジョン、ファイル名、バイト数を保持し、読み込み前の検証に使います。 [モデルコンテナーの準備と実行](../../../packages/ai/models/README.md) |
| ACP の作業領域と実行イベント | 作業領域の資料はエージェントとホストの方針に従います。管理型実行とイベントは Runner が保存し、アプリはタスク ID とイベント番号で読み込みます。 [Runner のテーブルと保持期間](runner.ja.md) |

<a id="api-payloads"></a>

## API の応答

次はソース ID `shipping-docs`、コレクション `hai_ai_knowledge` を利用した `ai.retrieval.retrieve` の成功時の `data` です。`duration` はミリ秒です。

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

画面では `citation.title` と `url` で出典へのリンクを作り、`documentId` と `chunkId` で文書とチャンクを特定できます。RAG の `data.citations` には回答で使った出典が入ります。ストリームでは検索コンテキスト、テキスト差分、完了イベントの順に届きます。 [検索・出典・ストリーム応答](../function/ai.ja.md#rag)

`shipping.txt` を `ai.file.parse` でローカル解析した場合の `data` です。ページ数や文字数の上限で抜粋を返したときは `metadata.truncated` が立つため、画面から原本へ案内できます。

```json
{
  "text": "Express delivery takes two business days.",
  "method": "text",
  "metadata": { "filename": "shipping.txt", "charCount": 41 }
}
```
