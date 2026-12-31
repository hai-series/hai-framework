# @h-ai/api-contract

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai-framework の公開 HTTP API 契約パッケージ。oRPC contract + Zod を唯一の定義元として使用します。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/api-contract zod@^4
```

[依存関係と導入順序](../../docs/usage/function/api-contract.ja.md#module-dependencies) · [レポート状態を取得するパスと型を定義する](../../docs/usage/function/api-contract.ja.md#quick-start)

## 設定一覧

アプリは契約をコードで宣言します。HTTP プレフィックスと通信設定はホストが読み込みます。[設定一覧](../../docs/usage/configuration/api-contract.ja.md)を参照してください。

## 機能

Serv と Kit は `HttpContractContext` に `traceId` と `requestId` を設定します。公開エラーの `traceId` は省略できます。指定する場合は 32 桁の小文字の 16 進数で、全桁がゼロの値は使えません。`requestId` は HTTP リクエストごとに使います。

`PUT /auth/me` には変更した項目だけを送ります。`email` を省略すると現在のアドレスを維持し、空文字列を送ると解除します。 本人と管理者の更新では `metadata` をキーごとにマージします。`{ metadata: { theme: 'dark' } }` で他の設定を保持し、`{ metadata: { theme: null } }` でテーマを削除します。 プロフィール更新では `avatar` と `avatarUrl` を受け付けません。アバター専用のアップロード API を使ってください。

`FeedbackListInputSchema` は `search` と Unix ミリ秒の `startTime`、`endTime` を受け付けます。両方を指定するときは開始を終了より前にします。

| 操作                       | 入口                               | 詳細                                                                   |
| -------------------------- | ---------------------------------- | ---------------------------------------------------------------------- |
| リクエストと応答を定義     | `apiContract.route`                | [使い方](../../docs/usage/function/api-contract.ja.md#declare-routes)  |
| ルートを統合               | `apiContract.create`               | [使い方](../../docs/usage/function/api-contract.ja.md#compose-domains) |
| フィードバックの容量を計算 | `apiContract.feedbackRequestBytes` | [使い方](../../docs/usage/function/api-contract.ja.md#feedback-budget) |

[全 API・引数・利用例](../../docs/usage/function/api-contract.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

公開 HTTP ペイロードと永続化の責務については[データ構造](../../docs/usage/data/api-contract.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/api-contract test
pnpm --filter @h-ai/api-contract typecheck
```

Schema、推論型と組合せツールには型検査できる例があります。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。Schema のローカル例は provider の実行証明ではありません。

## ライセンス

Apache-2.0
