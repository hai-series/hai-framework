# @h-ai/reldb

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `reldb` オブジェクトで SQLite、PostgreSQL、MySQL を操作するリレーショナルデータベースモジュールです。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/reldb
```

[依存関係と導入順序](../../docs/usage/function/reldb.ja.md#module-dependencies) · [インメモリー SQLite でテーブルを作り、書き込みとページ検索を行う](../../docs/usage/function/reldb.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、データベースの種類、アドレス、接続オプションを `config/_db.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `reldb.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/reldb.ja.md)を参照してください。

PostgreSQL `schema` — 作成済みのスキーマ。省略時は接続の既定値を使用。

## 機能

`findAll({ orderBy, offset })` は指定した行数をスキップし、残りの行を返します。SQLite、PostgreSQL、MySQL では `limit` を省略できます。

[API 一覧](../../docs/usage/function/reldb.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

MySQL と PostgreSQL はトランザクション状態が不明な接続を破棄します。コミット結果が不明な場合は再試行の前に業務データを確認してください。

`reldb.tx.wrapResult` はコールバックの業務結果に応じて確定または取り消し、取り消しが成功すると元の業務エラーを返します。

## データ構造

モジュール独自のデータベーステーブルは作成しません。

接続プール、アプリテーブル、DDL の規約、トランザクション状態については[データ構造](../../docs/usage/data/reldb.ja.md)を参照してください。

## 開発とテスト

識別子、DDL、CRUD、ページング、トランザクション状態、SQLite WAL の待機、診断情報のマスキングを組み込みの Rust/WASM で処理します。Node は既存ドライバーを使用し、Rust は SQLite、PostgreSQL、MySQL に対応します。リポジトリの操作には `reldb.crud.table(config)?`、トランザクション内では `tx.crud()` を使います。アプリのインポート、設定、ビルド手順は変わりません。[Rust API とビルド](../../rust/README.ja.md)を参照してください。

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL のテストには Docker が必要です。

ソースの JSDoc は[共通規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)に従います。公開例は実際の公開入口、内部例は元のモジュールスコープで型検査します。ビルド後に `pnpm check:jsdoc --package reldb` を実行してください。例の型検査は実バックエンドの動作検証の代わりにはなりません。

## ライセンス

Apache-2.0
