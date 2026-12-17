# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

共通の `ai` サービスで LLM 対話、画像生成、ツール、MCP、Embedding、記憶、検索/RAG、知識ベース、コンテキスト管理、ファイル解析、Rerank、音声（ASR/TTS）、A2A、ACP を提供します。Node.js では `ai.init()` で初期化し、ブラウザーからはアプリの API とクライアントを経由します。

定義と実行は [Tools](../tools/README.ja.md) に集約します。`ai.tools.adapt` はモデルのプロトコルを変換し、`createBuiltinTools` は画像・音声・文書の書き換えと任意のURL動画制作フローを提供します。`createMcpTools/createBroker` は既存MCPを利用します。ファクトリーは直ちにモデルを呼び出さず、有効化・リソース権限・Runnerはホストが設定します。[AIツールガイド](../cli/templates/skills/hai-ai/tools.md)（中国語）を参照してください。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/api-contract](../api-contract/README.ja.md) · [@h-ai/core](../core/README.ja.md) · [@h-ai/datapipe](../datapipe/README.ja.md) · [@h-ai/reldb](../reldb/README.ja.md) · [@h-ai/vecdb](../vecdb/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/ai
```

例を実行するには Chat Completions 用のテスト認証情報が必要です。

[依存関係と導入順序](../../docs/usage/function/ai.ja.md#module-dependencies) · [テスト用モデルにメッセージを送る](../../docs/usage/function/ai.ja.md#quick-start)

## 設定一覧

生成したプロジェクトでは、モデル名や接続先の設定を `config/_ai.yml` に記述します。アプリの起動コードがファイルを読み込み、設定オブジェクトを `ai.init(config, options)` に渡します。

設定の入口、既定値、指定できる値、反映の条件は[設定一覧](../../docs/usage/configuration/ai.ja.md)を参照してください。

## 機能

`scoped.tasks.eventsPage()` で再開できます。ノード指定には `acpPolicy.allowNode` の許可が必要です。同じ承認とフォームの再送には 24 時間同じ受付結果を返します。`session.steer` は次回予約、確認待ち、配信確認済みを区別します。

[API 一覧](../../docs/usage/function/ai.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。
非公開ファイルは [Node のローカル解析](../../docs/usage/function/ai.ja.md#bounded-local-files)を使えます。構造化出力は指定した項目をプレビューでき、[ブラウザー録音](../../docs/usage/function/ai.ja.md#browser-recording)でマイク制御と上限付き WAV 変換を利用できます。

- チャット配信、記憶の編集、画像生成、音声を共有 HTTP 契約で公開します。 [拡張 HTTP 契約](../../docs/usage/function/ai.ja.md#http-contract-extensions)
- `await ai.audio.getCapabilities(...)` で現在の一覧に登録された音声モデルの機能を確認します。 [Node の音声 API](../../docs/usage/function/ai.ja.md#audio)
- 実行器を登録し、Serv または Kit で A2A を公開します。注文アシスタントでは `ai.a2a.getCallerIdentity(context)` から連携先の識別情報と権限を取得してから、その呼び出し元に対応する注文を検索します。 [注文アシスタントの公開と呼び出し](../../docs/usage/function/ai.ja.md#a2a-http-example)
- ACP でエージェントに接続し、ワークスペースやセッションを管理します。 [ACP の導入](../../docs/usage/function/ai.ja.md#acp)
- 管理対象の ACP セッションでは、ツール操作、計画、入力要求をワークベンチに配信します。 [イベントと操作](../../docs/usage/development/ai-acp.md#managed-acp-interactions) · [Agent 対応一覧](../../docs/usage/development/ai-acp.ja.md#agent-compatibility)

- 信頼されたホストは `ACPPlatformPolicy.openToolDisplay` を使って、承認済みの独占テキストターンに表示イベントを順序どおりに追加できます。 [ACP](../../docs/usage/development/ai-acp.md#managed-tool-display)

## データ構造

内蔵 DB Store、ベクトルコレクション、ネイティブメモリの名前空間については[データ構造](../../docs/usage/data/ai.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```bash
pnpm --filter @h-ai/ai typecheck
pnpm --filter @h-ai/ai lint
pnpm --filter @h-ai/ai test
pnpm --filter @h-ai/ai build
```

公開 JSDoc の例は実際のパッケージ入口から import し、内部ファクトリの例はモジュール内部コンテキストを明示して実宣言で型検証します。ルートで `pnpm check:jsdoc --package ai` を実行すると網羅性と例の型を検証できます。通常の業務 API は HaiResult を確認し、ストリームとブラウザー AudioClient は明示された例外契約に従います。

## ライセンス

Apache-2.0
