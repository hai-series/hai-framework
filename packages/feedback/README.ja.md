# @h-ai/feedback

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

利用者はフィードバックを提出し、同じ問題票で担当者とやり取りできます。最初の投稿に画面、直近のログ、操作リプレイ、録画を保存できます。返信と追加情報の依頼では本文、画像、ファイルを送れます。担当者は処理状態を変更できます。

[フレームワークのホーム](../../README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/feedback @h-ai/reldb
```

[依存関係と導入順序](../../docs/usage/function/feedback.ja.md#module-dependencies) · [インメモリー SQLite で送信し、権限による拒否を確認する](../../docs/usage/function/feedback.ja.md#quick-start)

## 設定一覧

RelDB に接続し、`config/_feedback.yml` のアプリ ID、送信と収集の上限、保存期間で Feedback を初期化します。 [設定](../../docs/usage/configuration/feedback.ja.md)

## 機能

サーバーログの抜粋には有効な Span の `traceId` と `spanId` が含まれます。今回のフィードバック要求は `requestId` で除外します。

`feedback.list` と `feedback.listMine` の `search` は最初の投稿の本文を検索します。投稿日時には Unix ミリ秒で `startTime` 以上、`endTime` 未満を指定します。閲覧できる範囲内でページと件数に同じ条件を適用します。

同じ要求の再試行には元の UUID を使い、編集後は新しく発行します。保存期間はデータベースに記録された最終更新時刻から数えます。

| 操作               | 入口                  | 詳細                                                       |
| ------------------ | --------------------- | ---------------------------------------------------------- |
| 投稿して ID を保存 | `feedback.submit`     | [使い方](../../docs/usage/function/feedback.ja.md#reports) |
| 説明と添付を追加   | `feedback.addMessage` | [使い方](../../docs/usage/function/feedback.ja.md#reports) |
| 対応状況を更新     | `feedback.setStatus`  | [使い方](../../docs/usage/function/feedback.ja.md#reports) |

[全 API・引数・利用例](../../docs/usage/function/feedback.ja.md#api-reference)

## データ構造

問題票、メッセージ、添付はリレーショナル DB に保存します。本文、ファイル、状態変更を 1 トランザクションで保存します。 [データ構造](../../docs/usage/data/feedback.ja.md)

## 開発とテスト

リポジトリのルートで次を実行します。

```bash
pnpm --filter @h-ai/feedback typecheck
pnpm --filter @h-ai/feedback lint
pnpm --filter @h-ai/feedback build
pnpm --filter @h-ai/feedback test
```

## ライセンス

Apache-2.0
