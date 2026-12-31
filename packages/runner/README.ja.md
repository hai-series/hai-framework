# @h-ai/runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Runner は Node.js のサーバー側で管理対象の Agent Worker とツールジョブを実行します。API ノードは投入、照会、キャンセル要求を受け付けます。実行ノードはジョブを取得し、コンテナを所有します。ジョブ、リース、イベント、実行結果はリレーショナルデータベースで共有します。

[フレームワークのホーム](../../README.ja.md) · [リレーショナルデータベース](../reldb/README.ja.md) · [AI エージェント](../ai/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/runner @h-ai/reldb
```

[依存関係と導入順序](../../docs/usage/function/runner.ja.md#module-dependencies) · [月次レポートのジョブを登録して進捗と結果を読む](../../docs/usage/function/runner.ja.md#quick-start)

## 設定一覧

起動時に `runner.init(options)` で、そのノードがタスクを実行するか、どのコンテナ環境を使えるか、完了したタスクをいつまで保持するかを指定します。タスクの送信と照会だけを行うノードでは実行を無効にできます。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/runner.ja.md)を参照してください。

`eventStorage.mode` の既定値は `internal` です。外部配信時は API と Worker の双方に `eventSink` を注入します。 [配信と復旧](../../docs/usage/function/runner.ja.md#event-delivery)

`maxEventBytes` (512 KiB) 1 件の UTF-8 JSON バイト数。`EVENT_LIMIT` なら概要と参照先を送ります。

## 機能

実行結果、イベント、外部配信、心拍、統計の絶対時刻は `YYYY-MM-DDTHH:mm:ss.SSSZ` です。PostgreSQL と SQLite は UTC 文字列、MySQL の列はミリ秒です。互換性のない表があると初期化に失敗します。既存データの自動変換は行いません。

通常のルートタスクは主体別の 16 分割で受け付けます。上限付近、親子タスク、再利用、外部イベントは共有調整を続けます。全ノードで上限を統一し、更新前に旧ノードの書き込みを終えてください。

PostgreSQL では、同じ実行のバックグラウンドのリース更新、イベント書き込み、終了処理を順にコミットします。別の実行の終了処理や通常の親なしジョブの取得は並行して進みます。期限の確認時にロック中の行はスキップし、枠を保持したままロック解放後にデータベース時刻で再確認します。

| 操作                     | 入口                      | 詳細                                                            |
| ------------------------ | ------------------------- | --------------------------------------------------------------- |
| 月報を投入               | `runner.submit`           | [使い方](../../docs/usage/function/runner.ja.md#tasks)          |
| 切断後に再開             | `runner.eventsPage`       | [使い方](../../docs/usage/function/runner.ja.md#tasks)          |
| 手動保持した記録を削除   | `runner.purge`            | [使い方](../../docs/usage/function/runner.ja.md#stored-inputs)  |
| 世代ごとのドレインを確認 | `runner.nodes`            | [使い方](../../docs/usage/function/runner.ja.md#drain)          |
| 結果不明のジョブを照合   | `runner.reconcileUnknown` | [使い方](../../docs/usage/function/runner.ja.md#reconciliation) |

元の入力は信頼できるサーバーで `runner.getWithInput` を呼び出して取得します。更新前に確認します。 [ノードのドレイン](../../docs/usage/operations/nodes.ja.md) · [Podman](../../docs/usage/development/ai-acp.ja.md#nested-rootless-podman)

[全 API・引数・利用例](../../docs/usage/function/runner.ja.md#api-reference) · [タスク失敗時に確定済みの書き込みを確認する](../../docs/usage/data/runner.ja.md#event-write-failure)

## データ構造

永続タスク、実行リース、イベント、ワークスペース、コンテナ成果物については[データ構造](../../docs/usage/data/runner.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。PowerShell では `pnpm.cmd` を使います。SQLite でジョブの流れ、PostgreSQL と MySQL で共有所有権、Podman/Docker でコンテナの実制限、キャンセルと成果物を検証します。`HAI_TEST_CONTAINER_ENGINE` でコンテナエンジンを選択します。DB テストでは Docker 互換の Testcontainers 接続先も必要です。`HAI_TEST_RUNNER_ARTIFACT_IMAGE` に構築済みのテスト用イメージを指定すると、成果物とノード間事前起動のテストを有効化できます。

```sh
pnpm --filter @h-ai/runner typecheck
pnpm --filter @h-ai/runner lint
pnpm --filter @h-ai/runner build
pnpm --filter @h-ai/runner test
```

## ライセンス

Apache-2.0
