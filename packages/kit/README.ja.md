# @h-ai/kit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

SvelteKit の同一オリジン構成で `@h-ai/kit` がサーバーの要求とセッションを扱います。ブラウザーでは `@h-ai/kit/client`、ビルド時は `@h-ai/kit/adapter` を使います。独立 API には [Serv](../serv/README.ja.md) を使えます。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/crypto](../crypto/README.ja.md) · [@h-ai/iam](../iam/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/kit
```

既存の SvelteKit プロジェクトに追加します。

[依存関係と導入順序](../../docs/usage/function/kit.ja.md#module-dependencies) · [SvelteKit にフックを追加して準備状態を返す](../../docs/usage/function/kit.ja.md#quick-start)

依存先の起動・終了はアプリが管理します。空でないトークンでも無効な場合があるため `iam.auth.verifyToken` で検証します。

## 設定一覧

生成したプロジェクトの Node サーバーは、待ち受けアドレスとポートを `HOST` と `PORT` から読み込みます。`config/_kit.yml` の `http` と `transport` を `kit.createHandle({ http, transport })` に渡します。通信暗号化を有効にする場合は、初期化済みの Crypto、サーバーの鍵リング、共有登録ストアを渡します。信頼済みプロキシとアクセス規則は `http` 配下に、鍵交換パスは `transport.keyExchangePath` にオリジン直下からの絶対パスで指定します。

待ち受け、信頼するプロキシ、アクセス制御、通信暗号化の項目と配置例は[設定一覧](../../docs/usage/configuration/kit.ja.md)を参照してください。独立 HTTP サービスの設定は [Serv の設定一覧](../../docs/usage/configuration/serv.ja.md)を参照してください。

アクセス制御、信頼済みプロキシ、レート制限は `http` 配下で設定します。`http.rateLimit` を有効にするときは計数ストアを渡します。 [レート制限の利用例](../../docs/usage/function/kit.ja.md#rate-limit-example)

通信暗号化を有効にすると、Kit はマウント済みの契約 API を既定で暗号化します。カスタムプレフィックスを使用する場合はブラウザーのインストーラーに同じ完全なパスを渡します。 [サブディレクトリーのレポート例](../../docs/usage/function/kit.ja.md#kit-custom-contract-transport)

## 機能

`kit.createHandle` は `event.locals` に `requestId` と `traceId` を別々に設定します。`kit.client.create` は同一オリジンの要求に子 Span の `traceparent` を注入します。両方で `tracing` を設定できます。

`kit.crud.define` の項目に `filterable: true, filterMultiple: true` を指定すると複数選択になります。サーバーでは同名の値を `URLSearchParams.getAll()` で読み取ります。

`hint` で入力例を示し、`validation.message` で制約を説明します。項目間の条件は `validation.validate(value, values)` で編集値を確認し、エラー文または `undefined` を返します。 [入力規則と日時列](../../docs/usage/function/ui.ja.md#crud-field-rules)

リクエスト本文は非同期検証に対応します。検証失敗時は HTTP 400 応答の `error.cause` からフィールド名とメッセージを取得できます。

| 操作                       | 入口                        | 詳細                                                      |
| -------------------------- | --------------------------- | --------------------------------------------------------- |
| サーバーでセッションを解決 | `kit.createHandle`          | [使い方](../../docs/usage/function/kit.ja.md#hooks)       |
| ボタンの表示を判定         | `kit.guard.matchPermission` | [使い方](../../docs/usage/function/kit.ja.md#kit-guard)   |
| サーバーで権限を検証       | `kit.guard.require`         | [使い方](../../docs/usage/function/kit.ja.md#kit-guard)   |
| エンドポイントのエラー処理 | `kit.handler`               | [使い方](../../docs/usage/function/kit.ja.md#kit-handler) |

[全 API・引数・利用例](../../docs/usage/function/kit.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

リクエストコンテキスト、Cookie、アプリ側の永続化については[データ構造](../../docs/usage/data/kit.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/kit test
```

## ライセンス

Apache-2.0
