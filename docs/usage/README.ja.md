# hai-framework 利用ガイド

TypeScript で注文運用コンソールを作ります。一件の注文を保存、照会、処理し、アプリをリリースできる状態にします。既存のアプリでは、開発ガイド、設定項目、API を直接調べられます。

[注文運用コンソールを作る](getting-started/README.ja.md) [フレームワークの機能を知る](overview/README.ja.md#application-structure)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="章構成"></a>
<a id="start-by-task"></a>

## やりたいことから始める

- **[注文運用コンソールを作る](getting-started/README.ja.md)**
  一つの生成プロジェクトに注文 API、ログイン、添付ファイル、ジョブ、AI を追加してからビルドします。
- **[業務機能を作る](development/README.ja.md)**
  API、認証、データをつなぎます。モデル、エージェント、決済、ネイティブ機能は用途に合う例から導入します。
- **[配備と障害調査を行う](operations/README.ja.md)**
  配備先と依存サービスを確認し、リリースと復旧を検証します。フィードバックからログ、リクエスト、利用者の操作を確認します。
- **[フレームワークを保守する](governance/README.ja.md)**
  公開仕様、アクセスの境界、変更の検証結果を確認します。

<a id="reference"></a>

## モジュールのリファレンス

| 知りたいこと | 参照先 |
| --- | --- |
| 設定を書く場所と反映されるタイミング | [設定マニュアル](configuration/README.ja.md)の[設定元と適用順序](configuration/README.ja.md#configuration-lifecycle) |
| 呼び出し方と成功・失敗の扱い | [モジュール API](function/README.ja.md)の依存関係、導入例、インターフェース一覧 |
| 記録の保存先と削除の担当 | [データ構造](data/README.ja.md)でモジュール別にテーブル、キャッシュキー、ファイル、戻り値を確認 |

<a id="versions-and-examples"></a>

## バージョンと実行例

コマンドには npm の公開タグを使います。`pnpm view @h-ai/cli@latest version` で取得したバージョンに固定できます。実行例を使う前に、インストール済みバージョンの公開仕様を確認してください。画面、テスト用の代替サービス、実サービスで確認できる範囲は [検証ガイド](governance/verification.ja.md)を参照してください。
