# @h-ai/reach

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

メール・SMS・API 通知など複数の Provider を同時登録できる通知モジュールです。テンプレートと Provider の対応で用途に応じて配信します。通知抑制（DND）と設定ファイルによるテンプレート定義を備えます。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/cache](../cache/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/reach
```

[依存関係と導入順序](../../docs/usage/function/reach.ja.md#module-dependencies) · [console チャネルで通知を試して受付番号を確認する](../../docs/usage/function/reach.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、配信チャネル、テンプレート、通知を止める時間帯、再試行ルールを `config/_reach.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `reach.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/reach.ja.md)を参照してください。

## 機能

`queue.concurrency` はノード単位の遅延配信並列数です。共有ロックは期限切れの処理に使い、配信は行単位で取得します。全レプリカの合計を考慮し、結果が不明な配信は再送前に確認します。

配信先の終了に失敗すると `reach.close()` が拒否されます。再度呼び出すと未解放の配信先だけを再試行します。

| 操作               | 入口                         | 詳細                                                     |
| ------------------ | ---------------------------- | -------------------------------------------------------- |
| 通知を送信         | `reach.send`                 | [使い方](../../docs/usage/function/reach.ja.md#sending)  |
| 遅延と再試行を確認 | `reach.queue.get`            | [使い方](../../docs/usage/function/reach.ja.md#queue)    |
| 配信結果を照合     | `reach.queue.resolveUnknown` | [使い方](../../docs/usage/function/reach.ja.md#recovery) |

[全 API・引数・利用例](../../docs/usage/function/reach.ja.md#api-reference)

## データ構造

通知とテンプレートの本文、`vars_json`、`extra_json` には `LONGTEXT` を使います。[更新前に既存列の長さを確認してください](../../docs/usage/getting-started/build.ja.md#stored-text-and-time)。

通知ジョブ、結果、デッドレター、冪等性レコード、共有ロックについては[データ構造](../../docs/usage/data/reach.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/reach typecheck
pnpm --filter @h-ai/reach lint
pnpm --filter @h-ai/reach build
pnpm --filter @h-ai/reach test
```

`tests/reach-repository-send-log-databases.test.ts` は Testcontainers で隔離した PostgreSQL 16.15 / MySQL 8.4.11 を起動し、終了後に削除します。利用可能な Docker API が必要です。Podman では `DOCKER_HOST` を互換ソケットに向け、rootless 環境では Testcontainers の要件に従って `TESTCONTAINERS_RYUK_DISABLED=true` を設定してください。

## ライセンス

Apache-2.0
