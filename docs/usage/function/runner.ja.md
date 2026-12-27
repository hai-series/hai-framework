# @h-ai/runner API リファレンス

[简体中文](runner.md) · [English](runner.en.md) · [日本語](runner.ja.md) · [README](../../../packages/runner/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/runner.ja.md) · [データ構造](../data/runner.ja.md)

[月報を投入](#tasks) · [手動保持した記録を削除](#stored-inputs) · [世代ごとのドレインを確認](#drain) · [結果不明のジョブを照合](#reconciliation)

Runner は Node.js サービスに永続ジョブキューを提供します。ジョブを投入すると実行 ID が発行され、バックグラウンドのハンドラーがジョブを取得して進捗と結果を記録します。接続が切れても、元の実行 ID や冪等キーで照会を再開できます。単一プロセスでは信頼済みの TypeScript や JavaScript のハンドラーを直接実行できます。プロセスを隔離するジョブにはコンテナー環境を設定します。

このリポジトリではすでに実際の接続があります。`@h-ai/ai` は ACP セッション、セッション内の制御メッセージ、MCP ツールジョブに Runner を使い、`@h-ai/tools-runner` は業務ツールの呼び出しに使います。以下の説明はこれらの場面を出発点にし、架空の業務例は作りません。

まず [1 つのプロセスでレポートを投入して実行](#quick-start)し、次に同じハンドラーを [API ノードと実行ノードに分けて実行](#two-node-example)します。`parentId`、`capacityClass`、`warmPool` をいつ使うかは、[このリポジトリでの 5 つのジョブ形態](#task-kinds)を参照してください。

通常のルートタスクは主体別の 16 分割で受け付けます。上限付近、親子タスク、再利用、外部イベントは共有調整を続けます。全ノードで上限を統一し、更新前に旧ノードの書き込みを終えてください。

<a id="module-dependencies"></a>

## 依存関係

| 依存先 | 用途 | 利用条件 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js | サーバー API、ハンドラー、コンテナーのストリームを扱う | すべてのノードで必要。対応バージョンは各メジャーバージョンの 22.23.4、24.22.1、26.12.1 以降 | Node.js アプリケーションで Runner をインストールして import |
| `@h-ai/reldb` | ジョブ、イベント、実行の所有者を保存 | すべてのノードで必要。単一プロセスでは SQLite、複数プロセスでは同じ PostgreSQL または MySQL データベースを使用 | RelDB の初期化後に Runner を起動。Runner の終了を確認してから RelDB を終了 |
| Podman または Docker | リソースを制限してコンテナーを起動 | コンテナーを実行するノードで必要。ホストが Linux cgroup v2 と CPU、メモリ、プロセス数の制限をサポートしていること | エンジンと固定イメージを用意してから実行環境を登録 |

`@h-ai/core` は Runner の依存関係としてインストールされます。設定オブジェクトを直接渡すか、ホストで Core を使って YAML を読み込みます。ホストは呼び出し元を認証し、各ジョブの権限を確認します。[設定の読み込み](../configuration/runner.ja.md#configuration-entry)

<a id="quick-start"></a>

## クイックスタート

1 つの Node.js プロセスで月次レポートを投入して実行します。最初にジョブが待機キューに入ったことを示す受領情報が出力され、次にレポート結果と進捗イベントが 1 件表示されます。インメモリ SQLite を使うため、データベースサーバーの起動は不要です。

#### 1. 依存関係をインストールする

Node.js プロジェクトのディレクトリに 2 つのパッケージをインストールします。この後に作るファイルも同じ場所に保存します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

#### 2. レポートのハンドラーを用意する

以下を `report.mjs` として保存します。投入側は `reportKind` でジョブ種別を指定し、実行側は同じ値で `buildReport` を登録します。この例のハンドラーは固定のレポート件数を返します。

```js
export const reportKind = 'report.v1'

/** @type {import('@h-ai/runner').RunnerHandler} */
export const buildReport = async (input, context) => {
  // input は runner.submit の input フィールドです。検証に失敗するとジョブは failed になります。
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.month !== 'string')
    throw new TypeError('Expected a report month')

  // 現在のジョブの進捗を永続イベントとして保存します。投入側は runner.events で取得します。
  const recorded = await context.emit({ phase: 'reading' })
  if (!recorded.success)
    throw new Error(recorded.error.message)

  // 返された JSON がジョブの output になります。成功後に runner.get で確認できます。
  return { month: input.month, rows: 120 }
}
```

#### 3. ジョブを投入して結果を読む

以下を `report-demo.mjs` として保存します。1 つのプロセスで両方の役割を担当します。ハンドラーを登録してから、2026 年 11 月分の月次レポートを投入します。

```js
import { setTimeout as delay } from 'node:timers/promises'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { buildReport, reportKind } from './report.mjs'

// ジョブとイベントは RelDB に保存します。先にこのプロセス専用のインメモリデータベースを開きます。
const database = await reldb.init({ type: 'sqlite', database: ':memory:' })
if (!database.success)
  throw new Error(database.error.message)

try {
  // Runner を起動してテーブルを準備します。executor の既定値は true で、このプロセスがジョブを取得できます。
  const started = await runner.init({ nodeId: 'report-local' })
  if (!started.success)
    throw new Error(started.error.message)

  // 投入時と同じ kind でハンドラーを登録します。登録に成功してからこの種別のジョブを投入します。
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)

  // 認証済みユーザーを模擬します。実際のサービスでは、信頼できるログイン情報から両方の値を取得します。
  const scope = { tenantId: 'demo', userId: 'alice' }
  // idempotencyKey はこのレポートを識別します。同じスコープ、種別、入力で再投入すると同じ ID が返ります。
  const submitted = await runner.submit({
    scope,
    kind: reportKind,
    idempotencyKey: 'report-2026-11',
    input: { month: '2026-11' },
  })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // 後から照会するために受領情報の id を使います。queued は保存済みで取得待ちの状態です。
  const { id, status } = submitted.data
  process.stdout.write(JSON.stringify({ id, status }) + '\n')

  const deadline = Date.now() + 5_000
  for (;;) {
    // 元のスコープと受領情報の ID で照会します。success は取得の成否、status はジョブの状態です。
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    if (task.data.status === 'succeeded') {
      // 連番 0 の次から最初のページを取得します。このハンドラーが保存するイベントの連番は 1 です。
      const events = await runner.events(scope, id, 0, 20)
      if (!events.success)
        throw new Error(events.error.message)
      process.stdout.write(JSON.stringify({
        id,
        status: task.data.status,
        output: task.data.output,
        events: events.data.map(({ sequence, data }) => ({ sequence, data })),
      }) + '\n')
      break
    }

    // queued と running では待機を続けます。それ以外では待機を終了し、失敗理由または状態を表示します。
    if (task.data.status !== 'queued' && task.data.status !== 'running')
      throw new Error(task.data.failure ?? task.data.status)
    if (Date.now() >= deadline)
      throw new Error('Timed out waiting for the report')
    await delay(50)
  }
}
finally {
  // 終了時は取得を停止し、ハンドラーを解除してローカルの実行を後処理します。確認してからデータベースを閉じます。
  const closed = await runner.close()
  if (!closed.success) {
    process.stderr.write(closed.error.message + '\n')
    process.exitCode = 1
  }
  else {
    const released = await reldb.close()
    if (!released.success) {
      process.stderr.write(released.error.message + '\n')
      process.exitCode = 1
    }
  }
}
```

#### 4. 実行して出力を確認する

```sh
node report-demo.mjs
```

起動ログに続いて次の 2 行が表示されます。`<ID>` はどちらも同じ 64 桁の十六進数です。2 行目の `output` はハンドラーの戻り値で、連番 1 のイベントは `context.emit` が保存したものです。

```text
{"id":"<ID>","status":"queued"}
{"id":"<ID>","status":"succeeded","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

例の終了時にインメモリデータベースは解放されます。別プロセスに実行を任せる場合や、API プロセスの再起動後も結果を照会する場合は、共有データベースを使います。[2 ノードで実行する例](#two-node-example)

<a id="api-reference"></a>

## API リファレンス

Runner の機能は次の 8 項目で引けます。各項目は、解決する課題と使う場面、インターフェースと項目、そのまま試せる利用例の順です。不要な節は読み飛ばしてください。

| # | 機能 | 解決する課題 | 主な入口 | このリポジトリでの利用 | 節 |
| --- | --- | --- | --- | --- | --- |
| 1 | ノードの起動、ハンドラー登録、終了 | そのプロセスが投入だけか実行も担うか、どのジョブを実行できるかを決める | `runner.init`、`runner.register`、`runner.close` | agent アプリの API インスタンスと実行インスタンス | [ノードとハンドラー](#nodes) |
| 2 | ジョブ投入と受領情報 | 処理を永続化し、いつでも照会できる実行 ID を得る | `runner.submit` | 月次レポート、ACP セッション worker、ツール呼び出し | [投入と受領情報](#tasks) |
| 3 | 状態照会、イベントの続き読み、キャンセル | 接続が切れても続きを読む。未完了の処理を取り下げる | `get`、`events`、`find`、`cancel` | 再接続後の続き読み、レポートプレビューの取り下げ | [同上](#tasks) |
| 4 | ジョブ形態の選択 | 実行中プロセスに戻す必要があるか、どの実行枠を使うかを決める | `parentId`、`capacityClass` | セッションメッセージ（制御子）、文書ツール（ツールジョブ） | [5 つのジョブ形態](#task-kinds) |
| 5 | 重複排除キーの選択 | 再送で二重に作らない。同じ業務オブジェクトの実行を再利用する | `idempotencyKey`、`reuseKey` | ツール呼び出しの重複排除、ACP セッションの再利用 | [`idempotencyKey` と `reuseKey`](#keys) |
| 6 | コンテナーでの実行 | 固定イメージでコマンドを実行し、標準ストリーム、成果物、作業領域を読む | `environmentId`、`context.start`、`child.*` | ACP agent、MCP 文書ツール | [コンテナー実行](#containers) |
| 7 | 頻繁に使うツールの事前起動 | 呼び出しごとのコールドスタートをなくす | `registerWarmPool`、`warmPool` | MCP ツールサービス | [ウォームプール](#warm-pool) |
| 8 | 結果不明ジョブの照合 | 後処理を確認してから実行枠を解放する | `reconcileUnknown` | `unknown` の運用対応 | [結果不明ジョブの照合](#reconciliation) |

例に出る名前（`report.v1`、`alpine-offline` など）はこのページまたは設定ページのもので、独自の業務背景は想定していません。実際の接続では対応するソースファイルを示します。

<a id="nodes"></a>

### ノードを起動してハンドラーを登録する

投入や照会を行うには、どのプロセスでも先に Runner を起動します。投入と照会だけのプロセスはハンドラーを登録する必要がありません。1 つのプロセスで投入と実行を兼ねられます。個別にスケールさせる場合は、リクエストを受け付けるプロセスで `executor: false` を設定します。実行プロセスはハンドラーを登録してジョブを取得します。実行ノードごとに固有の `nodeId` を割り当て、再起動後も同じ値を使います。未確定のジョブを照合するために必要です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.create()` | 同じプロセスにライフサイクルの独立したインスタンスをもう 1 つ作る。API の役割と実行の役割を 1 プロセスで分けて管理する場合などに使う | 引数なし。既定の `runner` と同じく、このプロセスで初期化済みの RelDB 接続を共有 | `RunnerFunctions`。起動には `init` を呼び出す | `const api = runner.create()` |
| `RunnerConfigSchema.safeParse(input)` | ホストが読み込んだ設定を検証 | YAML またはアプリケーションコードから取得した設定オブジェクト | Zod の結果。成功時の `data` に既定値を補い、失敗時の `error.issues` に該当する項目を表示 | `RunnerConfigSchema.safeParse({ nodeId: 'reports-api' })` |
| `runner.init(config, options?)` | 永続テーブルを初期化してノードを起動 | [ホストへの配信](#event-delivery)には `options.eventSink` を指定する。`config: RunnerConfigInput`。`nodeId` は必須、`executor` の既定値は `true`。[設定一覧](../configuration/runner.ja.md#configuration-fields) | `Promise<HaiResult<void>>`。設定、データベース、重複起動によるエラーでは初期化を中止 | `await runner.init({ nodeId: 'reports-api', executor: false })` |
| `runner.isExecutor` | このインスタンスが実行を担当しているかを確認 | 読み取り専用プロパティ | `boolean`。未初期化、終了処理中、または投入のみのノードでは `false` | `const canExecute = runner.isExecutor` |
| `runner.register(kind, handler, options?)` | ジョブ種別に信頼済みハンドラーを割り当てる | `kind` は 1～100 文字。`handler(input, context)` が入力を検証し、非同期で JSON を返す | `HaiResult<() => void>`。同じインスタンスで同じ種別を二重登録すると `CONFLICT`。1 インスタンスで登録できる種別は最大 100 件。`executor: false` では処理を実行せず、明示した `options.events` の経路を登録します。 | `runner.register('report.v1', async input => input)` |
| `runner.eventMode(kind)` | 新規投入時のイベント保存先と再読の可否を確認する | `kind: string` は登録時に指定したジョブ種別。必須 | 組み込み保存は `internal`、ホスト保存で元イベントを再読できる場合は `external`、ホストが投影だけを保存する場合は `projection` を同期的に返す。受理済みジョブは受理時の方式を維持する | `runner.eventMode('report.v1')` |
| `runner.close()` | 取得を停止し、このノードで実行中のジョブをキャンセルして後処理を待つ | 引数なし。終了処理の期限は `closeTimeoutMs` | `Promise<HaiResult<void>>`。一時的な終状態の書き込み失敗は再試行。期限内にローカルの後処理や終状態を確認できない場合は `CLEANUP_UNCONFIRMED`。終了処理の再試行や `unknown` の照合に備え、データベース接続は開いたままにする | `await runner.close()` |

ローカル処理の終了後にハートビートを削除できなかった場合、`nodeId`、エラーコード、追跡番号を記録します。古いハートビートは期限切れになります。リソース解放が未確認の場合は `CLEANUP_UNCONFIRMED` に従います。

##### ハンドラーのコンテキスト項目

`handler(input, context)` の第 2 引数は、この実行の情報を提供します。`emit` は[ジョブの投入](#tasks)、`start` は[コンテナー実行](#containers)の節にあり、残りの項目を以下に示します。

| 項目 | 型と意味 |
| --- | --- |
| `context.id` | 実行 ID。受領情報の `id` と同じ値で、照会とキャンセルに使う |
| `context.executionToken` | 非公開の成果物や進捗キャッシュを区別する識別子です。同じ ID でも再作成すると値が変わります。権限は別に確認します。 |
| `context.scope` | 投入時の信頼済みスコープ。ハンドラーはデータの所有確認にそのまま使える |
| `context.owner` | 実行ノードと起動世代を表す `{ nodeId, generation }`。再起動すると `generation` が変わる |
| `context.parentId` | 制御子ジョブだけに存在し、値は親ジョブの実行 ID |
| `context.locale` | 最初の投入で保存した言語タグ。投入時に省略していれば `undefined` で、既定の言語はホストが決める |
| `context.externalEvents` | この実行の外向けイベントをホストへ送る場合は `true` です。 |
| `context.maxResultBytes` | 戻り値に使える JSON のバイト数。現在は 512 KiB（524288 バイト）で、超えるとジョブは `handler-failed` で終了する |
| `context.signal` | キャンセル、期限切れ、リース喪失で発火する中止シグナル。時間のかかる処理や I/O はこれに従う |

API ノードでも共通の起動処理で `register` を呼び出せますが、ハンドラーは実行ノードでだけ動作します。

<a id="two-node-example"></a>

#### 利用例：投入と実行を別プロセスに分ける

2 つのターミナルで別々のデプロイを再現します。API ノードは PostgreSQL にジョブを投入し、状態を照会します。実行ノードは同じデータベースをポーリングして `report.v1` を取得し、レポートのハンドラーを実行して結果とイベントを書き戻します。ジョブの受け渡しはデータベースを通じて行います。

| ノード | 起動方法 | 担当する操作 |
| --- | --- | --- |
| API ノード `report-api` | リクエストごとに起動するコマンド。`executor: false` | `submit` でジョブを保存して実行 ID を取得。別の `status` コマンドで同じスコープと ID を使って `get`、`events` を呼び出す |
| 実行ノード `report-worker` | 常駐プロセス。`executor: true` | `register` で `report.v1` を登録し、共有データベースから取得して実行 |

ジョブは次の 3 ステップを経由します。矢印は共有データベースの読み書きの方向を表します。

```text
API submit → PostgreSQL   レポート要求を保存し、ID を返す
Worker     ↔ PostgreSQL   ジョブを取得し、進捗と結果を書き込む
API status ← PostgreSQL   元のスコープと ID で進捗と結果を取得する
```

**1. 共有データベースを用意します。** 両方のターミナルでクイックスタートのプロジェクトディレクトリを開きます。インストール済みのパッケージと `report.mjs` を使います。接続可能な PostgreSQL を用意し、接続ユーザーに対象スキーマでテーブルとインデックスを作成し、レコードを読み書きする権限を付与します。実際の接続設定を `.env.local` に保存し、バージョン管理の対象から外します。別々のマシンで動かす場合は、両方から接続可能なアドレスを設定し、同じデータベースとスキーマに接続します。

```dotenv
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=runner_demo
PGUSER=runner_demo
PGPASSWORD=データベースのパスワードを入力
```

以下を `report-db.mjs` として保存します。両方のスクリプトはこの設定でデータベースを開きます。終了時は Runner がジョブの取得を停止し、ローカルの後処理を確認してから接続を閉じます。

```js
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'

export async function openReportDatabase() {
  // 両プロセスで共用する環境ファイルから接続設定を読み取ります。
  const { PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD } = process.env
  if (!PGHOST || !PGDATABASE || !PGUSER)
    throw new Error('Set PGHOST, PGDATABASE and PGUSER before starting')

  // RelDB が接続を検証します。接続できない場合は、どちらのスクリプトも runner.init を呼び出しません。
  const opened = await reldb.init({
    type: 'postgresql',
    host: PGHOST,
    port: Number(PGPORT ?? '5432'),
    database: PGDATABASE,
    user: PGUSER,
    password: PGPASSWORD,
  })
  if (!opened.success)
    throw new Error(opened.error.message)
}

export async function closeReportNode() {
  // 後処理を確認できない場合は RelDB を開いたままにし、呼び出し側でエラーの報告と再試行を行います。
  const stopped = await runner.close()
  if (!stopped.success)
    return stopped

  // Runner はデータベースの使用を終了しています。データベースを閉じられない場合はエラーを通知します。
  const released = await reldb.close()
  if (!released.success)
    throw new Error(released.error.message)
  return stopped
}
```

**2. 実行スクリプトを `report-worker.mjs` として保存します。** このスクリプトが使うのはジョブ種別とハンドラーです。`report-worker ready for report.v1` と表示されると、もう一方のターミナルから投入したジョブを取得できる状態です。

```js
import { setTimeout as delay } from 'node:timers/promises'
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { buildReport, reportKind } from './report.mjs'

await openReportDatabase()
let stopping = false
const requestStop = () => { stopping = true }
process.on('SIGINT', requestStop)
process.on('SIGTERM', requestStop)

try {
  // 実行ノードに安定した ID を割り当てます。起動に成功してからハンドラーを登録し、ready を表示します。
  const started = await runner.init({ nodeId: 'report-worker', executor: true })
  if (!started.success)
    throw new Error(started.error.message)

  // kind が report.v1 と一致するジョブがこのハンドラーに渡されます。
  const registered = runner.register(reportKind, buildReport)
  if (!registered.success)
    throw new Error(registered.error.message)
  process.stdout.write('report-worker ready for report.v1\n')

  for (;;) {
    // Runner のポーリングタイマーだけでは Node.js は常駐しません。通常のタイマーで独立したプロセスを維持します。
    while (!stopping)
      await delay(100)

    // Ctrl+C または SIGTERM で終了処理を開始します。後処理を確認できない場合はプロセスと接続を維持して、再度シグナルを待ちます。
    stopping = false
    const closed = await closeReportNode()
    if (closed.success)
      break
    process.stderr.write(closed.error.message + '\n')
  }
}
catch (error) {
  // 起動や実行に失敗した場合も後処理を試み、元のエラーを Node.js に送ります。
  const closed = await closeReportNode()
  if (!closed.success)
    process.stderr.write(closed.error.message + '\n')
  throw error
}
finally {
  process.off('SIGINT', requestStop)
  process.off('SIGTERM', requestStop)
}
```

**3. 投入スクリプトを `report-api.mjs` として保存します。** `submit` は月次レポートを共有データベースに書き込んで終了します。`status <ID>` を実行するたびに新しいプロセスで状態を照会します。両方のコマンドで同じサンプルの `scope` を使います。

```js
import { runner } from '@h-ai/runner'
import { closeReportNode, openReportDatabase } from './report-db.mjs'
import { reportKind } from './report.mjs'

const [command, id = ''] = process.argv.slice(2)
if (command !== 'submit' && (command !== 'status' || !id))
  throw new Error('Usage: report-api.mjs submit | status <ID>')

await openReportDatabase()
try {
  // 投入や照会の API だけを有効にします。このプロセスはジョブを取得しません。
  const started = await runner.init({ nodeId: 'report-api', executor: false })
  if (!started.success)
    throw new Error(started.error.message)

  const scope = { tenantId: 'demo', userId: 'alice' }
  if (command === 'submit') {
    // 実行側は reportKind の種別と照合します。同じコマンドを再実行すると同じ ID が返ります。
    const submitted = await runner.submit({
      scope,
      kind: reportKind,
      idempotencyKey: 'report-2026-11',
      input: { month: '2026-11' },
    })
    if (!submitted.success)
      throw new Error(submitted.error.message)
    process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
  }
  else {
    // 元のスコープとコマンドラインの ID で照会します。取得できたら status を確認します。
    const task = await runner.get(scope, id)
    if (!task.success)
      throw new Error(task.error.message)

    // 永続化されたイベントを取得します。ジョブが待機中の間は空のリストです。
    const events = await runner.events(scope, id, 0, 20)
    if (!events.success)
      throw new Error(events.error.message)
    process.stdout.write(JSON.stringify({
      id,
      status: task.data.status,
      owner: task.data.owner?.nodeId,
      output: task.data.output,
      failure: task.data.failure,
      events: events.data.map(({ sequence, data }) => ({ sequence, data })),
    }) + '\n')
  }
}
finally {
  // この API プロセスの Runner と RelDB を閉じます。投入したジョブは共有データベースに残ります。
  const closed = await closeReportNode()
  if (!closed.success)
    throw new Error(closed.error.message)
}
```

**4. 投入から結果まで確認します。** 新しく用意したデータベースを使い、実行ノードは停止したままにします。ターミナル A でジョブを投入し、受領情報の `id` をコピーします。以降のコマンドにある `<ID>` をその値に置き換えてください。

```sh
node --env-file=.env.local report-api.mjs submit
node --env-file=.env.local report-api.mjs status "<ID>"
```

投入コマンドは `{"id":"<ID>","status":"queued"}` を出力します。投入コマンドの終了後も、照会コマンドは `queued` と `events: []` を返します。ジョブは PostgreSQL に保存され、取得を待っています。

ターミナル B で実行ノードを起動し、そのまま動かします。

```sh
node --env-file=.env.local report-worker.mjs
```

`report-worker ready for report.v1` が表示されたら、ターミナル A で同じ ID を照会します。`queued` や `running` が表示された場合は、少し待ってから再度照会してください。

```sh
node --env-file=.env.local report-api.mjs status "<ID>"
```

```text
{"id":"<ID>","status":"succeeded","owner":"report-worker","output":{"month":"2026-11","rows":120},"events":[{"sequence":1,"data":{"phase":"reading"}}]}
```

`owner` から、ターミナル B のノードがレポートを実行したことを確認できます。`submit` を再実行すると、元の ID と現在の状態が返ります。ジョブが成功したらターミナル B で Ctrl+C を押し、ターミナル A で同じ照会コマンドを実行します。停止後も結果を照会できます。実行ノードの終了時、Runner はそのノードで実行中のハンドラーにキャンセルを通知します。待機状態が続く場合は、両プロセスが同じデータベースとスキーマに接続していること、実行ノードの準備ができていること、登録した種別と投入した `kind` が一致することを確認してください。

Web API では 2 つのコマンドを `POST /reports` と `GET /reports/{id}` に対応させます。作成ルートは認証済みの呼び出し元から `scope` を取得し、指定されたレポート対象月を `input` に渡して、投入成功時に HTTP 202 と `{ id, status }` を返します。照会ルートは現在の認証済みユーザーから `scope` を取得し直し、パスの `id` で状態とイベントを読み取ります。実行側は同じ常駐スクリプトで PostgreSQL からジョブを取得します。

<a id="event-delivery"></a>

### 外向けイベントをホストに保存する

既定の `internal` は `hai_runner_events` に保存します。すべてのノードを更新し、共有 RelDB を初期化します。`external` では API と Worker に `id`、`kinds`、再読機能が一致する信頼済み `RunnerEventSink` を注入します。ID は保存先とプロトコル版を表し、英数字、下線、ピリオド、ハイフンの 1～100 文字です。以下の `archive` はアプリで実装し、終了時は `runner.close()` を呼びます。

```ts
import type { RunnerEventSink } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

async function start(nodeId: string, executor: boolean, archive: Pick<RunnerEventSink, 'publish' | 'read'>) {
  const eventSink: RunnerEventSink = {
    id: 'reports.v1',
    kinds: ['report.v1'],
    publish: (event, signal) => archive.publish(event, signal),
    read: archive.read?.bind(archive),
  }
  const started = await runner.init({ nodeId, executor, eventStorage: { mode: 'external' } }, { eventSink })
  if (!started.success || !executor)
    return started
  const registered = runner.register('report.v1', async (_, context) => {
    const sent = await context.emit({ type: 'progress', step: 1 })
    return { recorded: sent.success }
  })
  if (!registered.success)
    await runner.close()
  return registered
}
```

- **対象**　`kinds` に独自ジョブを列挙します。両端の `runner.register(kind, handler, { events: 'external' })` または `{ events: 'internal' }` で上書きできます。`runner.eventMode(kind)` は新規投入時、`context.externalEvents` は実行中の設定です。`context.emit(data, { internal: true })` は内部記録だけを書き込みます。`type` で認可しないでください。受付時に配信先が固定され、互換性がない場合は `event-storage` で失敗します。切り戻し時も既存記録の期限まで元のポート、ジョブ宣言、再読機能を維持します。
- **確定**　`publish(event, signal)` は `scope`、`kind`、`executionId`、`executionToken`、`generation`、1 から始まる `sequence`、`type`、`createdAt`、`data` を含む `RunnerDelivery` を受け取ります。主体と世代を確認し、実行インスタンスと元の連番を一意キーとして重複排除記録と表示データを同時に保存します。同一内容の永続化を確認したら `committed`、一時障害は `retry`、同じキーで内容が異なれば `conflict` を返します。再配信される場合があります。製品側の連番は独立です。認可したデータのみを送り、ホスト側で保持、削除、アクセスを管理します。
- **再読**　`read(request, signal)` は同じ主体、ジョブ、実行の `after < sequence <= through` を連続して最大 `limit` 件、`{ items, minRetainedSequence }` で返します。`through` は確定位置で、全件期限切れの場合はその次を最小値にします。`eventsPage` は所有者の不一致や欠番を拒否します。カーソル失効時はスナップショットを再作成します。`read` を省くと `projection` になり、`events/eventsPage` はエラーを返すためホストのカーソルを使用します。
- **復旧**　`emit` はリース、親、上限を確認して未確定の 1 件をコミットし、ロック解放後に配信します。試行は各 5 秒、前景の待機は約 60 秒、実行ごとの待ち行列は 32 件までです。再試行間隔は 100 ミリ秒から 5 秒まで増加します。再起動後は未確定分だけを再配信します。競合または 64 回の失敗で停止し、未確定の間は削除を保留します。`runner.eventStatus(scope, id)` は `mode`、`state`、`executionToken`、`latestSequence`、`pending`、`blocked` を含む `HaiResult<RunnerEventStatus>` を返します。保存記録を照合して `runner.retryDelivery(scope, id, executionToken)` を呼び、`HaiResult<void>` を確認します。再配信でジョブの実行や終了状態は変わりません。
- **コスト**　`runner.stats()` の `delivery.pending/bytes/blocked` を確認します。滞留が `maxQueued` に達すると新規の外部配信ジョブを拒否します。`eventBytes` は累積量です。確定した外部本文は Runner のイベント行を使いません。ホスト側の保存量と確認時間を含めます。`ai-acp-distributed.e2e.test.ts` は同じ 6 件の行数、JSON バイト数、経過時間、30 秒停止後の復旧時間を出力します。

<a id="tasks"></a>

### ジョブを投入し、進捗を再開してキャンセルする

この節では 3 つを扱います。処理を Runner に渡して受領情報を保存する方法、接続が切れた後に続きを読む方法、未完了の処理を取り下げる方法です。投入時は業務入力のほかに 2 つを決めます（[ジョブ形態](#task-kinds)と[重複排除キー](#keys)）。先にその 2 節を読み、戻ってからインターフェースを確認してください。

受領情報の実行 ID を業務レコードとともに保存します。受領情報は `submit` が返す `RunnerExecution` で、`id` が実行 ID、`status` が現在の状態、`output` が成功時の結果、`failure` が失敗理由です。クライアントとの接続が切れた後も、サーバーは業務上の冪等キーで元の実行 ID を取得し、同じスコープで状態とイベントを照会できます。

<a id="task-kinds"></a>

#### 通常・親・制御子・コンテナーツール・ホストツールのジョブ

`submit` は受け付けたジョブごとに実行レコードを作成し、`kind` がハンドラーを決めます。それ以外に判断すべきは 2 点です。その処理が**特定の実行中プロセスに戻る必要があるか**、そして**どの実行枠を使うか**です。このリポジトリには実際の接続が 3 つあるので、そのまま比較できます。

| 形態 | このリポジトリでの実例 | 誰が投入し、誰が実行するか | この形態が必要な理由 | 使う実行枠 |
| --- | --- | --- | --- | --- |
| 通常ジョブ | 月次レポートやエクスポート | アプリのサービスが投入し、その `kind` を登録した実行ノードが取得 | 特定のプロセスに依存しない | `capacity`、`maxRunning` |
| 親ジョブ | `@h-ai/ai` の ACP セッション: `hai.acp.worker.v1` の 1 実行が agent プロセス、セッション接続、ツール認可を保持し続ける（[実装](../../../packages/ai/src/acp/ai-acp-platform.ts)） | ACP プラットフォームがセッション開始時に投入し、接続を持つ実行ノードが実行 | セッション接続は起動したプロセスのメモリにしかない | 通常の実行枠。長期セッションは `runTimeoutMs` を上限の 86400000 に設定し、セッション中ずっと `maxRunning` を 1 つ占有する |
| 制御子ジョブ | 同じセッションでユーザーが送る次のプロンプトや終了要求: `hai.acp.control.v1` で `parentId` がセッション実行 ID を指す | API ノードが投入し、親ジョブのノードと起動世代が実行 | 他のノードにはそのセッションがない | `maxControlRunning`。`maxRunningPerScope` も制御用に別枠で数える |
| コンテナーツールジョブ | agent ワークベンチの文書変換、OCR、Web、動画ツール。`@h-ai/ai` の MCP ジョブと `@h-ai/tools-runner` のコンテナーツール | ツールサービスが `capacityClass: 'tool'` で投入し、実行ノードが固定イメージで実行 | 一括の文書変換がレポートを押し出さず、ツール用の事前起動コンテナーも確保できる | `toolCapacity`、`toolMaxRunning`、サービスごとの `concurrency` |
| ホストツールジョブ | 下流のコンテナージョブを待つ処理など、ホストで直接動く Node.js ツール | ツールサービスが `capacityClass: 'host-tool'` で投入 | 結果を待つ間も通常ジョブとコンテナーツールの枠を利用可能 | `hostToolMaxRunning` と別枠の `maxRunningPerScope` |

制御子ジョブで指定できる項目は限られます。`scope`、`kind`、`input`、`parentId` のみで、任意で `idempotencyKey`、`locale`、`queueTimeoutMs`、`runTimeoutMs` を付けられます。`nodeId`、`environmentId`、`resources`、`reuseKey`、`concurrency` は省略し、`capacityClass` は省略するか `default` にします。余分な項目があると `INVALID` を返します。理由は単純で、このジョブは常に親のノード、同じ起動世代、親の実行枠で動くため、ノードやコンテナー、リソース、同時実行グループを明示すると矛盾するからです。

つまずきやすい 3 点:

- **実行中プロセスに戻す処理を通常ジョブにしない。** ACP のメッセージを通常ジョブで投入すると任意のノードが取得しますが、そのノードにはセッション接続がないため、失敗するかセッションを作り直すしかありません。逆も同じで、プロセス親和性が不要な処理に `parentId` を付けないでください。制御子ジョブは親のノードと起動世代に固定されるため、親の終了やノード再起動で待機中の子は `failure: 'parent-ended'` でキャンセルされます。
- **ツールと通常の実行枠を分ける。** `maxRunning` を共有すると、一括の文書変換が同時実行枠を埋め、レポートが待機します。分ければ `capacity` と `toolCapacity` が独立して埋まります。
- **`reuseKey` は既存の実行を再利用する。** 「スコープ + `kind` + キー」で既存の実行を探し、重複排除や結果の再利用に使うだけです。ACP プラットフォームは同じセッションを二重に起動しないために使います。形態は `parentId` と `capacityClass` で決まります。

判断順序: 実行中プロセスに届ける必要がある → 制御子ジョブ。ツール用の実行枠が必要 → 実行環境に応じてコンテナーツールまたはホストツールを選択。受理済みの実行を再利用したいだけ → `reuseKey` 付きの通常投入。それ以外 → 通常ジョブ。

コンテナーの利用は独立した選択です。プロセスを隔離する場合は `environmentId` を指定します。通常ジョブとツールジョブのどちらもコンテナーを使えます。進捗の確認や実行全体のキャンセルには、下の `get`、`events`、`cancel` を使います。

`@h-ai/tools-runner` はこの上に業務サービスを重ねます。アプリはツールカタログと認可を渡し、投入・照会・キャンセルと受領情報の業務結果への変換を任せます。コンテナー環境に紐づくツールは `environmentId` と `capacityClass: 'tool'` を持ちます。ホストで動作するツールは `capacityClass: 'host-tool'` を持ちます。[Tools Runner の手引き](tools-runner.ja.md)

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.submit(request)` | ジョブを永続化して受け付ける | `request: RunnerSubmit`。`scope`、`kind`、`input` は必須 | `Promise<HaiResult<RunnerExecution>>`。新規ジョブは `queued` で、同じキーでの再投入は既存ジョブの状態を返す。パラメーターが不正なら `INVALID`、同じキーで内容が違う場合や親ジョブを利用できない場合は `CONFLICT`、待機数やリソースの超過は `CAPACITY`、未登録の環境は `NOT_FOUND` | `await runner.submit({ scope, kind: 'report.v1', input: { month: '2026-11' } })` |
| `runner.find(scope, kind, key)` | 業務上の冪等キーで実行 ID を復元 | `scope: RunnerScope`、`kind: string`、その実行で使った任意の冪等キー（`reuseKey` で記録した別名を含む） | `Promise<HaiResult<RunnerExecution \| undefined>>`。該当なしは未作成または削除済みの場合がある | `await runner.find(scope, 'report.v1', 'report-2026-11')` |
| `runner.get(scope, id)` | 現在の状態と結果を照会 | 元のスコープと受領情報の 64 桁の十六進数の実行 ID | `Promise<HaiResult<RunnerExecution>>`。このスコープで参照できない場合は `NOT_FOUND` | `await runner.get(scope, id)` |
| `runner.getWithInput(scope, kind, id)` | 受付情報と入力を取得 | 信頼できるスコープ、種別、実行 ID | `Promise<HaiResult<{ execution: RunnerExecution, input: RunnerJson, executionToken: string }>>` | `await runner.getWithInput(scope, kind, id)` |
| `runner.listInputs(scope, kind, page)` | 入力をページ単位で取得 | `page: { limit: number, cursor?: string }`、1 ページ 1～32 件 | `Promise<HaiResult<{ items: RunnerStoredInput[], nextCursor?: string }>>` | `await runner.listInputs(scope, kind, { limit: 16 })` |
| `runner.purge(scope, kind, target)` | 手動保持した確定済みジョブを削除 | `target: { id: string, executionToken: string }` | `Promise<HaiResult<{ removed: boolean }>>` | `await runner.purge(scope, kind, { id, executionToken })` |
| `runner.eventStatus(scope, id)` | 本文を読まずに受理済みジョブの配信状態を確認する | `scope: RunnerScope` はサーバーで認可した主体。`id: string` は実行 ID | `Promise<HaiResult<RunnerEventStatus>>`。実行状態、実行トークン、保存方式、連続確認済みの最終番号、保留とブロックの有無を返す | `await runner.eventStatus(scope, id)` |
| `runner.retryDelivery(scope, id, executionToken)` | ホストが受理記録を確認した後、停止中の配信を再開する | 同じ主体と実行 ID を使う。`executionToken: string` は `eventStatus` の成功結果で確認した値 | `Promise<HaiResult<void>>`。保留中の配信だけを再開する。一致するブロック済みの記録がなければ `CONFLICT` を返す | `await runner.retryDelivery(scope, id, executionToken)` |
| `runner.eventsPage(scope, id, after?, limit?, executionToken?)` | 切断後の再開 | executionToken と連番を保存し、cursorExpired の場合は進捗を破棄して 0 から再取得します。 | `Promise<HaiResult<RunnerEventPage>>` / `items, state, minRetainedSequence, latestSequence, cursorExpired, executionToken` | `await runner.eventsPage(scope, id, 1, 20)` |
| `runner.events(scope, id, after?, limit?)` | 永続化したイベントの続きから取得 | スコープと実行 ID。`after` は 0 以上の安全な整数で既定値は `0`。その連番より後を取得。`limit` は 1～100 で既定値は `100` | `Promise<HaiResult<RunnerEvent[]>>`。成功時に空のページが返れば、現在は追加のイベントなし | `await runner.events(scope, id, 1, 20)` |
| `runner.cancel(scope, id, executionToken?)` | キャンセル要求を永続化 | 元のスコープと実行 ID。認可時の `executionToken` を指定すると、再作成時は `CONFLICT` を返します。省略時は現在の実行が対象です | `Promise<HaiResult<RunnerExecution>>`。待機中のジョブは直接 `cancelled` になり、実行中のジョブは通常まず `cancelling` になる。終了済みのジョブは状態を変えず、呼び出しは成功する。親ジョブをキャンセルすると制御子ジョブも停止し、待機中は `cancelled`、実行中は理由 `parent-ended` で `cancelling` になる | `await runner.cancel(scope, id)` |
| `context.emit(data, options?)` | ハンドラーから進捗イベントを保存 | `data: RunnerJson`。各イベントは最大 512 KiB (`maxEventBytes`) で、件数制限とジョブあたり合計 16 MiB の上限を適用 | `Promise<HaiResult<void>>`。成功したイベントは `events` で連番順に取得可能。単一イベントの超過は `EVENT_LIMIT`、リース喪失または期限切れは `LEASE_LOST`、件数または累計ペイロードの上限超過は `EVENT_LIMIT` で失敗 | `await context.emit({ phase: 'reading' })` |

##### 投入時の項目

| 項目 | 必須条件・既定値・用途 |
| --- | --- |
| `scope` | 必須。`{ tenantId, userId }` の各 ID は 1～200 文字。サーバー側で認証済みの情報から取得し、照会やキャンセルごとに権限を確認 |
| `kind` | 必須。英数字、アンダースコア、ピリオド、ハイフンで 1～100 文字。実行ノードは登録済みハンドラーと照合 |
| `input` | 必須の JSON。入力が不要なジョブでは `null` を指定。投入データ全体と成功時の業務結果はそれぞれ最大 512 KiB |
| `idempotencyKey` | 任意、1～200 文字。同じスコープ、種別、キーで同一リクエストを再投入すると同じ実行 ID を返す。内容が違えば `CONFLICT`。詳しくは[2 つのキーの違い](#keys) |
| `retentionMode` | 任意。既定値は `auto`。`manual` の場合はアプリが [`purge`](#stored-inputs) を呼びます |
| `reuseKey` | 任意、1～200 文字。「スコープ + `kind` + キー」で既存の実行を再利用する。同じ業務オブジェクトや枠のためで、内容が違えば `CONFLICT`。詳しくは[2 つのキーの違い](#keys) |
| `locale` | 任意の 1～64 文字の言語タグ。先頭部分は半角英字、ハイフンに続く部分は半角英数字。ハンドラーは `context.locale` から取得。再投入しても初回の記録を使用 |
| `environmentId` | 任意のコンテナー環境 ID。省略時はホストでハンドラーを実行。指定する場合は API ノードと実行ノードで同じ環境を登録 |
| `resources` | 任意。`cpu`、`memoryMiB`、`pids`、`scratchMiB` のうち指定した項目を上書き。コンテナー環境の上限以内とし、`pids` は 2 以上。ホストジョブで上書きを指定した場合、省略した項目の既定値は CPU 1 コア、メモリ 64 MiB、16 プロセス、一時領域 16 MiB |
| `nodeId` | 任意の対象ノード。省略時は条件を満たす実行ノードが取得可能 |
| `parentId` | 任意。同じスコープの**実行中**の実行 ID で制御子ジョブを投入する。常に親のノードと同じ起動世代で実行される。指定できるのは `scope`、`kind`、`input`、`parentId` のみで、任意で `idempotencyKey`、`retentionMode`、`locale`、2 つのタイムアウトを付けられる。`nodeId`、`environmentId`、`resources`、`reuseKey`、`concurrency` は省略し、`capacityClass` は省略するか `default` にする。それ以外は `INVALID` を返す |
| `capacityClass` | 任意。既定値は `default`。信頼済みサービスはコンテナーツールに `tool`、ホストツールに `host-tool` を選択可能。ホストツールでは `environmentId`、`resources`、`parentId` を省略 |
| `concurrency` | 任意の `{ key, limit }`。同じ種別とキーにノード横断の同時実行上限を適用。`limit` は 1～1000 の整数。稼働中の上限が異なる場合は小さい値を使用 |
| `warmPool` | 任意、`true` のみ。`tool` を使い、`resources` を省略し、`kind` と同時実行キーが同じプールをこのインスタンスで `registerWarmPool` により登録しておく必要がある。`environmentId`、`concurrency.key`、`concurrency.limit` はプールと一致させる。そのプールを登録した後は、同じ `kind` と同時実行キーの投入に `warmPool: true` が必須で、省略すると `INVALID` になる |
| `queueTimeoutMs`、`runTimeoutMs` | 任意。キューへの永続化、ジョブの取得からそれぞれ計測。単位はミリ秒、範囲は 1～86400000、既定値はいずれも 300000 |

<a id="stored-inputs"></a>

`RunnerExecution.revision` / `RunnerEventStatus.revision` — 同じキーで再作成すると変わる実行識別子。内部トークンはサーバーでのみ扱います。

#### サーバーで元の入力を読み、手動保持したジョブを削除する

帳票の再開に元のファイル一覧が必要なら、投入時に `retentionMode: 'manual'` を指定します。既定値は `auto` です。再送や既存実行の再利用でモードを変えると、別名を追加せずに `CONFLICT` を返します。手動保持で停止するのは期限による削除だけです。待機・実行のタイムアウト、キャンセル、リース更新、資源解放、照合は続きます。アプリ側で削除を計画し、滞留を監視してください。

`getWithInput` は 1 回の照会で同じ実行の受付情報、Runner に投入した JSON 入力、`executionToken` を取得します。通常の状態照会には `get` を使います。対象が存在しない場合もスコープや種別が異なる場合も `NOT_FOUND` を返します。信頼できる認証情報から `scope` を決め、業務入力とプロジェクト権限を確認してください。入力、カーソル、トークンを公開 HTTP 応答に含めないでください。トークンは同じ ID の別の実行を区別する値で、アクセス権を与えません。

`listInputs` は同じスコープと種別の全件を作成日時と ID の昇順で返します。キャンセル中と未照合の `unknown` も含みます。各項目は `id`、`kind`、`input`、`executionToken`、`status`、`createdAt`、`updatedAt`、任意の `reconciledAt`、`retentionMode` を持ち、結果とイベントは読み込みません。`nextCursor` がなくなるまでそのまま次のページに渡します。途中でスコープや種別を変えると `INVALID` が返ります。

ページ間に投入や削除が起こり得ます。初回の走査では候補だけを選びます。共有資源を削除する前に、新しい参照を止め、進行中の投入結果を確認し、先頭から全件を再確認します。読み取りや入力検証が失敗した場合は削除を止めてください。Runner は独自のトランザクションを使用するため、アプリ側の外側のトランザクションでは投入とファイル削除を一括管理できません。

次のサーバー関数では業務側で承認済みの削除依頼を再確認します。同じ ID が再利用されても、依頼に保存したトークンを `purge` に渡します。

```ts
import type { RunnerScope, RunnerStoredInput } from '@h-ai/runner'
import { runner } from '@h-ai/runner'

const kind = 'reports.v1'

export async function inspectReports(scope: RunnerScope, cursor?: string) {
  const page = await runner.listInputs(scope, kind, { limit: 16, cursor })
  if (!page.success)
    return page
  const first = page.data.items[0]
  if (!first)
    return page
  const current = await runner.getWithInput(scope, kind, first.id)
  if (!current.success)
    return current
  return { page: page.data, sameExecution: current.data.executionToken === first.executionToken }
}

export async function removeApprovedReport(scope: RunnerScope, target: Pick<RunnerStoredInput, 'id' | 'executionToken'>) {
  const result = await runner.purge(scope, kind, target)
  if (!result.success)
    return result
  return result.data
}
```

`purge` に最低保持期間はありません。子の記録がなく、`manual` で、`succeeded`、`failed`、`cancelled` または照合済みの `unknown` の場合に限り削除できます。対象が存在しない場合やスコープ・種別が異なる場合は `removed: false` を返します。トークンやモードの不一致、未確定の状態、子の記録が残る場合は `CONFLICT` を返します。ジョブ、イベント、冪等キーの別名を同じトランザクションで削除します。外部ファイルは元のトークンと共有参照を確認してから別途削除します。

<a id="keys"></a>

#### `idempotencyKey` と `reuseKey` の違い

どちらも再投入で新しい実行を作らないためのキーですが、答える問いが違います。`idempotencyKey` は「このリクエスト」、`reuseKey` は「この業務オブジェクトまたは枠」を識別します。

| | `idempotencyKey` | `reuseKey` |
| --- | --- | --- |
| 誰が作るか | 呼び出し側。通常は業務レコード ID や伝票番号 | 信頼済みサービス。通常はオブジェクト ID や起動スナップショット |
| 実行 ID を決めるか | 決める。同じスコープ、`kind`、キーなら常に同じ実行 ID | 決めない。実行 ID は `idempotencyKey` かランダム値で決まる |
| 再投入時 | そのキーの実行を返す。内容が違えば `CONFLICT` | 「スコープ + `kind` + キー」で枠を占有している実行を返す。今回は別の `idempotencyKey` でも同じ |
| 新しい冪等キーで再送 | 新しい実行を作る | 元の実行を返し、新しいキーを別名として記録する。以後どちらのキーでも見つかる |
| いつ無効になるか | 期限による削除または手動削除の後 | 実行の終了、キャンセル、照合で即座に消える。照合前の `unknown` は保持する |
| このリポジトリでの例 | `@h-ai/tools-runner` は業務キーで同じツール呼び出しを 1 回だけ実行。ACP の task モードはセッション ID を使う | ACP の長期セッションは起動スナップショットのハッシュを使い、同じセッションを開き直すと既存 worker を再利用する |

同じレポートの 2 回の再送:

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 2 つのリクエストが同じ idempotencyKey を持つため、実行が作られるのは最初の 1 回だけです。
const first = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
const retry = await runner.submit({ scope, kind: 'report.v1', idempotencyKey: 'report-2026-11', input: { month: '2026-11' } })
// first.data.id と retry.data.id は同じ値になります。
```

ACP セッションの開き直し:

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 例では固定値で代用します。launchHash は信頼済みサービスが起動パラメーター（agent、モデル、ツール、環境）から算出し、payload はセッション起動パラメーターです。
const launchHash = 'launch-2026-11'
const payload = { request: {}, snapshot: 'launch-snapshot' }
// パラメーターが一致しセッションが存続していれば、2 つ目のコンテナーを起動せず既存 worker の実行を返します。
const launch = await runner.submit({ scope, kind: 'hai.acp.worker.v1', reuseKey: launchHash, input: payload })
// このリクエストも記録したい場合は idempotencyKey を併記します。元の実行を返し、新しいキーを別名として記録します。
```

判断の目安: 「同じ処理を二重に投入したくない」なら `idempotencyKey`、「同じオブジェクトの実行を 1 つだけ生かしたい」なら `reuseKey` です。両方を同時に指定できます。

#### 利用例：再接続後に同じ月次レポートの続きを取得する

呼び出し元がレポートの冪等キーを保存し、イベントを読む前に接続が切れたとします。例のレポートを投入してから、同じデータベースに接続した初期化済み API ノードで以下を実行します。実際のサービスでは認証済みの呼び出し元から `scope` を取得し、最後に受け取った連番を呼び出し元側で保持します。この例は固定のテスト用スコープを使います。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function resumeReport(scope: RunnerScope, after = 0) {
  // 初回投入時の scope、kind、冪等キーで実行 ID を復元します。data が undefined なら、復元できる記録はありません。
  const found = await runner.find(scope, 'report.v1', 'report-2026-11')
  if (!found.success)
    throw new Error(found.error.message)
  if (!found.data)
    return undefined

  // このカーソルより後のイベントを最大 20 件取得します。ページが空ならカーソルを維持します。
  const latest = await runner.events(scope, found.data.id, after, 20)
  if (!latest.success)
    throw new Error(latest.error.message)
  return {
    id: found.data.id,
    status: found.data.status,
    output: found.data.output,
    events: latest.data.map(({ sequence, data }) => ({ sequence, data })),
    after: latest.data.at(-1)?.sequence ?? after,
  }
}

const scope = { tenantId: 'demo', userId: 'alice' }
// 最初は 0 を渡します。例のレポートが完了していれば、reading イベントとレポート結果が含まれます。
const firstPage = await resumeReport(scope, 0)
if (firstPage) {
  process.stdout.write(JSON.stringify(firstPage) + '\n')
  // 前のページの after で再開します。イベントは 1 件なので 2 ページ目は空です。
  const nextPage = await resumeReport(scope, firstPage.after)
  process.stdout.write(JSON.stringify(nextPage) + '\n')
}
```

この例では `firstPage.after` は `1` で、`events` に `{"sequence":1,"data":{"phase":"reading"}}` が含まれます。次の照会で `events: []` が返り、カーソルは `1` のままです。実行記録が見つからない場合は、元のスコープ、ジョブ種別、キーと保持期間を確認してください。記録の削除後はキーを再利用できます。より長期間の重複排除はアプリケーションが管理します。

先に業務レコードを保存する場合は、業務トランザクションをコミットしてから、レコードの安定した ID を `idempotencyKey` として渡します。投入が途中で中断されたら、実行 ID が未登録のレコードを走査して同じキーで再投入します。レポートの公開時は業務システムで所有者を確認し、重複した書き込みを防ぎます。

#### 利用例：待機中のレポートプレビューをキャンセルする

初期化済み API ノードで次のコードを実行します。この例の実行ノードでは `report.v1` だけを登録しているため、`report.preview.v1` は待機中のままです。本番では同じ取消 API で、待機中または実行中のジョブをキャンセルできます。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function cancelPreview(scope: RunnerScope) {
  // ハンドラー未登録のプレビュージョブを保存します。失敗時はキャンセルに使える受領情報がありません。
  const preview = await runner.submit({
    scope,
    kind: 'report.preview.v1',
    input: { month: '2026-11' },
  })
  if (!preview.success)
    return preview
  // 元のスコープと受領情報の実行 ID でキャンセルします。この例では cancelled が返ります。
  const requested = await runner.cancel(scope, preview.data.id)
  if (!requested.success)
    return requested
  // 現在の状態を照会します。実行が始まっていた場合は状態が確定するまで照会します。
  return await runner.get(scope, preview.data.id)
}

const scope = { tenantId: 'demo', userId: 'alice' }
const result = await cancelPreview(scope)
if (!result.success)
  throw new Error(result.error.message)
process.stdout.write(JSON.stringify({ id: result.data.id, status: result.data.status }) + '\n')
```

次の図は、同じジョブの共有データベース上の状態を示します。`queued` は投入の受理を示します。`cancelling` の間は実行側が停止要求を処理しています。リースを失った場合や後処理を確認できない場合は `unknown` になります。外部に生じた結果とリソース予約を照合してください。

![Runner がジョブを永続化し、取得、停止、手動照合する際の状態](../images/function-runner-states.ja.svg)

レポートプレビューは `queued` から `cancelled` に移ります。実行中のジョブで `cancelling` が返ったら、`cancelled`、別の終了状態、または `unknown` になるまで照会します。項目、状態の意味、保持期間は[実行記録](../data/runner.ja.md#table-hai-runner-executions)を参照してください。

<a id="利用例親ジョブの実行ノードに制御リクエストを送る"></a>
<a id="parent-control"></a>

#### 利用例：実行中のセッションに次のメッセージを送る

このリポジトリで最も典型的な親ジョブと制御子ジョブは `@h-ai/ai` の ACP セッションです（[実装](../../../packages/ai/src/acp/ai-acp-platform.ts)）。

1. セッションを開始すると、ACP プラットフォームは `hai.acp.worker.v1` を 1 件投入します。ハンドラーは `context.start` でコンテナー内の agent プロセスを起動し、接続を `context.id` をキーにプロセス内の `Map` へ保存し、`{ type: 'ready' }` イベントを書き込みます。この実行はセッション中ずっと `running` のまま、親ジョブとして使われます。
2. 同じセッションで次のプロンプトを送ると、要求を受けた API プロセスは変わっているかもしれませんが、セッション接続は 1 のプロセスに残っています。ACP プラットフォームは `parentId: セッション実行 ID` で `hai.acp.control.v1` を投入し、制御ハンドラーは `workers.get(context.parentId)` で接続を取り出してプロンプトを送ります。
3. 各メッセージは独自の実行 ID、イベント、タイムアウトを持ち、照会とキャンセルには新しい ID を使います。セッション全体を終えるときだけ親 ID をキャンセルします。ノード再起動後は `generation` が変わり古い接続は存在しないため、メッセージ投入は `CONFLICT` を返し、アプリは新しいセッションを作る必要があります。

| 担当 | 操作 |
| --- | --- |
| 元の実行プロセス | 親ジョブが agent プロセスを起動し、`context.id` をキーに接続をプロセス内へ登録、`finally` で削除する。その接続のメッセージは同じノード、同じ起動世代が処理する |
| API プロセス | アプリのセッション記録から親の実行 ID と認可済みスコープを取得し、`parentId` 付きの制御子ジョブを投入して新しい受領 ID を保存する |
| アプリ | セッション ID、親 ID、新しいメッセージの受領 ID を保存する。再接続後は親 ID ではなく新しい受領 ID で続きを読む |

`connections` は**このプロセス内の登録表**で、データベースでも、ノード間で共有するキャッシュでもありません。親ジョブのハンドラーがセッション確立後に `connections.set(context.id, connection)` で登録し（キーは親実行 ID）、制御ハンドラーが `context.parentId`（同じ ID）で取り出し、親ジョブの終了時に `finally` で削除します。

このコードが成り立つ前提は、**制御子ジョブを取得できるのが親ジョブを持つプロセスだけ**という点です。投入時に Runner は親ジョブの `nodeId` と起動世代を `pinned_node`、`pinned_generation` に写します。他のノードや再起動後の新しい世代は取得条件を満たさないため、`connections.get(...)` はプロセス内の参照であり、ノード間呼び出しではありません。取れない場合は親ジョブの終了かプロセスの再起動を意味し、別のプロセスへ誤配信せず失敗します。

以下は同等の簡略版で、種類名は ACP プラットフォームの実装に合わせています。アプリが独自に接続する場合は自分の `kind` に置き換えてください。実行プロセスで `runner.init` の後に `registerSessionMessages(connections)` を呼びます。`connection.send` はアプリのセッションプロトコルが実装します。

```ts
import { runner } from '@h-ai/runner'

type SessionConnection = { send: (message: string, signal: AbortSignal) => Promise<string> }

// @h-ai/ai の ACP プラットフォームと同等: 制御子ジョブは親ジョブの実行プロセスだけで動きます。
const controlKind = 'hai.acp.control.v1'

// connections はアプリが用意します。親ジョブのハンドラーが context.id → 接続を書き込み、終了時に削除します。ここでは読むだけです。
function registerSessionMessages(connections: ReadonlyMap<string, SessionConnection>) {
  const registered = runner.register(controlKind, async (input, context) => {
    if (typeof input !== 'string' || !context.parentId)
      throw new Error('Expected a message and a parent execution')

    // parentId は Runner が親ジョブから引き継ぐ値で、親の実行 ID と同じです。
    // この子ジョブを取得できるのは親のノードと起動世代だけなので、現在のプロセス内で接続を探します。
    const connection = connections.get(context.parentId)
    if (!connection)
      throw new Error('Session connection is closed')

    // メッセージをセッションプロトコルへ渡します。キャンセル、タイムアウト、リース喪失で context.signal が発火します。
    // 返る reply がこのメッセージの出力になります。
    const reply = await connection.send(input, context.signal)
    return { reply }
  })
  if (!registered.success)
    throw new Error(registered.error.message)
  return registered.data
}
```

##### ノードが複数ある場合

| 状況 | この制御子ジョブを取得するノード | 結果 |
| --- | --- | --- |
| API ノードが投入し、親ジョブの実行ノードが正常 | `pinned_node` と `pinned_generation` の両方が一致するそのノードだけ | プロセス内で接続が見つかり、メッセージが届き、応答が `output` になる |
| 他の実行ノードもポーリングしている | 取得できない。取得クエリで除外される | キューに残り、別のプロセスでは実行されない |
| API ノード（`executor: false`） | 取得しない | 投入と後続の照会だけを担当 |
| 同じ `nodeId` を再起動した | 新しい世代が `pinned_generation` と一致しない | 取得できず、`queueTimeoutMs`（既定 300000 ミリ秒）の経過後に `failed`、`failure` は `queue-timeout` |
| 親ジョブがすでに終了している | 投入時点で拒否 | `CONFLICT` |
| 子ジョブの待機中または実行中に親ジョブが終了 | 親ジョブの確定またはキャンセル時に処理 | 待機中は `cancelled`、実行中は `cancelling` を経て `cancelled`。`failure` は `parent-ended` |
| 親ジョブのノードが不通になった | pinning を満たすノードがない | 親ジョブは期限切れで `unknown`。待機中の子はタイムアウトで `failed`（`queue-timeout`）、実行中の子はリース喪失で `unknown` |

これを保証する仕組みは 3 つあります。制御子ジョブの投入時に、Runner は親ジョブの `owner_node` と `owner_generation` を子ジョブの `pinned_node`、`pinned_generation` に写します。取得クエリは pin 済みの子ジョブに対して `pinned_node = このノード AND pinned_generation = 今回の起動` を要求するため、workerB はその行をそもそも選べません。さらに取得には親ジョブが `running` でリースが有効であることも必要なので、親ジョブの終了後はどのノードでも実行されません。pin は「投入時点の親ジョブの所属」であり、「リクエストを受けたマシン」ではありません。workerB がリクエストを受けても workerA に届きます。`owner_generation` は `runner.init` のたびに生成されるランダム値なので、同じ `nodeId` で再起動した新しいプロセスが古いプロセスを装うことはできません。

接続はデータベースに置けません。プロセス内のオブジェクトであり、共有テーブルには書けないためです。`parentId` と pinning により、メッセージは正しいプロセスにだけ届きます。届かない場合は誤配信せず失敗します。

API プロセスは次の投入関数を呼びます。アプリのセッション記録から親 ID を取得し、続く照会には今回発行された受領 ID を使います。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function submitSessionMessage(scope: RunnerScope, parentId: string, message: string) {
  // 実行中の元プロセスにメッセージを届けます。親が終了済み、または起動世代が変わった場合は CONFLICT になります。
  const submitted = await runner.submit({ scope, parentId, kind: 'hai.acp.control.v1', input: message })
  if (!submitted.success)
    throw new Error(submitted.error.message)

  // 受領 ID はこのメッセージのものです。元のセッションの識別には引き続き親 ID を使います。
  return submitted.data.id
}
```

例えば `next` を送り、セッションから `ready` が返るとします。子ジョブの成功後に新しい受領 ID で `runner.get` を呼ぶと、`output: { reply: 'ready' }` を取得できます。記録済みの進捗を表示するには `events`、親ジョブ全体を停止するには親の ID でキャンセルを呼びます。ACP の終了やモード切替のコマンドも同じ経路を使い、`input` 内の `op` が違うだけです。

<a id="containers"></a>

### 隔離コンテナーでジョブを実行する

**使う場面**: 信頼できない入力、システム依存を持つ固定イメージ（ブラウザー、Python、Office 変換）、プロセスを実際に隔離したい場合。**使わない場面**: Node のハンドラーだけで足りる処理。ホストジョブにコンテナーは不要で、スケジューリングとイベントの扱いは同じです。

投入側は `runner.submit` の `environmentId` で設定済みの環境を選びます。実行側はハンドラー内で `context.start({ command, args })` を呼び、読み書きできる `child` を取得します。コマンドは信頼済みハンドラーが選びます。既定ではオフライン、ルートファイルシステムは読み取り専用、実行ユーザーは UID と GID 1000 です。[コンテナーの設定例](../configuration/runner.ja.md#container-example)

| 取得したい内容 | 実行側で行うこと | 投入側での確認方法 |
| --- | --- | --- |
| コマンドの短い出力 | `child.stdout` を読み、終了コードを確認して JSON を返す | `runner.get` で `output` を取得 |
| 生成ファイルを 1 つ | `/output` に書き込み、終了前に `child.artifact` で取得 | 短いテキストを返すか、大きなファイルを認可済みストレージに保存して参照を返す |
| スクリプトが変更した複数のファイル | `workspace` を初期化し、終了前に `child.snapshot` で作業領域を取得 | ハンドラーが返す内容や参照を取得 |

`child.wait()` は終了状態を返します。`child.close()` はコンテナーを停止し、一時ファイルを解放するため、各例では `finally` で呼びます。ストリームやファイルはハンドラーが明示的に読みます。再接続後に読み取る進捗は `context.emit` で記録します。[ストリームデータの保存範囲](../data/runner.ja.md#ai-sse)

このリポジトリでは本番経路で 2 種類のコンテナーを動かしており、これらの API をそのまま使っています。

- **ACP セッション worker**: `context.start` で agent イメージ（`pnpm --filter @h-ai/ai agent:build` でビルド）を起動します。Git プロジェクトがある場合は `workspace` と `workspaceExecutables` でファイルツリーを `/workspace` に展開し、スクリプトの実行権限を復元します。ターン終了時には `child.snapshot` で作業領域を取得し、元のスナップショットとの差分をパッチとして公開します。
- **MCP 文書ツール**: `/usr/bin/python3` の固定コマンドを実行し、`inputs` に処理対象ファイルを置き、`child.artifact` で `result.pdf` などの成果物を読み戻します。

以下の 3 例は最短のコマンドで同じ呼び出しを示します。コマンドを上記に置き換えれば本番の使い方になります。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.environment(id)` | 起動前にこのインスタンスが登録済みのコンテナー環境を確認する（任意の自己診断） | `id` は設定で登録した環境 ID | `HaiResult<RunnerEnvironment>`。未登録の場合は `NOT_FOUND` | `runner.environment('alpine-offline')` |
| `context.start(launch)` | 割り当てられた環境でプロセスを 1 つ起動 | `launch: RunnerLaunch`。ジョブごとに最大 1 回 | `Promise<HaiResult<RunnerProcess>>`。環境の未指定、無効な引数、リース喪失、エンジンの起動エラー時に失敗 | `await context.start({ command: '/bin/sh', args: ['-c', 'printf ready'] })` |
| `child.stdin`、`child.stdout`、`child.stderr` | 標準ストリームを読み書き | 返されたハンドルの Node.js ストリーム | 順に `Writable`、`Readable`、`Readable` | `child.stdin.end()`、`child.stderr.resume()` |
| `child.wait()` | 接続先プロセスの終了を待機 | 引数なし | `Promise<{ code, signal }>`。終了コード `0` は正常終了 | `const exit = await child.wait()` |
| `child.artifact(name, maxBytes)` | 稼働中のコンテナーから成果物を読み取る | `name` は `/output` の階層なしのファイル名。`maxBytes` は 1 バイト～50 MiB の整数 | `Promise<HaiResult<string>>`。成功時は Base64。コンテナー停止、通常ファイル以外、上限超過の場合は失敗 | `await child.artifact('report.txt', 64)` |
| `child.snapshot(maxBytes)` | 稼働中のコンテナーの書き込み可能なワークスペースを取得 | `maxBytes` はワークスペースの容量内の正の整数。起動時の `workspace` とイメージ内の Node.js が必要 | `Promise<HaiResult<Record<string, string>>>`。相対パスと Base64 内容の対応表 | `await child.snapshot(1024 * 1024)` |
| `child.close()` | コンテナーとローカルの一時ファイルを削除 | 引数なし | `Promise<HaiResult<void>>`。解放を確認できない場合は `CLEANUP_UNCONFIRMED`。再試行可能 | `await child.close()` |

##### 3 つの読み取り方法の使い分け

コンテナー内のデータを取り出す方法は 3 つあり、混在させないでください。

| 取得したい内容 | 使う API | 前提と上限 |
| --- | --- | --- |
| コマンドが出力する文字列やログ | `child.stdout`、`child.stderr` | コマンド実行中にストリームで読む |
| `/output` の通常ファイル 1 件 | `child.artifact(name, maxBytes)` | 起動時に `inputs`（空のオブジェクトでも可）を渡したときだけ `/output` ができる。`child.close()` より前に読む。1 ファイル 50 MiB まで |
| `/workspace` の複数ファイル | `child.snapshot(maxBytes)` | 起動時に `workspace` で初期化し、イメージに Node.js が必要。相対パス → Base64 のマップを返す。最大 512 ファイル、1 回の上限は作業領域の予算（50 MiB と一時領域の小さい方）。`.git`、シンボリックリンク、特殊ファイルは除外 |
| クライアント向けの進捗 | `context.emit(data, options?)` | 永続イベント。再接続後も連番で続きを読める |

`child.snapshot` は「プログラムが多数のファイルを変更したので、結果をまとめて取り戻したい」場合に使います。例えば agent がプロジェクトの複製を編集し、作業領域全体を取得して元のスナップショットと比較し、パッチを公開する流れです。単一の成果物には `artifact`、ログだけなら標準ストリームが適します。スナップショットはコンテナーの実行中に呼び出してください。終了後は取得できません。事前起動プールのコンテナーは `workspace` を受け付けないため、スナップショットには使えません。

<a id="起動とウォームプールの項目"></a>

##### コンテナー起動の項目

| 項目 | 必須条件・既定値・用途 |
| --- | --- |
| `command`、`args` | `command` は必須。空文字や先頭のハイフンは不可。`args` の既定値は空配列で最大 128 項目。シェルが不要なら実行ファイルと引数を直接渡す |
| `cwd` | 既定値は `/workspace`。正規化された配下のディレクトリを指定可能 |
| `env`、`files` | 既定値はそれぞれ空のオブジェクト。`env` は最大 128 項目でコンテナープロセスに渡す。`files` は階層なしのテキストファイル最大 32 件で、起動時に `/state` にコピー |
| `inputs` | 任意。階層なしの Base64 ファイル最大 8 件を `/input` に読み取り専用で配置。空の表でも `/input` と `/output` を確保。復号後の上限は 50 MiB と `scratchMiB` をバイト換算した値の小さい方。入力付きの起動と事前起動には一時領域が 4 MiB 以上必要 |
| `workspace`、`workspaceExecutables` | 任意。新規起動時に相対 POSIX パスと Base64 内容から専用ワークスペースを初期化。通常ファイル 512 件、50 MiB、ワークスペース容量の各上限を適用。実行可能パスは `workspace` に含まれ、重複不可。スナップショットは内容を返す |

##### 例を実行する前の準備

コンテナーエンジンと `environments` を設定し、その設定で Runner を初期化します。設定例では 3 つの環境をまとめて登録します。`alpine-offline` は固定コマンドの例、`python-offline` は成果物の取得とウォームプール（イメージに `/usr/bin/python3` が必要）、`node-offline` はワークスペースのスナップショット（イメージに `node` が必要）で使います。実行ノードで `runner.init` が成功してから、以下のハンドラーを登録します。単一プロセスで検証する場合は、同じスクリプトで続けて投入できます。別プロセスでは API ノードが投入し、両方に同じ環境定義を設定します。[コンテナーの設定例](../configuration/runner.ja.md#container-example)

実際のファイルはホストが認可します。ハンドラーは `context.scope` で権限を再確認し、ホストが選んだストレージに成果物を保存します。

<a id="container-command-example"></a>

#### 利用例：固定コマンドを実行して標準出力を読む

実行側で `alpine-offline` の設定を確認してから、次のハンドラーを登録します。`runner.environment(id)` は**起動前の事前確認**だけを行います。このノードの設定を読み、環境定義（未登録なら `NOT_FOUND`）を返します。実行には関与しません。実際に使う環境は投入時の `environmentId` が決め、`context.start` はジョブに割り当てられた環境で起動します。確認を省いてもハンドラーは登録できますが、環境が未設定だと条件に合わずジョブはタイムアウトまで待機します。確認を入れると設定ミスを起動時に見つけられます。

1 つのノードには複数の環境を登録できます（`environments` は最大 1000 件の配列）。起動時に使う環境をまとめて確認するには次のようにします。

```ts
for (const id of ['alpine-offline', 'python-offline', 'node-offline']) {
  const environment = runner.environment(id)
  if (!environment.success)
    throw new Error(`Missing runner environment: ${id}`)
}
```

以下の例ではこのシナリオで使う `alpine-offline` だけを確認してからハンドラーを登録します。ハンドラーは標準出力を `{ text }` にまとめ、投入側は受領 ID でこの JSON を照会します。

```ts
import { runner } from '@h-ai/runner'

function registerContainerReport() {
  // 任意の起動確認です。このノードに環境が未登録ならすぐ失敗します。
  // 実際の環境は投入時の environmentId が決めるため、この値は context.start に渡しません。
  const environment = runner.environment('alpine-offline')
  if (!environment.success)
    return environment

  // 固定コマンドのハンドラーを登録します。成功時は登録解除関数を取得できます。
  return runner.register('report.banner.v1', async (_input, context) => {
    // 割り当てられたイメージで文字列を出力します。起動に成功すると標準ストリームを使えます。
    const launched = await context.start({ command: '/bin/sh', args: ['-c', 'printf report-ready'] })
    if (!launched.success)
      throw new Error(launched.error.message)
    const child = launched.data
    child.stdin.end()
    child.stderr.resume()
    try {
      let text = ''
      for await (const chunk of child.stdout)
        text += String(chunk)
      // 標準出力と終了コードで、コマンドが完了したことを確認します。
      const exit = await child.wait()
      if (exit.code !== 0)
        throw new Error('Report command failed')
      return { text }
    }
    finally {
      // コンテナーと一時ファイルの削除を確認します。後処理を確認できない場合は Runner が再確認します。
      const stopped = await child.close()
      if (!stopped.success)
        throw new Error(stopped.error.message)
    }
  })
}

const registered = registerContainerReport()
if (!registered.success)
  throw new Error(registered.error.message)
```

初期化済み API ノードからジョブを投入します。この例はクイックスタートのスコープを使います。単一プロセスで検証するときに `scope` をすでに宣言している場合は、その値を使います。

```ts
import { runner } from '@h-ai/runner'

const scope = { tenantId: 'demo', userId: 'alice' }
// 登録済みの実行環境とジョブ種別を選びます。受領情報の ID で status の例を使い、結果を照会できます。
const submitted = await runner.submit({
  scope,
  kind: 'report.banner.v1',
  environmentId: 'alpine-offline',
  input: null,
})
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

受領情報の ID と元のスコープで照会します。成功時の出力は `{"text":"report-ready"}` です。ジョブ種別、環境、リソースの条件を満たすノードがなければ、待機状態が続きます。条件を満たすノードが取得した後、ローカルにイメージがなければ、ハンドラーの `context.start` で起動に失敗します。

<a id="artifact-example"></a>

#### 利用例：コンテナーからレポート成果物を取得する

投入側は `python-offline` を選びます。実行側が元ファイルを `/input` に置き、コマンドが `/output/report.txt` を生成します。`ready` を出力した後、コマンドは `read` で待機します。その間にハンドラーがファイルを取得し、標準入力を閉じてコマンドを終了させます。以下のハンドラーを実行側で登録します。

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// デモ用の固定ファイルコピーを登録します。実際のハンドラーはスコープに基づいて認可済みの入力を取得します。
const copy = runner.register('report.copy.v1', async (_input, context) => {
  // 読み取り専用のサンプルをコピーし、準備完了を通知して標準入力が閉じるまで待機します。
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', 'cat /input/source.txt > /output/report.txt\nprintf ready\nread -r done || true'],
    inputs: { 'source.txt': Buffer.from('example report').toString('base64') },
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // 準備完了または早期終了を待ちます。ファイル生成前に終了した場合は終了状態を報告します。
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Copy exited before ready: ${code ?? signal}`) }),
    ])
    // プロセスの終了前に生成済みファイルを最大 64 バイト読み取ります。
    const file = await child.artifact('report.txt', 64)
    if (!file.success)
      throw new Error(file.error.message)
    child.stdin.end()
    // コマンドの終了を待ちます。終了コードが 0 以外の場合はハンドラーの失敗として扱います。
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Copy failed')
    return { text: Buffer.from(file.data, 'base64').toString('utf8') }
  }
  finally {
    // コンテナーと一時ファイルを削除します。後処理に失敗した場合は照合用の証拠を保持します。
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!copy.success)
  throw new Error(copy.error.message)
```

前の例の投入コードを使い、`kind` を `report.copy.v1`、`environmentId` を `python-offline` に変更します。`input: null` はそのまま使います。受領情報の ID で照会すると、成功時の出力は `{"text":"example report"}` です。本番のハンドラーは通常、認可済み成果物の参照を返します。

<a id="snapshot-example"></a>

#### 利用例：プロジェクトスクリプトを実行してワークスペースを確認する

投入側は `node-offline` を選びます。実行側は専用の `/workspace` にスクリプトを配置して実行します。スクリプトが終了してもシェルは `read` で待機するため、その間にスナップショットを取れます。まず実行側で以下のハンドラーを登録します。

```ts
import { Buffer } from 'node:buffer'
import { once } from 'node:events'
import { runner } from '@h-ai/runner'

// 新規コンテナーでワークスペースを確認するジョブを登録します。実行するスクリプトはアプリで選び、登録に成功してからこの種別を有効にします。
const registered = runner.register('report.inspect.v1', async (_input, context) => {
  // 初期ワークスペースのスクリプトを実行します。report.txt を生成した後はスナップショットを取得するまで待機します。
  const launched = await context.start({
    command: '/bin/sh',
    args: ['-ec', './scripts/check.sh\nread -r done || true'],
    workspace: {
      'scripts/check.sh': Buffer.from('#!/bin/sh\nprintf checked > report.txt\nprintf ready\n').toString('base64'),
    },
    workspaceExecutables: ['scripts/check.sh'],
  })
  if (!launched.success)
    throw new Error(launched.error.message)
  const child = launched.data
  child.stderr.resume()
  try {
    const ready = once(child.stdout, 'data', { signal: context.signal })
    child.stdout.resume()
    // スクリプトの準備完了を待ちます。通知前に終了した場合も処理します。
    await Promise.race([
      ready,
      child.wait().then(({ code, signal }) => { throw new Error(`Workspace check exited before ready: ${code ?? signal}`) }),
    ])
    // 稼働中の Node.js イメージから、上限の範囲内で相対パスと Base64 内容を取得します。
    const files = await child.snapshot(1024 * 1024)
    if (!files.success)
      throw new Error(files.error.message)
    const report = files.data['report.txt']
    if (!report)
      throw new Error('Missing report.txt')
    child.stdin.end()
    // コマンドが正常終了したことを確認してから、スナップショットで読んだテキストを返します。
    const exit = await child.wait()
    if (exit.code !== 0)
      throw new Error('Workspace check failed')
    return { text: Buffer.from(report, 'base64').toString('utf8') }
  }
  finally {
    // 今回の実行で使用したコンテナーと一時ディレクトリを削除します。
    const stopped = await child.close()
    if (!stopped.success)
      throw new Error(stopped.error.message)
  }
})
if (!registered.success)
  throw new Error(registered.error.message)
```

[固定コマンドの例](#container-command-example)の投入コードを使い、`kind` を `report.inspect.v1`、`environmentId` を `node-offline` に変更します。`input: null` はそのまま使います。受領情報の ID で照会すると、成功時の出力は `{"text":"checked"}` です。コンテナーの削除時にワークスペースも削除されるため、必要なファイル内容はスナップショットから保存してください。

<a id="warm-pool"></a>

### 頻繁に使うツールのコンテナーを事前に起動する

**使う場面**: 同じコンテナーツールを頻繁に呼び（例えば agent ワークベンチの文書変換）、コールドスタートが目立つ場合。**使わない場面**: 1 日に数回だけのツール。コールドスタートの割合が低く、通常の投入のほうが簡単で、`registerWarmPool` はツール枠を 1 つ占有し続けます。

頻繁に投入するコピージョブでは、起動処理のコストが毎回かかります。事前起動プールは空のコンテナーを先に用意し、条件の合うジョブが届いたら今回の入力を書き込んでハンドラーに渡します。各コンテナーは 1 件に割り当て、使用後に片付けます。

このリポジトリでは `@h-ai/ai` の MCP ツールサービスがこう使っています。サービスがオフライン環境、許可するツール、`pool: { minReady, maxRunning, maxTotal }` を宣言し、実行ノードは起動時にサービス ID と同じ名前（`key` = サービス ID）でプールを登録します。投入時は `capacityClass: 'tool'`、`concurrency: { key: サービス ID, limit }`、`warmPool: true` を付けます（[実装](../../../packages/ai/src/mcp/ai-mcp-jobs.ts)）。プールを宣言しないツールサービスはコールドスタートになります。以下の例はコピージョブをツールジョブとして扱い、同じ呼び出し方を示します。

`registerWarmPool` 自体はこのインスタンスにプール定義を登録するだけです（実行ノードでは `kind` のハンドラー登録も先に必要です）。実際の準備は実行ノードのポーリングループが行います。

1. **予約**: `minReady`、`maxRunning`、`maxTotal`、`toolCapacity`、`toolMaxRunning` から余裕を判断し、追加できる場合は `warm_state: 'starting'` の実行レコードを書き、待機用コンテナーを起動します（`/input`、`/output` を確保し、入口は固定の待機プログラム）。
2. **準備完了**: 起動と待機ハンドシェイクが済むと `warm_state: 'ready'` に変わり、準備済みの数は `minReady` 以内に保たれます。
3. **引き渡し**: 条件の合うジョブが取得されると、そのジョブの `inputs` を書き込み、実際のコマンドを実行します。予熱レコードは `succeeded` かつ `warm_state: 'transferred'` になり、ジョブ自体は通常どおり実行・確定します。
4. **回収**: プールの登録解除やノード終了時には新しい予約を止め、まだ引き渡していないコンテナーを片付けます。対応する需要のない待機コンテナーが実行可能なジョブの枠をふさいでいる場合も先に回収します。後処理を確認してから枠を解放し、引き渡し済みのコンテナーは実行を続けます。

`minReady` は常備する空コンテナーの数、`maxRunning` は同じプールで同時に動く数、`maxTotal` は起動中・準備済み・後処理中・照合待ちも含めた合計です。API ノードも同じプールを登録し、`warmPool: true` の投入時に `kind`、環境、同時実行キー、上限をローカルで照合します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.registerWarmPool(pool)` | このインスタンスにプール定義を登録し、実行ノードがコンテナーを準備する | `pool: RunnerWarmPool`。実行ノードでは `kind` のハンドラーを先に登録。環境はオフラインかつ `scratchMiB ≥ 4`。同じ `kind` + `key` は 1 回だけ、最大 100 プール | `HaiResult<() => void>`。成功値の関数で新しい予約を止め、未引き渡しのコンテナーを回収。重複登録は `CONFLICT`、環境や項目が不正なら `INVALID` | `runner.registerWarmPool({ key: 'report-copy', kind: 'report.copy.v1', environmentId: 'python-offline', minReady: 1, maxRunning: 2, maxTotal: 3 })` |

##### ウォームプールの項目

| 項目 | 必須条件・既定値・用途 |
| --- | --- |
| `pool.key`、`pool.kind`、`pool.environmentId` | 必須のプールキー、ジョブ種別、オフライン環境 ID。API ノードと実行ノードで環境と容量上限を揃える |
| `pool.minReady`、`pool.maxRunning`、`pool.maxTotal` | 必須の整数。準備済みの目標数は 0～1000、実行数と合計の上限は 1～1000。最初の 2 項目は合計上限以下。合計には起動中、準備済み、実行中、後処理中、照合待ちを含む |

#### 利用例：繰り返し実行するコピージョブ用のウォームプールを用意する

[レポート成果物を取得するハンドラー](#artifact-example)を再利用します。実行側は先に `report.copy.v1` を登録します。次に両側でキー、ジョブ種別、環境、同時実行上限を揃えてプールを登録します。コンテナーを準備して取得するのは実行側です。ハンドラーでは `inputs` と既定の作業ディレクトリを使い、`env` と `files` は空のまま、作業領域の初期ファイルは渡しません。[ツール用の実行枠の設定](../configuration/runner.ja.md#tool-capacity-example)

```ts
import { runner } from '@h-ai/runner'

// Python 環境の使い切りウォームプールを登録してから、warmPool 付きのジョブを投入します。
const pool = runner.registerWarmPool({
  key: 'report-copy',
  kind: 'report.copy.v1',
  environmentId: 'python-offline',
  minReady: 1,
  maxRunning: 2,
  maxTotal: 3,
})
if (!pool.success)
  throw new Error(pool.error.message)
```

実行側はプール登録までを行います。投入側はツール用の実行枠と同じプールキーを指定します。`concurrency.limit` はプールの `maxRunning` と揃えます。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function queueCopy(scope: RunnerScope) {
  // プールの同時実行キーと上限に揃えます。受理後は実行ノードがコンテナーを割り当てます。
  return await runner.submit({
    scope,
    kind: 'report.copy.v1',
    environmentId: 'python-offline',
    capacityClass: 'tool',
    concurrency: { key: 'report-copy', limit: 2 },
    warmPool: true,
    input: null,
  })
}

const submitted = await queueCopy({ tenantId: 'demo', userId: 'alice' })
if (!submitted.success)
  throw new Error(submitted.error.message)
process.stdout.write(JSON.stringify({ id: submitted.data.id, status: submitted.data.status }) + '\n')
```

受領情報の ID でコピージョブを照会します。成功時の出力は `{"text":"example report"}` です。このプールは準備済み 1 件を目標とし、稼働中のジョブは最大 2 件、合計は最大 3 件です。適合する事前起動コンテナーがなければ、使用可能な枠の範囲で新規起動して同じ結果を得られます。`minReady` は準備済みコンテナーの目標数だけを決めます。 このバージョンで受け付けたジョブは、目標数を変えた後も同じ冪等キーで取得できます。設定を変えるときは、まず登録時に返る `pool.data()` で登録を解除し、新しい設定で登録し直します。解除すると、まだ引き渡していない事前起動コンテナーは回収され、ハンドラーに渡したジョブはそのまま続行します。この種別の受け付けを止めるときも同じ関数を呼びます。

<a id="reconciliation"></a>

### 元の実行ノードで結果不明のジョブを照合する

ジョブが `unknown` の場合は、業務システムがすでにレポートを保存または公開したかを確認し、再実行の要否を判断します。次に元ノードのプロセスと一時領域が片付いたかを確認し、Runner の実行枠を解放できるかを判断します。`reconcileUnknown` は後者のための API です。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.reconcileUnknown(scope, id, review)` | 元の実行ノードでリソースの後処理を確認し記録 | 元のスコープと実行 ID。`review: RunnerReconciliation` に認可済み担当者と記録理由を指定。実行ノードでのみ利用でき、`executor: false` のノードは `NOT_INITIALIZED` を返す | `Promise<HaiResult<RunnerExecution>>`。成功時は状態 `unknown` を保ち、`reconciledAt` を記録して予約を解放。証拠不足、後処理中、元のノードでない場合は失敗 | `await runner.reconcileUnknown(scope, id, { operatorId: 'ops-1', reason: 'INC-47 container removed' })` |

##### 照合項目と確認事項

| 項目 | 用途 |
| --- | --- |
| `operatorId` | 必須。認可済みの運用入口で取得した 1～100 文字の識別子 |
| `reason` | 必須。前後の空白を除いて空でなく、最大 300 文字。チケットと確認内容を記録。改行や NUL 文字は不可 |
| `hostResourcesStopped` | 任意の `true`。ホストハンドラーのリソースが停止したこと、または完全な ID を取得できなかったコンテナーの作成要求が元のエンジンで完了したことを確認 |

- 完全なコンテナー ID がある場合は、元のノードでコンテナーの停止と削除を確認します。Runner は元のエンジンとコンテナーの識別情報を照合し、一時ファイルを確認して削除します。
- 完全な ID がない場合、Runner は記録済みの作成試行と検証可能な一時ファイルの受領情報を確認します。それでも ID が見つからない場合は、元のエンジンで作成要求が完了したことを確認してから `hostResourcesStopped: true` を渡します。Runner は作成試行と一時ファイルの識別情報も確認します。
- ホストで実行したジョブは、アプリケーションリソースの停止を確認します。Runner は元の Linux プロセスの識別情報と終了を確認します。制御ジョブでは、親が確定済みまたは照合済みであることも必要です。証拠が不足している間は予約を保持します。

#### 利用例：元のコンテナーが削除されたことを記録する

1. 初回投入時のスコープと受領 ID で `runner.get(scope, id)` を呼びます。`unknown` を確認し、`owner.nodeId` から元の実行ノードを特定します。
2. 認可済みの運用インターフェースで `container_json.id` の完全な ID を取得し、元ノードでコンテナーが停止・削除されたことを確認します。[実行レコード](../data/runner.ja.md#table-hai-runner-executions)
3. 元ノードの Runner で次の関数を呼びます。手順 1 のスコープと ID、認証された担当者 ID、実際のチケットと証拠を指定します。完全な ID が得られない場合は上の確認手順に従います。

```ts
import { runner, type RunnerScope } from '@h-ai/runner'

async function recordContainerCleanup(scope: RunnerScope, id: string, operatorId: string) {
  // INC-47 で確認したコンテナーの削除を記録します。成功時は unknown の受領情報と reconciledAt が返ります。
  const verified = await runner.reconcileUnknown(scope, id, {
    operatorId,
    reason: 'INC-47 container removed',
  })
  if (!verified.success)
    return verified
  return { status: verified.data.status, reconciledAt: verified.data.reconciledAt }
}
```

成功時の受領情報には `status: 'unknown'` と `reconciledAt` が入り、ジョブが予約していた容量を再利用できます。失敗時は予約を保持します。エラーに沿って元のノードと後処理の証拠を再確認してください。レポートの再実行を決める前に、業務システムで元の結果を保存または公開したかを確認し、業務上の冪等ルールに従います。

<a id="drain"></a>

### 実行プロセスをドレインして余力を確認する · `runner.nodes()`

Runner の初期化が必要です。ドレインを開始できるのは実行ノードだけです。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `runner.drain()` | 新しい親ジョブの取得を止め、取得中の処理を待つ | なし | `Promise<HaiResult<void>>` 投入専用ノードでは失敗 | `await runner.drain()` |
| `runner.isDraining` | 自プロセスのドレイン状態 | 読み取り専用 | `boolean` | `runner.isDraining` |
| `runner.nodes()` | 有効な心拍を世代別に取得 | 引数なし、共通の実行 DB | `Promise<HaiResult<RunnerNode[]>>` | `await runner.nodes()` |
| `runner.stats()` | 共通 DB の滞留と自プロセスの削除統計 | 引数なし、低頻度で取得 | `Promise<HaiResult<RunnerStats>>` | `await runner.stats()` |

#### 利用例：終了できるかを確認する

終了するプロセスで、事前に特定した[心拍](../data/runner.ja.md#table-hai-runner-nodes)のノード名と世代を渡します。

```ts
import { core } from '@h-ai/core'
import { runner } from '@h-ai/runner'

export async function checkWorkerDrain(nodeId: string, generation: string) {
  const drained = await runner.drain()
  if (!drained.success)
    return drained

  const nodes = await runner.nodes()
  if (!nodes.success)
    return nodes

  const target = nodes.data.find(node => node.nodeId === nodeId && node.generation === generation)
  if (!target)
    return core.ok('unknown' as const)

  return core.ok(target.draining && target.active === 0 ? 'ready' : 'waiting')
}
```

まず `success` を確認し、失敗時は終了を保留します。3 種類の文字列はこの例独自の判定です。[ローリング更新](../operations/nodes.ja.md)を参照してください。

### 監視と負荷試験

管理サービスから低頻度で `runner.stats()` を呼びます。全表を走査し、実行・イベント・追加キーの件数、イベントのバイト数、未確認件数、最古の待機・削除期限をミリ秒で返します。cleanup は自ノードの削除数、失敗数、処理時間、処理中の毎秒削除数です。PostgreSQL ではテーブルと索引のサイズ、推定不要行数も確認できます。一度に最大 128 実行と関連データを削除し、書き込み集中時は延期されます。

```bash
pnpm --filter @h-ai/runner build
for n in 1 10 50 100; do node packages/runner/tests/fixtures/runner-load.mjs "$n" 160; done
```

i7-12700K、20 論理コア、32 GB、Node 26.13.1、Docker PostgreSQL 16.15。各プロセスは接続 2、20 ms 間隔、4 枠。8 主体、6 並列投入、35 または 370 ms の 160 件、削除対象 130 件、期限切れ 2 件。全体グループと主体の上限は単独で 4/1、複数で 12/2。9 件ごとに再試行し 13 件ごとに取消。重複起動、観測時の上限、冪等性、連番、削除、150 秒以内の完了を検証します。

遅延は p50 / p95 / p99。gate は SQL 往復、pool は接続を含みます。skipped は競合回数、locks と queue は観測最大値、prune は削除所要時間、CPU は合計、PG はブロック読み込みとヒットです。ローカルで各 1 回測定しました。主体をまたぐ制限のため協調行を維持し、空振り時だけ種別ごとに最大 500 ms 待機します。確定処理は短い間隔から再試行します。初期値 50 ms、10 プロセス以内から始め、実環境で測定してください。50 で頭打ちになり 100 で低下しました。

| Workers | Run | jobs/s | finish ms | submit ms | gate ms | pool ms | skipped | locks | queue ms | prune ms | CPU ms | PG read / hit |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | baseline | 21.77 | 3768 / 6543 / 6914 | 8.3 / 34.61 / 46.52 | 0.17 / 14.24 / 34.15 | 0.01 / 0.56 / 1.72 | 61 | 5 | 6857 | 2063 | 722 | 180 / 1777107 |
| 1 | tuned | 24.69 | 3471 / 5602 / 5854 | 11.35 / 36.15 / 49.83 | 0.19 / 16.29 / 34.73 | 0.02 / 0.8 / 2.02 | 70 | 5 | 5955 | 4087 | 803 | 178 / 1763803 |
| 10 | baseline | 31.46 | 2991 / 4436 / 4648 | 11.18 / 29.94 / 37.48 | 0.17 / 15.1 / 25.79 | 0.02 / 0.1 / 0.42 | 1118 | 5 | 4560 | 495 | 3899 | 446 / 10418518 |
| 10 | tuned | 33.9 | 2386 / 3829 / 4164 | 12.19 / 28.93 / 54.43 | 0.23 / 16.42 / 26.6 | 0.04 / 0.25 / 1.7 | 449 | 6 | 4093 | 728 | 3674 | 438 / 4035449 |
| 50 | baseline | 7.38 | 12072 / 17315 / 17854 | 102.86 / 322.88 / 418.78 | 1.68 / 146.92 / 302.69 | 0.05 / 0.15 / 1.07 | 11461 | 6 | 17251 | 4446 | 86127 | 448 / 94514291 |
| 50 | tuned | 34.07 | 2656 / 3793 / 3918 | 15.88 / 52.9 / 71.16 | 0.25 / 25.68 / 45.88 | 0.06 / 0.16 / 0.48 | 1064 | 6 | 3790 | 814 | 18299 | 446 / 8257807 |
| 100 | baseline | 3.12 | 29567 / 40483 / 43491 | 251.41 / 1017.54 / 1370.03 | 2.73 / 325.17 / 866.48 | 0.05 / 0.14 / 1.15 | 27934 | 6 | 40195 | 3687 | 253645 | 463 / 304894103 |
| 100 | tuned | 12.82 | 7175 / 9861 / 10096 | 44.74 / 291.32 / 519.84 | 1.35 / 74.68 / 265.92 | 0.09 / 0.19 / 1.43 | 3426 | 6 | 9974 | 2441 | 110561 | 448 / 32408000 |

### ローリング更新

[ドレイン、終了、照合](../operations/nodes.ja.md)

## エラー処理

`HaiResult.success` は API 呼び出しが成功したかを示します。`get()` の成功時に `failed` のジョブが返る場合や、`cancel()` の成功時にまだ `cancelling` の場合があります。パッケージは `HaiRunnerError` でエラーコードを公開します。

| エラー | 発生条件と対処 |
| --- | --- |
| `NOT_INITIALIZED` | インスタンスの起動前か、終了処理中に利用できない操作 |
| `ALREADY_INITIALIZED` | インスタンスが起動済み、起動中、または終了処理中 |
| `INVALID` | 引数、ファイルパス、容量の組み合わせ、起動設定が無効。該当する項目を確認 |
| `NOT_FOUND` | 環境が未登録か、スコープから対象の実行を参照できない |
| `CONFLICT` | 冪等キーが別のリクエストで使用済み、重複登録、親ジョブを利用できない、または照合条件が変化 |
| `UNAVAILABLE` | 依存先、実行エンジン、永続ストレージが利用不可。原因を解消し、元の冪等キーから復元 |
| `CAPACITY` | キューが満杯か、要求したリソースが許容上限を超過 |
| `LEASE_LOST` | 実行リースが無効か、実行期限を超過。ジョブの状態を確認し、リース喪失時は外部への結果の公開を停止 |
| `EVENT_REPLAY_UNSUPPORTED` (`hai:runner:029`) | 表示用データはホストのカーソルで再開します。 |
| `EVENT_DELIVERY_FAILED` (`hai:runner:030`) | ホストの確認、内容の競合、連番の欠落を調べます。 |
| `EVENT_LIMIT` | イベント単体のサイズ、件数または累計ペイロードの上限に到達。必要に応じてイベント送信を停止するかハンドラーを終了 |
| `STORED_REQUEST_INVALID` | 保存したリクエストの破損またはスコープの不一致。単件またはページ全体の取得に失敗するため、削除を止めてデータを確認します |
| `CLEANUP_UNCONFIRMED` | 後処理の期限を超過したか、リソース停止を確認できない。ジョブの状態を確認し、必要なら元のノードで照合 |
