# hai-framework 利用ガイド

まずログインできる TypeScript アプリを起動し、必要なデータベース、AI、配備の手順を追加します。既存のアプリでは、モジュールの導入例、設定項目、戻り値を直接調べられます。

[最初のアプリを作成して起動する](getting-started/create.ja.md) [フレームワークの機能を知る](overview/framework.ja.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="章構成"></a>
<a id="start-by-task"></a>

## やりたいことから始める

- **[アプリを作る](getting-started/README.ja.md)**
  テンプレートを選び、初回ログインを試し、機能を検証して配布できる状態にします。
- **[業務機能を作る](development/README.ja.md)**
  API、認証、データをつなぎます。モデル、エージェント、決済、ネイティブ機能は用途に合う例から導入します。
- **[配備と障害調査を行う](operations/README.ja.md)**
  配備先と依存サービスを確認し、リリースと復旧を検証します。フィードバックからログ、リクエスト、利用者の操作を確認します。
- **[フレームワークを保守する](governance/README.ja.md)**
  公開仕様、検証手順、CI、過去の設計記録を参照します。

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
