# @h-ai/scheduler

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

`scheduler` はタスクを定期実行または手動実行します。HTTP、信頼できる JavaScript のハンドラーを登録するか、初期化でアプリの `hooks.onTaskExecute` を指定します。定義、受領情報、試行ログは共有データベースに保存します。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/core @h-ai/reldb @h-ai/scheduler
```

[依存関係と導入順序](../../docs/usage/function/scheduler.ja.md#module-dependencies) · [日次集計ジョブを手動で起動して結果を読む](../../docs/usage/function/scheduler.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、タスクを探す間隔と実行権の有効期間を `config/_scheduler.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `scheduler.init(config)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/scheduler.ja.md)を参照してください。

## 機能

手動実行の重複を拒否した場合は `TASK_ALREADY_RUNNING` を返します。完了済みの同一キーでは元の受領記録を取得できます。

| 操作           | 入口                            | 詳細                                                                 |
| -------------- | ------------------------------- | -------------------------------------------------------------------- |
| 日次処理を登録 | `scheduler.register`            | [使い方](../../docs/usage/function/scheduler.ja.md#task-definitions) |
| 手動で実行     | `scheduler.trigger`             | [使い方](../../docs/usage/function/scheduler.ja.md#execution)        |
| 実行ログを補完 | `scheduler.execution.repairLog` | [使い方](../../docs/usage/function/scheduler.ja.md#recovery)         |

[全 API・引数・利用例](../../docs/usage/function/scheduler.ja.md#api-reference)

## データ構造

タスク、実行ログ、分散リース、復旧状態については[データ構造](../../docs/usage/data/scheduler.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/scheduler test
```

宣言の JSDoc 例は実在する公開入口から import します。内部リポジトリ、runner、コンパイラ、cron ツールは「模块内部上下文」と明記し、パッケージルートの公開 API を意味しません。HaiResult、明示的な取消しの reject、close の Promise<void> を区別し、業務 status とログ persistence も別に確認します。ログ修復で業務を再実行しません。保守時は `node scripts/check-module-jsdoc.mjs --package scheduler` で宣言網羅性と実際の型を検証します。例のコンパイルは共有 DB・独立プロセス検証を代替しません。

## ライセンス

Apache-2.0
