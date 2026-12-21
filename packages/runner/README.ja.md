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

`maxEventBytes` (512 KiB) 1 件の UTF-8 JSON バイト数。`EVENT_LIMIT` なら概要と参照先を送ります。

## 機能

信頼できるサーバーで `runner.getWithInput` を使うと入力と受付情報を取得でき、`runner.listInputs` で全状態の入力を列挙できます。既定では保持期限後に削除します。`retentionMode: 'manual'` を指定した場合は実行トークンを保存し、アプリ側で `runner.purge` を呼びます。[入力の取得と手動削除](../../docs/usage/function/runner.ja.md#stored-inputs)

この版では新しい実行用データベースを使用してください。初期化処理は既存テーブルに `execution_token` と `manual_retention` を追加しません。同じデータベースを使う API ノードと実行ノードのスキーマを揃え、旧版のノードと混在させないでください。

`runner.eventsPage()` で実行識別子を保存し、`cursorExpired` なら再取得します。停止前に `runner.drain()` を呼び、`runner.nodes()` で該当世代の実行数が 0 になるまで待ちます。`runner.stats()` で待機と削除の状況を確認できます。

[API 一覧](../../docs/usage/function/runner.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

- 投入・照会・続き読み取り・キャンセル: ジョブは共有データベースに保存されます。接続が切れても実行 ID か冪等キーで続きから読めます。
- 役割の分離: API ノードは投入だけを行い、実行ノードが取得して結果を書き戻します。再起動後は `nodeId` で未確定のジョブを照合します。
- 分離実行: 固定イメージとリソース上限でコマンドを実行し、`/output` の成果物やワークスペースのスナップショットを取得します。
- ツールジョブとウォームプール: 頻繁に使うツール用に同時実行数とリソースを別枠で確保し、コンテナーを事前に起動します。結果不明のジョブは元のノードで照合して容量を解放します。
- 認可された Codex の単一ターンタスクに、専用の Rootless Podman テストエンジンと容量制限付きファイルシステムを割り当てます。 [設定と受け入れ確認](../../docs/usage/development/ai-acp.md#nested-rootless-podman)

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
