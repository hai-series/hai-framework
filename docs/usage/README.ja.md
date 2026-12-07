<a id="hai-framework-利用ガイド"></a>

# Hai Framework ドキュメント

Hai は、必要な機能を組み合わせて使う TypeScript アプリケーションフレームワークです。CLI で型付き API、認証・認可、データアクセスを備えたプロジェクトを作成し、必要に応じて AI を導入できます。既存プロジェクトには個々の `@h-ai/*` パッケージを追加できます。Fullstack テンプレートでは、Web、モバイル、デスクトップのクライアントが API コントラクトを共有します。

[クイックスタート](getting-started/README.ja.md) [フレームワーク概要](overview/README.ja.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="章構成"></a>
<a id="start-by-task"></a>
<a id="やりたいことから始める"></a>

## 学習と開発

| セクション | できること |
| --- | --- |
| [概要](overview/README.ja.md) | フレームワークの機能を知り、アプリの構成や導入方法を選びます。 |
| [クイックスタート](getting-started/README.ja.md) | ログインできる Web アプリを作成してローカルで起動します。 |
| [チュートリアル](getting-started/tutorial.ja.md) | データ、API、認可、AI を組み合わせたアプリを手順に沿って作ります。 |
| [開発ガイド](development/README.ja.md) | 画面、API、認証、トランザクション、ファイル、モデル、エージェントをアプリに組み込みます。 |
| [デプロイと運用](operations/README.ja.md) | アプリのビルドとリリース、稼働確認、フィードバックや障害の調査を行います。 |
| [コントリビューションガイド](governance/README.ja.md) | フレームワークやテンプレートを変更する際に、公開仕様、認可の境界、検証結果を確認します。 |

<a id="reference"></a>
<a id="モジュールのリファレンス"></a>

## 技術リファレンス

モジュールごとのインターフェース、設定、保存データを確認します。 [リファレンス索引](reference/README.ja.md)

| 調べたいこと | 参照先 |
| --- | --- |
| 設定ファイル、環境変数、既定値、上書き順 | [設定リファレンス](configuration/README.ja.md) |
| モジュールの依存関係、公開メソッド、引数、戻り値、実行例 | [API リファレンス](function/README.ja.md) |
| モジュールが管理するテーブル、キャッシュキー、ファイル | [データ構造](data/README.ja.md) |

<a id="versions-and-examples"></a>

## バージョンと実行例

コマンドの `@latest` は npm の公開タグです。CLI を固定するには、`pnpm view @h-ai/cli@latest version` で取得したバージョンを作成コマンドに指定します。パッケージを導入する際は、プロジェクトにインストールされたバージョンの公開インターフェースを参照してください。 [動作環境](overview/environment.ja.md)
