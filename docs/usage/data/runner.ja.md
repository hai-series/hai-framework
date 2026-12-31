# @h-ai/runner データ構造

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.ja.md)

[最小例](../function/runner.ja.md#quick-start) · [API 一覧](../function/runner.ja.md#api-reference) · [設定](../configuration/runner.ja.md)

Alice が `demo` テナントで 2026 年 11 月分のレポートを作成します。API ノードは送信内容を保存し、実行 ID を返します。実行ノードはジョブを取得し、進捗と最終結果を記録します。ページの接続が切れても、同じスコープと実行 ID で最後に読んだイベントの次から再開できます。このレポートはホスト側のハンドラーで動作し、コンテナーや親実行を必要としません。

同じ表には ACP セッション、そのメッセージ、文書ツールジョブも保存されます。状態、イベント、保持規則はレポートと共通で、一部の項目の値だけが異なります。[項目と業務場面の対応](#field-scenarios)にまとめました。

実行結果、イベント、外部配信、心拍、統計の絶対時刻は `YYYY-MM-DDTHH:mm:ss.SSSZ` です。PostgreSQL と SQLite は UTC 文字列、MySQL の列はミリ秒です。互換性のない表があると初期化に失敗します。既存データの自動変換は行いません。 リース、実行期限、確認時刻は設定前は `NULL` です。待機スロットにキュー期限はなく、空の配信スロットに受付時刻や再試行時刻はありません。エポックは `1970-01-01T00:00:00.000Z` です。期間、連番、リビジョンは数値です。以下は PostgreSQL と SQLite の時刻列です。

<a id="report-receipt"></a>

## レポートの受付結果から進捗を確認する

サーバーを初期化し、実行ノードに `report.v1` を登録してから、以下のコードを実行します。例では認証結果からサーバーが取得するスコープを固定値で示します。ページから再試行するときは同じ業務の冪等キーを使います。 [クイックスタートとハンドラーの例](../function/runner.ja.md#quick-start)

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// サンプルの主体で月次レポートを送信します。成功すると実行 ID を含む受付結果を取得できます。
const accepted = await runner.submit({
  scope,
  kind: 'report.v1',
  input: { month: '2026-11' },
  idempotencyKey: 'report-2026-11',
  reuseKey: 'monthly-report-2026-11',
  locale: 'en-US',
})
if (!accepted.success)
  throw new Error(accepted.error.message)
const id = accepted.data.id
```

初回の送信が `success: true` を返すと、`data` に次の受付結果が入ります。`queued` はデータベースにジョブが保存された状態です。ハンドラーが正常に戻ると、Runner が出力を確定します。以下の時刻はデータベースが記録する UTC 文字列の例です。

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "status": "queued",
  "createdAt": "2026-12-01T00:00:00.000Z",
  "updatedAt": "2026-12-01T00:00:00.000Z"
}
```

最新の受付結果は `runner.get(scope, id)` で読みます。成功したら `data.status` でレポートの進捗を判断します。ノード ID と起動世代の両方が保存されると `owner` が返ります。コンテナージョブには `environmentId`、照合済みの不明ジョブには `reconciledAt` も含まれます。

| `status` | 読み取れる内容 | 次の操作 |
| --- | --- | --- |
| `queued` | 受理された実行 ID と時刻。出力とイベントはこれから記録されます。 | ID を保存して定期的に状態を確認するか、`runner.cancel(scope, id)` で待機中のジョブを取り消します。 |
| `running` | 現在の担当ノードと、すでに確定したイベント。 | イベントをページ単位で読み、最終結果を確認します。 |
| `cancelling` | 停止要求と、それまでに確定したイベント。`failure` にタイムアウトや親の終了が記録されることがあります。 | 停止と後処理を待ちます。その間も容量を使用します。 |
| `succeeded` | レポートの結果が `output` に入ります。例は `{"month":"2026-11","rows":120}` です。ハンドラーが JSON の `null` を返すと `output` も `null` になります。 | 結果を利用し、業務上必要なら別途保存します。 |
| `failed` | `queue-timeout`、`run-timeout`、`handler-failed` などの理由と、確定済みのイベント。 | 理由と業務処理への影響を確認し、新しい実行を開始するか判断します。 |
| `cancelled` | ジョブは終了済みです。確定済みのイベントは引き続き読めます。制御用の子ジョブでは `parent-ended` が記録されることがあります。 | 状態の定期確認を終了し、必要に応じて記録を保持します。 |
| `unknown` | `owner-lost` または `cleanup-unconfirmed`。`reconciledAt` はリソースの停止を照合した時刻です。業務結果は別途確認が必要です。 | ID を保持し、元の実行ノードで運用担当者がリソースを確認して解放します。 |

<a id="event-write-failure"></a>

### 月報が保存されても完了イベントが見つからない場合

処理側が月報を確定した後、`context.emit()` で完了を記録する場合を考えます。PostgreSQL で実行行のロック待ちがタイムアウトすると、イベントを保存できないことがあります。処理側が失敗を確認して例外を投げると、受付結果は `failed`、理由は `handler-failed` になり得ます。確定済みの月報は残ることがあります。

実行 ID で受付結果とイベントを確認し、業務 ID でファイルを調べます。元の記録が残っている間は、同じ主体、種類、引数と[冪等キー](../function/runner.ja.md#keys)で送信すると元の実行を取得できます。書き込みの有無を確認してから、新しいタスクが必要か判断します。

Runner のログから `executionId` と `Runner event persistence failed` を探します。`traceId` があれば、同じ ID で RelDB のエラーを確認します。例えば PostgreSQL の行ロック待ちがタイムアウトすると、Runner に `errorCode=hai:runner:023` と `databaseErrorCode=hai:reldb:002`、RelDB に `55P03` が記録されます。

`phase` は失敗した処理を示します。実行行のロック（`lock`）、イベント連番と容量の確保（`reserve`）、内部への書き込み（`append`）または外部配信用の一時保存（`stage`）の順に進みます。`transaction` はトランザクション単位の情報だけがある場合です。一時保存に失敗した場合は `runner.eventStatus(scope, id)` で未配信のイベントがあることを確認してから再配信を検討します。

Worker は実行ごとにバックグラウンドのリース更新、イベント書き込み、終了処理のトランザクションを到着順に処理します。順番を待つ間は接続を占有しません。外部への配信はコミット後に行うため、ホストの確認を待つ間もリースを更新できます。別のトランザクションが行をロックしている場合はタイムアウトすることがあります。`pg_blocking_pids` と `pg_stat_activity` でブロック元とコミットの待機状態を確認します。文の実行時間だけではロック待ちの長さは分かりません。

期限の確認では `FOR UPDATE SKIP LOCKED` でロック中の行をスキップします。対象の状態と枠を保持し、他のノードは無関係なタスクを処理できます。後続のポーリングでロックを取得した後にデータベース時刻で再判定し、リースを失った実行は `unknown` として自動再実行を防ぎます。

<a id="tables"></a>
<a id="database"></a>

## データベース

Runner は共有 RelDB の 6 テーブルにジョブ、イベント、配信状態、別名、ロック、心拍を保存します。初期化時に不足するテーブルとインデックスを作成し、既存テーブルに必須列が揃っているか確認します。必須列が欠けると初期化に失敗します。時刻と期限はデータベースの時計に基づく UTC 文字列で、`—` はデータベース既定値が宣言されていないことを表します。 [RelDB のデータ構造](reldb.ja.md)

| テーブル | 何を記録するか（一言） | 誰が書くか | いつ削除するか |
| --- | --- | --- | --- |
| [`hai_runner_executions`](#table-hai-runner-executions) | ジョブごとの票：入力、状態、担当ノード、確保した資源、結果、失敗理由 | 投入・取得・更新・決済を行う Runner ノード | 期限による自動削除または `purge` による手動削除 |
| [`hai_runner_event_delivery`](#table-hai-runner-event-delivery) | 外部配信の状態と未確定の 1 件 | Runner の投入側と実行側 | 未確定分がなくなった後に実行とともに削除 |
| [`hai_runner_events`](#table-hai-runner-events) | 実行中に書き込まれた進捗。ジョブと連番で並ぶ | 実行ノードのハンドラー（`context.emit`） | 所属ジョブと一緒に削除 |
| [`hai_runner_idempotency`](#table-hai-runner-idempotency) | 別名索引：ある業務冪等キーがどのジョブ票を指すか | `reuseKey` で既存実行を再利用したとき、投入ノードが追記 | 元のジョブと一緒に削除（外部キー連動） |
| [`hai_runner_gate`](#table-hai-runner-gate) | スケジューリングと受理の行ロック | 投入・取得・キャンセル・決済・照合 | 永続保持。SQLite は 1 行、PostgreSQL と MySQL は 17 行 |
| [`hai_runner_nodes`](#table-hai-runner-nodes) | 世代ごとの心拍、ドレイン状態、上限 | 実行プロセス | 正常終了または期限切れの削除 |

月次レポートを例にすると、内部モードの 5 テーブルの役割は次のとおりです。

1. 投入（`idempotencyKey` 付き）→ `executions` に `queued` の行を 1 つ書き、実行 ID はスコープ、`kind`、キーから生成する。
2. 実行ノードが取得 → 同じ行に `owner_node`、`owner_generation`、リース、`run_until` を書き、状態を `running` にする。
3. ハンドラーが `context.emit` → `events` に行を追加し、`executions` の `event_sequence` と `event_bytes` を同じトランザクションで増やす。
4. 別の冪等キーで再送（`reuseKey` 付き）→ `idempotency` に別名行を追加し、1 のジョブ票を指す。
5. 決済 → `executions` に `state` と `result_json` または `reason` を書く。
6. 自動削除または `purge` では一つのトランザクション内でイベント、実行行の順に削除し、別名は連動して削除されます。
7. 手順 1 は主体ごとに受理用の行を選びます。手順 2、4、5 はスケジューリングの状態も調整します。
8. 実行中は `nodes` に世代ごとの心拍を記録します。取得したプロセスは `owner_generation` で識別します。

<a id="table-hai-runner-executions"></a>

### `hai_runner_executions`
| 項目 | 型 | NULL 可 | DB の既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | 実行の主キー。業務冪等キーがあればスコープ、ジョブ種別、キーから生成し、なければランダムに生成します。 | `<report-id>` |
| `execution_token` | `TEXT` | 不可 | — | 実行ごとに発行する小文字の 16 進数 32 桁。リース更新、イベント記録、終了処理で照合します。 | `0123456789abcdef0123456789abcdef` |
| `manual_retention` | `BIGINT` | 不可 | `0` | `0` は期限後に自動削除、`1` は手動削除まで保持。 | `1` |
| `scope_key` | `TEXT` | 不可 | — | テナント ID とユーザー ID のハッシュ。参照や更新の範囲を限定します。 | `<scope-hash>` |
| `reuse_key` | `TEXT` | 可 | — | スコープ、ジョブ種別、再利用キーのハッシュ。値がある場合は一意で、同じ業務オブジェクトの実行を再利用するために使います。終了確定または照合時に解放します。 | `<reuse-hash>` |
| `request_key` | `TEXT` | 不可 | — | 同じ冪等キーや再利用キーで再送したときに内容の一致を比べるフィンガープリント。JSON のプロパティ順は結果に影響しません。入力、タイムアウト、環境、リソースなどの項目を変えるとフィンガープリントが変わり `CONFLICT` になりますが、`locale` だけの変更は影響しません。 | `<request-hash>` |
| `kind` | `TEXT` | 不可 | — | 実行ノードに登録したハンドラーの種別。 | `report.v1` |
| `request_json` | `JSON` | 可 | — | スコープ、入力、実行タイムアウトと、任意の言語、実行環境、有効なリソース設定を保存したスナップショット。 | `{"input":{"month":"2026-11"},"locale":"en-US"}`（抜粋） |
| `environment_key` | `TEXT` | 可 | — | コンテナー環境のスナップショットのハッシュ。実行可能なノードの照合に使います。 | `NULL` |
| `state` | `TEXT` | 不可 | — | 実行状態。受付結果の `status` に対応し、新規のジョブには `queued` を書き込みます。 | `queued` |
| `reason` | `TEXT` | 可 | — | 失敗、停止、リース失効の理由。受付結果では `failure` に対応します。 | `run-timeout` |
| `owner_node` | `TEXT` | 可 | — | ジョブを取得した実行ノード。 | `reports-01` |
| `owner_generation` | `TEXT` | 可 | — | ジョブを取得したノードの起動世代。 | `<generation-uuid>` |
| `owner_process_json` | `JSON` | 可 | — | ホスト実行の取得時に保存可能な、元の PID、ホストの証明、起動プロセスの識別情報。 | `{"pid":4121,"hostKey":"<host-hash>","started":"312345"}` |
| `pinned_node` | `TEXT` | 可 | — | 明示的に指定された実行先、または親ジョブから引き継いだノード。 | `NULL` |
| `pinned_generation` | `TEXT` | 可 | — | 制御用の子ジョブが親から引き継いだ実行先の起動世代。 | `NULL` |
| `parent_id` | `TEXT` | 可 | — | 制御用の子ジョブに対応する親実行の ID。ACP セッションでは、ユーザーの次のメッセージがこの項目でセッション実行を指します。Runner がアプリケーション側で関連を管理します。 | `NULL` |
| `leased_until` | `TEXT` | 可 | — | 現在の所有者のリース期限。受付時に `NULL` を書き込み、取得後に設定して更新します。 | `NULL` |
| `queue_until` | `TEXT` | 可 | — | 受付時に `queueTimeoutMs` から計算した待機期限。 | `2026-12-01T00:05:00.000Z` |
| `run_until` | `TEXT` | 可 | — | 取得時に保存済みの `runTimeoutMs` から計算した実行期限。受付時は `NULL` を書き込みます。 | `NULL` |
| `event_sequence` | `BIGINT` | 不可 | — | 最後に確定したイベントの連番。Runner が `0` から始めます。 | `1` |
| `event_bytes` | `BIGINT` | 不可 | `0` | 実行のイベント JSON に使ったバイト数。`value` で包んだ分を含みます。 | `29` |
| `cpu_milli` | `BIGINT` | 不可 | — | スケジューラーが予約した CPU 容量。単位はミリコアです。 | `0` |
| `memory_mib` | `BIGINT` | 不可 | — | スケジューラーが予約したメモリー容量。単位は MiB です。 | `0` |
| `pids` | `BIGINT` | 不可 | — | スケジューラーが予約したプロセス数。 | `0` |
| `scratch_mib` | `BIGINT` | 不可 | — | スケジューラーが予約した書き込み可能な一時領域。単位は MiB です。 | `0` |
| `nested_podman` | `BIGINT` | 不可 | `0` | 双層 Podman タスクは `1`。取得時にディスク枠を計上し、未照合の `unknown` も枠を保持します。 | `1` |
| `result_json` | `JSON` | 可 | — | 成功が確定した結果を `value` に保存し、受付結果の `output` として返します。 | `{"value":{"month":"2026-11","rows":120}}` |
| `created_at` | `TEXT` | 不可 | — | 実行記録を最初に書き込んだ時刻。 | `2026-12-01T00:00:00.000Z` |
| `updated_at` | `TEXT` | 不可 | — | リース更新や終了状態の確定など、最後に記録を更新した時刻。 | `2026-12-01T00:00:02.000Z` |
| `container_json` | `JSON` | 可 | — | コンテナーの作成と後処理を照合する情報。エンジン、一時領域の識別情報、作成試行または完全なコンテナー ID を含みます。 | `NULL` |
| `reconciliation_json` | `JSON` | 可 | — | 元の実行ノードに記録した担当者、理由、該当する場合はリソース停止の確認。 | `{"operatorId":"ops-1","reason":"Report worker stopped","hostResourcesStopped":true}` |
| `reconciled_at` | `TEXT` | 可 | — | リソース照合の結果を記録した時刻。 | `NULL` |
| `capacity_class` | `TEXT` | 不可 | — | 容量の区分。送信値の既定は `default` で、信頼済みのツールジョブは `tool` を使えます。 | `default` |
| `concurrency_key` | `TEXT` | 可 | — | ジョブ種別と同時実行キーから導出した共有グループ。例えば同じ MCP 文書サービスのジョブが 1 つのグループを共有します。 | `NULL` |
| `concurrency_limit` | `BIGINT` | 不可 | — | グループの同時実行上限。グループ未指定時は `0` を書き込みます。 | `0` |
| `pool_fingerprint` | `TEXT` | 可 | — | プールと環境のスナップショットから得た照合用のフィンガープリント。取得時は環境、同時実行グループ、上限を照合し、`minReady` は事前起動の目標を設定します。 | `NULL` |
| `pool_limit` | `BIGINT` | 可 | — | ウォームプール全体の容量上限 `maxTotal`。 | `NULL` |
| `warm_state` | `TEXT` | 可 | — | 待機コンテナーの状態は `starting`、`ready`、`transferred`。通常の実行は空欄です。MCP ツールの事前起動プールはこの 3 状態でコンテナーを追跡します。 | `NULL` |

`container_json.podmanDisk` はタスクのマウントパスと `dev:ino` を記録します。元のノードで作成試行、外側コンテナー、マウントを確認し、専用ディレクトリを削除してから枠を解放します。このスキーマの導入時は新しい Runner データベースを初期化します。

実行 ID は主キー、値がある再利用キーは一意制約で保護されます。ほかのインデックスはジョブの取得、容量の確認、削除に使います。

| インデックス | 列順 |
| --- | --- |
| `hai_runner_queue_idx` | `state`, `kind`, `created_at` |
| `hai_runner_owner_idx` | `owner_node`, `state`, `leased_until` |
| `hai_runner_scope_idx` | `scope_key`, `capacity_class`, `state` |
| `hai_runner_concurrency_idx` | `concurrency_key`, `state` |
| `hai_runner_parent_idx` | `parent_id` |
| `hai_runner_input_idx` | `scope_key`, `kind`, `created_at`, `id` |
| `hai_runner_retention_idx` | `manual_retention`, `state`, `reconciled_at`, `updated_at`, `id` |
| `hai_runner_queue_due_idx` | `state`, `queue_until` |
| `hai_runner_lease_due_idx` | `state`, `leased_until` |
| `hai_runner_run_due_idx` | `state`, `run_until` |

<a id="field-scenarios"></a>

#### 項目と業務場面の対応

項目名だけでは何が保存されているか分かりにくいため、このリポジトリの主な 3 種類の実行で同じ項目を並べて比べます。

| 項目 | レポート・エクスポート（通常ジョブ） | ACP セッション（親 + 制御子） | ツールジョブ（ツール枠） |
| --- | --- | --- | --- |
| `parent_id`、`pinned_node`、`pinned_generation` | 空 | 制御子では必須: セッション実行 ID と、元のノードおよび起動世代 | 空 |
| `capacity_class` | `default` | `default`（セッション worker と制御メッセージ） | `tool` |
| `concurrency_key`、`concurrency_limit` | 空、`0` | 空、`0` | 例えば 1 つの文書サービスの同時実行グループと上限 |
| `pool_fingerprint`、`pool_limit`、`warm_state` | 空 | 空 | 事前起動プールのフィンガープリント、合計上限、コンテナー状態 |
| `request_json` 内の `environment` | 空 | 値があればコンテナー内の agent イメージ | ツールイメージとリソースのスナップショット |
| `container_json` | 空 | コンテナージョブのみ。元ノードの後処理確認に使う | 同左 |
| `result_json` | レポートの JSON | このメッセージへの応答 | ツールの上限付き結果または成果物参照 |

3 種類は同じ `hai_runner_executions` を共有するため、容量、保持期間、照合の規則は共通です。違いは項目の値と、ハンドラーが読み書きする `input`、`output` だけです。

<a id="example-data"></a>
<a id="例--待機中実行中の作業"></a>

#### 例 · 待機中のレポートの実行記録

上の受付結果に対応するデータベースの列の抜粋です。項目表と以降の例にある `<report-id>` はこの実行 ID を指します。この場合、アプリケーションからリソース上限を指定していないため、Runner は 4 つの容量列に `0` を書き込みます。実行中は同時実行数に計上します。`queue_until` は受付時刻に既定の `300000` ミリ秒を加えた値です。

```json
{
  "id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "kind": "report.v1",
  "request_json": {
    "scope": { "tenantId": "demo", "userId": "alice" },
    "input": { "month": "2026-11" },
    "locale": "en-US",
    "runTimeoutMs": 300000
  },
  "state": "queued",
  "owner_node": null,
  "queue_until": "2026-12-01T00:05:00.000Z",
  "event_sequence": 0,
  "event_bytes": 0
}
```

ハンドラーは `RunnerContext.locale` から初回の送信時に保存された言語を取得します。別の言語で再試行しても既存の実行を取得します。保存済みの要求に `locale` がなければ、ハンドラーには `undefined` が渡り、ホスト側で既定言語を選びます。実行 ID と追加キーの照会にはサーバーが取得したスコープを使います。

<a id="table-hai-runner-event-delivery"></a>

### `hai_runner_event_delivery`

`pending_json` にはイベントのエンベロープ全体を保存するため、RelDB の `LONGTEXT` を指定します。MySQL の列型は `LONGTEXT`、SQLite と PostgreSQL の列型は `TEXT` です。

| 項目 | 型 | NULL 可 | DB の既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | 実行主キー | `<report-id>` |
| `execution_token` | `TEXT` | 不可 | — | 実行インスタンス | `<token>` |
| `sink_id` | `TEXT` | 不可 | — | 固定した配信先 | `reports.v1` |
| `replay` | `BIGINT` | 不可 | 0 | 再読可能なら 1 | `1` |
| `acknowledged` | `BIGINT` | 不可 | 0 | 連続確定した元の連番 | `3` |
| `pending_json` | `LONGTEXT` | 可 | — | 未確定の 1 件。確定後は空 | `NULL` |
| `pending_at` | `TEXT` | 可 | — | 受付時刻 | `NULL` |
| `pending_bytes` | `BIGINT` | 不可 | 0 | 計上したバイト数 | `0` |
| `retry_at` | `TEXT` | 可 | — | 次回取得可能時刻 | `NULL` |
| `attempts` | `BIGINT` | 不可 | 0 | 現在の試行回数 | `0` |
| `blocked` | `BIGINT` | 不可 | 0 | 競合または試行上限で 1 | `0` |

`hai_runner_delivery_due_idx (sink_id, replay, blocked, retry_at)`. 時刻はデータベースの UTC 文字列です。障害中は未確定本文を保持し、自動削除と手動削除を保留します。外部配信分は `hai_runner_events` に保存しません。元の連番と製品の連番は独立です。 [ホストによるイベント保存](../function/runner.ja.md#event-delivery)

<a id="events"></a>
<a id="table-hai-runner-events"></a>

### `hai_runner_events`

| 項目 | 型 | NULL 可 | DB の既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | 実行 ID と連番から生成したイベントの主キー。 | `<event-id>` |
| `execution_id` | `TEXT` | 不可 | — | イベントを発行した実行の ID。Runner が関連を管理します。 | `<report-id>` |
| `sequence_number` | `BIGINT` | 不可 | — | 実行内で `1` から増えるイベントの連番。 | `1` |
| `event_json` | `JSON` | 可 | — | `context.emit` に渡された JSON を `value` で包んで保存します。 | `{"value":{"phase":"reading"}}` |
| `created_at` | `TEXT` | 不可 | — | イベントの書き込みに成功したときのデータベース時刻。 | `2026-12-01T00:00:01.100Z` |

`hai_runner_event_cursor_idx` の列順は `(execution_id, sequence_number)` です。Runner は実行側のイベント計数の更新とイベント行の挿入を同じトランザクションで行います。イベント 1 件の内容は最大 512 KiB です。1 回の実行につき `maxEvents` の件数制限とイベント JSON 合計 16 MiB の制限があり、件数の既定値は 10,000 です。実行の削除時は同じトランザクションで関連イベントを削除します。 [Runner の設定一覧](../configuration/runner.ja.md#configuration-fields)

<a id="作業中の順序付きメッセージ"></a>
<a id="例--作業中の順序付きメッセージ"></a>
<a id="example-event"></a>

#### 例 · 再接続後にレポートのイベントを続きから読む

ハンドラーはレポートデータを読み込みながら `{"phase":"reading"}` を送信します。最初に確定したイベントは、次の項目を含みます。

```json
{
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd",
  "sequence_number": 1,
  "event_json": { "value": { "phase": "reading" } },
  "created_at": "2026-12-01T00:00:01.100Z"
}
```

初回は `runner.events(scope, id, 0, 100)` を実行します。成功時の `data` はイベントの昇順配列です。この行は `{ sequence: 1, data: { phase: 'reading' }, createdAt: "2026-12-01T00:00:01.100Z" }` として返ります。読み終えたら `sequence: 1` を保存し、再接続時は `after: 1` を渡して後続のイベントを読みます。空配列は照会時点で続きの確定済みイベントがない状態です。実行の終了は `runner.get` で確認します。

<a id="table-hai-runner-idempotency"></a>

### `hai_runner_idempotency`

この表の役割は 1 つだけです。**後から追加された業務冪等キーがどのジョブ票を指すかを覚えておく**こと。同じ業務リクエストを新しいキーで再送しても、2 枚目のジョブ票を作らないようにします。

なぜすべての冪等キーをここに置かないのか。実行 ID は `hash(スコープ, kind, idempotencyKey)` そのもので、初回投入ではキーがすでにジョブ票の ID に埋め込まれています。同じキーで再送すれば同じ ID になり、`executions` を直接引けます。呼び出し側が**新しいキー**を使い、`reuseKey` で既存の実行を再利用するときだけ、新しいキーの ID が `executions` に存在しないため、ここに対応を記録します。

| 再送のしかた | この表が必要か | 理由 |
| --- | --- | --- |
| 同じ `idempotencyKey` で再送 | 不要 | 実行 ID が同じなので `executions` で直接見つかる |
| `reuseKey` と新しい `idempotencyKey` | 必要 | 新しいキーの実行 ID が存在しないため「新しいキー → 元のジョブ票」を記録する |
| `reuseKey` と元のキー | 不要 | `reuse_key` で元のジョブ票を直接見つけられる |

2 つの列がその役割に対応します。`id` は新しいキーから生成したハッシュ（実行 ID と同じアルゴリズムなので実行 ID のように見えますが、`executions` にこの行はありません）、`execution_id` は実際のジョブ票を指します。受理した新しいキーごとに 1 行増え、同じキーの再送ではその行を使います。別名と再利用の判断は同じ受理トランザクションで書かれるため、再送が「再利用済みだが別名が未書き込み」の状態を見ることはありません。

参照経路: `runner.find(scope, kind, key)` はまず ID で `executions` を引き、見つからなければこの表を JOIN して元のジョブ票を返します。`get`、`events`、`cancel` は実際の実行 ID だけを受け付けるため、別名で特定した後は `find` が返す `id` で照会・キャンセルします。

| 項目 | 型 | NULL 可 | DB の既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `TEXT` | 不可 | — | スコープ、ジョブ種別、後から追加された業務冪等キーから生成した主キー（実行 ID と同じアルゴリズム）。 | `<retry-key-hash>` |
| `execution_id` | `TEXT` | 不可 | — | 実際のジョブ票を指す外部キー（`hai_runner_executions.id`）。元の実行の削除時に連動して削除されます。 | `<report-id>` |

`hai_runner_idempotency_execution_idx` は `execution_id` のインデックスです。次の対応は「新しいキー `report-2026-11-retry` → 2026 年 11 月のレポートジョブ票」を表します。

```json
{
  "id": "6a04517c9663a70069ea8eb9513fc8a8a0d5f6cffd32f75960fe7ed7e29dee29",
  "execution_id": "11dd5ca46347e93111bd771e6bd59e04d4f9c8b4ba9f2b545313eebfc8da83fd"
}
```

`find` が返すのは元のジョブ票で、`data.id` は `<report-id>` であり別名のハッシュではありません。受理済みのキーで業務内容を変えて送信すると `CONFLICT`、一致する記録がなければ `find` は成功し `data` は `undefined` です。

別名行はジョブ票と一緒に削除されます（外部キー連動）。実行行が削除されるとそのキーは元のジョブを「忘れ」、再送で新しいジョブが作られます。これは保持期間の正常な動作で、より長い重複排除が必要ならアプリ側で保存します。この表だけを削除しないでください。実行表は最初のキーしか覚えておらず、受理済みの別名は再構築できません。空の表を再初期化しても復元できません。調査時は `execution_id` からジョブ票をたどってください。表に業務内容はありません。

<a id="table-hai-runner-gate"></a>

### `hai_runner_gate`

PostgreSQL では通常の親なしジョブを取得するとき、1 行目を `FOR NO KEY UPDATE` でロックしてから空き枠を確認します。最後の 1 枠を二重に割り当てることはできません。終了処理では 1 行目を `FOR KEY SHARE` でロックし、次に実行行と、必要に応じて親の行をロックします。複数の終了処理と通常の親なしジョブの取得は並行して進みます。子ジョブの取得、関連する投入、保守処理は引き続き 1 行目を `FOR UPDATE` でロックします。

ロック前の予備確認とロック後の再確認では、その都度、現在の使用枠を集計します。通常の親なしジョブは主体と種別ごとに枠を数え、同時実行グループでは主体をまたいで有効な上限の最小値を適用します。未確認の `unknown` も枠を占めます。候補は主体の使用枠数、作成時刻、実行 ID の昇順に並べます。

ロックが競合すると、待ち時間を延ばしながら同じ結果の保存だけを再試行します。待ち時間の上限に達しても競合が続くと `Managed execution finalization still waiting for a lock` を一度記録します。調整行がない場合や DB 操作に失敗した場合は初回に `Managed execution final state could not be committed` を記録します。二重実行を避けるため、実行 ID と利用可能な追跡番号で DB ログと保存済みの結果を照合してください。

`id = 1` の行で取得、キャンセル、終了処理、照合、事前起動、削除を調整します。SQLite は投入にもこの行を使います。PostgreSQL と MySQL では初期化時に受理用の 16 行（`id = 2–17`）を追加します。

- 通常の親なしジョブはテナントとユーザーのハッシュで 1 行を選びます。同一トランザクションで `FOR UPDATE` によりロックし、冪等キーと容量を確認して挿入します。
- 各行でコミット前の受理は最大 1 件です。残りが 16 件未満なら一度ロックを解放し、全受理行を ID の昇順でロックして再集計します。`maxQueued` が 16 未満の場合は最初から全受理行を使います。
- 親ジョブ、再利用キー、外部イベント配信がある場合は先に 1 行目もロックします。全ノードでキュー上限を揃えてください。

| 項目       | 型       | NULL 可 | DB の既定値 | 用途                                                                                                                                     | 例  |
| ---------- | -------- | ------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --- |
| `id`       | `BIGINT` | 不可    | —           | 主キー。1 はスケジューリング、2 から 17 は受理に使います。                                                                               | `1` |
| `revision` | `BIGINT` | 不可    | —           | 初期値は 0。SQLite と MySQL では直列化するスケジューリング処理で 1 行目を加算します。PostgreSQL は行ロックのみを使い、値は変わりません。 | `2` |

`get`、`events`、`find` は読み取り専用です。リース延長、イベント書き込み、コンテナー記録には実行行の条件付き更新を使います。

<a id="複数ノードの資源確認を調整"></a>
<a id="例--複数ノードの資源確認を調整"></a>
<a id="example-gate"></a>

#### 例 · 2 つのノードが同じレポートを同時に投入する

同じ主体、種類、冪等キーで 2 台の API ノードがレポートを投入します。A が受理行をロックしてジョブを挿入し、B は同じ行で待機します。A のコミット後に B は同じ実行 ID を返します。空き容量があれば別の行での受理は続きます。

調整行はすべてバックアップしてください。必要な行がないと受理やキャンセルは `UNAVAILABLE` を返します。書き込みを止めてデータを確認し、Runner を再初期化します。更新前に旧版の投入処理を終了してください。

<a id="table-hai-runner-nodes"></a>

### `hai_runner_nodes`

実行プロセスは起動ごとに新しい `generation` を書き込みます。`node_id` と世代を [`runner.nodes()`](../function/runner.ja.md#drain) の結果と照合します。以下は心拍 1 件の例です。

| 列 | 型 | NULL | DB 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `generation` | `TEXT` | 不可 | — | 起動ごとに変わる世代の主キー | `38be7f17-b70c-4931-ad32-0f8b9c583e82` |
| `node_id` | `TEXT` | 不可 | — | デプロイで指定するノード名 | `report-worker` |
| `draining` | `BIGINT` | 不可 | — | 格納値は `0` または `1`、API では真偽値 | `1` |
| `seen_at` | `TEXT` | 不可 | — | 最終心拍、DB 時刻の UTC 文字列 | `2026-11-17T00:00:00.000Z` |
| `expires_at` | `TEXT` | 不可 | — | `leaseMs` を加えた心拍期限、UTC 文字列 | `2026-11-17T00:00:10.000Z` |
| `limits_json` | `JSON` | 可 | — | 起動時に記録する分類ごとの同時実行上限 | `{"default":8,"tool":4,"host-tool":4,"control":8}` |

例のリース期間は 10,000 ミリ秒です。期限切れの世代は検索対象から外れ、後で削除されます。正常終了時は自身の行を削除します。`active` は実行表から世代別に集計し、`slots` は同名ノードの全世代に残る未確認の予約も含みます。

<a id="size-and-retention"></a>

## 保持期間と `unknown` が占有する容量

- 実行ノードは `auto` のみデータベース時刻を基準に、最大 128 件ずつ実行記録を削除します。`succeeded`、`failed`、`cancelled` は `updated_at`、照合済みの `unknown` は `reconciled_at` から経過時間を数えます。`retentionMs` の既定値は 7 日で、1 時間から 365 日まで設定できます。子の記録が残る間は親の記録を保持します。 [保持期間の設定](../configuration/runner.ja.md#configuration-fields)
- `manual` は `runner.purge` で削除するまで保持され、イベントや別名とともに総数に含まれます。`stats()` の `oldestDueAt` と `cleanup` は自動削除のみを対象とします。手動保持した件数と最も早い作成時刻は `listInputs` で確認します。
- 実行ノードはポーリング中に削除を行います。1 件以上削除した後は、次の確認まで少なくとも 250 ミリ秒待ちます。削除対象がない場合や失敗した場合は、少なくとも 1 秒待ちます。実際の処理速度はポーリング間隔、データベース、負荷に左右されます。API ノードしか稼働していない間や実行ノードの停止中は、期限切れの記録が残ります。実行ノードの復旧後に順次削除します。
- 実行の削除と同じトランザクションで関連するイベントを削除し、追加の冪等キーは外部キー連動で削除します。その後は `find` の検索結果が空になり、`get` と `events` は `NOT_FOUND` を返します。元の業務冪等キーで送信すると、同じ ID が生成される場合でも新しい実行を開始できます。より長く保持するレポートや業務冪等性の記録はアプリケーションが保存します。
- 待機期限を過ぎると、実行ノードが `queued` を `failed` に更新し、その時刻から保持期間を数えます。`running` が実行期限に達すると停止を要求します。`running`、`cancelling`、未照合の `unknown` は実行容量に計上されます。リース喪失や後処理の未確認で `unknown` になると、照合まで容量と再利用キーを保持します。照合に成功すると `reconciledAt` が記録され、予約が解放されて保持期間が始まります。 [元の実行ノードでの照合](../function/runner.ja.md#reconciliation)

<a id="capacity-limits"></a>

### 容量上限と見積もり

Runner は待機件数、同時実行数、個別のデータ量を制限します。データベースの合計行数とディスク使用量は、処理件数、保持期間、追加キー、削除の滞留に左右されます。Runner はデータベース全体のバイト数を制限しません。未照合の `unknown` は、対応するイベントや追加キーとともに期限なしで残ることがあります。

| 上限 | 対象 |
| --- | --- |
| `maxQueued` | 親を持たないジョブと制御子ジョブで別々に数えます。既定値は各 5000 件です。終了した記録は削除まで残ります。 |
| 投入、出力、各イベント | それぞれ JSON で 512 KiB (`maxEventBytes`) までです。投入はリクエスト全体、イベントは `context.emit` に渡したデータで計測します。単一イベントの超過は `EVENT_LIMIT` です。 |
| ジョブごとの全イベント | `maxEvents`（既定値は 10000 件）と 16 MiB の両方が適用されます。総量には保存時の `value` ラッパーも含みます。上限に達すると `EVENT_LIMIT` で書き込みが失敗し、リース喪失の `LEASE_LOST` と区別できます。 |
| 追加冪等キー | 新しいキーを受理するたびに 1 行増え、元の実行とともに削除されます。実行 1 件あたりの追加キー行数に個別の上限はありません。 |

例えば、1 日に 1000 件のジョブが終了し、各ジョブが入力 1 KiB、出力 1 KiB、`value` ラッパー込みで 1 KiB のイベント 10 件を保存するとします。既定の 7 日保持で削除が追いついていれば、実行記録は約 7000 行、イベントは約 7 万行、アプリケーションのデータ量は `7000 × (1 + 1 + 10) KiB ≈ 82 MiB` です。実際の使用量には待機ジョブ、未照合ジョブ、行の管理領域、インデックス、WAL やトランザクションログ、バックアップも影響します。ディスク上の使用量はデータベースの領域回収方法にも左右されます。 [キューとイベントの設定](../configuration/runner.ja.md#configuration-fields)

本番では `hai_runner_executions.event_sequence` と `event_bytes` でジョブごとのイベント書き込み量を確認します。`state` 別の件数、期限切れで残っている最も古い実行、未照合の `unknown`、`Managed execution retention failed` ログを監視します。データベースのサイズ指標で表、インデックス、ログの増加も確認してください。同じリクエストの再試行では同じ業務冪等キーを使うと、追加マッピングが増えるのを防げます。

<a id="ai-sse"></a>

### AI のストリーミングデータが Runner に保存される条件

SSE はクライアントへの転送を担当します。Runner の永続イベントはハンドラーが `context.emit` を呼び出すと作られます。アプリケーションは保存されたイベントを読み、SSE またはポーリングでクライアントに届けます。

| 呼び出し経路 | 永続化の動作 |
| --- | --- |
| `ai.llm.chatStream()` を SSE で直接転送 | 呼び出し元がモデルの分割出力を転送し、Runner の表への書き込みはありません。`objectId`、記録用ストア、永続化設定の条件を満たす場合は、AI が会話をまとめて ChatRecord に保存できます。 [AI の会話記録](ai.ja.md#table-hai-ai-chat-records) |
| Runner 経由の管理対象 ACP | AI はアシスタントの分割テキストを `type: 'text'` イベントにまとめ、`context.emit` を呼び出します。稼働中は通常 50 ミリ秒ごとで、ツール更新時やターンの終了時にも必要に応じて書き込みます。ツールの進捗、承認、成果物参照も保存される場合があります。正常終了時の `output` に返信全文が入ることがあります。クライアントはジョブ ID と連番で保存済みイベントの続きから読めます。 [管理対象 ACP API](../function/ai.ja.md#acp) |
| Runner を使う Tools サービスまたはカスタムハンドラー | 検証済みのツール入力と最終 JSON 出力が実行記録に入り、`context.emit` で送った業務イベントがイベント表に入ります。例えば動画ツールはフェーズと進捗を記録し、認可済み成果物の参照も別に返せます。 [Tools のデータ構造](tools-runner.ja.md) |

例えばカスタムのレポートハンドラーでは、`reading`、`exporting` などのフェーズと必要な進捗だけを保存できます。大きなレポート、音声や動画、長文はアプリケーションの永続ストレージに書き込み、イベントや結果には認可済みの参照を保存します。管理対象 ACP で切断後の再開を使う場合、容量の見積もりにはまとめたテキストイベントと最終出力の両方を含めてください。

ACP の容量を見積もるときは、まず 1 ターンのイベント件数を計測します。60 秒間の出力で平均 50 ミリ秒に 1 件のテキストイベントを書き込むと、1 ターン当たり約 1,200 件です。1 日 1,000 ターンを 7 日間保持すると、このイベントだけで約 840 万行になります。出力の間隔が長ければ件数は減ります。ツールや承認などのイベントは別に見積もります。

<a id="runtime-data"></a>

## ノードの一時領域と実行時オブジェクト

Runner は共有状態を上記のテーブルで読み書きし、独自のキャッシュキーを持ちません。実行中のハンドラー、停止シグナル、コンテナーハンドル、標準ストリームは実行ノードが保持します。レポートの進捗と JSON 結果は `events` と `get` で取得できます。レポートファイルを長期保存する場合は、ハンドラーがアプリケーションの永続ストレージにファイルを書き込み、受付結果には業務上の参照を保存します。

レポートのようなホストジョブでは、実行ノードが Linux のプロセス識別情報を取得できるときに `owner_process_json` を保存します。証明がない場合も状態とイベントは参照できます。ジョブが `unknown` になった場合、ホストリソースの解放には元のプロセスの証明と運用担当者の確認が必要です。 [ホストリソースの照合](../function/runner.ja.md#reconciliation)

コンテナージョブは実行ノードの専用一時ディレクトリも使います。Runner はコンテナーを作成する前に試行の識別子、元のエンジン、一時ディレクトリの識別情報を記録します。完全なコンテナー ID を取得したら、同じ証明に追記します。下記は完全な ID の記録前の `container_json` の抜粋で、識別子とファイルシステムの値は例です。

```json
{
  "attempt": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "engine": "podman",
  "engineKey": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "stageName": "hai-runner-Ab12Cd",
  "stageKey": "2049:123456"
}
```

作成試行だけが記録されている場合、Runner は一時ディレクトリに完全なコンテナー ID が保存されているか確認します。それでも ID が見つからないときは、運用担当者が元のエンジンで作成要求が終了したことを確認してから、試行の識別子でコンテナーの有無を確認します。`attempt` がなく完全な `id` がある保存済みの証明は、元のエンジン、コンテナー ID、一時領域の識別情報で照合できます。

正常な停止時にはコンテナーと一時領域を片付けます。後処理を確認できない `unknown` の記録は容量を占有し続けます。データベースの削除は保持条件を満たした記録が対象です。残っている実リソースは元の実行ノードで先に照合します。 [コンテナーの証明と照合手順](../function/runner.ja.md#reconciliation)

### 切断後の再開

`execution_token` — executionToken と連番を保存し、cursorExpired の場合は進捗を破棄して 0 から再取得します。 削除後に同じキーで再投入すると実行識別子は変わります。イベントが残っていない場合の最小値は最新連番に 1 を加えた値です。
