<a id="hai-framework-利用ガイド"></a>
<a id="やりたいことから始める"></a>

# Hai Framework ドキュメント

Hai と TypeScript で AI を組み込んだフルスタックアプリを開発します。Web、モバイル、デスクトップで画面と API を共有できます。注文チュートリアルでは、権限を確認するツールを通じてエージェントが注文金額を照会する仕組みを実装します。

![Web のユーザー表、スマートフォンのユーザーカード、デスクトップのロール管理。](images/terminals.ja-JP.png)

[アプリを作る](getting-started/README.ja.md) [パッケージを追加](getting-started/package.ja.md) [設定と API](reference/README.ja.md) [デプロイと障害対応](operations/README.ja.md)

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

<a id="start-by-task"></a>

## 目的から選ぶ

- **AI エージェント**　[Hai Agent を起動](function/agent.ja.md#quick-start)します。自分のアプリでは、モデルに[注文金額を照会](getting-started/acp-tools.ja.md#order-chat)させたり、[ナレッジを検索](function/ai.ja.md#rag)して回答の根拠を示したりできます。
- **フルスタック開発**　[注文の契約と API を定義](getting-started/serv.ja.md)し、[Svelte の画面](getting-started/kit.ja.md#order-page)から注文を登録します。別のアカウントで[閲覧専用の権限を確認](getting-started/kit.ja.md#verify-orders)します。
- **マルチプラットフォーム**　[Web、モバイル、デスクトップを選択](function/cli.ja.md#cli-projects-arguments)し、画面と API 呼び出しを共有して[ネイティブアプリをビルド](getting-started/build.ja.md#native-builds)します。

<a id="学習と開発"></a>
<a id="章構成"></a>
<a id="chapters"></a>

## 章から探す

- **[はじめに](overview/README.ja.md)** プロジェクト構成を選んでアプリにログインするか、既存のプロジェクトにパッケージを追加します。
- **[注文管理チュートリアル](getting-started/tutorial.ja.md)** 注文を登録・検索し、権限を確認します。必要に応じて監査、通知、AI を追加します。
- **[開発ガイド](development/README.ja.md)** 画面と API、認証、トランザクション、添付ファイル、モデル、エージェントの実装方法を調べます。
- **[技術リファレンス](reference/README.ja.md)** パッケージ別に最小構成の例、メソッドの引数と戻り値、設定項目、データ構造を確認します。
- **[デプロイと運用](operations/README.ja.md)** アプリをビルド・公開し、稼働確認、障害調査、ロールバックを行います。
- **[コントリビューション](governance/README.ja.md)** フレームワークやテンプレートを変更する際の公開仕様、認可、検証範囲を確認します。

<a id="モジュールのリファレンス"></a>
<a id="reference"></a>

## 技術リファレンス

[モジュール索引](reference/README.ja.md) · [API と使用例](function/README.ja.md) · [設定項目](configuration/README.ja.md) · [データ構造](data/README.ja.md)

[設計ガイド](design/README.ja.md)には AI 生成チェックリストと[メンバーの CRUD の操作例](design/workflows.ja.md#members)があります。

<a id="versions-and-examples"></a>

## バージョンと実行例

アップグレードの前に[変更履歴と移行手順](../../CHANGELOG.md)を読み、API と設定の変更点、データの準備手順を確認してください。

[Node.js、pnpm、CLI のバージョンを確認](overview/environment.ja.md#development-tools)してから、[アプリの作成とログイン](getting-started/README.ja.md)または[メモリキャッシュの導入](getting-started/package.ja.md)を試します。
