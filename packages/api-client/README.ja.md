# @h-ai/api-client

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

ブラウザー、Node.js、モバイルアプリ向けの型付き HTTP クライアントです。共通の oRPC/OpenAPI 契約に従って API を呼び出し、資格情報の保存、自動更新、アプリケーション層の暗号化、リクエストの監視を行えます。実行環境の Fetch を使うか、互換の実装を渡します。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/api-contract](../api-contract/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/crypto](../crypto/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/api-client
```

アプリから契約ユーティリティーを読み込む場合は `@h-ai/api-contract` も直接追加します。

[依存関係と導入順序](../../docs/usage/function/api-client.ja.md#module-dependencies) · [ブラウザーでログインし、プロフィールを取得してログアウトする](../../docs/usage/function/api-client.ja.md#quick-start)

## 設定一覧

アプリが実行時設定を読み取り、API アドレスと必要なオプションを `apiClient.init(config)` または独立したインスタンスの `client.init(config)` に渡します。[設定の読み込み](../../docs/usage/configuration/api-client.ja.md)と[呼び出しオプション](../../docs/usage/function/api-client.ja.md#call-options)を参照してください。

## 機能

送信時に子 Span の `traceparent` を設定します。`tracing.propagateHeaders` で関連ヘッダーを限定します。`ApiRequestRecord` は `requestId` と `traceId` を分けて記録します。 トークン更新、再試行、SSE の再接続ごとに新しいリクエスト ID と Span を作成します。再試行後の記録の `requestId` は最後のリクエストを指します。

呼び出し側の中断は `CANCELLED`、期限超過は `TIMEOUT` です。監視側は `errorCode` で判別できます。

| 操作                                   | 入口                          | 詳細                                                                  |
| -------------------------------------- | ----------------------------- | --------------------------------------------------------------------- |
| 共通契約を指定                         | `apiClient.create`            | [使い方](../../docs/usage/function/api-client.ja.md#client-lifecycle) |
| フォームからログインして資格情報を保存 | `apiClient.createAuthActions` | [使い方](../../docs/usage/function/api-client.ja.md#auth-actions)     |
| 直接ログインして資格情報を自分で保存   | `apiClient.iam.auth.login`    | [使い方](../../docs/usage/function/api-client.ja.md#password-sign-in) |

[全 API・引数・利用例](../../docs/usage/function/api-client.ja.md#api-reference)

## データ構造

トークンの保存先はアプリが選び、セッションと業務データはサーバーが保存します。応答と監視記録を保存するかどうかは呼び出し側が決めます。[データ構造](../../docs/usage/data/api-client.ja.md)を参照してください。

## 開発とテスト

ワークスペースの依存関係をインストールした後、リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/api-client typecheck
pnpm --filter @h-ai/api-client test
```

## ライセンス

Apache-2.0
