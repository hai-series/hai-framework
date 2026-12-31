# @h-ai/audit

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Node.js サービスで監査イベントを記録、検索、削除、集計します。`@h-ai/reldb` でデータを永続化し、必要に応じて非公開アーカイブとアラートを利用できます。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add --allow-build=better-sqlite3 @h-ai/audit @h-ai/reldb
```

[依存関係と導入順序](../../docs/usage/function/audit.ja.md#module-dependencies) · [注文の作成を監査ログに記録して検索する](../../docs/usage/function/audit.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、監査の記録、保持、バックアップ、アラートを `config/_audit.yml` に設定します。アプリは起動時に設定を `audit.init(config)` に渡します。同じデータベースを使うインスタンスには同じ保持設定を適用し、変更後は再起動を調整してください。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/audit.ja.md)を参照してください。

## 機能

HTTP 監査の `requestId` は個々の要求を識別します。サービス横断の検索には現在の OpenTelemetry Span の `traceId` を使います。

`audit.list({ search })` と `audit.countByOutcome({ search })` はデータベースでリソース名、操作、結果コードを横断検索します。スコープや日時、完全一致の条件も併用できます。

| 操作               | 入口                  | 詳細                                                    |
| ------------------ | --------------------- | ------------------------------------------------------- |
| 注文イベントを記録 | `audit.log`           | [使い方](../../docs/usage/function/audit.ja.md#events)  |
| 履歴を検索         | `audit.list`          | [使い方](../../docs/usage/function/audit.ja.md#queries) |
| アーカイブを検証   | `audit.backup.verify` | [使い方](../../docs/usage/function/audit.ja.md#backups) |
| 警告条件を確認     | `audit.checkAlerts`   | [使い方](../../docs/usage/function/audit.ja.md#alerts)  |

[全 API・引数・利用例](../../docs/usage/function/audit.ja.md#api-reference)

## データ構造

RelDB はイベントとアラートの取得状況を保持し、非公開 Storage がアーカイブを保存します。設定した最短保持期間はデータベーストリガーが適用します。イベント時刻は DB では Unix ミリ秒、API では `Date` です。[データ構造](../../docs/usage/data/audit.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/audit test
```

ソース例は RelDB を先に初期化し、監査結果と依存関係の逆順による終了結果を確認します。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。

## ライセンス

Apache-2.0
