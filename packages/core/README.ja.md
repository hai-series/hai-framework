# @h-ai/core

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

`@h-ai/core` は Hai Framework の共通基盤です。アプリケーションと他のモジュールに、設定、エラー、ログ、国際化の共通機能を提供します。ツールはそのまま利用でき、Node アプリでファイル設定が必要な場合に `core.init()` を呼びます。

[フレームワークのホーム](../../README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/core
```

[依存関係と導入順序](../../docs/usage/function/core.ja.md#module-dependencies) · [Node アプリで設定を読み込んでログを設定する](../../docs/usage/function/core.ja.md#quick-start)

## 設定一覧

Node の起動時に `core.init({ configDir: './config' })` を呼び出し、`config/_core.yml` からアプリ情報とログ設定を読み込みます。[Serv](../../docs/usage/configuration/serv.ja.md) または [Kit](../../docs/usage/configuration/kit.ja.md) は HTTP サービスを作成するときにアクセスルールを読み込みます。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/core.ja.md)を参照してください。

## 機能

`core.tracing` は W3C コンテキストを伝播します。Node の `core.telemetry.init()` は `_core.yml` の OTLP 設定を使います。終了時に `core.telemetry.close()` を呼びます。

| 操作               | 入口               | 詳細                                                            |
| ------------------ | ------------------ | --------------------------------------------------------------- |
| 設定を読み込み検証 | `core.config.load` | [使い方](../../docs/usage/function/core.ja.md#config-api)       |
| 業務イベントを記録 | `core.logger.info` | [使い方](../../docs/usage/function/core.ja.md#logging-api)      |
| 成功データを返す   | `core.ok`          | [使い方](../../docs/usage/function/core.ja.md#business-results) |

[全 API・引数・利用例](../../docs/usage/function/core.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

アプリ設定、言語、ログ、リクエストコンテキストの管理範囲については[データ構造](../../docs/usage/data/core.ja.md)を参照してください。

[ワーカースレッド](../../docs/usage/function/core.ja.md#worker-api)

## 開発とテスト

リポジトリのルートで実行します。

リポジトリールートで実行します（PowerShell は `pnpm.cmd`）。

```bash
pnpm --filter @h-ai/core typecheck
pnpm --filter @h-ai/core lint
pnpm --filter @h-ai/core build
pnpm --filter @h-ai/core test
```

公開宣言と例の検証は[モジュール JSDoc 規約](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证)を参照してください。

## ライセンス

Apache-2.0
