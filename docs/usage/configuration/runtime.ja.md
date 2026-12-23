# 実行時設定と上書き

[简体中文](runtime.md) · [English](runtime.en.md) · [日本語](runtime.ja.md) · [設定一覧](README.ja.md)

[設定の読み込み順](#sources) · [既定の言語を決める](#app-locale) · [ログ収集とプライバシー](#logging) · [デプロイ後の再読み込み](#restart) · [変更の反映を確かめる](#apply)

<a id="sources"></a>

## 設定の読み込み順

プロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env` の順に優先します。Core は YAML の `HAI_*` を上書きし、残るプレースホルダーを展開して検証します。`config/_cache.yml` の `keyPrefix` には `HAI_CACHE_KEYPREFIX` を使います。ホストからモジュールに渡した時点で反映されます。

同じ設定元では行の順序にかかわらず、`HAI_STORAGE_PUBLICENDPOINT` が `HAI_STORAGE` 内の対応する項目を上書きします。優先順位が高い設定元でオブジェクト全体を指定すると、優先順位が低い設定元の子項目は破棄されます。ファイル内で同名の変数を重複させないでください。

生成した Node の起動処理は `core.init()` より先に環境ファイルを読みます。独自の起動処理では `core.config.loadEnvFiles()` の成否を確認し、結果をプロセス環境に設定してから初期化します。スキーマを登録すると YAML にない項目も指定できます。配列は先に全要素を定義します。添字 `0` は既存の先頭要素を指し、要素の追加には使えません。

[cache](cache.ja.md)

<a id="required-values"></a>

### 機能を有効にする前に確認する値

[ファイルと接頭辞の一覧](README.ja.md#file-map)で対象ディレクトリを確認します。開発、テスト、本番は順に `dev`、`test`、`prod` です。空文字も YAML を上書きするため、既定値を使う場合は変数を省略します。秘密情報はサーバーのモード別非公開ファイルかプロセス環境から渡します。

- [Credential](credential.ja.md) では `HAI_CREDENTIAL_ACTIVEKEYID` で指定した ID が `HAI_CREDENTIAL_KEYS` に必要です。例の `keys: {}` は記入用の空欄です。
- [S3](storage.ja.md) では `HAI_STORAGE_BUCKET`、`HAI_STORAGE_REGION`、`HAI_STORAGE_ACCESSKEYID`、`HAI_STORAGE_SECRETACCESSKEY` を確認します。Agent の Compose はバケット名を渡します。本番サービスを単独で起動する場合も指定してください。
- [Reach](reach.ja.md) の本番例にある `HAI_REACH_PROVIDERS=[]` は配信先が未設定の状態です。空でない JSON 配列を指定してから `HAI_REACH_PROVIDERS_0_TYPE` などで既存の要素を上書きします。console はログのみを出力します。
- 企業サイトの起動には `HAI_PARTNER_PASSWORD` が必要です。AI チャットを使う場合は `HAI_AI_LLM_APIKEY` と `HAI_AI_LLM_BASEURL` の有効な URL を確認します。

<a id="app-locale"></a>

## 既定の言語を決める

`config/_core.yml` にアプリ情報と `defaultLocale` を設定します。新しいセッションで初期表示の言語を確認します。既存セッションでは保存済みの設定やリクエストの言語も確認してください。

```yaml schema=@h-ai/core:CoreConfigSchema
name: Orders
version: 1.0.0
env: production
defaultLocale: zh-CN
logging:
  level: info
  format: json
  context: { service: orders-serv }
  redact: [customer.email, customer.phone]
```

[core](core.ja.md)

<a id="logging"></a>

## ログ収集とプライバシー

サービスの `logging.level` と `logging.format` を指定し、個人情報のパスを `logging.redact` に追加します。顧客情報は構造化フィールドに渡します。メッセージ本文に埋め込んだ値はマスキングできません。架空の連絡先で出力を確認してください。

```yaml
logging:
  level: info
  format: json
  redact:
    - customer.email
    - recipients[*].phone
```

テスト注文の JSON ログを確認します。注文 ID では引き続き検索でき、対象フィールドは次の抜粋のようにマスクされます。

```json
{
  "orderId": "order-42",
  "customer": { "name": "Alice", "email": "[REDACTED]" },
  "recipients": [{ "phone": "[REDACTED]" }, { "phone": "[REDACTED]" }]
}
```

[core](core.ja.md)

<a id="restart"></a>

## デプロイ後の再読み込み

Node サービスの配置先で `config/.env.runtime` をバックアップし、編集後に対象のサービスを再起動します。稼働状態を確認し、一時ファイル URL の公開ホストなどを実際の操作で確かめます。検証に失敗したらバックアップを復元し、再起動します。ブラウザーに組み込む値を変更した場合は再ビルドします。

[deploy](deploy.ja.md)

<a id="apply"></a>

## 変更の反映を確かめる

設定の再読込だけでは接続は更新されません。依存するサービスから先に閉じ、接続を作り直してサービスを起動し、同じ操作を繰り返します。

[core](core.ja.md)
