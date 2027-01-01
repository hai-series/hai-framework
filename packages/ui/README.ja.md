# @h-ai/ui

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Tailwind CSS v4、DaisyUI v5、Bits UI v2 を使った Svelte 5 向けのクロスプラットフォームコンポーネントライブラリーです。言語セレクターは既定で中国語・英語・日本語の内蔵メッセージを選べます。DaisyUI のテーマ、高コントラスト、直角ビジネス、目にやさしいテーマ、リキッドガラスを利用できます。

HTTP/UI 境界で業務メッセージを公開するのは、明示された有効な4xx状態のみです。`httpStatus` が未指定または不正な場合は500として安全なメッセージを返します。独自の業務エラーには完全なエラー定義または明示的な状態を指定してください。

[フレームワークのホーム](../../README.ja.md) · [@h-ai/core](../core/README.ja.md)

[UI コンポーネント](https://framework.hai-infra.com/ui/ja/) · [レイアウト](https://framework.hai-infra.com/ui/ja/layouts/) · [SplitPane](https://framework.hai-infra.com/ui/ja/split-pane/) · [PageLayout](https://framework.hai-infra.com/ui/ja/page-layout/)

分割レイアウトでは `handlePosition` でハンドルの位置を変更し、`resizable={false}` で手動の幅調整を無効にできます。分割表示の `AuthShell` は既定でハンドルを隠し、`SplitPane`、`MasterDetail`、`SettingsLayout` は中央に表示します。

`FormField.name` は送信名の既定値です。確定済みのタグは `FormData.getAll()` で取得します。選択したファイルと転送結果はコールバックで受け取ります。`onupload` が失敗しても再転送は行いません。`UserProfile` は `onavatarchange` でファイルと任意のアップロード先をアプリに渡します。

## クイックスタート

このモジュールを使用するプロジェクトに追加します。

```sh
pnpm add @h-ai/ui
```

既存の Svelte 5 プロジェクトを使います。スタイルの設定は導入例を参照してください。

[依存関係と導入順序](../../docs/usage/function/ui.ja.md#module-dependencies) · [Vite のクライアントビルド](../../docs/usage/function/ui.ja.md#vite-client) · [Svelte 5 のページでコンポーネントとテーマを使う](../../docs/usage/function/ui.ja.md#quick-start)

## 設定一覧

独立した実行時設定ファイルはありません。[ファイルの所有者](../../docs/usage/configuration/ui.ja.md)と[引数・応答のリファレンス](../../docs/usage/function/ui.ja.md#call-options)。

## 機能

`ui.notifyError` と `ToastContainer` はサーバーの 32 桁の小文字 16 進数 `traceId` を保持します。詳細を開いてコピーし、トレースを検索できます。

[CrudPage](../../docs/usage/function/ui.ja.md#crud-filters) で見出しや操作を選択できます。`filterControl` で個別の入力、`errorDisplay="inline"` で項目ごとのエラー、`Drawer.footer` で固定ボタンを設定できます。[GuideHost](../../docs/usage/function/ui.ja.md#guide) はアカウントごとの進捗同期に対応します。

`CrudPage` は編集時に変更した書き込み可能な項目だけを、新規作成時にすべての書き込み可能な項目を送信します。`UserProfile` は表示項目の変更分だけを送信します。どちらも明示的なクリアを送信し、変更がなければ保存しません。

編集時の組み込み形式チェックは変更項目だけが対象です。CRUD のカスタム検証では項目間の制約も確認できます。`UserProfile` は下書きの比較時と送信時に前後の空白を除きます。

[設計ガイド](../../docs/usage/design/README.ja.md) · [レイアウト例](../../docs/usage/design/layouts.ja.md) · [操作例](../../docs/usage/design/interactions.ja.md)

[ワークスペースのナビゲーション](../../docs/usage/function/ui.ja.md#workspace-navigation) には `WorkspaceSidebar`、`WorkspaceNavigation` と `WorkspaceLink` を使用します。[レスポンシブな一覧](../../docs/usage/function/ui.ja.md#responsive-records) では `responsiveCards` で一覧の項目からカードを生成し、`quickFilter` で適用中の条件を共用します。配置を変えるときは `card` を指定します。項目が多い場合は [`cardFields` でカードの項目を選択](../../docs/usage/design/layouts.ja.md#cards)し、表と詳細には全項目を残せます。

[入力規則と日時列](../../docs/usage/function/ui.ja.md#crud-field-rules) · [CrudEditPanel](../../docs/usage/examples/ui.ja.md#component-crudeditpanel)

[プロトタイプの編集とプレビュー](../../docs/usage/function/ui.ja.md#prototype)では `ui.validatePrototype` で検証し、`ui.patchPrototype` で ID ごとに変更し、`PrototypePreview` で読み取り専用表示します。

| 操作 | 入口 | 詳細 |
| --- | --- | --- |
| フォームの値をバインド | `Input` | [使い方](../../docs/usage/function/ui.ja.md#forms) |
| テーマに合わせた状態表示と削除可能なタグ | `Badge`, `Tag` | [使い方](../../docs/usage/function/ui.ja.md#status-labels) |
| 親子表の非同期ページング、一括開閉、行間と集計 | `DataTable` | [使い方](../../docs/usage/function/ui.ja.md#table-details) |
| 初回検索で並べ替えを復元し、列設定を保って解除 | `ui.readTableSort`, `ui.clearTableSort` | [使い方](../../docs/usage/function/ui.ja.md#table-sort-storage) |
| 外部ログイン方式の選択とアカウント連携 | `AuthPanel` | [使い方](../../docs/usage/function/ui.ja.md#external-login) |
| 管理画面の指標、権限と監査ログを組み合わせる | `MetricCard`, `TreeView`, `LogViewer` | [使い方](../../docs/usage/function/ui.ja.md#admin-workflows) |
| 全ページ選択と非同期集計 | `DataTable` | [使い方](../../docs/usage/function/ui.ja.md#table-selection) |
| 一覧と詳細 | `MasterDetail` | [使い方](https://framework.hai-infra.com/ui/ja/master-detail/) |
| ツリーの項目にアイコンを指定 | `TreeView` | [使い方](https://framework.hai-infra.com/ui/ja/tree-view/) |
| 構造化ログ | `LogViewer` | [使い方](https://framework.hai-infra.com/ui/ja/log-viewer/) |
| ツールバー、メニュー、表、ミニマップの一括サイズ設定と、行頭のショートカットやスラッシュコマンドによる画像などの挿入 | `MarkdownRenderer`, `AiDocumentEditor` | [使い方](../../docs/usage/function/ui.ja.md#editor-commands) |
| コードのメニューを使い Markdown のソースと文書を切り替える | `CodeWorkspace` | [使い方](../../docs/usage/function/ui.ja.md#code-menus) |
| コンポーネントの例を探す | `Button` | [使い方](../../docs/usage/function/ui.ja.md#component-catalog) |

[全 API・引数・利用例](../../docs/usage/function/ui.ja.md#api-reference)

## データ構造

モジュール独自のデータベーステーブルは作成しません。

テーマ、言語、表の設定、ガイド進捗のブラウザー内の保存先については[データ構造](../../docs/usage/data/ui.ja.md)を参照してください。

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
