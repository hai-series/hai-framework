# 実行時設定と上書き

[简体中文](runtime.md) · [English](runtime.en.md) · [日本語](runtime.ja.md) · [設定一覧](README.ja.md)

[設定の読み込み順](#sources) · [既定の言語を決める](#app-locale) · [ログ収集とプライバシー](#logging) · [デプロイ後の再読み込み](#restart) · [変更の反映を確かめる](#apply)

<a id="sources"></a>

## 設定の読み込み順

プロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env` の順に優先します。Core は YAML の `HAI_*` を上書きし、残るプレースホルダーを展開して検証します。`config/_cache.yml` の `keyPrefix` には `HAI_CACHE_KEYPREFIX` を使います。ホストからモジュールに渡した時点で反映されます。

同じ設定元では、`HAI_STORAGE_PUBLICENDPOINT` などの個別指定が `HAI_STORAGE` 内の対応する項目を上書きします。プロセス環境の空文字も明示的な入力です。ファイルを変更する前に、どのプロセスがアプリを起動するか確認します。

[cache](cache.ja.md)

<a id="app-locale"></a>

## 既定の言語を決める

アプリ設定の `defaultLocale` を指定します。新規ブラウザーで確認した後、利用者の保存値とリクエストの言語を調べます。

`config/_core.yml` にアプリの情報とロケールを設定します。言語を保存していない新しいセッションで画面の表示言語を確認します。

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

サービスの `logging.level` と `logging.format` を指定し、個人情報のパスを `logging.redact` に追加します。架空の連絡先を使って出力を確認します。本文には個人情報を入れません。

マスキングするフィールドのパスを指定します。顧客情報は構造化フィールドに渡してください。メッセージ本文に埋め込んだ値はこのパスではマスキングできません。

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

配布先の `config/.env.runtime` をバックアップして変更し、対象サービスを再起動します。稼働状態と公開可能な実効値を確認します。ブラウザーに組み込む値は再ビルドします。

デプロイ済みの Node サービスでは配置先の `config/.env.runtime` を更新し、対象のサービスを再起動します。一時ファイル URL の公開ホストなど、秘密を含まない値を実際の操作で確認してください。

[deploy](deploy.ja.md)

<a id="apply"></a>

## 変更の反映を確かめる

設定の再読込だけでは接続は更新されません。依存するサービスから先に閉じ、接続を作り直してサービスを起動し、同じ操作を繰り返します。

[core](core.ja.md)
