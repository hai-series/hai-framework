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

通信時刻エラーの `TransportTimeError.traceId` には、サーバーのトレース ID が入ります。全桁ゼロを除く 32 桁の小文字 16 進数です。

| 操作                   | 入口                            | 詳細                                                       |
| ---------------------- | ------------------------------- | ---------------------------------------------------------- |
| 実行環境を準備         | `crypto.init`                   | [使い方](../../docs/usage/function/crypto.ja.md#lifecycle) |
| パスワードを検証       | `crypto.password.verify`        | [使い方](../../docs/usage/function/crypto.ja.md#passwords) |
| クライアント通信を設定 | `crypto.transport.createClient` | [使い方](../../docs/usage/function/crypto.ja.md#transport) |

[全 API・引数・利用例](../../docs/usage/function/crypto.ja.md#api-reference)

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
