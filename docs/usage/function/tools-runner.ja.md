# @h-ai/tools-runner API リファレンス

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.ja.md)

[最小例](#quick-start) · [API 一覧](#api-reference) · [設定](../configuration/tools-runner.ja.md) · [データ構造](../data/tools-runner.ja.md)

[ツールサービスを作成](#services)

Tools Runner は「ツール」と「Runner」の間のアダプターです。下位では `@h-ai/tools` でツールを定義・検証・認可し、`@h-ai/runner` の永続キューと固定コンテナーで実行します。上位では ACP/Agent ワークベンチ、HTTP ルート、AI 組み込みオーケストレーションに、再開可能な呼び出し受領情報を提供します。

このリポジトリでの実際の接続:

- **ACP/Agent ワークベンチ**: agent アプリは ID `agent` のサービスを作り、ツールカタログと投入を HTTP と MCP の入口に投影します。ACP セッション内の agent は MCP broker 経由でツールを呼び、broker が `service.invoke()` に変換します（[tool-host.ts](../../../apps/agent/src/lib/server/tool-host.ts)）。
- **AI 組み込みオーケストレーション**: 外側の `website_video` ツール自体が 1 つのツールジョブで、内部で `web_capture` と `video_render` のコンテナージョブを `invoke` します。
- **独自サービス**: アプリが `createService` を直接呼び、`sum` やレポート出力などの業務関数を永続ジョブにします（下のクイックスタート）。

現在のプロセスで即時に関数を実行するだけでよい場合は [`tools.createRegistry()`](tools.ja.md#registry) を使います。

<a id="module-dependencies"></a>

## 依存関係

| 依存 | 用途 | 必要な場面 | 初期化順序 |
| --- | --- | --- | --- |
| Node.js | ツールサービスとコンテナージョブファクトリを実行 | サーバープロセス | Node アプリでアダプターをインポート |
| `@h-ai/core`、`zod` | 統一結果、言語、入力検証 | アダプターと一緒にインストール | アプリが直接インポートする場合は明示的にインストール |
| `@h-ai/tools` | ツール定義、レジストリ、Schema 検証、実行、認可契約 | すべてのサービス | 先にツール集合を用意し、サービスを作成 |
| `@h-ai/reldb`、`@h-ai/runner` | 永続化、待機、取得、コンテナー、実行枠 | すべてのサービス | RelDB → Runner → サービスの順に初期化 |
| コンテナーエンジンと固定イメージ | 文書・Office・OCR・Web・動画ジョブを実行 | `createJobTools` を使う場合 | イメージを準備し、Runner に環境を登録してから紐づける |
| ホストのファイルインターフェース | 認可済み入力の読み取りと成果物の保存 | コンテナージョブを使う場合 | `files.read` / `files.publish` を実装して渡す |

`@h-ai/ai` の MCP broker はこのパッケージの依存ではありません。agent アプリが本パッケージの `ToolService` を MCP サービスとして公開し、broker はプロトコル変換だけを行います。

<a id="quick-start"></a>

## クイックスタート

<a id="service-example"></a>

Node プロジェクトに依存をインストールし、次を `sum-service.mts` として保存します。例はインメモリ SQLite と Runner を使い、コンテナーは不要です。信頼済みスコープは `demo/alice` 固定で、実際のサービスではセッションや認証情報から取得します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
node sum-service.mts
node sum-service.mts --receipts
```

`--allow-build=better-sqlite3` は、SQLite が必要とするネイティブバインディングのインストールを許可します。

<!-- example: tools-service -->

```ts
import type { HaiResult } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { tools } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'
import { z } from 'zod'
import process from 'node:process'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code} ${result.error.message}`)
  return result.data
}

const receiptsOnly = process.argv.includes('--receipts')
const context = { scope: { tenantId: 'demo', userId: 'alice' } }
const request = {
  name: 'sum',
  input: { a: 2, b: 3 },
  idempotencyKey: 'sum-2-plus-3',
}
const worker = runner.create()

// このプロセス用のデモデータベースを初期化します。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // 通常モードはジョブを取得できます。受領情報モードは受理だけを行います。
  value(await worker.init({ nodeId: 'sum-demo', executor: !receiptsOnly }))
  try {
    const sum = tools.define({
      name: 'sum',
      description: 'Add two numbers',
      parameters: z.object({ a: z.number(), b: z.number() }),
      handler: ({ a, b }) => a + b,
    })
    // 合計ハンドラーを登録し、固定のデモスコープだけに明示的に許可します。
    const service = value(toolsRunner.createService({
      id: 'sum-demo',
      runner: worker,
      createTools: () => ({ tools: [sum] }),
      enabled: { tools: ['sum'] },
      authorize: ({ context: { scope }, name }) =>
        scope.tenantId === 'demo' && scope.userId === 'alice' && name === 'sum',
    }))
    try {
      // demo/alice でカタログを取得します。sum の定義と空の groups が返ります。形式が不正なら失敗します。
      const catalog = value(await service.catalog(context))
      process.stdout.write(`catalog: ${catalog.tools.map(tool => tool.name).join(', ')}\n`)

      if (!receiptsOnly) {
        // demo/alice として sum(2, 3) を投入し終了状態まで待ちます。成功時は 5。拒否や失敗はエラーになります。
        const total = value(await service.invoke(request, context))
        process.stdout.write(`sum: ${total}\n`)
      }
      else {
        // 同じリクエストを投入します。受理されると queued と id/key/revision を含む受領情報が返ります。入力不正や拒否は失敗です。
        const submitted = value(await service.submit(request, context))
        // 同じスコープとキーで既存の ToolRun を取得します。この例ではまだ queued です。見つからなければ undefined です。
        // キー形式や保存の失敗はエラーになり、value() が例外を投げます。
        const recovered = value(await service.find(request.idempotencyKey, context))
        if (recovered?.receipt.id !== submitted.receipt.id)
          throw new Error('Expected the existing sum receipt')

        // 完全な受領情報で既定のカーソル 0 から読み、status: 'queued'、events: []、next: 0 を得ます。
        // 受領情報が不正、または現在のスコープとサービスで見つからない場合は失敗します。
        const current = value(await service.inspect(recovered.receipt, context))
        // 同じ受領情報でキャンセルします。未取得なら cancelled、実行中ならまず cancelling になる場合があります。
        // 受領情報の検証や Runner のキャンセルに失敗するとエラーになります。
        value(await service.cancel(recovered.receipt, context))
        // current.next（0）から続きを読み、終了状態 cancelled、events: []、next: 0 を得ます。失敗時はエラーです。
        const final = value(await service.inspect(recovered.receipt, context, { after: current.next }))
        process.stdout.write(`status: ${current.status} -> ${final.status}\n`)
        process.stdout.write(`next: ${final.next}\n`)
      }
    }
    finally {
      service.close()
    }
  }
  finally {
    value(await worker.close())
  }
}
finally {
  value(await reldb.close())
}
```

1 つ目のコマンドは `catalog: sum` と `sum: 5` を表示します。`enabled` が sum をカタログに入れ、`authorize` が投入と実行の両方でそのスコープだけを許可します。スコープを `bob` に変えるとカタログには sum が出ますが、`invoke()` は `FORBIDDEN` を返し、ハンドラーは実行されません。

2 つ目のコマンドは受理だけの役割にし、同じジョブを `queued` のままにします。キーでジョブを取得し、受領情報でキャンセルして `status: queued -> cancelled` と `next: 0` を表示します。再起動後も照会するには永続的な [Runner データベース](../configuration/runner.ja.md) を使い、同じ冪等キーを保存します。

<a id="api-reference"></a>

## API リファレンス

Tools Runner の入口は 2 つです。機能は次の 6 項目で引けます:

| # | 機能 | 入口 | 解決する課題 | 上位の利用例 |
| --- | --- | --- | --- | --- |
| 1 | ツールサービスの作成 | `toolsRunner.createService(options)` | ツール集合を、投入・照会・再開できる永続サービスにする | agent アプリ、業務サービス |
| 2 | ツール選択と認可 | `catalog`、`createTools`、`enabled`、`authorize` | 見えるツールと実行できる人を決める。投入と実行で各 1 回確認 | ワークベンチのカタログ、モデルが呼べるツール一覧 |
| 3 | 投入と受領情報 | `submit`、`find`、`inspect`、`cancel`、`invoke` | 投入、切断後の再取得、イベントの続き読み、キャンセル、同期待機 | HTTP ルート、ACP のツール呼び出し |
| 4 | コンテナージョブツール | `toolsRunner.createJobTools(options)` | 固定イメージの文書/Web/動画機能を同じカタログに入れる | 文書抽出、Office 変換、Web プレビュー、動画描画 |
| 5 | ネストしたオーケストレーション | ハンドラー内での `invoke` | 外側ツールが複数のコンテナージョブを調整する | `website_video` |
| 6 | 配備と終了 | `service.close()`、Runner ノード設定 | ハンドラー解除、ローリング更新、保持期間 | 複数ノード配備 |
| 7 | ブラウザーセッション | [`toolsRunner.createBrowserSessionTools(options)`](#browser-session) | 隔離ウィンドウを再利用 | 入力、撮影、ダウンロード |

<a id="services"></a>

### 再開可能な業務ジョブ: `toolsRunner.createService`

**使う場面**: 副作用や長時間の処理（ファイル変換、外部呼び出し、AI 生成）があり、今は受領情報を返して後で結果を読む必要がある、またはクライアントが再接続する場合。**使わない場面**: 即時に関数を実行するだけなら `tools.createRegistry()` を使います。

1 回の呼び出しの層:

```text
ACP/Agent ワークベンチ、HTTP ルート
   │  catalog() で一覧、submit()/invoke() で投入
   ▼
tools-runner サービス         ← アプリが作るオブジェクト。一覧、選択、認可、受領情報
   │  tools.define/registry で検証、Runner に投入
   ▼
@h-ai/runner + RelDB        ← 待機、取得、コンテナー、実行枠、イベント、保持期間
   │  実行ノードがツールハンドラーを実行（コンテナーを使う場合あり）
   ▼
tools-runner ハンドラー       ← 一覧、認可、環境を再確認してイベントと結果を書く
```

サービス自身はジョブを保存しません。Runner が永続化し、サービスは Runner の状態を `ToolRun` に投影します。そのため API ノードと実行ノードを分けられ、再起動や別ノードでも受領情報で照会できます。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createService(options)` | Runner を借用するツールサービスを作成 | `options: ToolServiceOptions`。`id`、`runner`、`createTools`、`enabled`、`authorize` は必須 | `HaiResult<ToolService>`。設定やハンドラー登録の失敗はエラー | `toolsRunner.createService(options)` |
| `service.catalog(context)` | 現在のスコープで使えるツール一覧 | `context: ToolServiceContext`。アプリが信頼済み `scope`、任意の `sessionId`、`signal` を渡す | `Promise<HaiResult<ToolCatalog>>` | `await service.catalog(context)` |
| `service.submit(request, context)` | 永続ジョブを受理。同じキーの再投入は既存状態を返す | `request: ToolSubmitRequest`（名前、入力、任意の冪等キー）とアプリ提供の `context` | `Promise<HaiResult<ToolRun>>`。受理後は少なくとも `status: queued` | `await service.submit(request, context)` |
| `service.find(idempotencyKey, context)` | 業務冪等キーでジョブを取得 | `idempotencyKey: string`、同じスコープの `context` | `Promise<HaiResult<ToolRun \| undefined>>`。該当なしは成功で `data: undefined` | `await service.find(key, context)` |
| `service.inspect(receipt, context, options?)` | 状態、結果、イベントを読む | `receipt: ToolReceipt`、`options.after` は 0〜100000 のカーソル（既定 0） | `Promise<HaiResult<ToolRun>>`。1 ページ最大 100 イベント | `await service.inspect(receipt, context, { after: 0 })` |
| `service.cancel(receipt, context)` | キャンセルを要求 | 完全な受領情報と信頼済みコンテキスト | `Promise<HaiResult<ToolRun>>`。待機中は通常 `cancelled`、実行中はまず `cancelling` | `await service.cancel(receipt, context)` |
| `service.invoke(request, context)` | 投入して終了状態まで待つ | `submit` と同じリクエスト | `Promise<HaiResult<RunnerJson>>`。失敗はエラー。受理後のキャンセルは `ext.receipt` 付き | `await service.invoke(request, context)` |
| `service.close()` | 準備中の投入を中止し、このサービスのハンドラー登録を解除 | 引数なし | `void`。既存ジョブは Runner が管理 | `service.close()` |

受理後に `invoke` がキャンセルされた場合は `error.ext.receipt` を `inspect` に渡します。`idempotencyKey` を指定した場合、中断するのはその呼び出しの待機だけです。共有ジョブを止めるには `cancel` を呼びます。キーを省略すると待機中断時にジョブのキャンセルも要求します。

#### リクエスト、コンテキスト、受領情報

| オブジェクト | 項目 | 意味 |
| --- | --- | --- |
| `ToolServiceContext` | `scope`、`sessionId?`、`signal?` | `scope` は認証済み身元から取得。`sessionId` は業務セッション ID でジョブと一緒に保存されハンドラーへ渡る。`signal` は待機を諦める。呼び出し側の `execution` は無視する |
| `ToolSubmitRequest` | `name`、`input`、`idempotencyKey?` | 名前は有効なカタログ内、入力はツール Schema に一致する必要がある。キー省略時は UUID を生成。再取得するなら安定したキーを渡す |
| `ToolReceipt` | `id`, `key`, `revision` | `inspect`/`cancel` は完全な受領情報が必要。スコープ、サービス、実行 ID を照合する。`find` はキーだけ |
| `ToolRun` | `receipt`、`status`、`output?`、`failure?`、`events`、`next` | Runner 状態の投影。`next` は次のイベントカーソル。投入時はイベントなしで `0` |
| `inspect` の `options.after` | 0〜100000 の整数 | カーソルより後の 1 ページ（最大 100 件）を読み、新しい `next` を返す |

保持期限後に同じキーで別の実行が始まる場合があります。`revision` を含む受領情報を保存します。古い受領情報や項目が不足した情報では照会・取消ができません。`find` で現在の実行を確認してください。外部投影のみの場合、照会と取消では実際の状態と `eventsAvailable: false`、空のイベント配列が返ります。

#### サービスファクトリの項目

| 項目 | 必須・既定値 | 作用 |
| --- | --- | --- |
| `id` | 必須、1〜60 文字の英数字・アンダースコア・ピリオド・ハイフン | Runner の種別 `hai.tools.<id>.v1` になる。同じサービスは全ノードで同じ ID |
| `runner` | 必須 | 初期化済み Runner。サービスのライフサイクルは管理しない |
| `createTools` | 必須 | 信頼済みコンテキストから `RunnerToolSet`（`tools`、任意の `groups`、`environments`）を返す。投入と実行で呼ばれ、実行ノードは実際の Runner コンテキストで再構築する |
| `enabled` | 必須 | `ToolSelection` またはそれを返す関数。`groups` と `tools` を和集合にして `exclude` を除く。`{}` は全停止。カタログと投入範囲だけを決め、認可の代わりにはならない |
| `authorize` | 必須 | `{ context, name, input, phase }` を受け取る。`phase` は `submit` か `execute` で、両方が真のときだけ実行。実行段階の signal にはツール期限が入る |
| `runTimeoutMs` | `300000` ミリ秒、1〜86400000 | リクエスト準備と実行の期限。超過は `TIMEOUT` |
| `queueTimeoutMs` | `300000` ミリ秒、1〜86400000 | Runner の待機期限。超過は `queue-timeout` |

`RunnerToolSet.environments` はツール名を Runner の環境 ID に割り当てます。環境付きツールは `capacityClass: 'tool'` でコンテナーの `toolCapacity` を使用します。環境なしのツールは Node ホスト上で `capacityClass: 'host-tool'` と `hostToolMaxRunning` の実行枠を使うため、ACP ワーカーが通常の実行枠を使用中でも呼び出せます。実行ノードは有効範囲、環境能力、認可を再確認します。

`invoke()` は待機中に状態だけを読み取ります。同じ状態が続く間は確認間隔を 40～250 ミリ秒に延ばし、失敗の終端状態になってからツールエラーのイベントを読みます。進捗は `inspect()` で確認できます。

#### カタログ、認可、失敗

- **カタログは認可ではありません。** `catalog()` は `enabled` と現在のスコープで作った定義を返すだけで、実行可否は `authorize` が 2 段階で決めます。ユーザーごとに隠す場合は `createTools` か `enabled` で絞ります。
- **呼び出し失敗とジョブ失敗は別です。** `success: false` はこの API 呼び出しの失敗（入力、認可、競合、タイムアウト）。`success: true` でも `status: failed` のジョブを返すことがあります。理由は `failure`、ツールのコードと安全なメッセージは `tool-error` イベントで確認します。
- **冪等キーが復元の入口です。** 投入前に業務レコードと結び付け、応答が失われたら `find(key, context)` で取得します。新しいキーで再投入しないでください。
- **キャンセルは要求です。** 待機中は `cancelled`、実行中はまず `cancelling`。ハンドラーは `context.signal` に従って早く終了し、既に行われた業務書き込みは別途確認します。

| `status` | 呼び出し側の対応 |
| --- | --- |
| `queued`、`running`、`cancelling` | 受領情報を保存して照会を続ける。キャンセル中は後処理中の可能性 |
| `succeeded` | `output` を読む。戻り値がないツールは JSON `null` |
| `failed`、`cancelled`、`unknown` | `failure` とイベントを確認。`unknown` は結果不明なので、再試行前に業務効果を確認して[照合](../function/runner.ja.md#reconciliation)する |

<a id="agent-workbench"></a>

#### 利用例: ACP/Agent ワークベンチにツールを渡す

agent アプリは 1 つのサービスでワークベンチの全ツールを提供します（[実装](../../../apps/agent/src/lib/server/tool-host.ts)）:

- `createTools` は `tools.createArtifactTools`、`ai.tools.createBuiltinTools`、`toolsRunner.createJobTools`、MCP ツールをまとめ、それぞれのグループを保持します。
- `enabled` は `workbench.selection`（groups/tools の和集合から exclude を除く）を読み、`authorize` がログイン主体とツール名を確認します。
- `runTimeoutMs` は `1200000`。動画オーケストレーションは長時間になるためです。
- 外部には `catalog(scope)`、`submit(...)`、`inspect/find/cancel(receipt)` の 3 種類だけを出します。`toolHost` はジョブを保存せず、`ToolRun` をページ用の項目に投影します。

ACP セッション内の agent は MCP broker 経由でツールを呼び、broker が `service.invoke()` に変換します（[管理対象 ACP](../development/ai-acp.ja.md) · [MCP サービス](ai.ja.md#mcp)）。手動ワークベンチと同じ Runner ジョブ、実行枠、保持期間を共有します:

```ts
import type { ToolService } from '@h-ai/tools-runner'
import type { ToolSubmitRequest } from '@h-ai/tools/server'

// service は起動時に createService で作ったインスタンス、scope は認証済み身元から取得します。
async function submitFromWorkbench(service: ToolService, scope: { tenantId: string, userId: string }, taskId: string, name: string, input: unknown) {
  const request: ToolSubmitRequest = { name, input, idempotencyKey: taskId }
  const submitted = await service.submit(request, { scope })
  if (!submitted.success)
    return submitted
  // 画面はまず受領情報で照会し、切断後は受領情報か find(taskId) で続きを読みます。
  return service.inspect(submitted.data.receipt, { scope })
}
```

<a id="job-tools"></a>

### 文書と Web のコンテナーツール: `toolsRunner.createJobTools`

**使う場面**: 固定イメージでシステム依存（Python、LibreOffice、OCR、ブラウザー、HyperFrames）を提供したい、または信頼できないファイルを隔離環境に渡したい場合。**使わない場面**: Node の関数だけで足りる処理。`tools.define` を直接使います。

サービスの `createTools(context)` 内でジョブファクトリを呼びます。アプリはファイル ID を渡し、ホストがバイトを読み、Runner が登録済み環境を起動します。ハンドラーは固定コマンドを実行し、テキストか成果物を返します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createJobTools(options)` | 紐づけた Runner 環境用のコンテナージョブツールを作成 | `options: JobToolOptions`。`context`、`files`、`runner`、`environments` は必須。ネットワーク作業は `browserProxy` も必要 | `RunnerToolSet`。対応する環境キー（ネットワーク作業は代理）がないツールは生成されない | `toolsRunner.createJobTools({ context, files, runner, environments: { documents: 'docs-offline' } })` |
| `toolsRunner.runDocumentJob(input)` | 受理済みのオフライン Runner 実行で固定文書ジョブを実行 | `DocumentJobInput`。Runner の `context`、認可済みの `source: { name, base64 }` と `operation` が必要。OCR は `language` を指定可能。既定値は `eng` | `Promise<HaiResult<DocumentJobResult>>`。コンテナーを終了した後に `{ text }` または公開前の `{ artifact: { name, base64, mediaType } }` を返す | `await toolsRunner.runDocumentJob({ context, operation: 'documents.extract', source })` |

`runDocumentJob()` は `documents.extract`、`office.convert`、`office.recalculate`、`ocr.recognize` を実行します。Runner ハンドラー内でオフライン環境の能力とファイルへのアクセス権を確認し、ハンドラーの実行コンテキストと認可済みファイルを渡します。呼び出し元が結果を確認し、成果物を公開します。カタログからジョブを投入するときは `createJobTools()` を使用します。

##### 環境の紐づけ

| 環境キー | ツール | Runner の能力 | ネットワーク |
| --- | --- | --- | --- |
| `documents` | `documents_extract`、`documents_generate` | `documents.extract`、`documents.generate` | `offline` |
| `office` | `office_convert`、`office_recalculate` | `office.convert`、`office.recalculate` | `offline` |
| `ocr` | `ocr_recognize` | `ocr.recognize` | `offline` |
| `browser` | `browser_navigate` | `browser.navigate` | `internal`、制御された代理経由 |
| `web` | `web_capture` | `web.capture` | `internal`、制御された代理経由 |
| `preview` | `preview_build` | `preview.build` | `offline` |
| `video` | `video_render` | `video.render` | `offline` |

グループを有効にするときは `createJobTools` が返す `groups[].id` を指定します。`documents` グループには `documents`、`office`、`ocr` の環境キーに対応するツールが入り、`web` グループには `browser`、`web`、`preview` に対応するツールが入ります。動画のグループは `video` です。 ネットワーク作業にはデプロイ管理の HTTP IPv4 代理（`http://アドレス:ポート`）が必要で、ループバック、リンクローカル、マルチキャストは拒否されます。URL は最大 2048 Unicode 文字、HTTPS、ASCII DNS 名、既定ポートのみです。[Runner 環境設定](../configuration/runner.ja.md#コンテナーエンジンと実行環境) · [イメージ、代理、リソース、入力制限](../../../packages/tools/jobs/README.md#配置)

##### ファイルと成果物の契約

- `files.read({ scope, sessionId, signal }, { id })` がファイルバイトを返します。ホストは現在のスコープとセッションの所有を確認します。
- 1 ファイルの入力・成果物は 50 MiB まで。コンテナー入力の合計は `scratchMiB` でも制限されます。コンテナー内では通常ファイルだけを読み、シンボリックリンクを追いません。
- 成果物はホストのストレージに書き、ジョブ結果には参照（`id`、`title`、`kind`、`mediaType`、`version`）だけを保存します。バイトは Runner の結果に入りません。
- 成果物 ID は `execution.id` とファイル名から決まり、同じジョブの再試行でも同じ ID になります。公開はコンテナーの後処理確認後に行います。

<a id="managed-job-example"></a>

#### 利用例: ファイル ID を投入して抽出テキストを読む

Node 26 の例プロジェクトに依存を入れ、`managed-example.mts` として保存します。フレームワークリポジトリのルートで documents イメージを構築し、例プロジェクトで実行します。既にローカルイメージがあればその ID を使えます。[独立した作業イメージと準備](../../../packages/tools/jobs/README.md#quick-start)

```sh
# 例プロジェクトにインストール。SQLite ドライバーはネイティブバインディングのインストール許可が必要です。
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner
```

```sh
# フレームワークリポジトリのルート: ローカルの documents イメージを構築します。
podman build -f packages/tools/jobs/documents/Dockerfile \
  -t localhost/hai-tools-documents:local packages/tools/jobs
```

```sh
# 例プロジェクトに戻り、イメージ ID を取得して実行します。
image_id=$(podman image inspect localhost/hai-tools-documents:local --format '{{.Id}}')
node managed-example.mts "sha256:${image_id#sha256:}"
```

<!-- example: tools-managed-job -->

```ts
import type { HaiResult } from '@h-ai/core'
import type { RunnerScope } from '@h-ai/runner'
import type { ToolArtifactAccess } from '@h-ai/tools/server'
import process from 'node:process'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { runner } from '@h-ai/runner'
import { HaiToolsError } from '@h-ai/tools'
import { toolsRunner } from '@h-ai/tools-runner'

function value<T>(result: HaiResult<T>): T {
  if (!result.success)
    throw new Error(`${result.error.code}: ${result.error.message}`)
  return result.data
}

const image = process.argv[2]
if (!image)
  throw new Error('Pass the local documents image ID with its sha256: prefix.')

const jobRunner = runner.create()
const scope = { tenantId: 'demo', userId: 'alice' }
const file = {
  id: 'release-checklist',
  name: 'checklist.txt',
  mediaType: 'text/plain',
  data: new TextEncoder().encode('Release checklist'),
}
const canRead = (caller: RunnerScope) => caller.tenantId === scope.tenantId && caller.userId === scope.userId
const files: ToolArtifactAccess = {
  async read(context, { id }) {
    if (context.signal?.aborted)
      return core.err(HaiToolsError.CANCELLED, 'File read cancelled')
    return canRead(context.scope) && id === file.id
      ? core.ok(file)
      : core.err(HaiToolsError.FORBIDDEN, 'File access denied')
  },
  async publish() {
    return core.err(HaiToolsError.FORBIDDEN, 'This text-only example does not publish files')
  },
}

// インメモリ SQLite が今回のジョブを保存します。初期化失敗時は value() が例外を投げます。
value(await reldb.init({ type: 'sqlite', database: ':memory:' }))
try {
  // ジョブを実行できる Podman Runner を起動し、docs-offline 環境を登録します。失敗時は例を停止します。
  value(await jobRunner.init({
    engine: 'podman',
    nodeId: 'documents-demo',
    environments: [{
      id: 'docs-offline',
      image,
      capabilities: ['documents.extract'],
      networkPolicy: 'offline',
      resources: { cpu: 0.5, memoryMiB: 192, pids: 32, scratchMiB: 24 },
    }],
  }))

  // documents_extract だけを有効にします。成功でサービス、設定や登録の失敗は value() が例外にします。
  const service = value(toolsRunner.createService({
    id: 'checklist',
    runner: jobRunner,
    enabled: { tools: ['documents_extract'] },
    authorize: ({ context, name }) => name === 'documents_extract' && canRead(context.scope),
    // documents カテゴリを docs-offline に紐づけ、実行履歴を含まないツール集合を返します。
    createTools: context => toolsRunner.createJobTools({
      context,
      files,
      runner: jobRunner,
      environments: { documents: 'docs-offline' },
    }),
  }))
  try {
    // ファイル ID を投入して待機します。成功で { text: 'Release checklist' }、読み取り拒否やジョブ失敗は例外です。
    const result = value(await service.invoke({
      name: 'documents_extract',
      input: { fileId: file.id },
    }, { scope }))
    process.stdout.write(JSON.stringify(result) + '\n')
  }
  finally {
    // このサービスのハンドラーを解除します。戻り値は void です。
    service.close()
  }
}
finally {
  try {
    // Runner を閉じて資源の回収を待ちます。成功に業務データはなく、後処理失敗は例外です。
    value(await jobRunner.close())
  }
  finally {
    // Runner の終了が失敗してもデモデータベースを解放します。成功に業務データはありません。
    value(await reldb.close())
  }
}
```

結果は `{"text":"Release checklist"}` です。ジョブ入力は `fileId` だけで、実行時に `files.read()` がサンプルテキストを返し、Runner がそれをオフラインコンテナーへ渡します。`fileId` を `missing-file` に変えるとホストが拒否し、`invoke()` は `FORBIDDEN` を返します。[データと保持期間](../data/tools-runner.ja.md#size-and-retention) · [各ジョブの入力・出力・エラー](../../../packages/tools/jobs/README.md#job-operations)

<a id="从项目构建网页预览"></a>
<a id="web-preview"></a>

#### 利用例: プロジェクトから Web プレビューを作る

上のサービス構成を保ち、文書環境をプレビュー環境に替えて ZIP 参照を投入します:

| 準備するもの | この例での値 |
| --- | --- |
| Runner 環境 | `preview-local`、能力 `preview.build`、プレビューイメージ、`offline` |
| ファクトリの環境対応 | `environments: { preview: 'preview-local' }` |
| 有効化と認可 | `enabled: { tools: ['preview_build'] }`、信頼済みスコープを許可 |
| ファイル | ホストが `uploaded-project` を認可済み ZIP に向け、`files.publish()` が HTML を保存 |

<!-- example: tools-web-preview -->

```ts
// service、scope、value は前の例を引き継ぎます。
// 成功時 data.artifacts に kind が html の参照が入ります。資源拒否や構築失敗は value() が例外にします。
const preview = value(await service.invoke({
  name: 'preview_build',
  input: { fileId: 'uploaded-project' },
}, { scope }))
process.stdout.write(`${JSON.stringify(preview)}\n`)
```

ZIP のルートに `index.html` が必要です。返却された `artifacts[0].id` でホストから `text/html` を取得します。[ZIP を用意して HTML を生成する](../../../packages/tools/jobs/README.md#构建多文件网页预览)

<a id="从网址生成可编辑介绍视频"></a>
<a id="website-video"></a>

#### 利用例: ネストしたオーケストレーション — URL から編集可能な動画を作る

AI 層の `ai.tools.createBuiltinTools({ context, files, executeJob? })` は、ホストが `executeJob` を渡したときだけ `website_video` を登録します。agent アプリは `executeJob` を同じツールサービスの `web_capture` と `video_render` に限定するため、2 層のジョブになります:

```text
website_video（外側ツールジョブ、通常の実行枠、ホストの Node プロセス）
   ├─ web_capture  （内側コンテナージョブ、ツール枠、internal ネットワーク）
   └─ video_render（内側コンテナージョブ、ツール枠、offline）
```

外側ジョブが脚本、絵コンテ、TTS、プロジェクト組み立てを担当し、内側ジョブは取得と描画だけを行います。長い処理は通常ジョブ 1 つを占有し、2 つのコンテナージョブは `toolMaxRunning`/`toolCapacity` で制限されるため、セッションや通常ジョブを押し出しません。

入力は HTTPS の `url` と、任意の `goal`、6〜30 秒の `durationSeconds`（既定 15）、キャンバス `width/height`（既定 1280×720、偶数、16:9/9:16/1:1、最大 1920×1080 総画素）、`language`（既定 zh-CN）、`voice/model/brandColor` です。再試行では `captureId` で取得を再利用し、絵コンテ Markdown を編集したら `storyboardId` と `audioIds` で未変更の音声を再利用できます。プロジェクト ZIP を `video_render` に直接渡して再描画もできます。

ホストは `web_capture` と `video_render` がグローバル選択で実際に有効であることを確認します（video グループだけ、website_video だけでは不十分）。実際の LLM、TTS、web/video 環境、`browserProxy` が必要で、長いフローではサービスの `runTimeoutMs` を `1200000` にします。

<a id="browser-session"></a>

### 同じウィンドウで連続操作する `toolsRunner.createBrowserSessionTools`

単発の撮影には従来の `browser_navigate` を使います。連続操作ではホストがセッションごとに一つのハンドルを作り、元のプロセスで保持します。

#### インターフェース一覧

| API | 用途 | 引数と既定値 | 戻り値・失敗 | 呼び出し例 |
| --- | --- | --- | --- | --- |
| `toolsRunner.createBrowserSessionTools(options)` | ポリシーを指定 | 下記の `BrowserSessionOptions` | `HaiResult<BrowserSessionTools>`。無効な設定は拒否 | `toolsRunner.createBrowserSessionTools(options)` |
| `session.createTools(context)` | ツール生成 | 実行時にタスクを含む `RunnerToolServiceContext` | `RunnerToolSet`。別主体や別セッションの一覧は空 | `session.createTools(context)` |
| `session.close()` | ウィンドウを解放 | なし | `Promise<HaiResult<void>>`。再度終了可能 | `await session.close()` |

ホストが認証済みの `scope`、`sessionId`、ノードと世代の `owner`、24 時間以内の Unix ミリ秒 `deadline`、任意の `signal`、HTTPS の `allowedOrigins` と最大 50 MiB の `maxFileBytes` を渡します。`open(url, signal)` は隔離した `BrowserSessionDriver` を作成します。ドライバーは `url()`、`perform(action, signal)`、`close()` を実装し、接続、リダイレクト、ポップアップとダウンロードを制限します。`authorize` で操作ごとに確認します。ファイルは `publish` に渡し、相対キーを `id` として返します。

最大 256 回まで順に実行します。要素一覧は `ref` と `role` のみ返します。入力と選択は参照だけを渡してホストが元のプロセスで解決します。値、一時 URL、ブラウザー状態を引数やイベントに含めないでください。画像は PNG です。ファイルの結果は `key`、`size`、`mediaType`、`sha256` のみです。

| ツール | 入力 |
| --- | --- |
| `browser_session_open`, `browser_session_navigate` | `{ url }` |
| `browser_inspect`, `browser_screenshot`, `browser_session_close` | `{}` |
| `browser_click`, `browser_wait`, `browser_download` | `{ ref }` |
| `browser_type`, `browser_select` | `{ ref, inputRef }` |

#### 利用例：認可されたツールサービスを設定する

```ts
import { toolsRunner, type BrowserSessionOptions, type ToolServiceOptions } from '@h-ai/tools-runner'

export async function bindSession(options: BrowserSessionOptions, host: Pick<ToolServiceOptions, 'runner' | 'id' | 'authorize'>) {
  const created = toolsRunner.createBrowserSessionTools(options)
  if (!created.success) return created
  const session = created.data
  const result = toolsRunner.createService({ ...host, createTools: session.createTools, enabled: { groups: ['browser_session'] } })
  if (!result.success) {
    const cleanup = await session.close()
    return cleanup.success ? result : cleanup
  }
  return { success: true, service: result.data, session }
}
```

操作ごとに別の冪等キーを使い、切断後は元のキーから `service.find` と `service.inspect` で確認します。不明な操作を自動再実行しません。期限切れ、キャンセルやドライバー障害でウィンドウは無効になります。終了時は `service.close()` 後に `await session.close()` の結果を確認します。再開前に新規ハンドルを認可します。

## エラー処理

`HaiResult.success` はこの呼び出しの成否で、ジョブの結果は `ToolRun.status` です。コードは公開の `HaiToolsError` にあります:

| エラー | よくある場面 | 対応 |
| --- | --- | --- |
| `VALIDATION_FAILED` | 名前がカタログにない、入力が Schema に合わない、受領情報が不正、`after` が範囲外 | リクエストを修正し、新しいキーで再投入しない |
| `FORBIDDEN` | 投入または実行段階の認可拒否、環境能力の不一致、ホストのファイル拒否 | スコープ、有効範囲、Runner 環境の `capabilities`、ファイル所有を確認 |
| `NOT_FOUND` | 受領情報がスコープ、サービス、実行 ID と一致しない | 同じスコープとサービスで `find` か `inspect` をやり直す |
| `TIMEOUT` | 準備、待機、実行の期限超過 | Runner の `failure` を確認し、必要なら `queueTimeoutMs`/`runTimeoutMs` を調整 |
| `CANCELLED` | 呼び出し側の信号かジョブのキャンセル | 受理済みなら `ext.receipt` で実際の状態を確認 |
| `EXECUTION_FAILED` | ツールハンドラーの例外、コンテナージョブの失敗、出力が JSON でない | `tool-error` イベントと Runner イベントを確認 |

`invoke()` は終了状態まで待って失敗を `HaiResult` に変換し、`submit/inspect` は `status: failed` のジョブを成功として返せます。同じサービスの各ノードは同じ ID、有効化方針、環境対応を使います。API ノードは `executor: false`、実行ノードは再起動後も安定した一意の `nodeId` が必要です。停止時はサービス、Runner、RelDB の順に閉じます。
