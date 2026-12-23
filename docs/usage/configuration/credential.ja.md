# @h-ai/credential 設定

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.ja.md)

[最小例](../function/credential.ja.md#quick-start) · [API 一覧](../function/credential.ja.md#api-reference) · [データ構造](../data/credential.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-entry"></a>

## 設定の読み込み

サーバーは `config/_credential.yml` の同じ鍵で認証情報を暗号化・復号します。**保存時は `activeKeyId` で鍵を選び、使用時は保存した行の `key_id` で元の鍵を探します。** `credential.create` で保存し、承認後に `credential.use` で使用します。[レポート用パスワードの保存と読み出し](#first-key)を参照してください。

Core はこのファイルを `credential` として読み込みます。まずデプロイ環境で用意したパスワードで RelDB に接続します。鍵が設定済みなら IAM が認証情報ストアを自動で初期化します。単独のサービスでは `core.config.get('credential')` を検証し、[credential.init](../function/credential.ja.md#lifecycle) に渡します。

サンプルの優先順位はプロセス環境、`.env.<mode>.local`、`.env.local`、`.env.<mode>`、`.env`、YAML の順です。dotenv は起動スクリプトが読み込み、`core.init` 自体は読み込みません。鍵はサーバーの非公開環境かシークレット管理サービスに保存します。`PUBLIC_` や `VITE_` は使いません。

<a id="configuration-fields"></a>

## 設定一覧

| パス | 型と制約 | 既定値・必須条件 | 効果 |
| --- | --- | --- | --- |
| `credential.activeKeyId` · `HAI_CREDENTIAL_ACTIVEKEYID` | `keys` に存在する ID の文字列 | 初期化時に必須。テンプレートの値は `v1` | `create`、`rotate`、`reencrypt` が書き込み鍵を選び、ID を `key_id` に記録します。設定を変えるだけでは既存の版は変わりません。 |
| `credential.keys` · `HAI_CREDENTIAL_KEYS` | ID と鍵のマップ。環境変数は JSON オブジェクト | 初期化時に必須。テンプレートの値は `{}` | 現在と過去の鍵を保持します。`use` は各版の `key_id` で検索し、該当する鍵がなければ `UNAVAILABLE` を返します。 |
| `credential.keys.<ID>` | 鍵ごとに 32 バイトの乱数を生成し、標準 Base64 に変換。末尾の `=` が 1 個の 44 文字 | 使用中の ID ごとに必須 | AES-256-GCM の暗号化と復号に使います。既存の暗号文を読めるように ID ごとの鍵を保持します。 |

ID は `^[a-z0-9][a-z0-9._-]{0,95}$` に従います。`v1` と `v2` は任意の名前です。認証情報 ID、版番号、鍵 ID の関係は[保存例](../data/credential.ja.md#record-example)を参照してください。[payload のバイト配置](../data/credential.ja.md#payload)

<a id="configuration-examples"></a>

## 設定例

<a id="first-key"></a>

### 1 つの鍵でレポート用パスワードを保存して読み出す

認証情報 `reports` のために、32 バイトの乱数を一度だけ生成して Base64 に変換します。Node.js の `node:crypto` では `randomBytes(32).toString('base64')` を使えます。結果をサーバーの非公開環境変数 `HAI_CREDENTIAL_KEYS_V1` に保存します。同じデータベースを使う全ノードで同じ値を指定し、再起動後も維持します。

`config/_credential.yml` でこの鍵を参照します。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v1
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
```

`v1` は任意の鍵 ID です。起動時に Core が `${HAI_CREDENTIAL_KEYS_V1}` を変数の値で置き換え、`keys.v1` に実際の鍵が入ります。データベースには鍵の ID だけを記録します。

| 操作 | 設定の使い方 | 結果 |
| --- | --- | --- |
| [保存](../function/credential.ja.md#create) | `credential.create` は `activeKeyId: v1` を読み、`keys.v1` でユーザー名 `reader` とパスワードを含む `value` 全体を暗号化します。 | [バージョンの行](../data/credential.ja.md#example-credential-version)に `key_id = 'v1'` と暗号化済みの `payload` を保存します。 |
| [使用](../function/credential.ja.md#use) | `credential.authorize('reports', true)` で承認後、`credential.use` は用途と有効期間を確認し、行の `key_id = 'v1'` から `keys.v1` を選び、`payload` を検証して復号します。 | サーバーのコールバックは `reader` と元のパスワードを受け取り、レポート用データベースに接続します。 |

再起動後にもう一度接続して確認します。`activeKeyId` を `v2` に変更しても、[再暗号化](#key-rotation)するまでは元の `keys.v1` が必要です。鍵がない場合や値が違う場合、`use` は `UNAVAILABLE` を返し、コールバックを呼び出しません。

サンプルアプリの初期値は `activeKeyId: v1` と `keys: {}` です。ファイルを変更せず、サーバーで `HAI_CREDENTIAL_KEYS='{"v1":"<BASE64_V1>"}'` のプレースホルダーに同じ鍵を設定する方法もあります。どちらか一方を選びます。マップが空の場合、IAM は初期化を省略し、`credential.init` を直接呼ぶと `CONFIG_ERROR` が返ります。

<a id="rotation-triggers"></a>

### ローテーションの判断基準

| 状況 | 交換するもの | 操作 |
| --- | --- | --- |
| PostgreSQL のパスワードや GitLab のトークンの期限が近い、または LDAP バインド用パスワードを変更した | サービスの認証情報 | 接続先で新しい値を用意し、同じ ID に [`credential.rotate`](../function/credential.ja.md#rotation) で新しい版を追加します。有効になる時刻と接続を確認します。 |
| 組織で決めた鍵の利用期限に達した、または利用上限が近い | 保存用の暗号鍵 | 下記の手順で書き込み先を `v1` から `v2` に変更します。交換周期は運用側が決めます。 |
| 非公開設定の流出、鍵の複製、退職者による鍵の持ち出しの疑いがある | 影響を受けた暗号鍵と漏えいの可能性がある認証情報 | 先に該当するアクセス権を取り消し、管理された環境で鍵を交換します。接続先で古い認証情報を失効または交換し、新しい鍵で新バージョンを保存して接続を確認します。鍵 ID を変えても流出済みのパスワードは失効しません。 |

判断基準は [OWASP の鍵の有効期間とローテーション](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html#key-lifetimes-and-rotation)を参照してください。

<a id="key-rotation"></a>

### 書き込み鍵を v1 から v2 に変更

1. `v1` を残して独立した `v2` を作り、両方の鍵を全ノードに配布します。`activeKeyId: v1` のまま再初期化します。
2. 全ノードで両方の鍵が使えるようになったら書き込み先を `v2` にして再初期化します。`HAI_CREDENTIAL_KEYS` で一括指定する場合は両方の鍵を含めます。次の個別指定に切り替える場合はマップ全体と旧 ID の上書きを外します。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v1: '${HAI_CREDENTIAL_KEYS_V1}'
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

3. バックグラウンド処理を含むすべての書き込み元が `v2` に切り替わり、`v1` での書き込みが完了したことを確認します。許可済みの `reports` で接続を確認します。ID の変更は以後の書き込みに適用されます。
4. 両方の鍵を残したまま[再暗号化の例](../function/credential.ja.md#reencrypt)を実行します。第 1 版のまま `keyId` が `v2` に変わります。失敗時は `v1` を残し、原因を解消してから再実行します。`key_id` を直接書き換えると[認証に失敗](../data/credential.ja.md#payload-aad)します。

[管理画面でプレビューして実行する](../function/credential.ja.md#console-keys)こともできます。[`credential.keyUsage()`](../function/credential.ja.md#key-usage) で各鍵の参照数と現在のプロセスが読み込んだ ID を確認できます。

<a id="remove-old-key"></a>

### オンライン設定から v1 を削除する

`credential.reencrypt({ fromKeyId: 'v1', dryRun: true })` を再実行します。`success` が `true`、`data.toKeyId` が `v2`、`data.remaining` が `0` であることを確認します。`credential.use` で接続を確認し、読み取り用レプリカへの反映を確認してからオンライン設定から `v1` を削除します。

```yaml schema=@h-ai/credential:CredentialConfigSchema
activeKeyId: v2
keys:
  v2: '${HAI_CREDENTIAL_KEYS_V2}'
```

`HAI_CREDENTIAL_KEYS` で一括指定する場合は、そちらからも `v1` を削除します。`v2` の値は維持し、各ノードを再初期化して接続を再確認します。IAM プロバイダーの動的更新では鍵を再読み込みしません。

この操作は現在のデータベースだけを更新します。旧バックアップの復元が必要な場合は、復元方針に従って旧鍵を別途アクセス制限付きで保管し、復元を検証します。

起動時は RelDB、鍵 ID、エンコードを確認します。特定の版だけ利用できないときは `keyId`、利用範囲、許可、有効期間を確認します。ログにはエラーコードとトレース ID だけを記録します。
