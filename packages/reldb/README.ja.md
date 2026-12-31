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

クエリやトランザクションの失敗は現在の `traceId` を優先します。この値でマスク済みログとエラー応答を照合します。`requestId` は個別の HTTP 要求を識別します。

PostgreSQL は `pool` を省略しても接続取得とロック待ちを各 10 秒、文を 60 秒、待機数を 1,000 件に制限します。MySQL には検証済みの TLS を使います。

| 操作                               | 入口                    | 詳細                                                         |
| ---------------------------------- | ----------------------- | ------------------------------------------------------------ |
| 注文テーブルを作成                 | `reldb.ddl.createTable` | [使い方](../../docs/usage/function/reldb.ja.md#schema)       |
| ページ単位で取得                   | `reldb.sql.queryPage`   | [使い方](../../docs/usage/function/reldb.ja.md#sql)          |
| 結果に応じて確定またはロールバック | `reldb.tx.wrapResult`   | [使い方](../../docs/usage/function/reldb.ja.md#transactions) |
| JSON オブジェクトをマージ          | `reldb.json.merge`      | [使い方](../../docs/usage/function/reldb.ja.md#json-fields)  |

[全 API・引数・利用例](../../docs/usage/function/reldb.ja.md#api-reference)

## データ構造

短いキーは `TEXT`、本文は `LONGTEXT`、Unix 時刻のミリ秒は `BIGINT` で保存します。既存列の型は別途変更します。

モジュール独自のデータベーステーブルは作成しません。

接続プール、アプリテーブル、DDL の規約、トランザクション状態については[データ構造](../../docs/usage/data/reldb.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/reldb typecheck
pnpm --filter @h-ai/reldb lint
pnpm --filter @h-ai/reldb build
pnpm --filter @h-ai/reldb test
```

> MySQL/PostgreSQL のテストには Docker が必要です。

ソースの JSDoc は[共通規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)に従います。公開例は実際の公開入口、内部例は元のモジュールスコープで型検査します。ビルド後に `pnpm check:jsdoc --package reldb` を実行してください。例の型検査は実バックエンドの動作検証の代わりにはなりません。

## ライセンス

Apache-2.0
