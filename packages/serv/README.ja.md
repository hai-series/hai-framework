# @h-ai/serv

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

hai-framework の API サービスランタイム。公開 HTTP App 抽象を通じて `@h-ai/api-contract` を複数プラットフォームから使える HTTP API として提供します。Hono は内部実装です。

`@h-ai/serv` から `serv` をインポートし、`serv.createApp()` で HTTP アプリを作成して `serv.listen()` で待ち受けを開始します。独自のラッパーの型を指定する場合は、同じ入口から `ServFunctions` をインポートできます。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/ai](../ai/README.ja.md) · [@h-ai/api-contract](../api-contract/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/crypto](../crypto/README.ja.md) · [@h-ai/iam](../iam/README.ja.md) · [@h-ai/storage](../storage/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/serv @h-ai/api-contract
```

[依存関係と導入順序](../../docs/usage/function/serv.ja.md#module-dependencies) · [独立した HTTP アプリを組み立ててヘルスチェックを確認する](../../docs/usage/function/serv.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、HTTP の設定、待ち受けアドレス、ポートを `config/_serv.yml` に記述します。起動時に HTTP の設定、契約、処理関数を `serv.createApp(options)` に渡し、返されたアプリケーションをアドレスとポートとともに `serv.listen()` に渡します。

アクセス規則と信頼済みプロキシは `http.access` と `http.trustedProxies` に設定します。通信暗号化が有効な場合、`transport.keyExchangePath` はオリジン直下からの絶対パスで、既定値は `/api/v1/_hai/key-exchange` です。

待ち受け、HTTP、CORS、通信暗号化の項目と配置例は[設定一覧](../../docs/usage/configuration/serv.ja.md)を参照してください。SvelteKit サイトの設定は [Kit の設定一覧](../../docs/usage/configuration/kit.ja.md)を参照してください。

アクセス制御、信頼済みプロキシ、レート制限は `http` 配下で設定します。`http.rateLimit` を有効にするときは計数ストアを渡します。 [レート制限の利用例](../../docs/usage/function/serv.ja.md#rate-limit-example)

## 機能

`serv.createApp({ tracing, … })` はリクエストごとにサーバー Span を作成します。`X-Request-Id` は個別の要求を示し、`X-Trace-Id` はログ、エラー、監査の `traceId` と一致します。

`serv.createApp` に `readiness(signal)` を渡せます。`/health` は生存確認、`/ready` は依存先とレート制限ストアの確認です。失敗時は 503 を返し、連続 2 回成功すると復帰します。

フィードバックの管理一覧と個人一覧で同じ条件を使えます。`FeedbackListInputSchema` は `search` と Unix ミリ秒の `startTime`、`endTime` を受け付けます。両方を指定するときは開始を終了より前にします。

| 操作               | 入口                         | 詳細                                                                 |
| ------------------ | ---------------------------- | -------------------------------------------------------------------- |
| HTTP アプリを構成  | `serv.createApp`             | [使い方](../../docs/usage/function/serv.ja.md#http-app)              |
| 契約を接続         | `serv.createContractHandler` | [使い方](../../docs/usage/function/serv.ja.md#serv-contract-handler) |
| ポートを開く       | `serv.listen`                | [使い方](../../docs/usage/function/serv.ja.md#listen-api)            |
| Fetch ホストに接続 | `serv.toFetch`               | [使い方](../../docs/usage/function/serv.ja.md#fetch-api)             |

[全 API・引数・利用例](../../docs/usage/function/serv.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

セッション Cookie、静的ファイル、リクエストのデータの保存先については[データ構造](../../docs/usage/data/serv.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/serv test
pnpm --filter @h-ai/serv typecheck
pnpm --filter @h-ai/serv lint
```

公開 API の JSDoc 例は `@h-ai/serv` からインポートします。内部 Hono・guard・router・transport は「模块内部上下文」と明記し、ルート API として扱いません。起動設定の例外、業務 HaiResult、HTTP middleware の status、listener の Promise<void> 終了を区別し、既定の AI completion は非ストリーミング JSON のままです。保守時は `node scripts/check-module-jsdoc.mjs --package serv` で実際の宣言と内部スコープに対して例をコンパイルします。実 HTTP、認可、共有リプレイ防止の検証を代替しません。

## ライセンス

Apache-2.0
