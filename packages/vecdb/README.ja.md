# @h-ai/vecdb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `vecdb` オブジェクトで LanceDB、pgvector、Qdrant、Chroma を操作するベクトルデータベースモジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/vecdb
```

[依存関係と導入順序](../../docs/usage/function/vecdb.ja.md#module-dependencies) · [ローカルのベクトルデータベースに書き込んで検索する](../../docs/usage/function/vecdb.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、ベクトルデータベースの種類と接続設定を `config/_vecdb.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `vecdb.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/vecdb.ja.md)を参照してください。

## 機能

| 操作                         | 入口                      | 詳細                                                        |
| ---------------------------- | ------------------------- | ----------------------------------------------------------- |
| 次元と距離尺度を指定         | `vecdb.collection.create` | [使い方](../../docs/usage/function/vecdb.ja.md#collections) |
| メタデータ付きベクトルを保存 | `vecdb.vector.upsert`     | [使い方](../../docs/usage/function/vecdb.ja.md#vectors)     |
| 文書 ID を検索               | `vecdb.vector.search`     | [使い方](../../docs/usage/function/vecdb.ja.md#vectors)     |

[全 API・引数・利用例](../../docs/usage/function/vecdb.ja.md#api-reference)

## データ構造

コレクション、ベクトル、メタデータ、フィルター、プロバイダーの保存構造については[データ構造](../../docs/usage/data/vecdb.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/vecdb test
```

> pgvector / Qdrant のテストには Docker が必要です。

ソースの JSDoc は[共通規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)に従います。公開例は実際の公開入口、内部例は元のモジュールスコープで型検査します。ビルド後に `pnpm check:jsdoc --package vecdb` を実行してください。例の型検査は実バックエンドの動作検証の代わりにはなりません。

## ライセンス

Apache-2.0
