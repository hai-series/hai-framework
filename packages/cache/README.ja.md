# @h-ai/cache

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

統一されたキャッシュモジュールです。`cache` オブジェクトで KV / Hash / List / Set / ZSet / 分散ロックを操作し、メモリーと Redis のバックエンドに対応します。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/cache
```

[依存関係と導入順序](../../docs/usage/function/cache.ja.md#module-dependencies) · [表示名をメモリキャッシュに保存して読み出す](../../docs/usage/function/cache.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、バックエンドの種類と Redis の接続設定を `config/_cache.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `cache.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/cache.ja.md)を参照してください。

## 機能

Redis の診断には有効な Span の `traceId` があれば記録します。`requestId` は個別の要求を識別します。

Redis は切断後に待機時間を延ばしながら再接続します。オフライン要求は即座に失敗し、結果不明のコマンドは自動再送しません。

| 操作                 | 入口                      | 詳細                                                         |
| -------------------- | ------------------------- | ------------------------------------------------------------ |
| 値と有効秒数を設定   | `cache.kv.set`            | [使い方](../../docs/usage/function/cache.ja.md#values)       |
| キャッシュミスを判定 | `cache.kv.get`            | [使い方](../../docs/usage/function/cache.ja.md#values)       |
| 同時書き込みを調整   | `cache.lock.acquire`      | [使い方](../../docs/usage/function/cache.ja.md#locks)        |
| Redis から再開       | `cache.createRedisReplay` | [使い方](../../docs/usage/function/cache.ja.md#redis-replay) |

`keyPrefix` は Redis 接続に設定し、`ex` は書き込みごとに秒で指定します。条件を満たさない書き込みでは `success: true` でも `data: false` が返ります。

[全 API・引数・利用例](../../docs/usage/function/cache.ja.md#api-reference)

## データ構造

Redis とメモリの値型、キー、TTL、ロック所有者については[データ構造](../../docs/usage/data/cache.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/cache test
```

> Redis の統合テストには Docker API が必要です。Docker、または Docker 互換 API を有効にした Podman を使用できます。

公開契約と内部構造には型検査できる例を用意しています。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。

## ライセンス

Apache-2.0
