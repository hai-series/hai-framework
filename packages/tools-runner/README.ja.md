# @h-ai/tools-runner

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tools Runner は「ツール」と「Runner」の間のアダプターです。下位では `@h-ai/tools` でツールを定義・検証・認可し、`@h-ai/runner` の永続キューと固定コンテナーで実行します。上位では ACP/Agent ワークベンチ、HTTP ルート、AI 組み込みオーケストレーションに、再開可能な呼び出し受領情報を提供します。ジョブ、イベント、結果は Runner の表を使い、成果物のバイトはホストのファイルインターフェースが保存します。

[フレームワークのホーム](../../README.ja.md) · [Tools](../tools/README.ja.md) · [Runner](../runner/README.ja.md) · [AI エージェント](../ai/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[依存関係と導入順序](../../docs/usage/function/tools-runner.ja.md#module-dependencies) · [ツールジョブを受け付け、受付情報で照会してキャンセルする](../../docs/usage/function/tools-runner.ja.md#quick-start)

## 設定一覧

設定は 2 層です。サービス ID、ツール集合、有効範囲、認可方針は `createService` の引数で指定し、コンテナー環境、ノード、実行枠、保持期間は注入した Runner が管理します。 [Tools Runner の設定](../../docs/usage/configuration/tools-runner.ja.md) · [Runner の設定](../../docs/usage/configuration/runner.ja.md)

## 機能

[ブラウザーセッション](../../docs/usage/function/tools-runner.ja.md#browser-session)には `toolsRunner.createBrowserSessionTools` とホストが用意した隔離ブラウザーを使います。

冪等キーを指定した場合、待機を中断しても共有ジョブは継続します。受領情報を使って確認または停止します。

| 操作                   | 入口                        | 詳細                                                            |
| ---------------------- | --------------------------- | --------------------------------------------------------------- |
| ツールサービスを作成   | `toolsRunner.createService` | [使い方](../../docs/usage/function/tools-runner.ja.md#services) |
| 投入して受領記録を保存 | `service.submit`            | [使い方](../../docs/usage/function/tools-runner.ja.md#services) |
| 進捗を再取得           | `service.inspect`           | [使い方](../../docs/usage/function/tools-runner.ja.md#services) |
| 取消を要求             | `service.cancel`            | [使い方](../../docs/usage/function/tools-runner.ja.md#services) |

[全 API・引数・利用例](../../docs/usage/function/tools-runner.ja.md#api-reference)

## データ構造

新しいテーブルは作りません。ツールジョブは Runner の実行、イベント、冪等記録、調整行を再利用し、受領情報と `ToolRun` は実行時の投影、成果物のバイトはホストのストレージにあります。 [ツール受領情報とデータ境界](../../docs/usage/data/tools-runner.ja.md) · [Runner の永続化](../runner/README.ja.md)

## 開発とテスト

リポジトリのルートで実行します（PowerShell では `pnpm.cmd`）。単体テストはサービス、冪等性、コンテナージョブを対象にします。実際のコンテナージョブには Podman または Docker と構築済みイメージが必要です。

```sh
pnpm --filter @h-ai/tools-runner typecheck
pnpm --filter @h-ai/tools-runner lint
pnpm --filter @h-ai/tools-runner build
pnpm --filter @h-ai/tools-runner test
```

## ライセンス

Apache-2.0
