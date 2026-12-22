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

[API 一覧](../../docs/usage/function/cache.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

専用接続で[短期間の Redis Streams 再生](../../docs/usage/function/cache.ja.md#redis-replay)を行えます。

## データ構造

Redis とメモリの値型、キー、TTL、ロック所有者については[データ構造](../../docs/usage/data/cache.ja.md)を参照してください。

## 開発とテスト

組み込みの Rust/WASM がメモリストア、有効期限、ロックの期限、Redis スキャンのカーソル、再接続の間隔を制御します。Rust の `redis` 機能は単一サーバー、`topology` は Cluster と Sentinel に対応します。CAS、ロック、リプレイのスクリプトは共通です。アプリのインポート、設定、ビルド手順は変わりません。[Rust API とビルド](../../rust/README.ja.md)を参照してください。

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/cache test
```

> Redis の統合テストには Docker API が必要です。Docker、または Docker 互換 API を有効にした Podman を使用できます。

公開契約と内部構造には型検査できる例を用意しています。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。

## ライセンス

Apache-2.0
