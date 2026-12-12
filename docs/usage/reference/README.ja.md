# 技術リファレンス

パッケージ名または作業内容から探せます。設定ページには項目と反映時期、API ページには依存関係・最小例・呼び出し形式、データページには応答フィールドと記録の保存先を記載しています。

[简体中文](README.md) · [English](README.en.md)

[設定リファレンス](../configuration/README.ja.md) · [API リファレンス](../function/README.ja.md) · [データ構造](../data/README.ja.md)

- **ファイル一覧に注文 ID が出ない場合**は、[一覧と詳細の違い](../data/storage.ja.md#listing-page)を確認し、[キーで属性を取得](../function/storage.ja.md#files)します。
- **フィードバックの添付容量を増やす場合**は、[ファイル単位と合計の上限](../configuration/feedback.ja.md#configuration-fields)を変更し、実際の API 接頭辞で[転送容量を計算](../function/api-contract.ja.md#feedback-budget)して[メッセージと添付の結果](../data/feedback.ja.md#message-result)を確認します。

<a id="ref-runtime"></a>

## 実行基盤と HTTP

| パッケージ | 主な用途 | 設定 | API | データ |
| --- | --- | --- | --- | --- |
| `@h-ai/core` | 設定の読み込み、ログ、`HaiResult` の処理 | [設定](../configuration/core.ja.md) | [API](../function/core.ja.md) | [データ](../data/core.ja.md) |
| `@h-ai/api-contract` | クライアントとサーバーで共有する API 契約を定義 | [設定](../configuration/api-contract.ja.md) | [API](../function/api-contract.ja.md) | [データ](../data/api-contract.ja.md) |
| `@h-ai/api-client` | 型付き API の呼び出しとセッション更新 | [設定](../configuration/api-client.ja.md) | [API](../function/api-client.ja.md) | [データ](../data/api-client.ja.md) |
| `@h-ai/crypto` | 暗号化、ハッシュ、鍵の管理 | [設定](../configuration/crypto.ja.md) | [API](../function/crypto.ja.md) | [データ](../data/crypto.ja.md) |
| `@h-ai/serv` | 独立した HTTP サービスの起動と契約ルートの登録 | [設定](../configuration/serv.ja.md) | [API](../function/serv.ja.md) | [データ](../data/serv.ja.md) |
| `@h-ai/kit` | SvelteKit のリクエスト処理、認証、ルート設定 | [設定](../configuration/kit.ja.md) | [API](../function/kit.ja.md) | [データ](../data/kit.ja.md) |

<a id="ref-data"></a>

## データとファイル

| パッケージ | 主な用途 | 設定 | API | データ |
| --- | --- | --- | --- | --- |
| `@h-ai/reldb` | SQL クエリ、トランザクション、業務テーブル管理 | [設定](../configuration/reldb.ja.md) | [API](../function/reldb.ja.md) | [データ](../data/reldb.ja.md) |
| `@h-ai/cache` | キャッシュの読み書き、有効期限、分散ロック | [設定](../configuration/cache.ja.md) | [API](../function/cache.ja.md) | [データ](../data/cache.ja.md) |
| `@h-ai/storage` | オブジェクトの保存、書き込み制御、一時ダウンロード URL の署名 | [設定](../configuration/storage.ja.md) | [API](../function/storage.ja.md) | [データ](../data/storage.ja.md) |
| `@h-ai/vecdb` | コレクション作成、ベクトル保存、類似度検索 | [設定](../configuration/vecdb.ja.md) | [API](../function/vecdb.ja.md) | [データ](../data/vecdb.ja.md) |
| `@h-ai/datapipe` | 検索用にテキストを整形・分割 | [設定](../configuration/datapipe.ja.md) | [API](../function/datapipe.ja.md) | [データ](../data/datapipe.ja.md) |

<a id="ref-business"></a>

## 業務機能と UI

| パッケージ | 主な用途 | 設定 | API | データ |
| --- | --- | --- | --- | --- |
| `@h-ai/iam` | ログイン、セッション、ユーザーと権限の管理 | [設定](../configuration/iam.ja.md) | [API](../function/iam.ja.md) | [データ](../data/iam.ja.md) |
| `@h-ai/audit` | 業務監査イベントの記録、検索、アーカイブ | [設定](../configuration/audit.ja.md) | [API](../function/audit.ja.md) | [データ](../data/audit.ja.md) |
| `@h-ai/feedback` | 添付付きフィードバックの送信と対応 | [設定](../configuration/feedback.ja.md) | [API](../function/feedback.ja.md) | [データ](../data/feedback.ja.md) |
| `@h-ai/payment` | 決済注文の作成・照会、通知、返金 | [設定](../configuration/payment.ja.md) | [API](../function/payment.ja.md) | [データ](../data/payment.ja.md) |
| `@h-ai/reach` | 通知の送信、遅延配信、再試行 | [設定](../configuration/reach.ja.md) | [API](../function/reach.ja.md) | [データ](../data/reach.ja.md) |
| `@h-ai/scheduler` | ジョブの定期・手動実行と実行記録の確認 | [設定](../configuration/scheduler.ja.md) | [API](../function/scheduler.ja.md) | [データ](../data/scheduler.ja.md) |
| `@h-ai/ui` | Svelte コンポーネント、テーマ、業務画面の導入 | [設定](../configuration/ui.ja.md) | [API](../function/ui.ja.md) | [データ](../data/ui.ja.md) |
| `@h-ai/capacitor` | モバイルでのセキュアストレージ、プッシュ通知、デバイス機能 | [設定](../configuration/capacitor.ja.md) | [API](../function/capacitor.ja.md) | [データ](../data/capacitor.ja.md) |

<a id="ref-ai"></a>

## AI とツール

| パッケージ | 主な用途 | 設定 | API | データ |
| --- | --- | --- | --- | --- |
| `@h-ai/ai` | モデル呼び出し、ナレッジ検索、エージェントプロトコルの接続 | [設定](../configuration/ai.ja.md) | [API](../function/ai.ja.md) | [データ](../data/ai.ja.md) |
| `@h-ai/tools` | ツールの定義、入力検証、実行の認可 | [設定](../configuration/tools.ja.md) | [API](../function/tools.ja.md) | [データ](../data/tools.ja.md) |
| `@h-ai/tools-runner` | 永続ツールジョブの投入と受領情報による追跡 | [設定](../configuration/tools-runner.ja.md) | [API](../function/tools-runner.ja.md) | [データ](../data/tools-runner.ja.md) |

<a id="ref-delivery"></a>

## ビルド・デプロイ・実行

| パッケージ | 主な用途 | 設定 | API | データ |
| --- | --- | --- | --- | --- |
| `@h-ai/cli` | アプリ作成、モジュール追加、ビルド、アップグレード | [設定](../configuration/cli.ja.md) | [API](../function/cli.ja.md) | [データ](../data/cli.ja.md) |
| `@h-ai/deploy` | 構築済み成果物のデプロイと結果の確認 | [設定](../configuration/deploy.ja.md) | [API](../function/deploy.ja.md) | [データ](../data/deploy.ja.md) |
| `@h-ai/runner` | バックグラウンドジョブの実行と状態・イベント・結果の永続化 | [設定](../configuration/runner.ja.md) | [API](../function/runner.ja.md) | [データ](../data/runner.ja.md) |

<a id="ref-example"></a>

## サンプルアプリケーション

Hai Agent の構成例で、モジュール間の連携を確認できます。

[Hai Agent 設定](../configuration/agent.ja.md) · [Hai Agent API](../function/agent.ja.md) · [Hai Agent データ](../data/agent.ja.md)
