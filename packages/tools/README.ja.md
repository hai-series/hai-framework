# @h-ai/tools

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tools は Node.js とブラウザーで業務ツールを定義、検証、認可して呼び出します。Node.js ではホストのファイル操作で成果物を扱えます。ツールを永続キューに投入する場合は [Tools Runner](../tools-runner/README.ja.md) を使用します。

[フレームワークのホーム](../../README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/tools zod@^4
```

[依存関係と導入順序](../../docs/usage/function/tools.ja.md#module-dependencies) · [加算ツールを定義して実行する](../../docs/usage/function/tools.ja.md#quick-start)

## 設定一覧

ツールを定義するときやレジストリを作るときに設定を渡します。成果物ツールには認可済みのファイル操作を渡します。 [設定入口](../../docs/usage/configuration/tools.ja.md)

## 機能

| 操作                      | 入口                         | 詳細                                                            |
| ------------------------- | ---------------------------- | --------------------------------------------------------------- |
| 入力と処理を定義          | `tools.define`               | [使い方](../../docs/usage/function/tools.ja.md#definitions)     |
| 登録と認可                | `tools.createRegistry`       | [使い方](../../docs/usage/function/tools.ja.md#registry)        |
| 検証して実行              | `registry.execute`           | [使い方](../../docs/usage/function/tools.ja.md#registry)        |
| Node でファイルを操作     | `tools.createArtifactTools`  | [使い方](../../docs/usage/function/tools.ja.md#artifact-jobs)   |
| Node でプロトタイプを編集 | `tools.createPrototypeTools` | [使い方](../../docs/usage/function/tools.ja.md#prototype-tools) |

[全 API・引数・利用例](../../docs/usage/function/tools.ja.md#api-reference)

インストール済みパッケージの `jobs/` から[コンテナージョブ](jobs/README.md)をビルドします。`preview_build` イメージは同梱の `npm-shrinkwrap.json` を使い、`npm ci` でコンパイラーをインストールします。

## データ構造

現在のプロセスが定義と登録情報を保持します。成果物の内容、バージョン、所有者はホストが管理します。 [プロセス内データと成果物](../../docs/usage/data/tools.ja.md)

## 開発とテスト

リポジトリのルートで実行します。先に Python の仮想環境を有効にしてください。ジョブテストには Office ライブラリとバージョンを固定したプレビュー用コンパイラーも必要です。

```sh
pnpm exec turbo run typecheck lint build test --filter=@h-ai/tools
python3 -m pip install -r packages/tools/jobs/tests/requirements.txt
npm ci --prefix packages/tools/jobs/preview_build --ignore-scripts --no-audit --no-fund
pnpm --filter @h-ai/tools test:jobs
```

## ライセンス

Apache-2.0
