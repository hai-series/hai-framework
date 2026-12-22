# @h-ai/datapipe

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

テキストのクリーニング（clean）、分割（chunk）、パイプラインの合成（pipeline）を提供するデータ処理モジュールです。純粋関数で構成され、初期化は不要です。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/datapipe
```

[依存関係と導入順序](../../docs/usage/function/datapipe.ja.md#module-dependencies) · [長いテキストを整形し、検索用のチャンクに分割する](../../docs/usage/function/datapipe.ja.md#quick-start)

## 設定一覧

独立した実行時設定ファイルはありません。[ファイルの所有者](../../docs/usage/configuration/datapipe.ja.md)と[引数・応答のリファレンス](../../docs/usage/function/datapipe.ja.md#call-options)。

## 機能

| 操作           | 入口                | 詳細                                                         |
| -------------- | ------------------- | ------------------------------------------------------------ |
| HTML を整形    | `datapipe.clean`    | [使い方](../../docs/usage/function/datapipe.ja.md#cleaning)  |
| テキストを分割 | `datapipe.chunk`    | [使い方](../../docs/usage/function/datapipe.ja.md#chunking)  |
| 処理を連結     | `datapipe.pipeline` | [使い方](../../docs/usage/function/datapipe.ja.md#pipelines) |

[全 API・引数・利用例](../../docs/usage/function/datapipe.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

クリーニング結果、テキストチャンク、アプリ側の保存責務については[データ構造](../../docs/usage/data/datapipe.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/datapipe test
```

ソース例は純関数・同期 HaiResult・非同期パイプラインを区別します。[JSDoc 規約（中国語）](../../.agents/instructions/module-conventions.md#jsdoc-与示例验证) を参照してください。

## ライセンス

Apache-2.0
