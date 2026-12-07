# @h-ai/tools-runner

[简体中文](./README.md) | [English](./README.en.md) | [日本語](./README.ja.md)

[フレームワークホーム](../../README.ja.md) · [Tools](../tools/README.ja.md) · [Runner](../runner/README.ja.md) · [AI エージェント](../ai/README.ja.md)

Tools Runner は「ツール」と「Runner」の間のアダプターです。下位では `@h-ai/tools` でツールを定義・検証・認可し、`@h-ai/runner` の永続キューと固定コンテナーで実行します。上位では ACP/Agent ワークベンチ、HTTP ルート、AI 組み込みオーケストレーションに、再開可能な呼び出し受領情報を提供します。ジョブ、イベント、結果は Runner の表を使い、成果物のバイトはホストのファイルインターフェースが保存します。

```text
ACP/Agent ワークベンチ、HTTP ルート、AI 組み込みオーケストレーション
        │  catalog / submit / inspect / cancel / invoke
Tools Runner（サービス、カタログ、2 段階認可、受領情報の投影）
        │  tools.define / registry、runner.submit / get / events
@h-ai/tools  +  @h-ai/runner（RelDB、コンテナー、実行枠）
```

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/runner @h-ai/tools @h-ai/tools-runner zod@^4
```

[依存関係と導入順序](../../docs/usage/function/tools-runner.ja.md#module-dependencies) · [ツールジョブを受け付け、受付情報で照会してキャンセルする](../../docs/usage/function/tools-runner.ja.md#quick-start)

## 設定一覧

設定は 2 層です。サービス ID、ツール集合、有効範囲、認可方針は `createService` の引数で指定し、コンテナー環境、ノード、実行枠、保持期間は注入した Runner が管理します。 [Tools Runner の設定](../../docs/usage/configuration/tools-runner.ja.md) · [Runner の設定](../../docs/usage/configuration/runner.ja.md)

## 機能

[API リファレンス](../../docs/usage/function/tools-runner.ja.md#api-reference)

- `toolsRunner.createService(options)` はツール集合を、投入・照会・再開・キャンセルできるサービスにします。カタログと認可は別で、投入と実行の両方で認可を確認します。 [ツールサービス](../../docs/usage/function/tools-runner.ja.md#services)
- `toolsRunner.createJobTools(options)` は文書、Office、OCR、ブラウザー、Web、プレビュー、動画のコンテナーツールを組み立てます。イメージは配備側が準備し、環境能力を一致させます。 [コンテナージョブツール](../../docs/usage/function/tools-runner.ja.md#job-tools)
- `toolsRunner.runDocumentJob(input)` は既存の Runner ハンドラー内で固定オフライン文書ジョブを実行し、コンテナーを終了してから本文または公開前の成果物を返します。 [コンテナージョブツール](../../docs/usage/function/tools-runner.ja.md#job-tools)
- ネストしたオーケストレーション: 外側ツールが複数のコンテナージョブを `invoke` できます。例えば `website_video` は `web_capture` と `video_render` を組み合わせます。 [動画オーケストレーション](../../docs/usage/function/tools-runner.ja.md#website-video)
- 実際の接続: agent アプリはサービスをワークベンチの HTTP と MCP の入口に投影し、ACP セッション内の agent は MCP broker 経由で同じツールを呼びます。 [ワークベンチ接続](../../docs/usage/function/tools-runner.ja.md#agent-workbench)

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
