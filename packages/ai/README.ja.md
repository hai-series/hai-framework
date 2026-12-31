# @h-ai/ai

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Node.js からモデルを呼び、文書の引用、利用者の設定の参照、許可されたツールの実行を行います。ブラウザーはアプリの API を使い、長時間の処理には ACP セッションを利用できます。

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

PostgreSQL と SQLite の表は `ai.prepareSchema()` で準備します。実行時は `ai.init(config, { schemaMode: 'validate' })` で DDL を発行せずに検証します。管理対象 ACP の承認・入力要求イベントの期限 `deadline`、受理時刻 `acceptedAt`、権限の期限 `expiresAt` は UTC 文字列です。

ブラウザーの `ai.resolveModelEntry`、`ai.resolveAudioModel`、`ai.resolveImageModel` は渡された設定と引数だけを使います。設定が足りない場合に環境変数を参照するのはサーバーだけです。

DB 版のネイティブ記憶は `latestOnly` で同一主体の古い抽出を制限できます。PostgreSQL はテキストを順位付けし、ネットワーク DB は参照回数を一括更新します。PostgreSQL で他のノードがベクトルの点検を取得中の場合は、次回のポーリングで再確認します。A2A はスナップショットと追加イベントを同時に確定し、旧形式も読み取れます。

[機密フォーム](../../docs/usage/function/ai.ja.md#acp-replies)は `elicitations.respond` で元のプロセスへ一度だけ送信し、入力値を受領記録に残しません。

終了時はまず新規受付を停止します。解放に失敗すると `ai.close()` が拒否され、次の呼び出しで失敗した手順から再開します。

| 操作                         | 入口                    | 詳細                                                     |
| ---------------------------- | ----------------------- | -------------------------------------------------------- |
| 応答を読む                   | `ai.llm.chat`           | [使い方](../../docs/usage/function/ai.ja.md#chat)        |
| 応答を逐次表示               | `ai.llm.chatStream`     | [使い方](../../docs/usage/function/ai.ja.md#streams)     |
| 公開資料を検索               | `ai.knowledge.retrieve` | [使い方](../../docs/usage/function/ai.ja.md#knowledge)   |
| 登録したツールをモデルに提供 | `ai.tools.adapt`        | [使い方](../../docs/usage/function/ai.ja.md#model-tools) |
| 利用者ごとにセッションを再開 | `ai.acp.scoped`         | [使い方](../../docs/usage/function/ai.ja.md#acp)         |

[管理 ACP のイベント配信と再開](../../docs/usage/function/ai.ja.md#acp-event-storage)

[MCP](../../docs/usage/function/ai.ja.md#mcp) · [A2A](../../docs/usage/function/ai.ja.md#a2a) · [ACP](../../docs/usage/function/ai.ja.md#acp-resume) · [Audio](../../docs/usage/function/ai.ja.md#audio) · [Image](../../docs/usage/function/ai.ja.md#images)

[全 API・引数・利用例](../../docs/usage/function/ai.ja.md#api-reference)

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
