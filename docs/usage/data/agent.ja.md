# Hai Agent データ構造

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[最小例](../function/agent.ja.md#quick-start) · [API 一覧](../function/agent.ja.md#api-reference) · [設定](../configuration/agent.ja.md)

[ACP の実行と復旧](../development/ai-acp.ja.md)

タスクを開き直す際、タスク ID で会話履歴を読み、ターン ID で元の送信を照合し、Runner の受領情報で実行イベントの続きを取得します。タスク、添付、ナレッジ、成果物、個人設定は認証済みアカウントに紐付きます。所有者 `owner` は `SHA256(JSON.stringify([tenantId, userId]))` です。テナントは `agent.tenant`、ユーザー ID は検証済みの IAM セッションから取得します。

<a id="database"></a>

## データベース

起動時に RelDB に 6 つのテーブルを作成します。開発時の既定は SQLite、本番は共有 PostgreSQL または MySQL です。成果物の画面を無効にしてもバージョンテーブルを初期化します。以下の初期値はアプリが書き込みます。NULL 許容列では暗黙の `NULL` を使用できます。

| テーブル | 保存内容 |
| --- | --- |
| `hai_agent_tasks` | タスク名、実行設定、管理対象のセッションとの関連付け。 |
| `hai_agent_turns` | ユーザーメッセージ、送信状態、受領情報、最終回答、イベント要約。 |
| `hai_agent_resources` | 添付、ナレッジ、成果物、承認待ちの記憶候補。 |
| `hai_agent_memory_decisions` | 所有者と出所ごとに保存または破棄の決定を記録し、重複書き込みを防止します。 |
| `hai_agent_resource_versions` | 成果物の変更不可のバージョン情報、オブジェクトキー、チェックサム。 |
| `hai_agent_preferences` | アカウントの既定エージェント、方式、音声、記憶設定。 |

### `hai_agent_tasks`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主キー | 不可 | 作成時にクライアントが指定する UUID。 | `11111111-1111-4111-8111-111111111111` |
| `owner` | TEXT | 不可 | 認証済み主体のハッシュ。 | `4b2f…` |
| `updated_at` | BIGINT | 不可 | 作成・更新時の Unix ミリ秒。履歴の並び順に使います。 | `1796000000000` |
| `acp_id` | TEXT | 可 | 初期値は `NULL`。送信時にセッションを関連付け、設定保存やアーカイブで関連付けを解除することがあります。 | `NULL` |
| `data` | JSON | 不可 | `id/title/archived/settings/acpId?/acpMode?/generation/carry/startedAt`。初期値は空のタイトル、未アーカイブ、世代 `0`、履歴の引き継ぎなしです。 | `{"title":"リリースノートの確認","archived":false}`（抜粋） |

索引は `(owner, updated_at)` と `(owner, acp_id)` です。タスク詳細では `acpId` を省略し、送信時にサーバーが関連を解決します。アーカイブ後もタスクとターンを保存し、履歴を切り替えて参照できます。

### `hai_agent_turns`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主キー | 不可 | ターンの UUID。管理対象の送信の冪等キーにもなります。 | `22222222-2222-4222-8222-222222222222` |
| `owner` | TEXT | 不可 | タスクと同じ認証済み主体。 | `4b2f…` |
| `task_id` | TEXT | 不可 | 所有者を確認したタスク ID。 | `11111111-1111-4111-8111-111111111111` |
| `created_at` | BIGINT | 不可 | DB の時計による Unix ミリ秒。 | `1796000000100` |
| `status` | TEXT | 不可 | 初期値は `submitting`。受理、実行、終了を追跡します。 | `succeeded` |
| `data` | JSON | 不可 | `id/task/text/status/startedAt` と任意の `receipt/output/plan/estimate/compressed/eventSummary`。内部の `revision` は条件付き更新用です。`submission` は入力のハッシュ、期限、セッション ID を保持します。 | `{"status":"succeeded","output":{"stopReason":"end_turn"}}`（抜粋） |

索引は `(task_id, created_at)` です。タスク行のトランザクションで同じタスクの予約を直列化します。再送時は所有者と同じターン ID の入力を照合します。予約の初期期限は 15 分です。送信前にセッションを紐付け、受領情報は Runner の保持期間に従って確認します。外部の結果を確定できない場合は `unknown` を表示することがあります。

### `hai_agent_resources`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主キー | 不可 | アップロード、作成、ツールによる公開時の UUID。 | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | 不可 | 参照、編集、取得、公開を許可する主体。 | `4b2f…` |
| `kind` | TEXT | 不可 | `file`、`knowledge`、`artifact`、`memory-proposal`。 | `artifact` |
| `created_at` | BIGINT | 不可 | 登録時の Unix ミリ秒。 | `1796000000200` |
| `data` | JSON | 不可 | `id/kind/title` と、種別に応じたサイズ、MIME 型、現在の版、プロジェクト、Git revision、変更ファイルなど。 | `{"kind":"artifact","title":"workspace.patch","project":"release"}`（抜粋） |

索引は `(owner, kind, created_at)` です。一覧は最大 100 件で、末尾の時刻と ID がカーソルになります。記憶候補は確定または破棄した後に削除します。ナレッジを削除すると Knowledge コレクションとリソース行を削除します。

### `hai_agent_memory_decisions`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主キー | 不可 | 提案 ID または所有者とターンから生成した ID。 | `33333333-3333-4333-8333-333333333333` |
| `owner` | TEXT | 不可 | 所有者。 | `df28…` |
| `state` | TEXT | 不可 | 最初は `saving` または `discarded`。保存が成功すると `saved`。 | `saved` |
| `attempt` | TEXT | 不可 | 処理ごとの UUID。 | `11111111-1111-4111-8111-111111111111` |
| `started_at` | BIGINT | 不可 | データベースで記録した開始時刻（Unix ミリ秒）。 | `1796000000000` |

書き込み失敗時に処理権を解放します。15 分以上中断した場合、再試行の前に出所から既存の記憶を確認します。決定は保持され、削除した記憶は再実行でも復元されません。

### `hai_agent_resource_versions`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `id` | TEXT 主キー | 不可 | リソース ID と版の組み合わせ。 | `33333333-3333-4333-8333-333333333333:2` |
| `owner` | TEXT | 不可 | リソースを所有する主体。 | `4b2f…` |
| `resource_id` | TEXT | 不可 | 現行リソース行の UUID。 | `33333333-3333-4333-8333-333333333333` |
| `version` | INTEGER | 不可 | `1` から始まり、保存成功時に増えます。 | `2` |
| `created_at` | BIGINT | 不可 | 版を作成した Unix ミリ秒。 | `1796000000300` |
| `data` | JSON | 不可 | `{ ref, key, checksum }`。版のメタデータ、Storage のキー、16 進 SHA-256 を含みます。 | `{"ref":{"version":2},"key":"agent/…","checksum":"ab34…"}`（マスク済みの抜粋） |

`(owner, resource_id, version)` は一意です。保存時に `baseVersion` を照合し、版の追加と現行リソースの更新を 1 トランザクションで実行します。履歴は最大 100 版を返します。過去版の復元は下書きを読み込みます。失敗した書き込みは、確定済みの版から参照されていないと確認できた場合に削除します。

### `hai_agent_preferences`

| 列 | 型 | NULL | 初期値と用途 | 例 |
| --- | --- | --- | --- | --- |
| `owner` | TEXT 主キー | 不可 | 認証済み主体ごとに 1 行。 | `4b2f…` |
| `data` | JSON | 不可 | `agentId/mode/voice/preference/memoryRead/memoryWrite`。未保存時の値は空の Agent、`auto`、空の音声・指示、`false`、`confirm` です。最初の保存で行を作成します。 | `{"mode":"auto","memoryRead":false,"memoryWrite":"confirm"}`（抜粋） |

<a id="cache"></a>

## キャッシュとブラウザーの状態

| キー | 値と保持期間 |
| --- | --- |
| `hai:kit:ratelimit:{<digest>}` | レート制限のキー族は 1 つです。正規化した信頼済みクライアントアドレスで `clientKey` を作り、`["agent", windowMs, clientKey]` の JSON を SHA-256 でハッシュ化します。初期値は `{count:1, resetAt:初回時刻+windowMs}`。時刻はミリ秒です。既定は 60 秒に 360 件で、加算しても TTL は維持します。超過は 429 を返します。本番は Redis を共有し、開発ではメモリを使用できます。 |
| `agent_session` | IAM のアクセストークンを保持する HttpOnly、SameSite=Strict Cookie。`NODE_ENV` または `HAI_CORE_ENV` が `production` なら、E2E テスト中も Secure が有効です。有効期間は IAM の応答から取得し、ログアウト確認後に削除します。 |
| `agent-active-task` | タブの `sessionStorage` にあるタスク UUID。再読み込みで元のタスクを開き、サーバーは所有者を再確認します。 |

既定の設定で、信頼済みアドレスからの初回要求が 1796000000000 ミリ秒に到着した場合の値を示します。

| フィールド | 型 | 初期値と用途 | 例 |
| --- | --- | --- | --- |
| `count` | 正の整数 | 初回は 1 です。同じアドレスと期間の要求ごとに加算します。 | `1` |
| `resetAt` | 整数（Unix ミリ秒） | 初回の時刻に期間のミリ秒数を加えます。加算時も保持し、再試行までの待ち時間を計算します。 | `1796000060000` |

言語 Cookie `PARAGLIDE_LOCALE` とテーマは各フレームワークが管理します。ツールの受領情報には Runner を再利用し、権限ルール、ネイティブセッション、入力要求の期限は AI/ACP が管理します。 [Runner のデータ](runner.ja.md) · [AI のデータ](ai.ja.md)

<a id="files"></a>

## ファイルとベクトル

| データ | 保存とアクセス |
| --- | --- |
| 添付とプロジェクトのパッチ | Storage キーは `agent/<owner>/<resourceId>`。添付は最大 8 MiB。パッチのプレビューは先頭 128,000 バイトと `partial` を返し、権限のあるダウンロードで全体を取得できます。 |
| バージョン付き成果物 | Storage キーは `agent/<sha256(owner)>/artifacts/<resourceId>/<uuid>`。版ごとに内容を保存し、読み取り時にチェックサムを照合します。編集できる Markdown、HTML、表、グラフは最大 1 MiB、メディアとその他の成果ファイルは最大 50 MiB です。 |
| ナレッジと個人の記憶 | コレクションは `agent_k_<ハイフンを除いたナレッジ UUID>`。リソース行が所有者を保持します。記憶は `ai.memory.scoped({ objectId: owner, scope: { app: 'agent' } })` で使用します。検索と永続化は AI と VecDB が担当します。 |

<a id="events"></a>

## ACP の受領情報とイベント

本番では `hai:agent:response:<receipt>:<generation>` の Redis Stream に表示用テキストを保存します。レコードの連番は増加し、最後の書き込みから 1 時間で期限切れになります。1 ストリームにつき最大 1,024 件を保持し、この論理キーにも Redis の `keyPrefix` が適用されます。RelDB のスナップショットを取得し、受領 ID と実行世代、二つのカーソルで制御イベントと本文を再開します。本文は一度に最大 32 件取得します。Runner API は実行中ターンのインデックスを使い、最終回答、グラフ、最大 100 件のイベント要約を保存します。ターンのバージョンを照合するため安全に再試行でき、ブラウザーが切断しても保存が続きます。

ツールのコマンドが終了コード 0 を返しても、ターン全体が失敗することがあります。受領 ID を使って Runner の最終状態、RelDB のアーカイブ、外部システムへの書き込み結果を照合してください。結果を確認するまで書き込みを繰り返さないでください。

PostgreSQL の `55P03` が発生したら、ロックを待っている SQL 文を確認します。バックグラウンドのベクトルスキャンは、`hai_ai_memory_vector_scan_write_gate` のロックを取得できなければ後で再試行します。`hai_runner_executions` で待機している場合は、受領 ID で[タスクの状態と制御イベントを確認](runner.ja.md#event-write-failure)してください。

| イベント | ブラウザーが利用する項目 |
| --- | --- |
| `text`、`thought` | `text`。思考の結合には任意の `messageId` を使います。 |
| `plan`、`plan-removed` | `entries` の `content/status/priority?`、または `planId/markdown`。 |
| `tool`、`terminal` | `id/title/kind/status/input/result/content` をツール ID で統合します。差分は `path/oldText/newText/truncated?`。`terminalId` で `output/exitCode?/signal?/truncated?` を対応付けます。 |
| `approval`、`elicitation` | 権限確認は `approvalId/summary`。入力要求は `id/deadline/mode/message` と `schema` または `url`。`elicitation-resolved` が待機を終了し、URL には `elicitation-complete` が届く場合があります。 |
| `commands`、`config` | コマンドの `name/description/inputHint?`、または設定の `options/editable/revision`。現在のセッションに紐付きます。 |
| `citation`、`artifact`、`usage` | `id/title/excerpt`、`id/name`、またはコンテキストの `used/size`。 |

<a id="example-data"></a>

`GET /api/workspace?task=<タスク UUID>&after=10` の情報をマスクした抜粋です。次回は `after=11` を渡します。`createdAt` は Unix ミリ秒です。

```json
{
  "task": { "id": "11111111-1111-4111-8111-111111111111", "title": "リリースノートの確認" },
  "turns": [{ "id": "22222222-2222-4222-8222-222222222222", "receipt": "execution-id", "status": "running" }],
  "events": [{
    "sequence": 11,
    "createdAt": 1796000000200,
    "data": { "type": "tool", "id": "edit-draft", "status": "completed" }
  }]
}
```
