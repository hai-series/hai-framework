# 設定リファレンス

アプリが読み込むファイルと環境変数、各項目の既定値、変更を反映する条件を確認できます。呼び出し時の引数、初期化の依存関係、コールバック、コンポーネントの props は [API リファレンス](../function/README.ja.md)、レスポンスや保存項目は[データ構造](../data/README.ja.md)を参照してください。

<a id="configuration-lifecycle"></a>

## 設定が反映されるタイミング

CLI が生成するサーバープロジェクトでは、環境変数を読み込んでから `core.init()` で `config/` を読み取ります。たとえば `config/_db.yml` は `db` として登録され、アプリが設定を `reldb.init()` に渡すとデータベースに接続します。ビルドとデプロイのコマンドは `hai.json` から設定を読み込みます。

設定元の優先順位は、高い順にプロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env` です。Core は `HAI_*` で YAML を上書きし、残ったプレースホルダーを展開して検証します。ブラウザー用コードに組み込まれる値を変更したら、フロントエンドを再ビルドします。運用時の再起動、再読み込み、既定値は対象モジュールのページで確認できます。[設定の読み込みと上書き](runtime.md#配置从哪里来)

## 分野別の設定

| 分野 | 主な設定場所 |
| --- | --- |
| [起動・ログ・ライフサイクル](runtime.md) | `_core.yml`、dotenv、アプリ起動コード |
| [データベース・キャッシュ・ファイル・テキスト](data.md) | `_db.yml`、`_cache.yml`、`_storage.yml`、`_ai.yml.knowledge` |
| [ID・セッション・認可](identity.md) | `_iam.yml`、[セッションの期限と上限](iam.ja.md#session) |
| [HTTP・クライアント・通信](http.md) | `_serv.yml`、`_kit.yml`、[リクエストのアクセスポリシー](request-access.md) |
| [AI モデルとナレッジベース](ai.ja.md) | `_ai.yml`、`_vecdb.yml`、明示的に設定するストア |
| [フィードバック・通知・監査・ジョブ](operations.md) | `_feedback.yml`、`_reach.yml`、`_audit.yml`、`_scheduler.yml` |
| [画面・決済・デバイス](experience.md) | `_payment.yml`、`capacitor.config.ts`、ネイティブプロジェクトの設定 |
| [ビルド・デプロイ・復旧](delivery.md) | `hai.json` の `build` と `deploy`、`PUBLIC_BASE_PATH`、[Web サイトのサブディレクトリ](delivery.md#网站部署在子目录) |

<a id="modules"></a>

## モジュール別の設定

### 実行基盤と API

[core](core.ja.md) · [api-contract](api-contract.ja.md) · [api-client](api-client.ja.md) · [crypto](crypto.ja.md) · [serv](serv.ja.md) · [kit](kit.ja.md)

### データとファイル

[reldb](reldb.ja.md) · [cache](cache.ja.md) · [storage](storage.ja.md) · [vecdb](vecdb.ja.md) · [datapipe](datapipe.ja.md)

### アプリ機能

[iam](iam.ja.md) · [ai](ai.ja.md) · [tools](tools.ja.md) · [tools-runner](tools-runner.ja.md) · [audit](audit.ja.md) · [feedback](feedback.ja.md) · [payment](payment.ja.md) · [reach](reach.ja.md) · [scheduler](scheduler.ja.md) · [ui](ui.ja.md) · [capacitor](capacitor.ja.md) · [Hai Agent](agent.ja.md)

### ビルドと実行

[cli](cli.ja.md) · [deploy](deploy.ja.md) · [runner](runner.ja.md)

## 既定値と設定例

項目を省略すると、スキーマまたは実装が定めた既定値が使われます。CLI が生成するファイルに別の値が記載されている場合は、その値が使われます。例にあるアドレス、認証情報のプレースホルダー、容量、タイムアウトは各例に合わせた値です。対象環境に必要な値を入力し、単位と範囲を確認します。

## 設定変更の確認手順

1. 設定の読み込み箇所と起動モードを調べ、優先度の高い設定元から上書きされていないか確認します。認証情報は対象環境の非公開設定に保存します。
2. 設定を検証し、対象モジュールの手順に従って再読み込み、再起動、または再ビルドします。テスト用アカウントと分離したデータで、成功、拒否、失敗からの復旧を確認します。
3. 適用したバージョンと検証結果、復旧に必要な成果物とバックアップを記録します。[リリースの確認とロールバック](../operations/deployment.ja.md)

スキーマを明記した設定例は `pnpm check:usage-examples` で検証できます。外部サービスへの接続と業務上の結果はアプリを実行して確認します。
