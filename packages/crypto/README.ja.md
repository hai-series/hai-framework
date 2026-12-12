# @h-ai/crypto

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

非対称暗号、ハッシュ、対称暗号、パスワードハッシュを提供する暗号モジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/cache](../cache/README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/crypto
```

[依存関係と導入順序](../../docs/usage/function/crypto.ja.md#module-dependencies) · [Crypto を初期化して暗号化と復号を確認する](../../docs/usage/function/crypto.ja.md#quick-start)

## 設定一覧

独立した実行時設定ファイルはありません。[ファイルの所有者](../../docs/usage/configuration/crypto.ja.md)と[引数・応答のリファレンス](../../docs/usage/function/crypto.ja.md#call-options)。

## 機能

Node.js のリクエスト処理では `crypto.password.hashAsync()` と `verifyAsync()` を使用すると、バックグラウンドスレッドで従来の SM3 パスワードレコードを計算できます。キューが満杯の場合は `PASSWORD_BUSY` を返します。

アルゴリズムは `crypto.asymmetric/hash/symmetric/password`、通信ファクトリー、キャッシュ登録、鍵リング解析、HTTP 補助機能は `crypto.transport` から呼び出します。公開鍵検証は初期化不要で未知の入力を受け付けます。型とエラークラスは名前付きでインポートします。

時刻のずれでリクエストが拒否されると、Kit と Serv はリクエストの有効な追跡番号を暗号化した応答に含めます。クライアントは `TransportTimeError.traceId` から読み取り、Kit の認証処理と API Client は `error.traceId` に保持します。通知にはサーバー時刻と時刻調整の案内が表示され、詳細アイコンから番号を確認、コピーできます。

[通信プロトコル](../../docs/usage/function/crypto.ja.md#transport-protocol)と[入力の互換性](../../docs/usage/function/crypto.ja.md#primitive-validation)も参照してください。

[API 一覧](../../docs/usage/function/crypto.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

## データ構造

伝送状態は `@h-ai/cache` に統一し、有効期限付き公開鍵、原子的なリプレイ防止、共有分単位クォータを保存します。本番は Redis を使用し、Crypto はデータベース表を作成しません。

[伝送状態](../../docs/usage/data/crypto.ja.md#transport-state)

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/crypto test
```

## ライセンス

Apache-2.0
