# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tailwind CSS v4、DaisyUI v5、Bits UI v2 を使った Svelte 5 向けのクロスプラットフォームコンポーネントライブラリーです。言語セレクターは既定で中国語・英語・日本語の内蔵メッセージを選べます。DaisyUI のテーマ、高コントラスト、直角ビジネス、目にやさしいテーマ、リキッドガラスを利用できます。

HTTP/UI 境界で業務メッセージを公開するのは、明示された有効な4xx状態のみです。`httpStatus` が未指定または不正な場合は500として安全なメッセージを返します。独自の業務エラーには完全なエラー定義または明示的な状態を指定してください。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/ui
```

既存の Svelte 5 プロジェクトを使います。スタイルの設定は導入例を参照してください。

[依存関係と導入順序](../../docs/usage/function/ui.ja.md#module-dependencies) · [Svelte 5 のページでコンポーネントとテーマを使う](../../docs/usage/function/ui.ja.md#quick-start)

## 設定一覧

独立した実行時設定ファイルはありません。[ファイルの所有者](../../docs/usage/configuration/ui.ja.md)と[引数・応答のリファレンス](../../docs/usage/function/ui.ja.md#call-options)。

## 機能

11 個のコンポーネントを `@h-ai/ui/acp` または従来のパスから利用できます。入力マスク、外部リンク制御、遅延読み込み、承認履歴、計画の操作を追加できます。

[API 一覧](../../docs/usage/function/ui.ja.md#api-reference)で、呼び出し方、入力、戻り値、使用例を確認できます。

[コンポーネント図鑑](../../docs/usage/function/ui.ja.md#component-catalog)で、すべての公開コンポーネントの用途、Svelte の利用例、スクリーンショットを確認できます。

[テーマ切替](../../docs/usage/function/ui.ja.md#theme)では、既存のセレクターから明るいリキッドガラステーマ（`liquid-glass`）を適用して、選択を保存できます。`ThemeSelector` の `themeIds` で組み込みテーマの候補を絞り込めます。

[ツールと成果物のワークスペース](../../docs/usage/function/ui.ja.md#tool-workspaces)は、パラメーターフォーム、操作例、タスク進捗、文書編集、バージョン競合、メディアプレビューを提供します。アプリは認可済みの読み取り、保存、実行コールバックを接続します。

[ACP コントロール](../../docs/usage/function/ui.ja.md#acp-controls)は、AI シーンのエントリーポイントからエージェントの思考、ツールの状態、差分、ターミナル出力、計画、許可や入力のリクエストを表示します。セッション、コマンド、設定項目の選択やタスクの停止にも利用できます。ホストがデータ、コールバック、権限を管理します。

[Markdown コードブロック](../../docs/usage/function/ui.ja.md#markdown-parse-options)では長い行を折り返し、単一行の JSON をインデントして表示します。コピーには表示テキスト、実行には原文を使います。

[マインドマップエディター](../../docs/usage/function/ui.ja.md#component-aimindmapeditor)ではタグの一括設定と枝の移動・コピーができます。既存のマップも開けます。タグを保持するには `mind/v1` データ全体を保存してください。

[画像ポリシーと Markdown 原文の範囲](../../docs/usage/function/ui.ja.md#private-document-media)で画像の通信を制御し、ユーザーが選択した原文を特定できます。


[実行日時入力](../../docs/usage/function/ui.ja.md#schedule-input)は日付ピッカーと時分のドロップダウン（時 00–23、分 00–59）を再利用し、IANA タイムゾーン、分精度、5フィールドの Cron に対応します。

[閲覧権限のあるファイルをプレビュー](../../docs/usage/function/ui.ja.md#file-preview)

AG-UI の `AssistantMessage`、`ActivityMessage`、`ActivitySnapshotEventSchema` は `@h-ai/ui/ag-ui` からインポートできます。サーバーとブラウザーで既存の応答に構造化チャートを組み込めます。 [AG-UI](../../docs/usage/function/ui.ja.md#ag-ui-messages)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

テーマ、言語、ガイド進捗のブラウザー内の保存先については[データ構造](../../docs/usage/data/ui.ja.md)を参照してください。

## 開発とテスト

リポジトリのルートで実行します。

```sh
pnpm --filter @h-ai/ui typecheck
pnpm --filter @h-ai/ui check
pnpm --filter @h-ai/ui lint
pnpm --filter @h-ai/ui build
pnpm --filter @h-ai/ui test
```

## ライセンス

Apache-2.0
