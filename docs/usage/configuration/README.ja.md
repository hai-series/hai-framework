# 設定リファレンス

[简体中文](README.md) · [English](README.en.md) · [技術リファレンス](../reference/README.ja.md)

アプリが読み込むファイルと環境変数、各項目の既定値、変更を反映する条件を確認できます。呼び出し時の引数、初期化の依存関係、コールバック、コンポーネントの props は [API リファレンス](../function/README.ja.md)、レスポンスや保存項目は[データ構造](../data/README.ja.md)を参照してください。

<a id="configuration-lifecycle"></a>

## 設定が反映されるタイミング

CLI が生成するサーバープロジェクトでは、環境変数を読み込んでから `core.init()` で `config/` を読み取ります。たとえば `config/_db.yml` は `db` として登録され、アプリが設定を `reldb.init()` に渡すとデータベースに接続します。ビルドとデプロイのコマンドは `hai.json` から設定を読み込みます。

設定元の優先順位は、高い順にプロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env` です。Core は `HAI_*` で YAML を上書きし、残ったプレースホルダーを展開して検証します。ブラウザー用コードに組み込まれる値を変更したら、フロントエンドを再ビルドします。運用時の再起動、再読み込み、既定値は対象モジュールのページで確認できます。[設定の読み込みと上書き](runtime.ja.md#sources)

<a id="既定値と設定例"></a>
<a id="設定変更の確認手順"></a>

省略した項目はスキーマまたは実装の既定値を使います。テンプレートが書き込んだ値はプロジェクト設定として起動モードと上書き順に従います。モジュールの説明に従って再読み込み、再起動、または再ビルドし、テスト用アカウントで結果を確認します。スキーマ付き設定例は `pnpm check:usage-examples` で検証できます。 [リリースの確認とロールバック](../operations/deployment.ja.md)

## 分野別の設定

| 分野 | 主な設定場所 |
| --- | --- |
| [起動・ログ・ライフサイクル](runtime.ja.md) | `_core.yml`、dotenv、アプリ起動コード |
| [データベース・キャッシュ・ファイル・テキスト](data.ja.md) | `_db.yml`、`_cache.yml`、`_storage.yml`、`_ai.yml.knowledge` |
| [ID・セッション・認可](identity.ja.md) | `_iam.yml`、[セッションの期限と上限](iam.ja.md#session) |
| [HTTP・クライアント・通信](http.ja.md) | `_serv.yml`、`_kit.yml`、[リクエストのアクセスポリシー](request-access.ja.md) |
| [AI モデルとナレッジベース](ai.ja.md) | `_ai.yml`、`_vecdb.yml`、明示的に設定するストア |
| [フィードバック・通知・監査・ジョブ](operations.ja.md) | `_feedback.yml`、`_reach.yml`、`_audit.yml`、`_scheduler.yml` |
| [画面・決済・デバイス](experience.ja.md) | `_payment.yml`、`capacitor.config.ts`、ネイティブプロジェクトの設定 |
| [ビルド・デプロイ・復旧](delivery.ja.md) | `hai.json` の `build` と `deploy`、`PUBLIC_BASE_PATH`、[Web サイトのサブディレクトリ](delivery.ja.md#subpath) |

<a id="modules"></a>

## モジュール別の設定

<a id="実行基盤と-api"></a>
<a id="ref-runtime"></a>

### 実行基盤と HTTP

[core](core.ja.md) · [api-contract](api-contract.ja.md) · [api-client](api-client.ja.md) · [crypto](crypto.ja.md) · [serv](serv.ja.md) · [kit](kit.ja.md)

<a id="ref-data"></a>

### データとファイル

[reldb](reldb.ja.md) · [cache](cache.ja.md) · [storage](storage.ja.md) · [vecdb](vecdb.ja.md) · [datapipe](datapipe.ja.md)

<a id="アプリ機能"></a>
<a id="ref-business"></a>

### 業務機能と UI

[credential](credential.ja.md) · [iam](iam.ja.md) · [audit](audit.ja.md) · [feedback](feedback.ja.md) · [payment](payment.ja.md) · [reach](reach.ja.md) · [scheduler](scheduler.ja.md) · [ui](ui.ja.md) · [capacitor](capacitor.ja.md)

<a id="ref-ai"></a>

### AI とツール

[ai](ai.ja.md) · [tools](tools.ja.md) · [tools-runner](tools-runner.ja.md)

<a id="ビルドと実行"></a>
<a id="ref-delivery"></a>

### ビルド・デプロイ・実行

[cli](cli.ja.md) · [deploy](deploy.ja.md) · [runner](runner.ja.md)

<a id="ref-example"></a>

### サンプルアプリケーション

[Hai Agent](agent.ja.md)
