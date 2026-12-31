# @h-ai/tools-runner データ構造

[简体中文](tools-runner.md) · [English](tools-runner.en.md) · [日本語](tools-runner.ja.md) · [README](../../../packages/tools-runner/README.ja.md)

[最小例](../function/tools-runner.ja.md#quick-start) · [API 一覧](../function/tools-runner.ja.md#api-reference) · [設定](../configuration/tools-runner.ja.md)

Tools Runner は独自のテーブルもキャッシュキーも作りません。各ツール呼び出しを **Runner ジョブ**に変換するため、データはすべて Runner の 4 テーブルに入ります。独自に持つのは次の 2 つの実行時オブジェクトだけです:

- `ToolReceipt` (`{ id, key, revision }`) 同じキーで再作成すると変わる実行識別子。内部トークンはサーバーでのみ扱います。
- `ToolRun`: Runner の実行記録とイベントから投影した受領情報オブジェクトで、保存しません。

成果物のバイトはホストのファイルインターフェースが保存し、Runner は参照だけを持ちます。項目と制限は [Runner データ構造](runner.ja.md) と[成果物の契約](tools.ja.md#artifact-access)を参照してください。

## 使用する Runner テーブル

| テーブル | Tools Runner での使われ方 |
| --- | --- |
| [`hai_runner_executions`](runner.ja.md#table-hai-runner-executions) | ツール呼び出しごとに 1 行。`kind` は `hai.tools.<サービスID>.v1`、`request_json` 内の `input` にツール名・入力・`sessionId`・任意の `environmentId` を保存。環境付きなら `capacity_class=tool` と `environment_key`、結果は `result_json`、失敗は `reason` |
| [`hai_runner_events`](runner.ja.md#table-hai-runner-events) | ツールの進捗と `tool-error` イベント。クライアントは `inspect` で連番の続きを読む |
| [`hai_runner_idempotency`](runner.ja.md#table-hai-runner-idempotency) | **使用しません**。サービスの冪等性は投入時の `idempotencyKey` から決まる実行 ID が担い、「新しいキーで既存実行を再利用」する別名は使いません |
| [`hai_runner_gate`](runner.ja.md#table-hai-runner-gate) | 投入・取得・キャンセル・確定が調整行を通りますが、Tools Runner が直接読み書きすることはありません |

サービスの `id` は種別 `hai.tools.<id>.v1` を作るだけで、テーブル構造は変わりません。サービスは同じテーブルを共有し、`kind`、`scope_key`、`environment_key` で区別されます。

<a id="runtime-tasks"></a>

## ジョブ、受領情報、状態

受理後、Runner は少なくとも `queued` 状態と完全な受領情報を返します。受領情報を保存して照会とキャンセルに使い、応答が失われたら冪等キーで `find` して取得します。

| オブジェクト | 項目 | 意味 |
| --- | --- | --- |
| `ToolReceipt` | `id` | Runner が生成する 64 桁の十六進数の実行 ID |
| `ToolReceipt` | `key` | 投入時の冪等キー。省略時はサービスが UUID を生成 |
| `ToolReceipt` | `revision` | 同じキーで再作成すると変わる実行識別子。内部トークンはサーバーでのみ扱います。 |
| `ToolRun` | `receipt` | 上記の完全な受領情報 |
| `ToolRun` | `status` | `queued`、`running`、`cancelling`、`succeeded`、`failed`、`cancelled`、`unknown` |
| `ToolRun` | `output?` | 成功時の JSON 結果。戻り値がないツールは `null` |
| `ToolRun` | `failure?` | Runner の理由。`handler-failed`、`queue-timeout`、`run-timeout`、`owner-lost` など |
| `ToolRun` | `events`、`next` | このページのイベントと次のカーソル。投入時は `[]` と `0` |

| `status` | 確認できること |
| --- | --- |
| `queued` | Runner が保存し、実行ノードの取得を待っている |
| `running` | 実行ノードが取得して実行中 |
| `cancelling` | 停止要求を記録済みで、実際の停止を待っている |
| `succeeded` | 成功。`output` を読む |
| `failed` | 失敗。`failure` とイベントを確認 |
| `cancelled` | 待機中のキャンセル、または実行中の停止。既に行われた業務書き込みは別途確認 |
| `unknown` | 結果を確認できない。再試行前に業務効果を確認し、[照合](../function/runner.ja.md#reconciliation)で資源を解放する |

受理後に `invoke` がキャンセルされた場合は `error.ext.receipt` を `inspect` に渡します。`idempotencyKey` を指定した場合、中断するのはその呼び出しの待機だけです。共有ジョブを止めるには `cancel` を呼びます。キーを省略すると待機中断時にジョブのキャンセルも要求します。

<a id="example-data"></a>

### 1 つのツールジョブの進捗と結果

アプリが `{ tenantId: 'demo', userId: 'alice' }` で `sum-demo` サービスの `sum` に `{ a: 2, b: 3 }`、冪等キー `sum-2-plus-3` を投入します。最初の投入は待機中の受領情報を返します:

```json
{
  "receipt": {
    "id": "263f23b73db46ef9b8f3c891120f39d541a55d2b9d8b99116ec66def48fff51d",
    "key": "sum-2-plus-3",
    "revision": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  },
  "status": "queued",
  "events": [],
  "next": 0
}
```

同じ受領情報で後から照会すると成功し、結果は数値 `5` です。合計関数はイベントを書かないため、カーソルは `0` のままです:

```json
{
  "receipt": {
    "id": "263f23b73db46ef9b8f3c891120f39d541a55d2b9d8b99116ec66def48fff51d",
    "key": "sum-2-plus-3",
    "revision": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  },
  "status": "succeeded",
  "output": 5,
  "events": [],
  "next": 0
}
```

コンテナージョブが成功すると、`output` には成果物の参照だけが入り、ファイルのバイトは入りません:

```json
{
  "artifacts": [
    {
      "id": "8d1c2f0a-6b7e-4f4a-93d1-2f5c1a9b7e42",
      "title": "result.docx",
      "kind": "file",
      "version": 1,
      "mediaType": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    }
  ]
}
```

この `id` でホストのファイルインターフェースからバイトを取得します。Runner の表には参照とジョブ状態だけが残ります。

<a id="tool-events"></a>

### イベントの続き読みと失敗の特定

ハンドラーは `context.emit` で進捗を書けます。失敗時にはサービスが `tool-error` イベントを書きます。次のジョブは受理後、実行段階で認可拒否されました:

```json
{
  "sequence": 1,
  "data": {
    "type": "tool-error",
    "error": {
      "code": "hai:tools:024",
      "message": "Tool execution is not authorized (traceId: 4bf92f3577b34da6a3ce929d0e0e4736)",
      "httpStatus": 403,
      "traceId": "4bf92f3577b34da6a3ce929d0e0e4736"
    }
  },
  "createdAt": 1767225600000
}
```

`inspect(receipt, context, { after: 0 })` で連番 `1` を読んだら、次は `next` の値 `1` を渡します。1 ページ最大 100 件で、イベントがなければ空のままカーソルを保持します。独自ツールは `{ "type": "progress", "percent": 50 }` のような業務イベントも書け、同じカーソルで続きを読めます。`createdAt` はデータベース書き込み時刻のミリ秒です。

失敗時はまず `status`/`failure`、次に `tool-error` の `code` と `httpStatus` を確認し、`traceId` をログと突き合わせます。認可拒否は投入と実行の両段階で起こり得て、どちらも `FORBIDDEN` を返します。

<a id="size-and-retention"></a>

## サイズと保持期間

| データ | 制限と扱い |
| --- | --- |
| 投入データ、単一イベント、最終出力 | それぞれ 512 KiB JSON。イベントは 1 ジョブ 16 MiB、件数は Runner の `maxEvents`（既定 10000） |
| コンテナー入力 | 1 ファイル 50 MiB。合計は 50 MiB と `scratchMiB` の小さい方。コンテナー内は通常ファイルのみ |
| コンテナー成果物 | 1 ファイル 50 MiB。バイトはホスト、ジョブは参照のみ。公開は後処理確認後 |
| サービスの期限 | `runTimeoutMs` 既定 300000 ミリ秒（1〜86400000）。`queueTimeoutMs` も同じ範囲 |
| ジョブ、イベント、冪等キー | Runner の `retentionMs` 既定 7 日。照合済み `unknown` は照合時刻から数える。削除後は `find` が成功しても `data: undefined` になり得る |

業務結果を保持期間より長く残す場合は、業務レコードと成果物 ID をアプリ側の表に保存します。Runner は実行と期限付きの受領情報だけを担当します。

## 実行時オブジェクト

- **サービスインスタンス**: `createService` が返すオブジェクトがハンドラー登録を持ちます。`close()` は登録を解除するだけで、既存ジョブは削除しません。
- **ツールカタログ**: `catalog`、`submit`、`execute` のたびに現在のスコープで `createTools` と `enabled` を呼び直し、ユーザー間でキャッシュしません。
- **認可コンテキスト**: ホストが認証済みリクエストから `scope` を取得します。サービスはリクエスト本文の身元項目を信頼しません。
- **実行ハンドル**: 実行ノードが実際の `RunnerContext` を `RunnerToolServiceContext.execution` に注入し、ツールはイベント書き込み、コンテナー起動、成果物読み取りに使います。投入側にはこの項目がありません。

これらはプロセス内だけに存在します。再起動後はホストがサービスを作り直し、ジョブ状態は Runner の表から取得します。
